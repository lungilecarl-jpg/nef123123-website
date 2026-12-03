import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  evaluateArticleForDuplicates,
  type DuplicateCandidateArticle,
} from './duplicate-prevention.ts';

export type TopicFeedKey = 'south-africa' | 'africa' | 'parliament' | 'economy';
export type WirePriorityLevel = 'critical' | 'high' | 'medium' | 'low';
export type ArticleContentType = 'News Report' | 'Analysis' | 'Opinion';

export interface TopicFeedMeta {
  key: TopicFeedKey;
  title: string;
  description: string;
  feedPath: string;
}

export interface ArticleContentSection {
  heading: string;
  paragraphs: string[];
}

export interface CanonicalNewsArticle {
  id: string;
  slug: string;
  seoTitle: string;
  metaDescription: string;
  publishedDate: string; // Full ISO-8601 with timezone offset (+02:00)
  updatedDate: string;
  contentType: ArticleContentType;
  category: string;
  topics: TopicFeedKey[];
  keywords: string[];
  title: string;
  imageUrl: string;
  imageAlt: string;
  canonicalUrl: string;
  source: string;
  sourceAttribution: string;
  placements: string[];
  paragraphs: string[];
  sections?: ArticleContentSection[];
  externalUrl?: string;
  status?: string;
  draft?: boolean;
  published?: boolean;
  deleted?: boolean;
  retracted?: boolean;
  archived?: boolean;
  unpublished?: boolean;
  deletedAt?: string;
  priority?: WirePriorityLevel;
  desk?: string;
}

interface RawCatalogArticle {
  id?: string;
  slug: string;
  seoTitle: string;
  metaDescription: string;
  publishedDate: string;
  updatedDate?: string;
  contentType?: string;
  category: string;
  topics?: TopicFeedKey[];
  keywords?: string[];
  title: string;
  img: string;
  ogImage?: string;
  alt: string;
  source: string;
  sourceAttribution?: string;
  placements?: string[];
  paragraphs?: string[];
  sections?: ArticleContentSection[];
  externalUrl?: string;
  externalLabel?: string;
  status?: string;
  draft?: boolean;
  published?: boolean;
  deleted?: boolean;
  retracted?: boolean;
  archived?: boolean;
  unpublished?: boolean;
  deletedAt?: string;
  priority?: WirePriorityLevel;
  desk?: string;
}

export const OFFICIAL_SITE_ORIGIN = (
  process.env.OFFICIAL_SITE_ORIGIN || 'https://www.nef123123.co.za'
).replace(/\/+$/, '');

export const TOPIC_FEEDS: Record<TopicFeedKey, TopicFeedMeta> = {
  'south-africa': {
    key: 'south-africa',
    title: 'NEF123123 — South Africa News',
    description:
      'South African politics, accountability, municipal governance, and national dispatches from NEF123123.',
    feedPath: '/rss/south-africa.xml',
  },
  africa: {
    key: 'africa',
    title: 'NEF123123 — Africa in Focus',
    description:
      'Continental trade, African supply chains, industrialisation, and self-determination coverage from NEF123123.',
    feedPath: '/rss/africa.xml',
  },
  parliament: {
    key: 'parliament',
    title: 'NEF123123 — Parliament & Legislation',
    description:
      'South African Parliamentary committees, legislative bills, oversight, and public accountability dispatches.',
    feedPath: '/rss/parliament.xml',
  },
  economy: {
    key: 'economy',
    title: 'NEF123123 — Navigant Economic Freedom & Economy',
    description:
      'Economic sovereignty, stokvels, local beneficiation, land stewardship, and African manufacturing analysis.',
    feedPath: '/rss/economy.xml',
  },
};

export function isValidTopicFeed(candidate: string): candidate is TopicFeedKey {
  return Object.prototype.hasOwnProperty.call(TOPIC_FEEDS, candidate);
}

function toCanonical(slug: string): string {
  return `${OFFICIAL_SITE_ORIGIN}/news/${slug}`;
}

function normalizeArticleContentType(raw?: string): ArticleContentType {
  const cleaned = String(raw || '').trim().toLowerCase();
  if (cleaned === 'analysis') return 'Analysis';
  if (cleaned === 'opinion' || cleaned === 'perspective' || cleaned === 'op-ed') return 'Opinion';
  return 'News Report';
}

function resolveCanonicalArticleId(slug: string, rawId?: string): string {
  const trimmed = String(rawId || '').trim();
  if (trimmed) return trimmed;
  return `nef-2026-${String(slug || '').trim().toLowerCase()}`;
}

function resolveAbsoluteImageUrl(imgPath: string): string {
  if (/^https?:\/\//i.test(imgPath)) {
    return imgPath;
  }
  const normalized = imgPath.startsWith('/') ? imgPath : `/${imgPath.replace(/^\.\.\//, '')}`;
  return `${OFFICIAL_SITE_ORIGIN}${normalized}`;
}

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const catalogPath = path.resolve(__dirname, '..', 'data', 'articles-catalog.json');

/**
 * Deduplicates canonical articles by normalized slug.
 * If the same slug appears more than once, keeps the entry with the most recent
 * updatedDate/publishedDate (or the later entry when timestamps tie).
 */
export function deduplicateArticlesBySlug(
  articles: CanonicalNewsArticle[]
): CanonicalNewsArticle[] {
  const bySlug = new Map<string, { article: CanonicalNewsArticle; order: number }>();
  articles.forEach((article, index) => {
    const normalizedSlug = String(article.slug || '').trim().toLowerCase();
    if (!normalizedSlug) return;
    const existing = bySlug.get(normalizedSlug);
    if (!existing) {
      bySlug.set(normalizedSlug, { article, order: index });
      return;
    }
    const prevTs = Date.parse(existing.article.updatedDate || existing.article.publishedDate) || 0;
    const nextTs = Date.parse(article.updatedDate || article.publishedDate) || 0;
    if (nextTs >= prevTs) {
      bySlug.set(normalizedSlug, { article, order: existing.order });
    }
  });
  return Array.from(bySlug.values())
    .sort((a, b) => a.order - b.order)
    .map((entry) => entry.article);
}

/**
 * Stateless canonical catalog loaded from the single version-controlled source of truth
 * (`data/articles-catalog.json`) shared with `scripts/generate-seo-pages.mjs`.
 * Guaranteed immune to ephemeral container restarts and zero modifications to Firestore.
 */
function loadCanonicalArticles(): CanonicalNewsArticle[] {
  const raw = JSON.parse(fs.readFileSync(catalogPath, 'utf8')) as RawCatalogArticle[];
  const mapped: CanonicalNewsArticle[] = raw.map((item) => ({
    id: resolveCanonicalArticleId(item.slug, item.id),
    slug: item.slug,
    seoTitle: item.seoTitle,
    metaDescription: item.metaDescription,
    publishedDate: item.publishedDate,
    updatedDate: item.updatedDate || item.publishedDate,
    contentType: normalizeArticleContentType(item.contentType),
    category: item.category,
    topics: Array.isArray(item.topics) ? item.topics : ['south-africa'],
    keywords: Array.isArray(item.keywords) ? item.keywords : [item.category],
    title: item.title,
    imageUrl: resolveAbsoluteImageUrl(item.ogImage || item.img),
    imageAlt: item.alt || item.title,
    canonicalUrl: toCanonical(item.slug),
    source: item.source,
    sourceAttribution: String(item.sourceAttribution || item.source).trim(),
    placements:
      Array.isArray(item.placements) && item.placements.length > 0
        ? Array.from(new Set(item.placements.map((p) => String(p).trim().toLowerCase()).filter(Boolean)))
        : ['archive'],
    paragraphs: Array.isArray(item.paragraphs) ? item.paragraphs : [],
    ...(Array.isArray(item.sections) && item.sections.length > 0 ? { sections: item.sections } : {}),
    ...(item.externalUrl ? { externalUrl: item.externalUrl } : {}),
    ...(item.status !== undefined ? { status: item.status } : {}),
    ...(item.draft !== undefined ? { draft: item.draft } : {}),
    ...(item.published !== undefined ? { published: item.published } : {}),
    ...(item.deleted !== undefined ? { deleted: item.deleted } : {}),
    ...(item.retracted !== undefined ? { retracted: item.retracted } : {}),
    ...(item.archived !== undefined ? { archived: item.archived } : {}),
    ...(item.unpublished !== undefined ? { unpublished: item.unpublished } : {}),
    ...(item.deletedAt !== undefined ? { deletedAt: item.deletedAt } : {}),
    ...(item.priority !== undefined ? { priority: item.priority } : {}),
    ...(item.desk !== undefined ? { desk: item.desk } : {}),
  }));
  return deduplicateArticlesBySlug(mapped);
}

let cachedCatalogMtimeMs = 0;
let cachedCatalog: CanonicalNewsArticle[] = [];

try {
  cachedCatalogMtimeMs = fs.statSync(catalogPath).mtimeMs;
} catch {
  cachedCatalogMtimeMs = 0;
}
cachedCatalog = loadCanonicalArticles();

export const CANONICAL_ARTICLES: CanonicalNewsArticle[] = cachedCatalog;

/**
 * Returns the deduplicated canonical article catalog, automatically reloading
 * if `data/articles-catalog.json` has been updated on disk.
 */
export function getCanonicalArticles(): CanonicalNewsArticle[] {
  try {
    const stat = fs.statSync(catalogPath);
    if (stat.mtimeMs !== cachedCatalogMtimeMs) {
      const fresh = loadCanonicalArticles();
      cachedCatalog = fresh;
      cachedCatalogMtimeMs = stat.mtimeMs;
    }
  } catch {
    // Keep last known valid catalog snapshot if file is temporarily unavailable
  }
  return cachedCatalog;
}

export function getArticlesByTopic(
  topic: TopicFeedKey,
  articles: CanonicalNewsArticle[] = getCanonicalArticles()
): CanonicalNewsArticle[] {
  return deduplicateArticlesBySlug(articles).filter((article) => article.topics.includes(topic));
}

/**
 * Merges bundled static canonical articles with server-verified external bridge
 * articles, excludes explicitly retracted/unpublished slugs, allows strictly newer
 * same-slug revision updates, and suppresses cross-slug duplicate content/URLs.
 */
export function mergePublishedArticles(
  bundled: CanonicalNewsArticle[],
  externalApproved: CanonicalNewsArticle[],
  removedSlugs?: Set<string>
): CanonicalNewsArticle[] {
  const excluded = new Set(
    Array.from(removedSlugs || []).map((s) => String(s || '').trim().toLowerCase())
  );
  const baseBundled = deduplicateArticlesBySlug(
    bundled.filter((article) => !excluded.has(String(article.slug || '').trim().toLowerCase()))
  );

  const merged: CanonicalNewsArticle[] = [...baseBundled];
  const filteredExternal = deduplicateArticlesBySlug(
    externalApproved.filter(
      (article) => !excluded.has(String(article.slug || '').trim().toLowerCase())
    )
  );

  for (const candidate of filteredExternal) {
    const normSlug = String(candidate.slug || '').trim().toLowerCase();
    const existingIdx = merged.findIndex(
      (item) => String(item.slug || '').trim().toLowerCase() === normSlug
    );
    if (existingIdx >= 0) {
      const prevTs = Date.parse(merged[existingIdx].updatedDate || merged[existingIdx].publishedDate) || 0;
      const nextTs = Date.parse(candidate.updatedDate || candidate.publishedDate) || 0;
      if (nextTs >= prevTs) {
        merged[existingIdx] = candidate;
      }
      continue;
    }

    const dupCheck = evaluateArticleForDuplicates(
      candidate as DuplicateCandidateArticle,
      merged as DuplicateCandidateArticle[],
      { allowSameSlugUpdate: false, recordRejection: false }
    );
    if (dupCheck.allowed) {
      merged.push(candidate);
    }
  }

  return merged;
}

