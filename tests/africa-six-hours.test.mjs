import test from 'node:test';
import assert from 'node:assert/strict';
import {africaEdition} from '../live-feed-resilience.js';
import {editionKey} from '../scripts/update-breaking-news.mjs';
const start=Date.parse('2026-12-29T00:00:00+02:00');
const hour=3600000;
const stories=Array.from({length:16},(_,i)=>({
  id:'article-'+i, title:'Regional report '+i, priority:'high',
  publishedAt:new Date(start-hour-i*60000).toISOString(),
  url:'https://example.org/news/'+i, imageUrl:'https://example.org/image/'+i
}));
const cards=r=>r.lead.concat(r.focus);
test('all four South African boundaries replace the eight cards when enough fresh stories exist',()=>{
 let prev=africaEdition(stories,start-1);
 for(let t=start;t<=start+24*hour;t+=6*hour){
  const r=africaEdition(stories,t,prev.history);
  assert.equal(r.nextChange,t+6*hour);
  assert.equal(cards(r).length,8);
  assert.ok(cards(r).every(item=>!cards(prev).includes(item)));
  assert.deepEqual(africaEdition(stories,t+6*hour-1,r.history),r);
  prev=r;
 }
});
test('new report appears immediately and repeated photos do not fill gaps',()=>{
 const previous=africaEdition(stories,start);
 const fresh={...stories[0],id:'fresh',url:'https://example.org/new',title:'Breaking regional update',publishedAt:new Date(start+hour).toISOString()};
 const r=africaEdition([fresh,...stories],start+hour,previous.history);
 assert.equal(r.lead[0],fresh);
 assert.equal(new Set(cards(r).map(i=>i.imageUrl)).size,8);
 assert.equal(cards(africaEdition([fresh,stories[0]],start+hour)).length,1);
});
test('small editions vary without duplicates, and publishing notices a new slot',()=>{
 const items=stories.slice(0,8);
 const a=africaEdition(items,start);
 const b=africaEdition(items,a.nextChange,a.history);
 assert.notDeepEqual(a.lead,b.lead);
 assert.deepEqual(b,africaEdition(items,a.nextChange+1,b.history));
 const key=slot=>editionKey({items,focus:{slot},sourceStatus:[]});
 assert.notEqual(key(a.history.slot),key(b.history.slot));
});
