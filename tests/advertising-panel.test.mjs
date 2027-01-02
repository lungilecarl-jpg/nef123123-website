import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { affiliateEdition, affiliateGrid, storePreviews } from '../live-feed-resilience.js';
import { syncIndexHtmlLiveTrendingAds } from '../scripts/update-daily-ads.mjs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const page=fs.readFileSync(new URL('../index.html',import.meta.url),'utf8');
const items=Array.from({length:24},(_,i)=>{
  const asin='B0123456'+String(i).padStart(2,'0');
  return {asin,title:'Hair shampoo '+i,url:'https://www.amazon.com/dp/'+asin+'?tag=nef123123-20',imageUrl:'https://m.media-amazon.com/images/I/product'+i+'.jpg'};
});

test('regional previews and the grid stay distinct across rotations',()=>{
  let previous=[];
  for(let hour=0;hour<144;hour+=6){
    const now=Date.UTC(2026,11,30,hour);
    const previews=storePreviews(now);
    assert.deepEqual(previews.map(x=>x.market),['uk','us','de']);
    const all=[...previews,...affiliateGrid(affiliateEdition(items,now),now)];
    for(const field of ['asin','title','imageUrl','url'])assert.equal(new Set(all.map(x=>x[field])).size,13);
    assert.equal(all.filter(x=>x.title.startsWith('Hair shampoo')).length,1);
    all.forEach((x,i)=>{
      const url=new URL(x.url);
      assert.equal(url.searchParams.get('tag'),{us:'nef123123-20',uk:'nef123123-21',de:'nef12312302-21'}[x.market]);
      assert.notEqual(previous[i]?.asin,x.asin);
    });
    previous=all;
  }
});

test('scheduled refresh preserves the enquiry and store links',()=>{
  const dir=fs.mkdtempSync(join(tmpdir(),'nef-ads-'));
  try{
    const path=join(dir,'index.html');
    fs.writeFileSync(path,page);
    for(const now of [Date.UTC(2027,1,1),Date.UTC(2027,1,1,6)]){
      syncIndexHtmlLiveTrendingAds({items,updatedAt:new Date(now).toISOString(),hasLatestProducts:true},path,now);
      const html=fs.readFileSync(path,'utf8');
      const panel=html.split('<aside id="advertise"')[1].split('</aside>')[0];
      assert.ok(panel.includes('data-sponsor-email href="mailto:info@nef123123.co.za?'));
      assert.equal(panel.match(/class="market-deals"/g).length,3);
      assert.equal(panel.match(/class="market-product"/g).length,3);
      assert.equal(html.match(/data-live-ad-asin=/g).length,10);
      for(const item of storePreviews(now))assert.ok(panel.includes(item.url.replaceAll('&','&amp;')));
    }
  }finally{fs.rmSync(dir,{recursive:true,force:true});}
});
