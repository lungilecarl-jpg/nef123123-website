import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http, { type Server } from 'node:http';
import path from 'node:path';
import { createApp } from '../server.ts';
import {
  CANONICAL_ARTICLES,
  OFFICIAL_SITE_ORIGIN,
  getCanonicalArticles,
} from '../server/articles-catalog.ts';
import {
  BREAKING_NEWS_WIRE_SOURCE,
  INTELLIGENCE_DESK_SOURCE,
  LiveTrendingWireService,
  classifyWirePriority,
  selectCriticalHighLiveTrending,
  type BreakingWireFeedConfig,
  type LiveWireCandidateInput,
} from '../server/live-trending-wire.ts';
import {
  parseRssItemsToWireCandidates as parseStaticRss,
  parseWpJsonPostsToWireCandidates as parseStaticWpJson,
  selectCriticalHighLiveTrendingStatic,
} from '../scripts/update-daily-wire.mjs';

function recentIso(minutesAgo = 30): string {
  const dt = new Date(Date.now() - minutesAgo * 60 * 1000);
  const sast = new Date(dt.getTime() + 2 * 60 * 60 * 1000);
  return sast.toISOString().replace(/\.\d{3}Z$/, '+02:00');
}

let server: Server;
let baseUrl = '';
let mockFeedServer: Server;
let mockFeedBaseUrl = '';
let feedFetchCalls = 0;

test.before(async () => {
  const sampleRss = `<?xml version="1.0" encoding="UTF-8"?>
  <rss version="2.0">
    <channel>
      <title>Breaking News Wire SA</title>
      <item>
        <title>BREAKING: Constitutional Court Sets Urgent Hearing on National Grid Accountability</title>
        <link>https://www.sabcnews.com/sabcnews/urgent-concourt-grid-hearing/</link>
        <pubDate>${new Date(Date.now() - 25 * 60 * 1000).toUTCString()}</pubDate>
        <description>Urgent parliamentary and Constitutional Court hearing scheduled over municipal grid reliability failures.</description>
        <source>SABC Breaking News Wire</source>
      </item>
      <item>
        <title>Weekend Celebrity Recipe &amp; Black Friday Deal Guide</title>
        <link>https://www.sabcnews.com/sabcnews/celebrity-recipe-guide/</link>
        <pubDate>${new Date(Date.now() - 15 * 60 * 1000).toUTCString()}</pubDate>
        <description>Weekly horoscope, powerball numbers, and black friday deal review list.</description>
        <source>Lifestyle Column</source>
      </item>
    </channel>
  </rss>`;

  const sampleWpJson = [
    {
      title: { rendered: 'Treasury Unveils Municipal Revenue Overhaul for Major Metros' },
      excerpt: { rendered: '<p>Cabinet and Treasury confirm municipal infrastructure grant reforms across Johannesburg and Tshwane.</p>' },
      link: 'https://businesstech.co.za/news/government/treasury-municipal-revenue-overhaul/',
      date: recentIso(40),
      _embedded: {
        'wp:featuredmedia': [
          {
            source_url: 'https://images.unsplash.com/photo-1586528116311-ad8dd3c8310d?auto=format&fit=crop&w=900&q=80',
          },
        ],
      },
    },
    {
      title: { rendered: 'Morning Lifestyle Feature With Zero Civic Priority Signals' },
      excerpt: { rendered: '<p>Casual weekend reading picks for readers looking for light entertainment.</p>' },
      link: 'https://businesstech.co.za/news/lifestyle/casual-feature/',
      date: recentIso(10),
    },
  ];

  mockFeedServer = http.createServer((req, res) => {
    feedFetchCalls += 1;
    if (req.url === '/rss.xml') {
      res.writeHead(200, { 'Content-Type': 'application/rss+xml; charset=utf-8' });
      res.end(sampleRss);
      return;
    }
    if (req.url === '/wp-json.json') {
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify(sampleWpJson));
      return;
    }
    res.writeHead(404);
    res.end('Not found');
  });

  await new Promise<void>((resolve) => {
    mockFeedServer.listen(0, '127.0.0.1', () => {
      const addr = mockFeedServer.address();
      assert.ok(addr && typeof addr === 'object');
      mockFeedBaseUrl = `http://127.0.0.1:${addr.port}`;
      resolve();
    });
  });

  const testFeeds: BreakingWireFeedConfig[] = [
    {
      id: 'test-rss-wire',
      url: `${mockFeedBaseUrl}/rss.xml`,
      format: 'rss',
      publisherName: 'Breaking News Wire · SA',
      category: 'BREAKING NEWS WIRE | NATIONAL',
      defaultImageUrl: `${OFFICIAL_SITE_ORIGIN}/favicon.png`,
    },
    {
      id: 'test-wp-wire',
      url: `${mockFeedBaseUrl}/wp-json.json`,
      format: 'wp-json',
      publisherName: 'BusinessTech Wire',
      category: 'BREAKING NEWS WIRE | ECONOMY & POLICY',
      defaultImageUrl: `${OFFICIAL_SITE_ORIGIN}/favicon.png`,
    },
  ];

  const liveWire = new LiveTrendingWireService({
    getArticlesProvider: () => getCanonicalArticles(),
    feeds: testFeeds,
    allowLocalTestFeed: true,
    fetchWireEnabled: true,
    maxCacheAgeMs: 60 * 60 * 1000,
  });

  const app = await createApp({
    attachFrontend: false,
    liveTrendingWire: liveWire,
  });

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
  if (mockFeedServer) {
    await new Promise<void>((resolve, reject) => {
      mockFeedServer.close((err) => (err ? reject(err) : resolve()));
    });
  }
});

test('LT-1. Priority & Desk selector chooses ONLY Critical & High from NEF123123 Intelligence Desk & Breaking News Wire', () => {
  const nowMs = Date.parse('2026-12-02T10:00:00Z');
  const candidates: LiveWireCandidateInput[] = [
    {
      id: 'intel-critical',
      title: 'Critical Intelligence Dispatch on Parliamentary Oversight',
      summary: 'Urgent parliamentary oversight report on public infrastructure transparency.',
      paragraphs: ['Urgent parliamentary oversight report examining municipal energy procurement accountability.'],
      url: `${OFFICIAL_SITE_ORIGIN}/news/intel-critical`,
      publishedAt: '2026-12-02T09:00:00+02:00',
      desk: INTELLIGENCE_DESK_SOURCE,
      source: INTELLIGENCE_DESK_SOURCE,
      priority: 'critical',
    },
    {
      id: 'wire-high',
      title: 'High-Priority Municipal Treasury & Tariff Reform Brief',
      summary: 'Treasury confirms binding metro utility tariff compliance rules.',
      paragraphs: ['Treasury confirms binding metro utility tariff compliance rules for South African municipalities.'],
      url: 'https://example.org/wire-high',
      publishedAt: '2026-12-02T10:30:00+02:00',
      desk: BREAKING_NEWS_WIRE_SOURCE,
      source: BREAKING_NEWS_WIRE_SOURCE,
      priority: 'high',
    },
    {
      id: 'wire-medium',
      title: 'Medium Priority Community Roundup',
      summary: 'Routine regional update without critical or high urgency.',
      paragraphs: ['Routine regional update without urgent signals.'],
      url: 'https://example.org/wire-medium',
      publishedAt: '2026-12-02T11:00:00+02:00',
      desk: BREAKING_NEWS_WIRE_SOURCE,
      source: BREAKING_NEWS_WIRE_SOURCE,
      priority: 'medium',
    },
    {
      id: 'intel-low',
      title: 'Low Priority Trivia Roundup',
      summary: 'Entertainment trivia note.',
      paragraphs: ['Entertainment trivia note.'],
      url: `${OFFICIAL_SITE_ORIGIN}/news/intel-low`,
      publishedAt: '2026-12-02T11:15:00+02:00',
      desk: INTELLIGENCE_DESK_SOURCE,
      source: INTELLIGENCE_DESK_SOURCE,
      priority: 'low',
    },
    {
      id: 'unrecognized-desk',
      title: 'Breaking Urgent Dispatch From Unapproved Third-Party Blog',
      summary: 'Should be excluded because source/desk is neither Intelligence Desk nor Breaking News Wire.',
      paragraphs: ['Unapproved external blog post.'],
      url: 'https://unapproved.example.com/post',
      publishedAt: '2026-12-02T11:20:00+02:00',
      desk: 'Random Unverified Blog',
      source: 'Random Unverified Blog',
      priority: 'critical',
    },
    {
      id: 'draft-critical',
      title: 'Unpublished Critical Draft Must Be Excluded',
      summary: 'Draft critical report not yet released.',
      paragraphs: ['Draft body.'],
      url: `${OFFICIAL_SITE_ORIGIN}/news/draft-critical`,
      publishedAt: '2026-12-02T11:25:00+02:00',
      desk: INTELLIGENCE_DESK_SOURCE,
      source: INTELLIGENCE_DESK_SOURCE,
      priority: 'critical',
      draft: true,
    },
    {
      id: 'future-critical',
      title: 'Future Timestamp Critical Item Must Be Excluded',
      summary: 'Embargoed future dispatch.',
      paragraphs: ['Future dispatch.'],
      url: `${OFFICIAL_SITE_ORIGIN}/news/future-critical`,
      publishedAt: '2026-12-05T12:00:00+02:00',
      desk: BREAKING_NEWS_WIRE_SOURCE,
      source: BREAKING_NEWS_WIRE_SOURCE,
      priority: 'critical',
    },
    {
      id: 'duplicate-wire-high',
      title: 'Repackaged High-Priority Municipal Treasury & Tariff Reform Brief',
      summary: 'Treasury confirms binding metro utility tariff compliance rules.',
      paragraphs: ['Treasury confirms binding metro utility tariff compliance rules for South African municipalities.'],
      url: 'https://mirror.example.org/wire-high-copy',
      publishedAt: '2026-12-02T10:20:00+02:00',
      desk: BREAKING_NEWS_WIRE_SOURCE,
      source: BREAKING_NEWS_WIRE_SOURCE,
      priority: 'high',
    },
  ];

  const snapshot = selectCriticalHighLiveTrending(candidates, { nowMs, limit: 20 });

  assert.equal(snapshot.updateCadence, 'daily');
  assert.equal(snapshot.timezone, 'Africa/Johannesburg');
  assert.equal(snapshot.dayKey, '2026-12-02');
  assert.deepEqual(snapshot.allowedPriorities, ['critical', 'high']);
  assert.deepEqual(snapshot.sources, [INTELLIGENCE_DESK_SOURCE, BREAKING_NEWS_WIRE_SOURCE]);
  assert.equal(snapshot.items.length, 2);
  assert.equal(snapshot.items[0].id, 'intel-critical');
  assert.equal(snapshot.items[0].priority, 'critical');
  assert.equal(snapshot.items[1].id, 'wire-high');
  assert.equal(snapshot.items[1].priority, 'high');
  assert.equal(snapshot.counts.excludedNonPriority, 2);
  assert.ok(snapshot.counts.duplicatesBlocked >= 1);

  for (const item of snapshot.items) {
    assert.ok(item.priority === 'critical' || item.priority === 'high');
    assert.ok(item.desk === INTELLIGENCE_DESK_SOURCE || item.desk === BREAKING_NEWS_WIRE_SOURCE);
  }
});

test('LT-2. Heuristic priority classifier identifies critical, high, medium, and low items accurately', () => {
  assert.equal(
    classifyWirePriority({
      title: 'BREAKING: Constitutional Court orders urgent judicial review on national grid emergency',
    }),
    'critical'
  );
  assert.equal(
    classifyWirePriority({
      title: 'Treasury presents municipal infrastructure budget bill in Parliament',
    }),
    'high'
  );
  assert.equal(
    classifyWirePriority({
      title: 'Weekend Powerball Lotto Results & Horoscope Guide',
    }),
    'low'
  );
  assert.equal(
    classifyWirePriority({
      title: 'Local Weekend Farmers Market Celebrates Annual Crafts',
    }),
    'medium'
  );
});

test('LT-3. /api/news/live-trending integrates Intelligence Desk & Breaking News Wire, caches daily, and enforces Critical/High filter', async () => {
  const initialCalls = feedFetchCalls;

  const res = await fetch(`${baseUrl}/api/news/live-trending`);
  assert.equal(res.status, 200);
  assert.match(res.headers.get('content-type') || '', /application\/json/i);
  const payload = await res.json();

  assert.equal(payload.updateCadence, 'daily');
  assert.deepEqual(payload.allowedPriorities, ['critical', 'high']);
  assert.ok(payload.items.length >= 4);
  assert.ok(feedFetchCalls > initialCalls, 'Expected initial feed fetch on first daily wire request');

  // Contains both Critical Constitutional Court RSS item & High Treasury WP-JSON item, excludes lifestyle/low/medium
  const titles = payload.items.map((i: { title: string }) => i.title);
  assert.ok(
    titles.some((t: string) => t.includes('Constitutional Court Sets Urgent Hearing')),
    'Missing Critical RSS wire story'
  );
  assert.ok(
    titles.some((t: string) => t.includes('Treasury Unveils Municipal Revenue Overhaul')),
    'Missing High WP-JSON wire story'
  );
  assert.equal(
    titles.some((t: string) => t.includes('Weekend Celebrity Recipe')),
    false,
    'Low-priority lifestyle story must be excluded'
  );
  assert.equal(
    titles.some((t: string) => t.includes('Morning Lifestyle Feature')),
    false,
    'Medium-priority non-signal story must be excluded'
  );

  // Every item has strictly critical or high priority and approved desk, ordered critical first
  let seenHigh = false;
  for (const item of payload.items) {
    assert.ok(item.priority === 'critical' || item.priority === 'high');
    assert.ok(item.desk === INTELLIGENCE_DESK_SOURCE || item.desk === BREAKING_NEWS_WIRE_SOURCE);
    if (item.priority === 'high') seenHigh = true;
    if (seenHigh && item.priority === 'critical') {
      assert.fail('Critical items must always be ranked ahead of High items');
    }
  }

  // Subsequent requests within the same SAST day use daily cache without extra outbound calls
  const callsAfterFirst = feedFetchCalls;
  const cachedRes = await fetch(`${baseUrl}/api/news/live-trending`);
  assert.equal(cachedRes.status, 200);
  assert.equal(feedFetchCalls, callsAfterFirst);

  // Desk & priority query filtering works and cannot be bypassed with ?priority=low
  const critOnly = await (await fetch(`${baseUrl}/api/news/live-trending?priority=critical`)).json();
  assert.ok(critOnly.items.length > 0);
  assert.ok(critOnly.items.every((i: { priority: string }) => i.priority === 'critical'));

  const wireOnly = await (await fetch(`${baseUrl}/api/news/live-trending?desk=wire`)).json();
  assert.ok(wireOnly.items.length >= 2);
  assert.ok(wireOnly.items.every((i: { desk: string }) => i.desk === BREAKING_NEWS_WIRE_SOURCE));

  const intelOnly = await (await fetch(`${baseUrl}/api/news/live-trending?desk=intelligence`)).json();
  assert.ok(intelOnly.items.length >= 2);
  assert.ok(intelOnly.items.every((i: { desk: string }) => i.desk === INTELLIGENCE_DESK_SOURCE));

  const attemptLow = await (await fetch(`${baseUrl}/api/news/live-trending?priority=low`)).json();
  assert.ok(
    attemptLow.items.every((i: { priority: string }) => i.priority === 'critical' || i.priority === 'high')
  );

  // Admin manual refresh requires authentication
  const unauthRefresh = await fetch(`${baseUrl}/api/admin/news/refresh-wire`, { method: 'POST' });
  assert.equal(unauthRefresh.status, 401);
  const forgedRefresh = await fetch(`${baseUrl}/api/admin/news/refresh-wire`, {
    method: 'POST',
    headers: { Authorization: 'Bearer forged.token' },
  });
  assert.equal(forgedRefresh.status, 401);

  // /api/public/config advertises the live-trending endpoints
  const cfg = await (await fetch(`${baseUrl}/api/public/config`)).json();
  assert.equal(cfg.feeds.liveTrendingWire, '/api/news/live-trending');
  assert.equal(cfg.feeds.liveTrendingSnapshot, '/data/live-trending-wire.json');
});

test('LT-4. Daily cache invalidates cleanly when Africa/Johannesburg dayKey advances', async () => {
  let fetches = 0;
  const mockLocal = http.createServer((_req, res) => {
    fetches += 1;
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(
      JSON.stringify([
        {
          title: { rendered: `Urgent Grid Briefing #${fetches}` },
          excerpt: { rendered: '<p>Urgent municipal energy brief.</p>' },
          link: `https://businesstech.co.za/news/energy/grid-brief-${fetches}/`,
          date: '2026-12-01T08:00:00+02:00',
        },
      ])
    );
  });

  await new Promise<void>((resolve) => mockLocal.listen(0, '127.0.0.1', () => resolve()));
  const addr = mockLocal.address();
  assert.ok(addr && typeof addr === 'object');

  try {
    const svc = new LiveTrendingWireService({
      getArticlesProvider: () => CANONICAL_ARTICLES.slice(0, 3),
      feeds: [
        {
          id: 'day-rollover-wire',
          url: `http://127.0.0.1:${addr.port}/`,
          format: 'wp-json',
          publisherName: 'BusinessTech Wire',
          category: 'BREAKING NEWS WIRE',
          defaultImageUrl: `${OFFICIAL_SITE_ORIGIN}/favicon.png`,
        },
      ],
      allowLocalTestFeed: true,
      maxCacheAgeMs: 24 * 60 * 60 * 1000,
    });

    const day1Ms = Date.parse('2026-12-01T10:00:00Z');
    const snap1 = await svc.refreshNow(day1Ms);
    assert.equal(snap1.dayKey, '2026-12-01');
    assert.equal(svc.isCacheValid(day1Ms + 60 * 60 * 1000), true);
    // Crossing 00:00 SAST (22:00 UTC) enters next dayKey -> must mark cache stale for daily refresh
    const day2Ms = Date.parse('2026-12-02T00:05:00Z');
    assert.equal(svc.isCacheValid(day2Ms), false);

    const snap2 = await svc.refreshNow(day2Ms);
    assert.equal(snap2.dayKey, '2026-12-02');
    assert.equal(fetches, 2);
  } finally {
    await new Promise<void>((resolve) => mockLocal.close(() => resolve()));
  }
});

test('LT-5. Static daily updater, dist/ snapshot parity, daily workflow, and preserved homepage sections pass', async () => {
  // Static .mjs parsers match Critical & High rules
  const parsedRss = parseStaticRss(
    `<rss><channel><item><title>URGENT: Constitutional Court Rules on Municipal Debt</title><link>https://www.sabcnews.com/concourt-debt/</link><pubDate>Wed, 15 Apr 2026 09:00:00 GMT</pubDate><description>Urgent court order.</description></item><item><title>Powerball Lotto Results</title><link>https://www.sabcnews.com/lotto/</link><pubDate>Wed, 15 Apr 2026 09:00:00 GMT</pubDate><description>Lottery results.</description></item></channel></rss>`,
    {
      id: 'static-rss',
      publisherName: 'SABC News Wire',
      category: 'BREAKING NEWS WIRE',
      defaultImageUrl: `${OFFICIAL_SITE_ORIGIN}/favicon.png`,
    }
  );
  const parsedWp = parseStaticWpJson(
    [
      {
        title: { rendered: 'Treasury Tables New Municipal Tariff Bill in Parliament' },
        excerpt: { rendered: '<p>Treasury tables legislation affecting city tariffs.</p>' },
        link: 'https://businesstech.co.za/news/tariff-bill/',
        date: '2026-04-15T10:00:00+02:00',
      },
    ],
    {
      id: 'static-wp',
      publisherName: 'BusinessTech Wire',
      category: 'BREAKING NEWS WIRE',
      defaultImageUrl: `${OFFICIAL_SITE_ORIGIN}/favicon.png`,
    }
  );
  const staticSnap = selectCriticalHighLiveTrendingStatic([...parsedRss, ...parsedWp], {
    nowMs: Date.parse('2026-04-16T06:00:00Z'),
  });
  assert.equal(staticSnap.items.length, 2);
  assert.ok(staticSnap.items.every((i) => i.priority === 'critical' || i.priority === 'high'));

  // Built files match across root data/, public/data/, and dist/data/
  const rootDir = process.cwd();
  const rootJsonPath = path.join(rootDir, 'data', 'live-trending-wire.json');
  const publicJsonPath = path.join(rootDir, 'public', 'data', 'live-trending-wire.json');
  const distJsonPath = path.join(rootDir, 'dist', 'data', 'live-trending-wire.json');

  assert.ok(fs.existsSync(rootJsonPath), 'Missing data/live-trending-wire.json');
  assert.ok(fs.existsSync(publicJsonPath), 'Missing public/data/live-trending-wire.json');
  assert.ok(fs.existsSync(distJsonPath), 'Missing dist/data/live-trending-wire.json');

  const rootStr = fs.readFileSync(rootJsonPath, 'utf8');
  const publicStr = fs.readFileSync(publicJsonPath, 'utf8');
  const distStr = fs.readFileSync(distJsonPath, 'utf8');
  assert.equal(rootStr, publicStr);
  assert.equal(publicStr, distStr);

  const parsedSnap = JSON.parse(distStr) as {
    updateCadence: string;
    allowedPriorities: string[];
    sources: string[];
    items: Array<{ priority: string; desk: string; imageUrl: string }>;
  };
  assert.equal(parsedSnap.updateCadence, 'daily');
  assert.deepEqual(parsedSnap.allowedPriorities, ['critical', 'high']);
  assert.ok(parsedSnap.items.length >= 4);
  for (const item of parsedSnap.items) {
    assert.ok(item.priority === 'critical' || item.priority === 'high');
    assert.ok(item.desk === INTELLIGENCE_DESK_SOURCE || item.desk === BREAKING_NEWS_WIRE_SOURCE);
    assert.ok(item.imageUrl && !/favicon/i.test(item.imageUrl), `Expected verified image, got ${item.imageUrl}`);
  }

  // requireImage: true skips imageless RSS items so every Breaking Wire item shows a real photo
  const rssRequireImg = parseStaticRss(
    `<rss><channel>
      <item><title>URGENT: Eskom Grid Emergency With Photo</title><link>https://www.citizen.co.za/with-photo/</link><pubDate>Wed, 02 Dec 2026 09:00:00 GMT</pubDate><description>Urgent grid alert.</description><media:content url="https://media.citizen.co.za/photo.jpg" /></item>
      <item><title>URGENT: Text Only Without Photo</title><link>https://www.citizen.co.za/no-photo/</link><pubDate>Wed, 02 Dec 2026 09:00:00 GMT</pubDate><description>Urgent alert without media.</description></item>
    </channel></rss>`,
    {
      id: 'require-img-rss',
      publisherName: 'The Citizen Wire',
      category: 'BREAKING NEWS WIRE',
      defaultImageUrl: `${OFFICIAL_SITE_ORIGIN}/assets/news/da-emails-shadrack-sibiya.jpg`,
      requireImage: true,
    }
  );
  assert.equal(rssRequireImg.length, 1);
  assert.equal(rssRequireImg[0].imageUrl, 'https://media.citizen.co.za/photo.jpg');

  // Daily GitHub Action schedule file exists & runs daily sync + build
  const dailyWorkflowPath = path.join(rootDir, '.github', 'workflows', 'daily-news-update.yml');
  assert.ok(fs.existsSync(dailyWorkflowPath), 'Missing .github/workflows/daily-news-update.yml');
  const workflowYaml = fs.readFileSync(dailyWorkflowPath, 'utf8');
  assert.ok(workflowYaml.includes("cron: '0 4 * * *'"));
  assert.ok(workflowYaml.includes('npm run sync:daily-news'));
  assert.ok(workflowYaml.includes('npm run build'));
  assert.ok(workflowYaml.includes('git add index.html'));

  // dist/index.html replaces old static cards with unified Critical/High photo .msn-card news while preserving sliders & NEF123123 sections
  const distHtml = fs.readFileSync(path.join(rootDir, 'dist', 'index.html'), 'utf8');
  assert.equal(
    distHtml.includes('id="liveTrendingWirePanel"'),
    false,
    'Live trending filter panel header must be removed'
  );
  assert.ok(distHtml.includes('id="latestNewsMsnGrid"'));
  assert.equal(distHtml.includes('id="liveTrendingWireGrid"'), false, 'Old separate text-only wire grid must be removed');
  assert.equal(distHtml.includes('id="openMalemaZilleArticle"'), false, 'Old hardcoded static news card must be replaced');
  const liveCardCount = (distHtml.match(/data-live-trending-card="true"/g) || []).length;
  assert.ok(liveCardCount >= 4, `Expected >=4 live trending .msn-card photo cards in dist/index.html, got ${liveCardCount}`);
  assert.ok(distHtml.includes('id="saNewsSlidesCard"'));
  assert.ok(distHtml.includes('id="adSlideBoardCard"'));
  assert.equal(distHtml.includes('hero-side-news-card'), false, 'Old South Africa Investigations card in hero-side-stack must be replaced');
  const heroStackIdx = distHtml.indexOf('class="hero-side-stack"');
  const adBoardIdx = distHtml.indexOf('id="adSlideBoardCard"');
  const saSlidesIdx = distHtml.indexOf('id="saNewsSlidesCard"');
  const latestNewsGridIdx = distHtml.indexOf('id="latestNewsMsnGrid"');
  const weatherSlotIdx = distHtml.indexOf('id="weather"');
  assert.ok(
    heroStackIdx > -1 && adBoardIdx > heroStackIdx && saSlidesIdx > adBoardIdx && saSlidesIdx < latestNewsGridIdx,
    'SA News Slides must appear inside hero-side-stack after AD Slide Board'
  );
  assert.ok(
    weatherSlotIdx > latestNewsGridIdx && distHtml.includes('hero-side-weather-slot'),
    'Live Weather South Africa card must appear inside #latestNewsMsnGrid'
  );
  assert.ok(distHtml.includes('NEF123123 Intelligence Desk'));
  assert.ok(distHtml.includes('Breaking News Wire'));
  assert.ok(distHtml.includes('ca-pub-7782426836472981'));
  assert.ok(distHtml.includes('G-LRM7QXKF2Q'));
  assert.ok(distHtml.includes('https://www.nef123123.co.za/'));
  assert.ok(distHtml.includes('id="economy"'));
  assert.ok(distHtml.includes('id="movement"'));
  assert.ok(distHtml.includes('id="affiliates"'));

  // HTTP /data/live-trending-wire.json route responds cleanly with 200
  const snapRes = await fetch(`${baseUrl}/data/live-trending-wire.json`);
  assert.equal(snapRes.status, 200);
  const liveFileJson = await snapRes.json();
  assert.deepEqual(liveFileJson.allowedPriorities, ['critical', 'high']);
});
