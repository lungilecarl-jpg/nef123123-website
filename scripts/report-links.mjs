// Preserve the minimum needed to resolve a shared URL after the wire rotates.
// This index is a build input. Browsers only download a lookup for the current edition.
import {createHash} from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const origin = 'https://www.nef123123.co.za';
const root = fileURLToPath(new URL('../', import.meta.url));
const publishers = new Map([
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

export function collectReports(previous, editions) {
  const links = new Map();
  const current = {};
  for (const record of previous) {
    const validated = reportRecord({...record, desk:'Breaking News Wire', priority:'high'}, record.region);
    if (!validated || validated.id !== record.id) throw Error('Invalid saved publisher link');
    links.set(record.id, validated);
  }
  for (const [region, items] of editions) {
    for (const item of items) {
      const record = reportRecord(item,region);
      if (!record) continue;
      links.set(record.id,record);
      current[item.url] = record.id;
    }
  }
  return {links, current};
}

export function reportPage(record, css, current) {
  const {id, url, title, publisher, publishedAt, region, image} = record;
  const canonical = origin + '/brief/' + id + '/';
  const date = format.format(new Date(publishedAt)) + ' SAST';
  const description = publisher + ' · ' + date + '. Open the original report and explore more headlines on NEF123123.';
  return `<!doctype html>
<html lang="en-ZA">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="robots" content="noindex,follow">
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
      <div class="brief-info">${current ? 'Publisher report' : 'From the archive'} · ${region==='africa'?'Africa':'News'}</div>
      <h1>${escape(title)}</h1>
      <p><strong>${escape(publisher)}</strong> · <time datetime="${publishedAt}">${date}</time></p>
      ${image ? `<img src="${escape(image)}" alt="" referrerpolicy="no-referrer" onerror="this.hidden=true">` : ''}
      <a href="${escape(url)}" class="brief-original" rel="external noopener noreferrer">Read the report at ${escape(publisher)} ↗</a>
      <p class="brief-note">This headline comes from ${escape(publisher)}. The full report opens on the publisher’s website.</p>
    </article>
    <nav aria-label="Explore NEF123123">
      <a href="/#latest-news">Latest news →</a><a href="/#africa">Africa →</a><a href="/news/">NEF123123 stories →</a>
    </nav>
    <button type="button" id="openConsentSettingsBtn" data-consent-open="true">Privacy &amp; cookie settings</button>
  </main>
</body>
</html>\n`;
}

function run() {
  const archive = path.join(root,'data/report-links.json');
  const previous = fs.existsSync(archive) ? JSON.parse(fs.readFileSync(archive,'utf8')) : [];
  const editions = ['live-trending-wire','live-africa'].map(file => [
    file==='live-africa'?'africa':'news',
    JSON.parse(fs.readFileSync(path.join(root,'data',file+'.json'),'utf8')).items
  ]);
  const {links,current} = collectReports(previous,editions);
  if (process.argv.includes('--remember')) {
    // One short record per report, no article text, images or visitor data.
    const records = [...links.values()].map(({id,url,title,publishedAt,region}) =>
      JSON.stringify({id,url,title,publishedAt,region}));
    fs.writeFileSync(archive,'[\n'+records.join(',\n')+'\n]\n');
    return;
  }
  const dist = path.join(root,'dist');
  const css = fs.readFileSync(path.join(dist,'news/index.html'),'utf8')
    .match(/href="(\/assets\/styles-[\w-]+\.css)"/)?.[1];
  if (!css) throw Error('Article stylesheet is missing');
  const active = new Set(Object.values(current));
  for (const record of links.values()) {
    const dir = path.join(dist,'brief',record.id);
    fs.mkdirSync(dir,{recursive:true});
    fs.writeFileSync(path.join(dir,'index.html'),reportPage(record,css,active.has(record.id)));
  }
  fs.writeFileSync(path.join(dist,'data/report-links.json'),JSON.stringify(current));
  console.log('Published '+active.size+' current report links and '+(links.size-active.size)+' archived links.');
}

if (process.argv[1] === fileURLToPath(import.meta.url)) run();
