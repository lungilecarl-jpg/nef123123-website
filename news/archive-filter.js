import {createJsonFeedClient, createRefreshGate, startVisibleRefresh, httpsUrl} from '../live-feed-resilience.js';

import {readSavedStories, saveButton, paintSaveButton, onListChange} from '../saved-stories.js';

// A failed script must leave the complete archive readable. Search stays on this device.
const controls = document.querySelector('.archive-tools');
const search = document.getElementById('archiveSearch');
const reset = document.getElementById('archiveClear');
const count = document.getElementById('archiveCount');
const topics = [...controls.querySelectorAll('[data-topic]')];
const normalize = value => value.toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();
const stories = [...document.querySelectorAll('.archive-card')].map(card => ({
  card,
  topics: card.dataset.topics.split(' '),
  text: normalize([card.dataset.topics, ...[...card.querySelectorAll('h2, p, .archive-card-cat')]
    .map(node => node.textContent)].join(' '))
}));

const savedTab = controls.querySelector('[data-topic="saved"]');
const savedHint = document.getElementById('savedHint');
for (const story of stories) {
  const heading = story.card.querySelector('h2 a');
  story.slug = heading.pathname.split('/').pop();
  story.button = saveButton(story.slug, heading.textContent.trim(), ok => {
    if (!ok) {
      count.textContent = 'Unable to update saved stories. Check browser storage and try again.';
      return;
    }
    const visible = stories.filter(item => !item.card.hidden);
    const index = visible.indexOf(story);
    render();
    if (story.card.hidden) {
      // Keep keyboard focus in the list when a saved card disappears.
      (visible[index + 1]?.button || visible[index - 1]?.button || savedTab).focus();
    }
  });
  story.card.append(story.button);
}

// Publisher dispatches are separate from the searchable NEF123123 archive.
const bulletin = document.createElement('section');
bulletin.className = 'archive-bulletin';
bulletin.hidden = true;
bulletin.setAttribute('aria-label', 'Latest publisher reports');
controls.after(bulletin);
const feeds = createJsonFeedClient();
const editions = new Map();
function showBulletin(topic) {
  const key = topic === 'africa' ? 'live-africa' : 'live-trending-wire';
  const edition = editions.get(key);
  bulletin.hidden = !!search.value.trim() || !['', 'africa'].includes(topic) || !edition;
  if (bulletin.hidden || bulletin.contains(document.activeElement) ||
      (bulletin.dataset.edition?.startsWith(key) && bulletin.matches(':hover'))) return;
  if (bulletin.dataset.edition === edition.id) return;
  const heading = document.createElement('h2');
  heading.textContent = topic ? 'Latest from Africa' : 'Latest news';
  const links = edition.items.map(item => {
    const link = document.createElement('a');
    link.href = item.url;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    const source = document.createElement('span');
    source.textContent = item.publisherName + ' · ' + new Date(item.publishedAt).toLocaleString('en-ZA', {
      timeZone:'Africa/Johannesburg', day:'numeric', month:'short', hour:'2-digit', minute:'2-digit'
    }) + ' SAST';
    link.append(source, item.title);
    return link;
  });
  bulletin.replaceChildren(heading, ...links);
  bulletin.dataset.edition = edition.id;
}

function render() {
  const requested = new URL(location.href).searchParams.get('topic');
  const active = topics.find(link => link.dataset.topic === requested) || topics[0];
  for (const link of topics) {
    if (link === active) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  }
  const topic = active.dataset.topic;
  showBulletin(topic);
  const saved = readSavedStories();
  const savedCount = stories.filter(item => saved?.has(item.slug)).length;
  savedTab.textContent = 'Saved (' + savedCount + ')';
  const savedOnly = topic === 'saved';
  savedHint.hidden = !savedOnly;
  const terms = normalize(search.value).split(' ');
  let shown = 0;
  for (const item of stories) {
    paintSaveButton(item.button, saved);
    const inTopic = savedOnly ? saved?.has(item.slug) : !topic || item.topics.includes(topic);
    item.card.hidden = !inTopic || !terms.every(term => item.text.includes(term));
    if (!item.card.hidden) shown++;
  }
  if (savedOnly) {
    count.textContent = !saved ? 'Browser storage is unavailable. Check your browser settings.'
      : !savedCount ? 'No saved stories yet. Choose All stories and tap Save on a report.'
      : !shown ? 'No saved stories match this search. Try another keyword.'
      : shown + (shown === 1 ? ' saved story' : ' saved stories');
    return;
  }
  count.textContent = shown ? shown + (shown === 1 ? ' story' : ' stories') +
    (topic ? ' in ' + active.textContent : ' in the archive') : 'No matching stories. Try another keyword or reset the filters.';
}

function selectTopic(topic) {
  const url = new URL(location.href);
  if (topic) url.searchParams.set('topic', topic);
  else url.searchParams.delete('topic');
  if (url.href !== location.href) history.pushState(null, '', url);
  render();
}

topics.forEach(link => link.addEventListener('click', event => {
  if (event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  if (link === savedTab) search.value = '';
  selectTopic(link.dataset.topic);
}));
search.addEventListener('input', render);
reset.addEventListener('click', () => {
  search.value = '';
  selectTopic('');
  search.focus();
});
window.addEventListener('popstate', render);
onListChange(render);
render();
controls.hidden = false;

const refreshHeadlines = createRefreshGate(async () => {
  await Promise.allSettled(['live-trending-wire','live-africa'].map(async key => {
    const snapshot = await feeds.get('/data/' + key + '.json', {cache:'no-cache'});
    const time = Date.parse(snapshot.updatedAt);
    const items = snapshot.items.filter(item =>
      item?.desk === 'Breaking News Wire' && ['critical','high'].includes(item.priority) &&
      httpsUrl(item.url) && item.title && Date.parse(item.publishedAt) <= time
    ).slice(0,3);
    if (items.length && time > (editions.get(key)?.time || 0)) {
      editions.set(key, {items, time, id:key+time});
    }
  }));
  showBulletin(controls.querySelector('[aria-current="page"]').dataset.topic);
}, {intervalMs:59000});
startVisibleRefresh(refreshHeadlines, 60000);
