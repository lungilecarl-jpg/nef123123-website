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
export function orderEdition(sorted, now = Date.now()) {
  const seen=new Set(), pool=[];
  for(const item of sorted) {
    // Reject future-dated reports before duplicate matching (allow small clock drift).
    if (Date.parse(item.publishedAt) > now + 5*60000) continue;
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
  // Reserve the lead for a breaking SA report from the last six hours.
  const breaking=recent.find(i=>i.priority==='critical' && now-Date.parse(i.publishedAt)<6*3600000 &&
    !retrospective(i) && (saFocus.test(i.title+' '+(i.summary||'')) || /south africa|national/i.test(i.category||'')));
  add(breaking || recent[0]);
  const targets={national:4,parliament:4,africa:3,world:3,community:2};
  // Prefer today's reports. Relax quotas only when a beat has too little coverage.
  for(const hours of [6,24,72]) {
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
  // Don't let publisher caps place yesterday's stories ahead of fresh ones.
  const band=i=>{const h=(now-Date.parse(i.publishedAt))/3600000;return h<6?0:h<24?1:h<72?2:3};
  return [...chosen,...pool.filter(item=>!chosen.has(item))].sort((a,b)=>band(a)-band(b));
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

// Keep the featured New Year report and the retired recall out of the wire.
// Avoid inserting a second copy when the live feed or static page refreshes.
export function placeRecallBrief(items) {
  return (items || []).filter(item => item.slug !== 'eff-2027-sizofundangenkani' && !item.url?.includes('/news/eff-2027-sizofundangenkani') &&
    item.id !== 'desk:eff-arya-enalapril-recall' &&
    !item.url?.includes('/brief/eff-arya-enalapril-recall/') &&
    !(/\bEFF\b/i.test(item.title) && /enalapril/i.test(item.title)));
}
