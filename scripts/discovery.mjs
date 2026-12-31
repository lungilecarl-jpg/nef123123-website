// Run after Vite and report-links. Never execute the inline Job Centre script.
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
const origin='https://www.nef123123.co.za', root='dist';
const read=p=>fs.readFileSync(path.join(root,p),'utf8');
const write=(p,value)=>{const f=path.join(root,p);fs.mkdirSync(path.dirname(f),{recursive:true});fs.writeFileSync(f,value)};
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const plain=v=>v.replace(/<[^>]+>/g,' ').replace(/&(amp|lt|gt|quot|nbsp|#39|#x27);/gi,(_,k)=>({amp:'&',lt:'<',gt:'>',quot:'"',nbsp:' ','#39':"'",'#x27':"'"}[k.toLowerCase()])).replace(/\s+/g,' ').trim();
const publisher={'@type':'NewsMediaOrganization','@id':origin+'/#organization',name:'NEF123123',alternateName:'Navigant Economic Freedom',url:origin+'/',logo:origin+'/favicon.png'};
const schema=data=>'<script type="application/ld+json">'+JSON.stringify({'@context':'https://schema.org',...data}).replaceAll('<','\\u003c')+'</script>';
const now=Date.now(), source=read('job-centre/index.html');
const records=[],ids=new Set();
function add(row){
 assert(/^[a-zA-Z0-9_-]+$/.test(row.id)&&!ids.has(row.id),row.id);
 ids.add(row.id);
 assert(row.title&&row.company&&row.desc&&Number.isFinite(row.end),row.id);
 if(row.end>now)records.push({...row,href:'/job-centre/'+(row.fund?'funding':'jobs')+'/'+row.id+'/'});
}
for(const [,attr,body] of source.matchAll(/<article hidden ([^>]+)>([\s\S]*?)<\/article>/g)){
 const get=k=>plain(attr.match(new RegExp('(?:^| )'+k+'="([^"]*)"'))[1]);
 const field=re=>plain(body.match(re)?.[1]||'');
 add({mode:get('data-mode'),level:get('data-level'),sector:get('data-sector'),day:get('data-day'),labels:Array.from(body.matchAll(/<button [^>]*data-route=[^>]*>([^<]*)/g),m=>plain(m[1])),id:get('id'),company:get('data-company'),end:Date.parse(get('data-end')),fund:get('data-mode')==='funding',
 title:field(/<h2>(.*?)<\/h2>/s),place:field(/<p class="place">(.*?)<\/p>/s),region:get('data-region'),
 desc:field(/<p class="place">.*?<\/p>\s*<p>(.*?)<\/p>/s),notes:field(/<\/summary>\s*<p>(.*?)<\/p>/s),
 ref:field(/<small>(.*?)<\/small>/s),deadline:field(/<p class="deadline[^"]*"><b>(.*?)<\/b>/s)});
}
assert.equal(ids.size,source.match(/<article\b/g).length);
const reviewed=JSON.parse(source.match(/const reviewedListings=(\[.*\]);\r?\n/)[1]);
const date=new Intl.DateTimeFormat('en-GB',{day:'numeric',month:'long',year:'numeric',timeZone:'Africa/Johannesburg'});
for(const [id,title,place,ref,company,closing,url,desc,notes,region,level,sector,others=[],reviewUntil] of reviewed){
 const [day,time]=closing.split('T');
 const end=time?Date.parse(closing+':00+02:00'):day?Date.parse(day+'T00:00:00+02:00')+86400000:Date.parse(reviewUntil||source.match(/reviewUntil\|\|'([^']+)'/)[1]);
 const opens={'jc15-aims':'2027-01-04T00:00:00+02:00',fund2:'2027-02-01T00:00:00Z'}[id];
 const start=opens&&Date.parse(opens)>now?'Opens '+date.format(Date.parse(opens))+' · ':'';
 add({id,title,place,company,desc,notes,ref,region:[region,...others].join(' / '),fund:level==='Student funding',end,
 deadline:day?start+(id.startsWith('ldoe-')?'Hand in by ':'Closes ')+date.format(Date.parse(day))+(time?' at '+time+' SAST':''):'No closing date supplied. Confirm availability with the provider.'});
}
const page=(href,title,desc,body,meta={},extra='')=>{
 const url=origin+href;
 write(href+'index.html','<!doctype html><html lang="en-ZA"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>'+esc(title)+' | NEF123123</title><meta name="description" content="'+esc(desc)+'"><link rel="canonical" href="'+url+'"><meta property="og:url" content="'+url+'"><meta property="og:title" content="'+esc(title)+'"><meta property="og:description" content="'+esc(desc)+'"><meta property="og:image" content="'+origin+'/nef123123-social-card.png"><link rel="stylesheet" href="/directory.css"><link rel="stylesheet" href="/directory-consent.css">'+schema({'@type':'WebPage',name:title,description:desc,url,publisher,...meta})+extra+'<script defer src="/consent-manager.js" data-no-ads></script></head><body><header><nav><a href="/">NEF123123</a><a href="/job-centre/">Job Centre</a><a href="/news/">News</a></nav></header><main>'+body+'</main><footer><a href="/about">About NEF123123</a> · <a href="/privacy">Privacy</a> · <button id="openConsentSettingsBtn" data-consent-open="true">Cookie settings</button></footer></body></html>');
};
write('directory.css',`*{box-sizing:border-box}body{margin:0;font:17px/1.55 system-ui,sans-serif;background:#f3f8fc;color:#12283b;overflow-wrap:anywhere}header{background:#10283b;border-top:5px solid #1798c4}nav,main,footer{width:min(92%,800px);margin:auto}nav{display:flex;align-items:center;gap:1rem;padding:18px 0;font-size:.92rem}nav a{color:white}nav a:first-child{margin-right:auto;font-weight:900;text-decoration:none}main{background:white;border:1px solid #dae4eb;border-radius:16px;padding:clamp(18px,4vw,38px);margin:32px auto}h1{font-size:clamp(1.65rem,4vw,2.4rem);line-height:1.17;margin:.5em 0}h2{font-size:1.2rem}a,footer button{color:#07588e;text-underline-offset:3px}small{font-weight:700;color:#07588e}main aside{background:#eef7fc;padding:15px;border-left:4px solid #07588e}a.cta{background:#07588e;color:white;display:inline-block;padding:12px 18px;border-radius:9px;font-weight:650;text-decoration:none}footer{font-size:.9rem;padding-bottom:30px}footer button{border:none;background:none;text-decoration:underline;cursor:pointer;font:inherit}main ol{padding-left:1.6rem}main li{padding:14px 0;border-bottom:1px solid #dde7ee}main li a{font-weight:700}main li span{display:block;font-size:.92rem}`);
write('directory.js',`function expire(){
 const now=Date.now();
 for(const e of document.querySelectorAll('[data-until]'))if(now>=Number(e.dataset.until)){
   if(e.tagName==='LI')e.remove();
   else{e.textContent='This notice has closed or needs another availability check. Browse current listings below.';
   const m=document.createElement('meta');m.name='robots';m.content='noindex';document.head.append(m);delete e.dataset.until}
 }
}
expire();setInterval(expire,60000);window.addEventListener('pageshow',expire);document.addEventListener('visibilitychange',expire);`);
const js='<script defer src="/directory.js"></script>';
const maps={jobs:[],funding:[],guides:[]};
for(const kind of ['jobs','funding']){
 const fund=kind==='funding',label=fund?'Bursaries and student funding':'Jobs open to South Africans';
 const list=records.filter(x=>x.fund===fund).sort((a,b)=>a.end-b.end||a.id.localeCompare(b.id));
 const dir='/job-centre/'+kind+'/',link=n=>dir+(n?'page-'+(n+1)+'/':'');
 for(let i=0;i<list.length;i+=50){
  const n=i/50,group=list.slice(i,i+50),title=label+(n?' · Page '+(n+1):'');
  const pages=Array.from({length:Math.ceil(list.length/50)},(_,j)=>n===j?'<strong>'+(j+1)+'</strong>':'<a href="'+link(j)+'">'+(j+1)+'</a>').join(' · ');
  page(link(n),title,'Browse '+label.toLowerCase()+' by deadline. Check requirements and the original notice before applying.',
   '<small>JOB CENTRE</small><h1>'+title+'</h1><a href="/job-centre/#'+kind+'">Search and filter all '+kind+'</a><ol start="'+(i+1)+'">'+group.map(r=>'<li data-until="'+r.end+'"><a href="'+r.href+'">'+esc(r.title)+'</a><span>'+esc(r.company+' · '+r.place)+'</span><span>'+esc(r.deadline)+'</span></li>').join('')+'</ol><p>Pages · '+pages+'</p>',{'@type':'CollectionPage'},js);
  maps[kind].push(link(n));
  for(const r of group){
   const title=r.title+' · '+r.company+' · '+r.place;
   page(r.href,title,r.desc,'<small>'+esc((fund?'STUDENT FUNDING':'JOB CENTRE')+' · '+r.region)+'</small><h1>'+esc(r.title)+'</h1><p><strong>'+esc(r.company)+'</strong><br>'+esc(r.place)+'</p><aside>'+esc(r.deadline)+'</aside><h2>Requirements and details</h2><p>'+esc(r.desc)+'</p><p>'+esc(r.notes)+'</p><p><small>'+esc(r.ref)+'</small></p><div data-until="'+r.end+'"><a class="cta" href="/job-centre/#'+r.id+'">View official source and application details →</a><p>Check the destination in the Job Centre before you leave. Never pay anyone to secure a job or release funding.</p></div><a href="'+dir+'">Browse '+label.toLowerCase()+'</a>',
   {identifier:r.id,expires:new Date(r.end).toISOString(),about:{'@type':'Organization',name:r.company}},js);
   maps[kind].push(r.href);
  }
 }
}

const browse='<b>Browse by deadline</b><p><a href="/job-centre/jobs/">All job adverts</a> · <a href="/job-centre/funding/">Bursaries and student funding</a></p>';
assert(source.includes('<div class="foot">'));

const home=read('index.html');
const shops=[...home.matchAll(/<a class="market-deals" href="([^"]+)"/g)].map(m=>plain(m[1]));
const stores=[['UK','GBP','www.amazon.co.uk'],['US','USD','link.amazon'],['Germany','EUR','www.amazon.de']];
const links=stores.map(([name,currency,host])=>{
 const url=shops.find(u=>u.startsWith('https://'+host+'/'));
 assert(url,host);
 return '<li><a rel="sponsored noopener noreferrer" href="'+esc(url)+'">Amazon '+name+' · '+currency+' ↗</a></li>';
}).join('');
page('/shopping/','How to compare Amazon deals from South Africa','Compare US, UK and German offers in rand, including delivery, import charges and product compatibility.',
 '<small>NEF123123 · SHOPPING GUIDE</small><h1>Comparing Amazon deals from South Africa</h1><p>Start with the model number and the size or capacity you need. The same product name can cover several versions. A UK or German search result may show a different model from the US listing.</p><h2>Compare the cost at your door</h2><p>Set your South African delivery address before comparing stores. Check whether the seller ships to you. Add the item price, shipping and any import charges shown at checkout. Convert the total to rand and include any bank fees. Check whether taxes have already been included.</p><aside><b>Example in rand</b><br>A R900 item with R300 delivery and R150 in import charges costs R1,350. A R1,250 local offer with free delivery would save R100 before any exchange fees.</aside><h2>Before ordering</h2><p>For electronics, compare the input voltage, plug, mobile network compatibility and local warranty. For clothing, compare measurements with the seller’s size chart. Check who pays for international returns.</p><h2>Explore the three stores</h2><p>As an Amazon Associate, NEF123123 earns from qualifying purchases.</p><ol>'+links+'</ol><a href="/#news-ads">See featured products on NEF123123</a>');
maps.guides.push('/shopping/');
const disclosure='As an Amazon Associate, NEF123123 earns from qualifying purchases.';
assert(home.includes(disclosure));
// Hint the actual lead image selected for this build, never an unrelated stock host.
let front=home.replace('<link rel="preconnect" href="https://images.unsplash.com">','');
const image=front.match(/<img[^>]*id="heroSlideImg"[^>]*src="([^"]+)"/)?.[1];
if(image && /^https:\/\//.test(image)){
 const host=new URL(plain(image)).origin;
 front=front.replace('</head>',()=>'<link rel="preconnect" href="'+esc(host)+'"><link rel="preload" as="image" fetchpriority="high" referrerpolicy="no-referrer" href="'+esc(plain(image))+'"></head>');
}
front=front.replace('class="malema-x-kicker">Posts on X','class="malema-x-kicker">Selected posts · X archive');
write('index.html',front.replace(disclosure,disclosure+' <a href="/shopping/">Compare delivery and costs</a>'));
const recall='/brief/eff-arya-enalapril-recall/';
if(fs.existsSync(path.join(root,recall,'index.html'))){
 const html=read(recall+'index.html');
 if(html.includes('NEF123123 first published the EFF statement on 29 December 2026')&&!html.includes('application/ld+json')){
 const headline=plain(html.match(/<h1>(.*?)<\/h1>/s)[1]);
 const article=schema({'@type':'NewsArticle',headline,publisher,author:publisher,mainEntityOfPage:origin+recall,
 image:html.match(/property="og:image" content="([^"]+)"/)[1],datePublished:'2026-12-29',dateModified:html.match(/Updated <time datetime="([^"]+)"/)[1]});
 write(recall+'index.html',html.replace('</head>',article+'</head>'));
 }
 maps.guides.push(recall);
}
for(const [name,urls] of Object.entries(maps)){
 assert.equal(new Set(urls).size,urls.length);
 for(const url of urls)assert(fs.existsSync(path.join(root,url,'index.html')),url);
 write(name+'-sitemap.xml','<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'+urls.map(url=>'<url><loc>'+origin+url+'</loc></url>').join('\n')+'\n</urlset>\n');
}
console.log('Published',records.length,'opportunities across',ids.size,'reviewed listings');

// Compile the searchable page from the same active set as the public directories.
import {createHash} from 'node:crypto';
const client=fs.readFileSync(new URL('./job-client.js',import.meta.url),'utf8');
const routes=JSON.parse(source.match(/const routes=(\{.*\});\r?\n/)[1]);
const batch=new Map(reviewed.map(row=>[row[0],row]));
const featured=[],original=[],more=[];
for(const r of records){
 const row=batch.get(r.id);
 const until=new Date(r.end).toISOString();
 if(row){
  const copy=row.slice(0,13);
  copy[13]=until;
  if(r.id.startsWith('jc12-pol'))copy[6]=[row[6],'https://www.polokwane.gov.za/wp-content/uploads/notice.1pdf.pdf#page=1','https://apply.polokwane.gov.za/'];
  (r.fund||/^jc\d+-/.test(r.id)?featured:more).push(copy);
 }else{
  const links=routes[r.id];
  assert(links?.length&&links.length===r.labels.length,r.id);
  const suffix=' · '+r.sector;
  const place=!r.fund&&r.place.endsWith(suffix)?r.place.slice(0,-suffix.length):r.place;
  original.push([r.id,r.title,place,r.ref.replace(/^(PROGRAMME|REFERENCE)\s*/i,''),r.company,r.day==='0'?'':r.day,links,r.desc,r.notes,r.region,r.level,r.sector,[],until,r.mode,r.labels,r.deadline]);
 }
}
const rows=[...featured,...original,...more];
assert.equal(rows.length,records.length);
const freq=new Map(), keys=new Map();
for(const row of rows)for(const v of row){
 if(typeof v==='string'&&v.length>3)freq.set(v,(freq.get(v)||0)+1);
}
for(const [k,n] of freq)if(n>=3)keys.set(k,keys.size);
const packed=rows.map(row=>row.map(v=>keys.get(v)??v));
const payload=JSON.stringify([[...keys.keys()],packed]).replaceAll('<','\\u003c');
const clientJS=client.replace('/*INSERT_LISTINGS*/[[],[]]',()=>payload);
assert(clientJS.includes(payload));
const digest=createHash('sha256').update(clientJS).digest('base64');
const template='<template id="job-template"><article><div class="line"><span class="tag"></span><button class="save" aria-pressed="false">☆ Save</button></div><span class="level"></span><h2></h2><b></b><p class="place"></p><p></p><p class="deadline"><b></b></p><details><summary>Details &amp; official source</summary><p></p><small></small><p></p><button type="button" class="go" data-route="0"></button></details></article></template>';
const reviewSoon=rows.filter(row=>!row[5]&&Date.parse(row[13])<=now+7*86400000);
console.log('Undated listings due for review within 7 days:',reviewSoon.length);
for(const row of reviewSoon)console.log('Review before',row[13],row[0]);
const compact=source.replace('<div class="foot">','<div class="foot">'+browse).replace(/<article hidden [\s\S]*?<\/article>/g,'')
 .replace('<div id="grid">',template+'<div id="grid">')
 .replace(/<noscript>.*?<\/noscript>/,'<noscript><a href="/job-centre/jobs/">Browse jobs</a> · <a href="/job-centre/funding/">Browse funding</a></noscript>')
 .replace(/<script>[\s\S]*?<\/script>/,()=>'<script>'+clientJS+'</script>')
 .replace(/script-src 'sha256-[^']+'/, "script-src 'sha256-"+digest+"'");
assert(compact.includes(template)&&compact.includes(clientJS)&&compact.includes(digest));
write('job-centre/index.html',compact);
console.log('Job Centre HTML bytes:',Buffer.byteLength(source),'→',Buffer.byteLength(compact));

await import('./performance-check.mjs');
