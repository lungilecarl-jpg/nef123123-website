import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (name: string) => fs.readFileSync(path.join(root, name), 'utf8');

test('PERF-1. Source and production homepage prioritize the hero and defer lower-page images', () => {
  for (const file of ['index.html', 'dist/index.html']) {
    const tags = read(file).match(/<img\b[^>]*>/gi) || [];
    assert.ok(tags.length > 20, file);
    const aboveFold = tags.filter((tag) => /\b(?:id="heroSlideImg"|class="(?:brand-logo-img|malema-x-photo)"|src="[^"]*eff-assistance-logo[^"]*")/.test(tag) && !/loading="lazy"/.test(tag));
    assert.equal(aboveFold.length, 4, file);
    const hero = tags.find((tag) => /id="heroSlideImg"/.test(tag))!;
    assert.match(hero, /fetchpriority="high"/);
    assert.match(hero, /loading="eager"/);
    assert.equal(tags.filter((tag) => /fetchpriority="high"/.test(tag)).length, 1);
    for (const tag of tags.filter((tag) => !aboveFold.includes(tag))) {
      assert.match(tag, /loading="lazy"/, tag);
      assert.match(tag, /decoding="async"/, tag);
    }
  }
});

test('PERF-2. Daily feed generators preserve lazy loading and async decoding', () => {
  for (const file of ['scripts/update-daily-wire.mjs', 'scripts/update-daily-ads.mjs', 'scripts/update-daily-real-estate.mjs']) {
    const tags = (read(file).match(/<img\s[^>]*>/gi) || []).filter((tag) => tag.includes('src="' + '$' + '{escapeHtml('));
    assert.ok(tags.length, file);
    for (const tag of tags) {
      assert.match(tag, /loading="lazy"/, file);
      assert.match(tag, /decoding="async"/, file);
    }
  }
});

test('PERF-3. Dynamic card images are lazy before URLs are assigned; carousels respect reduced motion', () => {
  const js = read('script.js');
  const created = [...js.matchAll(/const (img|photo) = document\.createElement\('img'\);/g)];
  // The stale, hard-coded sports spotlight was removed; every remaining dynamic image is checked.
  assert.ok(created.length >= 6);
  for (const match of created) {
    const name = match[1];
    const following = js.slice(match.index! + match[0].length, match.index! + match[0].length + 200);
    const statements = following.trim().split('\n').map((line) => line.trim());
    assert.equal(statements[0], name + ".loading = 'lazy';");
    assert.equal(statements[1], name + ".decoding = 'async';");
  }
  assert.match(js, /heroImg\.getAttribute\('src'\) !== safeImg/);
  assert.match(js, /if \(!document\.hidden && !prefersReducedMotion\(\)\)/);
  assert.match(js, /if \(!isPaused && !document\.hidden && !prefersReducedMotion\(\)\)/);
  assert.match(js, /if \(!adPaused && !document\.hidden && !prefersReducedMotion\(\)\)/);
});


test('PERF-4. Non-visible carousel images are shipped without eager image preloads', () => {
  for (const name of ['index.html','dist/index.html']) {
    assert.doesNotMatch(read(name),/<link\b[^>]*rel="preload"[^>]*as="image"/i,name);
  }
  const assets=fs.readdirSync(path.join(root,'dist','assets'));
  for(const name of ['regenerated_image_1794523988514','fao-schwarz-store-b0d0vnini','malema-bombshell-names']){
    assert.ok(assets.some(file=>file.startsWith(name)&&file.endsWith('.jpg')),name+' should remain a built image asset');
  }
});
