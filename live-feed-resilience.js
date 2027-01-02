import { newsPublishers, publisherKey } from './news-edition.js';
// Shared feed resilience helpers. This module is usable in the browser and Node.
export const PROPERTY_FEEDS = [
  { name: 'BusinessTech SA', format: 'wp', url: 'https://businesstech.co.za/news/wp-json/wp/v2/posts?categories=12755&per_page=15&_embed=1' },
  { name: 'Daily Investor', format: 'rss', url: 'https://dailyinvestor.com/property/feed/' },
  { name: 'Daily Investor', format: 'rss', url: 'https://dailyinvestor.com/feed/' },
  { name: 'Property Wheel', format: 'rss', url: 'https://propertywheel.co.za/feed/' },
  { name: 'BusinessTech SA', format: 'rss', url: 'https://businesstech.co.za/news/property/feed/' },
  { name: 'The Citizen', format: 'rss', url: 'https://www.citizen.co.za/business/feed/' },
  { name: 'Daily Maverick', format: 'rss', url: 'https://www.dailymaverick.co.za/dmrss/' },
];
export const PROPERTY_SNAPSHOT_PATH = '/data/live-real-estate.json';
export const PROPERTY_CACHE_KEY = 'nef123123.property.snapshot.v1';
const PROPERTY_HOSTS = new Map([
  ['dailyinvestor.com', 'Daily Investor'], ['www.dailyinvestor.com', 'Daily Investor'],
  ['propertywheel.co.za', 'Property Wheel'], ['www.propertywheel.co.za', 'Property Wheel'],
  ['businesstech.co.za', 'BusinessTech SA'], ['www.businesstech.co.za', 'BusinessTech SA'],
  ['citizen.co.za', 'The Citizen'], ['www.citizen.co.za', 'The Citizen'],
  ['dailymaverick.co.za', 'Daily Maverick'], ['www.dailymaverick.co.za', 'Daily Maverick'],
]);
const NEWS_HOSTS = new Set([...Object.keys(newsPublishers).flatMap(h=>[h,'www.'+h]), ...PROPERTY_HOSTS.keys(), 'nef123123.co.za', 'www.nef123123.co.za', 'sabcnews.com', 'www.sabcnews.com']);
const PROPERTY_TERMS = /\b(real estate|property|properties|house prices|home buyers?|homebuyers?|house rentals?|rents?|housing developments?|title deeds?|office parks?|shopping malls?|homeowners?|housing|mortgages?|home loans?|shopping (?:mall|centre|center)s?|residential|commercial premises|office space|rental (?:market|prices|property)|landlords?|sectional title|retail development)\b/i;
const NAMED = {amp:'&',lt:'<',gt:'>',quot:'"',apos:"'",nbsp:' ',ndash:'–',mdash:'—',lsquo:'‘',rsquo:'’',ldquo:'“',rdquo:'”',hellip:'…'};
export function cleanFeedText(raw, max = 200) {
  const text = String(raw ?? '').replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g,'$1')
    .replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi,(all,key)=>{
      if(key[0]==='#'){
        const v=key[1]?.toLowerCase()==='x'?parseInt(key.slice(2),16):Number(key.slice(1));
        return Number.isInteger(v)&&v>0&&v<=0x10ffff&&!(v>=0xd800&&v<=0xdfff)?String.fromCodePoint(v):' ';
      }
      return NAMED[key.toLowerCase()]??all;
    })
    .replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi,' ')
    .replace(/<[^>]+>/g,' ').replace(/\s+/g,' ').trim();
  return text.length>max?text.slice(0,max-1).trim()+'…':text;
}
export function httpsUrl(raw, hosts = null) {
  try {
    const u=new URL(String(raw||''));
    if(u.protocol!=='https:'||u.username||u.password||u.port|| (hosts&&!hosts.has(u.hostname.toLowerCase())))return '';
    u.hash=''; return u.href;
  } catch {return '';}
}
export function validDate(raw) {
  const s=String(raw||'').trim();
  if(!s)return '';
  const n=Date.parse(s);return Number.isFinite(n)?new Date(n).toISOString():'';
}
export function wpDate(post) {
  const gmt=String(post?.date_gmt||'').trim();
  if(gmt)return validDate(/(?:Z|[+-]\d{2}:?\d{2})$/i.test(gmt)?gmt:gmt+'Z');
  const local=String(post?.date||'').trim();
  return local?validDate(/(?:Z|[+-]\d{2}:?\d{2})$/i.test(local)?local:local+'+02:00'):'';
}
export function normalizePropertyItems(items, now = Date.now()) {
  if(!Array.isArray(items))return [];
  const checked=[];
  for(const item of items){
    const sourceUrl=httpsUrl(item?.sourceUrl,PROPERTY_HOSTS);
    const title=cleanFeedText(item?.title,180);
    const publishedDate=validDate(item?.publishedDate);
    if(!sourceUrl||!title||!publishedDate||Date.parse(publishedDate)>now+300000)continue;
    const sourceName=PROPERTY_HOSTS.get(new URL(sourceUrl).hostname.toLowerCase());
    const thumbnailUrl=httpsUrl(item?.thumbnailUrl);
    checked.push({title,excerpt:cleanFeedText(item?.excerpt,200),sourceUrl,publishedDate,thumbnailUrl,sourceName});
  }
  checked.sort((a,b)=>Date.parse(b.publishedDate)-Date.parse(a.publishedDate));
  const urls=new Set(),titles=new Set(),out=[];
  for(const item of checked){
    const u=new URL(item.sourceUrl); const urlKey=u.hostname.replace(/^www\./,'')+u.pathname.replace(/\/$/,'');
    const titleKey=item.title.toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();
    if(urls.has(urlKey)||titles.has(titleKey))continue;
    urls.add(urlKey);titles.add(titleKey);out.push(item);
    if(out.length===20)break;
  }
  return out;
}
export function propertyFromWp(posts, now=Date.now()) {
  if(!Array.isArray(posts))return [];
  return normalizePropertyItems(posts.map(p=>({title:p?.title?.rendered,excerpt:p?.excerpt?.rendered,sourceUrl:p?.link,publishedDate:wpDate(p),thumbnailUrl:p?._embedded?.['wp:featuredmedia']?.[0]?.source_url})),now);
}
export function propertyFromRss(xml, now=Date.now()) {
  const tag=(block,name)=>new RegExp('<'+name+'(?:\\s[^>]*)?>([\\s\\S]*?)</'+name+'>','i').exec(block)?.[1]||'';
  const unbox=s=>String(s||'').replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g,'$1').replace(/&amp;/gi,'&').trim();
  const records=[];
  for(const match of String(xml||'').matchAll(/<item\b[^>]*>([\s\S]*?)<\/item>/gi)){
    const block=match[1],title=tag(block,'title'),excerpt=tag(block,'description');
    const link=unbox(tag(block,'link'));
    const dedicated=/^https:\/\/(?:www\.)?(?:dailyinvestor\.com\/property\/|propertywheel\.co\.za\/|businesstech\.co\.za\/news\/property\/)/i.test(link);
    if(!dedicated&&!PROPERTY_TERMS.test(cleanFeedText(title+' '+excerpt,500)))continue;
    const thumbnailUrl=/<(?:media:content|media:thumbnail|enclosure)\b[^>]*\burl=["']([^"']+)["']/i.exec(block)?.[1]||/<img\b[^>]*\bsrc=["']([^"']+)["']/i.exec(block)?.[1]||'';
    records.push({title,excerpt,sourceUrl:unbox(tag(block,'link')),publishedDate:tag(block,'pubDate')||tag(block,'dc:date'),thumbnailUrl:unbox(thumbnailUrl)});
  }
  return normalizePropertyItems(records,now);
}
export async function fetchWithTimeout(url,{timeout=6500,fetchImpl=globalThis.fetch,as='json',signal,...options}={}){
  const controller=new AbortController();
  const abort=()=>controller.abort();
  if(signal?.aborted)abort(); else signal?.addEventListener('abort',abort,{once:true});
  let timer;
  try{
    const work=async()=>{const r=await fetchImpl(url,{...options,signal:controller.signal});if(!r.ok)throw Error('HTTP '+r.status);return as==='text'?r.text():r.json();};
    const timeoutPromise=new Promise((_,reject)=>{timer=setTimeout(()=>{controller.abort();reject(Error('Feed timeout'));},timeout);});
    return await Promise.race([work(),timeoutPromise]);
  }finally{clearTimeout(timer);signal?.removeEventListener('abort',abort);}
}
export function normalizePropertySnapshot(raw,now=Date.now()){
  const items=normalizePropertyItems(raw?.items,now);
  const retrievedAt=validDate(raw?.retrievedAt);
  if(!items.length||!retrievedAt||Date.parse(retrievedAt)>now+300000)return null;
  return {retrievedAt,items};
}
export function propertySnapshotStatus(raw,now=Date.now()){
  const snap=normalizePropertySnapshot(raw,now);
  if(!snap)return 'unavailable';
  return now-Date.parse(snap.retrievedAt)>24*60*60*1000?'stale':'saved';
}
export function choosePropertySnapshot(snapshots,now=Date.now()){
  return snapshots.map(x=>normalizePropertySnapshot(x,now)).filter(Boolean).sort((a,b)=>Date.parse(b.retrievedAt)-Date.parse(a.retrievedAt))[0]||null;
}
// Use the publisher's timestamp, never the time a snapshot happened to be rebuilt.
const NEWS_WINDOW_MS = 24 * 60 * 60 * 1000;
export function rankNewsSlides(slides, now = Date.now()) {
  const candidates = [];
  for (const item of slides) {
    const pubDate = validDate(item?.pubDate);
    const link = httpsUrl(item?.link, NEWS_HOSTS);
    const img = httpsUrl(item?.img);
    const title = cleanFeedText(item?.title, 240);
    if (!pubDate || Date.parse(pubDate) > now || !link || !title || !img ||
        /\/(?:favicon[^/]*|da-emails-shadrack-sibiya\.jpg)$/i.test(new URL(img).pathname)) continue;
    candidates.push({...item, pubDate, link, img, title});
  }
  candidates.sort((a,b) => Date.parse(b.pubDate) - Date.parse(a.pubDate) ||
    Number(b.priority === 'critical') - Number(a.priority === 'critical') ||
    (Number(b.trendingScore) || 0) - (Number(a.trendingScore) || 0));
  const seenLinks = new Set(), seenTitles = new Set(), selected = [];
  for (const slide of candidates) {
    // During an outage keep the most recent dated report, never a loop of old ones.
    if (selected.length && now - Date.parse(slide.pubDate) >= NEWS_WINDOW_MS) break;
    const key = slide.title.toLowerCase();
    if (seenLinks.has(slide.link) || seenTitles.has(key)) continue;
    seenLinks.add(slide.link);
    seenTitles.add(key);
    selected.push(slide);

  }
  const deck = new Set();
  for (const cap of [1,2,3,4,5,6]) for(const slide of selected) {
    if(deck.size===6) break;
    if([...deck].filter(s=>publisherKey(s)===publisherKey(slide)).length<cap) deck.add(slide);
  }
  return [...deck];
}

export function selectNewsSlides(raw, now = Date.now(), nationalOnly = false) {
  if (!Array.isArray(raw?.items)) return [];
  return rankNewsSlides(raw.items.filter(item =>
    item?.desk === 'Breaking News Wire' &&
    (nationalOnly ? /(south africa|national)/i.test(item.category || '') :
      ['critical','high'].includes(item.priority))
  ).map(item => ({
    title:item.title, description:cleanFeedText(item.summary, 220), img:item.imageUrl,
    sourceName:cleanFeedText(item.publisherName || 'NEF123123 News Desk', 80),
    dot:'ZA', category:'SOUTH AFRICA | SAVED NEWS', pubDate:item.publishedAt,
    link:item.externalUrl || item.url, priority:item.priority, trendingScore:item.trendingScore,
    reportUrl:httpsUrl(item.url, NEWS_HOSTS)
  })), now);
}
export function selectSaWireSlides(raw, now = Date.now()) {
  return selectNewsSlides(raw, now, true);
}

export function newsCaption(slide, now = Date.now()) {
  const date = new Date(slide.pubDate);
  const stamp = date.toLocaleString('en-ZA', {timeZone:'Africa/Johannesburg',
    day:'numeric',month:'short',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
  const label = now - date.getTime() >= NEWS_WINDOW_MS ? 'SAVED REPORT' :
    slide.priority === 'critical' && now - date.getTime() < 6*60*60*1000 ? 'BREAKING' : 'LATEST NEWS';
  return label + ' · ' + stamp + ' SAST';
}

// Share simultaneous GETs for the same URL and request options. Keep no long-lived
// cache here: separate refresh cycles are still allowed to see fresh publisher data.
export function createJsonFeedClient({fetchImpl=globalThis.fetch,timeout=6500}={}){
  const pending=new Map();
  function get(url,{timeout:deadline=timeout,cache='default'}={}){
    const key=JSON.stringify([String(url),deadline,cache]);
    if(pending.has(key))return pending.get(key);
    const request=fetchWithTimeout(url,{timeout:deadline,cache,fetchImpl}).finally(()=>{
      if(pending.get(key)===request)pending.delete(key);
    });
    pending.set(key,request);
    return request;
  }
  // The existing widgets consume an ok/json interface. Decode within the deadline
  // and give each caller an independent body, even when their network GET is shared.
  async function response(url,options){
    const data=await get(url,options);
    return {ok:true,json:async()=>structuredClone(data)};
  }
  return {get,response};
}

// GitHub Pages is the deployed static host, not the local Express server.
// Request the published JSON directly there, rather than waiting on absent APIs.
export function isStaticPagesHost(hostname){
  const host=String(hostname||'').toLowerCase().replace(/\.$/,'');
  return host==='www.nef123123.co.za'||host==='nef123123.co.za'||host==='lungilecarl-jpg.github.io';
}
export async function loadPublishedSnapshot(get,{hostname,apiPath,snapshotPath,allowEmpty=false}){
  const candidates=isStaticPagesHost(hostname)?[snapshotPath]:[apiPath,snapshotPath];
  for(const path of candidates){
    try{
      const snapshot=await get(path,{timeout:4000,cache:'no-cache'});
      if(Array.isArray(snapshot?.items)&&(allowEmpty||snapshot.items.length))return snapshot;
    }catch{ /* A failed API or static file must not destroy the pre-rendered page. */ }
  }
  return null;
}

// Guard UI updates when a visitor changes tabs while an old feed is still pending.
export function createLatestRequestGuard(){
  let generation=0;
  return ()=>{const current=++generation;return ()=>current===generation;};
}
export function selectSouthAfricaFixtures(events){
  if(!Array.isArray(events))return [];
  const seen=new Set();
  return events.filter(event=>{
    const teams=event?.competitions?.[0]?.competitors;
    if(!Array.isArray(teams)||!teams.some(c=>{
      const t=c?.team;
      return /^(RSA|ZAF)$/i.test(t?.abbreviation||'')||
        /^south africa$/i.test(String(t?.displayName||t?.name||t?.shortDisplayName||'').trim());
    }))return false;
    const key=String(event?.id||event?.uid||[event?.date,event?.name].join('|'));
    if(seen.has(key))return false;
    seen.add(key);return true;
  });
}


// Coalesce manual and background refreshes; returning to a tab only refreshes
// when due. Failed attempts also observe the interval to avoid hammering sources.
export function createRefreshGate(task, {intervalMs=5*60*1000, now=Date.now}={}){
  let pending=null, lastStarted=-Infinity;
  return function refresh(force=false){
    if(pending)return pending;
    const started=now();
    if(!force&&started-lastStarted<intervalMs)return Promise.resolve(false);
    lastStarted=started;
    const request=Promise.resolve().then(task).finally(()=>{
      if(pending===request)pending=null;
    });
    pending=request;
    return request;
  };
}
export function isElementInViewport(element, margin=0, viewportWidth=window.innerWidth, viewportHeight=window.innerHeight){
  if(!element)return false;
  const r=element.getBoundingClientRect();
  return r.width>0&&r.height>0&&r.bottom>=-margin&&r.right>=0&&r.left<=viewportWidth&&r.top<=viewportHeight+margin;
}
export function startVisibleRefresh(refresh, intervalMs=5*60*1000, {target=null,margin=600}={}){
  const tick=()=>{
    if(!document.hidden&&navigator.onLine!==false&&(!target||isElementInViewport(target,margin)))refresh().catch(()=>{});
  };
  window.setInterval(tick,intervalMs);
  document.addEventListener('visibilitychange',tick);
  // Retry immediately when a visible section regains connectivity.
  window.addEventListener('online',()=>{
    if(!document.hidden&&(!target||isElementInViewport(target,margin)))refresh(true).catch(()=>{});
  });
  if(target?.id && document.querySelectorAll){
    const warm=()=>{
      if(!document.hidden && navigator.onLine!==false)refresh().catch(()=>{});
    };
    for(const link of document.querySelectorAll('a[href="#'+target.id+'"]')){
      for(const event of ['pointerdown','focus','click'])link.addEventListener(event,warm,{passive:true});
    }
  }
  if(target&&typeof IntersectionObserver==='function'){
    const observer=new IntersectionObserver(entries=>{
      if(entries.some(entry=>entry.isIntersecting))tick();
    },{rootMargin:margin+'px 0px'});
    observer.observe(target);
  }else if(target){
    // Older browsers can still request the feed when its section approaches.
    let frame=0;
    window.addEventListener('scroll',()=>{if(!frame)frame=requestAnimationFrame(()=>{frame=0;tick();});},{passive:true});
  }
  tick();
}

// Keep the permanent editorial slides and their numeric shortcuts intact.
// Dynamic slots are reused in insertion order, never replacing the displayed slide.
export function createBoundedHeroDeck(slides, limit=24){
  const fixed=slides.length;
  const keyOf=item=>String(item?.title||'').trim().toLowerCase()+'|'+String(item?.href||'').trim().toLowerCase();
  const keys=new Set(slides.map(keyOf));
  const order=[];
  return function insert(item,current){
    if(!item||typeof item.title!=='string'||!item.title.trim()||typeof item.img!=='string'||!item.img)return null;
    const key=keyOf(item);
    if(keys.has(key)||limit<1)return null;
    if(slides.length<fixed+limit){
      const index=slides.push(item)-1;
      keys.add(key);order.push(index);
      return {index,replaced:false};
    }
    const slot=order.findIndex(index=>index!==current);
    if(slot<0)return null;
    const [index]=order.splice(slot,1);
    keys.delete(keyOf(slides[index]));
    slides[index]=item;
    keys.add(key);order.push(index);
    return {index,replaced:true};
  };
}


// Sports headlines are not minute-by-minute scores. Bound the cache, including
// rejected requests, so a failed publisher isn't hammered every scoreboard tick.
export function createTimedFeedReader(get,{ttlMs=300000,maxEntries=48,now=Date.now}={}){
  const entries=new Map();
  function read(url){
    const key=String(url);
    const entry=entries.get(key);
    if(entry&&(!entry.settled||now()-entry.time<ttlMs))return entry.request;
    const next={time:now(),settled:false,request:null};
    next.request=Promise.resolve().then(()=>get(key)).finally(()=>{next.settled=true;next.time=now();});
    entries.delete(key);
    entries.set(key,next);
    while(entries.size>maxEntries)entries.delete(entries.keys().next().value);
    return next.request;
  }
  return {
    get:async url=>structuredClone(await read(url)),
    response:async url=>{const data=await read(url);return {ok:true,json:async()=>structuredClone(data)};},
    clear:()=>{for(const [key,entry] of entries)if(entry.settled)entries.delete(key);},
  };
}

const positiveNumber=value=>typeof value==='number'&&Number.isFinite(value)&&value>0;
export function normalizeMarketRates(raw){
  if(!raw||typeof raw!=='object'||Array.isArray(raw))return null;
  const result=Object.fromEntries(Object.entries(raw).filter(([code,rate])=>/^[A-Z]{3}$/.test(code)&&positiveNumber(rate)));
  // A USD-only or broken payload is not a usable cross-rate table.
  return ['ZAR','EUR','GBP'].every(code=>positiveNumber(result[code]))?result:null;
}
const marketCoinKeys=['pax-gold','bitcoin','ethereum'];
function cleanMarketCoin(coin){
  if(!positiveNumber(coin?.usd)||!positiveNumber(coin?.zar))return null;
  return Object.fromEntries(['usd','zar','usd_24h_change','zar_24h_change'].filter(key=>typeof coin[key]==='number'&&Number.isFinite(coin[key])).map(key=>[key,coin[key]]));
}
export function mergeMarketFeedState(previous, incoming){
  const reference=normalizeMarketRates(incoming?.latestFx);
  const live=normalizeMarketRates(incoming?.liveRates);
  const crypto={};
  let freshCoins=0,retainedCoins=0;
  for(const key of marketCoinKeys){
    const coin=cleanMarketCoin(incoming?.crypto?.[key]);
    if(coin){crypto[key]=coin;freshCoins++;}
    else if(previous?.crypto?.[key]){crypto[key]=previous.crypto[key];retainedCoins++;}
  }
  const state={
    latestFx:reference||previous?.latestFx||null,
    prevFx:reference?normalizeMarketRates(incoming?.prevFx):previous?.prevFx||null,
    liveRates:live||previous?.liveRates||null,
    crypto:Object.keys(crypto).length?crypto:null,
    referenceDate:reference?incoming.referenceDate||'':previous?.referenceDate||'',
    rateDate:live?incoming.rateDate||'':previous?.rateDate||'',
    preferredQuoteSource:live?'live':reference?'reference':previous?.preferredQuoteSource||'',
    fresh:{reference:!!reference,live:!!live,coins:freshCoins},
    retained:(!reference&&!!previous?.latestFx)||(!live&&!!previous?.liveRates)||retainedCoins>0,
  };
  state.anyFresh=!!(reference||live||freshCoins);
  state.complete=!!(reference&&live&&freshCoins===marketCoinKeys.length);
  return state;
}
export function selectMarketQuoteRates(state){
  // Use one coherent USD-based table for cross-rate calculations. Prefer the
  // currently successful provider over a retained alternative.
  if(state?.preferredQuoteSource==='live'&&state.liveRates)return state.liveRates;
  if(state?.preferredQuoteSource==='reference'&&state.latestFx)return state.latestFx;
  return state?.liveRates||state?.latestFx||null;
}
export function isUsableWeather(payload){
  const current=payload?.current,daily=payload?.daily;
  return Number.isFinite(current?.temperature_2m)&&Number.isInteger(current?.weather_code)&&
    Array.isArray(daily?.time)&&daily.time.length>0&&daily.time.every(day=>typeof day==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(day))&&
    Array.isArray(daily.temperature_2m_max)&&daily.temperature_2m_max.some(Number.isFinite)&&
    Array.isArray(daily.temperature_2m_min)&&daily.temperature_2m_min.some(Number.isFinite);
}



// Only prices offered by the authorized Amazon Creators API may enter the UI.
// A timed snapshot is independent of the news/product-list cache and expires.
export const AFFILIATE_OFFER_MAX_AGE_MS=6*60*60*1000;
export function normalizeAffiliateOffer(raw,now=Date.now()){
  if(raw?.source!=='amazon-creators-api'||raw.currency!=='USD'||
    !Number.isFinite(raw.amount)||raw.amount<=0||raw.amount>1000000)return null;
  const retrieved=Date.parse(raw.checkedAt||''),expires=Date.parse(raw.validUntil||'');
  if(!Number.isFinite(retrieved)||!Number.isFinite(expires)||retrieved>now+300000||
     expires<=now||expires<=retrieved||expires>retrieved+AFFILIATE_OFFER_MAX_AGE_MS)return null;
  const rateDate=Date.parse(raw.zarRateDate||'');
  const zarRate=Number.isFinite(raw.zarRate)&&raw.zarRate>0&&raw.zarRate<1000&&
    Number.isFinite(rateDate)&&rateDate<=now+86400000&&rateDate>=now-7*86400000?raw.zarRate:null;
  const discountPercent=Number.isInteger(raw.discountPercent)&&raw.discountPercent>0&&raw.discountPercent<100?raw.discountPercent:null;
  return {source:'amazon-creators-api',currency:'USD',amount:raw.amount,checkedAt:new Date(retrieved).toISOString(),
    validUntil:new Date(expires).toISOString(),zarRate,zarRateDate:zarRate?raw.zarRateDate:null,discountPercent};
}
export function affiliateOfferDisplay(raw,now=Date.now()){
  const offer=normalizeAffiliateOffer(raw,now);
  if(!offer)return {price:'Check current price & deals',discount:'',checked:''};
  const usd=new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'}).format(offer.amount);
  const zar=offer.zarRate?new Intl.NumberFormat('en-US',{minimumFractionDigits:2,maximumFractionDigits:2}).format(offer.amount*offer.zarRate):null;
  const checked=new Intl.DateTimeFormat('en-ZA',{timeZone:'Africa/Johannesburg',day:'numeric',month:'short',hour:'2-digit',minute:'2-digit',hour12:false}).format(new Date(offer.checkedAt));
  return {price:usd+' USD · '+(zar?'≈ R'+zar+' ZAR':'ZAR unavailable'),
    discount:offer.discountPercent?offer.discountPercent+'% off':'',
    checked:'Price checked '+checked+' SAST'+(zar?' · FX '+offer.zarRateDate:'')};
}
export function mergeAffiliateOffers(items,offerSnapshot,now=Date.now()){
  const age=now-Date.parse(offerSnapshot?.checkedAt);
  const byAsin=new Map((Array.isArray(offerSnapshot?.items)?offerSnapshot.items:[])
    .filter(entry=>/^[A-Z0-9]{10}$/.test(entry?.asin||'')).map(entry=>[entry.asin,entry]));
  return (Array.isArray(items)?items:[]).map(item=>{
    const match=byAsin.get(item.asin);
    const sceneUrl=age>=0&&age<86400000?affiliateImageUrl(match?.sceneUrl):'';
    return {...item,offer:normalizeAffiliateOffer(match?.offer,now),sceneUrl};
  });
}

const affiliateTag='nef123123-20';
const affiliateProductHosts=new Set(['www.amazon.com','amazon.com']);
const affiliateImageHosts=new Set(['m.media-amazon.com','images-na.ssl-images-amazon.com','images-eu.ssl-images-amazon.com']);
export function affiliateImageUrl(raw){
  return httpsUrl(raw,affiliateImageHosts);
}
// The saved list may only direct readers to the intended Associates storefront.
export function normalizeAffiliateProducts(items,max=7,now=Date.now()){
  if(!Array.isArray(items))return [];
  const seen=new Set(),out=[];
  for(const item of items){
    const asin=String(item?.asin||'').toUpperCase();
    const url=httpsUrl(item?.url,affiliateProductHosts),imageUrl=affiliateImageUrl(item?.imageUrl);
    const title=cleanFeedText(item?.title,180);
    if(!/^[A-Z0-9]{10}$/.test(asin)||seen.has(asin)||!url||!imageUrl||!title)continue;
    const parsed=new URL(url);
    if(parsed.pathname.replace(/\/$/,'')!=='/dp/'+asin||parsed.searchParams.getAll('tag').length!==1||parsed.searchParams.get('tag')!==affiliateTag)continue;
    seen.add(asin);
    out.push({asin,title,url,imageUrl,sceneUrl:affiliateImageUrl(item.sceneUrl),imageAlt:cleanFeedText(item.imageAlt,180)||title,
      fullTitle:cleanFeedText(item.fullTitle,500)||title,description:cleanFeedText(item.description,220)||title,
      offer:normalizeAffiliateOffer(item.offer,now)});
    if(out.length>=max)break;
  }
  return out;
}
// Reuse the existing storefront picks alongside the live catalogue.
export const affiliateStyleSlides = [
  {
    href: 'https://www.amazon.com/dp/B0GLFLN11K?tag=nef123123-20&linkCode=sl2&language=en_US&ref_=as_li_ss_tl',
    external: true,
    img: 'https://m.media-amazon.com/images/I/61Or9fvOdNL._AC_UL640_QL65_.jpg',
    imgPosition: 'center',
    alt: 'Fisoew Women Wide Leg Baggy Drawstring Cotton Pants',
    label: 'TRENDING PICK',
    category: 'SPONSORED · AMAZON STREETWEAR',
    title: 'Fisoew Wide-Leg Baggy Cotton Lounge Pants',
    desc: 'Relaxed drawstring barrel cotton trousers with deep pockets — trending now in everyday streetwear and travel.',
    cta: 'View on Amazon',
    ariaLabel: 'View Fisoew Wide-Leg Baggy Cotton Lounge Pants on Amazon',
  },
  {
    href: 'https://www.amazon.com/dp/B0H4GDT2WP?tag=nef123123-20&linkCode=sl2&language=en_US&ref_=as_li_ss_tl',
    external: true,
    img: 'https://m.media-amazon.com/images/I/813kmndibVL._AC_UL640_QL65_.jpg',
    imgPosition: 'center',
    alt: 'PRETTYGARDEN 2-Piece Sweater and Mini Skirt Outfit Set',
    label: 'TRENDING PICK',
    category: 'SPONSORED · SEASONAL STYLE',
    title: 'PRETTYGARDEN 2-Piece Sweater & Mini Skirt Set',
    desc: 'Long-sleeve crewneck knit pullover paired with a high-waist A-line skirt — featured on Amazon Trending Now.',
    cta: 'View on Amazon',
    ariaLabel: 'View PRETTYGARDEN 2-Piece Sweater and Mini Skirt Set on Amazon',
  },
  {
    href: 'https://www.amazon.com/dp/B0GZPLF3K3?tag=nef123123-20&linkCode=sl2&language=en_US&ref_=as_li_ss_tl',
    external: true,
    img: 'https://m.media-amazon.com/images/I/81c1tnGK3jL._AC_UL640_QL65_.jpg',
    imgPosition: 'center',
    alt: 'Aelfric Eden Plaid Wide-Leg Baggy Cargo Trousers',
    label: 'TRENDING PICK',
    category: 'SPONSORED · Y2K CARGO',
    title: 'Aelfric Eden Plaid Wide-Leg Cargo Trousers',
    desc: 'Vintage Y2K baggy flannel barrel cargo trousers with utility pockets and detachable streetwear chain.',
    cta: 'View on Amazon',
    ariaLabel: 'View Aelfric Eden Plaid Wide-Leg Cargo Trousers on Amazon',
  },
  {
    href: 'https://www.amazon.com/dp/B0H9S464NJ?tag=nef123123-20&linkCode=sl2&language=en_US&ref_=as_li_ss_tl',
    external: true,
    img: 'https://m.media-amazon.com/images/I/71qlba5VgnL._AC_UL640_QL65_.jpg',
    imgPosition: 'center',
    alt: 'Tankaneo Oversized Boyfriend Denim Jacket',
    label: 'TRENDING PICK',
    category: 'SPONSORED · OUTERWEAR',
    title: 'Tankaneo Oversized Denim Boyfriend Jacket',
    desc: 'Loose-fit casual jean coat with stand collar and snap-zip front — trending outerwear pick on Amazon.',
    cta: 'View on Amazon',
    ariaLabel: 'View Tankaneo Oversized Denim Boyfriend Jacket on Amazon',
  },
];

// Index order also identifies the published X activity offset.
export const MALEMA_PORTRAITS = Object.freeze([
  '/assets/malema-x-portrait.jpg',
  '/src/assets/images/regenerated_image_1794523988514.jpg',
  '/assets/news/malema-bombshell-names.jpg',
  '/assets/news/malema-court-venue.jpg',
]);
const PORTRAIT_PERIOD_MS = 8 * 60 * 60 * 1000;
const PORTRAIT_START = Date.parse('2026-12-26T00:00:00+02:00');

// Use a continuous 8-hour count. Resetting at midnight would skip one of
// the four photos. The same instant selects the same portrait worldwide.
export function malemaPortraitAt(base, now=Date.now()) {
  const slot = Math.floor((now - PORTRAIT_START) / PORTRAIT_PERIOD_MS);
  const size = MALEMA_PORTRAITS.length;
  return {
    index: ((slot + base) % size + size) % size,
    nextChange: PORTRAIT_START + (slot + 1) * PORTRAIT_PERIOD_MS,
  };
}

const AD_PERIOD_MS=6*60*60*1000;
const SAST_OFFSET_MS=2*60*60*1000;

// Africa in Focus shares the live regional feed. Keep each publisher's photo,
// title and destination together, both in the published HTML and on open tabs.
const FOCUS_PERIOD = 6 * 60 * 60 * 1000;
const FOCUS_TOPICS = /\b(development|infrastructure|electricity|energy|land|agriculture|farmers?|resources?|minerals?|mining|oil|gas|trade|econom(?:y|ic)|debt|banking|central banks?|investment|finance|loan|funding|IMF|jobs?|poverty|rights|sovereignty|democracy|elections?|sanctions|African Union|AfCFTA)\b/i;

export function africaEdition(items, now, history = null) {
  const slot = Math.floor((now + SAST_OFFSET_MS) / FOCUS_PERIOD);
  const nextChange = (slot + 1) * FOCUS_PERIOD - SAST_OFFSET_MS;
  const same = history?.slot === slot;
  const last = [...(history?.leads || []), ...(history?.ids || [])];
  const recent = same ? history.previous || [] : last;
  const start = nextChange - FOCUS_PERIOD;
  const newest = Math.max(...items.map(item => Date.parse(item.publishedAt)));
  const score = item => Date.parse(item.publishedAt) / 3600000 +
    (item.priority === 'critical' ? 10 : 0) + (FOCUS_TOPICS.test(item.title) ? 3 : 0) +
    Math.min(4, Math.max(0, Number(item.trendingScore) || 0) / 400);
  // Fresh incoming news wins. Rotate within age bands to avoid promoting
  // week-old reports above current reporting just because they are unseen.
  function rank(item) {
    const published = Date.parse(item.publishedAt);
    if (published >= start) return 0;
    const age = newest - published;
    const band = age <= 48*3600000 ? 1 : age <= 96*3600000 ? 3 : 5;
    return band + Number(recent.includes(item.id));
  }
  const ordered = [...items].sort((a,b) => rank(a)-rank(b) || score(b)-score(a));
  const key = url => url.split(/[?#]/)[0].replace(/\/$/, '');
  const title = item => item.title.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');
  const photos = new Set();
  const links = new Set();
  const headlines = new Set();
  // Different publishers often cover the same event with different wording.
  // Match a common count plus at least two distinctive terms, not a country alone.
  const terms = item => new Set((item.title + ' ' + (item.summary || '')).toLowerCase()
    .match(/\b(?:[a-z]{5,}|[0-9]{2,})\b/g)?.filter(word =>
      !/^(?:killed|people|least|after|their|about|which|would|other|there|since|region|country|according|during|president|africa|south|20\d\d)$/.test(word))
    .map(word => word.replace(/(ing|s)$/, '')));
  const covered = [];
  const candidates = ordered.filter(item => {
    if (newest - Date.parse(item.publishedAt) > 7 * 86400000) return false;
    const photo = key(item.imageUrl), link = key(item.url), headline = title(item);
    if (photos.has(photo) || links.has(link) || headlines.has(headline)) return false;
    const words = terms(item);
    if (covered.some(group => {
      const shared = [...words].filter(word => group.has(word));
      return shared.filter(word => /^[a-z]/.test(word)).length >= 2 && shared.some(word => /^\d/.test(word));
    })) return false;
    covered.push(words);
    photos.add(photo);
    links.add(link);
    headlines.add(headline);
    return true;
  });

  // Keep the freshest lead visible. With a small pool, vary the rest
  // within the same age band without changing stories during a slot.
  if (candidates.length > 4 && candidates.length < 20) {
    for (let first = 1; first < candidates.length;) {
      let end = first+1;
      while (end < candidates.length && rank(candidates[end]) === rank(candidates[first])) end++;
      if (rank(candidates[first]) > 0) {
        const group = candidates.slice(first,end);
        const offset = slot % group.length;
        candidates.splice(first,group.length,...group.slice(offset),...group.slice(0,offset));
      }
      first = end;
    }
  }
  const lead = candidates.slice(0,5);
  const focus = candidates.slice(5,10);
  // Keep the local budget report in the Africa edition for two days.
  const oldReport = lead.findIndex(report => report.id === "france24-africa:https://www.france24.com/en/tv-shows/eye-on-africa/20261229-sudan-clashes-with-ethiopia-over-rsf-cross-border-attacks");
  const budgetIndex = oldReport >= 0 ? oldReport : lead.length - 1;
  if (lead.length >= 4 && items.some(report => report.id?.startsWith('france24-africa:')) &&
      ![...lead, ...focus].some(report => /djibouti/i.test(report.title) && /budget/i.test(report.title)) &&
      now >= Date.parse('2027-01-02T10:48:00+02:00') && now < Date.parse('2027-01-04T10:48:00+02:00')) {
    lead[budgetIndex] = {
      "id": "nef-djibouti-approves-2027-national-budget",
      "title": "Djibouti approves 2027 budget and strengthens oversight of public spending",
      "url": "https://www.nef123123.co.za/news/djibouti-approves-2027-national-budget",
      "imageUrl": "/assets/news/djibouti-approves-2027-national-budget.webp",
      "imageAlt": "Djibouti flag graphic announcing parliamentary approval of the 2027 budget",
      "summary": "Djibouti’s MPs have voted to link public spending to specific programmes. The prime minister singled out education and jobs as priorities.",
      "publisherName": "NEF123123",
      "priority": "high",
      "desk": "Africa",
      "directBrief": true,
      "publishedAt": "2027-01-02T10:48:00+02:00"
    };
  }
  return {lead, focus, nextChange, history:{
    slot, leads:lead.map(item=>item.id), ids:focus.map(item=>item.id), previous:recent
  }};
}

export function affiliateSlot(now=Date.now()){
  return Math.floor((now+SAST_OFFSET_MS)/AD_PERIOD_MS);
}
export function nextAffiliateChange(now=Date.now()){
  return (affiliateSlot(now)+1)*AD_PERIOD_MS-SAST_OFFSET_MS;
}

export const AFFILIATE_CARD_LIMIT=10;
const affiliateMarkets=[
  {market:'us',name:'US'},
  {market:'uk',name:'UK',host:'www.amazon.co.uk',tag:'nef123123-21',currency:'GBP'},
  {market:'de',name:'Germany',host:'www.amazon.de',tag:'nef12312302-21',currency:'EUR'},
];

// The source catalogue verifies US listings only. Search the local store by
// model or product name instead of assuming an ASIN or price applies abroad.
export function affiliateGrid(items,now=Date.now(),slot=affiliateSlot(now)){
  return normalizeAffiliateProducts(items,AFFILIATE_CARD_LIMIT,now).map((item,index)=>{
    const store=affiliateMarkets[(slot+index)%affiliateMarkets.length];
    const market=store.market;
    const badge='Amazon '+store.name+' · Ad';
    if(market==='us')return {...item,market,badge,label:'Shop '+item.title+' on Amazon US',fallback:'Check price · USD'};
    const words=item.title.replace(/[,|…]/g,' ').trim().split(/\s+/);
    const model=/^(?=.*[0-9])[a-z][a-z0-9-]{3,}$/i.test(words[1]||'');
    const target=new URL('https://'+store.host+'/s');
    target.searchParams.set('k',words.slice(0,model?2:6).join(' '));
    target.searchParams.set('tag',store.tag);
    return {...item,market,badge,url:target.href,offer:null,
      label:'Search Amazon '+store.name+' for '+item.title,
      fallback:'Search '+store.name+' · '+store.currency};
  });
}

// Product references from previous store editions. Never carry old offers forward.
// Rotate within each family, so a single-category feed cannot fill the whole shelf.
const pickFamilies = [
  [
    ["B0H9B4W7MW","Sony WH-1000XM6 headphones","https://m.media-amazon.com/images/I/61CXwMugbUL._AC_SR480,440_.jpg"],
    ["B0C29CL98P","Sony SRS-XB100 speaker","https://m.media-amazon.com/images/I/716FMuWpp4L._AC_SR480,440_.jpg"],
    ["B0D9R45FMH","Sony WF-C510 earbuds","https://m.media-amazon.com/images/I/51fmVuQ3CgL._AC_SR480,440_.jpg"]
  ],
  [
    ["B00005UP2K","KitchenAid Artisan mixer","https://m.media-amazon.com/images/I/71hNoU5FYuL._AC_SR480,440_.jpg"],
    ["B0F5JFTR1Q","Ninja Luxe Café Pro espresso maker","https://m.media-amazon.com/images/I/71fx04bg6lL._AC_SR480,440_.jpg"],
    ["B09ZBF3856","HexClad frying pan set","https://m.media-amazon.com/images/I/81C6ld1g0rL._AC_SR480,440_.jpg"]
  ],
  [
    ["B0DVQQGMCZ","Kindle Scribe 32 GB","https://m.media-amazon.com/images/I/71jmcZLd25L._AC_SR480,440_.jpg"],
    ["B0GTVNKSHQ","HP Smart Tank 7603 printer","https://m.media-amazon.com/images/I/71+zT+73LuL._AC_SR480,440_.jpg"],
    ["B0C5DPSW5Y","Echo Show 15","https://m.media-amazon.com/images/I/61xQl81iYQL._AC_SR480,440_.jpg"]
  ],
  [
    ["B0CLVXN38D","Columbia Newton Ridge Plus boots","https://m.media-amazon.com/images/I/71Zc57KxE1L._AC_SR480,440_.jpg"],
    ["B08HHVFLCN","Beslip lined clogs","https://m.media-amazon.com/images/I/61Z0MH03uSL._AC_SR480,440_.jpg"],
    ["B0DC52FT2D","Trailblitz snow boots","https://m.media-amazon.com/images/I/71UE3CxPSzL._AC_SR480,440_.jpg"]
  ],
  [
    ["B0CKYFSKNN","VIOFO A229 Pro dash cam","https://m.media-amazon.com/images/I/717rmTFtSNL._AC_SR480,440_.jpg"],
    ["B0DJQ1X149","Fujifilm XF16-55mm lens","https://m.media-amazon.com/images/I/71R6up-iMBL._AC_SR480,440_.jpg"]
  ],
  [
    ["B09RTVN5GN","Energizer AAA batteries","https://m.media-amazon.com/images/I/81+I1M5LVqL._AC_SR480,440_.jpg"],
    ["B09SYYRBVP","Kelamayi broom and dustpan","https://m.media-amazon.com/images/I/61bFNmIOWML._AC_SR480,440_.jpg"],
    ["B093WMWKBP","Amazon Basics food storage bags","https://m.media-amazon.com/images/I/71NUqfVLu5L._AC_SR480,440_.jpg"]
  ],
  [
    ["B08K2KC6KD","Graco Ready2Grow double stroller","https://m.media-amazon.com/images/I/81QyPCiA3QL._AC_SR480,440_.jpg"],
    ["B0DB5K3JF4","Ford Bronco Raptor ride-on toy","https://m.media-amazon.com/images/I/71gDqdmUHmL._AC_SR480,440_.jpg"]
  ],
  [
    ["B07BLHC2G2","Coleman RoadTrip 225 grill","https://m.media-amazon.com/images/I/7186x-cSx6L._AC_SR480,440_.jpg"],
    ["B07GLK1NC2","Traeger Pro 22 grill","https://m.media-amazon.com/images/I/71js9v7bqUL._AC_SR480,440_.jpg"]
  ],
  [
    ["B0C5X5D49C","Nike Kids fleece joggers","https://m.media-amazon.com/images/I/71R96IJHQ6L._AC_SR480,440_.jpg"],
    ["B00HHOXQXU","Orolay down jacket","https://m.media-amazon.com/images/I/71dw8hrKYTL._AC_SR480,440_.jpg"],
    ["B0BB7RY58Z","Sunzel flare leggings","https://m.media-amazon.com/images/I/61aUZQs50XL._AC_SR480,440_.jpg"]
  ],
  [
    ["B019YL3G8I","14k gold hoop earrings","https://m.media-amazon.com/images/I/61PtiRmiddL._AC_SR480,440_.jpg"],
    ["B0GWMM4RSY","VOLPAM electric scooter","https://m.media-amazon.com/images/I/61UCtp6M6uL._AC_SR480,440_.jpg"],
    ["B0D4FB77HG","Meeting Owl 4+ conference camera","https://m.media-amazon.com/images/I/81hjZosYM2L._AC_SR480,440_.jpg"]
  ]
];
function familyPicks(now){
  const slot=affiliateSlot(now);
  return pickFamilies.map(group=>{
    const [asin,title,imageUrl]=group[slot%group.length];
    return {asin,title,imageUrl,url:'https://www.amazon.com/dp/'+asin+'?tag='+affiliateTag};
  });
}

// The three marketplace shortcuts always keep their own currency and tag.
export function storePreviews(now=Date.now()){
  const [us,uk,de]=affiliateGrid(familyPicks(now).slice(0,3),now,0);
  return [uk,us,de];
}

export function affiliateEdition(items,now=Date.now()){
  const pool=normalizeAffiliateProducts(items,24,now);
  if(pool.length<7)return [];
  // Two different kitchen and electronics picks complement the three store previews.
  const picks=[...familyPicks(now), ...familyPicks(now + AD_PERIOD_MS).slice(1,3)];
  const used=new Set(picks.map(p=>p.asin));
  const imageKey=p=>p.imageUrl.split('/').pop().split('.')[0];
  const images=new Set(picks.map(imageKey));
  const brand=p=>p.title.toLowerCase().split(/\s/)[0];
  const brands=new Set(picks.map(brand));
  const families=/\b(headphones?|earbuds?|speakers?|printers?|espresso|grill|boots?|joggers|jacket|stroller|batteries|dash cam|kindle|echo show|camera|mixer|leggings|clogs|scooter)\b/i;
  const fresh=pool.filter(p=>!used.has(p.asin)&&!images.has(imageKey(p))&&!brands.has(brand(p))&&!families.test(p.title));
  const slot=affiliateSlot(now);
  const extra=fresh.length?fresh[slot%fresh.length]:{
    asin:'B0D71BKD7Q',title:'Dyson Supersonic Nural hair dryer',
    imageUrl:'https://m.media-amazon.com/images/I/61snKkns+JL._AC_SR480,440_.jpg',
    url:'https://www.amazon.com/dp/B0D71BKD7Q?tag='+affiliateTag
  };
  const grid=picks.slice(3);
  grid.push(extra);
  const start=slot%grid.length;
  return normalizeAffiliateProducts(grid.slice(start).concat(grid.slice(0,start)),AFFILIATE_CARD_LIMIT,now);
}

export function affiliateSnapshotLabel(snapshot, now=Date.now()){
  const stamp=Date.parse(snapshot?.updatedAt||'');
  if(!Number.isFinite(stamp)||stamp>now+300000)return 'Saved product picks · check retailer for current prices';
  return 'Amazon feed retrieved '+new Date(stamp).toLocaleString('en-ZA',{
    timeZone:'Africa/Johannesburg',day:'numeric',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit'
  })+' SAST'+(snapshot.staleFallback?' · saved list':'');
}

export const LATEST_NEWS_PAGE_SIZE = 16;

// Keep older analysis searchable without letting it displace today's alerts.
// Within a freshness window, surface Critical before High, then newest first.
export function compareNewsReports(a, b, nowMs) {
  const published = item => Date.parse(item.publishedAt) || 0;
  const band = item => {
    const hours = (nowMs - published(item)) / 3600000;
    return hours < 6 ? 0 : hours < 24 ? 1 : hours < 72 ? 2 : 3;
  };
  return band(a) - band(b) ||
    (band(a) < 3 ? Number(b.priority === 'critical') - Number(a.priority === 'critical') : 0) ||
    published(b) - published(a);
}
