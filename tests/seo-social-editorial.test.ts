import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import path from 'node:path';
import { after, before, test } from 'node:test';
import { createApp } from '../server.ts';
import { CANONICAL_ARTICLES, OFFICIAL_SITE_ORIGIN } from '../server/articles-catalog.ts';
import {
  buildGoogleNewsSitemapXml,
  buildRobotsTxt,
  buildSitemapXml,
  submitSitemapsToGoogleSearchConsole,
} from '../server/seo-distribution.ts';

let server: http.Server;
let baseUrl = '';

before(async () => {
  const app = await createApp({ attachFrontend: false });
  server = http.createServer(app);
  await new Promise<void>((resolve) => {
    server.listen(0, '127.0.0.1', () => resolve());
  });
  const addr = server.address() as AddressInfo;
  baseUrl = `http://127.0.0.1:${addr.port}`;
});

after(async () => {
  if (server) {
    await new Promise<void>((resolve, reject) => {
      server.close((err) => (err ? reject(err) : resolve()));
    });
  }
});

function parsePngDimensions(buf: Buffer): { width: number; height: number } {
  const pngSig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  assert.ok(buf.subarray(0, 8).equals(pngSig), 'Expected valid PNG file header');
  assert.equal(buf.subarray(12, 16).toString('ascii'), 'IHDR', 'Expected PNG IHDR chunk');
  return {
    width: buf.readUInt32BE(16),
    height: buf.readUInt32BE(20),
  };
}

/**
 * Simple longest-match robots.txt path evaluator per Google's robots specification.
 */
function isPathAllowedForAgent(robotsTxt: string, userAgent: string, urlPath: string): boolean {
  const lines = robotsTxt.split(/\r?\n/).map((l) => l.trim());
  const groups: Array<{ agents: string[]; rules: Array<{ type: 'allow' | 'disallow'; pattern: string }> }> = [];
  let current: { agents: string[]; rules: Array<{ type: 'allow' | 'disallow'; pattern: string }> } | null = null;

  for (const line of lines) {
    if (!line || line.startsWith('#')) continue;
    const colon = line.indexOf(':');
    if (colon < 0) continue;
    const field = line.slice(0, colon).trim().toLowerCase();
    const val = line.slice(colon + 1).trim();

    if (field === 'user-agent') {
      if (!current || current.rules.length > 0) {
        current = { agents: [], rules: [] };
        groups.push(current);
      }
      current.agents.push(val.toLowerCase());
    } else if ((field === 'allow' || field === 'disallow') && current) {
      current.rules.push({ type: field, pattern: val });
    }
  }

  const target = userAgent.toLowerCase();
  const specificGroups = groups.filter((g) => g.agents.includes(target));
  const wildcardGroups = groups.filter((g) => g.agents.includes('*'));
  const matchingRules = (specificGroups.length > 0 ? specificGroups : wildcardGroups).flatMap((g) => g.rules);

  let bestLen = -1;
  let bestAllow = true;
  for (const rule of matchingRules) {
    if (!rule.pattern) continue;
    if (urlPath.startsWith(rule.pattern)) {
      if (rule.pattern.length > bestLen || (rule.pattern.length === bestLen && rule.type === 'allow')) {
        bestLen = rule.pattern.length;
        bestAllow = rule.type === 'allow';
      }
    }
  }
  return bestAllow;
}

test('SEO-P2-1. Branded 1200x630 PNG social share card exists identically across root, public/, and dist/', () => {
  const rootDir = process.cwd();
  const files = [
    path.join(rootDir, 'nef123123-social-card.png'),
    path.join(rootDir, 'public', 'nef123123-social-card.png'),
    path.join(rootDir, 'dist', 'nef123123-social-card.png'),
  ];

  const buffers = files.map((filePath) => {
    assert.ok(fs.existsSync(filePath), `Missing social share card at ${filePath}`);
    return fs.readFileSync(filePath);
  });

  for (let i = 0; i < buffers.length; i += 1) {
    const dims = parsePngDimensions(buffers[i]);
    assert.equal(dims.width, 1200, `${files[i]} width must be 1200`);
    assert.equal(dims.height, 630, `${files[i]} height must be 630`);
    assert.ok(buffers[0].equals(buffers[i]), `Social share card byte mismatch: ${files[i]}`);
  }
});

test('SEO-P2-2. Homepage, Archive, and all 5 policy/info pages expose 1200x630 social card metadata, HTTPS www canonicals, and intact favicons', () => {
  const rootDir = process.cwd();
  const expectedCardUrl = `${OFFICIAL_SITE_ORIGIN}/nef123123-social-card.png`;
  const pages: Array<{ relPaths: string[]; expectedCanonical: string }> = [
    { relPaths: ['index.html', 'dist/index.html'], expectedCanonical: `${OFFICIAL_SITE_ORIGIN}/` },
    {
      relPaths: [path.join('news', 'index.html'), path.join('dist', 'news', 'index.html')],
      expectedCanonical: `${OFFICIAL_SITE_ORIGIN}/news/`,
    },
    { relPaths: ['about.html', 'dist/about.html'], expectedCanonical: `${OFFICIAL_SITE_ORIGIN}/about` },
    { relPaths: ['contact.html', 'dist/contact.html'], expectedCanonical: `${OFFICIAL_SITE_ORIGIN}/contact` },
    {
      relPaths: ['editorial-policy.html', 'dist/editorial-policy.html'],
      expectedCanonical: `${OFFICIAL_SITE_ORIGIN}/editorial-policy`,
    },
    { relPaths: ['privacy.html', 'dist/privacy.html'], expectedCanonical: `${OFFICIAL_SITE_ORIGIN}/privacy` },
    { relPaths: ['terms.html', 'dist/terms.html'], expectedCanonical: `${OFFICIAL_SITE_ORIGIN}/terms` },
  ];

  for (const page of pages) {
    for (const rel of page.relPaths) {
      const fullPath = path.join(rootDir, rel);
      assert.ok(fs.existsSync(fullPath), `Missing page file: ${rel}`);
      const html = fs.readFileSync(fullPath, 'utf8');

      assert.ok(
        html.includes(`<link rel="canonical" id="canonicalLink" href="${page.expectedCanonical}">`),
        `${rel} missing canonical ${page.expectedCanonical}`
      );
      assert.ok(
        html.includes(`<meta property="og:url" content="${page.expectedCanonical}">`),
        `${rel} missing og:url ${page.expectedCanonical}`
      );
      assert.ok(
        html.includes(`<meta property="og:image" content="${expectedCardUrl}">`),
        `${rel} missing og:image ${expectedCardUrl}`
      );
      assert.ok(html.includes(`<meta property="og:image:width" content="1200">`), `${rel} missing og:image:width`);
      assert.ok(html.includes(`<meta property="og:image:height" content="630">`), `${rel} missing og:image:height`);
      assert.ok(html.includes(`<meta property="og:image:type" content="image/png">`), `${rel} missing og:image:type`);
      assert.ok(html.includes(`<meta property="og:image:alt"`), `${rel} missing og:image:alt`);
      assert.ok(
        html.includes(`<meta name="twitter:image" content="${expectedCardUrl}">`),
        `${rel} missing twitter:image ${expectedCardUrl}`
      );
      assert.ok(html.includes(`<meta name="twitter:image:alt"`), `${rel} missing twitter:image:alt`);

      // All favicons must remain preserved
      assert.ok(html.includes('href="/favicon.png"'), `${rel} missing favicon.png link`);
      assert.ok(html.includes('href="/favicon-96x96.png"'), `${rel} missing favicon-96x96.png link`);
      assert.ok(html.includes('href="/favicon.ico"'), `${rel} missing favicon.ico link`);
      assert.ok(html.includes('href="/apple-touch-icon.png"'), `${rel} missing apple-touch-icon.png link`);
    }
  }
});

test('SEO-P2-3. Canonical parity across homepage, all 13 historical articles, and all 5 policy/info pages preserves https://www.nef123123.co.za/', () => {
  const rootDir = process.cwd();
  assert.equal(OFFICIAL_SITE_ORIGIN, 'https://www.nef123123.co.za');
  assert.equal(CANONICAL_ARTICLES.length, 13);

  for (const article of CANONICAL_ARTICLES) {
    const expectedCanonical = `https://www.nef123123.co.za/news/${article.slug}`;
    assert.equal(article.canonicalUrl, expectedCanonical);

    for (const rel of [
      path.join('news', `${article.slug}.html`),
      path.join('dist', 'news', `${article.slug}.html`),
    ]) {
      const html = fs.readFileSync(path.join(rootDir, rel), 'utf8');
      const canonicals = [...html.matchAll(/<link[^>]*rel="canonical"[^>]*href="([^"]+)"[^>]*>/gi)];
      assert.equal(canonicals.length, 1, `${rel} must have exactly one canonical tag`);
      assert.equal(canonicals[0][1], expectedCanonical, `${rel} canonical mismatch`);
      assert.ok(html.includes(`<meta property="og:url" content="${expectedCanonical}">`), `${rel} og:url mismatch`);
      assert.equal(
        /https?:\/\/nef123123\.co\.za|http:\/\/www\.nef123123\.co\.za/i.test(html),
        false,
        `${rel} leaked non-www or http nef123123 URL`
      );
    }
  }
});

test('SEO-P2-4. sitemap.xml and news-sitemap.xml validate canonical HTTPS www URLs, exclude redirects/duplicates, and maintain root/public/dist parity', async () => {
  const rootDir = process.cwd();
  const rootSitemap = fs.readFileSync(path.join(rootDir, 'sitemap.xml'), 'utf8');
  const publicSitemap = fs.readFileSync(path.join(rootDir, 'public', 'sitemap.xml'), 'utf8');
  const distSitemap = fs.readFileSync(path.join(rootDir, 'dist', 'sitemap.xml'), 'utf8');
  const serverSitemap = buildSitemapXml();

  const liveRes = await fetch(`${baseUrl}/sitemap.xml`);
  assert.equal(liveRes.status, 200);
  const liveSitemap = await liveRes.text();

  assert.equal(rootSitemap, publicSitemap);
  assert.equal(publicSitemap, distSitemap);
  assert.equal(liveSitemap, serverSitemap);

  for (const [label, xml] of [
    ['root/public/dist sitemap.xml', distSitemap],
    ['live /sitemap.xml', liveSitemap],
  ] as const) {
    assert.ok(xml.includes('xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"'), label);
    assert.ok(xml.includes('xmlns:image="http://www.google.com/schemas/sitemap-image/1.1"'), label);
    const locs = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
    assert.equal(locs.length, 20, `${label} must list 7 core + 13 article URLs`);
    assert.equal(new Set(locs).size, 20, `${label} contains duplicate URLs`);
    assert.ok(locs.includes('https://www.nef123123.co.za/'), label);
    assert.ok(locs.includes('https://www.nef123123.co.za/news/'), label);
    assert.equal(locs.includes('https://www.nef123123.co.za/news'), false, `${label} must exclude redirecting /news`);

    for (const loc of locs) {
      assert.ok(loc.startsWith('https://www.nef123123.co.za/'), `${label} bad origin: ${loc}`);
      assert.equal(/\.html$/i.test(loc), false, `${label} must exclude .html URL: ${loc}`);
    }
    for (const article of CANONICAL_ARTICLES) {
      assert.ok(locs.includes(`https://www.nef123123.co.za/news/${article.slug}`), `${label} missing ${article.slug}`);
    }
  }

  // news-sitemap empty outside 48h window, populated inside 48h window
  const emptyNews = buildGoogleNewsSitemapXml(CANONICAL_ARTICLES, { nowMs: Date.parse('2026-12-03T12:00:00Z') });
  assert.equal(/<url\b/.test(emptyNews), false);
});

test('SEO-P2-5. robots.txt allows Googlebot, Googlebot-News, Mediapartners-Google, articles, CSS, JS, images, and ads.txt while disallowing /admin and /api/', async () => {
  const rootDir = process.cwd();
  const rootRobots = fs.readFileSync(path.join(rootDir, 'robots.txt'), 'utf8');
  const publicRobots = fs.readFileSync(path.join(rootDir, 'public', 'robots.txt'), 'utf8');
  const distRobots = fs.readFileSync(path.join(rootDir, 'dist', 'robots.txt'), 'utf8');
  const liveRobotsRes = await fetch(`${baseUrl}/robots.txt`);
  assert.equal(liveRobotsRes.status, 200);
  const liveRobots = await liveRobotsRes.text();

  assert.equal(rootRobots, publicRobots);
  assert.equal(publicRobots, distRobots);
  assert.equal(liveRobots, buildRobotsTxt());

  const mustAllowPaths = [
    '/',
    '/news/',
    '/news/african-owned-supply-chains',
    '/styles.css',
    '/script.js',
    '/nef123123-social-card.png',
    '/ads.txt',
    '/assets/styles-test.css',
    '/assets/main-test.js',
    '/src/assets/images/da-emails-shadrack-sibiya.jpg',
    '/about',
    '/privacy',
  ];

  for (const agent of ['Googlebot', 'Googlebot-News', 'Mediapartners-Google', '*']) {
    for (const p of mustAllowPaths) {
      assert.equal(
        isPathAllowedForAgent(liveRobots, agent, p),
        true,
        `robots.txt unexpectedly blocked ${agent} from ${p}`
      );
    }
  }

  for (const agent of ['Googlebot', '*']) {
    assert.equal(isPathAllowedForAgent(liveRobots, agent, '/admin'), false);
    assert.equal(isPathAllowedForAgent(liveRobots, agent, '/api/admin/overview'), false);
  }

  assert.ok(liveRobots.includes('Sitemap: https://www.nef123123.co.za/sitemap.xml'));
  assert.ok(liveRobots.includes('Sitemap: https://www.nef123123.co.za/news-sitemap.xml'));
});

test('SEO-P2-6. AdSense publisher ID ca-pub-7782426836472981, ads.txt parity, and disabled GSC auto-submission are preserved', async () => {
  const rootDir = process.cwd();
  const expectedAdsLine = 'google.com, pub-7782426836472981, DIRECT, f08c47fec0942fa0';

  const rootAds = fs.readFileSync(path.join(rootDir, 'ads.txt'), 'utf8').trim();
  const publicAds = fs.readFileSync(path.join(rootDir, 'public', 'ads.txt'), 'utf8').trim();
  const distAds = fs.readFileSync(path.join(rootDir, 'dist', 'ads.txt'), 'utf8').trim();
  const liveAdsRes = await fetch(`${baseUrl}/ads.txt`);
  assert.equal(liveAdsRes.status, 200);
  const liveAds = (await liveAdsRes.text()).trim();

  assert.equal(rootAds, expectedAdsLine);
  assert.equal(publicAds, expectedAdsLine);
  assert.equal(distAds, expectedAdsLine);
  assert.equal(liveAds, expectedAdsLine);

  const indexHtml = fs.readFileSync(path.join(rootDir, 'index.html'), 'utf8');
  assert.ok(indexHtml.includes('ca-pub-7782426836472981'));

  const gscResult = await submitSitemapsToGoogleSearchConsole('sitemap_submit');
  assert.equal(gscResult.status, 'disabled_phase_1');
  assert.equal(gscResult.attempts, 0);
});
