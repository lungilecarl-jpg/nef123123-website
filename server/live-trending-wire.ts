import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  OFFICIAL_SITE_ORIGIN,
  type CanonicalNewsArticle,
  type WirePriorityLevel,
} from './articles-catalog.ts';
import {
  evaluateArticleForDuplicates,
  type DuplicateCandidateArticle,
} from './duplicate-prevention.ts';
import { isStrictHttpsPublicUrl } from './external-publishing-source.ts';

export const INTELLIGENCE_DESK_SOURCE = 'NEF123123 Intelligence Desk' as const;
export const BREAKING_NEWS_WIRE_SOURCE = 'Breaking News Wire' as const;

export type WireDeskName =
  | typeof INTELLIGENCE_DESK_SOURCE
  | typeof BREAKING_NEWS_WIRE_SOURCE;

export type SelectedWirePriority = 'critical' | 'high';

export interface LiveWireCandidateInput {
  id?: string;
  slug?: string;
  title: string;
  summary?: string;
  paragraphs?: string[];
  url: string;
  canonicalUrl?: string;
  externalUrl?: string;
  publishedAt: string;
  updatedAt?: string;
  imageUrl?: string;
  imageAlt?: string;
  category?: string;
  desk?: string;
  source?: string;
  publisherName?: string;
  priority?: WirePriorityLevel | string;
  severity?: string;
  urgency?: string;
  trendingScore?: number;
  status?: string;
  draft?: boolean;
  published?: boolean;
  deleted?: boolean;
  retracted?: boolean;
  archived?: boolean;
  unpublished?: boolean;
  deletedAt?: string;
}

export interface LiveTrendingWireItem {
  id: string;
  slug: string | null;
  title: string;
  summary: string;
  paragraphs: string[];
  url: string;
  externalUrl?: string;
  isInternalArticle: boolean;
  publishedAt: string;
  updatedAt: string;
  imageUrl: string;
  imageAlt: string;
  category: string;
  desk: WireDeskName;
  publisherName: string;
  priority: SelectedWirePriority;
  trendingScore: number;
}

export interface LiveTrendingWireSnapshot {
  title: string;
  updateCadence: 'daily';
  timezone: 'Africa/Johannesburg';
  dayKey: string;
  updatedAt: string;
  nextDailyUpdateAt: string;
  allowedPriorities: ['critical', 'high'];
  sources: [WireDeskName, WireDeskName];
  counts: {
    total: number;
    critical: number;
    high: number;
    intelligenceDesk: number;
    breakingWire: number;
    excludedNonPriority: number;
    duplicatesBlocked: number;
  };
  items: LiveTrendingWireItem[];
}

export interface BreakingWireFeedConfig {
  id: string;
  url: string;
  format: 'rss' | 'wp-json';
  publisherName: string;
  category: string;
  defaultImageUrl: string;
  requireImage?: boolean;
}

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.resolve(__dirname, '..');
const STATIC_SNAPSHOT_PATHS = [
  path.join(PROJECT_ROOT, 'data', 'live-trending-wire.json'),
  path.join(PROJECT_ROOT, 'public', 'data', 'live-trending-wire.json'),
];

const DEFAULT_FALLBACK_WIRE_IMAGE =
  `${OFFICIAL_SITE_ORIGIN}/assets/news/da-emails-shadrack-sibiya.jpg`;

export const DEFAULT_BREAKING_WIRE_FEEDS: BreakingWireFeedConfig[] = [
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
  /\b(breaking|urgent|alert|critical|state of disaster|constitutional court|supreme court|impeachment|motion of no confidence|reserve bank|sarb|repo rate|sovereign debt|national grid|loadshedding|load shedding|blackout|water crisis|cholera|hospitalis|outbreak|emergency|presidential address|state security|espionage|spying|declassified|treason|bombshell|commission of inquiry|madlanga|matlanga|corruption|assassination)\b/i;

const HIGH_SIGNAL_REGEX =
  /\b(parliament|parliamentary|cabinet|minister|treasury|budget|sars|tax|eskom|transnet|prasa|municipality|municipal|coalition|mayor|metro|tshwane|johannesburg|cape town|durban|ethekwini|gauteng|kwazulu-natal|eastern cape|limpopo|mpumalanga|free state|northern cape|north west|western cape|eff|anc|mk party|da\b|gnu|sadc|afcfta|brics|african union|high court|magistrate|court|ruling|judgment|tariff|inflation|cpi|gdp|unemployment|strike|protest|mining|beneficiation|supply chain|stokvel|bill\b|legislation|insourcing|energy|water|lenacapavir|hiv)\b/i;

const NON_PRIORITY_DEMOTE_REGEX =
  /\b(horoscope|lottery|powerball|lotto results|celebrity|gossip|recipe|review:|black friday deal|gift guide|fashion week|tv guide)\b/i;

function decodeHtmlEntities(input: string): string {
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

function stripHtmlAndWhitespace(raw: string, maxLen = 260): string {
  const decoded = decodeHtmlEntities(raw)
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (decoded.length <= maxLen) return decoded;
  return `${decoded.slice(0, maxLen - 1).trim()}…`;
}

function parseValidDate(value: string | undefined): Date | null {
  const raw = String(value || '').trim();
  if (!raw) return null;
  const parsed = new Date(raw);
  if (Number.isNaN(parsed.getTime())) return null;
  return parsed;
}

function formatSouthAfricaDayKey(nowMs: number): string {
  // Africa/Johannesburg is UTC+02:00 year-round (zero DST)
  const sast = new Date(nowMs + 2 * 60 * 60 * 1000);
  return sast.toISOString().slice(0, 10);
}

function computeNextDailyUpdateIso(nowMs: number): string {
  // Next 06:00 SAST (04:00 UTC) scheduled refresh window
  const now = new Date(nowMs);
  const next = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), 4, 0, 0, 0)
  );
  if (next.getTime() <= nowMs) {
    next.setUTCDate(next.getUTCDate() + 1);
  }
  return next.toISOString();
}

export function normalizeWirePriority(rawPriority: unknown): WirePriorityLevel | null {
  const cleaned = String(rawPriority || '').trim().toLowerCase();
  if (cleaned === 'critical' || cleaned === 'high' || cleaned === 'medium' || cleaned === 'low') {
    return cleaned;
  }
  return null;
}

export function classifyWirePriority(input: {
  priority?: unknown;
  severity?: unknown;
  urgency?: unknown;
  title?: string;
  summary?: string;
  category?: string;
}): WirePriorityLevel {
  const explicit =
    normalizeWirePriority(input.priority) ||
    normalizeWirePriority(input.severity) ||
    normalizeWirePriority(input.urgency);
  if (explicit) {
    return explicit;
  }

  const safeCategory = String(input.category || '')
    .replace(/breaking\s*news\s*wire/gi, ' ')
    .replace(/nef123123\s*intelligence\s*desk/gi, ' ');
  const combined = `${safeCategory} ${input.title || ''} ${input.summary || ''}`;
  if (NON_PRIORITY_DEMOTE_REGEX.test(combined)) {
    return 'low';
  }
  if (CRITICAL_SIGNAL_REGEX.test(combined)) {
    return 'critical';
  }
  if (HIGH_SIGNAL_REGEX.test(combined)) {
    return 'high';
  }
  return 'medium';
}

export function resolveWireDesk(desk?: string, source?: string): WireDeskName | null {
  const combined = `${desk || ''} ${source || ''}`.trim();
  if (/breaking\s*news\s*wire/i.test(combined)) {
    return BREAKING_NEWS_WIRE_SOURCE;
  }
  if (/intelligence\s*desk/i.test(combined) || /\bnef123123\b/i.test(combined)) {
    return INTELLIGENCE_DESK_SOURCE;
  }
  return null;
}

function sanitizePublicLink(candidate: string | undefined): string | null {
  const trimmed = String(candidate || '').trim();
  if (!trimmed) return null;
  if (trimmed.startsWith('/news/')) {
    return `${OFFICIAL_SITE_ORIGIN}${trimmed}`;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
    if (parsed.hostname.toLowerCase() === 'www.nef123123.co.za') {
      return `https://www.nef123123.co.za${parsed.pathname}${parsed.search}`;
    }
    if (parsed.hostname.toLowerCase() === 'nef123123.co.za') {
      return `https://www.nef123123.co.za${parsed.pathname}${parsed.search}`;
    }
    return parsed.protocol === 'https:' ? parsed.toString() : null;
  } catch {
    return null;
  }
}

export function isVerifiedNewsImageUrl(candidate: string | undefined): boolean {
  const trimmed = String(candidate || '').trim();
  if (!trimmed) return false;
  if (/\/favicon(?:-96x96)?\.(?:png|ico)(?:\?.*)?$/i.test(trimmed)) return false;
  if (/^\/assets\//i.test(trimmed)) return true;
  return /^https:\/\//i.test(trimmed);
}

function sanitizeImageUrl(candidate: string | undefined, fallback = DEFAULT_FALLBACK_WIRE_IMAGE): string {
  const trimmed = String(candidate || '').trim();
  const resolvedFallback = isVerifiedNewsImageUrl(fallback) ? fallback : DEFAULT_FALLBACK_WIRE_IMAGE;
  if (!trimmed || /\/favicon(?:-96x96)?\.(?:png|ico)(?:\?.*)?$/i.test(trimmed)) {
    return resolvedFallback;
  }
  if (trimmed.startsWith('/')) {
    return `${OFFICIAL_SITE_ORIGIN}${trimmed}`;
  }
  if (/^https:\/\//i.test(trimmed)) {
    return trimmed;
  }
  return resolvedFallback;
}

function extractXmlTag(block: string, tagName: string): string {
  const match = new RegExp(
    `<${tagName}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${tagName}>`,
    'i'
  ).exec(block);
  return match ? match[1].trim() : '';
}

function extractXmlAttr(block: string, regex: RegExp): string {
  const match = regex.exec(block);
  return match ? decodeHtmlEntities(match[1].trim()) : '';
}

export function parseRssItemsToWireCandidates(
  xml: string,
  feed: BreakingWireFeedConfig
): LiveWireCandidateInput[] {
  const itemMatches = [...xml.matchAll(/<item\b[^>]*>([\s\S]*?)<\/item>/gi)];
  const results: LiveWireCandidateInput[] = [];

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

    const priority = classifyWirePriority({
      title,
      summary,
      category: feed.category,
    });

    results.push({
      id: `${feed.id}:${safeUrl}`,
      title,
      summary: summary || `Live dispatch from ${sourceTag || feed.publisherName}.`,
      paragraphs: [summary || `Live dispatch from ${sourceTag || feed.publisherName}.`],
      url: safeUrl,
      externalUrl: safeUrl,
      publishedAt: parsedDate.toISOString(),
      updatedAt: parsedDate.toISOString(),
      imageUrl: sanitizeImageUrl(enclosureImg, feed.defaultImageUrl),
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

export function parseWpJsonPostsToWireCandidates(
  rawJson: unknown,
  feed: BreakingWireFeedConfig
): LiveWireCandidateInput[] {
  if (!Array.isArray(rawJson)) return [];
  const results: LiveWireCandidateInput[] = [];

  for (const post of rawJson) {
    if (!post || typeof post !== 'object') continue;
    const record = post as Record<string, unknown>;
    const titleObj = record.title as { rendered?: string } | undefined;
    const excerptObj = record.excerpt as { rendered?: string } | undefined;
    const embedded = record._embedded as
      | { 'wp:featuredmedia'?: Array<{ source_url?: string }> }
      | undefined;

    const title = stripHtmlAndWhitespace(String(titleObj?.rendered || ''), 180);
    const summary = stripHtmlAndWhitespace(String(excerptObj?.rendered || ''), 220);
    const rawLink = String(record.link || '').trim();
    const dateStr = String(record.date_gmt || record.date || '').trim();
    const normalizedDateStr =
      dateStr && !/[Z+-]\d{2}:?\d{2}$/.test(dateStr) ? `${dateStr}+02:00` : dateStr;
    const parsedDate = parseValidDate(normalizedDateStr);

    if (!title || !rawLink || !parsedDate) continue;
    const safeUrl = sanitizePublicLink(rawLink);
    if (!safeUrl) continue;

    const mediaUrl = embedded?.['wp:featuredmedia']?.[0]?.source_url || '';
    if (feed.requireImage === true && !isVerifiedNewsImageUrl(mediaUrl)) {
      continue;
    }
    const priority = classifyWirePriority({
      title,
      summary,
      category: feed.category,
    });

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

export function canonicalArticlesToIntelligenceDeskCandidates(
  articles: CanonicalNewsArticle[]
): LiveWireCandidateInput[] {
  return articles.map((article) => {
    const priority = classifyWirePriority({
      priority: article.priority,
      title: article.title,
      summary: article.metaDescription,
      category: article.category,
    });
    const desk = resolveWireDesk(article.desk, article.source) || INTELLIGENCE_DESK_SOURCE;

    return {
      id: `desk:${article.slug}`,
      slug: article.slug,
      title: article.title,
      summary: article.metaDescription,
      paragraphs: article.paragraphs,
      url: article.canonicalUrl,
      canonicalUrl: article.canonicalUrl,
      externalUrl: article.externalUrl,
      publishedAt: article.publishedDate,
      updatedAt: article.updatedDate || article.publishedDate,
      imageUrl: article.imageUrl,
      imageAlt: article.imageAlt,
      category: article.category,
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

function computeTrendingScore(
  item: {
    priority: SelectedWirePriority;
    desk: WireDeskName;
    publishedMs: number;
    explicitTrendingScore?: number;
  },
  nowMs: number
): number {
  const priorityBase = item.priority === 'critical' ? 1000 : 500;
  const deskBonus = item.desk === INTELLIGENCE_DESK_SOURCE ? 45 : 30;
  const ageHours = Math.max(0, (nowMs - item.publishedMs) / (60 * 60 * 1000));
  const recencyBoost = Math.round(Math.max(0, 240 - Math.min(ageHours, 240)) * 1.5);
  const customBonus =
    typeof item.explicitTrendingScore === 'number' && Number.isFinite(item.explicitTrendingScore)
      ? Math.max(0, Math.min(200, Math.round(item.explicitTrendingScore)))
      : 0;
  return priorityBase + deskBonus + recencyBoost + customBonus;
}

export function selectCriticalHighLiveTrending(
  candidates: LiveWireCandidateInput[],
  options: {
    nowMs?: number;
    limit?: number;
    deskFilter?: 'all' | 'intelligence' | 'wire';
    priorityFilter?: 'all' | 'critical' | 'high';
  } = {}
): LiveTrendingWireSnapshot {
  const nowMs = options.nowMs ?? Date.now();
  const limit =
    typeof options.limit === 'number' && options.limit > 0 ? Math.min(Math.floor(options.limit), 40) : 16;

  let excludedNonPriority = 0;
  let duplicatesBlocked = 0;

  interface RankedInternal {
    item: LiveTrendingWireItem;
    publishedMs: number;
  }

  const eligiblePool: RankedInternal[] = [];

  for (const raw of candidates) {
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
    if (!desk) {
      continue;
    }

    const title = String(raw.title || '').trim();
    const pubDate = parseValidDate(raw.publishedAt);
    const updDate = parseValidDate(raw.updatedAt) || pubDate;
    const url = sanitizePublicLink(raw.canonicalUrl || raw.url);
    if (!title || !pubDate || !url) {
      continue;
    }
    // Reject future timestamps (>15 minutes ahead)
    if (pubDate.getTime() > nowMs + 15 * 60 * 1000) {
      continue;
    }

    const priority = classifyWirePriority({
      priority: raw.priority,
      severity: raw.severity,
      urgency: raw.urgency,
      title,
      summary: raw.summary,
      category: raw.category,
    });

    // Strict selection: ONLY critical and high!
    if (priority !== 'critical' && priority !== 'high') {
      excludedNonPriority += 1;
      continue;
    }

    const summary = String(raw.summary || '').trim() || title;
    const paragraphs =
      Array.isArray(raw.paragraphs) && raw.paragraphs.length > 0
        ? raw.paragraphs.map((p) => String(p || '').trim()).filter(Boolean)
        : [summary];

    const trendingScore = computeTrendingScore(
      {
        priority,
        desk,
        publishedMs: pubDate.getTime(),
        explicitTrendingScore: raw.trendingScore,
      },
      nowMs
    );

    eligiblePool.push({
      publishedMs: pubDate.getTime(),
      item: {
        id: String(raw.id || url),
        slug: raw.slug ? String(raw.slug).trim().toLowerCase() : null,
        title,
        summary,
        paragraphs,
        url,
        ...(raw.externalUrl && sanitizePublicLink(raw.externalUrl)
          ? { externalUrl: sanitizePublicLink(raw.externalUrl)! }
          : {}),
        isInternalArticle: url.startsWith(`${OFFICIAL_SITE_ORIGIN}/news/`),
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

  // Rank strictly: critical before high, then trendingScore desc, then newest publishedMs desc
  eligiblePool.sort((a, b) => {
    if (a.item.priority !== b.item.priority) {
      return a.item.priority === 'critical' ? -1 : 1;
    }
    if (b.item.trendingScore !== a.item.trendingScore) {
      return b.item.trendingScore - a.item.trendingScore;
    }
    return b.publishedMs - a.publishedMs;
  });

  // Deduplicate using existing 3-layer NEF123123 duplicate prevention
  const deduplicated: LiveTrendingWireItem[] = [];
  const acceptedForDupCheck: DuplicateCandidateArticle[] = [];
  const seenUrls = new Set<string>();

  for (const entry of eligiblePool) {
    const urlKey = entry.item.url.toLowerCase().replace(/\/+$/, '');
    if (seenUrls.has(urlKey)) {
      duplicatesBlocked += 1;
      continue;
    }
    const candidate: DuplicateCandidateArticle = {
      id: entry.item.id,
      slug: entry.item.slug || undefined,
      canonicalUrl: entry.item.isInternalArticle ? entry.item.url : undefined,
      externalUrl: entry.item.externalUrl || entry.item.url,
      title: entry.item.title,
      metaDescription: entry.item.summary,
      source: entry.item.desk,
      publishedDate: entry.item.publishedAt,
      updatedDate: entry.item.updatedAt,
      paragraphs: entry.item.paragraphs,
    };
    const dupCheck = evaluateArticleForDuplicates(candidate, acceptedForDupCheck, {
      allowSameSlugUpdate: false,
      recordRejection: false,
    });
    if (!dupCheck.allowed) {
      duplicatesBlocked += 1;
      continue;
    }

    seenUrls.add(urlKey);
    acceptedForDupCheck.push(candidate);
    deduplicated.push(entry.item);
  }

  const filteredPool = deduplicated
    .filter((item) => {
      if (options.deskFilter === 'intelligence') return item.desk === INTELLIGENCE_DESK_SOURCE;
      if (options.deskFilter === 'wire') return item.desk === BREAKING_NEWS_WIRE_SOURCE;
      return true;
    })
    .filter((item) => {
      if (options.priorityFilter === 'critical') return item.priority === 'critical';
      if (options.priorityFilter === 'high') return item.priority === 'high';
      return true;
    });

  let filtered: LiveTrendingWireItem[];
  if ((!options.deskFilter || options.deskFilter === 'all') && filteredPool.length > limit) {
    const intelItems = filteredPool.filter((i) => i.desk === INTELLIGENCE_DESK_SOURCE);
    const wireItems = filteredPool.filter((i) => i.desk === BREAKING_NEWS_WIRE_SOURCE);
    const targetPerDesk = Math.ceil(limit / 2);
    const pickedIntel = intelItems.slice(0, targetPerDesk);
    const pickedWire = wireItems.slice(0, targetPerDesk);
    const pickedIds = new Set([...pickedIntel, ...pickedWire].map((i) => i.id));
    const remainder = filteredPool.filter((i) => !pickedIds.has(i.id));
    filtered = [...pickedIntel, ...pickedWire, ...remainder].slice(0, limit).sort((a, b) => {
      if (a.priority !== b.priority) return a.priority === 'critical' ? -1 : 1;
      if (b.trendingScore !== a.trendingScore) return b.trendingScore - a.trendingScore;
      return Date.parse(b.publishedAt) - Date.parse(a.publishedAt);
    });
  } else {
    filtered = filteredPool.slice(0, limit);
  }

  return {
    title: 'NEF123123 Live & Trending News',
    updateCadence: 'daily',
    timezone: 'Africa/Johannesburg',
    dayKey: formatSouthAfricaDayKey(nowMs),
    updatedAt: new Date(nowMs).toISOString(),
    nextDailyUpdateAt: computeNextDailyUpdateIso(nowMs),
    allowedPriorities: ['critical', 'high'],
    sources: [INTELLIGENCE_DESK_SOURCE, BREAKING_NEWS_WIRE_SOURCE],
    counts: {
      total: filtered.length,
      critical: filtered.filter((item) => item.priority === 'critical').length,
      high: filtered.filter((item) => item.priority === 'high').length,
      intelligenceDesk: filtered.filter((item) => item.desk === INTELLIGENCE_DESK_SOURCE).length,
      breakingWire: filtered.filter((item) => item.desk === BREAKING_NEWS_WIRE_SOURCE).length,
      excludedNonPriority,
      duplicatesBlocked,
    },
    items: filtered,
  };
}

function loadCachedStaticWireItems(): LiveWireCandidateInput[] {
  for (const filePath of STATIC_SNAPSHOT_PATHS) {
    try {
      if (!fs.existsSync(filePath)) continue;
      const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8')) as {
        items?: LiveWireCandidateInput[];
      };
      if (Array.isArray(parsed?.items)) {
        return parsed.items.filter(
          (item) =>
            !String(item?.id || '').startsWith('google-news-za:') &&
            isVerifiedNewsImageUrl(item?.imageUrl)
        );
      }
    } catch {
      // Ignore corrupt cache snapshot and try next candidate
    }
  }
  return [];
}

export async function fetchBreakingNewsWireCandidates(
  feeds: BreakingWireFeedConfig[] = DEFAULT_BREAKING_WIRE_FEEDS,
  options: { timeoutMs?: number; allowLocalTestFeed?: boolean } = {}
): Promise<LiveWireCandidateInput[]> {
  const timeoutMs = options.timeoutMs ?? 6_000;
  const results = await Promise.allSettled(
    feeds.map(async (feed) => {
      const parsed = new URL(feed.url);
      const isLocal = parsed.hostname === '127.0.0.1' || parsed.hostname === 'localhost';
      if (!isLocal && !isStrictHttpsPublicUrl(feed.url)) {
        return [] as LiveWireCandidateInput[];
      }
      if (isLocal && !options.allowLocalTestFeed) {
        return [] as LiveWireCandidateInput[];
      }

      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);
      try {
        const res = await fetch(feed.url, {
          headers: {
            Accept:
              feed.format === 'wp-json'
                ? 'application/json'
                : 'application/rss+xml, application/xml, text/xml;q=0.9',
            'User-Agent': 'NEF123123-BreakingWire/1.0 (+https://www.nef123123.co.za)',
          },
          signal: controller.signal,
        });
        if (!res.ok) return [] as LiveWireCandidateInput[];
        if (feed.format === 'wp-json') {
          const json = (await res.json()) as unknown;
          return parseWpJsonPostsToWireCandidates(json, feed);
        }
        const xml = await res.text();
        return parseRssItemsToWireCandidates(xml, feed);
      } finally {
        clearTimeout(timer);
      }
    })
  );

  const collected: LiveWireCandidateInput[] = [];
  for (const res of results) {
    if (res.status === 'fulfilled') {
      collected.push(...res.value);
    }
  }
  return collected;
}

export class LiveTrendingWireService {
  private cachedSnapshot: LiveTrendingWireSnapshot | null = null;
  private cachedAtMs = 0;
  private inflightRefresh: Promise<LiveTrendingWireSnapshot> | null = null;
  private readonly getArticlesProvider: () => CanonicalNewsArticle[];
  private readonly feeds: BreakingWireFeedConfig[];
  private readonly allowLocalTestFeed: boolean;
  private readonly fetchWireEnabled: boolean;
  private readonly maxCacheAgeMs: number;

  constructor(options: {
    getArticlesProvider: () => CanonicalNewsArticle[];
    feeds?: BreakingWireFeedConfig[];
    allowLocalTestFeed?: boolean;
    fetchWireEnabled?: boolean;
    maxCacheAgeMs?: number;
  }) {
    this.getArticlesProvider = options.getArticlesProvider;
    this.feeds = options.feeds || DEFAULT_BREAKING_WIRE_FEEDS;
    this.allowLocalTestFeed = options.allowLocalTestFeed === true;
    this.fetchWireEnabled = options.fetchWireEnabled !== false;
    this.maxCacheAgeMs = options.maxCacheAgeMs ?? 6 * 60 * 60 * 1000;
  }

  public isCacheValid(nowMs = Date.now()): boolean {
    if (!this.cachedSnapshot) return false;
    const currentDayKey = formatSouthAfricaDayKey(nowMs);
    if (this.cachedSnapshot.dayKey !== currentDayKey) return false;
    return nowMs - this.cachedAtMs < this.maxCacheAgeMs;
  }

  public async getSnapshot(options: {
    forceRefresh?: boolean;
    deskFilter?: 'all' | 'intelligence' | 'wire';
    priorityFilter?: 'all' | 'critical' | 'high';
    limit?: number;
  } = {}): Promise<LiveTrendingWireSnapshot> {
    const nowMs = Date.now();
    if (!options.forceRefresh && this.isCacheValid(nowMs) && this.cachedSnapshot) {
      return this.applyFilters(this.cachedSnapshot, options);
    }

    const base = await this.refreshNow(nowMs);
    return this.applyFilters(base, options);
  }

  private applyFilters(
    snapshot: LiveTrendingWireSnapshot,
    options: {
      deskFilter?: 'all' | 'intelligence' | 'wire';
      priorityFilter?: 'all' | 'critical' | 'high';
      limit?: number;
    }
  ): LiveTrendingWireSnapshot {
    if (!options.deskFilter && !options.priorityFilter && !options.limit) {
      return snapshot;
    }
    const filtered = snapshot.items
      .filter((item) => {
        if (options.deskFilter === 'intelligence') return item.desk === INTELLIGENCE_DESK_SOURCE;
        if (options.deskFilter === 'wire') return item.desk === BREAKING_NEWS_WIRE_SOURCE;
        return true;
      })
      .filter((item) => {
        if (options.priorityFilter === 'critical') return item.priority === 'critical';
        if (options.priorityFilter === 'high') return item.priority === 'high';
        return true;
      })
      .slice(0, options.limit && options.limit > 0 ? Math.min(options.limit, 40) : snapshot.items.length);

    return {
      ...snapshot,
      counts: {
        ...snapshot.counts,
        total: filtered.length,
        critical: filtered.filter((i) => i.priority === 'critical').length,
        high: filtered.filter((i) => i.priority === 'high').length,
        intelligenceDesk: filtered.filter((i) => i.desk === INTELLIGENCE_DESK_SOURCE).length,
        breakingWire: filtered.filter((i) => i.desk === BREAKING_NEWS_WIRE_SOURCE).length,
      },
      items: filtered,
    };
  }

  public async refreshNow(nowMs = Date.now()): Promise<LiveTrendingWireSnapshot> {
    if (this.inflightRefresh) {
      return this.inflightRefresh;
    }

    this.inflightRefresh = (async () => {
      const intelligenceCandidates = canonicalArticlesToIntelligenceDeskCandidates(
        this.getArticlesProvider()
      );
      const wireCandidates = this.fetchWireEnabled
        ? await fetchBreakingNewsWireCandidates(this.feeds, {
            allowLocalTestFeed: this.allowLocalTestFeed,
          })
        : [];
      const cachedStatic = wireCandidates.length === 0 ? loadCachedStaticWireItems() : [];

      const snapshot = selectCriticalHighLiveTrending(
        [...intelligenceCandidates, ...wireCandidates, ...cachedStatic],
        { nowMs, limit: 24 }
      );
      this.cachedSnapshot = snapshot;
      this.cachedAtMs = nowMs;
      return snapshot;
    })();

    try {
      return await this.inflightRefresh;
    } finally {
      this.inflightRefresh = null;
    }
  }
}
