import { storyShareHtml } from '../story-sharing.js';
import { execFileSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const newsDir = path.join(rootDir, 'news');
const publicDir = path.join(rootDir, 'public');
const catalogPath = path.join(rootDir, 'data', 'articles-catalog.json');

const OFFICIAL_ORIGIN = 'https://www.nef123123.co.za';

function normalizeExternalUrlKey(rawUrl) {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed);
    const host = parsed.hostname.toLowerCase().replace(/^www\./, '');
    const pathname = parsed.pathname.replace(/\/+$/, '').toLowerCase();
    const kept = [];
    parsed.searchParams.forEach((v, k) => {
      const lk = k.toLowerCase();
      if (lk.startsWith('utm_') || ['fbclid', 'gclid', 'ref', 'source', 'si', 'igshid'].includes(lk)) return;
      kept.push([lk, v.trim()]);
    });
    kept.sort((a, b) => a[0].localeCompare(b[0]));
    const qs = kept.length ? `?${kept.map(([k, v]) => `${k}=${v}`).join('&')}` : '';
    return `https://${host}${pathname}${qs}`;
  } catch {
    return trimmed.toLowerCase().replace(/\/+$/, '');
  }
}

function computeBodyFingerprintKey(article) {
  const parts = [
    ...(Array.isArray(article.paragraphs) ? article.paragraphs : []),
    ...((Array.isArray(article.sections) ? article.sections : []).flatMap((s) =>
      Array.isArray(s?.paragraphs) ? s.paragraphs : []
    )),
  ];
  const normalized = parts
    .join(' ')
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const words = normalized ? normalized.split(' ').filter((w) => w.length >= 2) : [];
  if (words.length < 12) return '';
  return crypto.createHash('sha256').update(normalized, 'utf8').digest('hex');
}

const ISO_DATE_RE =
  /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2}):(\d{2}):(\d{2})(?:\.\d+)?(Z|[+-]\d{2}:\d{2}))?$/;
const ALLOWED_PUBLISHED_STATUSES = new Set(['published', 'approved']);

function parseValidIsoDate(value) {
  const trimmed = String(value || '').trim();
  const match = ISO_DATE_RE.exec(trimmed);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (year < 2000 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) return null;
  const check = new Date(Date.UTC(year, month - 1, day));
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day
  ) {
    return null;
  }
  const parsed = new Date(trimmed);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

function isPublishedRawArticle(article) {
  if (!article || typeof article !== 'object') return false;
  if (
    article.draft === true ||
    article.published === false ||
    article.deleted === true ||
    article.retracted === true ||
    article.archived === true ||
    article.unpublished === true
  ) {
    return false;
  }
  if (typeof article.deletedAt === 'string' && article.deletedAt.trim() !== '') {
    return false;
  }
  if (article.status !== undefined && String(article.status).trim() !== '') {
    if (!ALLOWED_PUBLISHED_STATUSES.has(String(article.status).trim().toLowerCase())) return false;
  }
  const slug = String(article.slug || '').trim().toLowerCase();
  if (!slug || !/^[a-z0-9-]+$/.test(slug)) return false;
  if (!String(article.title || '').trim()) return false;
  if (!parseValidIsoDate(article.publishedDate)) return false;

  const rawCanonical = String(article.canonicalUrl || '').trim();
  if (rawCanonical) {
    try {
      const officialHost = new URL(OFFICIAL_ORIGIN).hostname.toLowerCase();
      const apexHost = officialHost.replace(/^www\./, '');
      const parsed = new URL(rawCanonical);
      const host = parsed.hostname.toLowerCase();
      if (host !== officialHost && host !== apexHost) return false;
      const cleanPath = parsed.pathname.replace(/\.html$/i, '').replace(/\/+$/, '').toLowerCase();
      if (cleanPath !== `/news/${slug}`) return false;
    } catch {
      return false;
    }
  }
  return true;
}

function normalizeHeadlineFingerprint(title) {
  return String(title || '')
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[\u2018\u2019\u201A\u201B]/g, "'")
    .replace(/[\u201C\u201D\u201E\u201F]/g, '"')
    .replace(/[\u2013\u2014]/g, ' ')
    .replace(/\s*\|\s*(nef123123|sabc|timeslive|news24|ewn|iol|reuters|bbc|espn|businesstech).*$/i, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function getBodyWordTokens(article) {
  const parts = [
    ...(Array.isArray(article.paragraphs) ? article.paragraphs : []),
    ...((Array.isArray(article.sections) ? article.sections : []).flatMap((s) =>
      Array.isArray(s?.paragraphs) ? s.paragraphs : []
    )),
  ];
  const text = parts
    .join(' ')
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return text ? text.split(' ').filter((w) => w.length >= 3) : [];
}

function jaccardSimilarity(tokensA, tokensB) {
  if (tokensA.length === 0 || tokensB.length === 0) return 0;
  const setA = new Set(tokensA);
  const setB = new Set(tokensB);
  let intersection = 0;
  for (const token of setA) {
    if (setB.has(token)) intersection += 1;
  }
  const union = setA.size + setB.size - intersection;
  return union === 0 ? 0 : intersection / union;
}

function computeNovelRatio(tokensA, tokensB) {
  const setB = new Set(tokensB);
  const distinct = Array.from(new Set(tokensA.filter((w) => w.length >= 4 || /^\d+$/.test(w))));
  if (distinct.length === 0) return 1;
  let novel = 0;
  for (const tok of distinct) {
    if (!setB.has(tok)) novel += 1;
  }
  return novel / distinct.length;
}

export function deduplicateRawArticles(list) {
  const bySlug = new Map();
  list.forEach((article, index) => {
    if (!isPublishedRawArticle(article)) return;
    const normalized = String(article.slug || '').trim().toLowerCase();
    const existing = bySlug.get(normalized);
    if (!existing) {
      bySlug.set(normalized, { article, order: index });
      return;
    }
    const prevTs = Date.parse(existing.article.updatedDate || existing.article.publishedDate) || 0;
    const nextTs = Date.parse(article.updatedDate || article.publishedDate) || 0;
    if (nextTs >= prevTs) {
      bySlug.set(normalized, { article, order: existing.order });
    }
  });

  const slugDeduped = Array.from(bySlug.values())
    .sort((a, b) => a.order - b.order)
    .map((entry) => entry.article);

  const seenCanonicalUrls = new Set();
  const seenArticleIds = new Set();
  const seenGuids = new Set();
  const seenExternalUrls = new Set();
  const seenBodyFingerprints = new Set();
  const seenHeadlines = new Map();
  const acceptedBodyTokens = [];
  const finalArticles = [];

  for (const article of slugDeduped) {
    const normSlug = String(article.slug || '').trim().toLowerCase();
    const canonicalUrl = `${OFFICIAL_ORIGIN}/news/${normSlug}`;
    if (seenCanonicalUrls.has(canonicalUrl)) {
      console.warn(`[NEF123123 duplicate-guard] Blocked duplicate canonical URL: ${canonicalUrl}`);
      continue;
    }
    const articleIdKey = String(article.id || '').trim().toLowerCase();
    if (articleIdKey && seenArticleIds.has(articleIdKey)) {
      console.warn(`[NEF123123 duplicate-guard] Blocked duplicate canonical article ID on "${normSlug}": ${articleIdKey}`);
      continue;
    }
    const guidKey = String(article.guid || canonicalUrl).trim().toLowerCase();
    if (seenGuids.has(guidKey)) {
      console.warn(`[NEF123123 duplicate-guard] Blocked duplicate GUID on "${normSlug}": ${guidKey}`);
      continue;
    }
    const extKey = normalizeExternalUrlKey(article.externalUrl);
    if (extKey && seenExternalUrls.has(extKey)) {
      console.warn(`[NEF123123 duplicate-guard] Blocked duplicate externalUrl on "${article.slug}": ${extKey}`);
      continue;
    }
    const bodyFp = computeBodyFingerprintKey(article);
    if (bodyFp && seenBodyFingerprints.has(bodyFp)) {
      console.warn(`[NEF123123 duplicate-guard] Blocked duplicate exact content fingerprint on "${article.slug}"`);
      continue;
    }
    const headlineKey = normalizeHeadlineFingerprint(article.title);
    const headlineTokens = headlineKey ? headlineKey.split(' ').filter((w) => w.length >= 3) : [];
    const bodyTokens = getBodyWordTokens(article);
    const normalizedSource = String(article.source || '').trim().toLowerCase();
    if (headlineKey && seenHeadlines.has(headlineKey)) {
      const prev = seenHeadlines.get(headlineKey);
      const overlap = jaccardSimilarity(bodyTokens, prev.bodyTokens);
      const novelRatio = computeNovelRatio(bodyTokens, prev.bodyTokens);
      if (overlap >= 0.45 || novelRatio < 0.62) {
        console.warn(`[NEF123123 duplicate-guard] Blocked duplicate headline/story on "${article.slug}" (matched "${prev.slug}")`);
        continue;
      }
    }
    const crossSourceDup = acceptedBodyTokens.find((prev) => {
      if (bodyTokens.length < 18 || prev.tokens.length < 18) return false;
      const bodySim = jaccardSimilarity(bodyTokens, prev.tokens);
      if (bodySim >= 0.78) return true;
      const headSim = jaccardSimilarity(headlineTokens, prev.headlineTokens);
      const novelRatio = computeNovelRatio(bodyTokens, prev.tokens);
      const sameSource = normalizedSource && normalizedSource === prev.normalizedSource;
      return !sameSource && headSim >= 0.55 && bodySim >= 0.4 && novelRatio < 0.5;
    });
    if (crossSourceDup) {
      console.warn(`[NEF123123 duplicate-guard] Blocked near-identical/cross-source story on "${article.slug}" (matched "${crossSourceDup.slug}")`);
      continue;
    }

    seenCanonicalUrls.add(canonicalUrl);
    if (articleIdKey) seenArticleIds.add(articleIdKey);
    seenGuids.add(guidKey);
    if (extKey) seenExternalUrls.add(extKey);
    if (bodyFp) seenBodyFingerprints.add(bodyFp);
    if (headlineKey) seenHeadlines.set(headlineKey, { slug: article.slug, bodyTokens });
    acceptedBodyTokens.push({
      slug: article.slug,
      tokens: bodyTokens,
      headlineTokens,
      normalizedSource,
    });
    finalArticles.push(article);
  }

  return finalArticles;
}

/**
 * Safely deletes orphaned `<slug>.html` files in targetNewsDir that are no longer
 * present in `activeSlugs`. Never touches non-HTML assets (e.g. `article-seo.js`)
 * or the archive page `index.html`, and enforces strict directory boundary containment.
 */
export function removeOrphanedNewsHtml(targetNewsDir, activeSlugs) {
  const resolvedDir = path.resolve(targetNewsDir);
  if (!fs.existsSync(resolvedDir)) return [];

  const allowedFiles = new Set([
    'index.html',
    ...Array.from(activeSlugs).map((slug) => `${String(slug).trim().toLowerCase()}.html`),
  ]);
  const removed = [];

  for (const entry of fs.readdirSync(resolvedDir)) {
    if (!/^[a-z0-9-]+\.html$/i.test(entry)) continue;
    if (allowedFiles.has(entry.toLowerCase())) continue;

    const candidatePath = path.resolve(resolvedDir, entry);
    if (!candidatePath.startsWith(resolvedDir + path.sep)) continue;
    if (fs.statSync(candidatePath).isFile()) {
      fs.unlinkSync(candidatePath);
      removed.push(entry);
    }
  }
  return removed;
}

const rawArticles = deduplicateRawArticles(JSON.parse(fs.readFileSync(catalogPath, 'utf8')));

function resolveAbsoluteImageUrl(imgPath) {
  const cleaned = String(imgPath || '').trim();
  if (!cleaned) return `${OFFICIAL_ORIGIN}/favicon.png`;
  if (/^https?:\/\//i.test(cleaned)) {
    return cleaned;
  }
  const normalized = cleaned.startsWith('/') ? cleaned : `/${cleaned.replace(/^\.\.\//, '')}`;
  return `${OFFICIAL_ORIGIN}${normalized}`;
}

function normalizeStaticArticleRecord(article) {
  const slug = String(article.slug).trim().toLowerCase();
  const pubIso = article.publishedDateIso || article.publishedDate;
  const pubParsed = parseValidIsoDate(pubIso);
  const rawUpdatedIso = article.updatedDateIso || article.updatedDate;
  const updParsed = rawUpdatedIso ? parseValidIsoDate(rawUpdatedIso) : null;
  const effectiveUpdatedIso =
    updParsed && pubParsed && updParsed.getTime() >= pubParsed.getTime()
      ? rawUpdatedIso
      : pubIso;
  const contentType = ['News Report', 'Analysis', 'Opinion'].includes(article.contentType)
    ? article.contentType
    : 'News Report';

  return {
    ...article,
    id: String(article.id || `nef-2026-${slug}`).trim(),
    contentType,
    sourceAttribution: String(article.sourceAttribution || article.source || 'NEF123123 Editorial Desk').trim(),
    placements:
      Array.isArray(article.placements) && article.placements.length > 0
        ? article.placements
        : ['archive'],
    slug,
    title: String(article.title).trim(),
    canonicalUrl: `${OFFICIAL_ORIGIN}/news/${slug}`,
    ogImageAbsolute:
      article.ogImageAbsolute || resolveAbsoluteImageUrl(article.ogImage || article.imageUrl || article.img),
    publishedDateIso: pubIso,
    updatedDateIso: effectiveUpdatedIso,
    publishedDateDisplay: String(pubIso).slice(0, 10),
    updatedDateDisplay: String(effectiveUpdatedIso).slice(0, 10),
  };
}

const ARTICLES = rawArticles.map(normalizeStaticArticleRecord);

const hasGitDir = fs.existsSync(path.join(rootDir, '.git'));

function getGitLastCommitDate(relativePath) {
  if (!hasGitDir) return null;
  try {
    const out = execFileSync('git', ['log', '-1', '--format=%cI', '--', relativePath], {
      cwd: rootDir,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
    const parsed = parseValidIsoDate(out);
    return parsed ? parsed.toISOString().slice(0, 10) : null;
  } catch {
    return null;
  }
}

function getFileLastmodDate(relativePath) {
  const candidate = path.resolve(rootDir, relativePath);
  if (!candidate.startsWith(rootDir + path.sep)) return null;
  const gitDate = getGitLastCommitDate(relativePath);
  if (gitDate) return gitDate;
  try {
    const stat = fs.statSync(candidate);
    if (stat.isFile() && !Number.isNaN(stat.mtime.getTime())) {
      return stat.mtime.toISOString().slice(0, 10);
    }
  } catch {
    return null;
  }
  return null;
}

function maxDate(a, b) {
  if (a && b) return a >= b ? a : b;
  return a || b;
}

function writeFileIfChanged(filePath, content) {
  try {
    if (fs.existsSync(filePath) && fs.readFileSync(filePath, 'utf8') === content) {
      return false;
    }
  } catch {
    // Proceed to write
  }
  fs.writeFileSync(filePath, content, 'utf8');
  return true;
}

function escapeHtml(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function escapeXml(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

// Editorial choices keep the end-of-story link moving through a topic
// instead of repeatedly sending readers between two similar reports.
const nextReport = new Map([
  ['african-owned-supply-chains', 'continental-value-addition-local-manufacturing'],
  ['continental-value-addition-local-manufacturing', 'who-owns-future-of-african-development'],
  ['who-owns-future-of-african-development', 'african-future-dignity-self-determination'],
  ['african-future-dignity-self-determination', 'land-resources-shared-prosperity'],
  ['land-resources-shared-prosperity', 'stokvels-and-savings-circles'],
  ['stokvels-and-savings-circles', 'african-owned-supply-chains'],
  ['malema-past-warning-south-africa-water-crisis', 'da-invites-eff-mk-party-municipal-coalition-talks'],
  ['da-invites-eff-mk-party-municipal-coalition-talks', 'malema-fires-back-at-helen-zille-mashaba-affidavit-da-emails'],
  ['malema-fires-back-at-helen-zille-mashaba-affidavit-da-emails', 'malema-challenges-helen-zille-court-venue'],
  ['malema-challenges-helen-zille-court-venue', 'project-mayibuye-spy-operation'],
  ['project-mayibuye-spy-operation', 'eff-omphile-maotwe-insourcing-bill-parliament'],
  ['eff-omphile-maotwe-insourcing-bill-parliament', 'eff-sihle-lonzi-weekly-parliament-youth-initiative'],
  ['eff-sihle-lonzi-weekly-parliament-youth-initiative', 'malema-past-warning-south-africa-water-crisis'],
]);

function buildArticleHtml(article) {
  const canonicalUrl = `${OFFICIAL_ORIGIN}/news/${article.slug}`;
  const baseTopics = new Set((article.topics || []).map((t) => String(t).toLowerCase()));
  const baseKeywords = new Set((article.keywords || []).map((k) => String(k).toLowerCase()));
  const related = ARTICLES.filter((item) => item.slug !== article.slug)
    .map((item, idx) => {
      let score = 0;
      for (const t of item.topics || []) {
        if (baseTopics.has(String(t).toLowerCase())) score += 3;
      }
      for (const k of item.keywords || []) {
        if (baseKeywords.has(String(k).toLowerCase())) score += 2;
      }
      if (item.category === article.category) score += 2;
      return { item, score, idx };
    })
    .sort((a, b) => (b.score !== a.score ? b.score - a.score : a.idx - b.idx))
    .map((entry) => entry.item);
  const next = related.find(item => item.slug === nextReport.get(article.slug)) || related[0];
  const nextHtml = next ? `
          <nav class="read-on" aria-label="Continue reading">
            <a class="read-on-story" href="/news/${next.slug}">
              <img src="${escapeHtml(next.img)}" loading="lazy" decoding="async" alt="">
              <span><small>Read next <span aria-hidden="true">→</span></small>${escapeHtml(next.title)}</span>
            </a>
            <a class="read-on-follow" href="https://www.facebook.com/Nef1231231" target="_blank" rel="noopener noreferrer">Follow NEF123123 on Facebook <span aria-hidden="true">↗</span></a>
          </nav>` : '';

  const jsonLd = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'NewsArticle',
        mainEntityOfPage: {
          '@type': 'WebPage',
          '@id': canonicalUrl,
        },
        headline: article.title,
        description: article.metaDescription,
        image: [article.ogImageAbsolute],
        datePublished: article.publishedDateIso,
        dateModified: article.updatedDateIso,
        articleSection: article.category,
        inLanguage: 'en-ZA',
        isAccessibleForFree: true,
        keywords: Array.isArray(article.keywords) ? article.keywords.join(', ') : article.category,
        url: canonicalUrl,
        author: {
          '@type': 'Organization',
          name: 'NEF123123 Editorial Desk',
          url: `${OFFICIAL_ORIGIN}/about`,
        },
        publisher: {
          '@type': 'NewsMediaOrganization',
          '@id': `${OFFICIAL_ORIGIN}/#organization`,
          name: 'NEF123123',
          alternateName: 'Navigant Economic Freedom',
          url: `${OFFICIAL_ORIGIN}/`,
          logo: {
            '@type': 'ImageObject',
            url: `${OFFICIAL_ORIGIN}/favicon.png`,
            width: 192,
            height: 192,
          },
        },
      },
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          {
            '@type': 'ListItem',
            position: 1,
            name: 'Home',
            item: `${OFFICIAL_ORIGIN}/`,
          },
          {
            '@type': 'ListItem',
            position: 2,
            name: 'News',
            item: `${OFFICIAL_ORIGIN}/news/`,
          },
          {
            '@type': 'ListItem',
            position: 3,
            name: article.title,
            item: canonicalUrl,
          },
        ],
      },
    ],
  };

  const leadParagraphsHtml = article.paragraphs
    .map((paragraph) => `          <p>${escapeHtml(paragraph)}</p>`)
    .join('\n');

  const sectionsHtml = Array.isArray(article.sections)
    ? article.sections
        .map((section) => {
          const secHeading = section.heading
            ? `          <h2>${escapeHtml(section.heading)}</h2>`
            : '';
          const secParas = Array.isArray(section.paragraphs)
            ? section.paragraphs.map((p) => `          <p>${escapeHtml(p)}</p>`).join('\n')
            : '';
          return [secHeading, secParas].filter(Boolean).join('\n');
        })
        .join('\n')
    : '';

  const referenceLinks = (article.references || []).filter(ref => /^https:\/\//i.test(ref.href)).map(ref =>
    '<li><a href="' + escapeHtml(ref.href) + '" rel="noopener noreferrer">' + escapeHtml(ref.label) + '</a></li>');
  const sourcesHtml = referenceLinks.length ? '<h2>Further reading</h2><ul>' + referenceLinks.join('') + '</ul>' : '';
  const bodyHtml = [leadParagraphsHtml, sectionsHtml, sourcesHtml].filter(Boolean).filter(Boolean).join('\n');

  const externalButtonHtml = article.externalUrl
    ? `\n          <a class="news-article-btn" href="${escapeHtml(article.externalUrl)}" target="_blank" rel="noopener noreferrer">${escapeHtml(article.externalLabel || 'Read original source →')}</a>`
    : '';

  const relatedHtml = related.filter(item => item !== next).slice(0, 6)
    .map(
      (item) => `            <li>
              <a href="/news/${item.slug}">
                <span class="news-related-cat">${escapeHtml(item.category)}</span>
                ${escapeHtml(item.title)}
              </a>
            </li>`
    )
    .join('\n');

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta http-equiv="Content-Security-Policy" content="base-uri 'none'; object-src 'none'; form-action 'self'; script-src-attr 'none'; upgrade-insecure-requests">
  <meta name="referrer" content="strict-origin-when-cross-origin">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="theme-color" content="#0d6bb0">
  <meta name="description" content="${escapeHtml(article.metaDescription)}">
  <meta name="robots" content="index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1">
  <link rel="canonical" id="canonicalLink" href="${canonicalUrl}">
  <link rel="alternate" type="application/rss+xml" title="NEF123123 — Navigant Economic Freedom RSS Feed" href="${OFFICIAL_ORIGIN}/rss.xml">
  <link rel="alternate" type="application/atom+xml" title="NEF123123 — Navigant Economic Freedom Atom Feed" href="${OFFICIAL_ORIGIN}/atom.xml">
  <link rel="alternate" type="application/feed+json" title="NEF123123 — Navigant Economic Freedom JSON Feed" href="${OFFICIAL_ORIGIN}/feed.json">
  <meta property="og:site_name" content="NEF123123">
  <meta property="og:locale" content="en_ZA">
  <meta property="og:type" content="article">
  <meta property="og:title" content="${escapeHtml(article.seoTitle)}">
  <meta property="og:description" content="${escapeHtml(article.metaDescription)}">
  <meta property="og:url" content="${canonicalUrl}">
  <meta property="og:image" content="${escapeHtml(article.ogImageAbsolute)}">
  <meta property="og:image:alt" content="${escapeHtml(article.alt)}">
  <meta name="twitter:image:alt" content="${escapeHtml(article.alt)}">
  <meta property="article:published_time" content="${escapeHtml(article.publishedDateIso)}">
  <meta property="article:modified_time" content="${escapeHtml(article.updatedDateIso)}">
  <meta property="article:section" content="${escapeHtml(article.category)}">
  <meta name="twitter:card" content="summary_large_image">
  <meta name="twitter:title" content="${escapeHtml(article.seoTitle)}">
  <meta name="twitter:description" content="${escapeHtml(article.metaDescription)}">
  <meta name="twitter:image" content="${escapeHtml(article.ogImageAbsolute)}">
  <title>${escapeHtml(article.seoTitle)}</title>
  <link rel="icon" type="image/png" sizes="192x192" href="/favicon.png">
  <link rel="icon" type="image/png" sizes="96x96" href="/favicon-96x96.png">
  <link rel="icon" href="/favicon.ico" sizes="any">
  <link rel="shortcut icon" href="/favicon.ico">
  <link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png">
  <link rel="stylesheet" href="../styles.css">
  <script type="application/ld+json" id="structuredData">
  ${JSON.stringify(jsonLd, null, 2)}
  </script>
  <meta name="google-adsense-account" content="ca-pub-7782426836472981">
  <script>
    window.NEF_CONSENT_CONFIG = {
      gaId: 'G-LRM7QXKF2Q',
      adsenseClient: 'ca-pub-7782426836472981'
    };
    window.dataLayer = window.dataLayer || [];
    function gtag(){dataLayer.push(arguments);}
    gtag('consent', 'default', {
      ad_storage: 'denied',
      analytics_storage: 'denied',
      ad_user_data: 'denied',
      ad_personalization: 'denied',
      wait_for_update: 500
    });
  </script>
  <script defer src="/consent-manager.js" data-ga-id="G-LRM7QXKF2Q" data-adsense-client="ca-pub-7782426836472981"></script>
</head>
<body>
  <div class="utility-bar">
    <div class="wrap utility-inner">
      <span>UNITY <b>•</b> LAND <b>•</b> FREEDOM</span>
      <div class="utility-right">
        <span>THE MOVEMENT GAZETTE <span id="today"></span></span>
      </div>
    </div>
  </div>

  <header class="site-header">
    <div class="wrap masthead">
      <a class="brand" href="/" aria-label="NEF123123 home">
        <img src="../src/assets/images/regenerated_image_1794535451736.jpg" alt="NEF123123 Emblem Logo" class="brand-logo-img">
        <div class="brand-text">
          <span class="brand-mark"><span class="mark-nef">NEF</span><span class="mark-num">123123</span></span>
          <span class="brand-sub">NAVIGANT ECONOMIC FREEDOM</span>
        </div>
      </a>

      <div class="masthead-actions">
        <div class="masthead-socials">
          <a href="https://www.youtube.com/@NEF12312" target="_blank" rel="noopener noreferrer" class="masthead-yt-btn" title="Watch NEF123123 on YouTube" aria-label="Watch NEF123123 on YouTube">
            <svg viewBox="0 0 24 24" fill="currentColor" width="18" height="18" aria-hidden="true"><path d="M23.498 6.186a3.016 3.016 0 0 0-2.122-2.136C19.505 3.545 12 3.545 12 3.545s-7.505 0-9.377.505A3.017 3.017 0 0 0 .502 6.186C0 8.07 0 12 0 12s0 3.93.502 5.814a3.016 3.016 0 0 0 2.122 2.136c1.871.505 9.376.505 9.376.505s7.505 0 9.377-.505a3.015 3.015 0 0 0 2.122-2.136C24 15.93 24 12 24 12s0-3.93-.502-5.814zM9.545 15.568V8.432L15.818 12l-6.273 3.568z"/></svg>
          </a>
          <a href="https://www.facebook.com/Nef1231231" target="_blank" rel="noopener noreferrer" class="masthead-fb-btn" title="Follow NEF123123 on Facebook" aria-label="Follow NEF123123 on Facebook">
            <svg viewBox="0 0 24 24" fill="currentColor" width="17" height="17" aria-hidden="true"><path d="M24 12.073c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.99 4.388 10.954 10.125 11.854v-8.385H7.078v-3.47h3.047V9.43c0-3.007 1.792-4.669 4.533-4.669 1.312 0 2.686.235 2.686.235v2.953H15.83c-1.491 0-1.956.925-1.956 1.874v2.25h3.328l-.532 3.47h-2.796v8.385C19.612 23.027 24 18.062 24 12.073z"/></svg>
          </a>
          <a href="https://www.instagram.com/nef123123/" target="_blank" rel="noopener noreferrer" class="masthead-ig-btn" title="Follow NEF123123 on Instagram" aria-label="Follow NEF123123 on Instagram">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" width="17" height="17" aria-hidden="true"><rect x="2" y="2" width="20" height="20" rx="5" ry="5"/><path d="M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z"/><line x1="17.5" y1="6.5" x2="17.51" y2="6.5"/></svg>
          </a>
          <a href="https://www.tiktok.com/@NEF123123" target="_blank" rel="noopener noreferrer" class="masthead-tt-btn" title="Follow NEF123123 on TikTok" aria-label="Follow NEF123123 on TikTok">
            <svg viewBox="0 0 24 24" fill="currentColor" width="17" height="17" aria-hidden="true"><path d="M19.59 6.69a4.83 4.83 0 0 1-3.77-4.25V2h-3.45v13.67a2.89 2.89 0 0 1-2.88 2.5 2.89 2.89 0 0 1-2.89-2.89 2.89 2.89 0 0 1 2.89-2.89c.28 0 .54.04.79.1V9.01a6.27 6.27 0 0 0-.79-.05 6.34 6.34 0 0 0-6.34 6.34 6.34 6.34 0 0 0 6.34 6.34 6.34 6.34 0 0 0 6.33-6.34V8.69a8.18 8.18 0 0 0 4.78 1.52V6.76a4.85 4.85 0 0 1-1.01-.07z"/></svg>
          </a>
        </div>
        <button class="menu-toggle" id="menuToggle" aria-label="Open navigation" aria-expanded="false">☰</button>
      </div>
    </div>

    <nav class="main-nav" id="mainNav">
      <div class="wrap nav-inner">
        <a href="/">Home</a>
        <a class="active" href="/#top-stories">News</a>
        <a href="/#africa">Africa</a>
        <a href="/#markets">Markets</a>
        <a href="/job-centre/">Job Centre</a>
        <a href="/#sport">Sport</a>
        <a href="/#weather">Weather</a>
        <a href="/#economy">Movement</a>
        <a href="/about">About Us</a>
        <a href="/editorial-policy">Editorial Policy</a>
        <a href="/contact">Contact</a>
      </div>
    </nav>
  </header>

  <main class="portal-canvas news-article-main">
    <div class="wrap">
      <nav class="news-breadcrumb" aria-label="Breadcrumb">
        <a href="/">NEF123123 Home</a>
        <span aria-hidden="true">/</span>
        <a href="/news/">News Archive</a>
        <span aria-hidden="true">/</span>
        <span>${escapeHtml(article.title)}</span>
      </nav>

      <div class="news-article-layout">
        <article class="news-article-shell" data-article-id="${escapeHtml(article.id)}">
          <div class="news-article-kicker">${escapeHtml(article.contentType.toUpperCase())} · ${escapeHtml(article.category)}</div>
          <h1>${escapeHtml(article.title)}</h1>
          <div class="news-article-byline">
            <span><strong>Source &amp; Attribution:</strong> ${escapeHtml(article.sourceAttribution)}</span>
            <span>Published: <time datetime="${escapeHtml(article.publishedDateIso)}">${escapeHtml(article.publishedDateDisplay)}</time></span>${
              article.updatedDateIso && article.updatedDateIso !== article.publishedDateIso
                ? `\n            <span>Updated: <time datetime="${escapeHtml(article.updatedDateIso)}">${escapeHtml(article.updatedDateDisplay)}</time></span>`
                : ''
            }
          </div>

          ${storyShareHtml(article.slug, article.title)}
          <figure class="news-article-figure">
            ${
              article.externalUrl
                ? `<a href="${escapeHtml(article.externalUrl)}" target="_blank" rel="noopener noreferrer" aria-label="${escapeHtml(article.externalLabel || article.title)}"><img src="${escapeHtml(article.img)}" alt="${escapeHtml(article.alt)}" fetchpriority="high" decoding="async"></a>`
                : `<img src="${escapeHtml(article.img)}" alt="${escapeHtml(article.alt)}" fetchpriority="high" decoding="async">`
            }
            <figcaption>${escapeHtml(article.alt)}</figcaption>
          </figure>

          <div class="news-article-body">
${bodyHtml}
          </div>

          <div class="article-editorial-note">
            Published by <strong>NEF123123 — Navigant Economic Freedom</strong> under our <a href="/editorial-policy">Editorial Policy</a>. For factual corrections, reader feedback, or right-of-reply requests, please <a href="/contact">contact our desk</a>.
          </div>

${nextHtml}
          <div class="news-article-actions">
            <a class="news-article-btn news-article-btn-secondary" href="/news/">← All NEF123123 News</a>${externalButtonHtml}
          </div>
        </article>

        <aside class="news-article-sidebar" aria-label="More NEF123123 News">
          <div class="news-sidebar-card">
            <h2>More NEF123123 Reports</h2>
            <ul class="news-related-list">
${relatedHtml}
            </ul>
          </div>
        </aside>
      </div>
    </div>
  </main>

  <footer id="contact">
    <div class="wrap footer-main">
      <div class="footer-brand">
        <a class="brand brand-footer" href="/">
          <img src="../src/assets/images/regenerated_image_1794535454253.jpg" alt="NEF123123 Logo" class="brand-logo-img">
          <div class="brand-text">
            <span class="brand-mark"><span class="mark-nef">NEF</span><span class="mark-num">123123</span></span>
            <span class="brand-sub">NAVIGANT ECONOMIC FREEDOM</span>
          </div>
        </a>
        <p>Navigating the path to economic freedom. Reporting, teaching and building.</p>
        <strong>✊ Unity, Land, and Freedom.</strong>
      </div>
      <div>
        <h3>Explore</h3>
        <a href="/news/">News</a>
        <a href="/#africa">Africa in focus</a>
        <a href="/#markets">Markets &amp; real estate</a>
        <a href="/job-centre/">Job Centre</a>
        <a href="/#sport">Sport</a>
        <a href="/#weather">Live weather</a>
        <a href="/#economy">Economic freedom</a>
      </div>
      <div>
        <h3>Organisation &amp; Policies</h3>
        <a href="/about">About Us</a>
        <a href="/editorial-policy">Editorial Policy</a>
        <a href="/privacy">Privacy Policy</a>
        <a href="/terms">Terms &amp; Conditions</a>
        <a href="/contact">Contact Us</a>
      </div>
      <div>
        <h3>Get in touch</h3>
        <p>For editorial submissions, corrections, partnerships, and general enquiries:</p>
        <p><a class="footer-email-text" href="mailto:info@nef123123.co.za">info@nef123123.co.za</a></p>
      </div>
    </div>
    <div class="footer-bottom">
      <div class="wrap">
        <span>© <span id="year"></span> NEF123123 — Navigant Economic Freedom</span>
        <span>OFFICIAL DOMAIN: WWW.NEF123123.CO.ZA</span>
        <button type="button" class="footer-consent-btn" id="openConsentSettingsBtn" data-consent-open="true">Privacy &amp; Cookie Settings</button>
        <a href="/">Back to homepage ↑</a>
      </div>
    </div>
  </footer>

  <script type="module" src="./article-seo.js"></script>
  <script type="module" src="./article-share.js"></script>
</body>
</html>
`;
}

function buildNewsArchiveHtml() {
  const canonicalUrl = `${OFFICIAL_ORIGIN}/news/`;
  const cardsHtml = ARTICLES.map(
    (article) => `          <article class="archive-card" data-article-id="${escapeHtml(article.id)}" data-topics="${escapeHtml((article.topics || []).join(' '))}">
            <a class="archive-card-media" href="/news/${article.slug}" aria-label="${escapeHtml(article.title)}">
              <img src="${escapeHtml(article.img)}" alt="${escapeHtml(article.alt)}" loading="lazy">
            </a>
            <div class="archive-card-body">
              <div class="archive-card-meta">
                <span class="archive-card-cat">${escapeHtml(article.contentType)} · ${escapeHtml(article.category)}</span>
                <time datetime="${escapeHtml(article.publishedDateIso)}">${escapeHtml(article.publishedDateDisplay)}</time>
              </div>
              <h2><a href="/news/${article.slug}">${escapeHtml(article.title)}</a></h2>
              <p>${escapeHtml(article.metaDescription)}</p>
              <div class="archive-card-foot">
                <span>${escapeHtml(article.source)}</span>
                <a class="archive-read-link" href="/news/${article.slug}">Read full article →</a>
              </div>
            </div>
          </article>`
  ).join('\n');

  const jsonLd = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'CollectionPage',
        name: 'NEF123123 News Archive — The Movement Gazette',
        description:
          'Browse all South African news reports, parliamentary dispatches, and African economic freedom analyses published by NEF123123.',
        url: canonicalUrl,
        inLanguage: 'en-ZA',
        mainEntity: {
          '@type': 'ItemList',
          itemListElement: ARTICLES.map((article, index) => ({
            '@type': 'ListItem',
            position: index + 1,
            url: `${OFFICIAL_ORIGIN}/news/${article.slug}`,
            name: article.title,
          })),
        },
      },
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Home', item: `${OFFICIAL_ORIGIN}/` },
          { '@type': 'ListItem', position: 2, name: 'News Archive', item: canonicalUrl },
        ],
      },
    ],
  };

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta http-equiv="Content-Security-Policy" content="base-uri 'none'; object-src 'none'; form-action 'self'; script-src-attr 'none'; upgrade-insecure-requests">
  <meta name="referrer" content="strict-origin-when-cross-origin">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="theme-color" content="#0d6bb0">
  <meta name="description" content="Complete NEF123123 News Archive — South African politics, parliamentary oversight, Africa in Focus, and Navigant Economic Freedom analyses.">
  <meta name="robots" content="index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1">
  <link rel="canonical" id="canonicalLink" href="${canonicalUrl}">
  <link rel="alternate" type="application/rss+xml" title="NEF123123 — Navigant Economic Freedom RSS Feed" href="${OFFICIAL_ORIGIN}/rss.xml">
  <link rel="alternate" type="application/atom+xml" title="NEF123123 — Navigant Economic Freedom Atom Feed" href="${OFFICIAL_ORIGIN}/atom.xml">
  <link rel="alternate" type="application/feed+json" title="NEF123123 — Navigant Economic Freedom JSON Feed" href="${OFFICIAL_ORIGIN}/feed.json">
  <meta property="og:site_name" content="NEF123123">
  <meta property="og:locale" content="en_ZA">
  <meta property="og:type" content="website">
  <meta property="og:title" content="All News &amp; Reports — NEF123123 | The Movement Gazette">
  <meta property="og:description" content="Browse all South African news reports, parliamentary dispatches, and African economic freedom analyses published by NEF123123.">
  <meta property="og:url" content="${canonicalUrl}">
  <meta property="og:image" content="${OFFICIAL_ORIGIN}/nef123123-social-card.png">
  <meta property="og:image:width" content="1200">
  <meta property="og:image:height" content="630">
  <meta property="og:image:type" content="image/png">
  <meta property="og:image:alt" content="NEF123123 — Navigant Economic Freedom (The Movement Gazette)">
  <meta name="twitter:card" content="summary_large_image">
  <meta name="twitter:title" content="All News &amp; Reports — NEF123123 | The Movement Gazette">
  <meta name="twitter:description" content="Browse all South African news reports, parliamentary dispatches, and African economic freedom analyses published by NEF123123.">
  <meta name="twitter:image" content="${OFFICIAL_ORIGIN}/nef123123-social-card.png">
  <meta name="twitter:image:alt" content="NEF123123 — Navigant Economic Freedom (The Movement Gazette)">
  <title>All News &amp; Reports — NEF123123 | The Movement Gazette</title>
  <link rel="icon" type="image/png" sizes="192x192" href="/favicon.png">
  <link rel="icon" type="image/png" sizes="96x96" href="/favicon-96x96.png">
  <link rel="icon" href="/favicon.ico" sizes="any">
  <link rel="shortcut icon" href="/favicon.ico">
  <link rel="apple-touch-icon" sizes="180x180" href="/apple-touch-icon.png">
  <link rel="stylesheet" href="../styles.css">
  <script type="application/ld+json">
  ${JSON.stringify(jsonLd, null, 2)}
  </script>
  <meta name="google-adsense-account" content="ca-pub-7782426836472981">
  <script>
    window.NEF_CONSENT_CONFIG = {
      gaId: 'G-LRM7QXKF2Q',
      adsenseClient: 'ca-pub-7782426836472981'
    };
    window.dataLayer = window.dataLayer || [];
    function gtag(){dataLayer.push(arguments);}
    gtag('consent', 'default', {
      ad_storage: 'denied',
      analytics_storage: 'denied',
      ad_user_data: 'denied',
      ad_personalization: 'denied',
      wait_for_update: 500
    });
  </script>
  <script defer src="/consent-manager.js" data-ga-id="G-LRM7QXKF2Q" data-adsense-client="ca-pub-7782426836472981"></script>
</head>
<body>
  <div class="utility-bar">
    <div class="wrap utility-inner">
      <span>UNITY <b>•</b> LAND <b>•</b> FREEDOM</span>
      <div class="utility-right">
        <span>THE MOVEMENT GAZETTE <span id="today"></span></span>
      </div>
    </div>
  </div>

  <header class="site-header">
    <div class="wrap masthead">
      <a class="brand" href="/" aria-label="NEF123123 home">
        <img src="../src/assets/images/regenerated_image_1794535451736.jpg" alt="NEF123123 Emblem Logo" class="brand-logo-img">
        <div class="brand-text">
          <span class="brand-mark"><span class="mark-nef">NEF</span><span class="mark-num">123123</span></span>
          <span class="brand-sub">NAVIGANT ECONOMIC FREEDOM</span>
        </div>
      </a>

      <div class="masthead-actions">
        <div class="masthead-socials">
          <a href="https://www.youtube.com/@NEF12312" target="_blank" rel="noopener noreferrer" class="masthead-yt-btn" title="Watch NEF123123 on YouTube" aria-label="Watch NEF123123 on YouTube">
            <svg viewBox="0 0 24 24" fill="currentColor" width="18" height="18" aria-hidden="true"><path d="M23.498 6.186a3.016 3.016 0 0 0-2.122-2.136C19.505 3.545 12 3.545 12 3.545s-7.505 0-9.377.505A3.017 3.017 0 0 0 .502 6.186C0 8.07 0 12 0 12s0 3.93.502 5.814a3.016 3.016 0 0 0 2.122 2.136c1.871.505 9.376.505 9.376.505s7.505 0 9.377-.505a3.015 3.015 0 0 0 2.122-2.136C24 15.93 24 12 24 12s0-3.93-.502-5.814zM9.545 15.568V8.432L15.818 12l-6.273 3.568z"/></svg>
          </a>
          <a href="https://www.facebook.com/Nef1231231" target="_blank" rel="noopener noreferrer" class="masthead-fb-btn" title="Follow NEF123123 on Facebook" aria-label="Follow NEF123123 on Facebook">
            <svg viewBox="0 0 24 24" fill="currentColor" width="17" height="17" aria-hidden="true"><path d="M24 12.073c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.99 4.388 10.954 10.125 11.854v-8.385H7.078v-3.47h3.047V9.43c0-3.007 1.792-4.669 4.533-4.669 1.312 0 2.686.235 2.686.235v2.953H15.83c-1.491 0-1.956.925-1.956 1.874v2.25h3.328l-.532 3.47h-2.796v8.385C19.612 23.027 24 18.062 24 12.073z"/></svg>
          </a>
          <a href="https://www.instagram.com/nef123123/" target="_blank" rel="noopener noreferrer" class="masthead-ig-btn" title="Follow NEF123123 on Instagram" aria-label="Follow NEF123123 on Instagram">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" width="17" height="17" aria-hidden="true"><rect x="2" y="2" width="20" height="20" rx="5" ry="5"/><path d="M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z"/><line x1="17.5" y1="6.5" x2="17.51" y2="6.5"/></svg>
          </a>
          <a href="https://www.tiktok.com/@NEF123123" target="_blank" rel="noopener noreferrer" class="masthead-tt-btn" title="Follow NEF123123 on TikTok" aria-label="Follow NEF123123 on TikTok">
            <svg viewBox="0 0 24 24" fill="currentColor" width="17" height="17" aria-hidden="true"><path d="M19.59 6.69a4.83 4.83 0 0 1-3.77-4.25V2h-3.45v13.67a2.89 2.89 0 0 1-2.88 2.5 2.89 2.89 0 0 1-2.89-2.89 2.89 2.89 0 0 1 2.89-2.89c.28 0 .54.04.79.1V9.01a6.27 6.27 0 0 0-.79-.05 6.34 6.34 0 0 0-6.34 6.34 6.34 6.34 0 0 0 6.34 6.34 6.34 6.34 0 0 0 6.33-6.34V8.69a8.18 8.18 0 0 0 4.78 1.52V6.76a4.85 4.85 0 0 1-1.01-.07z"/></svg>
          </a>
        </div>
        <button class="menu-toggle" id="menuToggle" aria-label="Open navigation" aria-expanded="false">☰</button>
      </div>
    </div>

    <nav class="main-nav" id="mainNav">
      <div class="wrap nav-inner">
        <a href="/">Home</a>
        <a class="active" href="/#top-stories">News</a>
        <a href="/#africa">Africa</a>
        <a href="/#markets">Markets</a>
        <a href="/job-centre/">Job Centre</a>
        <a href="/#sport">Sport</a>
        <a href="/#weather">Weather</a>
        <a href="/#economy">Movement</a>
        <a href="/about">About Us</a>
        <a href="/editorial-policy">Editorial Policy</a>
        <a href="/contact">Contact</a>
      </div>
    </nav>
  </header>

  <main class="portal-canvas news-article-main">
    <div class="wrap">
      <nav class="news-breadcrumb" aria-label="Breadcrumb">
        <a href="/">NEF123123 Home</a>
        <span aria-hidden="true">/</span>
        <span>News Archive</span>
      </nav>

      <section class="news-article-shell archive-header-shell">
        <div class="news-article-kicker">THE MOVEMENT GAZETTE · COMPLETE ARCHIVE</div>
        <h1>NEF123123 News &amp; Economic Freedom Reports</h1>
        <p class="archive-intro">Find NEF123123 reporting on South Africa, Parliament and the African economy. <a href="/editorial-policy">How we report</a></p>
      </section>

      <section class="archive-tools" aria-label="Find a story" hidden>
        <div class="archive-controls">
          <label for="archiveSearch">Search the archive</label>
          <input type="search" id="archiveSearch" placeholder="Try “stokvels”" maxlength="120">
          <button type="button" id="archiveClear">Reset</button>
        </div>
        <nav class="archive-topics" aria-label="Filter stories by topic">
          <a href="/news/" data-topic="">All stories</a>
          <a href="/news/?topic=south-africa" data-topic="south-africa">South Africa</a>
          <a href="/news/?topic=parliament" data-topic="parliament">Parliament</a>
          <a href="/news/?topic=economy" data-topic="economy">Economy</a>
          <a href="/news/?topic=africa" data-topic="africa">Africa</a>
          <a href="/news/?topic=saved" data-topic="saved">Saved (0)</a>
        </nav>
        <p id="archiveCount" role="status"></p>
        <p id="savedHint" hidden>Saved stories stay in this browser. Clearing site data removes them. <a href="/#latest-news">See the latest headlines →</a></p>
      </section>

      <section class="archive-grid" aria-label="Published NEF123123 articles">
${cardsHtml}
      </section>
      <aside class="archive-commercial" aria-label="Advertising and partnerships">
        <div><strong>Sponsored · Affiliate links</strong>
          <a href="/#amazonDealsTitle">Amazon deals · UK, US &amp; Germany →</a>
        </div>
        <div><strong>Brand partnerships</strong>
          <a href="/#advertise">Advertise with NEF123123 →</a>
        </div>
      </aside>
    </div>
  </main>

  <footer id="contact">
    <div class="wrap footer-main">
      <div class="footer-brand">
        <a class="brand brand-footer" href="/">
          <img src="../src/assets/images/regenerated_image_1794535454253.jpg" alt="NEF123123 Logo" class="brand-logo-img">
          <div class="brand-text">
            <span class="brand-mark"><span class="mark-nef">NEF</span><span class="mark-num">123123</span></span>
            <span class="brand-sub">NAVIGANT ECONOMIC FREEDOM</span>
          </div>
        </a>
        <p>Navigating the path to economic freedom. Reporting, teaching and building.</p>
        <strong>✊ Unity, Land, and Freedom.</strong>
      </div>
      <div>
        <h3>Explore</h3>
        <a href="/news/">News</a>
        <a href="/#africa">Africa in focus</a>
        <a href="/#markets">Markets &amp; real estate</a>
        <a href="/job-centre/">Job Centre</a>
        <a href="/#sport">Sport</a>
        <a href="/#weather">Live weather</a>
        <a href="/#economy">Economic freedom</a>
      </div>
      <div>
        <h3>Organisation &amp; Policies</h3>
        <a href="/about">About Us</a>
        <a href="/editorial-policy">Editorial Policy</a>
        <a href="/privacy">Privacy Policy</a>
        <a href="/terms">Terms &amp; Conditions</a>
        <a href="/contact">Contact Us</a>
      </div>
      <div>
        <h3>Get in touch</h3>
        <p>For editorial submissions, corrections, partnerships, and general enquiries:</p>
        <p><a class="footer-email-text" href="mailto:info@nef123123.co.za">info@nef123123.co.za</a></p>
      </div>
    </div>
    <div class="footer-bottom">
      <div class="wrap">
        <span>© <span id="year"></span> NEF123123 — Navigant Economic Freedom</span>
        <span>OFFICIAL DOMAIN: WWW.NEF123123.CO.ZA</span>
        <button type="button" class="footer-consent-btn" id="openConsentSettingsBtn" data-consent-open="true">Privacy &amp; Cookie Settings</button>
        <a href="/">Back to homepage ↑</a>
      </div>
    </div>
  </footer>

  <script type="module" src="./article-seo.js"></script>
  <script type="module" src="./archive-filter.js"></script>
</body>
</html>
`;
}

function buildSitemapXml() {
  const latestArticleDate = ARTICLES.reduce((latest, article) => {
    const parsed = parseValidIsoDate(article.updatedDateIso || article.publishedDateIso);
    const datePart = parsed ? parsed.toISOString().slice(0, 10) : null;
    return maxDate(latest, datePart);
  }, null);

  const corePages = [
    { path: '/', file: 'index.html', changefreq: 'daily', priority: '1.0', includesArticles: true },
    { path: '/job-centre/', file: 'public/job-centre/index.html', changefreq: 'daily', priority: '0.9' },
    { path: '/news/', file: 'news/index.html', changefreq: 'daily', priority: '0.9', includesArticles: true },
    { path: '/about', file: 'about.html', changefreq: 'monthly', priority: '0.7' },
    { path: '/contact', file: 'contact.html', changefreq: 'monthly', priority: '0.7' },
    { path: '/editorial-policy', file: 'editorial-policy.html', changefreq: 'monthly', priority: '0.6' },
    { path: '/privacy', file: 'privacy.html', changefreq: 'monthly', priority: '0.5' },
    { path: '/terms', file: 'terms.html', changefreq: 'monthly', priority: '0.5' },
  ];

  const seenLocs = new Set();
  const isCanonicalSitemapLoc = (loc) => {
    if (!loc.startsWith(`${OFFICIAL_ORIGIN}/`)) return false;
    if (/\.html$/i.test(loc)) return false;
    if (loc === `${OFFICIAL_ORIGIN}/news`) return false;
    return true;
  };

  const urls = [
    ...corePages.map((page) => {
      const loc = `${OFFICIAL_ORIGIN}${page.path}`;
      if (!isCanonicalSitemapLoc(loc) || seenLocs.has(loc)) return null;
      seenLocs.add(loc);
      const fileDate = getFileLastmodDate(page.file);
      const lastmod = page.includesArticles ? maxDate(fileDate, latestArticleDate) : fileDate;
      const lastmodTag = lastmod ? `\n    <lastmod>${escapeXml(lastmod)}</lastmod>` : '';
      return `  <url>
    <loc>${escapeXml(loc)}</loc>${lastmodTag}
    <changefreq>${page.changefreq}</changefreq>
    <priority>${page.priority}</priority>
  </url>`;
    }),
    ...ARTICLES.map((article) => {
      const loc = `${OFFICIAL_ORIGIN}/news/${article.slug}`;
      if (!isCanonicalSitemapLoc(loc) || seenLocs.has(loc)) return null;
      seenLocs.add(loc);
      const parsed = parseValidIsoDate(article.updatedDateIso || article.publishedDateIso);
      const lastmod = parsed ? parsed.toISOString().slice(0, 10) : null;
      const lastmodTag = lastmod ? `\n    <lastmod>${escapeXml(lastmod)}</lastmod>` : '';
      const imageBlock = article.ogImageAbsolute.startsWith('https://')
        ? `\n    <image:image>
      <image:loc>${escapeXml(article.ogImageAbsolute)}</image:loc>
      <image:title>${escapeXml(article.title)}</image:title>
    </image:image>`
        : '';
      return `  <url>
    <loc>${escapeXml(loc)}</loc>${lastmodTag}
    <changefreq>weekly</changefreq>
    <priority>0.8</priority>${imageBlock}
  </url>`;
    }),
  ].filter(Boolean);

  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"
        xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">
${urls.join('\n')}
</urlset>
`;
}

export function buildStaticNewsSitemapXml(articles = ARTICLES, options = {}) {
  const nowMs = options.nowMs ?? Date.now();
  const includeAll = Boolean(options.includeAll);
  const eligibleBase = getEligibleStaticFeedArticles(articles);
  const fortyEightHoursMs = 48 * 60 * 60 * 1000;

  const eligible = (
    includeAll
      ? eligibleBase
      : eligibleBase.filter((article) => {
          const parsed = parseValidIsoDate(article.publishedDateIso);
          if (!parsed) return false;
          const ts = parsed.getTime();
          return nowMs - ts <= fortyEightHoursMs && ts <= nowMs + 60_000;
        })
  ).slice(0, 1000);

  const seenLocs = new Set();
  const entries = eligible
    .map((article) => {
      const canonicalUrl = `${OFFICIAL_ORIGIN}/news/${article.slug}`;
      const pubIso = toIsoDateTime(article.publishedDateIso);
      const title = String(article.title || '').trim();
      if (!article.slug || !pubIso || !title || seenLocs.has(canonicalUrl)) {
        return null;
      }
      seenLocs.add(canonicalUrl);

      const updIso = toIsoDateTime(article.updatedDateIso || article.publishedDateIso);
      const lastmodTag = updIso ? `\n    <lastmod>${escapeXml(updIso)}</lastmod>` : '';
      const imageBlock = article.ogImageAbsolute.startsWith('https://')
        ? `\n    <image:image>
      <image:loc>${escapeXml(article.ogImageAbsolute)}</image:loc>
      <image:title>${escapeXml(title)}</image:title>
    </image:image>`
        : '';
      return `  <url>
    <loc>${escapeXml(canonicalUrl)}</loc>${lastmodTag}
    <news:news>
      <news:publication>
        <news:name>NEF123123</news:name>
        <news:language>en</news:language>
      </news:publication>
      <news:publication_date>${escapeXml(pubIso)}</news:publication_date>
      <news:title>${escapeXml(title)}</news:title>
    </news:news>${imageBlock}
  </url>`;
    })
    .filter(Boolean);

  const body = entries.length > 0 ? `\n${entries.join('\n')}\n` : '\n';

  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"
        xmlns:news="http://www.google.com/schemas/sitemap-news/0.9"
        xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">${body}</urlset>
`;
}

function buildNewsSitemapXml(nowMs = Date.now()) {
  const news = buildStaticNewsSitemapXml(ARTICLES, { nowMs });
  // Google permits older articles as ordinary URLs without news metadata.
  // Keep the file useful between original publications without changing dates.
  if (news.includes('<url>')) return news;
  const archive = getEligibleStaticFeedArticles(ARTICLES)
    .filter(article => Date.parse(article.publishedDateIso) <= nowMs)
    .map(article => '  <url><loc>' + escapeXml(OFFICIAL_ORIGIN + '/news/' + article.slug) + '</loc></url>');
  if (!archive.length) archive.push('  <url><loc>' + OFFICIAL_ORIGIN + '/news/</loc></url>');
  return news.replace('</urlset>', () => archive.join('\n') + '\n</urlset>');
}

function buildRobotsTxt() {
  return `User-agent: Mediapartners-Google
Allow: /

User-agent: Googlebot
Allow: /
Disallow: /admin
Disallow: /api/

User-agent: *
Allow: /
Disallow: /admin
Disallow: /api/

Sitemap: ${OFFICIAL_ORIGIN}/sitemap.xml
Sitemap: ${OFFICIAL_ORIGIN}/news-sitemap.xml
Sitemap: ${OFFICIAL_ORIGIN}/jobs-sitemap.xml
Sitemap: ${OFFICIAL_ORIGIN}/funding-sitemap.xml
Sitemap: ${OFFICIAL_ORIGIN}/guides-sitemap.xml
`;
}

function toIsoDateTime(value) {
  const trimmed = String(value || '').trim();
  const parsed = parseValidIsoDate(trimmed);
  if (!parsed) return null;
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(trimmed)) {
    return trimmed;
  }
  return parsed.toISOString();
}

function toRfc2822(value) {
  const parsed = parseValidIsoDate(value);
  return parsed ? parsed.toUTCString() : null;
}

function inferImageMime(url) {
  const lower = String(url || '').toLowerCase();
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.webp')) return 'image/webp';
  if (lower.endsWith('.avif')) return 'image/avif';
  return 'image/jpeg';
}

const STATIC_TOPIC_FEEDS = {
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

const WEBSUB_HUB_URL = 'https://pubsubhubbub.appspot.com/';

export function getEligibleStaticFeedArticles(list) {
  const deduped = deduplicateRawArticles(
    (Array.isArray(list) ? list : []).map((article) => ({
      ...article,
      publishedDate: article.publishedDate || article.publishedDateIso,
      updatedDate: article.updatedDate || article.updatedDateIso,
    }))
  ).map(normalizeStaticArticleRecord);

  return deduped.sort((a, b) => {
    const pubDiff =
      (parseValidIsoDate(b.publishedDateIso)?.getTime() || 0) -
      (parseValidIsoDate(a.publishedDateIso)?.getTime() || 0);
    if (pubDiff !== 0) return pubDiff;
    return (
      (parseValidIsoDate(b.updatedDateIso || b.publishedDateIso)?.getTime() || 0) -
      (parseValidIsoDate(a.updatedDateIso || a.publishedDateIso)?.getTime() || 0)
    );
  });
}

export function buildStaticRssFeedXml(articles, topicMeta = null, nowMs = Date.now()) {
  const sorted = getEligibleStaticFeedArticles(articles);
  const lastBuildDate = new Date(nowMs).toUTCString();
  const channelTitle = topicMeta ? topicMeta.title : 'NEF123123 — Navigant Economic Freedom News';
  const channelDescription = topicMeta
    ? topicMeta.description
    : 'Reporting, teaching and building. Captaining our own journey to total African liberation, wealth sovereignty and economic justice.';
  const selfUrl = `${OFFICIAL_ORIGIN}${topicMeta ? topicMeta.feedPath : '/rss.xml'}`;

  const seenGuids = new Set();
  const items = sorted
    .map((article) => {
      const pubRfc = toRfc2822(article.publishedDateIso);
      if (!pubRfc) return null;
      const canonicalUrl = `${OFFICIAL_ORIGIN}/news/${article.slug}`;
      if (seenGuids.has(canonicalUrl)) return null;
      seenGuids.add(canonicalUrl);

      const hasHttpImg =
        article.ogImageAbsolute.startsWith('https://') || article.ogImageAbsolute.startsWith('http://');
      const mime = inferImageMime(article.ogImageAbsolute);
      const mediaBlock = hasHttpImg
        ? `\n      <enclosure url="${escapeXml(article.ogImageAbsolute)}" type="${mime}" />\n      <media:content url="${escapeXml(article.ogImageAbsolute)}" medium="image" type="${mime}" />`
        : '';
      return `    <item>
      <title>${escapeXml(article.title)}</title>
      <link>${escapeXml(canonicalUrl)}</link>
      <guid isPermaLink="true">${escapeXml(canonicalUrl)}</guid>
      <pubDate>${escapeXml(pubRfc)}</pubDate>
      <category>${escapeXml(article.category)}</category>
      <description>${escapeXml(article.metaDescription)}</description>${mediaBlock}
    </item>`;
    })
    .filter(Boolean);

  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0"
     xmlns:atom="http://www.w3.org/2005/Atom"
     xmlns:media="http://search.yahoo.com/mrss/">
  <channel>
    <title>${escapeXml(channelTitle)}</title>
    <link>${escapeXml(`${OFFICIAL_ORIGIN}/`)}</link>
    <atom:link href="${escapeXml(selfUrl)}" rel="self" type="application/rss+xml" />
    <atom:link href="${escapeXml(WEBSUB_HUB_URL)}" rel="hub" />
    <description>${escapeXml(channelDescription)}</description>
    <language>en-za</language>
    <lastBuildDate>${escapeXml(lastBuildDate)}</lastBuildDate>
    <image>
      <url>${escapeXml(`${OFFICIAL_ORIGIN}/favicon.png`)}</url>
      <title>${escapeXml(channelTitle)}</title>
      <link>${escapeXml(`${OFFICIAL_ORIGIN}/`)}</link>
    </image>
${items.join('\n')}
  </channel>
</rss>
`;
}

export function buildStaticAtomFeedXml(articles) {
  const sorted = getEligibleStaticFeedArticles(articles);
  const updated =
    (sorted[0] && toIsoDateTime(sorted[0].updatedDateIso || sorted[0].publishedDateIso)) ||
    new Date().toISOString();
  const selfUrl = `${OFFICIAL_ORIGIN}/atom.xml`;

  const seenIds = new Set();
  const entries = sorted
    .map((article) => {
      const pubIso = toIsoDateTime(article.publishedDateIso);
      if (!pubIso) return null;
      const updIso = toIsoDateTime(article.updatedDateIso || article.publishedDateIso) || pubIso;
      const canonicalUrl = `${OFFICIAL_ORIGIN}/news/${article.slug}`;
      if (seenIds.has(canonicalUrl)) return null;
      seenIds.add(canonicalUrl);

      const hasHttpImg =
        article.ogImageAbsolute.startsWith('https://') || article.ogImageAbsolute.startsWith('http://');
      const mediaTag = hasHttpImg
        ? `\n    <media:content url="${escapeXml(article.ogImageAbsolute)}" medium="image" type="${inferImageMime(article.ogImageAbsolute)}" />`
        : '';
      return `  <entry>
    <id>${escapeXml(canonicalUrl)}</id>
    <title>${escapeXml(article.title)}</title>
    <link href="${escapeXml(canonicalUrl)}" rel="alternate" type="text/html" />
    <published>${escapeXml(pubIso)}</published>
    <updated>${escapeXml(updIso)}</updated>
    <category term="${escapeXml(article.category)}" />
    <author>
      <name>NEF123123 Editorial Desk</name>
      <uri>${escapeXml(`${OFFICIAL_ORIGIN}/`)}</uri>
    </author>
    <summary type="text">${escapeXml(article.metaDescription)}</summary>${mediaTag}
  </entry>`;
    })
    .filter(Boolean);

  return `<?xml version="1.0" encoding="UTF-8"?>
<feed xmlns="http://www.w3.org/2005/Atom"
      xmlns:media="http://search.yahoo.com/mrss/"
      xml:lang="en-ZA">
  <id>${escapeXml(`${OFFICIAL_ORIGIN}/`)}</id>
  <title>NEF123123 — Navigant Economic Freedom News</title>
  <subtitle>Reporting, teaching and building. Captaining our own journey to total African liberation, wealth sovereignty and economic justice.</subtitle>
  <link href="${escapeXml(`${OFFICIAL_ORIGIN}/`)}" rel="alternate" type="text/html" />
  <link href="${escapeXml(selfUrl)}" rel="self" type="application/atom+xml" />
  <link href="${escapeXml(WEBSUB_HUB_URL)}" rel="hub" />
  <updated>${escapeXml(updated)}</updated>
  <icon>${escapeXml(`${OFFICIAL_ORIGIN}/favicon.png`)}</icon>
  <logo>${escapeXml(`${OFFICIAL_ORIGIN}/favicon.png`)}</logo>
  <rights>© NEF123123 — Navigant Economic Freedom</rights>
${entries.join('\n')}
</feed>
`;
}

export function buildStaticJsonFeed(articles) {
  const sorted = getEligibleStaticFeedArticles(articles);
  const seenIds = new Set();
  const items = sorted
    .map((article) => {
      const pubIso = toIsoDateTime(article.publishedDateIso);
      if (!pubIso) return null;
      const updIso = toIsoDateTime(article.updatedDateIso || article.publishedDateIso) || pubIso;
      const canonicalUrl = `${OFFICIAL_ORIGIN}/news/${article.slug}`;
      if (seenIds.has(canonicalUrl)) return null;
      seenIds.add(canonicalUrl);

      const bodyParas = Array.isArray(article.paragraphs) ? article.paragraphs : [];
      const topics = Array.isArray(article.topics) ? article.topics : ['south-africa'];
      const keywords = Array.isArray(article.keywords) ? article.keywords : [article.category];
      return {
        id: canonicalUrl,
        url: canonicalUrl,
        ...(article.externalUrl ? { external_url: article.externalUrl } : {}),
        title: article.title,
        summary: article.metaDescription,
        content_text: bodyParas.length > 0 ? bodyParas.join('\n\n') : article.metaDescription,
        image: article.ogImageAbsolute,
        date_published: pubIso,
        date_modified: updIso,
        language: 'en-ZA',
        tags: Array.from(new Set([article.category, ...topics, ...keywords])),
        authors: [
          {
            name: article.source || 'NEF123123 Editorial Desk',
            url: `${OFFICIAL_ORIGIN}/`,
          },
        ],
      };
    })
    .filter(Boolean);

  return {
    version: 'https://jsonfeed.org/version/1.1',
    title: 'NEF123123 — Navigant Economic Freedom News',
    home_page_url: `${OFFICIAL_ORIGIN}/`,
    feed_url: `${OFFICIAL_ORIGIN}/feed.json`,
    description:
      'Reporting, teaching and building. Captaining our own journey to total African liberation, wealth sovereignty and economic justice.',
    language: 'en-ZA',
    icon: `${OFFICIAL_ORIGIN}/favicon.png`,
    favicon: `${OFFICIAL_ORIGIN}/favicon.ico`,
    authors: [
      {
        name: 'NEF123123 Editorial Desk',
        url: `${OFFICIAL_ORIGIN}/`,
      },
    ],
    hubs: [
      {
        type: 'WebSub',
        url: WEBSUB_HUB_URL,
      },
    ],
    items,
  };
}

const isDirectExecution =
  process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isDirectExecution) {
  fs.mkdirSync(newsDir, { recursive: true });
  fs.mkdirSync(publicDir, { recursive: true });
  fs.mkdirSync(path.join(rootDir, 'rss'), { recursive: true });
  fs.mkdirSync(path.join(publicDir, 'rss'), { recursive: true });

  for (const article of ARTICLES) {
    const html = buildArticleHtml(article);
    writeFileIfChanged(path.join(newsDir, `${article.slug}.html`), html);
  }

  writeFileIfChanged(path.join(newsDir, 'index.html'), buildNewsArchiveHtml());

  const removedOrphans = removeOrphanedNewsHtml(
    newsDir,
    ARTICLES.map((article) => article.slug)
  );

  const generationNowMs = Date.now();

  const sitemapXml = buildSitemapXml();
  writeFileIfChanged(path.join(rootDir, 'sitemap.xml'), sitemapXml);
  writeFileIfChanged(path.join(publicDir, 'sitemap.xml'), sitemapXml);

  const newsSitemapXml = buildNewsSitemapXml(generationNowMs);
  writeFileIfChanged(path.join(rootDir, 'news-sitemap.xml'), newsSitemapXml);
  writeFileIfChanged(path.join(publicDir, 'news-sitemap.xml'), newsSitemapXml);

  const rssXml = buildStaticRssFeedXml(ARTICLES, null, generationNowMs);
  writeFileIfChanged(path.join(rootDir, 'rss.xml'), rssXml);
  writeFileIfChanged(path.join(publicDir, 'rss.xml'), rssXml);
  for (const [topicKey, topicMeta] of Object.entries(STATIC_TOPIC_FEEDS)) {
    const topicArticles = ARTICLES.filter(
      (a) => Array.isArray(a.topics) && a.topics.includes(topicKey)
    );
    const topicRssXml = buildStaticRssFeedXml(topicArticles, topicMeta, generationNowMs);
    writeFileIfChanged(path.join(rootDir, 'rss', `${topicKey}.xml`), topicRssXml);
    writeFileIfChanged(path.join(publicDir, 'rss', `${topicKey}.xml`), topicRssXml);
  }

  const atomXml = buildStaticAtomFeedXml(ARTICLES);
  writeFileIfChanged(path.join(rootDir, 'atom.xml'), atomXml);
  writeFileIfChanged(path.join(publicDir, 'atom.xml'), atomXml);

  const jsonFeedStr = `${JSON.stringify(buildStaticJsonFeed(ARTICLES), null, 2)}\n`;
  writeFileIfChanged(path.join(rootDir, 'feed.json'), jsonFeedStr);
  writeFileIfChanged(path.join(publicDir, 'feed.json'), jsonFeedStr);

  const robotsTxt = buildRobotsTxt();
  writeFileIfChanged(path.join(rootDir, 'robots.txt'), robotsTxt);
  writeFileIfChanged(path.join(publicDir, 'robots.txt'), robotsTxt);

  const rootCnamePath = path.join(rootDir, 'CNAME');
  if (fs.existsSync(rootCnamePath)) {
    const cnameContent = fs.readFileSync(rootCnamePath, 'utf8');
    writeFileIfChanged(path.join(publicDir, 'CNAME'), cnameContent);
  }
  writeFileIfChanged(path.join(rootDir, '.nojekyll'), '');
  writeFileIfChanged(path.join(publicDir, '.nojekyll'), '');

  // Keep the static root and Vite's public directory aligned with the verified account.
  const account = fs.readFileSync(path.join(rootDir, 'index.html'), 'utf8')
    .match(/<meta name="google-adsense-account" content="ca-(pub-[0-9]{16})">/)?.[1];
  if (account !== 'pub-7782426836472981') throw new Error('Check AdSense account before deployment');
  const publicAds = path.join(publicDir, 'ads.txt');
  const rootAds = path.join(rootDir, 'ads.txt');
  const ads = fs.readFileSync(fs.existsSync(publicAds) ? publicAds : rootAds, 'utf8');
  if (!ads.split(/\r?\n/).includes('google.com, ' + account + ', DIRECT, f08c47fec0942fa0')) {
    throw new Error('Missing Google seller record in ads.txt');
  }
  writeFileIfChanged(rootAds, ads);
  writeFileIfChanged(publicAds, ads);

  const publicConsentPath = path.join(publicDir, 'consent-manager.js');
  const rootConsentPath = path.join(rootDir, 'consent-manager.js');
  if (fs.existsSync(publicConsentPath)) {
    writeFileIfChanged(rootConsentPath, fs.readFileSync(publicConsentPath, 'utf8'));
  } else if (fs.existsSync(rootConsentPath)) {
    writeFileIfChanged(publicConsentPath, fs.readFileSync(rootConsentPath, 'utf8'));
  }

  const publicSocialCardPath = path.join(publicDir, 'nef123123-social-card.png');
  const rootSocialCardPath = path.join(rootDir, 'nef123123-social-card.png');
  if (fs.existsSync(publicSocialCardPath)) {
    const cardBuf = fs.readFileSync(publicSocialCardPath);
    if (!fs.existsSync(rootSocialCardPath) || !fs.readFileSync(rootSocialCardPath).equals(cardBuf)) {
      fs.writeFileSync(rootSocialCardPath, cardBuf);
    }
  } else if (fs.existsSync(rootSocialCardPath)) {
    fs.writeFileSync(publicSocialCardPath, fs.readFileSync(rootSocialCardPath));
  }

  const rootWirePath = path.join(rootDir, 'data', 'live-trending-wire.json');
  const publicWireDir = path.join(publicDir, 'data');
  const publicWirePath = path.join(publicWireDir, 'live-trending-wire.json');
  fs.mkdirSync(publicWireDir, { recursive: true });
  if (fs.existsSync(rootWirePath)) {
    writeFileIfChanged(publicWirePath, fs.readFileSync(rootWirePath, 'utf8'));
  } else {
    const { runDailyWireUpdate } = await import('./update-daily-wire.mjs');
    await runDailyWireUpdate({ skipNetwork: true });
  }

  const rootAdsPath = path.join(rootDir, 'data', 'live-trending-ads.json');
  const publicAdsPath = path.join(publicWireDir, 'live-trending-ads.json');
  if (fs.existsSync(rootAdsPath)) {
    const adsJson = fs.readFileSync(rootAdsPath, 'utf8');
    writeFileIfChanged(publicAdsPath, adsJson);
    const { syncIndexHtmlLiveTrendingAds } = await import('./update-daily-ads.mjs');
    syncIndexHtmlLiveTrendingAds(JSON.parse(adsJson));
  } else {
    const { runDailyAdsUpdate } = await import('./update-daily-ads.mjs');
    await runDailyAdsUpdate({ skipNetwork: true });
  }

  const { syncPropertySnapshotAndHomepage } = await import('./update-daily-real-estate.mjs');
  syncPropertySnapshotAndHomepage();

  console.log(
    `Generated ${ARTICLES.length} deduplicated Google News/Discover-ready static news pages, news/index.html archive (removed ${removedOrphans.length} orphaned HTML file(s)), sitemap.xml, news-sitemap.xml, rss.xml, atom.xml, feed.json, topic RSS feeds, live-trending-wire.json, live-trending-ads.json, and robots.txt in root and public/ from data/articles-catalog.json.`
  );
}
