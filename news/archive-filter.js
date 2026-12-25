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

function render() {
  const requested = new URL(location.href).searchParams.get('topic');
  const active = topics.find(link => link.dataset.topic === requested) || topics[0];
  for (const link of topics) {
    if (link === active) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  }
  const topic = active.dataset.topic;
  const terms = normalize(search.value).split(' ');
  let shown = 0;
  for (const item of stories) {
    item.card.hidden = !!(topic && !item.topics.includes(topic)) || !terms.every(term => item.text.includes(term));
    if (!item.card.hidden) shown++;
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
  selectTopic(link.dataset.topic);
}));
search.addEventListener('input', render);
reset.addEventListener('click', () => {
  search.value = '';
  selectTopic('');
  search.focus();
});
window.addEventListener('popstate', render);
window.addEventListener('pageshow', render);
render();
controls.hidden = false;
