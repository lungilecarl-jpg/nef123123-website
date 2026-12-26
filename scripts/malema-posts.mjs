// News feeds supply candidate URLs only. X oEmbed must confirm the post and
// author. Never put third-party HTML or executable widgets in the saved card.
import { fetchWithTimeout, MALEMA_PORTRAITS as portraits, malemaPortraitAt } from '../live-feed-resilience.js';

const profile = 'https://x.com/Julius_S_Malema';
const articleHosts = new Set(['www.citizen.co.za','www.dailymaverick.co.za','www.sabcnews.com','businesstech.co.za']);
const start = '<!-- MALEMA_POSTS_START -->';
const end = '<!-- MALEMA_POSTS_END -->';
const linkPattern = /https:\/\/(?:www\.)?(?:twitter|x)\.com\/Julius_S_Malema\/status\/(\d{19})(?!\d)/gi;
const byNewest = (a,b) => b.localeCompare(a);
const timestamp = id => Number(BigInt(id) >> 22n) + 1288834974657;

export function linkedPosts(raw) {
  return [...String(raw || '').matchAll(linkPattern)].map(match=>match[1]);
}

function plain(text) {
  return text.replace(/&#(\d+);/g,(_,s)=>String.fromCodePoint(Number(s)))
    .replace(/&#x([\da-f]+);/gi,(_,s)=>String.fromCodePoint(parseInt(s,16)))
    .replace(/&quot;/g,'"').replace(/&apos;/g,"'").replace(/&lt;/g,'<')
    .replace(/&gt;/g,'>').replace(/&nbsp;/g,' ').replace(/&amp;/g,'&')
    .replace(/\s+/g,' ').trim();
}
function escape(text) {
  return text.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
}

export function previewText(data,id) {
  const normalized = value => String(value).replace(/^https:\/\/twitter\.com\//,'https://x.com/');
  if (normalized(data?.author_url)!==profile || normalized(data?.url)!==profile+'/status/'+id) return '';
  const body = String(data.html).match(/<p\b[^>]*>([\s\S]*?)<\/p>/i)?.[1];
  if (!body) return '';
  const text = plain(body.replace(/<a\b[^>]*>pic\.twitter\.com\/[^<]*<\/a>/gi,'')
    .replace(/<[^>]*>/g,' ').replace(/https?:\/\/\S+/g,''));
  return excerptText(text);
}

function excerptText(raw) {
  const text=raw.replace(/^RT\s+@/i,'Reposted @').replace(/\s+/g,' ').trim();
  if(!text)return '';
  const words = text.split(' ');
  let excerpt = '';
  for (const word of words.slice(0,22)) {
    const next = (excerpt+' '+word).trim();
    if (Array.from(next).length>128) break;
    excerpt = next;
    if (/[.?!]$/.test(word) && excerpt.length>=45) break;
  }
  if (!excerpt) return '';
  return excerpt.length < text.length && !/[.?!…]$/.test(excerpt) ? excerpt+'…' : excerpt;
}

export function postMarkup(id,text) {
  if (!/^\d{19}$/.test(id) || !text) throw Error('Invalid post preview');
  const date = new Date(timestamp(id)+7200000);
  const label = date.getUTCDate()+' '+['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'][date.getUTCMonth()]+' '+date.getUTCFullYear();
  const labelText=text.startsWith('Reposted ')?escape(text):'“'+escape(text)+'”';
  return '<a class="malema-post" href="'+profile+'/status/'+id+'" target="_blank" rel="noopener noreferrer"><time datetime="'+date.toISOString().slice(0,10)+'">'+label+'</time><span>'+labelText+'</span><b aria-hidden="true">↗</b></a>';
}

export async function refreshPostPreviews(html,results,{fetchImpl=globalThis.fetch,nowMs=Date.now()}={}) {
  const before=html.indexOf(start),after=html.indexOf(end);
  if(before<0 || after<before) return html;
  const current=html.slice(before+start.length,after);
  const rows=new Map();
  for (const [row] of current.matchAll(/<a class="malema-post" [^>]*>[\s\S]*?<\/a>/g)){
    const id=linkedPosts(row)[0];
    if(id) rows.set(id,row);
  }
  const ids=new Set(results.flatMap(r=>r.linkedPostIds || []));
  const articles=results.flatMap(r=>r.items||[]).filter(item=>{
    if(!/\b(?:malema|eff)\b/i.test([item.title,item.summary].join(' ')))return false;
    try{
      const url=new URL(item.url);
      return url.protocol==='https:' && !url.username && !url.password && !url.port && articleHosts.has(url.hostname);
    }catch{return false;}
  }).slice(0,4);
  await Promise.allSettled(articles.map(async item=>{
    const raw=await fetchWithTimeout(item.url,{as:'text',timeout:5000,fetchImpl,redirect:'error'});
    for(const id of linkedPosts(raw)) ids.add(id);
  }));
  const cutoff=[...rows.keys()].sort(byNewest)[1]||'';
  const candidates=[...ids].filter(id=>/^\d{19}$/.test(id)&&!rows.has(id)&&id>cutoff&&timestamp(id)<=nowMs)
    .sort(byNewest).slice(0,4);
  await Promise.allSettled(candidates.map(async id=>{
    const query=new URLSearchParams({url:'https://twitter.com/Julius_S_Malema/status/'+id,omit_script:'true'});
    const data=await fetchWithTimeout('https://publish.twitter.com/oembed?'+query,{timeout:5000,fetchImpl});
    const text=previewText(data,id);
    if(text)rows.set(id,postMarkup(id,text));
  }));
  return renderActivity(html,rows);
}

// The stored picture is the activity offset. Only confirmed new X activity
// advances it. The independent clock must never be written back to the feed.
const photoPattern=/(<img class="malema-x-photo" src=")([^"]+)(")/;
function renderActivity(html,rows){
  const before=html.indexOf(start),after=html.indexOf(end);
  if(before<0||after<before)return html;
  const current=html.slice(before+start.length,after);
  const ids=[...rows.keys()].sort(byNewest).slice(0,2);
  const next=ids.map(id=>rows.get(id));
  if(next.length<2||next.every(row=>current.includes(row)))return html;
  const updated=html.slice(0,before+start.length)+'\n            '+next.join('\n            ')+'\n            '+html.slice(after);
  if(ids[0] <= (linkedPosts(current)[0]||''))return updated;
  return updated.replace(photoPattern,(_,open,previous,close)=>
    open+portraits[(portraits.indexOf(previous)+1)%portraits.length]+close);
}

// Preselect the right local photo for initial paint without changing the source
// index.html. Preserve the offset so the browser can correct stale builds.
export function renderTimedPortrait(html, now=Date.now()){
  return html.replace(photoPattern, (match, open, src, close) => {
    const base=portraits.indexOf(src);
    if(base<0)return match;
    const {index}=malemaPortraitAt(base,now);
    return open+portraits[index]+close+' data-portrait-base="'+base+'"';
  });
}

export function activitySnapshot(html){
  const block=html.split(start)[1]?.split(end)[0]||'';
  const posts=[];
  for(const [row] of block.matchAll(/<a class="malema-post" [^>]*>[\s\S]*?<\/a>/g)){
    const id=linkedPosts(row)[0];
    const match=row.match(/<time datetime="([0-9-]+)">([^<]+)<\/time><span>([^<]+)<\/span>/);
    if(id&&match)posts.push({id,date:match[1],label:match[2],text:plain(match[3])});
  }
  return {photo:portraits.indexOf(html.match(photoPattern)?.[2]),posts};
}

// Server-side only. X includes replies, quotes and reposts when no exclusions
// are set. Authenticate only to api.x.com and never pass a token to a publisher.
export async function refreshFromX(html,{token,fetchImpl=globalThis.fetch,nowMs=Date.now()}={}){
  if(!token)return html;
  const current=html.split(start)[1]?.split(end)[0];
  if(!current)return html;
  const rows=new Map();
  for(const [row] of current.matchAll(/<a class="malema-post" [^>]*>[\s\S]*?<\/a>/g)){
    const id=linkedPosts(row)[0];
    if(id)rows.set(id,row);
  }
  const latest=[...rows.keys()].sort(byNewest)[0];
  const read=path=>fetchWithTimeout('https://api.x.com/2/'+path,{
    fetchImpl,redirect:'error',headers:{Authorization:'Bearer '+token}
  });
  const user=(await read('users/by/username/Julius_S_Malema')).data;
  if(user?.username?.toLowerCase()!=='julius_s_malema'||!/^\d+$/.test(user.id))throw Error('Unverified X account');
  const params=new URLSearchParams({'tweet.fields':'author_id,referenced_tweets','max_results':'10'});
  if(latest)params.set('since_id',latest);
  const timeline=await read('users/'+user.id+'/tweets?'+params);
  for(const post of timeline?.data||[]){
    if(post?.author_id!==user.id||!/^\d{19}$/.test(post.id)||post.id<=latest||timestamp(post.id)>nowMs)continue;
    const repost=post.referenced_tweets?.some(ref=>ref.type==='retweeted');
    const text=excerptText(String(post.text||'').replace(/https?:\/\/\S+/g,''));
    const description=repost&&!text.startsWith('Reposted ')?'Reposted on X'+(text?' · '+text:''):text;
    rows.set(post.id,postMarkup(post.id,description||'View media on X'));
  }
  return renderActivity(html,rows);
}
