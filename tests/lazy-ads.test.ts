import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {isElementInViewport,normalizeAffiliateProducts,affiliateSnapshotLabel} from '../live-feed-resilience.js';
import {renderLiveTrendingAdsCardsHtml,syncIndexHtmlLiveTrendingAds} from '../scripts/update-daily-ads.mjs';

const product=(i:number,overrides={})=>{
  const asin='B0TEST'+String(i).padStart(4,'0');
  return {asin,title:'Fixture product '+i,description:'Fixture description',imageUrl:'https://m.media-amazon.com/images/I/product.jpg',
    url:'https://www.amazon.com/dp/'+asin+'?tag=nef123123-20',brandBadge:'AMAZON · 95% OFF',priceLabel:'Limited time deal',...overrides};
};
test('LAZY-1. Network and carousel viewport checks distinguish onscreen, nearby and offscreen content',()=>{
  const box=(top:number,bottom:number,width=100)=>({getBoundingClientRect:()=>({top,bottom,width,height:bottom-top,left:0,right:width})});
  assert.equal(isElementInViewport(box(10,110),0,390,844),true);
  assert.equal(isElementInViewport(box(1000,1100),0,390,844),false);
  assert.equal(isElementInViewport(box(1000,1100),600,390,844),true);
  assert.equal(isElementInViewport(box(1600,1700),600,390,844),false);
  assert.equal(isElementInViewport(box(-300,-200),0,390,844),false);
  assert.equal(isElementInViewport(box(0,100,0),600,390,844),false);
});
test('LAZY-2. Affiliate updates preserve the correct Amazon product, Associates tag and image host',()=>{
  const a=product(1);
  const candidates=[a,a,product(2,{url:'https://amazon.com.evil.example/dp/B0TEST0002?tag=nef123123-20'}),
    product(3,{url:'https://www.amazon.com/dp/B0TEST0003?tag=another-tag'}),product(4,{imageUrl:'https://evil.example/photo.jpg'}),
    product(5,{url:'https://www.amazon.com/dp/B0TEST0006?tag=nef123123-20'}),product(6,{url:'https://www.amazon.com/dp/B0TEST0006?tag=nef123123-20&tag=another-tag'}),
    product(7)];
  assert.deepEqual(normalizeAffiliateProducts(candidates).map(i=>i.asin),['B0TEST0001','B0TEST0007']);
  assert.equal(normalizeAffiliateProducts(Array.from({length:20},(_,i)=>product(i))).length,7);
});
test('LAZY-3. Generated placements keep clear affiliate labels and omit unverified scarcity claims',()=>{
  const items=Array.from({length:7},(_,i)=>product(i));
  const html=renderLiveTrendingAdsCardsHtml(items);
  assert.equal((html.match(/Amazon (?:US|UK|Germany) · Ad/g)||[]).length,7);
  assert.equal((html.match(/noopener noreferrer sponsored/g)||[]).length,7);
  assert.doesNotMatch(html,/95% OFF|Limited time deal/);
  assert.match(affiliateSnapshotLabel({updatedAt:'2026-12-20T12:00:00Z',staleFallback:true},Date.parse('2026-12-24T00:00:00Z')),/SAST · saved list/);
});
test('LAZY-4. A partial or unsafe edition cannot replace the pre-rendered advertising grid',()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'nef-ads-'));
 try{
  const file=path.join(dir,'index.html');
  const original=fs.readFileSync(new URL('../index.html',import.meta.url),'utf8');
  fs.writeFileSync(file,original);
  const items=Array.from({length:7},(_,i)=>product(i));
  assert.equal(syncIndexHtmlLiveTrendingAds({hasLatestProducts:true,items:items.slice(0,3)},file),false);
  assert.equal(fs.readFileSync(file,'utf8'),original);
  assert.equal(syncIndexHtmlLiveTrendingAds({hasLatestProducts:true,items,updatedAt:'2026-12-20T12:00:00Z'},file),true);
  const changed=fs.readFileSync(file,'utf8');
  assert.match(changed,/id="adSnapshotMeta" data-retrieved-at="2026-12-20T12:00:00.000Z"/);
  assert.match(changed,/id="adSlidePrice">Check current price/);
  assert.match(changed,/id="adSlideBrand">SPONSORED \| AMAZON AFFILIATE/);
 }finally{fs.rmSync(dir,{recursive:true,force:true});}
});
