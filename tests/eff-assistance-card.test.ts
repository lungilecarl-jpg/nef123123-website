import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { syncIndexHtmlLiveTrendingCards } from '../scripts/update-daily-wire.mjs';

test('EFF assistance is one persistent, searchable news tile in source and production', () => {
  for (const file of ['index.html', 'dist/index.html']) {
    const html=fs.readFileSync(file,'utf8');
    const matches=[...html.matchAll(/<article\b[^>]*id="effAssistanceCard"[^>]*>[\s\S]*?<\/article>/g)];
    assert.equal(matches.length,1,file);
    assert.ok(html.indexOf('id="heroSlideTitle"') < matches[0].index! && matches[0].index! < html.indexOf('id="latest-news"'),file);
    assert.ok(matches[0][0].includes('data-searchable'),file);
    assert.ok(!matches[0][0].includes('data-live-trending-card'),file);
    for(const value of ['https://effonline.org/labour-desk/', 'https://effonline.org/eff-membership/', 'mailto:info@effonline.org', 'tel:+27114032313', 'Winnie Madikizela Mandela House', '119 Marshall Street, Marshall Town', 'Johannesburg, Gauteng, South Africa', '/assets/eff-assistance-logo.png']){
      assert.ok(matches[0][0].includes(value),value+' missing from '+file);
    }
  }
  const source=fs.readFileSync('public/assets/eff-assistance-logo.png');
  assert.equal(source.subarray(0,8).toString('hex'),'89504e470d0a1a0a');
  assert.deepEqual(fs.readFileSync('dist/assets/eff-assistance-logo.png'),source);
});

test('Scheduled news refresh reserves both resource slots and preserves the EFF assistance card verbatim', () => {
  const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'nef-eff-'));
  try {
    const fixture=path.join(tmp,'index.html');
    const original=fs.readFileSync('index.html','utf8');
    fs.writeFileSync(fixture,original);
    const snapshot=JSON.parse(fs.readFileSync('public/data/live-trending-wire.json','utf8'));
    syncIndexHtmlLiveTrendingCards(snapshot,fixture);
    const regenerated=fs.readFileSync(fixture,'utf8');
    const getCard=(html:string)=>html.match(/<article\b[^>]*id="effAssistanceCard"[^>]*>[\s\S]*?<\/article>/)?.[0];
    assert.ok(getCard(original));
    assert.equal(getCard(regenerated),getCard(original));
    const region=regenerated.split('<!-- LIVE_TRENDING_NEWS_START -->')[1].split('<!-- LIVE_TRENDING_NEWS_END -->')[0];
    assert.equal((region.match(/data-live-trending-card="true"/g)||[]).length,5);
  } finally { fs.rmSync(tmp,{recursive:true,force:true}); }
});
