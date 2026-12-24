import test from 'node:test';
import assert from 'node:assert/strict';
import {createTimedFeedReader,mergeMarketFeedState,selectMarketQuoteRates,isUsableWeather,normalizeMarketRates} from '../live-feed-resilience.js';
const fx=(ZAR:number)=>({ZAR,EUR:.9,GBP:.8,NGN:1600});
const coin=(usd:number)=>({usd,zar:usd*17,usd_24h_change:1,zar_24h_change:2});
test('WIDGET-1. Headlines are shared and cached for five minutes, with manual invalidation',async()=>{
 let time=0,calls=0;
 const memo=createTimedFeedReader(async()=>({articles:[{title:'Report '+(++calls)}]}),{now:()=>time});
 const [a,b]=await Promise.all([memo.get('news'),memo.response('news')]);
 a.articles[0].title='Local modification';
 assert.equal((await b.json()).articles[0].title,'Report 1');
 time=299999;assert.equal((await memo.get('news')).articles[0].title,'Report 1');
 time=300000;assert.equal((await memo.get('news')).articles[0].title,'Report 2');
 memo.clear();assert.equal((await memo.get('news')).articles[0].title,'Report 3');
});
test('WIDGET-2. Failed news requests are throttled, then can recover',async()=>{
 let time=0,calls=0;
 const memo=createTimedFeedReader(async()=>{if(++calls===1)throw Error('offline');return {items:[]};},{now:()=>time});
 await assert.rejects(memo.get('news'),/offline/);
 await assert.rejects(memo.get('news'),/offline/);
 assert.equal(calls,1);
 time=300000;assert.deepEqual(await memo.get('news'),{items:[]});
});
test('WIDGET-3. Independently retain FX and coin values and prefer one freshly checked coherent rate table',()=>{
 const initial=mergeMarketFeedState(null,{latestFx:fx(17),prevFx:fx(16),liveRates:fx(17.5),crypto:{'pax-gold':coin(2300),bitcoin:coin(60000),ethereum:coin(3000)},referenceDate:'2026-12-22'});
 assert.equal(initial.complete,true);
 assert.equal(selectMarketQuoteRates(initial)?.ZAR,17.5);
 const partial=mergeMarketFeedState(initial,{latestFx:fx(18),prevFx:fx(17),liveRates:{ZAR:0},crypto:{bitcoin:coin(62000),ethereum:{usd:null}}});
 assert.equal(partial.retained,true);assert.equal(partial.complete,false);
 assert.equal(partial.crypto.bitcoin.usd,62000);
 assert.equal(partial.crypto.ethereum.usd,3000);
 assert.equal(partial.crypto['pax-gold'].usd,2300);
 assert.equal(selectMarketQuoteRates(partial)?.ZAR,18);
 const failed=mergeMarketFeedState(partial,{});
 assert.equal(failed.anyFresh,false);assert.equal(failed.retained,true);
 assert.equal(selectMarketQuoteRates(failed)?.ZAR,18);
 assert.deepEqual(failed.crypto,partial.crypto);
});
test('WIDGET-4. Reject malformed prices or currencies but allow valid zero weather temperature and unknown rain',()=>{
 for(const bad of [null,{}, {USD:1}, {ZAR:0,EUR:.9,GBP:.8},{ZAR:'17',EUR:.9,GBP:.8}])assert.equal(normalizeMarketRates(bad),null);
 assert.equal(mergeMarketFeedState(null,{crypto:{bitcoin:{usd:0,zar:900000}}}).anyFresh,false);
 assert.equal(isUsableWeather({current:{},daily:{}}),false);
 assert.equal(isUsableWeather({current:{temperature_2m:0,weather_code:0},daily:{time:['2026-12-24'],temperature_2m_max:[4],temperature_2m_min:[-1],precipitation_probability_max:[null]}}),true);
});
