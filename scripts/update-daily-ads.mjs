import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { storePreviews, AFFILIATE_CARD_LIMIT, affiliateGrid, affiliateEdition, normalizeAffiliateProducts, affiliateSnapshotLabel, validDate } from '../live-feed-resilience.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const rootAdsPath = path.join(rootDir, 'data', 'live-trending-ads.json');
const publicAdsPath = path.join(rootDir, 'public', 'data', 'live-trending-ads.json');
const rootIndexPath = path.join(rootDir, 'index.html');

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

function decodeHtmlEntities(input) {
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

function escapeHtml(raw) {
  return String(raw || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function cleanText(raw) {
  return decodeHtmlEntities(raw)
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function trimAtWordBoundary(text, maxLen) {
  const cleaned = cleanText(text);
  if (cleaned.length <= maxLen) return cleaned;
  const sliced = cleaned.slice(0, maxLen - 1);
  const lastSpace = sliced.lastIndexOf(' ');
  const cutoff = lastSpace > Math.floor(maxLen * 0.55) ? sliced.slice(0, lastSpace) : sliced;
  return `${cutoff.replace(/[,:;|\-–—\s]+$/, '').trim()}…`;
}

export function isAllowedAmazonImageUrl(candidate) {
  const trimmed = String(candidate || '').trim();
  if (!trimmed) return false;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' && ALLOWED_AMAZON_IMAGE_HOSTS.has(parsed.hostname.toLowerCase());
  } catch {
    return false;
  }
}

function selectHighestResImage(cardBlock) {
  const dynMatch = /data-a-dynamic-image=["']([^"']+)["']/i.exec(cardBlock);
  if (dynMatch?.[1]) {
    try {
      const parsed = JSON.parse(decodeHtmlEntities(dynMatch[1]));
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

export function buildAmazonProductCopy(rawTitle, badgeLabel, badgeMessage) {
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

export function buildAffiliateProductUrl(asin, affiliateTag = AMAZON_ASSOCIATES_TAG) {
  const cleanAsin = String(asin || '').trim().toUpperCase();
  const params = new URLSearchParams({
    tag: affiliateTag,
    linkCode: 'sl2',
    language: 'en_US',
    ref_: 'as_li_ss_tl',
  });
  return `https://www.amazon.com/dp/${encodeURIComponent(cleanAsin)}?${params.toString()}`;
}

export function parseAmazonTrendingProductsHtml(html, options = {}) {
  const affiliateTag = options.affiliateTag || AMAZON_ASSOCIATES_TAG;
  const maxItems = options.maxItems ?? 12;
  const source = String(html || '');
  if (!source) return [];

  const blocks = source
    .split(/<div[^>]+class=["'][^"']*\ba-cardui\s+dcl-product\b[^"']*["']/i)
    .slice(1);
  const products = [];
  const seenAsins = new Set();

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

export function renderLiveTrendingAdsCardsHtml(items = [], maxCards = AFFILIATE_CARD_LIMIT, nowMs = Date.now()) {
  const selected = affiliateGrid(items,nowMs).slice(0,maxCards);
  return selected
    .map((item, idx) => {
      const idAttr = idx === 4 ? ' id="partnerAffiliatesCard"' : '';
      return [
        `              <a class="affiliate-ad-card"${idAttr} href="${escapeHtml(item.url)}" target="_blank" rel="noopener noreferrer sponsored" title="${escapeHtml(item.fullTitle || item.title)}" aria-label="${escapeHtml(item.label)}" data-market="${item.market}" data-live-ad-asin="${escapeHtml(item.asin)}" data-searchable>`,
        '                <div class="ad-thumb">',
        `                  <img src="${escapeHtml(item.imageUrl)}" alt="${escapeHtml(item.imageAlt || item.title)}" referrerpolicy="no-referrer" loading="lazy" decoding="async">`,
        '                </div>',
        '                <div class="ad-copy">',
        `                  <span class="ad-brand-badge">${escapeHtml(item.badge)}</span>`,
        `                  <h4>${escapeHtml(item.title)}</h4>`,
        `                  <span class="ad-offer-details"><span class="ad-offer-price">${escapeHtml(item.fallback)}</span><span class="ad-offer-discount" hidden></span><span class="ad-offer-checked" hidden></span></span>`,
        `                  <p>${escapeHtml(item.description)}</p>`,
        '                  <span class="ad-cta">View on Amazon <b>→</b></span>',
        '                </div>',
        '              </a>',
      ].join('\n');
    })
    .join('\n\n');
}

export function syncIndexHtmlLiveTrendingAds(snapshot, indexPath = rootIndexPath, nowMs = Date.now()) {
  if (!fs.existsSync(indexPath)) return false;
  if (!snapshot?.hasLatestProducts || !Array.isArray(snapshot.items) || snapshot.items.length === 0) {
    return false;
  }

  const products=affiliateEdition(snapshot.items,nowMs);
  if(products.length<7)return false;
  const html = fs.readFileSync(indexPath, 'utf8');
  let nextHtml = html.replace(/(<p id="adSnapshotMeta"[^>]*>)[^<]*(<\/p>)/,
    (_match,open,close)=>open.replace(/data-retrieved-at="[^"]*"/,'data-retrieved-at="'+escapeHtml(validDate(snapshot.updatedAt))+'"')+escapeHtml(affiliateSnapshotLabel(snapshot))+close);

  storePreviews(nowMs).forEach((item,i)=>{
    const marker=new RegExp('<!-- MARKET_'+i+'_START -->[\\s\\S]*?<!-- MARKET_'+i+'_END -->');
    nextHtml=nextHtml.replace(marker,()=>`<!-- MARKET_${i}_START -->
              <a class="market-product" href="${escapeHtml(item.url)}" target="_blank" rel="noopener noreferrer sponsored" aria-label="${escapeHtml(item.label)}">
                <span class="market-image"><img src="${escapeHtml(item.imageUrl)}" alt="" loading="lazy" referrerpolicy="no-referrer"></span>
                <strong>${escapeHtml(item.badge.split(' · ')[0])}</strong>
                <span class="market-title">${escapeHtml(item.title)}</span>
              </a>
              <!-- MARKET_${i}_END -->`);
  });
  const startMarker = '<!-- LIVE_TRENDING_ADS_START -->';
  const endMarker = '<!-- LIVE_TRENDING_ADS_END -->';
  const startIdx = nextHtml.indexOf(startMarker);
  const endIdx = nextHtml.indexOf(endMarker);
  if (startIdx !== -1 && endIdx !== -1 && endIdx > startIdx && snapshot.items.length >= 7) {
    const cardsHtml = renderLiveTrendingAdsCardsHtml(products, AFFILIATE_CARD_LIMIT, nowMs);
    nextHtml =
      nextHtml.slice(0, startIdx + startMarker.length) +
      '\n' +
      cardsHtml +
      '\n              ' +
      nextHtml.slice(endIdx);
  }

  // Also update the initial hero AD SLIDE BOARD slide in index.html to match the #1 live trending product
  const lead = products[0];
  if (lead) {
    nextHtml = nextHtml
      .replace(
        /(<a class="msn-card-media-link" id="adSlideMediaLink" href=")[^"]*(")/,
        `$1${escapeHtml(lead.url)}$2`
      )
      .replace(
        /(<img id="adSlideImg" src=")[^"]*(" alt=")[^"]*(")/,
        `$1${escapeHtml(lead.imageUrl)}$2${escapeHtml(lead.imageAlt || lead.title)}$3`
      )
      .replace(
        /(<span class="category" id="adSlideBrand">)[^<]*(<\/span>)/,
        '$1SPONSORED | AMAZON AFFILIATE$2'
      )
      .replace(
        /(<a class="story-article-link" id="adSlideTitleLink" href=")[^"]*("[^>]*>)[^<]*(<\/a>)/,
        `$1${escapeHtml(lead.url)}$2${escapeHtml(lead.title)}$3`
      )
      .replace(
        /(<p id="adSlideDesc">)[^<]*(<\/p>)/,
        `$1${escapeHtml(lead.description)}$2`
      )
      .replace(
        /(<span class="ad-slide-price[^"]*" id="adSlidePrice">)[^<]*(<\/span>)/,
        '$1Check current price &amp; deals$2'
      )
      .replace(
        /(<a class="story-video-link ad-slide-cta" id="adSlideCtaLink" href=")[^"]*("[^>]*>)[^<]*(<\/a>)/,
        (_match,open,rest,close)=>open+escapeHtml(lead.url)+rest+'View on Amazon ↗'+close
      )
      .replace(/(<span class="msn-mini-slide-badge is-ad" id="adSlideBadge">)[^<]*(<\/span>)/,'$1SPONSORED · AFFILIATE$2');
  }

  if (nextHtml !== html) {
    fs.writeFileSync(indexPath, nextHtml, 'utf8');
    return true;
  }
  return false;
}

function loadPreviousAdsSnapshot() {
  for (const candidate of [rootAdsPath, publicAdsPath]) {
    try {
      if (!fs.existsSync(candidate)) continue;
      const parsed = JSON.parse(fs.readFileSync(candidate, 'utf8'));
      if (Array.isArray(parsed?.items) && parsed.items.length > 0) {
        return parsed;
      }
    } catch {
      // Ignore corrupt snapshot
    }
  }
  return null;
}

export async function runDailyAdsUpdate(options = {}) {
  const sourceUrl = options.sourceUrl || AMAZON_TRENDING_SOURCE_URL;
  const nowMs = options.nowMs ?? Date.now();
  const timeoutMs = options.timeoutMs ?? 8000;

  let snapshot = null;

  if (options.skipNetwork !== true) {
    const parsedUrl = new URL(sourceUrl);
    if (
      parsedUrl.protocol === 'https:' &&
      ALLOWED_AMAZON_HOSTS.has(parsedUrl.hostname.toLowerCase())
    ) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);
      try {
        const res = await fetch(sourceUrl, {
          redirect: 'follow',
          headers: {
            'User-Agent':
              'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
            Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
            'Accept-Language': 'en-US,en;q=0.9',
          },
          signal: controller.signal,
        });
        if (res.ok) {
          const html = await res.text();
          const items = parseAmazonTrendingProductsHtml(html, { maxItems: 24 });
          if(normalizeAffiliateProducts(items).length>=7)snapshot = {
            sourceUrl,
            resolvedUrl: res.url || sourceUrl,
            affiliateTag: AMAZON_ASSOCIATES_TAG,
            updatedAt: new Date(nowMs).toISOString(),
            hasLatestProducts: items.length > 0,
            liveFetched: true,
            staleFallback: false,
            count: items.length,
            items,
          };
        }
      } catch {
        // Fallback to cached snapshot below
      } finally {
        clearTimeout(timer);
      }
    }
  }

  if (!snapshot) {
    const prev = loadPreviousAdsSnapshot();
    snapshot = prev
      ? { ...prev, liveFetched: false, staleFallback: true }
      : {
          sourceUrl,
          resolvedUrl: sourceUrl,
          affiliateTag: AMAZON_ASSOCIATES_TAG,
          updatedAt: new Date(nowMs).toISOString(),
          hasLatestProducts: false,
          liveFetched: false,
          staleFallback: false,
          count: 0,
          items: [],
        };
  }

  const payload = `${JSON.stringify(snapshot, null, 2)}\n`;
  fs.mkdirSync(path.dirname(rootAdsPath), { recursive: true });
  fs.mkdirSync(path.dirname(publicAdsPath), { recursive: true });
  fs.writeFileSync(rootAdsPath, payload, 'utf8');
  fs.writeFileSync(publicAdsPath, payload, 'utf8');

  if (options.syncHtml !== false && snapshot.hasLatestProducts && snapshot.items.length > 0) {
    syncIndexHtmlLiveTrendingAds(snapshot, rootIndexPath, nowMs);
  }

  return snapshot;
}

const isDirectExecution =
  process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isDirectExecution) {
  runDailyAdsUpdate()
    .then((snapshot) => {
      console.log(
        `Updated Live & Trending Amazon Ads (${snapshot.sourceUrl}): ${snapshot.count} products (hasLatestProducts=${snapshot.hasLatestProducts}).`
      );
    })
    .catch((err) => {
      console.error('[NEF123123] Daily ads update failed:', err);
      process.exit(1);
    });
}
