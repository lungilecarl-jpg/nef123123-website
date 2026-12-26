import assert from 'node:assert/strict';
import {test} from 'node:test';
import fs from 'node:fs';
import {collectReports, reportPage, reportRecord} from '../scripts/report-links.mjs';
import {reportShareHtml} from '../story-sharing.js';

const item = {title:'A <test> & "news"', desk:'Breaking News Wire', priority:'high',
  publishedAt:'2026-12-22T23:30:00.000Z', url:'https://www.bbc.com/news/articles/report?at_medium=RSS#foo',
  imageUrl:'https://ichef.bbci.co.uk/test.jpg'};

test('Publisher links retain the same destination through headline changes and edition rotation', () => {
  const first=reportRecord(item,'africa');
  const corrected={...item,title:'Updated news',url:'https://www.bbc.com/news/articles/report?utm_source=news'};
  assert.equal(first.url,'https://www.bbc.com/news/articles/report');
  assert.equal(first.id,reportRecord(corrected,'africa').id);
  const next=collectReports([first],[['africa',[corrected]]]);
  assert.equal(next.links.size,1);
  const archived=collectReports([...next.links.values()],[]);
  assert.deepEqual(archived.current,{});
  const html=reportPage(archived.links.get(first.id),'/test.css',false);
  assert.ok(html.includes('From the archive'));
  assert.ok(html.includes('Updated news'));
  assert.ok(html.includes('href="'+first.url+'"'));
  assert.ok(html.includes('23 December 2026'));
  assert.ok(html.includes('SAST'));
  assert.ok(html.includes('data-no-ads'));
  assert.ok(html.includes('noindex,follow'));
});

test('Publisher links restrict hosts, escape content and exclude unpublished and original stories', () => {
  for(const url of ['javascript:alert(1)','http://www.bbc.com/a','https://bbc.com.example.org/a',
    'https://bbc.com@other.invalid/url','https://user@bbc.com/test','https://bbc.com/']) {
    assert.equal(reportRecord({...item,url},'news'),null);
  }
  for(const fields of [{priority:'low'},{isInternalArticle:true},{slug:'test'},{desk:'Other'},{publishedAt:'bad'}]){
    assert.equal(reportRecord({...item,...fields},'news'),null);
  }
  const record=reportRecord({...item,imageUrl:'https://example.org/pixel'},'africa');
  const html=reportPage(record,'/test.css',true);
  assert.ok(!html.includes('example.org'));
  assert.ok(!html.includes('<test>'));
  assert.ok(html.includes('A &lt;test&gt; &amp; &quot;news&quot;'));
  assert.equal(reportShareHtml('../redirect','X'),'');
  assert.ok(reportShareHtml(record.id,item.title).includes('utm_source%3Dfacebook'));
});

test('Every active and retired report resolves to a page with its own preview and publisher URL', () => {
  const saved=JSON.parse(fs.readFileSync('data/report-links.json','utf8'));
  const editions=['live-trending-wire','live-africa'].map(file=>[file==='live-africa'?'africa':'news',
    JSON.parse(fs.readFileSync('data/'+file+'.json','utf8')).items]);
  const {links,current}=collectReports(saved,editions);
  assert.deepEqual(JSON.parse(fs.readFileSync('dist/data/report-links.json','utf8')),current);
  for(const [id,report] of links){
    const html=fs.readFileSync('dist/brief/'+id+'/index.html','utf8');
    const url='https://www.nef123123.co.za/brief/'+id+'/';
    assert.ok(html.includes('rel="canonical" href="'+url+'"'));
    assert.ok(html.includes('property="og:url" content="'+url+'"'));
    assert.ok(html.includes('href="'+report.url.replaceAll('&','&amp;')+'"'));
    assert.ok(html.includes('href="/#latest-news"'));
    assert.ok(html.includes('href="/#africa"'));
  }
});
