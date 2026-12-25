import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  DEFAULT_BREAKING_WIRE_FEEDS, BREAKING_NEWS_WIRE_SOURCE, fetchWireFeeds,
  canonicalCatalogToDeskCandidates, buildResilientWireSnapshot,
  syncIndexHtmlLiveTrendingCards, renderLiveTrendingMsnCardsHtml,
} from './update-daily-wire.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
export const AFRICA_FEEDS = [
  { id: 'bbc-africa', publisherName: 'BBC News Africa', url: 'https://feeds.bbci.co.uk/news/world/africa/rss.xml' },
  { id: 'france24-africa', publisherName: 'France 24 Africa', url: 'https://www.france24.com/en/africa/rss' },
].map(feed => ({ ...feed, format: 'rss', category: 'BREAKING NEWS WIRE | AFRICA', requireImage: true }));

// Skip deployments for clock changes, feed counts and decaying scores alone.
export function editionKey(snapshot) {
  return JSON.stringify({
    status: snapshot.sourceStatus.map(s => [s.id, s.status]),
    items: snapshot.items.map(({trendingScore, ...report}) => report),
  });
}

export function syncAfrica(html, snapshot) {
  const start = '<!-- AFRICA_NEWS_START -->';
  const end = '<!-- AFRICA_NEWS_END -->';
  const from = html.indexOf(start);
  const to = html.indexOf(end);
  if (from < 0 || to <= from) throw new Error('Missing Africa report markers');
  const cards = renderLiveTrendingMsnCardsHtml(snapshot, 4)
    .replaceAll('data-live-trending-card="true"', 'data-africa-live="true"');
  return html.slice(0, from + start.length) + '\n' + cards + '\n        ' + html.slice(to);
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
      regional ? [] : canonicalCatalogToDeskCandidates(catalog), results, previous, nowMs
    );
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

if (process.argv[1] === fileURLToPath(import.meta.url)) await refreshBreakingNews();
