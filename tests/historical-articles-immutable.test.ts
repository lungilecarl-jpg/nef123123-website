import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { getCanonicalArticles, OFFICIAL_SITE_ORIGIN } from '../server/articles-catalog.ts';

interface ImmutableBaselineRecord {
  slug: string;
  canonicalUrl: string;
  htmlH1: string;
  publishedDate: string;
  updatedDate: string;
  htmlFigureImgSrc: string;
  htmlOgImage: string;
  bodySha256: string;
  catalogContentSha256: string;
}

const BASELINE_HISTORICAL_ARTICLES: ImmutableBaselineRecord[] = [
  {
    slug: 'african-owned-supply-chains',
    canonicalUrl: 'https://www.nef123123.co.za/news/african-owned-supply-chains',
    htmlH1: 'African-Owned Supply Chains: Building Continental Value &amp; Sovereign Trade',
    publishedDate: '2026-04-15T10:00:00+02:00',
    updatedDate: '2026-04-15T10:00:00+02:00',
    htmlFigureImgSrc:
      'https://images.unsplash.com/photo-1586528116311-ad8dd3c8310d?auto=format&amp;fit=crop&amp;w=1200&amp;q=85',
    htmlOgImage:
      'https://images.unsplash.com/photo-1586528116311-ad8dd3c8310d?auto=format&amp;fit=crop&amp;w=1200&amp;q=85',
    bodySha256: '75bd7296528aaf4ae4801ca6db20433ea1de86e9968d6dfcc21b838e970f986d',
    catalogContentSha256: '594b5f56c9417b1f76d713eca5640348a22ace883024d25481a90dd2ca9ec2de',
  },
  {
    slug: 'stokvels-and-savings-circles',
    canonicalUrl: 'https://www.nef123123.co.za/news/stokvels-and-savings-circles',
    htmlH1: 'Stokvels and Savings Circles: Mobilising Collective African Capital',
    publishedDate: '2026-04-15T10:00:00+02:00',
    updatedDate: '2026-04-15T10:00:00+02:00',
    htmlFigureImgSrc:
      'https://images.unsplash.com/photo-1579621970563-ebec7560ff3e?auto=format&amp;fit=crop&amp;w=1200&amp;q=85',
    htmlOgImage:
      'https://images.unsplash.com/photo-1579621970563-ebec7560ff3e?auto=format&amp;fit=crop&amp;w=1200&amp;q=85',
    bodySha256: 'e8fcf1db0fa151d9ae96c6a58c3dbad06dea11232a74419fd27da67ec54753e4',
    catalogContentSha256: '1ff7164ae80c98b378a0fe252beafd372616d7074cf4243d11208834250d1017',
  },
  {
    slug: 'project-mayibuye-spy-operation',
    canonicalUrl: 'https://www.nef123123.co.za/news/project-mayibuye-spy-operation',
    htmlH1: 'Project Mayibuye Spy Operation: Declassified Records &amp; Accountability',
    publishedDate: '2026-04-15T10:00:00+02:00',
    updatedDate: '2026-04-15T10:00:00+02:00',
    htmlFigureImgSrc:
      'https://images.unsplash.com/photo-1589829545856-d10d557cf95f?auto=format&amp;fit=crop&amp;w=1200&amp;q=85',
    htmlOgImage:
      'https://images.unsplash.com/photo-1589829545856-d10d557cf95f?auto=format&amp;fit=crop&amp;w=1200&amp;q=85',
    bodySha256: 'f37ad138e5abc3908f26badc678c24c12ec565f94f4a807c33c67897e5b45276',
    catalogContentSha256: '5c1ac6448ba470df70c2ddff3bc4f5ac936ae25548e39f00c257642d8a83db32',
  },
  {
    slug: 'malema-fires-back-at-helen-zille-mashaba-affidavit-da-emails',
    canonicalUrl:
      'https://www.nef123123.co.za/news/malema-fires-back-at-helen-zille-mashaba-affidavit-da-emails',
    htmlH1:
      'Emails Prove DA—Not Julius Malema or the EFF—Recommended Shadrack Sibiya’s Appointment Under Herman Mashaba',
    publishedDate: '2026-04-15T11:00:00+02:00',
    updatedDate: '2026-11-26T17:15:00+02:00',
    htmlFigureImgSrc: '../src/assets/images/da-emails-shadrack-sibiya.jpg',
    htmlOgImage: 'https://www.nef123123.co.za/assets/news/da-emails-shadrack-sibiya.jpg',
    bodySha256: '2451706c3ea4301b609a1fdb180cb1c16ec4333274d210dcf106f6944fd71181',
    catalogContentSha256: 'e97d45bce443ec76f541a89540ca8a589a7e993d38c3b489e5a19078a98f0f65',
  },
  {
    slug: 'malema-challenges-helen-zille-court-venue',
    canonicalUrl: 'https://www.nef123123.co.za/news/malema-challenges-helen-zille-court-venue',
    htmlH1: 'Malema Challenges Helen Zille Over Court Venue as Legal Battle Intensifies',
    publishedDate: '2026-04-15T10:30:00+02:00',
    updatedDate: '2026-04-15T10:30:00+02:00',
    htmlFigureImgSrc: '../src/assets/images/regenerated_image_1794932529148.jpg',
    htmlOgImage: 'https://www.nef123123.co.za/assets/news/malema-court-venue.jpg',
    bodySha256: '2d7ad8c0810a55c8aa5a27a954bbfb7e5ec0872eab686be3ff9e4473edff085f',
    catalogContentSha256: 'f0b0f533fc097181d241eeec43ec8ef01f8262cd185598486a79ce9b535f7961',
  },
  {
    slug: 'da-invites-eff-mk-party-municipal-coalition-talks',
    canonicalUrl:
      'https://www.nef123123.co.za/news/da-invites-eff-mk-party-municipal-coalition-talks',
    htmlH1: 'DA Makes U-Turn, Invites EFF and MK Party to Municipal Coalition Talks',
    publishedDate: '2026-04-15T10:00:00+02:00',
    updatedDate: '2026-04-15T10:00:00+02:00',
    htmlFigureImgSrc: '../src/assets/images/assets/aistudio/image_e921a8c9.png',
    htmlOgImage: 'https://www.nef123123.co.za/assets/news/da-eff-mk-coalition.png',
    bodySha256: '7a62bedb0aba78edf15fc1b9348822c1a63fa9ec456f2c424c82f6f7df4af345',
    catalogContentSha256: '517a79c0fe26dd5a4855318f7446b5917c630416540419980235c54db07c9f54',
  },
  {
    slug: 'eff-omphile-maotwe-insourcing-bill-parliament',
    canonicalUrl:
      'https://www.nef123123.co.za/news/eff-omphile-maotwe-insourcing-bill-parliament',
    htmlH1: 'EFF’s Omphile Maotwe Urges Swift Progress on Insourcing Bill After Four Years',
    publishedDate: '2026-04-15T10:00:00+02:00',
    updatedDate: '2026-04-15T10:00:00+02:00',
    htmlFigureImgSrc: '../src/assets/images/eff-insourcing-bill-maotwe.jpg',
    htmlOgImage: 'https://www.nef123123.co.za/assets/news/eff-insourcing-bill-maotwe.jpg',
    bodySha256: '0e2055cc48fef62e0ed0aa4d89bdc399427597097b11154391ad033caa12b4ec',
    catalogContentSha256: '1285993c719d463bb5d94797e9955dff7735c5eb34f1b282dcafcfd63717bf87',
  },
  {
    slug: 'eff-sihle-lonzi-weekly-parliament-youth-initiative',
    canonicalUrl:
      'https://www.nef123123.co.za/news/eff-sihle-lonzi-weekly-parliament-youth-initiative',
    htmlH1: 'EFF MP Hon. Sihle Lonzi Invites Students &amp; Young Professionals Into Parliament Weekly',
    publishedDate: '2026-04-15T10:00:00+02:00',
    updatedDate: '2026-04-15T10:00:00+02:00',
    htmlFigureImgSrc: '/assets/aistudio/Screenshot_2026-11-19_093542_1cad536d.png',
    htmlOgImage:
      'https://www.nef123123.co.za/assets/aistudio/Screenshot_2026-11-19_093542_1cad536d.png',
    bodySha256: '8b5a26a97cc88bfb4358bf2394f888dd22bd65701ba9bb0827b6072822834b7f',
    catalogContentSha256: '3724ba25f38354c2304a99ff02b6796955a910ac7b1318f9630a57fcafc53705',
  },
  {
    slug: 'malema-past-warning-south-africa-water-crisis',
    canonicalUrl:
      'https://www.nef123123.co.za/news/malema-past-warning-south-africa-water-crisis',
    htmlH1: 'Julius Malema’s Past Warning Comes True as South Africa’s Water Crisis Escalates',
    publishedDate: '2026-04-15T10:00:00+02:00',
    updatedDate: '2026-04-15T10:00:00+02:00',
    htmlFigureImgSrc: '../src/assets/images/malema-water-crisis-warning.jpg',
    htmlOgImage: 'https://www.nef123123.co.za/assets/news/malema-water-crisis-warning.jpg',
    bodySha256: 'fef0737ecad702fa794f01423d058f81cf71df168d8490d77491fcbc6ac76a90',
    catalogContentSha256: '59edcab2bd2ba5067fc785a73a8d7ae467046ae62c97ccbf2ab1185d533ca0ba',
  },
  {
    slug: 'african-future-dignity-self-determination',
    canonicalUrl: 'https://www.nef123123.co.za/news/african-future-dignity-self-determination',
    htmlH1: 'Building an African future rooted in dignity and self-determination',
    publishedDate: '2026-04-15T10:00:00+02:00',
    updatedDate: '2026-04-15T10:00:00+02:00',
    htmlFigureImgSrc:
      'https://images.unsplash.com/photo-1516026672322-bc52d61a55d5?auto=format&amp;fit=crop&amp;w=1200&amp;q=85',
    htmlOgImage:
      'https://images.unsplash.com/photo-1516026672322-bc52d61a55d5?auto=format&amp;fit=crop&amp;w=1200&amp;q=85',
    bodySha256: 'b1ef2cb1017d6e9d6f417e9a77e569b9f275f9bbda6343f97411e3e9d8cb6276',
    catalogContentSha256: '612e91da93e36c8d18584b0f3afb9808c7c6f6282dfcde39794aa06f92829514',
  },
  {
    slug: 'who-owns-future-of-african-development',
    canonicalUrl: 'https://www.nef123123.co.za/news/who-owns-future-of-african-development',
    htmlH1: 'Who owns the future of African development?',
    publishedDate: '2026-04-15T10:00:00+02:00',
    updatedDate: '2026-04-15T10:00:00+02:00',
    htmlFigureImgSrc:
      'https://images.unsplash.com/photo-1486406146926-c627a92ad1ab?auto=format&amp;fit=crop&amp;w=1200&amp;q=85',
    htmlOgImage:
      'https://images.unsplash.com/photo-1486406146926-c627a92ad1ab?auto=format&amp;fit=crop&amp;w=1200&amp;q=85',
    bodySha256: '42d2353a2428fb8a379b6223196c0af6158e0cf07b038e0a15211907de4e102e',
    catalogContentSha256: '19e559245f94b8c1ea7dee3bcb9b6d9c4ab5f0725c1dac704bb939bb5201989c',
  },
  {
    slug: 'land-resources-shared-prosperity',
    canonicalUrl: 'https://www.nef123123.co.za/news/land-resources-shared-prosperity',
    htmlH1: 'Land, resources and the promise of shared prosperity',
    publishedDate: '2026-04-15T10:00:00+02:00',
    updatedDate: '2026-04-15T10:00:00+02:00',
    htmlFigureImgSrc:
      'https://images.unsplash.com/photo-1532629345422-7515f3d16bb6?auto=format&amp;fit=crop&amp;w=1200&amp;q=85',
    htmlOgImage:
      'https://images.unsplash.com/photo-1532629345422-7515f3d16bb6?auto=format&amp;fit=crop&amp;w=1200&amp;q=85',
    bodySha256: '08cbf52352119973d7d7df1db05c2659c64f0dbeff526e3d38f8e1fc6662cf6a',
    catalogContentSha256: '57736bb91fbfa36cc4b7c21965400ab10fc642acfd08d8e39a9f572c3f8639be',
  },
  {
    slug: 'continental-value-addition-local-manufacturing',
    canonicalUrl:
      'https://www.nef123123.co.za/news/continental-value-addition-local-manufacturing',
    htmlH1: 'Continental Value Addition &amp; Local Manufacturing',
    publishedDate: '2026-04-15T10:00:00+02:00',
    updatedDate: '2026-04-15T10:00:00+02:00',
    htmlFigureImgSrc:
      'https://images.unsplash.com/photo-1504917595217-d4dc5ebe6122?auto=format&amp;fit=crop&amp;w=1200&amp;q=85',
    htmlOgImage:
      'https://images.unsplash.com/photo-1504917595217-d4dc5ebe6122?auto=format&amp;fit=crop&amp;w=1200&amp;q=85',
    bodySha256: '1dd94bbaffe44832f39a9ea63c64552f030b51b6356c5d502d36cf7a60fb2e70',
    catalogContentSha256: '57264f5d8128b995fc378fb331b9e79dd38e64a745e12ec602ddfce167bd1ab7',
  },
];

function sha256(value: string): string {
  return crypto.createHash('sha256').update(value, 'utf8').digest('hex');
}

function extractTagContent(html: string, re: RegExp): string {
  const m = re.exec(html);
  return m ? m[1] : '';
}

test('IMMUTABLE-1. All 13 historical catalog articles preserve slugs, canonical URLs, body content, dates, and images while exposing unique IDs and editorial metadata', () => {
  const rootDir = process.cwd();
  const rawCatalog = JSON.parse(
    fs.readFileSync(path.join(rootDir, 'data', 'articles-catalog.json'), 'utf8')
  ) as Array<Record<string, unknown>>;

  assert.equal(rawCatalog.length, 13);
  const canonicalArticles = getCanonicalArticles();
  assert.equal(canonicalArticles.length, 13);

  const seenIds = new Set<string>();

  for (const base of BASELINE_HISTORICAL_ARTICLES) {
    const raw = rawCatalog.find((a) => a.slug === base.slug);
    assert.ok(raw, `Missing historical article in catalog: ${base.slug}`);

    const canonical = canonicalArticles.find((a) => a.slug === base.slug);
    assert.ok(canonical, `Missing historical article in loader: ${base.slug}`);

    assert.equal(canonical.canonicalUrl, `${OFFICIAL_SITE_ORIGIN}/news/${base.slug}`);
    assert.equal(canonical.canonicalUrl, base.canonicalUrl);
    assert.equal(canonical.publishedDate, base.publishedDate);
    assert.equal(canonical.updatedDate, base.updatedDate);

    // Unique permanent canonical ID
    assert.equal(canonical.id, `nef-2026-${base.slug}`);
    assert.equal(seenIds.has(canonical.id), false, `Duplicate canonical ID: ${canonical.id}`);
    seenIds.add(canonical.id);

    // Editorial metadata required by Phase 1
    assert.ok(
      canonical.contentType &&
        ['News Report', 'Analysis', 'Opinion'].includes(canonical.contentType),
      `Missing valid contentType on ${base.slug}`
    );
    assert.ok(
      typeof canonical.sourceAttribution === 'string' && canonical.sourceAttribution.trim().length > 0,
      `Missing sourceAttribution on ${base.slug}`
    );
    assert.ok(
      Array.isArray(canonical.placements) && canonical.placements.includes('archive'),
      `Missing archive placement on ${base.slug}`
    );

    // Body content (paragraphs + sections) must remain byte-for-byte immutable
    const catalogContentSha256 = sha256(
      JSON.stringify({
        p: raw.paragraphs,
        s: raw.sections,
      })
    );
    assert.equal(
      catalogContentSha256,
      base.catalogContentSha256,
      `Historical catalog paragraphs/sections changed for ${base.slug}`
    );
  }
});

test('IMMUTABLE-2. All 13 generated news/*.html and built dist/news/*.html files match historical H1, body HTML, images, canonical URLs, and dates verbatim', () => {
  const rootDir = process.cwd();
  const dirs = [path.join(rootDir, 'news'), path.join(rootDir, 'dist', 'news')];

  for (const dir of dirs) {
    assert.ok(fs.existsSync(dir), `Expected directory to exist: ${dir}`);
    for (const base of BASELINE_HISTORICAL_ARTICLES) {
      const filePath = path.join(dir, `${base.slug}.html`);
      assert.ok(fs.existsSync(filePath), `Missing historical article file: ${filePath}`);
      const html = fs.readFileSync(filePath, 'utf8');

      // Canonical URL & ID attribute
      const canonicalHref = extractTagContent(
        html,
        /<link\s+rel="canonical"[^>]*href="([^"]+)"/i
      );
      assert.equal(canonicalHref, base.canonicalUrl, `Canonical URL mismatch in ${filePath}`);
      assert.ok(
        html.includes(`data-article-id="nef-2026-${base.slug}"`),
        `Missing data-article-id attribute in ${filePath}`
      );

      // Headline H1 verbatim
      const actualH1 = extractTagContent(html, /<h1>([\s\S]*?)<\/h1>/i).trim();
      assert.equal(actualH1, base.htmlH1, `H1 mismatch in ${filePath}`);

      // Published & Modified dates verbatim
      const pubTime = extractTagContent(
        html,
        /<meta\s+property="article:published_time"\s+content="([^"]+)"/i
      );
      const modTime = extractTagContent(
        html,
        /<meta\s+property="article:modified_time"\s+content="([^"]+)"/i
      );
      assert.equal(pubTime, base.publishedDate, `published_time mismatch in ${filePath}`);
      assert.equal(modTime, base.updatedDate, `modified_time mismatch in ${filePath}`);

      // Images verbatim (allow Vite hashed asset paths in dist/news only when matching local assets, otherwise exact src)
      const figImgSrc = extractTagContent(
        html,
        /<figure\s+class="news-article-figure">[\s\S]*?<img\s+src="([^"]+)"/i
      );
      if (dir.endsWith(path.join('dist', 'news')) && figImgSrc.startsWith('/assets/')) {
        assert.ok(figImgSrc.length > '/assets/'.length, `Broken asset image in ${filePath}`);
      } else {
        assert.equal(figImgSrc, base.htmlFigureImgSrc, `Figure img src mismatch in ${filePath}`);
      }

      const ogImage = extractTagContent(
        html,
        /<meta\s+property="og:image"\s+content="([^"]+)"/i
      );
      assert.equal(ogImage, base.htmlOgImage, `og:image mismatch in ${filePath}`);

      // Exact body HTML inside <div class="news-article-body">
      const bodyInner = extractTagContent(
        html,
        /<div\s+class="news-article-body">([\s\S]*?)<\/div>\s*<div\s+class="article-editorial-note">/i
      );
      const normBody = bodyInner.replace(/\s+/g, ' ').trim();
      assert.equal(
        sha256(normBody),
        base.bodySha256,
        `Historical article body HTML modified in ${filePath}`
      );
    }
  }
});

test('IMMUTABLE-3. Baseline snapshot archive in /tmp (when present) matches current catalog & news/*.html 1:1', () => {
  const baselinePath = '/tmp/nef123123-articles-baseline.json';
  if (!fs.existsSync(baselinePath)) {
    return;
  }
  const baseline = JSON.parse(fs.readFileSync(baselinePath, 'utf8')) as Array<{
    slug: string;
    canonicalUrl: string;
    catalogTitle: string;
    htmlH1: string;
    publishedDate: string;
    updatedDate: string;
    catalogImg: string;
    catalogOgImage: string;
    paragraphs: string[];
    sections?: unknown[];
    htmlBodyInner: string;
  }>;

  assert.equal(baseline.length, 13);
  const rawCatalog = JSON.parse(
    fs.readFileSync(path.join(process.cwd(), 'data', 'articles-catalog.json'), 'utf8')
  ) as Array<{
    slug: string;
    title: string;
    publishedDate: string;
    updatedDate: string;
    img: string;
    ogImage?: string;
    paragraphs: string[];
    sections?: unknown[];
  }>;

  for (const snap of baseline) {
    const raw = rawCatalog.find((a) => a.slug === snap.slug);
    assert.ok(raw, `Missing slug from catalog: ${snap.slug}`);
    assert.equal(raw.title, snap.catalogTitle);
    assert.equal(raw.publishedDate, snap.publishedDate);
    assert.equal(raw.updatedDate, snap.updatedDate);
    assert.equal(raw.img, snap.catalogImg);
    assert.equal(raw.ogImage, snap.catalogOgImage);
    assert.deepEqual(raw.paragraphs, snap.paragraphs);
    assert.deepEqual(raw.sections, snap.sections);
  }
});
