import test from 'node:test';
import assert from 'node:assert/strict';
import {
  BREAKING_NEWS_WIRE_SOURCE,
  buildResilientWireSnapshot,
  fetchWireFeeds,
  parseWpJsonPostsToWireCandidates as parseStaticWp,
} from '../scripts/update-daily-wire.mjs';
import { parseWpJsonPostsToWireCandidates as parseServerWp } from '../server/live-trending-wire.ts';

const now=Date.parse('2026-12-24T23:00:00Z');
const previousAt='2026-12-24T11:05:36.357Z';
const feed=(id:string)=>({id,url:'https://example.com/'+id,format:'wp-json' as const,
  publisherName:id,category:'BREAKING NEWS WIRE',requireImage:true,
  defaultImageUrl:'https://example.com/photo.jpg'});
const post=(slug:string,title:string,dateFields:Record<string,string>={date_gmt:'2026-12-24T10:05:00'})=>({
  title:{rendered:title},excerpt:{rendered:'Details of '+title},
  link:'https://example.com/news/'+slug,...dateFields,
  _embedded:{'wp:featuredmedia':[{source_url:'https://example.com/photos/'+slug+'.jpg'}]},
});
const priorItems=[
  ...parseStaticWp([post('saved-citizen','Parliament examines municipal water reforms')],feed('citizen')),
  ...parseStaticWp([post('saved-sabc','Urgent Eskom grid emergency update')],feed('sabc')),
  ...parseStaticWp([post('saved-maverick','Treasury details mining budget proposals')],feed('maverick')),
];
const previous={updatedAt:previousAt,items:priorItems};

test('WIRE-SYNC-1. Static and API WordPress parsers preserve UTC, explicit offsets and local SAST',()=>{
  const examples=[
    [post('utc','Treasury budget', {date_gmt:'2026-12-24T10:05:00',date:'2026-12-24T12:05:00'}),'2026-12-24T10:05:00.000Z'],
    [post('utc-z','Treasury budget', {date_gmt:'2026-12-24T10:05:00Z'}),'2026-12-24T10:05:00.000Z'],
    [post('local','Treasury budget', {date:'2026-12-24T12:05:00'}),'2026-12-24T10:05:00.000Z'],
    [post('offset','Treasury budget', {date:'2026-12-24T12:05:00+02:00'}),'2026-12-24T10:05:00.000Z'],
  ] as const;
  for(const [item,expected] of examples){
    assert.equal(parseStaticWp([item],feed('wire'))[0]?.publishedAt,expected);
    assert.equal(parseServerWp([item],feed('wire'))[0]?.publishedAt,expected);
  }
});

test('WIRE-SYNC-2. Isolate successful, empty/low-priority, HTTP-failed and timed-out providers',async()=>{
  const feeds=['citizen','maverick','sabc','slow'].map(feed);
  const results=await fetchWireFeeds(feeds,{nowMs:now,timeoutMs:50,fetchImpl:async url=>{
    const id=new URL(String(url)).pathname.slice(1);
    if(id==='slow')return new Promise<Response>(()=>{});
    if(id==='sabc')return new Response('unavailable',{status:503});
    const item=id==='citizen'?post('fresh','Cabinet announces new energy program'):post('lotto','Weekend lottery results');
    return new Response(JSON.stringify([item]),{status:200,headers:{'Content-Type':'application/json'}});
  }});
  assert.deepEqual(results.map(r=>[r.id,r.status,r.eligible]),[
    ['citizen','available',1],['maverick','no-eligible-reports',0],['sabc','unavailable',0],['slow','unavailable',0],
  ]);
  const snapshot=buildResilientWireSnapshot([],results,previous,now);
  assert.equal(snapshot.liveFetched,true);
  assert.equal(snapshot.partialRefresh,true);
  assert.equal(snapshot.staleFallback,false);
  assert.equal(snapshot.updatedAt,new Date(now).toISOString());
  assert.equal(snapshot.dayKey,'2026-12-25');
  assert.deepEqual(snapshot.items.map(item=>item.id).sort(),[
    'citizen:https://example.com/news/fresh',
    'maverick:https://example.com/news/saved-maverick',
    'sabc:https://example.com/news/saved-sabc',
  ].sort());
  assert.ok(snapshot.items.every(item=>item.desk===BREAKING_NEWS_WIRE_SOURCE&&['critical','high'].includes(item.priority)));
  assert.equal(snapshot.sourceStatus.length,4);
});

test('WIRE-SYNC-3. Complete provider outage never relabels the last saved edition as fresh',()=>{
  const results=['citizen','maverick','sabc'].map(id=>({id,status:'unavailable',eligible:0,items:[]}));
  const snapshot=buildResilientWireSnapshot([],results,previous,now);
  assert.equal(snapshot.updatedAt,previousAt);
  assert.equal(snapshot.dayKey,'2026-12-24');
  assert.equal(snapshot.lastAttemptedAt,new Date(now).toISOString());
  assert.equal(snapshot.liveFetched,false);
  assert.equal(snapshot.staleFallback,true);
  assert.deepEqual(snapshot.items.map(item=>item.id).sort(),priorItems.map(item=>item.id).sort());
});

test('WIRE-SYNC-4. No qualified stories and no saved wire reports do not invent a success timestamp',()=>{
  const snapshot=buildResilientWireSnapshot([],[],null,now);
  assert.equal(snapshot.updatedAt,null);
  assert.equal(snapshot.dayKey,null);
  assert.equal(snapshot.liveFetched,false);
  assert.equal(snapshot.staleFallback,false);
  assert.equal(snapshot.items.length,0);
});
