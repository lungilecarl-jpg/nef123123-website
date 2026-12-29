// One policy for the static page, refreshed cards and carousel.
export const newsPublishers = {
  'bbc.co.uk':'BBC News', 'bbc.com':'BBC News', 'france24.com':'France 24',
  'aljazeera.com':'Al Jazeera', 'groundup.org.za':'GroundUp', 'mg.co.za':'Mail & Guardian',
  'timeslive.co.za':'TimesLIVE', 'effonline.org':'EFF · Party statement',
  'sabcnews.com':'SABC News', 'citizen.co.za':'The Citizen',
  'dailymaverick.co.za':'Daily Maverick', 'businesstech.co.za':'BusinessTech'
};
export const saFocus = /\b(south africans?|south africa|pretoria|tshwane|durban|johannesburg|cape town|ramaphosa|julius malema|economic freedom fighters|eskom|sarb|sadc|afcfta|brics|southern africa)\b/i;
const politics = /\b(eff|economic freedom fighters|malema|parliament(?:ary)?|national assembly|ncop)\b/i;
const community = /\b(land (reform|redistribution|expropriation|restitution)|economic (freedom|justice)|sovereignty|nationalisation|insourcing|inequality|service delivery|community|social grants?|housing|poverty|jobs?|workers?|wages?|employment|unemployment|tuition|bursaries|education|healthcare|beneficiation)\b/i;
export function beat(item) {
  const text = item.title+' '+(item.summary||'');
  if (/^eff-site:/.test(item.id)||politics.test(text)) return 'parliament';
  if (/\| WORLD$/i.test(item.category)) return 'world';
  if (/\| AFRICA$/i.test(item.category)) return 'africa';
  return community.test(text) ? 'community' : 'national';
}
function linkKey(value) {
  try {
    const u=new URL(value);
    u.hash='';
    for(const k of [...u.searchParams.keys()]) if(/^(utm_|at_|fbclid$|gclid$)/i.test(k)) u.searchParams.delete(k);
    u.searchParams.sort();
    return u.href.replace(/\/$/,'');
  } catch {return value;}
}
export function publisherKey(item) {
  if(item.isInternalArticle) return 'NEF123123';
  try {
    const host=new URL(item.url||item.link).hostname.replace(/^www\./,'');
    return newsPublishers[host]||host;
  } catch {return item.publisherName||item.sourceName;}
}
export function orderEdition(sorted, now) {
  const seen=new Set(), pool=[];
  for(const item of sorted) {
    const title=item.title.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();
    const keys=[linkKey(item.externalUrl||item.url),title].filter(Boolean);
    if(keys.some(k=>seen.has(k))) continue;
    keys.forEach(k=>seen.add(k));
    pool.push(item);
  }
  const chosen=new Set(), counts=new Map();
  const add=item=>{
    if(!item||chosen.size>=16||chosen.has(item))return;
    const key=publisherKey(item);
    chosen.add(item);
    counts.set(key,(counts.get(key)||0)+1);
  };
  const recent=pool.filter(i=>now-Date.parse(i.publishedAt)<72*3600000);
  const retrospective=i=>/people of the year|year in review/i.test(i.title);
  recent.sort((a,b)=>Number(retrospective(a))-Number(retrospective(b)));
  add(recent[0]);
  const targets={national:4,parliament:4,africa:3,world:3,community:2};
  // Prefer today's reports. Relax quotas only when a beat has too little coverage.
  for(const hours of [24,72]) {
    const eligible=recent.filter(i=>now-Date.parse(i.publishedAt)<hours*3600000);
    for(const cap of [1,2,3,4]) {
      for(const item of eligible) {
        const section=beat(item);
        if((counts.get(publisherKey(item))||0)<cap &&
           [...chosen].filter(i=>beat(i)===section).length<targets[section]) add(item);
      }
    }
    for(let cap=1;cap<=4;cap++) for(const item of eligible)
      if((counts.get(publisherKey(item))||0)<cap) add(item);
  }
  for(let cap=5;cap<=16;cap++) for(const item of recent)
    if((counts.get(publisherKey(item))||0)<cap) add(item);
  return [...chosen,...pool.filter(item=>!chosen.has(item))];
}

export function matchesNewsTopic(item, topic) {
  const text = item.title + ' ' + (item.summary || '');
  switch (topic) {
    case 'eff': return /^eff-site:/.test(item.id) || /\b(eff|economic freedom fighters|julius malema|sinawo thambo|marshall dlamini|godrich gardee)\b/i.test(text);
    case 'parliament': return /\b(parliament(?:ary)?|national assembly|ncop|portfolio committee|national council of provinces)\b/i.test(text);
    case 'justice': return community.test(text) || /\b(land rights|economic empowerment|economic transformation|social justice|public ownership|minimum wage|food security|redistribution|economic inclusion|land tenure|land claims?|worker rights|basic income|african unity)\b/i.test(text);
    case 'africa': return /\| AFRICA$/i.test(item.category) || /\b(afcfta|african union|sadc|pan.african)\b/i.test(text);
    case 'world': return /\| WORLD$/i.test(item.category) || /\b(brics|g20|united nations|international trade|foreign policy|exports?|tariffs?)\b/i.test(text);
    default: return true;
  }
}

const recallBrief = {
  id: 'desk:eff-arya-enalapril-recall',
  title: 'EFF calls for free replacement medicine after Arya Enalapril recall',
  summary: 'The EFF wants affected patients to receive free medical assessments and safe replacement medicine. It has also asked the Health Minister to explain how falsified tablets reached South Africans.',
  publishedAt: '2026-12-29T09:31:53.000Z',
  url: '/brief/eff-arya-enalapril-recall/',
  imageUrl: '/assets/news/eff-arya-enalapril.jpg',
  imageAlt: 'EFF call for free replacement medicine after the Arya Enalapril recall',
  priority: 'high', desk: 'NEF123123 Intelligence Desk', publisherName: 'NEF123123 · Health',
  category: 'SOUTH AFRICA | HEALTH', isInternalArticle: true, directBrief: true
};

// Replace one slot only while the brief is fresher than a first-page report.
export function placeRecallBrief(items, pageSize) {
  if (!items?.length || items.some(item => item.id === recallBrief.id)) return items || [];
  const reports = items.filter(item => item.id !== recallBrief.id &&
    !item.url?.includes(recallBrief.url) && !(/\bEFF\b/i.test(item.title) && /enalapril/i.test(item.title)));
  const published = Date.parse(recallBrief.publishedAt);
  const front = reports.slice(0, pageSize);
  const oldest = front.reduce((idx, item, i) =>
    Date.parse(item.publishedAt) < (idx < 0 ? published : Date.parse(front[idx].publishedAt)) ? i : idx, -1);
  if (oldest < 0 && front.length === pageSize) return reports;
  if (oldest >= 0 && reports.length === items.length) reports.splice(oldest, 1);
  const pos = reports.findIndex(item => Date.parse(item.publishedAt) <= published);
  reports.splice(pos < 0 ? reports.length : pos, 0, recallBrief);
  return reports;
}
