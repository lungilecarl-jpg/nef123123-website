import test from 'node:test';
import assert from 'node:assert/strict';
import {placeRecallBrief,orderEdition, publisherKey,beat} from '../news-edition.js';
import {selectNewsSlides} from '../live-feed-resilience.js';
import {fetchWireFeeds,DEFAULT_BREAKING_WIRE_FEEDS as feeds,buildResilientWireSnapshot,renderLiveTrendingMsnCardsHtml} from '../scripts/update-daily-wire.mjs';
const now=Date.parse('2026-12-29T08:00:00Z');
const report=(name,i,title='Cabinet report')=>({title:title+' '+i,url:'https://'+name+'/'+i,priority:'high',publishedAt:new Date(now-i*60000).toISOString(),desk:'Breaking News Wire',imageUrl:'https://images.example.org/news.jpg',publisherName:name});
test('16 headlines share space even when one publisher sends 35 newer reports',()=>{
 const pool=Array.from({length:35},(_,i)=>report('dailymaverick.co.za',i));
 for(const host of ['groundup.org.za','citizen.co.za','mg.co.za','sabcnews.com'])
  for(let i=0;i<6;i++)pool.push(report(host,pool.length,i?'Community housing':'EFF policy'));
 const edition=buildResilientWireSnapshot([],[{status:'available',items:pool}],null,now);
 const first=edition.items.slice(0,16);
 assert.equal(first.length,16);
 assert.equal(new Set(first.map(publisherKey)).size,5);
 assert.equal(first.filter(i=>beat(i)==='parliament').length,4);
 assert.ok(first.filter(i=>publisherKey(i)==='Daily Maverick').length<=4);
 assert.equal(renderLiveTrendingMsnCardsHtml(edition).match(/data-live-trending-card/g).length,16);
 assert.equal(new Set(selectNewsSlides(edition,now).map(publisherKey)).size,5);
});
test('tracking links and repeated headlines collapse while different stories survive',()=>{
 const one=report('citizen.co.za',1);
 assert.equal(orderEdition([one,{...one,title:'Edited',url:one.url+'?utm_source=test'},{...one,url:'https://mg.co.za/news'},report('citizen.co.za',2)],now).length,2);
});
test('official statement is attributed, off-domain link and unrelated world story excluded',async()=>{
 const selected=feeds.filter(i=>['eff-site','bbc-world','mg'].includes(i.id));
 const rows=await fetchWireFeeds(selected,{nowMs:now,fetchImpl:async url=>{
  if(url.includes('mg.co.za'))throw Error('offline');
  const rss=(link,title)=>'<item><title>'+title+'</title><link>'+link+'</link><pubDate>Tue, 29 Dec 2026 07:00:00 GMT</pubDate><description>Details</description></item>';
  return new Response(url.includes('effonline')?rss('https://effonline.org/statement','EFF welcomes housing project')+rss('https://fake.org/post','EFF statement'):rss('https://www.bbc.com/world','Foreign election')+rss('https://www.bbc.com/trade','South Africa trade'));
 }});
 const eff=rows.find(i=>i.id==='eff-site');
 assert.equal(eff.items.length,1);
 assert.match(eff.items[0].summary,/^EFF statement/);
 assert.equal(eff.items[0].priority,'high');
 assert.equal(rows.find(i=>i.id==='bbc-world').items.length,1);
 assert.equal(rows.find(i=>i.id==='mg').status,'unavailable');
});

import {matchesNewsTopic} from '../news-edition.js';
test('topics can overlap, including a party proposal on land in Parliament',()=>{
 const proposal={title:'EFF presents land reform plan in Parliament'};
 for (const topic of ['all','eff','justice','parliament']) assert.ok(matchesNewsTopic(proposal,topic));
 assert.equal(matchesNewsTopic({title:'Effective reforms'},'eff'),false);
 assert.ok(matchesNewsTopic({title:'SA export tariffs'},'world'));
 assert.ok(matchesNewsTopic({title:'SADC talks'},'africa'));
});
test('official WordPress alternative ignores stale announcements and uses a relevant thumbnail',async()=>{
 const feed=feeds.find(f=>f.id==='eff-site:wp');
 const posts=[28,14].map(day=>({title:{rendered:'EFF statement on housing'},link:'https://effonline.org/statement-'+day+'/',date_gmt:'2026-12-'+day+'T09:00:00',excerpt:{rendered:'The party proposes new housing.'}}));
 const [response]=await fetchWireFeeds([feed],{nowMs:now,fetchImpl:async()=>Response.json(posts)});
 assert.equal(response.items.length,1);
 assert.match(response.items[0].imageUrl,/eff-assistance-logo/);
});

test('recall brief replaces the oldest visible slot once and ages out', () => {
  const pool = Array.from({length:32}, (_,i) => report('example.org',i));
  const edition = placeRecallBrief(pool,16);
  assert.equal(edition.length, pool.length);
  assert.equal(edition[0].url, '/brief/eff-arya-enalapril-recall/');
  assert.ok(!edition.includes(pool[15]));
  assert.deepEqual(edition.slice(16),pool.slice(16));
  assert.deepEqual(placeRecallBrief(edition,16),edition);
  const html = renderLiveTrendingMsnCardsHtml({items:edition});
  assert.equal(html.match(/data-live-trending-card=/g).length,16);
  assert.equal(html.match(/data-wire-id="desk:eff-arya-enalapril-recall"/g).length,1);
  const newer = pool.map(item => ({...item,publishedAt:'2026-12-30T11:00:00Z'}));
  assert.deepEqual(placeRecallBrief(newer,16),newer);
});
