import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {selectNewsSlides, selectSaWireSlides, newsCaption} from '../live-feed-resilience.js';
import {renderNewsLeads} from '../scripts/homepage-news-slides.mjs';

const now = Date.parse('2026-12-26T23:15:00Z');
function report(id:string, hours:number) {
  return {title:id, publishedAt:new Date(now-hours*3600000).toISOString(),
    desk:'Breaking News Wire', priority:'high', category:'SOUTH AFRICA',
    publisherName:'The Citizen', summary:'News brief', imageUrl:'https://media.citizen.co.za/'+id+'.jpg',
    url:'https://www.citizen.co.za/news/'+id+'/'};
}

test('News lead follows publication time, breaks ties by priority and ignores archive and invalid reports',()=>{
  const items = [
    {...report('older',2),priority:'critical',trendingScore:999},
    report('future',-1), {...report('archive',0),desk:'Intelligence Desk'},
    {...report('unknown',0),url:'https://example.org/'}, {...report('invalid',0),imageUrl:'javascript:void(0)'},
    {...report('missing',0),publishedAt:''}, report('current',1),
    {...report('breaking',1),priority:'critical',category:'WORLD'},
    {...report('copy',1),title:'CURRENT'}, report('current',3), report('expired',24)
  ];
  const all = selectNewsSlides({items},now);
  assert.deepEqual(all.map(s=>s.title),['breaking','current','older']);
  assert.equal(selectSaWireSlides({items},now)[0].title,'current');
  assert.match(newsCaption(all[0],now),/^BREAKING .*27 Dec.*00:15 SAST$/);
});

test('An outage keeps one dated saved story without a breaking label',()=>{
  const saved = selectNewsSlides({items:[report('old',50),{...report('last',25),priority:'critical'}]},now);
  assert.equal(saved.length,1);
  assert.equal(saved[0].title,'last');
  assert.match(newsCaption(saved[0],now),/^SAVED REPORT/);
});

test('Pre-rendered slides keep the headline, publisher link and photo together on every build',()=>{
  const original = readFileSync('index.html','utf8');
  const wire = {items:[report('earlier',2),{...report('first',1),title:'Schools & libraries "$&"'}]};
  const html = renderNewsLeads(original,wire,now);
  for (const id of ['heroSlide','saNewsSlide']) {
    assert.ok(html.includes('id="'+id+'Title">Schools &amp; libraries &quot;$&amp;&quot;<'));
    assert.match(html,new RegExp('<img [^>]*id="'+id+'Img"[^>]*src="https://media.citizen.co.za/first.jpg"'));
  }
  assert.ok(html.includes('href="'+wire.items[1].url+'" id="heroSlideLink"'));
  assert.equal(renderNewsLeads(html,wire,now)===html,true);
  assert.equal(renderNewsLeads(html,null,now)===html,true);
});
