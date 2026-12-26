// Get authorized product offers only at deployment time. Never write credentials,
// tokens or restricted, short-lived offer data to the repository or source HTML.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { AFFILIATE_CARD_LIMIT, affiliateEdition, affiliateImageUrl, normalizeAffiliateProducts, normalizeAffiliateOffer, AFFILIATE_OFFER_MAX_AGE_MS } from '../live-feed-resilience.js';

const TOKEN_URLS={
  '3.1':'https://api.amazon.com/auth/o2/token',
  '3.2':'https://api.amazon.co.uk/auth/o2/token',
  '3.3':'https://api.amazon.co.jp/auth/o2/token',
};
const API_URL='https://creatorsapi.amazon/catalog/v1/getItems';
const FX_URL='https://api.frankfurter.dev/v1/latest?base=USD&symbols=ZAR';

export function selectCreatorOffer(item,checkedAt,fx){
  const now=Date.parse(checkedAt);
  for(const listing of item?.offersV2?.listings||[]){
    const price=listing?.price, money=price?.money, deal=listing?.dealDetails;
    const available=String(listing?.availability?.type||'').replaceAll('_','').toUpperCase();
    if(listing?.isBuyBoxWinner!==true||listing.violatesMAP!==false||
      !['INSTOCK','INSTOCKSCARCE'].includes(available)||String(listing.condition?.value).toLowerCase()!=='new'||
      money?.currency!=='USD'||!Number.isFinite(money.amount)||money.amount<=0)continue;
    // Do not advertise member-only, subscribe-and-save, or expired discounts.
    if(/subscribe/i.test(String(listing.type||''))||(deal?.accessType&&deal.accessType!=='ALL'))continue;
    const start=deal?.startTime?Date.parse(deal.startTime):null;
    const end=deal?.endTime?Date.parse(deal.endTime):null;
    if((deal?.startTime&&(!Number.isFinite(start)||start>now))||
      (deal?.endTime&&(!Number.isFinite(end)||end<=now)))continue;
    const expires=Math.min(now+AFFILIATE_OFFER_MAX_AGE_MS,end??Infinity);
    const basis=price.savingBasis?.money;
    const savings=price.savings;
    const percent=basis?.currency==='USD'&&basis.amount>money.amount&&savings?.money?.currency==='USD'&&
      Number.isFinite(savings.money.amount)&&savings.money.amount>0&&Number.isInteger(savings.percentage)&&
      Math.abs(savings.money.amount-(basis.amount-money.amount))<0.03?savings.percentage:null;
    return normalizeAffiliateOffer({source:'amazon-creators-api',currency:'USD',amount:money.amount,
      checkedAt,validUntil:new Date(expires).toISOString(),discountPercent:percent,
      zarRate:fx?.rates?.ZAR,zarRateDate:fx?.date},now);
  }
  return null;
}
// Only use wide alternative photos from the same Amazon listing.
export function selectProductScene(item){
  const variants=item?.images?.variants;
  if(!Array.isArray(variants))return '';
  for(const variant of variants){
    const photo=variant?.large;
    if(photo?.width>=400&&photo.height>=250&&photo.width>=photo.height*1.1&&photo.width<=photo.height*2){
      const url=affiliateImageUrl(photo.url);
      if(url)return url;
    }
  }
  return '';
}

export async function fetchCreatorOffers(items,{env=process.env,fetchImpl=globalThis.fetch,now=Date.now()}={}){
  const checkedAt=new Date(now).toISOString();
  const result={checkedAt,items:[]};
  const clientId=env.AMAZON_CREATORS_CLIENT_ID,clientSecret=env.AMAZON_CREATORS_CLIENT_SECRET;
  const tokenUrl=TOKEN_URLS[env.AMAZON_CREATORS_CREDENTIAL_VERSION||'3.1'];
  const asins=normalizeAffiliateProducts(items,AFFILIATE_CARD_LIMIT).map(item=>item.asin);
  if(!clientId||!clientSecret||!tokenUrl||!asins.length)return result;
  const read=async(url,options={})=>{
    const res=await fetchImpl(url,{...options,redirect:'error',signal:AbortSignal.timeout(10000)});
    if(!res.ok)throw new Error('Authorized feed unavailable');
    return await res.json();
  };
  try{
    const token=await read(tokenUrl,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({
      grant_type:'client_credentials',client_id:clientId,client_secret:clientSecret,scope:'creatorsapi::default'
    })});
    if(typeof token?.access_token!=='string'||!token.access_token)return result;
    const [payload,fx]=await Promise.all([
      read(API_URL,{method:'POST',headers:{Authorization:'Bearer '+token.access_token,'Content-Type':'application/json','x-marketplace':'www.amazon.com'},
        body:JSON.stringify({itemIds:asins,itemIdType:'ASIN',marketplace:'www.amazon.com',partnerTag:'nef123123-20',
          resources:['images.variants.large','offersV2.listings.price','offersV2.listings.availability','offersV2.listings.condition','offersV2.listings.dealDetails','offersV2.listings.isBuyBoxWinner','offersV2.listings.violatesMAP','offersV2.listings.type']})}),
      read(FX_URL).catch(()=>null)
    ]);
    for(const item of payload?.itemsResult?.items||[]){
      if(!asins.includes(item?.asin)||result.items.some(entry=>entry.asin===item.asin))continue;
      const offer=selectCreatorOffer(item,checkedAt,fx);
      const sceneUrl=selectProductScene(item);
      if(offer||sceneUrl)result.items.push({asin:item.asin,offer,sceneUrl});
    }
  }catch{
    // Never log API responses or token errors that could contain secrets.
    console.warn('Verified Amazon prices unavailable; product links remain usable.');
  }
  return result;
}

if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  const distPath=path.resolve('dist/data/live-trending-ads.json');
  const outputPath=path.resolve('dist/data/affiliate-offers.json');
  const saved=JSON.parse(fs.readFileSync(distPath,'utf8'));
  const result=await fetchCreatorOffers(affiliateEdition(saved.items));
  // Only the temporary Pages build artifact is enriched; the base product list
  // and its root/public parity and Git history remain unchanged.
  fs.writeFileSync(outputPath,JSON.stringify(result)+'\n','utf8');
  console.log('Verified price records in deployment: '+result.items.length);
}
