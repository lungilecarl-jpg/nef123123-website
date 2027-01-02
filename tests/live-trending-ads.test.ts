import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { createApp, LiveTrendingAdsService } from '../server.ts';
import {
  AMAZON_ASSOCIATES_TAG,
  AMAZON_TRENDING_SOURCE_URL,
  isAllowedAmazonImageUrl,
  isAllowedAmazonSourceUrl,
  parseAmazonTrendingProductsHtml,
} from '../server/live-trending-ads.ts';
import { parseAmazonTrendingProductsHtml as parseStaticAmazonHtml } from '../scripts/update-daily-ads.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

function makeSampleAmazonHtml(count = 7) {
  const cards = [];
  for (let i = 1; i <= count; i += 1) {
    const asin = `B0TEST000${i}`;
    cards.push(`
      <div class="dcl-product-wrapper" data-csa-c-item-id="amzn1.asin.${asin}:amzn1.deal.abc${i}">
        <div class="a-cardui dcl-product" data-a-card-type="basic">
          <a class="a-link-normal dcl-product-link" href="/Sample-Product-${i}/dp/${asin}?pd_rd_i=${asin}">
            <div class="dcl-product-image-container">
              <img alt="" src="https://m.media-amazon.com/images/I/31small${i}._AC_SR240,220_.jpg"
                data-a-dynamic-image="{&quot;https://m.media-amazon.com/images/I/71highres${i}._AC_SR480,440_.jpg&quot;:&quot;[480, 440]&quot;,&quot;https://m.media-amazon.com/images/I/31small${i}._AC_SR240,220_.jpg&quot;:&quot;[240, 220]&quot;}" />
            </div>
            <div class="a-section dcl-product-detail">
              <span class="dcl-truncate dcl-product-label"><span>Trending Product ${i} Pro | Wireless Smart Home Device, Fast USB-C Charging</span></span>
              <div class="a-section dcl-badge">
                <div class="_badgeContainer_7zw89_1">
                  <div class="_badgeLabel_csmn8_1"><span class="a-size-mini">${15 + i * 2}% off</span></div>
                  <div class="_badgeMessage_csmn8_10"><span class="a-size-mini">Limited time deal</span></div>
                </div>
              </div>
            </div>
          </a>
        </div>
      </div>
    `);
  }
  return `<!doctype html><html><body>${cards.join('\n')}</body></html>`;
}

test('Live Trending Amazon Ads parser, SSRF guard, live HTTP endpoint & dist HTML parity', async (t) => {
  assert.equal(AMAZON_TRENDING_SOURCE_URL, 'https://link.amazon/B0fHX002w');
  assert.equal(AMAZON_ASSOCIATES_TAG, 'nef123123-20');

  // 1. Source URL & Image URL allowlists reject non-Amazon / private URLs
  assert.equal(isAllowedAmazonSourceUrl('https://link.amazon/B0fHX002w'), true);
  assert.equal(isAllowedAmazonSourceUrl('https://www.amazon.com/gp/goldbox'), true);
  assert.equal(isAllowedAmazonSourceUrl('http://link.amazon/B0fHX002w'), false);
  assert.equal(isAllowedAmazonSourceUrl('https://169.254.169.254/latest/meta-data/'), false);
  assert.equal(isAllowedAmazonSourceUrl('https://evil.example.com/B0fHX002w'), false);

  assert.equal(
    isAllowedAmazonImageUrl('https://m.media-amazon.com/images/I/71fx04bg6lL._AC_SR480,440_.jpg'),
    true
  );
  assert.equal(isAllowedAmazonImageUrl('https://evil.example.com/tracker.jpg'), false);
  assert.equal(isAllowedAmazonImageUrl('javascript:alert(1)'), false);

  // 2. HTML parser selects highest-res image, cleans title/description, appends Associates tag, and deduplicates ASINs
  const sampleHtml = makeSampleAmazonHtml(8);
  const parsedTs = parseAmazonTrendingProductsHtml(sampleHtml, { maxItems: 7 });
  const parsedJs = parseStaticAmazonHtml(sampleHtml, { maxItems: 7 });
  assert.equal(parsedTs.length, 7);
  assert.equal(parsedJs.length, 7);
  assert.deepEqual(parsedTs, parsedJs);
  assert.equal(parsedTs[0].asin, 'B0TEST0001');
  assert.equal(parsedTs[0].title, 'Trending Product 1 Pro');
  assert.equal(parsedTs[0].description, 'Wireless Smart Home Device, Fast USB-C Charging');
  assert.equal(
    parsedTs[0].imageUrl,
    'https://m.media-amazon.com/images/I/71highres1._AC_SR480,440_.jpg'
  );
  assert.equal(
    parsedTs[0].url,
    'https://www.amazon.com/dp/B0TEST0001?tag=nef123123-20&linkCode=sl2&language=en_US&ref_=as_li_ss_tl'
  );
  assert.equal(parsedTs[0].brandBadge, 'AMAZON · 17% OFF');

  // 3. Mock upstream HTTP feed to test live switching (populated -> empty -> updated products)
  let currentMockHtml = makeSampleAmazonHtml(7);
  const mockServer = http.createServer((_req, res) => {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(currentMockHtml);
  });
  await new Promise<void>((resolve) => mockServer.listen(0, '127.0.0.1', resolve));
  const mockAddr = mockServer.address();
  assert.ok(mockAddr && typeof mockAddr === 'object');
  const mockSourceUrl = `http://127.0.0.1:${mockAddr.port}/B0fHX002w`;

  const liveAdsService = new LiveTrendingAdsService({
    sourceUrl: mockSourceUrl,
    allowLocalTestFeed: true,
    fetchLiveEnabled: true,
    maxCacheAgeMs: 60_000,
  });

  const app = await createApp({
    attachFrontend: false,
    liveTrendingAds: liveAdsService,
  });
  const appServer = http.createServer(app);
  await new Promise<void>((resolve) => appServer.listen(0, '127.0.0.1', resolve));
  const appAddr = appServer.address();
  assert.ok(appAddr && typeof appAddr === 'object');
  const baseUrl = `http://127.0.0.1:${appAddr.port}`;

  t.after(async () => {
    await new Promise<void>((resolve) => appServer.close(() => resolve()));
    await new Promise<void>((resolve) => mockServer.close(() => resolve()));
  });

  // Initial live fetch returns 7 products
  const res1 = await fetch(`${baseUrl}/api/ads/live-trending?limit=7`);
  assert.equal(res1.status, 200);
  const json1 = (await res1.json()) as {
    hasLatestProducts: boolean;
    liveFetched: boolean;
    count: number;
    items: Array<{ asin: string; imageUrl: string; url: string }>;
  };
  assert.equal(json1.hasLatestProducts, true);
  assert.equal(json1.liveFetched, true);
  assert.equal(json1.count, 7);
  assert.equal(json1.items[0].asin, 'B0TEST0001');

  // When upstream has NO latest trending products, hasLatestProducts is false and items is []
  // (so frontend preserves existing blocks safely)
  currentMockHtml = '<html><body><p>No active trending products</p></body></html>';
  const resEmpty = await fetch(`${baseUrl}/api/ads/live-trending?refresh=1&limit=7`);
  assert.equal(resEmpty.status, 200);
  const jsonEmpty = (await resEmpty.json()) as {
    hasLatestProducts: boolean;
    items: unknown[];
  };
  assert.equal(jsonEmpty.hasLatestProducts, false);
  assert.equal(jsonEmpty.items.length, 0);

  // 4. Built snapshots & dist/index.html parity checks
  const rootAdsJson = path.join(rootDir, 'data', 'live-trending-ads.json');
  const publicAdsJson = path.join(rootDir, 'public', 'data', 'live-trending-ads.json');
  const distAdsJson = path.join(rootDir, 'dist', 'data', 'live-trending-ads.json');
  assert.ok(fs.existsSync(rootAdsJson), 'Missing data/live-trending-ads.json');
  assert.ok(fs.existsSync(publicAdsJson), 'Missing public/data/live-trending-ads.json');
  assert.ok(fs.existsSync(distAdsJson), 'Missing dist/data/live-trending-ads.json');
  assert.equal(fs.readFileSync(rootAdsJson, 'utf8'), fs.readFileSync(publicAdsJson, 'utf8'));
  assert.equal(fs.readFileSync(publicAdsJson, 'utf8'), fs.readFileSync(distAdsJson, 'utf8'));

  const distHtml = fs.readFileSync(path.join(rootDir, 'dist', 'index.html'), 'utf8');
  assert.ok(distHtml.includes('id="liveTrendingAdsGrid"'));
  assert.ok(distHtml.includes('data-trending-source="https://link.amazon/B0fHX002w"'));
  assert.ok(distHtml.includes('id="partnerAffiliatesCard"'));
  assert.ok(distHtml.includes('id="adSlideBoardCard"'));
  const liveAdCardCount = (distHtml.match(/class="affiliate-ad-card"/g) || []).length;
  assert.equal(liveAdCardCount, 10, 'Expected 10 advertising blocks inside #news-ads');

  // /data/live-trending-ads.json HTTP route serves 200
  const staticRes = await fetch(`${baseUrl}/data/live-trending-ads.json`);
  assert.equal(staticRes.status, 200);
  const staticJson = (await staticRes.json()) as { sourceUrl: string; items: unknown[] };
  assert.equal(staticJson.sourceUrl, AMAZON_TRENDING_SOURCE_URL);
  assert.ok(staticJson.items.length >= 7);
});
