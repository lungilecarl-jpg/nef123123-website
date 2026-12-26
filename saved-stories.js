// Only explicit selections of permanent NEF articles belong in this browser's list.
const key = 'nef.saved-stories.v1';
const slugPattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const listUrl = '/news/?topic=saved';

export function readSavedStories() {
  try {
    const values = JSON.parse(localStorage.getItem(key) || '[]');
    if (!Array.isArray(values)) return new Set();
    return new Set(values.filter(slug => typeof slug === 'string' && slugPattern.test(slug)));
  } catch {
    return null;
  }
}

function toggleStory(slug) {
  const saved = readSavedStories();
  if (!saved || !slugPattern.test(slug)) return false;
  if (saved.has(slug)) saved.delete(slug);
  else saved.add(slug);
  try {
    if (saved.size) localStorage.setItem(key, JSON.stringify([...saved]));
    else localStorage.removeItem(key);
    return true;
  } catch {
    return false;
  }
}

export function onListChange(refresh) {
  window.addEventListener('storage', event => {
    if (event.key === key || event.key === null) refresh();
  });
  window.addEventListener('pageshow', refresh);
}

export function paintSaveButton(button, saved) {
  const selected = saved?.has(button.dataset.saveStory) || false;
  button.classList.toggle('is-saved', selected);
  const label = selected ? 'Remove' : button.closest('.archive-card') ? 'Save' : 'Save story';
  button.querySelector('span').textContent = label;
  button.setAttribute('aria-label', label + (selected ? ' from saved stories' : ' in this browser') +
    ' — ' + button.dataset.title);
}

export function saveButton(slug, title, onChange) {
  const button = document.createElement('button');
  button.type = 'button';
  button.dataset.saveStory = slug;
  button.dataset.title = title;
  button.innerHTML = '<svg aria-hidden="true" width="16" height="20" viewBox="0 0 16 20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"><path d="M2 2h12v16l-6-4-6 4z"/></svg><span></span>';
  button.addEventListener('click', () => onChange(toggleStory(slug)));
  return button;
}

function updateReaderControls() {
  const saved = readSavedStories();
  document.querySelectorAll('.story-share [data-save-story]').forEach(button => paintSaveButton(button, saved));
  document.querySelectorAll('[data-saved-link]').forEach(link => {
    link.textContent = 'Saved (' + (saved?.size || 0) + ')';
    link.hidden = !!link.closest('.archive-shortcuts') && !saved?.size;
  });
}

export function initReadingList() {
  const shortcuts = document.querySelector('.archive-shortcuts');
  if (shortcuts) {
    const link = document.createElement('a');
    link.href = listUrl;
    link.dataset.savedLink = '';
    shortcuts.append(link);
  }
  onListChange(updateReaderControls);
  updateReaderControls();
}

export function addReaderSave(group, title) {
  const match = /^https:\/\/www\.nef123123\.co\.za\/news\/([a-z0-9-]+)$/.exec(group.dataset.url);
  if (!match || !slugPattern.test(match[1])) return;
  const status = group.querySelector('[role="status"]');
  const link = document.createElement('a');
  link.href = listUrl;
  link.dataset.savedLink = '';
  const button = saveButton(match[1], title, ok => {
    updateReaderControls();
    status.textContent = !ok ? 'Could not update saved stories. Check browser storage or copy the link.'
      : button.classList.contains('is-saved') ? 'Saved in this browser. Open Saved to read it later.'
      : 'Removed from saved stories.';
  });
  group.setAttribute('aria-label', 'Share or save this story');
  status.before(button, link);
  updateReaderControls();
}
