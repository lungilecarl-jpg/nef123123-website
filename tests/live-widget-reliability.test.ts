import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createJsonFeedClient, loadPublishedSnapshot, isStaticPagesHost, createLatestRequestGuard, selectSouthAfricaFixtures } from '../live-feed-resilience.js';

test('LIVE-1. Concurrent widgets share one network GET but can read independent bodies', async () => {
  let calls = 0;
  const client = createJsonFeedClient({fetchImpl: async () => {
    calls++;
    return new Response(JSON.stringify({items:[{title:'Genuine publisher report'}]}));
  }});
  const url = 'https://example.com/news';
  const [a,b] = await Promise.all([client.response(url),client.response(url)]);
  assert.equal(calls,1);
  const first = await a.json();
  first.items[0].title = 'Modified locally';
  assert.equal((await b.json()).items[0].title,'Genuine publisher report');
  await client.get(url);
  assert.equal(calls,2,'later refreshes must not be suppressed by an indefinite cache');
});

test('LIVE-2. A stalled response body times out, releases shared request and permits retry', async () => {
  let calls=0;
  let aborted=false;
  const client=createJsonFeedClient({timeout:35,fetchImpl:async(_url,options)=>{
    calls++;
    if(calls===1){
      options.signal.addEventListener('abort',()=>{aborted=true;});
      return {ok:true,json:()=>new Promise(()=>{})};
    }
    return new Response('{"items":[1]}');
  }});
  const a=client.get('https://example.com/feed');
  const b=client.response('https://example.com/feed');
  for(const result of await Promise.allSettled([a,b])){
    assert.equal(result.status,'rejected');
    if(result.status==='rejected')assert.match(String(result.reason),/timeout/i);
  }
  assert.equal(calls,1);
  assert.equal(aborted,true);
  assert.deepEqual(await client.get('https://example.com/feed'),{items:[1]});
  assert.equal(calls,2);
});

test('LIVE-3. GitHub Pages reads published JSON directly; Express can fall back to static snapshot', async () => {
  const calls:string[]=[];
  const saved={items:[{title:'Saved report'}]};
  const get=async(url:string)=>{calls.push(url);if(url.startsWith('/api/'))throw Error('no API');return saved;};
  const paths={apiPath:'/api/news/live-trending?limit=20',snapshotPath:'/data/live-trending-wire.json'};
  for(const hostname of ['www.nef123123.co.za','nef123123.co.za','lungilecarl-jpg.github.io']){
    calls.length=0;
    assert.equal(isStaticPagesHost(hostname),true);
    assert.deepEqual(await loadPublishedSnapshot(get,{...paths,hostname}),saved);
    assert.deepEqual(calls,[paths.snapshotPath]);
  }
  calls.length=0;
  assert.equal(isStaticPagesHost('nef123123.co.za.example.com'),false);
  assert.deepEqual(await loadPublishedSnapshot(get,{...paths,hostname:'localhost'}),saved);
  assert.deepEqual(calls,[paths.apiPath,paths.snapshotPath]);
  assert.equal(await loadPublishedSnapshot(async()=>({items:[]}),{...paths,hostname:'localhost'}),null);
  assert.deepEqual(await loadPublishedSnapshot(async()=>({items:[]}),{...paths,hostname:'localhost',allowEmpty:true}),{items:[]});
  assert.equal(await loadPublishedSnapshot(async()=>{throw Error('offline');},{...paths,hostname:'www.nef123123.co.za'}),null);
});

test('LIVE-4. Earlier sports/weather operations cannot supersede a more recent selection', () => {
  const next=createLatestRequestGuard();
  const slow=next();
  assert.equal(slow(),true);
  const fast=next();
  assert.equal(fast(),true);
  assert.equal(slow(),false);
  const later=next();
  assert.equal(fast(),false);
  assert.equal(later(),true);
});

test('LIVE-5. South Africa fixtures are selected from live records, never fabricated or unrelated teams', () => {
  const fixture=(id:string,name:string,abbr:string)=>({id,competitions:[{competitors:[{team:{displayName:name,abbreviation:abbr}},{team:{displayName:'Kenya',abbreviation:'KEN'}}]}]});
  const rsa=fixture('a','South Africa','RSA'), zaf=fixture('b','South Africa','ZAF'), other=fixture('c','Nigeria','NGA');
  assert.deepEqual(selectSouthAfricaFixtures([other,rsa,zaf,rsa,{id:'bad'}]),[rsa,zaf]);
  assert.deepEqual(selectSouthAfricaFixtures([]),[]);
  assert.deepEqual(selectSouthAfricaFixtures(undefined),[]);
});

test('LIVE-6. All homepage network calls use the bounded client and outdated sports fallback is removed', () => {
  const js=fs.readFileSync(new URL('../script.js',import.meta.url),'utf8');
  assert.doesNotMatch(js,/\bfetch\(/);
  assert.match(js,/createJsonFeedClient\(\)/);
  assert.match(js,/loadPublishedSnapshot\(getFeedJson/);
  assert.match(js,/selectSouthAfricaFixtures\(scoreData\?\.events\)/);
  assert.doesNotMatch(js,/renderBafanaBoard|LAST NIGHT · ORLANDO PIRATES/);
  assert.match(js,/PARTIAL FEED/);
  assert.doesNotMatch(js,/publishedAt:\s*(?:entry\.pubDate|post\.date)\s*\|\|\s*new Date\(/);
  assert.match(js,/REFRESH UNAVAILABLE · LAST DISPLAYED VALUES/);
});
