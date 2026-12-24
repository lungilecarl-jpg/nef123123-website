import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {createRefreshGate,createBoundedHeroDeck} from '../live-feed-resilience.js';

test('REFRESH-1. Background and manual news refreshes share in-flight work and respect the interval',async()=>{
  let clock=0,calls=0;
  let release:()=>void;
  const run=createRefreshGate(()=>{calls++;return new Promise<void>(resolve=>{release=resolve;});},{intervalMs:300000,now:()=>clock});
  const first=run();
  assert.equal(run(true),first);
  await Promise.resolve();
  assert.equal(calls,1);
  release!();await first;
  clock=299999;
  assert.equal(await run(),false);
  assert.equal(calls,1);
  clock=300000;
  const second=run();await Promise.resolve();
  assert.equal(calls,2);release!();await second;
  const manual=run(true);await Promise.resolve();assert.equal(calls,3);release!();await manual;
});
test('REFRESH-2. Rejected refreshes release the gate but still honor background throttling',async()=>{
  let clock=0,calls=0;
  const run=createRefreshGate(async()=>{calls++;if(calls===1)throw Error('offline');return 'saved';},{intervalMs:10,now:()=>clock});
  await assert.rejects(run(),/offline/);
  assert.equal(await run(),false);
  clock=11;
  assert.equal(await run(),'saved');
  assert.equal(calls,2);
});
test('REFRESH-3. A long-running hero retains permanent shortcuts and the currently displayed slide, with bounded dynamic slots',()=>{
  const fixture=(title:string)=>({title,href:'#latest-news',img:'/assets/photo.jpg'});
  const original=[fixture('Permanent A'),fixture('Permanent B')];
  const slides=original.slice();
  const insert=createBoundedHeroDeck(slides,3);
  const first=insert(fixture('Current dynamic story'),0);
  assert.deepEqual(first,{index:2,replaced:false});
  const current=slides[2];
  for(let i=0;i<300;i++)insert(fixture('New report '+i),2);
  assert.equal(slides.length,5);
  assert.deepEqual(slides.slice(0,2),original);
  assert.equal(slides[2],current);
  assert.equal(insert(current,2),null);
  assert.equal(insert({title:'',img:'/foo'},2),null);
  assert.ok(slides.some(s=>s.title==='New report 299'));
});
test('REFRESH-4. Scheduled news updates explicitly publish the refreshed static build',()=>{
  const workflow=fs.readFileSync(new URL('../.github/workflows/daily-news-update.yml',import.meta.url),'utf8');
  const deploy=fs.readFileSync(new URL('../.github/workflows/deploy-pages.yml',import.meta.url),'utf8');
  assert.match(workflow,/cron: '0 4 \* \* \*'/);
  assert.match(workflow,/cron: '17 10,16,22 \* \* \*'/);
  assert.match(workflow,/needs: update-daily-wire/);
  assert.match(workflow,/uses: \.\/\.github\/workflows\/deploy-pages\.yml/);
  assert.match(deploy,/workflow_call:/);
  assert.match(deploy,/ref: \$\{\{ inputs\.source_ref \|\| github\.sha \}\}/);
});
