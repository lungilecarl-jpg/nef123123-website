import { addReaderSave } from './saved-stories.js';

// Shared by the static page generator and the homepage reader.
// Never pass on a reader's query string, referral codes or fragment.
export function storyShareHtml(slug, title) {
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug || '')) return '';
  return shareControls('https://www.nef123123.co.za/news/' + slug, title);
}

export function reportShareHtml(id, title) {
  if (typeof id !== 'string' || !/^[0-9a-f]{20}$/.test(id)) return '';
  return shareControls('https://www.nef123123.co.za/brief/' + id + '/', title);
}

function shareControls(url, title) {
  const campaign = (source) => url + '?utm_source=' + source + '&utm_medium=social&utm_campaign=reader_share';
  const wa = encodeURIComponent(title + '\n' + campaign('whatsapp'));
  const fb = encodeURIComponent(campaign('facebook'));
  return `<div class="story-share" role="group" aria-label="Share this story" data-url="${url}">
    <a class="share-wa" href="https://wa.me/?text=${wa}" target="_blank" rel="noopener noreferrer">WhatsApp</a>
    <a class="share-fb" href="https://www.facebook.com/sharer/sharer.php?u=${fb}" target="_blank" rel="noopener noreferrer">Facebook</a>
    <button type="button" data-copy hidden>Copy link</button>
    <button type="button" data-native hidden>Share…</button>
    <span role="status"></span>
    <input type="text" aria-label="Story link to copy manually" readonly hidden>
  </div>`;
}

export function enableSharing(group, title) {
  if (!group) return;
  const url = group.dataset.url;
  const status = group.querySelector('[role="status"]');
  const manual = group.querySelector('input');
  const copy = group.querySelector('[data-copy]');
  const native = group.querySelector('[data-native]');
  addReaderSave(group, title);
  copy.hidden = false;
  copy.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(url);
      manual.hidden = true;
      status.textContent = 'Link copied';
    } catch {
      status.textContent = 'Select the link below and choose Copy.';
      manual.value = url;
      manual.hidden = false;
      manual.focus();
      manual.select();
    }
  });
  if (typeof navigator.share !== 'function') return;
  native.hidden = false;
  native.addEventListener('click', async () => {
    status.textContent = '';
    try {
      await navigator.share({ title, url });
    } catch (error) {
      if (error.name !== 'AbortError') status.textContent = 'Sharing is unavailable. Try Copy link.';
    }
  });
}
