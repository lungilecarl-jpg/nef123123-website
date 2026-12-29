import {newsPublishers} from '../news-edition.js';
// Preserve the minimum needed to resolve a shared URL after the wire rotates.
// This index is a build input. Browsers only download a lookup for the current edition.
import {createHash} from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const origin = 'https://www.nef123123.co.za';
const root = fileURLToPath(new URL('../', import.meta.url));
const publishers = new Map([...Object.entries(newsPublishers),
  ['bbc.co.uk', 'BBC News'], ['bbc.com', 'BBC News'], ['france24.com', 'France 24'],
  ['dailymaverick.co.za', 'Daily Maverick'], ['citizen.co.za', 'The Citizen'],
  ['businesstech.co.za', 'BusinessTech'], ['sabcnews.com', 'SABC News']
]);
const photos = new Set(['ichef.bbci.co.uk', 's.france24.com', 'cdn.dailymaverick.co.za',
  'media.citizen.co.za', 'businesstech.co.za', 'www.sabcnews.com']);
const format = new Intl.DateTimeFormat('en-ZA', {timeZone:'Africa/Johannesburg',
  day:'numeric', month:'long', year:'numeric', hour:'2-digit', minute:'2-digit'});
const escape = value => String(value).replace(/[&<>"']/g, c =>
  ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'}[c]));

function secureUrl(value) {
  try {
    const url = new URL(value);
    if (url.protocol === 'https:' && !url.port && !url.username && !url.password) return url;
  } catch {}
  return null;
}

export function reportRecord(item, region) {
  const url = secureUrl(item.url);
  const publisher = url && publishers.get(url.hostname.replace(/^www\./, ''));
  const title = typeof item.title === 'string' && item.title.trim();
  const date = Date.parse(item.publishedAt);
  if (!publisher || !title || !Number.isFinite(date) || url.pathname === '/' ||
      item.slug || item.isInternalArticle || item.desk !== 'Breaking News Wire' ||
      !['high', 'critical'].includes(item.priority)) return null;
  url.hash = '';
  for (const key of [...url.searchParams.keys()]) {
    if (/^(utm_|at_|fbclid$|gclid$)/i.test(key)) url.searchParams.delete(key);
  }
  const id = createHash('sha256').update(url.href).digest('hex').slice(0,20);
  const photo = secureUrl(item.imageUrl);
  return {id, publisher, title, url:url.href, publishedAt:new Date(date).toISOString(),
    region, image:photo && photos.has(photo.hostname) ? photo.href : ''};
}

// Preserve a change timestamp across builds. A photo, score or position change
// must never regenerate alerts for an unchanged story.
function contentId(id, title, summary) {
  const content = [title,summary].map(text => String(text || '').normalize('NFKC')
    .toLowerCase().replace(/\s+/g,' ').trim());
  return createHash('sha256').update(JSON.stringify([id,...content])).digest('hex').slice(0,20);
}

export function collectReports(previous, editions, now = Date.now()) {
  const links = new Map();
  const current = {};
  for (const record of previous) {
    const validated = reportRecord({...record, desk:'Breaking News Wire', priority:'high'}, record.region);
    if (!validated || validated.id !== record.id) throw Error('Invalid saved publisher link');
    if (/^[a-f0-9]{20}$/.test(record.revision)) validated.revision = record.revision;
    if (Number.isFinite(Date.parse(record.changedAt))) validated.changedAt = record.changedAt;
    links.set(record.id, validated);
  }
  for (const [region, items] of editions) {
    for (const item of items) {
      const record = reportRecord(item,region);
      if (!record) continue;
      const prior = links.get(record.id);
      record.revision = contentId(record.id,record.title,item.summary);
      record.priority = item.priority;
      record.summary = typeof item.summary==='string' ? item.summary.trim().slice(0,280) : '';
      const changed = prior && (prior.revision ? prior.revision !== record.revision : prior.title !== record.title);
      if (changed) record.changedAt = new Date(now).toISOString();
      else if (prior?.changedAt) record.changedAt = prior.changedAt;
      links.set(record.id,record);
      current[item.url] = record.id;
    }
  }
  return {links, current};
}

// Only owner-approved videos belong here. Keep them separate from the rotating wire.
function addApprovedVideos(links, active) {
  const approved = JSON.parse(fs.readFileSync(path.join(root,'data/approved-social.json'),'utf8'));
  for (const post of approved) {
    if (!/^https:\/\/www\.facebook\.com\/reel\/\d+\/$/.test(post.facebook) ||
        !/^https:\/\/www\.instagram\.com\/nef123123\/reel\/[\w-]+\/$/.test(post.instagram) ||
        !/^\/assets\/news\/[a-z0-9-]+\.jpg$/.test(post.image) ||
        !Number.isFinite(Date.parse(post.publishedAt)) || !post.title || !post.summary)
      throw Error('Invalid approved video');
    const id = createHash('sha256').update(post.facebook).digest('hex').slice(0,20);
    if (links.has(id)) throw Error('Duplicate approved video');
    links.set(id, {...post, id, video:true, publisher:'NEF123123', priority:'high',
      revision:contentId(id,post.title,post.summary), image:origin + post.image});
    active.add(id);
  }
}

function videoBody(record,date) {
  return `<div class="video-report">
        <a class="video-cover" href="${escape(record.facebook)}" target="_blank" rel="noopener noreferrer" aria-label="Watch this video on Facebook">
          <img src="${escape(new URL(record.image).pathname)}" width="540" height="960" alt="">
        </a>
        <div>
          <div class="brief-info">NEF123123 · Video</div>
          <h1>${escape(record.title)}</h1>
          <p>Published <time datetime="${escape(record.publishedAt)}">${date}</time></p>
          <p class="brief-summary">${escape(record.summary)}</p>
          <a class="brief-original" href="${escape(record.facebook)}" target="_blank" rel="noopener noreferrer">Watch on Facebook ↗</a>
          <a class="brief-original" href="${escape(record.instagram)}" target="_blank" rel="noopener noreferrer">Watch on Instagram ↗</a>
        </div>
      </div>`;
}

export function reportPage(record, css, current) {
  const {id, url, title, publisher, publishedAt, region, image} = record;
  const canonical = origin + '/brief/' + id + '/';
  const date = format.format(new Date(publishedAt)) + ' SAST';
  const description = record.video ? record.summary : publisher + ' · ' + date + '. Open the original report and explore more headlines on NEF123123.';
  return `<!doctype html>
<html lang="en-ZA">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="robots" content="${record.video ? 'index' : 'noindex'},follow">
  <title>${escape(title)} | NEF123123</title>
  <link rel="canonical" href="${canonical}">
  <meta property="og:url" content="${canonical}">
  <meta property="og:type" content="website">
  <meta property="og:site_name" content="NEF123123">
  <meta property="og:title" content="${escape(title)}">
  <meta property="og:description" content="${escape(description)}">
  <meta property="og:image" content="${escape(image || origin+'/nef123123-social-card.png')}">
  <meta name="description" content="${escape(description)}">
  <meta name="twitter:card" content="summary_large_image">
  <link rel="stylesheet" href="${css}">
  <script defer src="/consent-manager.js" data-no-ads></script>
</head>
<body class="brief-page">
  <main>
    <a class="brand" href="/" aria-label="NEF123123 home"><span class="brand-mark"><span class="mark-nef">NEF</span><span class="mark-num">123123</span></span></a>
    <article>
      ${record.video ? videoBody(record,date) : `<div class="brief-info">${current ? 'Publisher report' : 'From the archive'} · ${region==='africa'?'Africa':'News'}</div>
      <h1>${escape(title)}</h1>
      <p><strong>${escape(publisher)}</strong> · <time datetime="${publishedAt}">${date}</time></p>
      ${image ? `<img src="${escape(image)}" alt="" referrerpolicy="no-referrer" onerror="this.hidden=true">` : ''}
      ${record.changedAt ? `<p>Updated <time datetime="${escape(record.changedAt)}">${format.format(new Date(record.changedAt))} SAST</time></p>` : ''}
      ${record.summary && record.summary!==title ? `<p class="brief-summary">${escape(record.summary)}</p>` : ''}
      <a href="${escape(url)}" class="brief-original" rel="external noopener noreferrer">Read the report at ${escape(publisher)} ↗</a>
      <p class="brief-note">This headline comes from ${escape(publisher)}. The full report opens on the publisher’s website.</p>`}
    </article>
    <nav aria-label="Explore NEF123123">
      <a href="/#newsAlerts">News alerts</a>
      <a href="/#latest-news">Latest news →</a><a href="/#africa">Africa →</a><a href="/news/">NEF123123 stories →</a>
    </nav>
    <button type="button" id="openConsentSettingsBtn" data-consent-open="true">Privacy &amp; cookie settings</button>
  </main>
</body>
</html>\n`;
}

export function newsAlerts(links,active,catalog) {
  const alerts = [...links.values()].filter(row => active.has(row.id)).map(row => ({
    id:row.revision, path:'/brief/'+row.id+'/', title:row.title, priority:row.priority,
    publishedAt:row.changedAt || row.publishedAt, updated:!!row.changedAt
  }));
  for(const article of catalog) {
    if (!/^[a-z0-9-]+$/.test(article.slug) || !article.title) continue;
    const updated = Date.parse(article.updatedDate) > Date.parse(article.publishedDate);
    alerts.push({id:contentId(article.slug,article.title,article.paragraphs?.join(' ')),
      path:'/news/'+article.slug, title:article.title, priority:'high', updated,
      publishedAt:updated ? article.updatedDate : article.publishedDate});
  }
  return alerts.sort((a,b)=>Date.parse(b.publishedAt)-Date.parse(a.publishedAt));
}

function run() {
  const archive = path.join(root,'data/report-links.json');
  const previous = fs.existsSync(archive) ? JSON.parse(fs.readFileSync(archive,'utf8')) : [];
  const editions = ['live-trending-wire','live-africa'].map(file => [
    file==='live-africa'?'africa':'news',
    JSON.parse(fs.readFileSync(path.join(root,'data',file+'.json'),'utf8')).items
  ]);
  const {links,current} = collectReports(previous,editions);
  // Both branch-root publishing and the packaged Pages workflow can be live.
  // Generate the alert feed and the exact same landing pages in either mode.
  const remember = process.argv.includes('--remember');
  if (remember) {
    // One short record per report, no article text, images or visitor data.
    const records = [...links.values()].map(({id,url,title,publishedAt,region,revision,changedAt}) =>
      JSON.stringify({id,url,title,publishedAt,region,revision,changedAt}));
    fs.writeFileSync(archive,'[\n'+records.join(',\n')+'\n]\n');
  }
  const dist = remember ? root : path.join(root,'dist');
  const css = remember ? '/styles.css' : fs.readFileSync(path.join(dist,'news/index.html'),'utf8')
    .match(/href="(\/assets\/styles-[\w-]+\.css)"/)?.[1];
  if (!css) throw Error('Article stylesheet is missing');
  const active = new Set(Object.values(current));
  addApprovedVideos(links,active);
  const catalog = JSON.parse(fs.readFileSync(path.join(root,'data/articles-catalog.json'),'utf8'));
  fs.writeFileSync(path.join(dist,'data/news-alerts.json'),JSON.stringify(newsAlerts(links,active,catalog)));
  for (const record of links.values()) {
    const dir = path.join(dist,'brief',record.id);
    fs.mkdirSync(dir,{recursive:true});
    fs.writeFileSync(path.join(dir,'index.html'),reportPage(record,css,active.has(record.id)).replace(/[ \t]+$/gm,''));
  }
  if (!remember) fs.writeFileSync(path.join(dist,'data/report-links.json'),JSON.stringify(current));
  console.log('Published '+active.size+' current report links and '+(links.size-active.size)+' archived links.');
}

if (process.argv[1] === fileURLToPath(import.meta.url)) run();
