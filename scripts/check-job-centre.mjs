import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import vm from 'node:vm';
const html=readFileSync('job-centre/index.html','utf8');
assert.equal(html,readFileSync('public/job-centre/index.html','utf8'));
const script=html.match(/<script>([\s\S]*?)<\/script>/)[1];
assert.ok(html.includes("script-src 'sha256-"+createHash('sha256').update(script).digest('base64')+"'"));
new vm.Script(script);
for(const marker of ['function draw(','function updateDates(','function destination(','function switchView(','updateDates();focusJob();']) assert.ok(script.includes(marker),marker);
const rows=JSON.parse(script.match(/const reviewedListings=(\[[\s\S]*?\]);/)[1]);
assert.ok(rows.length>=2046,'Unexpected loss of stored records; investigate before lowering baseline');
assert.equal(new Set(rows.map(r=>r[0])).size,rows.length);
for(const r of rows){const u=new URL(r[6]);assert.equal(u.protocol,'https:');assert.ok(!u.username&&!u.password&&!u.port);}
console.log('Job Centre integrity passed:',rows.length);
