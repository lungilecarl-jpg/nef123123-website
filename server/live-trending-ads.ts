import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { isStrictHttpsPublicUrl } from './external-publishing-source.ts';

export const AMAZON_TRENDING_SOURCE_URL = 'https://link.amazon/B0fHX002w';
export const AMAZON_ASSOCIATES_TAG = 'nef123123-20';

const ALLOWED_AMAZON_HOSTS = new Set([
  'link.amazon',
  'www.amazon.com',
  'amazon.com',
  'amzn.to',
]);

const ALLOWED_AMAZON_IMAGE_HOSTS = new Set([
  'm.media-amazon.com',
  'images-na.ssl-images-amazon.com',
  'images-eu.ssl-images-amazon.com',
]);

export interface LiveTrendingAdProduct {
  asin: string;
  title: string;
  fullTitle: string;
  description: string;
  url: string;
  imageUrl: string;
  imageAlt: string;
  badgeLabel: string;
  badgeMessage: string;
  brandBadge: string;
  priceLabel: string;
  ctaLabel: string;
  rank: number;
}

export interface LiveTrendingAdsSnapshot {
  sourceUrl: string;
  resolvedUrl: string;
  affiliateTag: string;
  updatedAt: string;
  hasLatestProducts: boolean;
  liveFetched: boolean;
  staleFallback: boolean;
  count: number;
  items: LiveTrendingAdProduct[];
}

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.resolve(__dirname, '..');
const STATIC_ADS_SNAPSHOT_PATHS = [
  path.join(PROJECT_ROOT, 'data', 'live-trending-ads.json'),
  path.join(PROJECT_ROOT, 'public', 'data', 'live-trending-ads.json'),
];

function decodeHtmlEntities(input: string): string {
  return String(input || '')
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#x27;|&#39;|&apos;/gi, "'")
    .replace(/&#(\d+);/g, (_m, dec) => String.fromCodePoint(Number(dec) || 32))
    .replace(/&#x([0-9a-f]+);/gi, (_m, hex) => String.fromCodePoint(parseInt(hex, 16) || 32));
}

function cleanText(raw: string): string {
  return decodeHtmlEntities(raw)
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function trimAtWordBoundary(text: string, maxLen: number): string {
  const cleaned = cleanText(text);
  if (cleaned.length <= maxLen) return cleaned;
  const sliced = cleaned.slice(0, maxLen - 1);
  const lastSpace = sliced.lastIndexOf(' ');
  const cutoff = lastSpace > Math.floor(maxLen * 0.55) ? sliced.slice(0, lastSpace) : sliced;
  return `${cutoff.replace(/[,:;|\-–—\s]+$/, '').trim()}…`;
}

export function buildAmazonProductCopy(
  rawTitle: string,
  badgeLabel: string,
  badgeMessage: string
): { title: string; fullTitle: string; description: string; brandBadge: string; priceLabel: string } {
  const fullTitle = cleanText(rawTitle);
  const pipeParts = fullTitle
    .split(/\s*\|\s*/)
    .map((p) => p.trim())
    .filter(Boolean);

  const primaryPart = pipeParts[0] || fullTitle;
  const secondaryPart = pipeParts.slice(1).join(' · ');

  const title = trimAtWordBoundary(primaryPart, 68);

  let descriptionSource = '';
  if (secondaryPart) {
    descriptionSource = secondaryPart;
  } else if (fullTitle.length > primaryPart.length) {
    descriptionSource = fullTitle;
  } else {
    const dealTag = [badgeLabel, badgeMessage].filter(Boolean).join(' · ');
    descriptionSource = dealTag
      ? `${dealTag} — ${fullTitle}`
      : `Live trending Amazon deal — ${fullTitle}`;
  }
  const description = trimAtWordBoundary(descriptionSource, 136);

  const cleanDiscount = cleanText(badgeLabel).toUpperCase();
  const cleanMsg = cleanText(badgeMessage);
  const brandBadge = cleanDiscount
    ? `AMAZON · ${cleanDiscount}`
    : cleanMsg
      ? `AMAZON · ${cleanMsg.toUpperCase()}`
      : 'AMAZON · TRENDING DEAL';

  const priceParts = [cleanText(badgeLabel), cleanMsg].filter(Boolean);
  const priceLabel = priceParts.length > 0 ? priceParts.join(' · ') : 'Live Trending · Amazon';

  return {
    title,
    fullTitle,
    description,
    brandBadge,
    priceLabel,
  };
}

export function isAllowedAmazonImageUrl(candidate: string): boolean {
  const trimmed = String(candidate || '').trim();
  if (!trimmed) return false;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:') return false;
    return ALLOWED_AMAZON_IMAGE_HOSTS.has(parsed.hostname.toLowerCase());
  } catch {
    return false;
  }
}

export function isAllowedAmazonSourceUrl(
  candidate: string,
  options: { allowLocalTestFeed?: boolean } = {}
): boolean {
  try {
    const parsed = new URL(candidate);
    if (
      options.allowLocalTestFeed &&
      (parsed.protocol === 'http:' || parsed.protocol === 'https:') &&
      (parsed.hostname === '127.0.0.1' || parsed.hostname === 'localhost')
    ) {
      return true;
    }
    if (!isStrictHttpsPublicUrl(candidate)) return false;
    return ALLOWED_AMAZON_HOSTS.has(parsed.hostname.toLowerCase());
  } catch {
    return false;
  }
}

function selectHighestResImage(cardBlock: string): string | null {
  const dynMatch = /data-a-dynamic-image=["']([^"']+)["']/i.exec(cardBlock);
  if (dynMatch?.[1]) {
    try {
      const parsed = JSON.parse(decodeHtmlEntities(dynMatch[1])) as Record<string, unknown>;
      let bestUrl = '';
      let bestArea = -1;
      for (const [url, dimsRaw] of Object.entries(parsed)) {
        if (!isAllowedAmazonImageUrl(url)) continue;
        let area = 0;
        try {
          const dims = typeof dimsRaw === 'string' ? JSON.parse(dimsRaw) : dimsRaw;
          if (Array.isArray(dims) && dims.length >= 2) {
            area = Number(dims[0] || 0) * Number(dims[1] || 0);
          }
        } catch {
          area = 1;
        }
        if (area >= bestArea) {
          bestArea = area;
          bestUrl = url;
        }
      }
      if (bestUrl) return bestUrl;
    } catch {
      // Fallback to <img src>
    }
  }

  const imgSrcMatch = /<img[^>]+src=["']([^"']+)["']/i.exec(cardBlock);
  if (imgSrcMatch?.[1] && isAllowedAmazonImageUrl(imgSrcMatch[1])) {
    return decodeHtmlEntities(imgSrcMatch[1]).trim();
  }
  return null;
}

export function buildAffiliateProductUrl(
  asin: string,
  affiliateTag = AMAZON_ASSOCIATES_TAG
): string {
  const cleanAsin = String(asin || '').trim().toUpperCase();
  const params = new URLSearchParams({
    tag: affiliateTag,
    linkCode: 'sl2',
    language: 'en_US',
    ref_: 'as_li_ss_tl',
  });
  return `https://www.amazon.com/dp/${encodeURIComponent(cleanAsin)}?${params.toString()}`;
}

export function parseAmazonTrendingProductsHtml(
  html: string,
  options: { affiliateTag?: string; maxItems?: number } = {}
): LiveTrendingAdProduct[] {
  const affiliateTag = options.affiliateTag || AMAZON_ASSOCIATES_TAG;
  const maxItems = options.maxItems ?? 12;
  const source = String(html || '');
  if (!source) return [];

  const blocks = source
    .split(/<div[^>]+class=["'][^"']*\ba-cardui\s+dcl-product\b[^"']*["']/i)
    .slice(1);
  const products: LiveTrendingAdProduct[] = [];
  const seenAsins = new Set<string>();

  for (const block of blocks) {
    if (products.length >= maxItems) break;

    const asinMatch =
      /\/dp\/([A-Z0-9]{10})/i.exec(block) ||
      /[?&]pd_rd_i=([A-Z0-9]{10})/i.exec(block) ||
      /amzn1\.asin\.([A-Z0-9]{10})/i.exec(block);
    const asin = asinMatch?.[1]?.toUpperCase() || '';
    if (!asin || seenAsins.has(asin)) continue;

    const titleMatch =
      /class=["'][^"']*\bdcl-product-label\b[^"']*["'][^>]*>\s*<span[^>]*>([\s\S]*?)<\/span>/i.exec(
        block
      ) || /title=["']([^"']+)["']/i.exec(block);
    const rawTitle = titleMatch?.[1] ? cleanText(titleMatch[1]) : '';
    if (!rawTitle || rawTitle.length < 4) continue;

    const imageUrl = selectHighestResImage(block);
    if (!imageUrl) continue;

    const discountMatch =
      /class=["'][^"']*_badgeLabel_[^"']*["'][^>]*>\s*<span[^>]*>([\s\S]*?)<\/span>/i.exec(block);
    const msgMatch =
      /class=["'][^"']*_badgeMessage_[^"']*["'][^>]*>\s*<span[^>]*>([\s\S]*?)<\/span>/i.exec(block);

    const badgeLabel = cleanText(discountMatch?.[1] || '');
    const badgeMessage = cleanText(msgMatch?.[1] || '');
    const copy = buildAmazonProductCopy(rawTitle, badgeLabel, badgeMessage);

    seenAsins.add(asin);
    products.push({
      asin,
      title: copy.title,
      fullTitle: copy.fullTitle,
      description: copy.description,
      url: buildAffiliateProductUrl(asin, affiliateTag),
      imageUrl,
      imageAlt: copy.title,
      badgeLabel,
      badgeMessage,
      brandBadge: copy.brandBadge,
      priceLabel: copy.priceLabel,
      ctaLabel: 'View on Amazon',
      rank: products.length + 1,
    });
  }

  return products;
}

function loadStaticAdsSnapshot(): LiveTrendingAdsSnapshot | null {
  for (const filePath of STATIC_ADS_SNAPSHOT_PATHS) {
    try {
      if (!fs.existsSync(filePath)) continue;
      const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8')) as LiveTrendingAdsSnapshot;
      if (Array.isArray(parsed?.items) && parsed.items.length > 0) {
        return {
          ...parsed,
          hasLatestProducts: true,
          liveFetched: false,
          staleFallback: true,
        };
      }
    } catch {
      // Ignore corrupt static ads snapshot
    }
  }
  return null;
}

export class LiveTrendingAdsService {
  private cachedSnapshot: LiveTrendingAdsSnapshot | null = null;
  private cachedAtMs = 0;
  private inflightRefresh: Promise<LiveTrendingAdsSnapshot> | null = null;
  private readonly sourceUrl: string;
  private readonly affiliateTag: string;
  private readonly allowLocalTestFeed: boolean;
  private readonly fetchLiveEnabled: boolean;
  private readonly maxCacheAgeMs: number;
  private readonly timeoutMs: number;

  constructor(
    options: {
      sourceUrl?: string;
      affiliateTag?: string;
      allowLocalTestFeed?: boolean;
      fetchLiveEnabled?: boolean;
      maxCacheAgeMs?: number;
      timeoutMs?: number;
    } = {}
  ) {
    this.sourceUrl = options.sourceUrl || AMAZON_TRENDING_SOURCE_URL;
    this.affiliateTag = options.affiliateTag || AMAZON_ASSOCIATES_TAG;
    this.allowLocalTestFeed = options.allowLocalTestFeed === true;
    this.fetchLiveEnabled = options.fetchLiveEnabled !== false;
    this.maxCacheAgeMs = options.maxCacheAgeMs ?? 15 * 60 * 1000;
    this.timeoutMs = options.timeoutMs ?? 8_000;
  }

  public isCacheValid(nowMs = Date.now()): boolean {
    if (!this.cachedSnapshot) return false;
    return nowMs - this.cachedAtMs < this.maxCacheAgeMs;
  }

  public async getSnapshot(
    options: { forceRefresh?: boolean; limit?: number } = {}
  ): Promise<LiveTrendingAdsSnapshot> {
    const nowMs = Date.now();
    const base =
      !options.forceRefresh && this.isCacheValid(nowMs) && this.cachedSnapshot
        ? this.cachedSnapshot
        : await this.refreshNow(nowMs);

    const limit =
      options.limit && options.limit > 0 ? Math.min(Math.floor(options.limit), 20) : base.items.length;
    if (limit >= base.items.length) {
      return base;
    }
    const sliced = base.items.slice(0, limit);
    return {
      ...base,
      count: sliced.length,
      items: sliced,
    };
  }

  public async refreshNow(nowMs = Date.now()): Promise<LiveTrendingAdsSnapshot> {
    if (this.inflightRefresh) {
      return this.inflightRefresh;
    }

    this.inflightRefresh = (async (): Promise<LiveTrendingAdsSnapshot> => {
      if (
        !this.fetchLiveEnabled ||
        !isAllowedAmazonSourceUrl(this.sourceUrl, { allowLocalTestFeed: this.allowLocalTestFeed })
      ) {
        const staticSnap = loadStaticAdsSnapshot();
        if (staticSnap) {
          this.cachedSnapshot = staticSnap;
          this.cachedAtMs = nowMs;
          return staticSnap;
        }
        return {
          sourceUrl: this.sourceUrl,
          resolvedUrl: this.sourceUrl,
          affiliateTag: this.affiliateTag,
          updatedAt: new Date(nowMs).toISOString(),
          hasLatestProducts: false,
          liveFetched: false,
          staleFallback: false,
          count: 0,
          items: [],
        };
      }

      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), this.timeoutMs);
      try {
        const res = await fetch(this.sourceUrl, {
          redirect: 'follow',
          headers: {
            'User-Agent':
              'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
            Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
            'Accept-Language': 'en-US,en;q=0.9',
          },
          signal: controller.signal,
        });

        if (!res.ok) {
          throw new Error(`HTTP ${res.status}`);
        }

        const resolvedUrl = res.url || this.sourceUrl;
        if (
          !isAllowedAmazonSourceUrl(resolvedUrl, { allowLocalTestFeed: this.allowLocalTestFeed })
        ) {
          throw new Error(`Blocked redirect destination: ${resolvedUrl}`);
        }

        const html = await res.text();
        const items = parseAmazonTrendingProductsHtml(html, {
          affiliateTag: this.affiliateTag,
          maxItems: 12,
        });

        const snapshot: LiveTrendingAdsSnapshot = {
          sourceUrl: this.sourceUrl,
          resolvedUrl,
          affiliateTag: this.affiliateTag,
          updatedAt: new Date(nowMs).toISOString(),
          hasLatestProducts: items.length > 0,
          liveFetched: true,
          staleFallback: false,
          count: items.length,
          items,
        };
        this.cachedSnapshot = snapshot;
        this.cachedAtMs = nowMs;
        return snapshot;
      } catch {
        if (this.cachedSnapshot && this.cachedSnapshot.items.length > 0) {
          return {
            ...this.cachedSnapshot,
            liveFetched: false,
            staleFallback: true,
          };
        }
        const staticSnap = loadStaticAdsSnapshot();
        if (staticSnap) {
          this.cachedSnapshot = staticSnap;
          this.cachedAtMs = nowMs;
          return staticSnap;
        }
        return {
          sourceUrl: this.sourceUrl,
          resolvedUrl: this.sourceUrl,
          affiliateTag: this.affiliateTag,
          updatedAt: new Date(nowMs).toISOString(),
          hasLatestProducts: false,
          liveFetched: false,
          staleFallback: false,
          count: 0,
          items: [],
        };
      } finally {
        clearTimeout(timer);
      }
    })();

    try {
      return await this.inflightRefresh;
    } finally {
      this.inflightRefresh = null;
    }
  }
}
