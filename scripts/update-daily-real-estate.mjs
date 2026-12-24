import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {
  PROPERTY_FEEDS, fetchWithTimeout, propertyFromWp, propertyFromRss,
  normalizePropertyItems, normalizePropertySnapshot, choosePropertySnapshot, selectSaWireSlides
} from '../live-feed-resilience.js';
const rootDir=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const snapshotPaths=['data/live-real-estate.json','public/data/live-real-estate.json'];
const readJson=p=>{try{return JSON.parse(fs.readFileSync(p,'utf8'));}catch{return null;}};
const escapeHtml=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const dateLabel=date=>new Date(date).toLocaleDateString('en-ZA',{day:'numeric',month:'short',year:'numeric',timeZone:'Africa/Johannesburg'});
export function makePropertySnapshot(fresh,prior,now=Date.now()){
  const normalized=normalizePropertyItems(fresh,now);
  const previous=normalizePropertySnapshot(prior,now);
  if(!normalized.length)return previous;
  return {retrievedAt:new Date(now).toISOString(),items:normalizePropertyItems([...normalized,...(previous?.items||[])],now)};
}
function writeIfChanged(file,content){
  fs.mkdirSync(path.dirname(file),{recursive:true});
  if(!fs.existsSync(file)||fs.readFileSync(file,'utf8')!==content)fs.writeFileSync(file,content);
}
export function renderPropertyFallback(snapshot,now=Date.now()){
  const safe=normalizePropertySnapshot(snapshot,now);
  if(!safe)return '<div class="sport-state-box"><div class="sport-loading">Property news is temporarily unavailable. Check the live sources later.</div></div>';
  return safe.items.slice(0,5).map(item=>`<a class="sport-news-item" href="${escapeHtml(item.sourceUrl)}" target="_blank" rel="noopener noreferrer">
              <div class="sport-news-thumb">${item.thumbnailUrl?`<img src="${escapeHtml(item.thumbnailUrl)}" alt="" loading="lazy" referrerpolicy="no-referrer" decoding="async">`:'<div class="sport-news-thumb-fallback">SA</div>'}</div>
              <div class="sport-news-copy"><span class="sport-news-meta">${escapeHtml(item.sourceName)} · ${escapeHtml(dateLabel(item.publishedDate))}</span><h4>${escapeHtml(item.title)}</h4><p>${escapeHtml(item.excerpt)}</p></div>
            </a>`).join('\n            ');
}
function replaceElementText(html,id,text){
  const re=new RegExp('(<(?:h3|p|span)\\b[^>]*\\bid="'+id+'"[^>]*>)[\\s\\S]*?(</(?:h3|p|span)>)');
  return html.replace(re,(_m,open,close)=>open+escapeHtml(text)+close);
}
export function prehydrateHomepage(html,snapshot,wire,now=Date.now()){
  const safe=normalizePropertySnapshot(snapshot,now);
  const status=safe?'Saved property reports · retrieved '+dateLabel(safe.retrievedAt)+'. Checking for updates.':'Property reports unavailable until the next successful update.';
  let next=replaceElementText(html,'realEstateSnapshotMeta',status);
  const begin='<!-- REAL_ESTATE_NEWS_START -->',end='<!-- REAL_ESTATE_NEWS_END -->';
  const a=next.indexOf(begin),b=next.indexOf(end);
  if(a<0||b<a)throw new Error('Real estate fallback markers missing');
  next=next.slice(0,a+begin.length)+'\n            '+renderPropertyFallback(safe,now)+'\n            '+next.slice(b);
  const slide=selectSaWireSlides(wire,now)[0];
  if(slide){
    next=replaceElementText(next,'saNewsSlideTitle',slide.title);
    next=replaceElementText(next,'saNewsSlideDesc',slide.description||'Read the source report.');
    next=replaceElementText(next,'saNewsSlideCat','SOUTH AFRICA | '+slide.sourceName.toUpperCase());
    next=replaceElementText(next,'saNewsSlideTime','Saved · '+dateLabel(slide.pubDate));
    next=replaceElementText(next,'saNewsSlideCount','1 / '+selectSaWireSlides(wire,now).length);
    next=next.replace(/<img\b[^>]*\bid="saNewsSlideImg"[^>]*>/,tag=>tag.replace(/\bsrc="[^"]*"/,'src="'+escapeHtml(slide.img)+'"').replace(/\balt="[^"]*"/,'alt="'+escapeHtml(slide.title)+'"'));
  }
  return next;
}
export function syncPropertySnapshotAndHomepage({root=rootDir,now=Date.now()}={}){
  const paths=snapshotPaths.map(p=>path.join(root,p));
  const snapshot=choosePropertySnapshot(paths.map(readJson),now);
  const serialized=JSON.stringify(snapshot||{retrievedAt:null,items:[]},null,2)+'\n';
  for(const p of paths)writeIfChanged(p,serialized);
  const homepage=path.join(root,'index.html');
  const wire=readJson(path.join(root,'data/live-trending-wire.json'));
  const html=fs.readFileSync(homepage,'utf8');
  writeIfChanged(homepage,prehydrateHomepage(html,snapshot,wire,now));
  return snapshot;
}
export async function runDailyRealEstateUpdate({root=rootDir,now=Date.now(),fetchImpl=globalThis.fetch}={}){
  const paths=snapshotPaths.map(p=>path.join(root,p));
  const previous=choosePropertySnapshot(paths.map(readJson),now);
  const results=await Promise.allSettled(PROPERTY_FEEDS.map(async feed=>{
    const raw=await fetchWithTimeout(feed.url,{fetchImpl,timeout:8000,as:feed.format==='wp'?'json':'text',headers:{'User-Agent':'NEF123123-PropertyDesk/1.0 (+https://www.nef123123.co.za)'}});
    return feed.format==='wp'?propertyFromWp(raw,now):propertyFromRss(raw,now);
  }));
  const fresh=results.flatMap(r=>r.status==='fulfilled'?r.value:[]);
  const snapshot=makePropertySnapshot(fresh,previous,now);
  if(!fresh.length)console.warn('Property feeds unavailable; retaining last known snapshot without changing its timestamp.');
  const serialized=JSON.stringify(snapshot||{retrievedAt:null,items:[]},null,2)+'\n';
  for(const p of paths)writeIfChanged(p,serialized);
  syncPropertySnapshotAndHomepage({root,now});
  console.log('Property snapshot: '+(snapshot?.items.length||0)+' reports; '+fresh.length+' newly fetched candidates.');
  return snapshot;
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url))await runDailyRealEstateUpdate();
