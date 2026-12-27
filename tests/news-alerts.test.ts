import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {collectReports,newsAlerts,reportPage} from '../scripts/report-links.mjs';

test('Only new editorial content creates a new alert with the same permanent news link',()=>{
  const report = {title:'A new story',summary:'First report',desk:'Breaking News Wire',
    publishedAt:'2026-12-27T04:00:00Z',url:'https://www.citizen.co.za/news/example/',priority:'high'};
  const now=Date.parse(report.publishedAt)+600000;
  function edition(item:any,previous:any[]=[],stamp=now) {
    const {links,current} = collectReports(previous,[['news',[item]]],stamp);
    return {saved:[...links.values()],alert:newsAlerts(links,new Set(Object.values(current)),[])[0]};
  }
  const first=edition(report);
  assert.equal(first.alert.updated,false);
  const same=edition({...report,imageUrl:'https://media.citizen.co.za/new.jpg',trendingScore:123},first.saved);
  assert.deepEqual(first.alert,same.alert);
  const revised=edition({...report,summary:'New facts'},same.saved);
  const html = reportPage(revised.saved[0],'/test.css',true);
  assert.ok(html.includes('New facts</p>'));
  assert.ok(html.includes('Updated <time'));
  assert.ok(html.includes('href="/#newsAlerts"'));
  assert.equal(revised.alert.updated,true);
  assert.notEqual(revised.alert.id,first.alert.id);
  assert.equal(revised.alert.path,first.alert.path);
  assert.equal(Date.parse(revised.alert.publishedAt),now);
  const next=edition({...report,summary:'New facts'},revised.saved,now+600000);
  assert.deepEqual(next.alert,revised.alert);
  assert.equal(edition({...report,desk:'Advertising'}).alert,undefined);
});

test('Alerts lead to actual built stories, and both site layouts ship the same worker',()=>{
  const rows=JSON.parse(fs.readFileSync('dist/data/news-alerts.json','utf8'));
  assert.ok(rows.length>0);
  for(const row of rows){
    assert.match(row.id,/^[a-f0-9]{20}$/);
    assert.match(row.path,/^\/(brief\/[a-f0-9]{20}\/|news\/[a-z0-9-]+)$/);
    assert.ok(fs.existsSync('dist'+row.path+(row.path.endsWith('/')?'index.html':'.html')));
  }
  for (const file of ['sw.js','news.webmanifest']) {
    assert.equal(fs.readFileSync('dist/'+file,'utf8'),fs.readFileSync(file,'utf8'));
  }
});

test('A push must be displayed before confirmation and notification clicks stay on NEF123123',async()=>{
  const handlers:any={},actions:any[]=[];
  const origin='https://www.nef123123.co.za';
  const self={location:{origin},addEventListener:(type:string,fn:any)=>handlers[type]=fn,
    registration:{showNotification:async()=>actions.push('visible')},
    clients:{matchAll:async()=>[],openWindow:async(url:string)=>actions.push(url)}};
  vm.runInNewContext(fs.readFileSync('public/sw.js','utf8'),{self,URL,fetch:async(url:string)=>actions.push(url)});
  let job;
  const waitUntil=(promise:any)=>{job=promise};
  handlers.push({data:{json:()=>({challenge:'12345678-1234-1234-1234-123456789abc'})},waitUntil});
  await job;
  assert.equal(actions[0],'visible');
  assert.match(actions[1],/\/confirm$/);
  for(const url of [origin+'/brief/test/','https://bad.example/']){
    handlers.notificationclick({notification:{close(){},data:{url}},waitUntil});
    await job;
  }
  assert.deepEqual(actions.slice(-2),[origin+'/brief/test/',origin+'/']);
});

test('Branch-root alert links stay readable during a Pages deployment',()=>{
  const raw=JSON.parse(fs.readFileSync('data/news-alerts.json','utf8'));
  const built=JSON.parse(fs.readFileSync('dist/data/news-alerts.json','utf8'));
  assert.deepEqual(raw,built);
  for (const {path} of raw) {
    if (!path.startsWith('/brief/')) continue;
    const page=fs.readFileSync('.'+path+'index.html','utf8');
    assert.ok(page.includes('href="/styles.css"'));
    const bundled=fs.readFileSync('dist'+path+'index.html','utf8');
    assert.equal(page===bundled.replace(/\/assets\/styles-[\w-]+\.css/,'/styles.css'),true,path);
  }
});

test('An approved cross-post has one alert, one report and both original videos',()=>{
  const videos=JSON.parse(fs.readFileSync('data/approved-social.json','utf8'));
  for(const prefix of ['.','dist']){
    const alerts=JSON.parse(fs.readFileSync(prefix+'/data/news-alerts.json','utf8'));
    const home=fs.readFileSync(prefix+'/index.html','utf8');
    for(const video of videos){
      const matches=alerts.filter((row:any)=>row.title===video.title && row.publishedAt===video.publishedAt);
      assert.equal(matches.length,1);
      const page=fs.readFileSync(prefix+matches[0].path+'index.html','utf8');
      assert.ok(page.includes('href="'+video.facebook+'"'));
      assert.ok(page.includes('href="'+video.instagram+'"'));
      assert.ok(page.includes('src="'+video.image+'"'));
      assert.ok(fs.existsSync(prefix+video.image));
      if (video===videos[0]) {
        const feature=home.slice(home.indexOf('id="latest-news"'),home.indexOf('id="latestNewsMsnGrid"'));
        assert.ok(feature.includes('href="'+matches[0].path+'"'));
      }
    }
  }
});
