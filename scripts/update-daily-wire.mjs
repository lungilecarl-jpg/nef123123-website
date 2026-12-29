import { placeRecallBrief, matchesNewsTopic, orderEdition, newsPublishers, saFocus, beat } from '../news-edition.js';
import { renderNewsLeads } from './homepage-news-slides.mjs';
import crypto from 'node:crypto';
import { linkedPosts, refreshPostPreviews } from './malema-posts.mjs';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { deduplicateRawArticles } from './generate-seo-pages.mjs';
import { LATEST_NEWS_PAGE_SIZE, compareNewsReports, fetchWithTimeout, wpDate } from '../live-feed-resilience.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const catalogPath = path.join(rootDir, 'data', 'articles-catalog.json');
const rootWirePath = path.join(rootDir, 'data', 'live-trending-wire.json');
const publicWirePath = path.join(rootDir, 'public', 'data', 'live-trending-wire.json');

const rootIndexPath = path.join(rootDir, 'index.html');

export const OFFICIAL_ORIGIN = 'https://www.nef123123.co.za';
export const DEFAULT_FALLBACK_WIRE_IMAGE = `${OFFICIAL_ORIGIN}/assets/news/da-emails-shadrack-sibiya.jpg`;
export const INTELLIGENCE_DESK_SOURCE = 'NEF123123 Intelligence Desk';
export const BREAKING_NEWS_WIRE_SOURCE = 'Breaking News Wire';

const brandImage = OFFICIAL_ORIGIN + '/nef123123-social-card.png';
export const DEFAULT_BREAKING_WIRE_FEEDS = [
  {id:'eff-site:wp',url:'https://effonline.org/wp-json/wp/v2/posts?per_page=10&_embed=1',
   host:'effonline.org',format:'wp-json',publisherName:newsPublishers['effonline.org'],
   category:'BREAKING NEWS WIRE | SOUTH AFRICA',requireImage:false,defaultImageUrl:brandImage},
  ...[
    ['eff-site','https://effonline.org/feed/','effonline.org','SOUTH AFRICA'],
    ['groundup','https://groundup.org.za/rss/','groundup.org.za','SOUTH AFRICA'],
    ['mg','https://mg.co.za/feed/','mg.co.za','SOUTH AFRICA'],
    ['timeslive','https://www.timeslive.co.za/rss/?publishtarget=times-live&service=politics','timeslive.co.za','NATIONAL'],
    ['sabc-politics','https://www.sabcnews.com/sabcnews/category/politics/feed/','sabcnews.com','NATIONAL'],
    ['bbc-africa','https://feeds.bbci.co.uk/news/world/africa/rss.xml','bbc.co.uk','AFRICA'],
    ['france24-africa','https://www.france24.com/en/africa/rss','france24.com','AFRICA'],
    ['bbc-world','https://feeds.bbci.co.uk/news/world/rss.xml','bbc.co.uk','WORLD'],
    ['aj-world','https://www.aljazeera.com/xml/rss/all.xml','aljazeera.com','WORLD'],
    ['france24-world','https://www.france24.com/en/rss','france24.com','WORLD'],
  ].map(([id,url,host,section])=>({id,url,host,section,format:'rss',
    publisherName:newsPublishers[host],category:'BREAKING NEWS WIRE | '+section,
    requireImage:false,defaultImageUrl:brandImage})),
  {
    id: 'citizen-south-africa',
    url: 'https://www.citizen.co.za/news/south-africa/feed/',
    format: 'rss',
    publisherName: 'The Citizen Wire',
    category: 'BREAKING NEWS WIRE | SOUTH AFRICA',
    defaultImageUrl: DEFAULT_FALLBACK_WIRE_IMAGE,
    requireImage: true,
  },
  {
    id: 'dailymaverick-sa',
    url: 'https://www.dailymaverick.co.za/dmrss/',
    format: 'rss',
    publisherName: 'Daily Maverick Wire',
    category: 'BREAKING NEWS WIRE | SOUTH AFRICA',
    defaultImageUrl: DEFAULT_FALLBACK_WIRE_IMAGE,
    requireImage: true,
  },
  {
    id: 'businesstech-sa',
    url: 'https://businesstech.co.za/news/wp-json/wp/v2/posts?per_page=10&_embed=1',
    format: 'wp-json',
    publisherName: 'BusinessTech Wire',
    category: 'BREAKING NEWS WIRE | ECONOMY & POLICY',
    defaultImageUrl: DEFAULT_FALLBACK_WIRE_IMAGE,
    requireImage: true,
  },
  {
    id: 'sabc-south-africa',
    url: 'https://www.sabcnews.com/sabcnews/category/south-africa/feed/',
    format: 'rss',
    publisherName: 'SABC News Wire',
    category: 'BREAKING NEWS WIRE | NATIONAL',
    defaultImageUrl: DEFAULT_FALLBACK_WIRE_IMAGE,
    requireImage: true,
  },
];

const CRITICAL_SIGNAL_REGEX =
  /\b(breaking|urgent|alert|critical|state of disaster|constitutional court|supreme court|impeachment|motion of no confidence|reserve bank|sarb|repo rate|sovereign debt|national grid|loadshedding|load shedding|blackout|water crisis|cholera|hospitalis|outbreak|emergency|presidential address|state security|espionage|spying|declassified|treason|bombshell|commission of inquiry|madlanga|matlanga|corruption|assassination|coup|earthquake|terror attack|mass shooting|flash floods?)\b/i;

const HIGH_SIGNAL_REGEX =
  /\b(parliament|parliamentary|cabinet|minister|treasury|budget|sars|tax|eskom|transnet|prasa|municipality|municipal|coalition|mayor|metro|tshwane|johannesburg|cape town|durban|ethekwini|gauteng|kwazulu-natal|eastern cape|limpopo|mpumalanga|free state|northern cape|north west|western cape|eff|anc|mk party|da\b|gnu|sadc|afcfta|brics|african union|high court|magistrate|court|ruling|judgment|tariff|inflation|cpi|gdp|unemployment|strike|protest|mining|beneficiation|supply chain|stokvel|bill\b|legislation|insourcing|energy|water|lenacapavir|hiv|elections?|president|ceasefire|fighting|conflict|war|floods?|landslides?|drought|rebels?|military|displaced|protests|attacks?|peace talks|sanctions|ebola|debt|economic growth|trade deal)\b/i;

const NON_PRIORITY_DEMOTE_REGEX =
  /\b(horoscope|lottery|powerball|lotto results|celebrity|gossip|recipe|review:|black friday deal|gift guide|fashion week|tv guide)\b/i;

function decodeHtmlEntities(input) {
  return String(input || '')
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&#(\d+);/g, (_m, dec) => String.fromCodePoint(Number(dec) || 32))
    .replace(/&#x([0-9a-f]+);/gi, (_m, hex) => String.fromCodePoint(parseInt(hex, 16) || 32));
}

function stripHtmlAndWhitespace(raw, maxLen = 240) {
  const decoded = decodeHtmlEntities(raw)
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (decoded.length <= maxLen) return decoded;
  return `${decoded.slice(0, maxLen - 1).trim()}…`;
}

function parseValidDate(value) {
  const raw = String(value || '').trim();
  if (!raw) return null;
  const parsed = new Date(raw);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

function formatSouthAfricaDayKey(nowMs) {
  const sast = new Date(nowMs + 2 * 60 * 60 * 1000);
  return sast.toISOString().slice(0, 10);
}

export function normalizeWirePriority(rawPriority) {
  const cleaned = String(rawPriority || '').trim().toLowerCase();
  if (cleaned === 'critical' || cleaned === 'high' || cleaned === 'medium' || cleaned === 'low') {
    return cleaned;
  }
  return null;
}

export function classifyWirePriority(input = {}) {
  const explicit =
    normalizeWirePriority(input.priority) ||
    normalizeWirePriority(input.severity) ||
    normalizeWirePriority(input.urgency);
  if (explicit) return explicit;

  const safeCategory = String(input.category || '')
    .replace(/breaking\s*news\s*wire/gi, ' ')
    .replace(/nef123123\s*intelligence\s*desk/gi, ' ');
  const combined = `${safeCategory} ${input.title || ''} ${input.summary || ''}`;
  if (NON_PRIORITY_DEMOTE_REGEX.test(combined)) return 'low';
  if (CRITICAL_SIGNAL_REGEX.test(combined)) return 'critical';
  if (matchesNewsTopic(input,'justice') || ['parliament','community'].includes(beat(input))) return 'high';
  if (HIGH_SIGNAL_REGEX.test(combined)) return 'high';
  return 'medium';
}

export function resolveWireDesk(desk, source) {
  const combined = `${desk || ''} ${source || ''}`.trim();
  if (/breaking\s*news\s*wire/i.test(combined)) return BREAKING_NEWS_WIRE_SOURCE;
  if (/intelligence\s*desk/i.test(combined) || /\bnef123123\b/i.test(combined)) {
    return INTELLIGENCE_DESK_SOURCE;
  }
  return null;
}

function sanitizePublicLink(candidate) {
  const trimmed = String(candidate || '').trim();
  if (!trimmed) return null;
  if (trimmed.startsWith('/news/')) return `${OFFICIAL_ORIGIN}${trimmed}`;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
    const host = parsed.hostname.toLowerCase();
    if (host === 'www.nef123123.co.za' || host === 'nef123123.co.za') {
      return `${OFFICIAL_ORIGIN}${parsed.pathname}${parsed.search}`;
    }
    return parsed.protocol === 'https:' ? parsed.toString() : null;
  } catch {
    return null;
  }
}

export function isVerifiedNewsImageUrl(candidate) {
  const trimmed = String(candidate || '').trim();
  if (!trimmed) return false;
  if (/\/favicon(?:-96x96)?\.(?:png|ico)(?:\?.*)?$/i.test(trimmed)) return false;
  if (/^\/assets\//i.test(trimmed) || /^\.\/assets\//i.test(trimmed)) return true;
  return /^https:\/\//i.test(trimmed);
}

function sanitizeImageUrl(candidate, fallback = DEFAULT_FALLBACK_WIRE_IMAGE) {
  const trimmed = String(candidate || '').trim();
  const resolvedFallback = isVerifiedNewsImageUrl(fallback) ? fallback : DEFAULT_FALLBACK_WIRE_IMAGE;
  if (!trimmed || /\/favicon(?:-96x96)?\.(?:png|ico)(?:\?.*)?$/i.test(trimmed)) {
    return resolvedFallback;
  }
  if (trimmed.startsWith('/')) return `${OFFICIAL_ORIGIN}${trimmed}`;
  if (trimmed.startsWith('./')) return `${OFFICIAL_ORIGIN}/${trimmed.slice(2)}`;
  if (/^https:\/\//i.test(trimmed)) return trimmed;
  return resolvedFallback;
}

function extractXmlTag(block, tagName) {
  const match = new RegExp(`<${tagName}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${tagName}>`, 'i').exec(block);
  return match ? match[1].trim() : '';
}

function extractXmlAttr(block, regex) {
  const match = regex.exec(block);
  return match ? decodeHtmlEntities(match[1].trim()) : '';
}

export function parseRssItemsToWireCandidates(xml, feed) {
  const itemMatches = [...String(xml || '').matchAll(/<item\b[^>]*>([\s\S]*?)<\/item>/gi)];
  const results = [];

  for (const match of itemMatches) {
    const block = match[1];
    const title = stripHtmlAndWhitespace(extractXmlTag(block, 'title'), 180);
    const rawLink = stripHtmlAndWhitespace(extractXmlTag(block, 'link'), 600);
    const pubDateRaw =
      extractXmlTag(block, 'pubDate') ||
      extractXmlTag(block, 'dc:date') ||
      extractXmlTag(block, 'published');
    const parsedDate = parseValidDate(pubDateRaw);
    const descRaw =
      extractXmlTag(block, 'description') ||
      extractXmlTag(block, 'content:encoded') ||
      extractXmlTag(block, 'summary');
    const summary = stripHtmlAndWhitespace(descRaw, 220);

    if (!title || !rawLink || !parsedDate) continue;
    const safeUrl = sanitizePublicLink(rawLink);
    if (!safeUrl) continue;

    const enclosureImg =
      extractXmlAttr(block, /<media:content[^>]+url=["']([^"']+)["']/i) ||
      extractXmlAttr(block, /<media:thumbnail[^>]+url=["']([^"']+)["']/i) ||
      extractXmlAttr(block, /<enclosure[^>]+url=["']([^"']+)["']/i) ||
      extractXmlAttr(block, /<img[^>]+src=["']([^"']+)["']/i);
    if (feed.requireImage === true && !isVerifiedNewsImageUrl(enclosureImg)) {
      continue;
    }
    const sourceTag = stripHtmlAndWhitespace(extractXmlTag(block, 'source'), 80);

    const priority = classifyWirePriority({ title, summary, category: feed.category });
    results.push({
      id: `${feed.id}:${safeUrl}`,
      title,
      summary: summary || `Live dispatch from ${sourceTag || feed.publisherName}.`,
      paragraphs: [summary || `Live dispatch from ${sourceTag || feed.publisherName}.`],
      url: safeUrl,
      externalUrl: safeUrl,
      publishedAt: parsedDate.toISOString(),
      updatedAt: parsedDate.toISOString(),
      imageUrl: sanitizeImageUrl(enclosureImg, feed.defaultImageUrl)
        .replace(/^(https:\/\/ichef\.bbci\.co\.uk\/ace\/standard\/)240\//, '$1800/'),
      imageAlt: title,
      category: feed.category,
      desk: BREAKING_NEWS_WIRE_SOURCE,
      source: BREAKING_NEWS_WIRE_SOURCE,
      publisherName: sourceTag || feed.publisherName,
      priority,
    });
  }
  return results;
}

export function parseWpJsonPostsToWireCandidates(rawJson, feed) {
  if (!Array.isArray(rawJson)) return [];
  const results = [];
  for (const post of rawJson) {
    if (!post || typeof post !== 'object') continue;
    const title = stripHtmlAndWhitespace(post.title?.rendered || '', 180);
    const summary = stripHtmlAndWhitespace(post.excerpt?.rendered || '', 220);
    const rawLink = String(post.link || '').trim();
    // WordPress date_gmt is UTC; date without a timezone is publisher-local (SAST).
    const parsedDate = parseValidDate(wpDate(post));

    if (!title || !rawLink || !parsedDate) continue;
    const safeUrl = sanitizePublicLink(rawLink);
    if (!safeUrl) continue;

    const mediaUrl = post._embedded?.['wp:featuredmedia']?.[0]?.source_url || '';
    if (feed.requireImage === true && !isVerifiedNewsImageUrl(mediaUrl)) {
      continue;
    }
    const priority = classifyWirePriority({ title, summary, category: feed.category });
    results.push({
      id: `${feed.id}:${safeUrl}`,
      title,
      summary: summary || `Breaking South Africa report from ${feed.publisherName}.`,
      paragraphs: [summary || `Breaking South Africa report from ${feed.publisherName}.`],
      url: safeUrl,
      externalUrl: safeUrl,
      publishedAt: parsedDate.toISOString(),
      updatedAt: parsedDate.toISOString(),
      imageUrl: sanitizeImageUrl(mediaUrl, feed.defaultImageUrl),
      imageAlt: title,
      category: feed.category,
      desk: BREAKING_NEWS_WIRE_SOURCE,
      source: BREAKING_NEWS_WIRE_SOURCE,
      publisherName: feed.publisherName,
      priority,
    });
  }
  return results;
}

function normalizeHeadlineKey(title) {
  return String(title || '')
    .normalize('NFKC')
    .toLowerCase()
    .replace(/\s*\|\s*(nef123123|sabc|timeslive|news24|ewn|iol|reuters|bbc|businesstech).*$/i, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function bodyTokensOf(item) {
  const text = `${item.title} ${item.summary} ${(item.paragraphs || []).join(' ')}`
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return text ? text.split(' ').filter((w) => w.length >= 3) : [];
}

function jaccard(tokensA, tokensB) {
  if (!tokensA.length || !tokensB.length) return 0;
  const setA = new Set(tokensA);
  const setB = new Set(tokensB);
  let inter = 0;
  for (const t of setA) {
    if (setB.has(t)) inter += 1;
  }
  const union = setA.size + setB.size - inter;
  return union === 0 ? 0 : inter / union;
}

export function canonicalCatalogToDeskCandidates(rawCatalog) {
  const cleanArticles = deduplicateRawArticles(Array.isArray(rawCatalog) ? rawCatalog : []);
  return cleanArticles.map((article) => {
    const slug = String(article.slug || '').trim().toLowerCase();
    const canonicalUrl = `${OFFICIAL_ORIGIN}/news/${slug}`;
    const priority = classifyWirePriority({
      priority: article.priority,
      title: article.title,
      summary: article.metaDescription,
      category: article.category,
    });
    const desk = resolveWireDesk(article.desk, article.source) || INTELLIGENCE_DESK_SOURCE;

    return {
      id: `desk:${slug}`,
      slug,
      title: String(article.title || '').trim(),
      summary: String(article.metaDescription || '').trim(),
      paragraphs: Array.isArray(article.paragraphs) ? article.paragraphs : [],
      url: canonicalUrl,
      canonicalUrl,
      externalUrl: article.externalUrl,
      publishedAt: article.publishedDate,
      updatedAt: article.updatedDate || article.publishedDate,
      imageUrl: sanitizeImageUrl(article.ogImage || article.imageUrl || article.img),
      imageAlt: String(article.alt || article.title || '').trim(),
      category: String(article.category || '').trim(),
      desk,
      source: article.source,
      publisherName: article.source || INTELLIGENCE_DESK_SOURCE,
      priority,
      status: article.status,
      draft: article.draft,
      published: article.published,
      deleted: article.deleted,
      retracted: article.retracted,
      archived: article.archived,
      unpublished: article.unpublished,
      deletedAt: article.deletedAt,
    };
  });
}

function computeTrendingScore(item, publishedMs, nowMs) {
  const priorityBase = item.priority === 'critical' ? 1000 : 500;
  const deskBonus = item.desk === INTELLIGENCE_DESK_SOURCE ? 45 : 30;
  const ageHours = Math.max(0, (nowMs - publishedMs) / (60 * 60 * 1000));
  const recencyBoost = Math.round(Math.max(0, 240 - Math.min(ageHours, 240)) * 1.5);
  return priorityBase + deskBonus + recencyBoost;
}

export function selectCriticalHighLiveTrendingStatic(candidates, options = {}) {
  const nowMs = options.nowMs ?? Date.now();
  const limit =
    typeof options.limit === 'number' && options.limit > 0 ? Math.min(Math.floor(options.limit), 40) : 24;

  let excludedNonPriority = 0;
  let duplicatesBlocked = 0;
  const pool = [];

  for (const raw of candidates || []) {
    if (!raw || typeof raw !== 'object') continue;
    if (
      raw.draft === true ||
      raw.published === false ||
      raw.deleted === true ||
      raw.retracted === true ||
      raw.archived === true ||
      raw.unpublished === true ||
      (typeof raw.deletedAt === 'string' && raw.deletedAt.trim() !== '')
    ) {
      continue;
    }
    const status = String(raw.status || '').trim().toLowerCase();
    if (status && status !== 'published' && status !== 'approved' && status !== 'live') {
      continue;
    }

    const desk = resolveWireDesk(raw.desk, raw.source);
    if (!desk) continue;

    const title = String(raw.title || '').trim();
    const pubDate = parseValidDate(raw.publishedAt);
    const updDate = parseValidDate(raw.updatedAt) || pubDate;
    const url = sanitizePublicLink(raw.canonicalUrl || raw.url);
    if (!title || !pubDate || !url) continue;
    if (pubDate.getTime() > nowMs + 15 * 60 * 1000) continue;

    const priority = classifyWirePriority({
      priority: raw.priority,
      severity: raw.severity,
      urgency: raw.urgency,
      title,
      summary: raw.summary,
      category: raw.category,
    });

    if (priority !== 'critical' && priority !== 'high') {
      excludedNonPriority += 1;
      continue;
    }

    const summary = String(raw.summary || '').trim() || title;
    const paragraphs =
      Array.isArray(raw.paragraphs) && raw.paragraphs.length > 0
        ? raw.paragraphs.map((p) => String(p || '').trim()).filter(Boolean)
        : [summary];

    const trendingScore = computeTrendingScore({ priority, desk }, pubDate.getTime(), nowMs);
    const extSafe = raw.externalUrl ? sanitizePublicLink(raw.externalUrl) : null;

    pool.push({
      item: {
        id: String(raw.id || url),
        slug: raw.slug ? String(raw.slug).trim().toLowerCase() : null,
        title,
        summary,
        paragraphs,
        url,
        ...(extSafe ? { externalUrl: extSafe } : {}),
        isInternalArticle: url.startsWith(`${OFFICIAL_ORIGIN}/news/`),
        publishedAt: pubDate.toISOString(),
        updatedAt: (updDate && updDate.getTime() >= pubDate.getTime() ? updDate : pubDate).toISOString(),
        imageUrl: sanitizeImageUrl(raw.imageUrl),
        imageAlt: String(raw.imageAlt || title).trim(),
        category: String(raw.category || `${desk.toUpperCase()} | ${priority.toUpperCase()}`).trim(),
        desk,
        publisherName: String(raw.publisherName || raw.source || desk).trim(),
        priority,
        trendingScore,
      },
    });
  }

  pool.sort((a, b) => compareNewsReports(a.item, b.item, nowMs));

  const deduplicated = [];
  const seenUrls = new Set();
  const seenFingerprints = new Set();
  const seenHeadlines = new Map();

  for (const entry of pool) {
    const urlKey = entry.item.url.toLowerCase().replace(/\/+$/, '');
    const extKey = entry.item.externalUrl ? entry.item.externalUrl.toLowerCase().replace(/\/+$/, '') : '';
    if (seenUrls.has(urlKey) || (extKey && seenUrls.has(extKey))) {
      duplicatesBlocked += 1;
      continue;
    }

    const bodyFp = crypto
      .createHash('sha256')
      .update(
        `${entry.item.title} ${entry.item.summary}`
          .normalize('NFKC')
          .toLowerCase()
          .replace(/[^a-z0-9\s]/g, ' ')
          .replace(/\s+/g, ' ')
          .trim(),
        'utf8'
      )
      .digest('hex');
    if (seenFingerprints.has(bodyFp)) {
      duplicatesBlocked += 1;
      continue;
    }

    const headKey = normalizeHeadlineKey(entry.item.title);
    const tokens = bodyTokensOf(entry.item);
    if (headKey && seenHeadlines.has(headKey)) {
      const prevTokens = seenHeadlines.get(headKey);
      if (jaccard(tokens, prevTokens) >= 0.45) {
        duplicatesBlocked += 1;
        continue;
      }
    }

    seenUrls.add(urlKey);
    if (extKey) seenUrls.add(extKey);
    seenFingerprints.add(bodyFp);
    if (headKey) seenHeadlines.set(headKey, tokens);
    deduplicated.push(entry.item);
  }

  if(options.balance) {
    const ordered=orderEdition(deduplicated,nowMs);
    duplicatesBlocked+=deduplicated.length-ordered.length;
    deduplicated.splice(0,deduplicated.length,...ordered);
  }
  let finalItems = deduplicated;
  if (options.balance) finalItems=deduplicated.slice(0,limit);
  else if (deduplicated.length > limit) {
    const intelItems = deduplicated.filter((i) => i.desk === INTELLIGENCE_DESK_SOURCE);
    const wireItems = deduplicated.filter((i) => i.desk === BREAKING_NEWS_WIRE_SOURCE);
    const targetPerDesk = Math.ceil(limit / 2);
    const pickedIntel = intelItems.slice(0, targetPerDesk);
    const pickedWire = wireItems.slice(0, targetPerDesk);
    const pickedIds = new Set([...pickedIntel, ...pickedWire].map((i) => i.id));
    const remainder = deduplicated.filter((i) => !pickedIds.has(i.id));
    finalItems = [...pickedIntel, ...pickedWire, ...remainder].slice(0, limit)
      .sort((a, b) => compareNewsReports(a, b, nowMs));
  } else {
    finalItems = deduplicated.slice(0, limit);
  }
  return {
    title: 'NEF123123 Live & Trending News',
    updateCadence: '5 minutes',
    timezone: 'Africa/Johannesburg',
    dayKey: formatSouthAfricaDayKey(nowMs),
    updatedAt: new Date(nowMs).toISOString(),
    allowedPriorities: ['critical', 'high'],
    sources: [INTELLIGENCE_DESK_SOURCE, BREAKING_NEWS_WIRE_SOURCE],
    counts: {
      total: finalItems.length,
      critical: finalItems.filter((i) => i.priority === 'critical').length,
      high: finalItems.filter((i) => i.priority === 'high').length,
      intelligenceDesk: finalItems.filter((i) => i.desk === INTELLIGENCE_DESK_SOURCE).length,
      breakingWire: finalItems.filter((i) => i.desk === BREAKING_NEWS_WIRE_SOURCE).length,
      excludedNonPriority,
      duplicatesBlocked,
    },
    items: finalItems,
  };
}

// Isolate each provider so a timeout, bad response or empty result cannot
// invalidate a working saved edition or hide the status of the other feeds.
export async function fetchWireFeeds(feeds = DEFAULT_BREAKING_WIRE_FEEDS, {
  timeoutMs = 8000, fetchImpl = globalThis.fetch, nowMs = Date.now()
} = {}) {
  return Promise.all(feeds.map(async feed => {
    try {
      const raw = await fetchWithTimeout(feed.url, {
        timeout: timeoutMs,
        fetchImpl,
        as: feed.format === 'wp-json' ? 'json' : 'text',
        headers: {
          Accept: feed.format === 'wp-json'
            ? 'application/json'
            : 'application/rss+xml, application/xml, text/xml;q=0.9',
          'User-Agent': 'NEF123123-DailyWireSync/1.0 (+https://www.nef123123.co.za)',
        },
      });
      const parsed = feed.format === 'wp-json'
        ? parseWpJsonPostsToWireCandidates(raw, feed)
        : parseRssItemsToWireCandidates(raw, feed);
      const items = parsed.filter(item=>{
        const url=new URL(item.url);
        const host=url.hostname.replace(/^www\./,'');
        if(!DEFAULT_BREAKING_WIRE_FEEDS.some(source=>source.id===feed.id && source.url===feed.url))return true;
        const expected=feed.host||new URL(feed.url).hostname.replace(/^www\./,'');
        if(url.username||url.password||url.port||url.pathname==='/'||
           (host!==expected && !(expected==='bbc.co.uk'&&host==='bbc.com')) ||
           Date.parse(item.publishedAt)>nowMs) return false;
        const text=item.title+' '+item.summary;
        if(feed.section==='WORLD'&&!saFocus.test(text))return false;
        if(feed.section==='AFRICA'&&!/\b(south africa|sadc|african union|trade|debt|economy|elections?|land reform|poverty|jobs|conflict|war|peace|outbreak|disaster|floods?|sanctions|rights|mining|energy|sovereignty)\b/i.test(text))return false;
        if(feed.id==='eff-site'||feed.id==='eff-site:wp'){
          if(nowMs-Date.parse(item.publishedAt)>72*3600000)return false;
          if(!/\b(statement|condemns|welcomes|calls on|demands|rejects|urges|supports|commends|congratulates)\b/i.test(item.title))return false;
          if(item.imageUrl===brandImage){
            item.imageUrl=OFFICIAL_ORIGIN+'/assets/eff-assistance-logo.png';
            item.imageAlt='Economic Freedom Fighters logo';
          }
          item.priority='high';
          item.summary='EFF statement · '+item.summary;
          item.paragraphs=[item.summary];
        } else if(feed.section==='WORLD'&&item.priority==='medium') item.priority='high';
        item.publisherName=feed.publisherName;
        if(item.imageUrl===brandImage||/\.(mp4|mp3|webm|pdf)(\?|$)/i.test(item.imageUrl)){
          item.imageUrl=brandImage;
          item.imageAlt='NEF123123 news';
        }
        return true;
      });
      const eligible = selectCriticalHighLiveTrendingStatic(items, { nowMs, limit: 40 }).items.length;
      const linkedPostIds=linkedPosts(typeof raw==='string' ? raw : JSON.stringify(raw));
      return { id: feed.id, status: eligible ? 'available' : 'no-eligible-reports', eligible, items, linkedPostIds };
    } catch {
      return { id: feed.id, status: 'unavailable', eligible: 0, items: [] };
    }
  }));
}

function previousWireItems(snapshot) {
  return (Array.isArray(snapshot?.items) ? snapshot.items : []).filter(item =>
    item?.desk === BREAKING_NEWS_WIRE_SOURCE &&
    !String(item?.id || '').startsWith('google-news-za:') &&
    isVerifiedNewsImageUrl(item?.imageUrl)
  );
}

function loadPreviousSnapshot() {
  const snapshots = [];
  for (const candidate of [rootWirePath, publicWirePath]) {
    try {
      if (!fs.existsSync(candidate)) continue;
      const parsed = JSON.parse(fs.readFileSync(candidate, 'utf8'));
      if (previousWireItems(parsed).length) snapshots.push(parsed);
    } catch {
      // Ignore corrupt prior snapshot and try its published counterpart.
    }
  }
  return snapshots.sort((a, b) => (Date.parse(b.updatedAt)||0) - (Date.parse(a.updatedAt)||0))[0] || null;
}

// Keep the last verified reports for any provider that fails or has no qualifying
// stories. A successful provider can replace its own saved results, but not those
// of the other sources. An outage never changes the last-success timestamp.
export function buildResilientWireSnapshot(intelligenceCandidates, sourceResults, previous, nowMs = Date.now(), regional = false) {

  const available = sourceResults.filter(result => result.status === 'available');
  const fresh = sourceResults.flatMap(result => result.items || []);
  const saved = previousWireItems(previous).filter(item =>
    !available.some(result => String(item.id || '').startsWith(result.id + ':'))
  );
  const snapshot = selectCriticalHighLiveTrendingStatic(
    [...intelligenceCandidates, ...fresh, ...saved],
    { nowMs, limit: regional?24:40, balance:!regional }
  );
  const previousDate = parseValidDate(previous?.updatedAt);
  const lastSuccess = available.length ? new Date(nowMs)
    : previousDate && previousDate.getTime() <= nowMs && previousWireItems(previous).length
      ? previousDate : null;
  return {
    ...snapshot,
    dayKey: lastSuccess ? formatSouthAfricaDayKey(lastSuccess.getTime()) : null,
    updatedAt: lastSuccess ? lastSuccess.toISOString() : null,
    lastAttemptedAt: new Date(nowMs).toISOString(),
    liveFetched: available.length > 0,
    staleFallback: available.length === 0 && saved.length > 0,
    partialRefresh: available.length > 0 && available.length < sourceResults.length,
    sourceStatus: sourceResults.map(({id, status, eligible}) => ({id, status, eligible})),
  };
}

function escapeHtml(raw) {
  return String(raw || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function toBrowserImageSrc(imageUrl) {
  const url = String(imageUrl || '').trim();
  if (url.startsWith(`${OFFICIAL_ORIGIN}/`)) {
    return url.slice(OFFICIAL_ORIGIN.length);
  }
  return url || '/assets/news/da-emails-shadrack-sibiya.jpg';
}

function formatCardDate(iso) {
  const d = new Date(iso || '');
  if (Number.isNaN(d.getTime())) return 'Daily Wire';
  return d.toLocaleDateString('en-ZA', {
    timeZone:'Africa/Johannesburg', day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export function pickDisplayedHomepageNews(snapshot, maxCards = LATEST_NEWS_PAGE_SIZE) {
  const items = Array.isArray(snapshot?.items) ? snapshot.items : [];
  return items.slice(0, maxCards);
}

export function renderLiveTrendingMsnCardsHtml(snapshot, maxCards = LATEST_NEWS_PAGE_SIZE) {
  const selected = pickDisplayedHomepageNews(snapshot, maxCards);
  return selected
    .map((item) => {
      const priority = item.priority === 'critical' ? 'critical' : 'high';
      const prioLabel = priority.toUpperCase();
      const deskLabel = item.desk || INTELLIGENCE_DESK_SOURCE;
      const isInternal = Boolean(item.isInternalArticle && item.slug);
      const href = isInternal ? `/news/${item.slug}` : item.url;
      const targetAttrs = isInternal || item.directBrief ? '' : ' target="_blank" rel="noopener noreferrer"';
      const imgSrc = toBrowserImageSrc(item.imageUrl);
      const imgAlt = item.imageAlt || item.title;
      const dot = deskLabel === BREAKING_NEWS_WIRE_SOURCE ? 'BW' : 'N';
      const sourceText = item.publisherName || deskLabel;
      const dateStr = formatCardDate(item.publishedAt);
      const actionText = isInternal ? 'Read Full Story' : 'Read Story';

      return [
        `        <article class="msn-card live-trending-msn-card" data-live-trending-card="true" data-priority="${escapeHtml(priority)}" data-desk="${escapeHtml(deskLabel)}"${item.slug ? ` data-slug="${escapeHtml(item.slug)}"` : ''} data-wire-id="${escapeHtml(item.id)}" data-searchable>`,
        '          <div class="msn-card-media">',
        `            <a class="msn-card-media-link" href="${escapeHtml(href)}"${targetAttrs} aria-label="${escapeHtml(item.title)}">`,
        `              <img class="msn-card-photo-top" src="${escapeHtml(imgSrc)}" alt="${escapeHtml(imgAlt)}" referrerpolicy="no-referrer" decoding="async" loading="lazy">`,
        '            </a>',
        '          </div>',
        '          <div class="story-body story-body-clickable">',
        '            <div class="msn-meta">',
        `              <span class="msn-source-dot${deskLabel === BREAKING_NEWS_WIRE_SOURCE ? ' is-wire-dot' : ''}">${escapeHtml(dot)}</span>`,
        `              <span class="category">${escapeHtml(sourceText.toUpperCase())}</span>`,
        '            </div>',
        `            <h3><a class="story-article-link" href="${escapeHtml(href)}"${targetAttrs}>${escapeHtml(item.title)}</a></h3>`,
        `            <p>${escapeHtml(item.summary)}</p>`,
        '            <div class="story-card-actions">',
        `              <a class="story-read-btn" href="${escapeHtml(href)}"${targetAttrs}>${actionText} <span>→</span></a>`,
        `              <time class="live-wire-date-tag" datetime="${escapeHtml(item.publishedAt)}">${escapeHtml(dateStr)}</time>`,
        '            </div>',
        '          </div>',
        '        </article>',
      ].join('\n');
    })
    .join('\n');
}

export function syncIndexHtmlLiveTrendingCards(snapshot, indexPath = rootIndexPath) {
  if (!fs.existsSync(indexPath)) return false;
  const html = fs.readFileSync(indexPath, 'utf8');
  const startMarker = '<!-- LIVE_TRENDING_NEWS_START -->';
  const endMarker = '<!-- LIVE_TRENDING_NEWS_END -->';
  const startIdx = html.indexOf(startMarker);
  const endIdx = html.indexOf(endMarker);
  if (startIdx === -1 || endIdx === -1 || endIdx <= startIdx) {
    return false;
  }

  // Reserve the EFF assistance and Julius Malema X resource tiles outside these markers.
  const cardsHtml = renderLiveTrendingMsnCardsHtml({ ...snapshot, items: placeRecallBrief(snapshot.items, LATEST_NEWS_PAGE_SIZE) });
  let nextHtml =
    html.slice(0, startIdx + startMarker.length) +
    '\n' +
    cardsHtml +
    '\n        ' +
    html.slice(endIdx);

  nextHtml = renderNewsLeads(nextHtml, snapshot);
  const badgeText = `Updated ${snapshot.dayKey} · ${snapshot.counts.critical} Critical · ${snapshot.counts.high} High`;
  nextHtml = nextHtml.replace(
    /(<span class="live-wire-updated" id="liveWireUpdatedBadge">)[^<]*(<\/span>)/,
    `$1${escapeHtml(badgeText)}$2`
  );

  if (nextHtml !== html) {
    fs.writeFileSync(indexPath, nextHtml, 'utf8');
    return true;
  }
  return false;
}

export function buildOfflineWireSnapshot(rawCatalog, nowMs = Date.now()) {
  const intelligenceCandidates = canonicalCatalogToDeskCandidates(rawCatalog);
  return buildResilientWireSnapshot(intelligenceCandidates, [], loadPreviousSnapshot(), nowMs);
}

export async function runDailyWireUpdate(options = {}) {
  const nowMs = options.nowMs ?? Date.now();
  const rawCatalog = JSON.parse(fs.readFileSync(catalogPath, 'utf8'));
  const intelligenceCandidates = canonicalCatalogToDeskCandidates(rawCatalog);
  const sourceResults = options.skipNetwork === true ? [] : await fetchWireFeeds(
    options.feeds || DEFAULT_BREAKING_WIRE_FEEDS,
    { timeoutMs: options.timeoutMs ?? 8000, fetchImpl: options.fetchImpl ?? globalThis.fetch, nowMs }
  );
  const snapshot = buildResilientWireSnapshot(
    intelligenceCandidates, sourceResults, loadPreviousSnapshot(), nowMs
  );
  if (!snapshot.liveFetched) {
    console.warn('No qualifying wire reports fetched; retaining the last successful wire timestamp.');
  }
  console.log('Wire source status: ' + JSON.stringify(snapshot.sourceStatus));

  const payload = `${JSON.stringify(snapshot, null, 2)}\n`;
  fs.mkdirSync(path.dirname(rootWirePath), { recursive: true });
  fs.mkdirSync(path.dirname(publicWirePath), { recursive: true });
  fs.writeFileSync(rootWirePath, payload, 'utf8');
  fs.writeFileSync(publicWirePath, payload, 'utf8');
  if (options.syncHtml !== false) {
    syncIndexHtmlLiveTrendingCards(snapshot);
    if (options.skipNetwork !== true && sourceResults.length) {
      try {
        const html = fs.readFileSync(rootIndexPath,'utf8');
        const updated = await refreshPostPreviews(html,sourceResults,{fetchImpl:options.fetchImpl,nowMs});
        if (updated !== html) fs.writeFileSync(rootIndexPath,updated,'utf8');
      } catch {
        console.warn('X post check unavailable. Keeping the saved excerpts.');
      }
    }
  }
  if (options.syncAds === true) {
    const { runDailyAdsUpdate } = await import('./update-daily-ads.mjs');
    await runDailyAdsUpdate({
      nowMs,
      skipNetwork: options.skipNetwork === true,
      syncHtml: options.syncHtml !== false,
    });
  }
  return snapshot;
}

const isDirectExecution =
  process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isDirectExecution) {
  runDailyWireUpdate({ syncAds: true })
    .then((snapshot) => {
      console.log(
        `Updated Live & Trending News daily snapshot (${snapshot.dayKey}): ${snapshot.counts.total} items (${snapshot.counts.critical} critical, ${snapshot.counts.high} high | ${snapshot.counts.intelligenceDesk} Intelligence Desk, ${snapshot.counts.breakingWire} Breaking News Wire).`
      );
    })
    .catch((err) => {
      console.error('[NEF123123] Daily wire update failed:', err);
      process.exit(1);
    });
}
