import fs from 'node:fs';
import { africaEdition } from '../live-feed-resilience.js';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  DEFAULT_BREAKING_WIRE_FEEDS, BREAKING_NEWS_WIRE_SOURCE, fetchWireFeeds,
  canonicalCatalogToDeskCandidates, buildResilientWireSnapshot,
  syncIndexHtmlLiveTrendingCards, renderLiveTrendingMsnCardsHtml,
} from './update-daily-wire.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
export const AFRICA_FEEDS = [
  { id: 'bbc-africa', host: 'bbc.co.uk', publisherName: 'BBC News Africa', url: 'https://feeds.bbci.co.uk/news/world/africa/rss.xml' },
  { id: 'france24-africa', publisherName: 'France 24 Africa', url: 'https://www.france24.com/en/africa/rss' },
].map(feed => ({ ...feed, format: 'rss', category: 'BREAKING NEWS WIRE | AFRICA', requireImage: true }));

// Skip deployments for clock changes, feed counts and decaying scores alone.
export function editionKey(snapshot) {
  return JSON.stringify({
    slot: snapshot.focus?.slot, leads: snapshot.focus?.leads, focus: snapshot.focus?.ids,
    status: snapshot.sourceStatus.map(s => [s.id, s.status]),
    items: snapshot.items.map(({trendingScore, ...report}) => report),
  });
}

export function syncAfrica(html, snapshot) {
  const lead = snapshot.focus?.leads
    ? snapshot.focus.leads.map(id => snapshot.items.find(item => item.id === id)).filter(Boolean)
    : africaEdition(snapshot.items, Date.parse(snapshot.updatedAt)).lead;
  const focus = snapshot.focus
    ? snapshot.focus.ids.map(id => snapshot.items.find(item => item.id === id)).filter(Boolean)
    : africaEdition(snapshot.items, Date.parse(snapshot.updatedAt)).focus;
  for (const [section, attribute, items] of [['NEWS','live',lead], ['FOCUS','focus',focus]]) {
    const start = `<!-- AFRICA_${section}_START -->`;
    const end = `<!-- AFRICA_${section}_END -->`;
    const from = html.indexOf(start), to = html.indexOf(end);
    if (from < 0 || to <= from) throw new Error('Missing Africa ' + section + ' markers');
    const cards = renderLiveTrendingMsnCardsHtml({items}, 5)
      .replaceAll('data-live-trending-card="true"', `data-africa-${attribute}="true"`);
    html = html.slice(0, from + start.length) + '\n' + cards + '\n        ' + html.slice(to);
  }
  return html;
}

export async function refreshBreakingNews({dir = root, nowMs = Date.now(), fetchImpl = globalThis.fetch} = {}) {
  const index = path.join(dir, 'index.html');
  const catalog = JSON.parse(fs.readFileSync(path.join(dir, 'data/articles-catalog.json'), 'utf8'));
  const [news, africa] = await Promise.all([DEFAULT_BREAKING_WIRE_FEEDS, AFRICA_FEEDS]
    .map(feeds => fetchWireFeeds(feeds, {fetchImpl, nowMs})));
  const changed = [];
  for (const [name, results] of [['live-trending-wire', news], ['live-africa', africa]]) {
    const regional = name === 'live-africa';
    const file = 'data/' + name + '.json';
    const previous = fs.existsSync(path.join(dir, file))
      ? JSON.parse(fs.readFileSync(path.join(dir, file), 'utf8')) : null;
    const snapshot = buildResilientWireSnapshot(
      regional ? [] : canonicalCatalogToDeskCandidates(catalog), results, previous, nowMs, regional
    );
    if (regional && snapshot.items.length) {
      // If a publisher returns a truncated feed, keep recent published stories
      // available for the focus row without displacing the incoming leads.
      const current = new Set(snapshot.items.map(item => item.id));
      if (previous?.focus?.ids.length && snapshot.items.length < 12) {
        for (const item of previous.items) {
          if (snapshot.items.length >= 12) break;
          if (current.has(item.id) || nowMs - Date.parse(item.publishedAt) > 7*86400000) continue;
          snapshot.items.push(item);
          snapshot.counts.total++;
          snapshot.counts.breakingWire++;
          snapshot.counts[item.priority]++;
        }
      }
      const selectionTime = nowMs;
      snapshot.updateCadence = '6-hour editions with incoming breaking news';
      snapshot.focus = africaEdition(snapshot.items, selectionTime, previous?.focus).history;
    }
    console.log(name, snapshot.sourceStatus);
    if (!snapshot.items.length || (previous && editionKey(previous) === editionKey(snapshot))) continue;
    if (regional) {
      snapshot.title = 'NEF123123 Africa';
      snapshot.sources = [BREAKING_NEWS_WIRE_SOURCE];
      fs.writeFileSync(index, syncAfrica(fs.readFileSync(index, 'utf8'), snapshot));
    } else {
      syncIndexHtmlLiveTrendingCards(snapshot, index);
    }
    const content = JSON.stringify(snapshot, null, 2) + '\n';
    for (const prefix of ['', 'public']) fs.writeFileSync(path.join(dir, prefix, file), content);
    changed.push(name);
  }
  return changed;
}

// Retry previous deliveries even when the next feed check finds no changes.
// Only the production schedule may wake the sender. The sender always reads
// its own copy of the published edition and accepts no caller-supplied text.
async function retryNewsAlerts() {
  if (process.env.GITHUB_REPOSITORY !== 'lungilecarl-jpg/nef123123-website' ||
      process.env.GITHUB_REF !== 'refs/heads/main' || process.env.GITHUB_ACTIONS !== 'true') return;
  const signal = AbortSignal.timeout(45000);
  try {
    for (let i=0;i<100;i++) {
      const response = await fetch('https://nef123123-news-alerts.docilebasin512.chatgpt.site/refresh',
        {method:'POST',redirect:'error',signal});
      if (!response.ok) throw Error('Alert service unavailable');
      if (!(await response.json()).more) break;
    }
  } catch { console.warn('::warning::Delivery check deferred to next news refresh.'); }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  await Promise.all([refreshBreakingNews(),retryNewsAlerts()]);
}
