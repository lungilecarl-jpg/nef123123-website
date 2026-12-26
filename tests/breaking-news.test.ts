import {africaEdition} from '../live-feed-resilience.js';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {AFRICA_FEEDS, refreshBreakingNews} from '../scripts/update-breaking-news.mjs';
import {DEFAULT_BREAKING_WIRE_FEEDS} from '../scripts/update-daily-wire.mjs';

test('Priority checks update both sections independently, deduplicate and leave resource cards intact', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nef-headlines-'));
  t.after(()=>fs.rmSync(dir,{force:true,recursive:true}));
  for (const d of ['data','public/data']) fs.mkdirSync(path.join(dir,d),{recursive:true});
  const read = (name:string)=>fs.readFileSync(path.join(dir,name),'utf8');
  const html = fs.readFileSync('index.html','utf8');
  fs.writeFileSync(path.join(dir,'index.html'),html);
  fs.writeFileSync(path.join(dir,'data/articles-catalog.json'),'[]');
  let nowMs = Date.parse('2026-12-24T12:00:00Z');
  const item = (title:string, id:string, age:number) =>
    '<item><title>'+title+'</title><link>https://example.com/'+id+'</link><pubDate>'+
    new Date(nowMs-age*3600000).toUTCString()+'</pubDate><media:thumbnail url="https://example.com/a.jpg"/></item>';
  const feeds = new Map([
    [DEFAULT_BREAKING_WIRE_FEEDS[0].url, item('Emergency from last week','old',168) +
      item('Parliament votes today','now',1) + item('Lottery results','lotto',0)],
    [AFRICA_FEEDS[0].url, item('African Union election','election',2).repeat(2) +
      item('State of emergency','future',-3)],
    [AFRICA_FEEDS[1].url, item('Ceasefire declared','peace',1)],
  ]);
  const update = () => refreshBreakingNews({dir,nowMs,fetchImpl:async (url:string) =>
    feeds.has(url) ? new Response('<rss>'+feeds.get(url)+'</rss>') : new Response('',{status:503})});
  const africa = 'data/live-africa.json';
  const news = 'data/live-trending-wire.json';
  assert.deepEqual(await update(),['live-trending-wire','live-africa']);
  for (const file of [africa,news]) assert.equal(read(file),read('public/'+file));
  assert.deepEqual(JSON.parse(read(news)).items.map(x=>x.title),['Parliament votes today','Emergency from last week']);
  assert.equal(JSON.parse(read(africa)).items.length,2);
  nowMs += 600000;
  assert.deepEqual(await update(),[]);
  feeds.delete(AFRICA_FEEDS[1].url);
  feeds.set(AFRICA_FEEDS[0].url,item('Breaking election results','new',0));
  assert.deepEqual(await update(),['live-africa']);
  const saved = JSON.parse(read(africa));
  assert.ok(saved.partialRefresh);
  assert.deepEqual(saved.items.map(x=>x.title),['Breaking election results','Ceasefire declared']);
  feeds.clear();
  nowMs += 600000;
  await update();
  const stale = JSON.parse(read(africa));
  assert.ok(stale.staleFallback);
  assert.equal(stale.updatedAt,saved.updatedAt);
  assert.equal(stale.items.length,2);
  assert.deepEqual(await update(),[]);
  assert.equal(read('index.html').split('<!-- LIVE_TRENDING_NEWS_START -->')[0],
    html.split('<!-- LIVE_TRENDING_NEWS_START -->')[0]);
  assert.ok(read('index.html').includes('id="africaFocusGrid"'));
  assert.ok(!read('index.html').includes('id="openAfricaDignityImage"'));
});

test('Africa in focus keeps matched reports and rotates across midnight, 08:00 and 16:00 SAST', () => {
  const start = Date.parse('2026-12-25T23:59:59.999+02:00');
  const period = 8*3600000;
  const items = Array.from({length:16},(_,n)=>({
    id:'id'+n, title:'Regional report '+n, summary:'Details', priority:'high',
    publishedAt:new Date(start-n*60000).toISOString(),
    url:'https://example.org/report/'+n, imageUrl:'https://example.org/photo/'+n+'.jpg',
  }));
  items[15].title='African development finance and trade';
  const first = africaEdition(items,start);
  assert.equal(first.nextChange,start+1);
  assert.equal(first.focus[0].id,'id15');
  const seen = new Set(items.slice(0,4).map(x=>x.imageUrl));
  let current = first;
  for(let turn=0;turn<3;turn++){
    assert.equal(current.focus.length,4);
    for(const card of current.focus){
      assert.ok(items.includes(card));
      assert.ok(!seen.has(card.imageUrl));
      seen.add(card.imageUrl);
    }
    assert.deepEqual(africaEdition(items,current.nextChange-1,current.history).focus,current.focus);
    const next = africaEdition(items,current.nextChange,current.history);
    assert.equal(next.nextChange,current.nextChange+period);
    assert.deepEqual(next.lead,first.lead);
    assert.ok(next.focus.every(item=>!current.focus.includes(item)));
    current=next;
  }
  assert.equal(seen.size,16);
  const small=africaEdition(items.slice(0,8),start);
  const next=africaEdition(items.slice(0,8),start+1,small.history);
  assert.ok(next.focus.every((report,i)=>report.imageUrl!==small.focus[i].imageUrl));
  const duplicates=[...items.slice(0,4),{...items[4],imageUrl:items[1].imageUrl+'?size=400'},
    {...items[5],url:items[0].url+'?share=1'},{...items[6],title:items[2].title},
    {...items[7],publishedAt:'2025-01-01T00:00:00Z'}];
  assert.equal(africaEdition(duplicates,start).focus.length,0);
});

test('Scheduled checks publish a different focus grid even with unchanged RSS and retain it on outage', async t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'nef-focus-'));
  t.after(()=>fs.rmSync(dir,{force:true,recursive:true}));
  for(const d of ['data','public/data'])fs.mkdirSync(path.join(dir,d),{recursive:true});
  const file=(name:string)=>path.join(dir,name);
  fs.copyFileSync('index.html',file('index.html'));
  fs.writeFileSync(file('data/articles-catalog.json'),'[]');
  const html=()=>fs.readFileSync(file('index.html'),'utf8').split('<!-- AFRICA_FOCUS_START -->')[1].split('<!-- AFRICA_FOCUS_END -->')[0];
  const now=Date.parse('2026-12-26T07:50:00+02:00');
  const rss=Array.from({length:12},(_,i)=>`<item><title>Parliament election ${i}</title>
    <link>https://example.com/${i}</link><pubDate>${new Date(now-i*60000).toUTCString()}</pubDate>
    <media:thumbnail url="https://example.com/${i}.jpg"/></item>`).join('');
  const check=(nowMs:number,offline=false)=>refreshBreakingNews({dir,nowMs,
    fetchImpl:async (url:string)=>!offline&&url===AFRICA_FEEDS[0].url
      ?new Response('<rss>'+rss+'</rss>'):new Response('',{status:503})});
  await check(now);
  const initial=html();
  assert.equal(initial.match(/data-africa-focus/g)?.length,4);
  assert.deepEqual(await check(now+60000),[]);
  assert.deepEqual(await check(now+600000),['live-africa']);
  const rotated=html();
  assert.notEqual(rotated,initial);
  assert.equal(rotated.match(/data-africa-focus/g)?.length,4);
  const json=fs.readFileSync(file('data/live-africa.json'),'utf8');
  assert.equal(fs.readFileSync(file('public/data/live-africa.json'),'utf8'),json);
  for(const id of JSON.parse(json).focus.ids)assert.ok(rotated.includes(id));
  await check(now+9*3600000,true);
  assert.equal(html(),rotated);
});
