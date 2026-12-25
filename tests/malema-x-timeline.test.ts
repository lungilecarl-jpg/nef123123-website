import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { syncIndexHtmlLiveTrendingCards } from '../scripts/update-daily-wire.mjs';

test('X timeline is one persistent resource next to EFF with an official direct link and no automatic third-party iframe',()=>{
  for(const file of ['index.html','dist/index.html']){
    const html=fs.readFileSync(file,'utf8');
    const matches=[...html.matchAll(/<article\b[^>]*id="malemaXCard"[^>]*>[\s\S]*?<\/article>/g)];
    assert.equal(matches.length,1,file);
    const card=matches[0][0];
    assert.ok(html.indexOf('<!-- LIVE_TRENDING_NEWS_END -->')<matches[0].index!,file);
    assert.match(html,/<\/article>\s*<article\b[^>]*id="malemaXCard"/);
    assert.ok(card.includes('Julius Sello Malema')&&card.includes('https://x.com/Julius_S_Malema'));
    assert.ok(card.includes('id="malemaXLoad"')&&card.includes('id="malemaXStop"'));
    assert.ok(!card.includes('<iframe')&&!card.includes('data-live-trending-card'));
    assert.match(card,/<a\b[^>]*id="malemaXProfileLink"[^>]*href="https:\/\/x\.com\/Julius_S_Malema"[^>]*>[\s\S]*?<img\b[^>]*src="\/assets\/malema-x-portrait\.jpg"[\s\S]*?<h3\b[^>]*>Julius Sello Malema<\/h3>[\s\S]*?<\/a>/);
    assert.match(card,/<div\b[^>]*id="malemaXTimeline"[^>]*hidden/);
  }
  const photo=fs.readFileSync('public/assets/malema-x-portrait.jpg');
  assert.ok(photo[0]===0xff&&photo[1]===0xd8&&photo.length>10000,'Expected a real JPEG photograph');
  assert.deepEqual(fs.readFileSync('assets/malema-x-portrait.jpg'),photo);
  assert.deepEqual(fs.readFileSync('dist/assets/malema-x-portrait.jpg'),photo);
  const wrapper=fs.readFileSync('public/x-malema-timeline.html','utf8');
  assert.equal(fs.readFileSync('x-malema-timeline.html','utf8'),wrapper);
  assert.equal(fs.readFileSync('dist/x-malema-timeline.html','utf8'),wrapper);
  assert.match(wrapper,/screenName:'Julius_S_Malema'/);
  assert.match(wrapper,/https:\/\/platform\.twitter\.com\/widgets\.js/);
  assert.match(wrapper,/dnt:true/);
  assert.match(wrapper,/noindex, nofollow/);
  assert.ok(fs.readFileSync('privacy.html','utf8').includes('Optional X timeline'));
});
test('Daily regeneration preserves all X card markup and the resource pair',()=>{
  const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'nef-x-'));
  try{
    const original=fs.readFileSync('index.html','utf8'),file=path.join(tmp,'index.html');
    const snapshot=JSON.parse(fs.readFileSync('public/data/live-trending-wire.json','utf8'));
    fs.writeFileSync(file,original);syncIndexHtmlLiveTrendingCards(snapshot,file);
    const next=fs.readFileSync(file,'utf8'),card=(html:string)=>html.match(/<article\b[^>]*id="malemaXCard"[^>]*>[\s\S]*?<\/article>/)?.[0];
    assert.ok(card(original));assert.equal(card(next),card(original));
    assert.equal((next.match(/data-live-trending-card="true"/g)||[]).length,5);
  }finally{fs.rmSync(tmp,{recursive:true,force:true});}
});
