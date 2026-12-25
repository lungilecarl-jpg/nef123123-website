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
  assert.ok(read('index.html').includes('id="openAfricaDignityImage"'));
});
