import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import test from 'node:test';
import {
  cleanFeedText, httpsUrl, wpDate, propertyFromWp, propertyFromRss,
  normalizePropertyItems, choosePropertySnapshot, propertySnapshotStatus, fetchWithTimeout,
  selectSaWireSlides,
} from '../live-feed-resilience.js';
import {makePropertySnapshot, renderPropertyFallback, prehydrateHomepage} from '../scripts/update-daily-real-estate.mjs';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const now=Date.parse('2026-12-24T15:00:00Z');
const item={title:'Property market report',excerpt:'A report on property.',sourceUrl:'https://businesstech.co.za/news/property/123/sample/',publishedDate:'2026-12-23T12:00:00Z',thumbnailUrl:'https://businesstech.co.za/image.jpg'};
const previous={retrievedAt:'2026-12-23T12:00:00Z',items:[item]};

test('RE: source links, titles, images, publication dates and duplicate records are normalized',()=>{
  assert.equal(httpsUrl('javascript:alert(1)'), '');
  assert.equal(cleanFeedText('<script>bad</script><b>Rock &amp; roll</b>'),'Rock & roll');
  assert.equal(cleanFeedText('&#999999999999;'),'');
  assert.equal(wpDate({date_gmt:'2026-12-24T09:00:00'}),'2026-12-24T09:00:00.000Z');
  assert.equal(wpDate({date:'2026-12-24T09:00:00'}),'2026-12-24T07:00:00.000Z');
  const result=normalizePropertyItems([item,{...item,sourceUrl:item.sourceUrl+'?utm=test'}, {...item,sourceUrl:'https://untrusted.example/property/'},{...item,sourceUrl:'javascript:alert(1)'},{...item,publishedDate:'invalid'},{...item,publishedDate:'2027-12-01T00:00:00Z'}],now);
  assert.equal(result.length,1);
  assert.equal(result[0].sourceName,'BusinessTech SA');
  assert.equal(result[0].publishedDate,'2026-12-23T12:00:00.000Z');
});

test('RE: WordPress and RSS feeds preserve only valid and relevant publisher records',()=>{
  const wp=propertyFromWp([{title:{rendered:item.title},excerpt:{rendered:item.excerpt},link:item.sourceUrl,date_gmt:'2026-12-23T12:00:00'}],now);
  assert.equal(wp.length,1);
  const rss=propertyFromRss('<rss><channel><item><title>New housing development</title><description><![CDATA[<p>New property development</p>]]></description><link>https://www.citizen.co.za/business/housing/</link><pubDate>Wed, 23 Dec 2026 12:00:00 GMT</pubDate></item><item><title>Football results</title><link>https://www.citizen.co.za/business/sports/</link><pubDate>Wed, 23 Dec 2026 12:00:00 GMT</pubDate></item></channel></rss>',now);
  assert.equal(rss.length,1);
  assert.equal(rss[0].sourceName,'The Citizen');
});

test('RE: unavailable sources retain previous reports and genuine retrieval timestamp',()=>{
  const kept=makePropertySnapshot([],previous,now);
  assert.equal(kept?.retrievedAt,'2026-12-23T12:00:00.000Z');
  assert.equal(propertySnapshotStatus(kept,now),'stale');
  const updated=makePropertySnapshot([{...item,title:'Another report',sourceUrl:'https://www.citizen.co.za/business/property-update/'}],previous,now);
  assert.equal(updated?.items.length,2);
  assert.equal(updated?.retrievedAt,new Date(now).toISOString());
  assert.equal(choosePropertySnapshot([previous,updated],now)?.retrievedAt,updated?.retrievedAt);
  assert.equal(makePropertySnapshot([],null,now),null);
});

test('RES: timeout covers a stalled body as well as initial request',async()=>{
  const never=()=>new Promise(()=>{});
  await assert.rejects(fetchWithTimeout('https://example.com',{timeout:20,fetchImpl:never}),/timeout/i);
  await assert.rejects(fetchWithTimeout('https://example.com',{timeout:20,fetchImpl:async()=>({ok:true,json:never}) as Response}),/timeout/i);
  await assert.rejects(fetchWithTimeout('https://example.com',{fetchImpl:async()=>({ok:false,status:503}) as Response}),/503/);
});

test('RES: saved SA news requires a trustworthy dated publisher link and an image',()=>{
  const wire={items:[{desk:'Breaking News Wire',category:'BREAKING NEWS WIRE | SOUTH AFRICA',title:'Saved news',summary:'Summary',externalUrl:'https://www.citizen.co.za/news/south-africa/story/',publishedAt:'2026-12-23T12:00:00Z',imageUrl:'https://www.citizen.co.za/saved.jpg',publisherName:'The Citizen'}]};
  assert.equal(selectSaWireSlides(wire,now).length,1);
  assert.equal(selectSaWireSlides({items:[{...wire.items[0],externalUrl:'javascript:bad'}]},now).length,0);
  const fallback=renderPropertyFallback(previous,now);
  assert.ok(fallback.includes('BusinessTech SA'));
  assert.ok(fallback.includes('href="https://businesstech.co.za/news/property/123/sample/"'));
  const html='<h3 id="saNewsSlideTitle">Loading</h3><p id="realEstateSnapshotMeta">Loading</p><!-- REAL_ESTATE_NEWS_START --><!-- REAL_ESTATE_NEWS_END -->';
  const hydrated=prehydrateHomepage(html,previous,wire,now);
  assert.ok(hydrated.includes('Saved news'));
  assert.ok(hydrated.includes('Property market report'));
});

test('RES: actual build has identical saved snapshots and genuine pre-rendered fallback cards',()=>{
  const paths=['data/live-real-estate.json','public/data/live-real-estate.json','dist/data/live-real-estate.json'];
  const files=paths.map(p=>fs.readFileSync(path.join(root,p),'utf8'));
  assert.ok(files.every(x=>x===files[0]));
  const parsed=JSON.parse(files[0]);
  assert.ok(parsed.items.length>0,'Expected seeded last-known publisher reports');
  for(const name of ['index.html','dist/index.html']){
    const html=fs.readFileSync(path.join(root,name),'utf8');
    assert.ok(html.includes('id="realEstateSnapshotMeta"'));
    assert.ok(html.includes('REAL_ESTATE_NEWS_START')||html.includes('Saved property reports'));
    assert.ok(!html.includes('Loading live South Africa property reports'));
    assert.ok(!html.includes('Loading latest South Africa news slides'));
    assert.ok(html.includes('sport-news-item'));
    assert.ok(html.includes('id="openConsentSettingsBtn"'));
  }
});


test('RE: local Express API and static snapshot return the same last-known reports',async()=>{
  const {createApp}=await import('../server.ts');
  const http=await import('node:http');
  const app=await createApp({attachFrontend:false});
  const srv=http.createServer(app);
  await new Promise<void>(resolve=>srv.listen(0,'127.0.0.1',resolve));
  try{
    const addr=srv.address();
    assert.ok(addr&&typeof addr==='object');
    const base='http://127.0.0.1:'+addr.port;
    const a=await fetch(base+'/api/markets/real-estate'),b=await fetch(base+'/data/live-real-estate.json');
    assert.equal(a.status,200);assert.equal(b.status,200);
    assert.deepEqual(await a.json(),await b.json());
  }finally{await new Promise<void>((resolve,reject)=>srv.close(error=>error?reject(error):resolve()));}
});
