import test from 'node:test';
import assert from 'node:assert/strict';
import { affiliateOfferDisplay, mergeAffiliateOffers, normalizeAffiliateOffer, AFFILIATE_OFFER_MAX_AGE_MS } from '../live-feed-resilience.js';
import { selectCreatorOffer, fetchCreatorOffers } from '../scripts/amazon-creator-offers.mjs';

const now=Date.parse('2026-12-24T10:00:00Z');
const checkedAt=new Date(now).toISOString();
const fx={base:'USD',date:'2026-12-24',rates:{ZAR:18}};
const asin='B0TEST0001';
const item={asin,title:'Verified fixture product',url:'https://www.amazon.com/dp/'+asin+'?tag=nef123123-20',imageUrl:'https://m.media-amazon.com/images/I/photo.jpg'};
const listing={availability:{type:'IN_STOCK'},condition:{value:'New'},isBuyBoxWinner:true,violatesMAP:false,
  price:{money:{currency:'USD',amount:60},savingBasis:{money:{currency:'USD',amount:80}},savings:{money:{currency:'USD',amount:20},percentage:25}}};
const quote=()=>selectCreatorOffer({offersV2:{listings:[listing]}},checkedAt,fx);

test('Verified Amazon offers show USD, indicative ZAR and real savings until they expire',()=>{
  const offer=quote();
  assert.ok(offer);
  const d=affiliateOfferDisplay(offer,now);
  assert.equal(d.price,'$60.00 USD · ≈ R1,080.00 ZAR');
  assert.equal(d.discount,'25% off');
  assert.match(d.checked,/SAST.*FX 2026-12-24/);
  assert.equal(affiliateOfferDisplay(offer,now+AFFILIATE_OFFER_MAX_AGE_MS).discount,'');
  assert.match(affiliateOfferDisplay(offer,now+AFFILIATE_OFFER_MAX_AGE_MS).price,/Check current price/);
  assert.equal(normalizeAffiliateOffer({...offer,source:'scraped-product-page'},now),null);
  assert.equal(normalizeAffiliateOffer({...offer,checkedAt:new Date(now+3600000).toISOString()},now),null);
  assert.equal(affiliateOfferDisplay({...offer,zarRate:null},now).price,'$60.00 USD · ZAR unavailable');
  assert.equal(mergeAffiliateOffers([item],{items:[{asin,offer}]},now)[0].offer?.amount,60);
  assert.equal(mergeAffiliateOffers([{...item,asin:'B0TEST0002'}],{items:[{asin,offer}]},now)[0].offer,null);
});

test('Creator offer selection excludes MAP prices, member/subscription-only, expired deals, used or unavailable items',()=>{
  for(const invalid of [
    {...listing,violatesMAP:true},{...listing,condition:{value:'Used'}},{...listing,availability:{type:'OUT_OF_STOCK'}},
    {...listing,dealDetails:{accessType:'PRIME_EXCLUSIVE'}},{...listing,type:'SUBSCRIBE_AND_SAVE'},
    {...listing,dealDetails:{accessType:'ALL',endTime:new Date(now-1).toISOString()}},
    {...listing,price:{money:{currency:'EUR',amount:60}}},
  ])assert.equal(selectCreatorOffer({offersV2:{listings:[invalid]}},checkedAt,fx),null);
  const endTime=new Date(now+300000).toISOString();
  const offer=selectCreatorOffer({offersV2:{listings:[{...listing,dealDetails:{accessType:'ALL',endTime}}]}},checkedAt,fx);
  assert.equal(offer?.validUntil,endTime);
  assert.equal(selectCreatorOffer({offersV2:{listings:[{...listing,price:{money:{currency:'USD',amount:60},savings:{percentage:25}}}]}},checkedAt,fx)?.discountPercent,null);
});

test('Creator API integration is opt-in and uses fixed endpoints without storing secrets',async()=>{
  let calls=0;
  const noCredentials=await fetchCreatorOffers([item],{env:{},now,fetchImpl:async()=>{calls++;throw Error('unexpected')}});
  assert.equal(calls,0);assert.deepEqual(noCredentials.items,[]);
  const requests:string[]=[];
  const mock=async(url:string,options:any)=>{
    requests.push(url);
    if(url.includes('/auth/o2/token')){
      assert.equal(JSON.parse(options.body).scope,'creatorsapi::default');
      return new Response(JSON.stringify({access_token:'fixture-token'}));
    }
    if(url.includes('/getItems')){
      assert.equal(options.headers.Authorization,'Bearer fixture-token');
      assert.deepEqual(JSON.parse(options.body).itemIds,[asin]);
      return new Response(JSON.stringify({itemsResult:{items:[{asin,offersV2:{listings:[listing]}}]}}));
    }
    return new Response(JSON.stringify(fx));
  };
  const result=await fetchCreatorOffers([item],{now,env:{AMAZON_CREATORS_CLIENT_ID:'fixture-id',AMAZON_CREATORS_CLIENT_SECRET:'fixture-secret'},fetchImpl:mock});
  assert.deepEqual(result.items.map(x=>x.asin),[asin]);
  assert.equal(result.items[0].offer.amount,60);
  assert.equal(result.items[0].offer.zarRate,18);
  assert.equal(requests.length,3);
  assert.ok(!JSON.stringify(result).includes('fixture-secret')&&!JSON.stringify(result).includes('fixture-token'));
});

import {affiliateEdition, affiliateGrid, nextAffiliateChange} from '../live-feed-resilience.js';
import {selectProductScene} from '../scripts/amazon-creator-offers.mjs';

test('Ten products change every six hours on SAST boundaries, even with the same saved feed',()=>{
  const products=Array.from({length:12},(_,i)=>{
    const asin='B0TEST'+String(i).padStart(4,'0');
    return {...item,asin,url:'https://www.amazon.com/dp/'+asin+'?tag=nef123123-20'};
  });
  const start=Date.parse('2026-12-25T00:00:00+02:00');
  const step=6*3600000;
  const ids=(t:number)=>affiliateEdition(products,t).map(p=>p.asin);
  for(let t=start;t<start+4*step;t+=step){
    const current=ids(t);
    assert.equal(new Set(current).size,10);
    assert.deepEqual(ids(t+step-1),current);
    assert.equal(nextAffiliateChange(t),t+step);
    assert.ok(ids(t+step).every(id=>!current.includes(id)));
    assert.ok(affiliateEdition(products,t).every(p=>new URL(p.url).searchParams.get('tag')==='nef123123-20'));
  }
  assert.deepEqual(affiliateEdition(products.slice(0,6)),[]);
});

test('Only same-product, fresh Amazon alternate photos are displayed',()=>{
  const url='https://m.media-amazon.com/images/I/scene.jpg';
  const variant=(url:string,width=720)=>({large:{url,width,height:480}});
  const sceneUrl=selectProductScene({images:{variants:[variant('https://example.org/img.jpg'),variant(url,300),variant(url)]}});
  assert.equal(sceneUrl,url);
  const snapshot={checkedAt,items:[{asin,sceneUrl}]};
  assert.equal(mergeAffiliateOffers([item],snapshot,now)[0].sceneUrl,url);
  assert.equal(mergeAffiliateOffers([{...item,asin:'B0TEST0002'}],snapshot,now)[0].sceneUrl,'');
  assert.equal(mergeAffiliateOffers([item],snapshot,now+86400000)[0].sceneUrl,'');
});

test('All three stores share ten cards equally over three six-hour editions',()=>{
  const stores = {
    us: ['www.amazon.com','nef123123-20'],
    uk: ['www.amazon.co.uk','nef123123-21'],
    de: ['www.amazon.de','nef12312302-21'],
  };
  const totals={us:0,uk:0,de:0};
  const products=Array.from({length:10},(_,i)=>{
    const asin='B0TEST'+String(i).padStart(4,'0');
    return {...item,asin,title:'Sony WH-CH530 Wireless Headphones',url:'https://www.amazon.com/dp/'+asin+'?tag=nef123123-20',offer:quote()};
  });
  for(let i=0;i<3;i++){
    const counts={us:0,uk:0,de:0};
    const grid=affiliateGrid(products,now+i*6*3600000);
    assert.equal(grid.length,10);
    for(const card of grid){
      const key=card.market as keyof typeof stores;
      const [host,tag]=stores[key];
      const url=new URL(card.url);
      assert.equal(url.origin,'https://'+host);
      assert.deepEqual(url.searchParams.getAll('tag'),[tag]);
      if(key==='us'){
        assert.equal(url.pathname,'/dp/'+card.asin);
        if(i===0)assert.equal(card.offer.amount,60);
      }else{
        assert.equal(url.pathname,'/s');
        assert.equal(url.searchParams.get('k'),'Sony WH-CH530');
        assert.equal(card.offer,null);
      }
      counts[key]++;
      totals[key]++;
    }
    assert.deepEqual(Object.values(counts).sort(),[3,3,4]);
  }
  assert.deepEqual(totals,{us:10,uk:10,de:10});
  assert.deepEqual(affiliateGrid([{...item,url:item.url+'&tag=wrong'}],now),[]);
});
