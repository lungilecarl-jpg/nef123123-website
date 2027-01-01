import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {orderEdition} from '../news-edition.js';
import {createRefreshGate} from '../live-feed-resilience.js';
const now=Date.now();
const make=(title,age,priority='high')=>({title,priority,publishedAt:new Date(now-age*3600000).toISOString(),url:'https://example.org/'+title});
const lead=make('South Africa budget',1,'critical');
const rows=[make('Old report',25),make('Future',-4),make('Current',0.2),lead,lead];
assert.deepEqual(orderEdition(rows,now).map(r=>r.title),['South Africa budget','Current','Old report']);
let calls=0;
const gate=createRefreshGate(async()=>{calls++});
await Promise.all([gate(),gate(),gate(true)]);
await gate();
assert.equal(calls,1);
await gate(true);
assert.equal(calls,2);
const html=readFileSync('dist/job-centre/index.html','utf8');
const script=html.split('<script>')[1].split('</script>')[0];
const hash=createHash('sha256').update(script).digest('base64');
assert(html.includes("script-src 'sha256-"+hash+"'"));
assert.equal(html.match(/<article\b/g)?.length,1);
assert(html.includes('href="/job-centre/jobs/"')&&html.includes('href="/job-centre/funding/"'));
const [dict,data]=JSON.parse(script.split('const [dictionary,rows]=')[1].split(';\nconst template=')[0]);
const ids=new Set();
for(const row of data){
 const [key,title,,,company,,source,,,,,,,end]=row.map(v=>typeof v==='number'?dict[v]:v);
 assert(key&&title&&company&&Number.isFinite(Date.parse(end))&&!ids.has(key));
 ids.add(key);
 for(const link of [source].flat()){
  const u=new URL(link);
  assert(u.protocol==='https:'&&!u.username&&!u.password&&!u.port);
 }
}
console.log('Verified news order, refresh gate, CSP and',ids.size,'distinct opportunity IDs with HTTPS destinations');

const seller = 'google.com, pub-7782426836472981, DIRECT, f08c47fec0942fa0';
const published = readFileSync('dist/ads.txt','utf8');
assert.equal(published,readFileSync('ads.txt','utf8'));
assert(published.split(/\r?\n/).includes(seller));
const homepage = readFileSync('dist/index.html','utf8');
assert(homepage.includes('ca-pub-7782426836472981'));
assert(homepage.includes("base-uri 'none'") && homepage.includes("form-action 'self'"));
for (const line of readFileSync('dist/robots.txt','utf8').split(/\r?\n/)) {
 if (line.startsWith('Sitemap: ')) assert(readFileSync('dist'+new URL(line.slice(9)).pathname,'utf8').includes('<urlset'));
}
