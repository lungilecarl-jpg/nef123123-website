import test from 'node:test';
import { renderTimedPortrait, linkedPosts, postMarkup, previewText, refreshPostPreviews, activitySnapshot, refreshFromX } from '../scripts/malema-posts.mjs';
import { malemaPortraitAt, MALEMA_PORTRAITS } from "../live-feed-resilience.js";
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
    assert.equal(new Set(linkedPosts(matches[0][0])).size,2);
    assert.equal((matches[0][0].match(/class="malema-post"/g)||[]).length,2);
    const card=matches[0][0];
    assert.ok(html.indexOf('id="heroSlideTitle"') < matches[0].index! && matches[0].index! < html.indexOf('id="latest-news"'),file);
    assert.match(html,/<\/article>\s*<article\b[^>]*id="malemaXCard"/);
    assert.ok(card.includes('Julius Sello Malema')&&card.includes('https://x.com/Julius_S_Malema'));
    assert.ok(card.includes('id="malemaXLoad"')&&card.includes('id="malemaXStop"'));
    assert.ok(!card.includes('<iframe')&&!card.includes('data-live-trending-card'));
    assert.match(card,/<a\b[^>]*id="malemaXProfileLink"[^>]*href="https:\/\/x\.com\/Julius_S_Malema"[^>]*>[\s\S]*?<img\b[^>]*src="[^"]+\.jpg"[\s\S]*?<h3\b[^>]*>Julius Sello Malema<\/h3>[\s\S]*?<\/a>/);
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

test('Daily X excerpts require confirmed authorship, stay ordered and survive outages',async()=>{
  const ids=['2132437799106179292','2127803898433789966','2126312073898631455'];
  const root='https://x.com/Julius_S_Malema';
  const [newest,middle,oldest]=ids;
  const html='before<!-- MALEMA_POSTS_START -->'+postMarkup(middle,'fixture B')+postMarkup(oldest,'fixture C')+'<!-- MALEMA_POSTS_END -->after';
  const candidate=root+'/status/'+newest;
  const data={author_url:root,url:candidate,html:'<blockquote><p>Fixture &amp; &lt;test&gt; <a href="https://t.co/test">pic.twitter.com/test</a></p></blockquote>'};
  assert.equal(previewText({...data,author_url:'https://x.com/other'},newest),'');
  assert.equal(previewText({...data,url:root+'/status/'+middle},newest),'');
  assert.equal(previewText(data,newest),'Fixture & <test>');
  assert.deepEqual(linkedPosts('https://x.com/other/status/'+newest),[]);
  const results=[{linkedPostIds:[newest,newest,middle,oldest]}];
  const nowMs=Date.parse('2026-12-25T00:00:00Z');
  let calls=0;
  const updated=await refreshPostPreviews(html,results,{nowMs,fetchImpl:async(url:string)=>{
    calls++;
    assert.equal(new URL(url).hostname,'publish.twitter.com');
    return Response.json(data);
  }});
  assert.equal(calls,1);
  assert.deepEqual(linkedPosts(updated),[newest,middle]);
  assert.ok(updated.includes('Fixture &amp; &lt;test&gt;'));
  assert.ok(updated.includes('14 Dec 2026'));
  assert.equal(await refreshPostPreviews(html,results,{nowMs,fetchImpl:async()=>new Response('Unavailable',{status:429})}),html);
  assert.equal(await refreshPostPreviews(html,results,{nowMs,fetchImpl:async()=>Response.json({...data,author_url:'https://x.com/other'})}),html);
  const article='https://www.citizen.co.za/news/fixture/';
  const fromArticle=await refreshPostPreviews(html,[{items:[{title:'Malema',url:article}]}],{nowMs,
    fetchImpl:async(url:string)=>url===article?new Response(candidate):Response.json(data)});
  assert.equal(fromArticle,updated);
});

test('Confirmed posts and reposts advance the portrait once, outages and duplicates preserve it',async()=>{
  const html=fs.readFileSync('index.html','utf8');
  const now=Date.parse('2030-01-01T12:00:00Z');
  const id=(minutes:number)=>String(BigInt(now-minutes*60000-1288834974657)<<22n);
  const owner='7654321';
  const first={id:id(2),author_id:owner,text:'Check <this> & that'};
  const again={id:id(1),author_id:owner,text:'RT @original: News update',referenced_tweets:[{type:'retweeted',id:id(5)}]};
  let responses=[first];
  let calls=0;
  const get=async(url:string,options:any)=>{
    calls++;
    assert.equal(new URL(url).origin,'https://api.x.com');
    assert.equal(options.redirect,'error');
    assert.equal(options.headers.Authorization,'Bearer fake-test');
    if(url.includes('/by/username/'))return Response.json({data:{id:owner,username:'Julius_S_Malema'}});
    assert.equal(new URL(url).pathname,'/2/users/'+owner+'/tweets');
    assert.equal(new URL(url).searchParams.has('exclude'),false);
    assert.ok(new URL(url).searchParams.get('since_id'));
    return Response.json({data:responses});
  };
  const opts={token:'fake-test',fetchImpl:get,nowMs:now};
  assert.equal(await refreshFromX(html,{...opts,token:''}),html);
  assert.equal(calls,0);
  const one=await refreshFromX(html,opts);
  assert.notEqual(activitySnapshot(one).photo,activitySnapshot(html).photo);
  assert.ok(one.includes('Check &lt;this&gt; &amp; that'));
  assert.equal(await refreshFromX(one,opts),one);
  responses=[again,{...first,id:id(0),author_id:'9999'}];
  const two=await refreshFromX(one,opts);
  const data=activitySnapshot(two);
  assert.notEqual(data.photo,activitySnapshot(one).photo);
  assert.deepEqual(data.posts.map(p=>p.id),[again.id,first.id]);
  assert.equal(data.posts[0].text,'Reposted @original: News update');
  assert.equal(await refreshFromX(two,opts),two);
  assert.ok(!two.includes('fake-test'));
  await assert.rejects(refreshFromX(two,{...opts,fetchImpl:async()=>new Response(null,{status:429})}));
});

test('Portrait rotation follows midnight, 08:00 and 16:00 SAST even when X is unavailable',()=>{
  const start=Date.parse('2026-12-26T00:00:00+02:00');
  const period=8*60*60*1000;
  const html=fs.readFileSync('index.html','utf8');
  assert.equal(new Set(MALEMA_PORTRAITS).size,4);
  for(const [base,src] of MALEMA_PORTRAITS.entries()){
    const local=src.startsWith('/src/')?src.slice(1):'public'+src;
    assert.ok(fs.statSync(local).size>10000,local);
    const source=html.replace(/(class="malema-x-photo" src=")[^"]+/, '$1'+src);
    for(let slot=-1;slot<12;slot++){
      const at=start+slot*period;
      const {index,nextChange}=malemaPortraitAt(base,at);
      assert.equal(index,(slot+base+4)%4);
      assert.equal(nextChange,at+period);
      assert.equal(malemaPortraitAt(base,nextChange-1).index,index);
      assert.notEqual(malemaPortraitAt(base,nextChange).index,index);
      assert.notEqual(malemaPortraitAt((base+1)%4,at).index,index);
      const rendered=renderTimedPortrait(source,at);
      assert.ok(rendered.includes('class="malema-x-photo" src="'+MALEMA_PORTRAITS[index]+'" data-portrait-base="'+base+'"'));
      assert.deepEqual(linkedPosts(rendered),linkedPosts(source));
    }
  }
  const built=fs.readFileSync('dist/index.html','utf8');
  assert.ok(built.includes('data-portrait-base="'+activitySnapshot(html).photo+'"'));
  assert.deepEqual(JSON.parse(fs.readFileSync('dist/data/malema-activity.json','utf8')),activitySnapshot(html));
});
