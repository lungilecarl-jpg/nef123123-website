import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http, { type Server } from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { createApp } from '../server.ts';
import {
  CANONICAL_ARTICLES,
  OFFICIAL_SITE_ORIGIN,
  TOPIC_FEEDS,
  deduplicateArticlesBySlug,
  getArticlesByTopic,
  getCanonicalArticles,
  type CanonicalNewsArticle,
  type TopicFeedKey,
} from '../server/articles-catalog.ts';
import {
  auditGoogleNewsReadiness,
  buildAtomFeedXml,
  buildGoogleNewsSitemapXml,
  buildJsonFeed,
  buildRssFeedXml,
  buildSitemapXml,
  escapeXml,
  pingWebSubHub,
  submitUrlsToIndexNow,
} from '../server/seo-distribution.ts';
import {
  buildStaticAtomFeedXml,
  buildStaticJsonFeed,
  buildStaticNewsSitemapXml,
  buildStaticRssFeedXml,
  deduplicateRawArticles,
  getEligibleStaticFeedArticles,
  removeOrphanedNewsHtml,
} from '../scripts/generate-seo-pages.mjs';

let server: Server;
let baseUrl = '';

test.before(async () => {
  const app = await createApp({ attachFrontend: false });
  await new Promise<void>((resolve) => {
    server = app.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      assert.ok(addr && typeof addr === 'object');
      baseUrl = `http://127.0.0.1:${addr.port}`;
      resolve();
    });
  });
});

test.after(async () => {
  if (server) {
    await new Promise<void>((resolve, reject) => {
      server.close((err) => (err ? reject(err) : resolve()));
    });
  }
});

test('P2-1. Unified data/articles-catalog.json loads 13 articles with +02:00 timestamps, topics & Discover-ready images', () => {
  const raw = JSON.parse(
    fs.readFileSync(path.resolve(process.cwd(), 'data', 'articles-catalog.json'), 'utf8')
  );
  assert.equal(raw.length, 13);
  assert.equal(CANONICAL_ARTICLES.length, 13);

  for (const article of CANONICAL_ARTICLES) {
    assert.match(
      article.publishedDate,
      /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\+02:00$/,
      `Expected +02:00 ISO timestamp for ${article.slug}`
    );
    assert.ok(article.topics.length >= 1, `Missing topics for ${article.slug}`);
    assert.ok(article.keywords.length >= 3, `Missing keywords for ${article.slug}`);
    if (article.imageUrl.includes('images.unsplash.com')) {
      assert.ok(
        article.imageUrl.includes('w=1200'),
        `Expected Unsplash w=1200 for Discover readiness on ${article.slug}`
      );
    }
  }
});

test('P2-2. Google News Sitemap enforces strict 48-hour window and emits <lastmod> and <image:image> tags', () => {
  const nowMs = Date.parse('2026-05-01T12:00:00Z');
  const sampleBase = CANONICAL_ARTICLES[0];
  const synthetic: CanonicalNewsArticle[] = [
    {
      ...sampleBase,
      id: 'nef-test-fresh-breaking-story',
      slug: 'fresh-breaking-story',
      canonicalUrl: `${OFFICIAL_SITE_ORIGIN}/news/fresh-breaking-story`,
      title: 'Fresh Breaking Report Within 48 Hours',
      publishedDate: '2026-05-01T10:00:00+02:00', // ~4h ago
      updatedDate: '2026-05-01T11:15:00+02:00',
      paragraphs: [
        'Fresh breaking parliamentary oversight report detailing municipal energy procurement audits across Gauteng and KwaZulu-Natal in May 2026.',
        'Lawmakers requested updated treasury expenditure schedules and service delivery milestones before the committee reconvenes next week.',
      ],
      sections: undefined,
    },
    {
      ...sampleBase,
      id: 'nef-test-archive-older-story',
      slug: 'archive-older-story',
      canonicalUrl: `${OFFICIAL_SITE_ORIGIN}/news/archive-older-story`,
      title: 'Archive Report Older Than 48 Hours',
      publishedDate: '2026-04-28T08:00:00+02:00', // >72h ago
      updatedDate: '2026-04-28T08:00:00+02:00',
      paragraphs: [
        'Earlier regional agricultural cooperative briefing analysing grain storage expansion and cold-chain freight corridors across Southern Africa.',
        'Rural producer associations highlighted lower wholesale transport margins and stronger domestic food security across Limpopo and Mpumalanga.',
      ],
      sections: undefined,
    },
  ];

  const strictXml = buildGoogleNewsSitemapXml(synthetic, { nowMs, includeAll: false });
  assert.ok(strictXml.includes('xmlns:news="http://www.google.com/schemas/sitemap-news/0.9"'));
  assert.ok(strictXml.includes('xmlns:image="http://www.google.com/schemas/sitemap-image/1.1"'));
  assert.ok(strictXml.includes('/news/fresh-breaking-story'));
  assert.ok(strictXml.includes('<lastmod>2026-05-01T11:15:00+02:00</lastmod>'));
  assert.ok(strictXml.includes('<news:publication_date>2026-05-01T10:00:00+02:00</news:publication_date>'));
  assert.ok(strictXml.includes('<image:loc>'));
  assert.equal(strictXml.includes('/news/archive-older-story'), false);

  const previewXml = buildGoogleNewsSitemapXml(synthetic, { nowMs, includeAll: true });
  assert.ok(previewXml.includes('/news/fresh-breaking-story'));
  assert.ok(previewXml.includes('/news/archive-older-story'));
});

test('P2-3. /sitemap.xml includes Google image sitemap namespace and <image:image> for all 13 articles', async () => {
  const res = await fetch(`${baseUrl}/sitemap.xml`);
  assert.equal(res.status, 200);
  const xml = await res.text();
  assert.ok(xml.includes('xmlns:image="http://www.google.com/schemas/sitemap-image/1.1"'));
  for (const article of CANONICAL_ARTICLES) {
    assert.ok(
      xml.includes(`<image:loc>${escapeXml(article.imageUrl)}</image:loc>`),
      `Missing <image:loc> for ${article.slug}`
    );
  }
});

test('P2-4. /rss.xml embeds WebSub hub link and Media RSS tags', async () => {
  const res = await fetch(`${baseUrl}/rss.xml`);
  assert.equal(res.status, 200);
  assert.match(res.headers.get('content-type') || '', /application\/rss\+xml/i);
  const rss = await res.text();
  assert.ok(rss.includes('xmlns:media="http://search.yahoo.com/mrss/"'));
  assert.ok(rss.includes('rel="hub"'));
  assert.ok(rss.includes('<media:content '));
});

test('P2-5. /atom.xml serves valid Atom 1.0 feed with WebSub hub link and all 13 entries', async () => {
  const res = await fetch(`${baseUrl}/atom.xml`);
  assert.equal(res.status, 200);
  assert.match(res.headers.get('content-type') || '', /application\/atom\+xml/i);
  const xml = await res.text();
  assert.ok(xml.includes('<feed xmlns="http://www.w3.org/2005/Atom"'));
  assert.ok(xml.includes('xml:lang="en-ZA"'));
  assert.ok(xml.includes(`href="${OFFICIAL_SITE_ORIGIN}/atom.xml" rel="self"`));
  assert.ok(xml.includes('rel="hub"'));
  for (const article of CANONICAL_ARTICLES) {
    assert.ok(xml.includes(`<id>${article.canonicalUrl}</id>`));
  }
});

test('P2-6. /feed.json serves valid JSON Feed 1.1 with WebSub hubs and all 13 items', async () => {
  const res = await fetch(`${baseUrl}/feed.json`);
  assert.equal(res.status, 200);
  assert.match(res.headers.get('content-type') || '', /application\/feed\+json/i);
  const feed = await res.json();
  assert.equal(feed.version, 'https://jsonfeed.org/version/1.1');
  assert.equal(feed.home_page_url, `${OFFICIAL_SITE_ORIGIN}/`);
  assert.equal(feed.feed_url, `${OFFICIAL_SITE_ORIGIN}/feed.json`);
  assert.equal(feed.language, 'en-ZA');
  assert.ok(Array.isArray(feed.hubs) && feed.hubs[0]?.type === 'WebSub');
  assert.equal(feed.items.length, 13);
  for (const item of feed.items) {
    assert.ok(item.id.startsWith(`${OFFICIAL_SITE_ORIGIN}/news/`));
    assert.ok(typeof item.content_text === 'string' && item.content_text.length > 50);
    assert.ok(typeof item.date_published === 'string' && item.date_published.includes('+02:00'));
  }
});

test('P2-7. All 4 topic RSS feeds serve filtered articles and unknown topic returns 404', async () => {
  const topics = Object.keys(TOPIC_FEEDS) as TopicFeedKey[];
  assert.deepEqual(topics.sort(), ['africa', 'economy', 'parliament', 'south-africa']);

  for (const topic of topics) {
    const res = await fetch(`${baseUrl}/rss/${topic}.xml`);
    assert.equal(res.status, 200, `Expected 200 for /rss/${topic}.xml`);
    assert.match(res.headers.get('content-type') || '', /application\/rss\+xml/i);
    const xml = await res.text();
    assert.ok(xml.includes(`${OFFICIAL_SITE_ORIGIN}/rss/${topic}.xml`));
    const expectedArticles = getArticlesByTopic(topic);
    assert.ok(expectedArticles.length > 0, `Topic ${topic} should have articles`);
    for (const article of expectedArticles) {
      assert.ok(
        xml.includes(`<link>${article.canonicalUrl}</link>`),
        `Topic ${topic} missing ${article.slug}`
      );
    }
  }

  const badRes = await fetch(`${baseUrl}/rss/nonexistent-topic.xml`);
  assert.equal(badRes.status, 404);
});

test('P2-8. WebSub hub ping defaults to disabled_default and sends valid form payload with retry when enabled against mock hub', async () => {
  const prevEnabled = process.env.WEBSUB_PING_ENABLED;
  try {
    delete process.env.WEBSUB_PING_ENABLED;
    const disabledRes = await pingWebSubHub();
    assert.equal(disabledRes.status, 'disabled_default');
    assert.equal(disabledRes.attempts, 0);
  } finally {
    if (prevEnabled !== undefined) process.env.WEBSUB_PING_ENABLED = prevEnabled;
  }

  // Start local mock WebSub hub that returns 503 once, then 204
  let callCount = 0;
  let capturedBody = '';
  let capturedContentType = '';
  const mockHub = http.createServer((req, res) => {
    callCount++;
    capturedContentType = String(req.headers['content-type'] || '');
    const chunks: Buffer[] = [];
    req.on('data', (chunk) => chunks.push(Buffer.from(chunk)));
    req.on('end', () => {
      capturedBody = Buffer.concat(chunks).toString('utf8');
      if (callCount === 1) {
        res.writeHead(503);
        res.end('Temporary hub overload');
      } else {
        res.writeHead(204);
        res.end();
      }
    });
  });

  await new Promise<void>((resolve) => mockHub.listen(0, '127.0.0.1', () => resolve()));
  const addr = mockHub.address();
  assert.ok(addr && typeof addr === 'object');
  const mockHubUrl = `http://127.0.0.1:${addr.port}/hub`;

  try {
    const liveRes = await pingWebSubHub(
      [
        `${OFFICIAL_SITE_ORIGIN}/rss.xml`,
        `${OFFICIAL_SITE_ORIGIN}/atom.xml`,
        'https://evil.example.com/spoof.xml',
      ],
      { hubUrl: mockHubUrl, allowLocalTestHub: true, forceEnableForTest: true }
    );
    assert.equal(liveRes.status, 'success');
    assert.equal(liveRes.httpStatus, 204);
    assert.equal(liveRes.attempts, 2);
    assert.equal(liveRes.submittedUrls.length, 2);
    assert.match(capturedContentType, /application\/x-www-form-urlencoded/i);
    const params = new URLSearchParams(capturedBody);
    assert.equal(params.get('hub.mode'), 'publish');
    assert.deepEqual(params.getAll('hub.url'), [
      `${OFFICIAL_SITE_ORIGIN}/rss.xml`,
      `${OFFICIAL_SITE_ORIGIN}/atom.xml`,
    ]);
  } finally {
    await new Promise<void>((resolve) => mockHub.close(() => resolve()));
  }
});

test('P2-9. IndexNow sends exact JSON payload and filters foreign-origin URLs against mock endpoint', async () => {
  let capturedJson: Record<string, unknown> | null = null;
  const mockIndexNow = http.createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on('data', (chunk) => chunks.push(Buffer.from(chunk)));
    req.on('end', () => {
      capturedJson = JSON.parse(Buffer.concat(chunks).toString('utf8'));
      res.writeHead(202);
      res.end('Accepted');
    });
  });

  await new Promise<void>((resolve) => mockIndexNow.listen(0, '127.0.0.1', () => resolve()));
  const addr = mockIndexNow.address();
  assert.ok(addr && typeof addr === 'object');
  const mockEndpoint = `http://127.0.0.1:${addr.port}/indexnow`;

  const prevKey = process.env.INDEXNOW_KEY;
  try {
    process.env.INDEXNOW_KEY = 'phase2testkey1234567890abcdef12';
    const result = await submitUrlsToIndexNow(
      [
        `${OFFICIAL_SITE_ORIGIN}/news/african-owned-supply-chains`,
        'https://malicious.example.org/phish',
      ],
      'manual_submit',
      { endpointUrl: mockEndpoint, allowLocalTestEndpoint: true }
    );
    assert.equal(result.status, 'success');
    assert.equal(result.httpStatus, 202);
    assert.ok(capturedJson);
    assert.equal(capturedJson.host, 'www.nef123123.co.za');
    assert.equal(capturedJson.key, 'phase2testkey1234567890abcdef12');
    assert.equal(
      capturedJson.keyLocation,
      `${OFFICIAL_SITE_ORIGIN}/phase2testkey1234567890abcdef12.txt`
    );
    assert.deepEqual(capturedJson.urlList, [
      `${OFFICIAL_SITE_ORIGIN}/news/african-owned-supply-chains`,
    ]);
  } finally {
    if (prevKey === undefined) delete process.env.INDEXNOW_KEY;
    else process.env.INDEXNOW_KEY = prevKey;
    await new Promise<void>((resolve) => mockIndexNow.close(() => resolve()));
  }
});

test('P2-10. Google News & Discover readiness audit scores all 13 canonical articles ready', () => {
  const report = auditGoogleNewsReadiness(CANONICAL_ARTICLES);
  assert.equal(report.totalArticles, 13);
  assert.equal(report.readyCount, 13);
  assert.equal(report.advisoryCount, 0);
  assert.equal(report.engines.googleSearchConsoleApiEnabled, false);
  assert.equal(report.feeds.atom, '/atom.xml');
  assert.equal(report.feeds.jsonFeed, '/feed.json');
});

test('P2-11. Built dist/index.html and all 13 dist/news/*.html pages carry Google News/Discover metadata & NewsArticle JSON-LD', () => {
  const distDir = path.resolve(process.cwd(), 'dist');
  const indexHtml = fs.readFileSync(path.join(distDir, 'index.html'), 'utf8');
  assert.ok(
    indexHtml.includes('max-image-preview:large, max-snippet:-1, max-video-preview:-1'),
    'dist/index.html missing Google Discover robots directive'
  );
  assert.ok(indexHtml.includes('application/rss+xml'));
  assert.ok(indexHtml.includes('application/atom+xml'));
  assert.ok(indexHtml.includes('application/feed+json'));

  for (const article of CANONICAL_ARTICLES) {
    const html = fs.readFileSync(path.join(distDir, 'news', `${article.slug}.html`), 'utf8');
    assert.ok(
      html.includes('max-image-preview:large, max-snippet:-1, max-video-preview:-1'),
      `${article.slug} missing Discover robots directive`
    );
    assert.ok(html.includes('application/rss+xml'), `${article.slug} missing RSS link`);
    assert.ok(html.includes('application/atom+xml'), `${article.slug} missing Atom link`);
    assert.ok(html.includes('application/feed+json'), `${article.slug} missing JSON Feed link`);
    assert.ok(
      html.includes(`property="article:published_time" content="${article.publishedDate}"`),
      `${article.slug} missing +02:00 published_time`
    );
    assert.ok(
      html.includes(`property="article:modified_time" content="${article.updatedDate}"`),
      `${article.slug} missing +02:00 modified_time`
    );

    const ldMatch = /<script type="application\/ld\+json" id="structuredData">([\s\S]*?)<\/script>/.exec(
      html
    );
    assert.ok(ldMatch, `${article.slug} missing JSON-LD script`);
    const parsed = JSON.parse(ldMatch[1]);
    const newsNode = parsed['@graph'].find((n: Record<string, unknown>) => n['@type'] === 'NewsArticle');
    assert.ok(newsNode, `${article.slug} missing NewsArticle node`);
    assert.equal(newsNode.inLanguage, 'en-ZA');
    assert.equal(newsNode.isAccessibleForFree, true);
    assert.equal(newsNode.datePublished, article.publishedDate);
    assert.equal(newsNode.dateModified, article.updatedDate);
    assert.equal(newsNode.publisher['@type'], 'NewsMediaOrganization');
  }
});

test('P2-12. Phase 2 admin endpoints require admin auth (401) and /api/public/config exposes feeds with subscriber locks intact', async () => {
  const readinessNoAuth = await fetch(`${baseUrl}/api/admin/seo/readiness`);
  assert.equal(readinessNoAuth.status, 401);

  const websubNoAuth = await fetch(`${baseUrl}/api/admin/seo/websub`, { method: 'POST' });
  assert.equal(websubNoAuth.status, 401);

  const websubForged = await fetch(`${baseUrl}/api/admin/seo/websub`, {
    method: 'POST',
    headers: { Authorization: 'Bearer invalid.forged.token' },
  });
  assert.equal(websubForged.status, 401);

  const pubRes = await fetch(`${baseUrl}/api/public/config`);
  assert.equal(pubRes.status, 200);
  const cfg = await pubRes.json();
  assert.equal(cfg.syndicationPhase, 'phase-2-stateless');
  assert.equal(cfg.liveSubscriberSystemEnabled, false);
  assert.equal(cfg.durableStorageConnected, false);
  assert.equal(cfg.feeds.atom, '/atom.xml');
  assert.equal(cfg.feeds.jsonFeed, '/feed.json');
  assert.equal(cfg.feeds.topicFeeds['south-africa'], '/rss/south-africa.xml');
});

test('P2-13. Duplicate slug prevention deduplicates articles across sitemaps, RSS, Atom, JSON Feed, and readiness audit', () => {
  const baseArticle = CANONICAL_ARTICLES[0];
  const olderVersion: CanonicalNewsArticle = {
    ...baseArticle,
    title: 'Older Duplicate Headline Version',
    publishedDate: '2026-05-01T08:00:00+02:00',
    updatedDate: '2026-05-01T08:00:00+02:00',
  };
  const newerVersion: CanonicalNewsArticle = {
    ...baseArticle,
    title: 'Newer Updated Headline Version',
    publishedDate: '2026-05-01T08:00:00+02:00',
    updatedDate: '2026-05-01T10:30:00+02:00',
  };
  const secondArticle = CANONICAL_ARTICLES[1];

  const withDuplicates = [olderVersion, secondArticle, newerVersion];
  const deduped = deduplicateArticlesBySlug(withDuplicates);
  assert.equal(deduped.length, 2);
  assert.equal(deduped[0].title, 'Newer Updated Headline Version');

  const sitemap = buildSitemapXml(withDuplicates);
  assert.equal((sitemap.match(new RegExp(baseArticle.canonicalUrl, 'g')) || []).length, 1);
  assert.ok(sitemap.includes('Newer Updated Headline Version'));
  assert.equal(sitemap.includes('Older Duplicate Headline Version'), false);

  const newsSitemap = buildGoogleNewsSitemapXml(withDuplicates, { includeAll: true });
  assert.equal((newsSitemap.match(/<url>/g) || []).length, 2);

  const rss = buildRssFeedXml(withDuplicates);
  assert.equal((rss.match(/<item>/g) || []).length, 2);
  assert.ok(rss.includes('Newer Updated Headline Version'));

  const atom = buildAtomFeedXml(withDuplicates);
  assert.equal((atom.match(/<entry>/g) || []).length, 2);
  assert.ok(atom.includes('Newer Updated Headline Version'));

  const jsonFeed = buildJsonFeed(withDuplicates) as { items: Array<{ title: string }> };
  assert.equal(jsonFeed.items.length, 2);

  const audit = auditGoogleNewsReadiness(withDuplicates);
  assert.equal(audit.totalArticles, 2);

  const rawDeduped = deduplicateRawArticles([
    { slug: 'dup-slug', title: 'Old', publishedDate: '2026-05-01T08:00:00+02:00' },
    { slug: 'dup-slug', title: 'New', publishedDate: '2026-05-01T09:00:00+02:00' },
  ]);
  assert.equal(rawDeduped.length, 1);
  assert.equal(rawDeduped[0].title, 'New');
});

test('P2-14. Orphaned news HTML cleanup removes deleted-article HTML only and preserves active pages and JS assets', () => {
  const tempNewsDir = fs.mkdtempSync(path.join(os.tmpdir(), 'nef-news-cleanup-'));
  try {
    fs.writeFileSync(path.join(tempNewsDir, 'active-story.html'), '<html>active</html>');
    fs.writeFileSync(path.join(tempNewsDir, 'removed-story.html'), '<html>orphan</html>');
    fs.writeFileSync(path.join(tempNewsDir, 'article-seo.js'), '// keep js asset');

    const removed = removeOrphanedNewsHtml(tempNewsDir, ['active-story']);
    assert.deepEqual(removed, ['removed-story.html']);
    assert.equal(fs.existsSync(path.join(tempNewsDir, 'removed-story.html')), false);
    assert.equal(fs.existsSync(path.join(tempNewsDir, 'active-story.html')), true);
    assert.equal(fs.existsSync(path.join(tempNewsDir, 'article-seo.js')), true);
  } finally {
    fs.rmSync(tempNewsDir, { recursive: true, force: true });
  }
});

test('P2-15. getCanonicalArticles() returns deduplicated catalog of 13 unique articles', () => {
  const articles = getCanonicalArticles();
  assert.equal(articles.length, 13);
  const uniqueSlugs = new Set(articles.map((a) => a.slug.toLowerCase()));
  assert.equal(uniqueSlugs.size, 13);
});

test('P2-16. Homepage SEO brand identity, single WebSite JSON-LD schema, and canonical HTTPS/www redirects', async () => {
  const distDir = path.resolve(process.cwd(), 'dist');
  const indexHtml = fs.readFileSync(path.join(distDir, 'index.html'), 'utf8');

  assert.ok(
    indexHtml.includes('<title>NEF123123 | Navigating the Path to Economic Freedom</title>'),
    'dist/index.html must carry exact NEF123123 homepage SEO title'
  );
  assert.ok(
    indexHtml.includes('<meta property="og:site_name" content="NEF123123">'),
    'dist/index.html missing og:site_name = NEF123123'
  );
  assert.ok(
    indexHtml.includes('<meta property="og:title" content="NEF123123 | Navigating the Path to Economic Freedom">'),
    'dist/index.html missing exact og:title'
  );
  assert.ok(
    indexHtml.includes('<meta property="og:url" content="https://www.nef123123.co.za/">'),
    'dist/index.html missing exact og:url'
  );
  assert.ok(
    indexHtml.includes('<link rel="canonical" id="canonicalLink" href="https://www.nef123123.co.za/">'),
    'dist/index.html missing exact homepage canonical URL'
  );
  assert.ok(
    indexHtml.includes('ca-pub-7782426836472981'),
    'dist/index.html must preserve existing AdSense script'
  );

  // Validate JSON-LD structured data and guarantee zero duplicate WebSite schemas
  const ldMatches = [...indexHtml.matchAll(/<script type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/g)];
  assert.equal(ldMatches.length, 1, 'Homepage must have exactly one JSON-LD script block');

  const websiteNodes: Array<Record<string, unknown>> = [];
  for (const m of ldMatches) {
    const parsed = JSON.parse(m[1]);
    const nodes = Array.isArray(parsed['@graph']) ? parsed['@graph'] : [parsed];
    for (const node of nodes) {
      if (node && node['@type'] === 'WebSite') {
        websiteNodes.push(node);
      }
    }
  }
  assert.equal(websiteNodes.length, 1, 'Homepage must contain exactly one WebSite structured data node');
  assert.equal(websiteNodes[0].name, 'NEF123123');
  assert.equal(websiteNodes[0].alternateName, 'Navigant Economic Freedom');
  const headings = [...indexHtml.matchAll(/<h1\b[^>]*>([\s\S]*?)<\/h1>/gi)];
  assert.deepEqual(headings.map(match => match[1].replace(/<[^>]+>/g, '').trim()), ['NEF123123']);
  const publisher = JSON.parse(ldMatches[0][1])['@graph'].find((node: Record<string, unknown>) =>
    node['@type'] === 'NewsMediaOrganization');
  assert.equal(publisher.name, websiteNodes[0].name);
  assert.equal(publisher.alternateName, websiteNodes[0].alternateName);
  assert.equal(websiteNodes[0].url, 'https://www.nef123123.co.za/');

  // Helper using node:http so raw Host headers are transmitted (fetch strips Host as a forbidden header)
  const rawGet = (reqPath: string, headers: Record<string, string> = {}) =>
    new Promise<{ status: number; location: string | undefined }>((resolve, reject) => {
      const target = new URL(baseUrl);
      const req = http.request(
        {
          hostname: target.hostname,
          port: Number(target.port),
          path: reqPath,
          method: 'GET',
          headers,
        },
        (res) => {
          res.resume();
          resolve({
            status: res.statusCode || 0,
            location: res.headers.location,
          });
        }
      );
      req.on('error', reject);
      req.end();
    });

  // Verify 301 canonical redirects for non-www and HTTP requests to nef123123.co.za
  const httpWww = await rawGet('/', { Host: 'www.nef123123.co.za', 'X-Forwarded-Proto': 'http' });
  assert.equal(httpWww.status, 301);
  assert.equal(httpWww.location, 'https://www.nef123123.co.za/');

  const httpsApex = await rawGet('/about', { Host: 'nef123123.co.za', 'X-Forwarded-Proto': 'https' });
  assert.equal(httpsApex.status, 301);
  assert.equal(httpsApex.location, 'https://www.nef123123.co.za/about');

  const httpApex = await rawGet('/news?page=1', { Host: 'nef123123.co.za', 'X-Forwarded-Proto': 'http' });
  assert.equal(httpApex.status, 301);
  assert.equal(httpApex.location, 'https://www.nef123123.co.za/news?page=1');

  const indexHtmlRedirect = await rawGet('/index.html');
  assert.equal(indexHtmlRedirect.status, 301);
  assert.equal(indexHtmlRedirect.location, '/');

  // Official canonical HTTPS www host passes through normally without redirect loop
  const canonicalOk = await rawGet('/robots.txt', {
    Host: 'www.nef123123.co.za',
    'X-Forwarded-Proto': 'https',
  });
  assert.equal(canonicalOk.status, 200);
});

test('P2-17. Sitemaps exclude drafts/unpublished/invalid dates/duplicates, preserve real lastmod dates, use canonical HTTPS www URLs, and build dist/news-sitemap.xml', async () => {
  const nowMs = Date.parse('2026-06-10T12:00:00Z');
  const validArticle: CanonicalNewsArticle = {
    ...CANONICAL_ARTICLES[0],
    slug: 'genuine-published-report',
    canonicalUrl: `${OFFICIAL_SITE_ORIGIN}/news/genuine-published-report`,
    title: 'Genuine Published Economic Freedom Report',
    publishedDate: '2026-06-10T09:00:00+02:00',
    updatedDate: '2026-06-10T10:30:00+02:00',
    status: 'published',
    paragraphs: [
      'Original field dispatch examining cooperative manufacturing hubs in Eastern Cape industrial zones and regional export financing mechanisms.',
      'Local industrial planners confirmed phased procurement agreements with municipal utilities and regional retail cooperatives during the second quarter.',
    ],
    sections: undefined,
  };

  const mixedArticles: CanonicalNewsArticle[] = [
    validArticle,
    // Draft via status
    {
      ...validArticle,
      slug: 'draft-story-status',
      canonicalUrl: `${OFFICIAL_SITE_ORIGIN}/news/draft-story-status`,
      title: 'Unpublished Draft Story',
      status: 'draft',
      paragraphs: ['Draft text that must never appear in any public sitemap or news sitemap feed.'],
    },
    // Draft via boolean flag
    {
      ...validArticle,
      slug: 'draft-story-flag',
      canonicalUrl: `${OFFICIAL_SITE_ORIGIN}/news/draft-story-flag`,
      title: 'Boolean Draft Story',
      status: undefined,
      draft: true,
      paragraphs: ['Boolean draft text that must never appear in any public sitemap.'],
    },
    // Unpublished via published: false
    {
      ...validArticle,
      slug: 'unpublished-story',
      canonicalUrl: `${OFFICIAL_SITE_ORIGIN}/news/unpublished-story`,
      title: 'Unpublished Article',
      status: undefined,
      published: false,
      paragraphs: ['Unpublished article body excluded from public search sitemaps.'],
    },
    // Missing / invalid publication date (must be excluded, never fabricated!)
    {
      ...validArticle,
      slug: 'invalid-date-story',
      canonicalUrl: `${OFFICIAL_SITE_ORIGIN}/news/invalid-date-story`,
      title: 'Story Without Valid Date',
      publishedDate: '2026-02-31T10:00:00+02:00',
      updatedDate: '',
      paragraphs: ['Story with impossible calendar date that must be excluded rather than given a fake date.'],
    },
    // Foreign non-canonical domain URL
    {
      ...validArticle,
      slug: 'foreign-domain-story',
      canonicalUrl: 'https://evil.example.com/news/foreign-domain-story',
      title: 'Foreign Domain Story',
      paragraphs: ['Foreign domain entry must never enter NEF123123 canonical sitemaps.'],
    },
    // Duplicate story (different slug/headline, identical body text)
    {
      ...validArticle,
      slug: 'duplicate-body-repost',
      canonicalUrl: `${OFFICIAL_SITE_ORIGIN}/news/duplicate-body-repost`,
      title: 'Repackaged Duplicate Headline Of Same Report',
    },
    // Duplicate URL under non-www HTTP variant
    {
      ...validArticle,
      slug: 'genuine-published-report',
      canonicalUrl: 'http://nef123123.co.za/news/genuine-published-report/',
      publishedDate: '2026-06-10T08:00:00+02:00',
      updatedDate: '2026-06-10T08:00:00+02:00',
    },
  ];

  const sitemapXml = buildSitemapXml(mixedArticles);
  const newsXml = buildGoogleNewsSitemapXml(mixedArticles, { nowMs, includeAll: false });

  // Genuine published article included once in both sitemaps with exact canonical URL & dates
  assert.equal((sitemapXml.match(/\/news\/genuine-published-report<\/loc>/g) || []).length, 1);
  assert.equal((newsXml.match(/\/news\/genuine-published-report<\/loc>/g) || []).length, 1);
  assert.ok(newsXml.includes('<lastmod>2026-06-10T10:30:00+02:00</lastmod>'));
  assert.ok(newsXml.includes('<news:publication_date>2026-06-10T09:00:00+02:00</news:publication_date>'));
  assert.ok(newsXml.includes('<news:title>Genuine Published Economic Freedom Report</news:title>'));

  // All excluded items are completely absent from BOTH sitemaps
  for (const blockedSlug of [
    'draft-story-status',
    'draft-story-flag',
    'unpublished-story',
    'invalid-date-story',
    'foreign-domain-story',
    'duplicate-body-repost',
  ]) {
    assert.equal(sitemapXml.includes(blockedSlug), false, `sitemap.xml must exclude ${blockedSlug}`);
    assert.equal(newsXml.includes(blockedSlug), false, `news-sitemap.xml must exclude ${blockedSlug}`);
  }

  // Every <loc> in live /sitemap.xml uses https://www.nef123123.co.za, has zero duplicates, and no /admin or /api
  const liveSitemapRes = await fetch(`${baseUrl}/sitemap.xml`);
  assert.equal(liveSitemapRes.status, 200);
  const liveSitemap = await liveSitemapRes.text();
  const locs = [...liveSitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
  assert.equal(locs.length, 7 + CANONICAL_ARTICLES.length);
  assert.equal(new Set(locs).size, locs.length, 'sitemap.xml must contain zero duplicate <loc> URLs');
  for (const loc of locs) {
    assert.ok(loc.startsWith('https://www.nef123123.co.za/'), `Non-canonical <loc> in sitemap.xml: ${loc}`);
    assert.equal(loc.includes('/admin'), false);
    assert.equal(loc.includes('/api/'), false);
  }

  // Core homepage lastmod reflects actual file mtime (not stale hardcoded 2026-04-15)
  const homeUrlBlock = /<url>\s*<loc>https:\/\/www\.nef123123\.co\.za\/<\/loc>[\s\S]*?<\/url>/.exec(liveSitemap);
  assert.ok(homeUrlBlock, 'Missing homepage <url> block in /sitemap.xml');
  const homeLastmod = /<lastmod>(\d{4}-\d{2}-\d{2})<\/lastmod>/.exec(homeUrlBlock[0]);
  assert.ok(homeLastmod && homeLastmod[1] > '2026-04-15', `Expected homepage lastmod newer than 2026-04-15, got ${homeLastmod?.[1]}`);

  // Unmodified bundled articles retain their genuine 2026-04-15 lastmod (never falsely bumped to today)
  const articleBlock = /<url>\s*<loc>https:\/\/www\.nef123123\.co\.za\/news\/african-owned-supply-chains<\/loc>[\s\S]*?<\/url>/.exec(liveSitemap);
  assert.ok(articleBlock && articleBlock[0].includes('<lastmod>2026-04-15</lastmod>'));

  // Built dist/ contains robots.txt, sitemap.xml, news-sitemap.xml, CNAME, and .nojekyll for GitHub Pages
  const distDir = path.resolve(process.cwd(), 'dist');
  for (const asset of ['robots.txt', 'sitemap.xml', 'news-sitemap.xml', 'CNAME', '.nojekyll']) {
    const assetPath = path.join(distDir, asset);
    assert.ok(fs.existsSync(assetPath), `Missing built static SEO/Pages file: dist/${asset}`);
  }
  assert.equal(fs.readFileSync(path.join(distDir, 'CNAME'), 'utf8').trim(), 'www.nef123123.co.za');

  const builtSitemap = fs.readFileSync(path.join(distDir, 'sitemap.xml'), 'utf8');
  assert.ok(builtSitemap.startsWith('<?xml version="1.0" encoding="UTF-8"?>'));
  assert.ok(builtSitemap.includes('xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"'));
  assert.ok(builtSitemap.trim().endsWith('</urlset>'));

  const builtNewsSitemap = fs.readFileSync(path.join(distDir, 'news-sitemap.xml'), 'utf8');
  assert.ok(builtNewsSitemap.startsWith('<?xml version="1.0" encoding="UTF-8"?>'));
  assert.ok(builtNewsSitemap.includes('xmlns:news="http://www.google.com/schemas/sitemap-news/0.9"'));
  assert.ok(builtNewsSitemap.trim().endsWith('</urlset>'));

  // Built robots.txt preserves /admin and /api/ protections and declares both sitemaps
  const builtRobots = fs.readFileSync(path.join(distDir, 'robots.txt'), 'utf8');
  assert.ok(builtRobots.includes('Disallow: /admin'));
  assert.ok(builtRobots.includes('Disallow: /api/'));
  assert.ok(builtRobots.includes('Sitemap: https://www.nef123123.co.za/sitemap.xml'));
  assert.ok(builtRobots.includes('Sitemap: https://www.nef123123.co.za/news-sitemap.xml'));

  // GitHub Actions Pages workflow deploys the complete dist/ directory
  const workflowPath = path.resolve(process.cwd(), '.github', 'workflows', 'deploy-pages.yml');
  assert.ok(fs.existsSync(workflowPath), 'Missing .github/workflows/deploy-pages.yml');
  const workflowYaml = fs.readFileSync(workflowPath, 'utf8');
  assert.ok(workflowYaml.includes('npm run build'));
  assert.ok(workflowYaml.includes('actions/upload-pages-artifact@v3'));
  assert.ok(workflowYaml.includes('path: dist'));
  assert.ok(workflowYaml.includes('actions/deploy-pages@v4'));
});

test('P2-18. RSS, Atom, and JSON feeds enforce UTC lastBuildDate, genuine article pubDates, canonical HTTPS www URLs, exclusion of draft/deleted/duplicate items, and exact dataset parity', async () => {
  const rootDir = process.cwd();
  const distDir = path.resolve(rootDir, 'dist');

  // 1. Live /rss.xml, /atom.xml, /feed.json + static root & dist/ files share identical eligible article URLs in newest-first order
  const [liveRssRes, liveAtomRes, liveJsonRes] = await Promise.all([
    fetch(`${baseUrl}/rss.xml`),
    fetch(`${baseUrl}/atom.xml`),
    fetch(`${baseUrl}/feed.json`),
  ]);
  assert.equal(liveRssRes.status, 200);
  assert.equal(liveAtomRes.status, 200);
  assert.equal(liveJsonRes.status, 200);

  const liveRss = await liveRssRes.text();
  const liveAtom = await liveAtomRes.text();
  const liveJson = (await liveJsonRes.json()) as {
    version: string;
    feed_url: string;
    items: Array<{ id: string; url: string; date_published: string; date_modified: string }>;
  };

  const staticRss = fs.readFileSync(path.join(distDir, 'rss.xml'), 'utf8');
  const staticAtom = fs.readFileSync(path.join(distDir, 'atom.xml'), 'utf8');
  const staticJson = JSON.parse(fs.readFileSync(path.join(distDir, 'feed.json'), 'utf8')) as typeof liveJson;

  const extractTagValues = (xml: string, tagName: string): string[] =>
    [...xml.matchAll(new RegExp(`<${tagName}(?:\\s[^>]*)?>([^<]+)<\\/${tagName}>`, 'g'))].map((m) => m[1].trim());

  const extractRssItemBlocks = (xml: string): string[] =>
    [...xml.matchAll(/<item>([\s\S]*?)<\/item>/g)].map((m) => m[1]);

  const extractAtomEntryBlocks = (xml: string): string[] =>
    [...xml.matchAll(/<entry>([\s\S]*?)<\/entry>/g)].map((m) => m[1]);

  const liveRssUrls = extractRssItemBlocks(liveRss).map((b) => extractTagValues(b, 'link')[0]);
  const liveRssGuids = extractRssItemBlocks(liveRss).map((b) => extractTagValues(b, 'guid')[0]);
  const liveAtomIds = extractAtomEntryBlocks(liveAtom).map((b) => extractTagValues(b, 'id')[0]);
  const liveJsonUrls = liveJson.items.map((item) => item.url);
  const liveJsonIds = liveJson.items.map((item) => item.id);

  const staticRssUrls = extractRssItemBlocks(staticRss).map((b) => extractTagValues(b, 'link')[0]);
  const staticAtomIds = extractAtomEntryBlocks(staticAtom).map((b) => extractTagValues(b, 'id')[0]);
  const staticJsonUrls = staticJson.items.map((item) => item.url);

  // All 6 datasets match identically in length, URLs, and ordering
  assert.equal(liveRssUrls.length, 13);
  assert.deepEqual(liveRssGuids, liveRssUrls);
  assert.deepEqual(liveAtomIds, liveRssUrls);
  assert.deepEqual(liveJsonUrls, liveRssUrls);
  assert.deepEqual(liveJsonIds, liveRssUrls);
  assert.deepEqual(staticRssUrls, liveRssUrls);
  assert.deepEqual(staticAtomIds, liveRssUrls);
  assert.deepEqual(staticJsonUrls, liveRssUrls);

  // Zero duplicates and strict https://www.nef123123.co.za/news/<slug> formatting
  assert.equal(new Set(liveRssUrls).size, liveRssUrls.length);
  for (const url of liveRssUrls) {
    assert.match(url, /^https:\/\/www\.nef123123\.co\.za\/news\/[a-z0-9-]+$/);
  }

  // 2. <lastBuildDate> reflects genuine generation time in UTC (GMT), NOT frozen on 2026-11-26 15:15:00
  for (const [label, rssXml] of [
    ['live /rss.xml', liveRss],
    ['dist/rss.xml', staticRss],
    ['dist/rss/south-africa.xml', fs.readFileSync(path.join(distDir, 'rss', 'south-africa.xml'), 'utf8')],
  ] as const) {
    const match = /<lastBuildDate>([^<]+)<\/lastBuildDate>/.exec(rssXml);
    assert.ok(match, `${label} missing <lastBuildDate>`);
    assert.match(
      match[1],
      /^[A-Za-z]{3}, \d{2} [A-Za-z]{3} \d{4} \d{2}:\d{2}:\d{2} GMT$/,
      `${label} <lastBuildDate> must be RFC 2822 UTC ending in GMT`
    );
    assert.notEqual(
      match[1],
      'Thu, 26 Nov 2026 15:15:00 GMT',
      `${label} must not freeze <lastBuildDate> to stale article updatedDate`
    );
    const parsedBuildMs = Date.parse(match[1]);
    assert.ok(Number.isFinite(parsedBuildMs), `${label} unparseable <lastBuildDate>: ${match[1]}`);
    assert.ok(
      Math.abs(Date.now() - parsedBuildMs) < 10 * 60 * 1000,
      `${label} <lastBuildDate> (${match[1]}) should match current generation time in UTC`
    );
  }

  // 3. Changing feed generation time updates <lastBuildDate> WITHOUT inflating article <pubDate> values
  const futureBuildMs = Date.parse('2027-01-15T14:22:33Z');
  const futureServerRss = buildRssFeedXml(CANONICAL_ARTICLES, undefined, { nowMs: futureBuildMs });
  const futureStaticRss = buildStaticRssFeedXml(
    JSON.parse(fs.readFileSync(path.join(rootDir, 'data', 'articles-catalog.json'), 'utf8')),
    null,
    futureBuildMs
  );
  assert.ok(futureServerRss.includes('<lastBuildDate>Fri, 15 Jan 2027 14:22:33 GMT</lastBuildDate>'));
  assert.ok(futureStaticRss.includes('<lastBuildDate>Fri, 15 Jan 2027 14:22:33 GMT</lastBuildDate>'));

  // Genuine April 15 2026 pubDates remain unchanged despite 2027 build timestamp
  for (const rssDoc of [liveRss, staticRss, futureServerRss, futureStaticRss]) {
    assert.ok(rssDoc.includes('<pubDate>Wed, 15 Apr 2026 09:00:00 GMT</pubDate>'));
    assert.ok(rssDoc.includes('<pubDate>Wed, 15 Apr 2026 08:30:00 GMT</pubDate>'));
    assert.ok(rssDoc.includes('<pubDate>Wed, 15 Apr 2026 08:00:00 GMT</pubDate>'));
  }

  // 4. Both server builders and static generator builders exclude draft, unpublished, deleted, retracted, archived, invalid-date, mismatched-canonical, and duplicate items
  const base = CANONICAL_ARTICLES[0];
  const validStory: CanonicalNewsArticle = {
    ...base,
    id: 'nef-test-genuine-feed-story',
    slug: 'genuine-feed-story',
    canonicalUrl: `${OFFICIAL_SITE_ORIGIN}/news/genuine-feed-story`,
    title: 'Genuine Published Feed Story',
    publishedDate: '2026-06-15T09:00:00+02:00',
    updatedDate: '2026-06-15T09:30:00+02:00',
    status: 'published',
    paragraphs: [
      'Independent audit of municipal water reticulation cooperatives in KwaZulu-Natal and Eastern Cape agricultural basins.',
      'Community engineering boards confirmed direct local supplier procurement and transparent treasury reporting.',
    ],
    sections: undefined,
  };

  const dirtyDataset: CanonicalNewsArticle[] = [
    validStory,
    { ...validStory, id: 'nef-test-draft-status', slug: 'draft-status-item', canonicalUrl: `${OFFICIAL_SITE_ORIGIN}/news/draft-status-item`, status: 'draft' },
    { ...validStory, id: 'nef-test-draft-flag', slug: 'draft-flag-item', canonicalUrl: `${OFFICIAL_SITE_ORIGIN}/news/draft-flag-item`, status: undefined, draft: true },
    { ...validStory, id: 'nef-test-unpub-bool', slug: 'unpublished-bool-item', canonicalUrl: `${OFFICIAL_SITE_ORIGIN}/news/unpublished-bool-item`, status: undefined, published: false },
    { ...validStory, id: 'nef-test-unpub-flag', slug: 'unpublished-flag-item', canonicalUrl: `${OFFICIAL_SITE_ORIGIN}/news/unpublished-flag-item`, status: undefined, unpublished: true },
    { ...validStory, id: 'nef-test-deleted-status', slug: 'deleted-status-item', canonicalUrl: `${OFFICIAL_SITE_ORIGIN}/news/deleted-status-item`, status: 'deleted' },
    { ...validStory, id: 'nef-test-deleted-flag', slug: 'deleted-flag-item', canonicalUrl: `${OFFICIAL_SITE_ORIGIN}/news/deleted-flag-item`, deleted: true },
    { ...validStory, id: 'nef-test-deleted-at', slug: 'deleted-at-item', canonicalUrl: `${OFFICIAL_SITE_ORIGIN}/news/deleted-at-item`, deletedAt: '2026-06-16T08:00:00+02:00' },
    { ...validStory, id: 'nef-test-retracted', slug: 'retracted-flag-item', canonicalUrl: `${OFFICIAL_SITE_ORIGIN}/news/retracted-flag-item`, retracted: true },
    { ...validStory, id: 'nef-test-archived', slug: 'archived-flag-item', canonicalUrl: `${OFFICIAL_SITE_ORIGIN}/news/archived-flag-item`, archived: true },
    { ...validStory, id: 'nef-test-bad-date', slug: 'bad-date-item', canonicalUrl: `${OFFICIAL_SITE_ORIGIN}/news/bad-date-item`, publishedDate: '2026-02-30T10:00:00+02:00', updatedDate: '' },
    { ...validStory, id: 'nef-test-mismatched', slug: 'mismatched-canonical-item', canonicalUrl: `${OFFICIAL_SITE_ORIGIN}/news/some-other-slug`, paragraphs: ['Completely distinct paragraph about port tariffs in Durban.'] },
    { ...validStory, id: 'nef-test-repackaged', slug: 'repackaged-duplicate-item', canonicalUrl: `${OFFICIAL_SITE_ORIGIN}/news/repackaged-duplicate-item`, title: 'Slightly Tweaked Repackaged Headline' },
  ];

  const serverRss = buildRssFeedXml(dirtyDataset, undefined, { nowMs: futureBuildMs });
  const serverAtom = buildAtomFeedXml(dirtyDataset);
  const serverJson = buildJsonFeed(dirtyDataset) as { items: Array<{ id: string; url: string }> };

  const staticEligible = getEligibleStaticFeedArticles(dirtyDataset);
  const cleanStaticRss = buildStaticRssFeedXml(dirtyDataset, null, futureBuildMs);
  const cleanStaticAtom = buildStaticAtomFeedXml(dirtyDataset);
  const cleanStaticJson = buildStaticJsonFeed(dirtyDataset);

  assert.equal(extractRssItemBlocks(serverRss).length, 1);
  assert.equal(extractAtomEntryBlocks(serverAtom).length, 1);
  assert.equal(serverJson.items.length, 1);
  assert.equal(staticEligible.length, 1);
  assert.equal(extractRssItemBlocks(cleanStaticRss).length, 1);
  assert.equal(extractAtomEntryBlocks(cleanStaticAtom).length, 1);
  assert.equal(cleanStaticJson.items.length, 1);

  for (const doc of [serverRss, serverAtom, JSON.stringify(serverJson), cleanStaticRss, cleanStaticAtom, JSON.stringify(cleanStaticJson)]) {
    assert.ok(doc.includes(`${OFFICIAL_SITE_ORIGIN}/news/genuine-feed-story`));
    for (const excluded of [
      'draft-status-item',
      'draft-flag-item',
      'unpublished-bool-item',
      'unpublished-flag-item',
      'deleted-status-item',
      'deleted-flag-item',
      'deleted-at-item',
      'retracted-flag-item',
      'archived-flag-item',
      'bad-date-item',
      'mismatched-canonical-item',
      'repackaged-duplicate-item',
    ]) {
      assert.equal(doc.includes(excluded), false, `Excluded item leaked into feed: ${excluded}`);
    }
  }
});

test('P2-19. Empty and populated news-sitemap.xml maintain valid XML namespaces, zero empty <url> elements, complete <news:news> tags within 48h, and root/public/dist parity', async () => {
  const rootDir = process.cwd();
  const publicDir = path.resolve(rootDir, 'public');
  const distDir = path.resolve(rootDir, 'dist');

  // 1. Empty news sitemap (no articles within 48h): clean <urlset> closure, zero <url> elements, zero incomplete tags, identical across root, public/, dist/, and live endpoint
  const emptyServerXml = buildGoogleNewsSitemapXml(CANONICAL_ARTICLES, {
    nowMs: Date.parse('2026-12-01T12:00:00Z'),
    includeAll: false,
  });
  const emptyStaticXml = buildStaticNewsSitemapXml(
    JSON.parse(fs.readFileSync(path.join(rootDir, 'data', 'articles-catalog.json'), 'utf8')),
    { nowMs: Date.parse('2026-12-01T12:00:00Z'), includeAll: false }
  );
  const rootNewsSitemap = fs.readFileSync(path.join(rootDir, 'news-sitemap.xml'), 'utf8');
  const publicNewsSitemap = fs.readFileSync(path.join(publicDir, 'news-sitemap.xml'), 'utf8');
  const distNewsSitemap = fs.readFileSync(path.join(distDir, 'news-sitemap.xml'), 'utf8');
  const liveNewsSitemapRes = await fetch(`${baseUrl}/news-sitemap.xml`);
  assert.equal(liveNewsSitemapRes.status, 200);
  const liveNewsSitemap = await liveNewsSitemapRes.text();

  assert.equal(rootNewsSitemap, publicNewsSitemap, 'Root news-sitemap.xml must match public/news-sitemap.xml');
  assert.equal(publicNewsSitemap, distNewsSitemap, 'public/news-sitemap.xml must match dist/news-sitemap.xml');

  for (const [label, xml] of [
    ['empty server buildGoogleNewsSitemapXml', emptyServerXml],
    ['empty static buildStaticNewsSitemapXml', emptyStaticXml],
    ['root news-sitemap.xml', rootNewsSitemap],
    ['public/news-sitemap.xml', publicNewsSitemap],
    ['dist/news-sitemap.xml', distNewsSitemap],
    ['live /news-sitemap.xml', liveNewsSitemap],
  ] as const) {
    assert.ok(xml.startsWith('<?xml version="1.0" encoding="UTF-8"?>'), `${label} missing XML header`);
    assert.ok(xml.includes('xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"'), `${label} missing sitemap xmlns`);
    assert.ok(xml.includes('xmlns:news="http://www.google.com/schemas/sitemap-news/0.9"'), `${label} missing news xmlns`);
    assert.ok(xml.trim().endsWith('</urlset>'), `${label} not properly closed`);
    assert.equal(/<url\b/i.test(xml), false, `${label} must not emit empty or partial <url> elements when 0 articles exist in 48h`);
    assert.equal(xml.includes('<!--'), false, `${label} empty <urlset> must stay clean without stray XML comments`);
  }

  // 2. Populated news sitemap: genuine published articles within 48 hours emit complete <url> + <news:news> metadata; >48h, draft, deleted, and duplicate stories stay excluded
  const nowMs = Date.parse('2026-08-20T12:00:00Z');
  const base = CANONICAL_ARTICLES[0];
  const dataset: CanonicalNewsArticle[] = [
    {
      ...base,
      id: 'nef-test-recent-parliament-briefing',
      slug: 'recent-parliament-briefing',
      canonicalUrl: `${OFFICIAL_SITE_ORIGIN}/news/recent-parliament-briefing`,
      title: 'Parliament Advances Municipal Procurement Oversight & Trade Bill',
      publishedDate: '2026-08-20T09:15:00+02:00',
      updatedDate: '2026-08-20T09:45:00+02:00',
      status: 'published',
      paragraphs: [
        'Members of Parliament reviewed municipal infrastructure procurement controls and regional supplier development targets during committee hearings in Cape Town.',
        'Treasury officials presented quarterly audit findings covering water and energy distribution boards across provincial municipalities.',
      ],
      sections: undefined,
    },
    {
      ...base,
      id: 'nef-test-recent-africa-energy-grid',
      slug: 'recent-africa-energy-grid',
      canonicalUrl: `${OFFICIAL_SITE_ORIGIN}/news/recent-africa-energy-grid`,
      title: 'Southern African Power Pool Adds Cross-Border Transmission Capacity',
      publishedDate: '2026-08-19T14:00:00+02:00',
      updatedDate: '2026-08-19T14:00:00+02:00',
      status: 'published',
      paragraphs: [
        'Regional grid operators commissioned upgraded high-voltage interconnectors linking industrial corridors across Southern Africa this week.',
        'Energy analysts project lower peak tariff volatility for manufacturing cooperatives once full transmission dispatch begins.',
      ],
      sections: undefined,
    },
    // Expired (>48 hours old)
    {
      ...base,
      id: 'nef-test-older-than-48h-story',
      slug: 'older-than-48h-story',
      canonicalUrl: `${OFFICIAL_SITE_ORIGIN}/news/older-than-48h-story`,
      title: 'Older Report Beyond 48 Hours',
      publishedDate: '2026-08-17T08:00:00+02:00',
      updatedDate: '2026-08-17T08:00:00+02:00',
      status: 'published',
      paragraphs: ['Historical report outside the 48-hour Google News cutoff window.'],
      sections: undefined,
    },
    // Draft & deleted inside 48h window (must stay excluded)
    {
      ...base,
      id: 'nef-test-recent-draft-story',
      slug: 'recent-draft-story',
      canonicalUrl: `${OFFICIAL_SITE_ORIGIN}/news/recent-draft-story`,
      title: 'Unpublished Recent Draft',
      publishedDate: '2026-08-20T10:00:00+02:00',
      status: 'draft',
      paragraphs: ['Draft body excluded from news sitemap.'],
      sections: undefined,
    },
    {
      ...base,
      id: 'nef-test-recent-deleted-story',
      slug: 'recent-deleted-story',
      canonicalUrl: `${OFFICIAL_SITE_ORIGIN}/news/recent-deleted-story`,
      title: 'Deleted Recent Story',
      publishedDate: '2026-08-20T10:00:00+02:00',
      deleted: true,
      paragraphs: ['Deleted body excluded from news sitemap.'],
      sections: undefined,
    },
    // Blank title (must never produce an incomplete <url>)
    {
      ...base,
      id: 'nef-test-missing-title-story',
      slug: 'missing-title-story',
      canonicalUrl: `${OFFICIAL_SITE_ORIGIN}/news/missing-title-story`,
      title: '   ',
      publishedDate: '2026-08-20T11:00:00+02:00',
      status: 'published',
      paragraphs: ['Article missing headline must never emit partial <url>.'],
      sections: undefined,
    },
  ];

  const populatedServerXml = buildGoogleNewsSitemapXml(dataset, { nowMs, includeAll: false });
  const populatedStaticXml = buildStaticNewsSitemapXml(dataset, { nowMs, includeAll: false });

  for (const [label, xml] of [
    ['populated server news-sitemap', populatedServerXml],
    ['populated static news-sitemap', populatedStaticXml],
  ] as const) {
    assert.ok(xml.includes('xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"'), label);
    assert.ok(xml.includes('xmlns:news="http://www.google.com/schemas/sitemap-news/0.9"'), label);
    assert.ok(xml.trim().endsWith('</urlset>'), label);

    const urlBlocks = [...xml.matchAll(/<url>([\s\S]*?)<\/url>/g)].map((m) => m[1]);
    assert.equal(urlBlocks.length, 2, `${label} must emit exactly 2 eligible 48h <url> entries`);

    for (const block of urlBlocks) {
      assert.match(block, /<loc>https:\/\/www\.nef123123\.co\.za\/news\/[a-z0-9-]+<\/loc>/, label);
      assert.ok(block.includes('<news:news>'), label);
      assert.ok(block.includes('<news:publication>'), label);
      assert.ok(block.includes('<news:name>NEF123123</news:name>'), label);
      assert.ok(block.includes('<news:language>en</news:language>'), label);
      assert.match(block, /<news:publication_date>\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\+02:00<\/news:publication_date>/, label);
      assert.match(block, /<news:title>[^<]+<\/news:title>/, label);
      assert.ok(block.includes('</news:publication>'), label);
      assert.ok(block.includes('</news:news>'), label);
    }

    assert.ok(xml.includes('Parliament Advances Municipal Procurement Oversight &amp; Trade Bill'), `${label} XML-escapes &`);
    assert.equal(xml.includes('older-than-48h-story'), false, label);
    assert.equal(xml.includes('recent-draft-story'), false, label);
    assert.equal(xml.includes('recent-deleted-story'), false, label);
    assert.equal(xml.includes('missing-title-story'), false, label);
  }
});



