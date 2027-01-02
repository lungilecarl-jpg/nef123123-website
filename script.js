import { placeRecallBrief, matchesNewsTopic, orderEdition } from './news-edition.js';
import './news-alerts.js';
import { MALEMA_PORTRAITS, malemaPortraitAt, affiliateStyleSlides, storePreviews, affiliateGrid, affiliateEdition, affiliateSlot, nextAffiliateChange } from './live-feed-resilience.js';
import { initReadingList } from './saved-stories.js';
import { storyShareHtml, reportShareHtml, enableSharing } from './story-sharing.js';
import { bindSwipeNavigation, bindCardDepth } from './portal-motion.js';
import { LATEST_NEWS_PAGE_SIZE, africaEdition, compareNewsReports, propertyFromWp, normalizePropertySnapshot, choosePropertySnapshot, propertySnapshotStatus, normalizePropertyItems, PROPERTY_SNAPSHOT_PATH, PROPERTY_CACHE_KEY, selectSaWireSlides, selectNewsSlides, rankNewsSlides, newsCaption, wpDate, validDate, httpsUrl, createJsonFeedClient, loadPublishedSnapshot, createLatestRequestGuard, selectSouthAfricaFixtures, createRefreshGate, startVisibleRefresh, createBoundedHeroDeck, createTimedFeedReader, mergeMarketFeedState, selectMarketQuoteRates, isUsableWeather, isElementInViewport, normalizeAffiliateProducts, affiliateSnapshotLabel, affiliateOfferDisplay, mergeAffiliateOffers } from './live-feed-resilience.js';
// Feed data may contain links from third parties. Preserve local routes and HTTPS only.
function safeStoryLink(value, fallback = '#top-stories') {
  if (typeof value !== 'string' || !value.trim() || /[\u0000-\u001f\u007f\\]/.test(value)) return fallback;
  try {
    const url = new URL(value, window.location.href);
    if (url.username || url.password) return fallback;
    if (url.protocol === 'https:' || (url.protocol === 'http:' && url.origin === window.location.origin)) return value;
  } catch {}
  return fallback;
}

const regeneratedImg = new URL('./src/assets/images/regenerated_image_1794523988514.jpg', import.meta.url).href;
const faoSchwarzImg = new URL('./src/assets/images/fao-schwarz-store-b0d0vnini.jpg', import.meta.url).href;
const malemaBombshellNamesImg = new URL('./src/assets/images/malema-bombshell-names.jpg', import.meta.url).href;
const partnerDeskImg = '/assets/nef-fast-brand.webp';
const coalitionFallbackImg = new URL('./src/assets/images/assets/aistudio/image_e921a8c9.png', import.meta.url).href;

initReadingList();
const feedClient = createJsonFeedClient();
const getFeedJson = feedClient.get;
const getFeedResponse = feedClient.response;
const publishedHost = window.location.hostname;

// Keep the product link usable and its layout stable when the retailer image fails.
const watchedAdImages=new WeakSet();
function setAdImage(img,src,alt,sceneUrl=''){
  if(!img)return;
  const media=img.parentElement;
  if(!watchedAdImages.has(img)){
    watchedAdImages.add(img);
    img.addEventListener('error',()=>{
      if(img.dataset.productFallback){
        const fallback=img.dataset.productFallback;
        delete img.dataset.productFallback;
        img.src=fallback;
      }else media?.classList.add('ad-media-unavailable');
    });
    img.addEventListener('load',()=>media?.classList.remove('ad-media-unavailable'));
    if(img.complete&&!img.naturalWidth&&img.getAttribute('src'))media?.classList.add('ad-media-unavailable');
  }
  if(sceneUrl&&sceneUrl!==src){
    img.dataset.productFallback=src;
    src=sceneUrl;
  }else delete img.dataset.productFallback;
  if(src&&img.getAttribute('src')!==src){
    media?.classList.remove('ad-media-unavailable');
    img.setAttribute('src',src);
  }
  if(alt&&img.getAttribute('alt')!==alt)img.setAttribute('alt',alt);
}


// The static offer feed contains only short-lived, authorized API quotes.
// Recheck expiry locally even when an update is offline or a slide is unchanged.
const offerViews=new Map();
const offerDisclaimer='Product prices and availability are accurate as of the date/time indicated and are subject to change. Any price and availability information displayed on Amazon.com at the time of purchase will apply to the purchase of this product. Rand prices are approximate conversions, excluding shipping, tax and exchange fees.';
function updateOfferView(price,discount,checked,offer,fallback='Check current price & deals'){
  if(!price||!discount||!checked)return;
  offerViews.set(price,{price,discount,checked,offer,fallback});
  paintOfferView(offerViews.get(price));
}
function paintOfferView(view){
  const display=affiliateOfferDisplay(view.offer);
  view.price.textContent=display.checked?display.price:view.fallback;
  view.discount.textContent=display.discount;
  view.discount.hidden=!display.discount;
  view.checked.textContent=display.checked;
  view.checked.hidden=!display.checked;
  if(display.checked){
    view.price.title=offerDisclaimer;
    view.price.setAttribute('aria-description',offerDisclaimer);
  }else{
    view.price.removeAttribute('title');
    view.price.removeAttribute('aria-description');
  }
}
function refreshOfferViews(){
  if(!document.hidden)offerViews.forEach(view=>paintOfferView(view));
}
window.setInterval(refreshOfferViews,30000);
document.addEventListener('visibilitychange',refreshOfferViews);

const coalitionImg =
  document.querySelector('#openCoalitionImage img')?.getAttribute('src') ||
  coalitionFallbackImg;

const effWorldAidsDayImg =
  document.querySelector('#openWorldAidsDayImage img')?.getAttribute('src') ||
  '/assets/news/eff-world-aids-day-2026.jpg';

const malemaZilleImg =
  document.querySelector('#openMalemaZilleImage img')?.getAttribute('src') ||
  '/assets/news/malema-court-venue.jpg';

const effInsourcingImg =
  document.querySelector('#openAgricultureImage img')?.getAttribute('src') ||
  '/assets/news/eff-insourcing-bill-maotwe.jpg';

const amazonBfImg = 'https://m.media-amazon.com/images/G/01/Associates/Marketing/TrendingNow/Onsite_Fallback_Banner_DT_2880x738_1.png';

const sihleLonziImg =
  document.querySelector('#openSihleLonziImage img')?.getAttribute('src') ||
  '/assets/aistudio/Screenshot_2026-11-19_093542_1cad536d.png';

const malemaWaterCrisisImg =
  document.querySelector('#openMalemaWaterCrisisImage img')?.getAttribute('src') ||
  '/assets/news/malema-water-crisis-warning.jpg';

const malemaFiresBackZilleImg =
  document.querySelector('#openMalemaFiresBackZilleImage img')?.getAttribute('src') ||
  '/assets/news/da-emails-shadrack-sibiya.jpg';

const today = new Date();
const todayEl = document.getElementById('today');
if (todayEl) {
  todayEl.textContent = today
    .toLocaleDateString('en-ZA', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    })
    .toUpperCase();
}
const yearEl = document.getElementById('year');
if (yearEl) {
  yearEl.textContent = today.getFullYear();
}

const toggle = document.getElementById('menuToggle');
const nav = document.getElementById('mainNav');
const mobileNavQuery = window.matchMedia('(max-width: 640px)');
function setNavigationOpen(open, restoreFocus = false) {
  if (!nav || !toggle) return;
  nav.classList.toggle('open', open);
  toggle.setAttribute('aria-expanded', String(open));
  toggle.setAttribute('aria-label', open ? 'Close navigation' : 'Open navigation');
  if (restoreFocus && mobileNavQuery.matches) toggle.focus();
}
toggle?.addEventListener('click', () => setNavigationOpen(!nav?.classList.contains('open')));
const topNewsLink = nav?.querySelector('a[href="#top-stories"]');
function markNavigation(link) {
  nav.querySelectorAll('a').forEach(item => item.classList.toggle('active', item === link));
}
if (topNewsLink && location.hash === topNewsLink.hash) markNavigation(topNewsLink);
nav?.querySelectorAll('a').forEach((link) =>
  link.addEventListener('click', (event) => {
    if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    setNavigationOpen(false);
    markNavigation(link);
  })
);
document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && nav?.classList.contains('open') &&
      !document.querySelector('[role="dialog"][aria-modal="true"]:not([hidden])')) {
    setNavigationOpen(false, true);
  }
});
document.addEventListener('click', (event) => {
  if (nav?.classList.contains('open') && !nav.contains(event.target) && !toggle?.contains(event.target)) {
    setNavigationOpen(false);
  }
});
mobileNavQuery.addEventListener?.('change', () => { setNavigationOpen(false); });

const heroAmazonImg = '/assets/aistudio/image_a0935a15.png';

// The mixed feature collection is available by choice, separate from the news edition.
const featureSlides = [
  {
    href: '/news/malema-fires-back-at-helen-zille-mashaba-affidavit-da-emails',
    articleId: 'malemaFiresBackZille',
    img: malemaFiresBackZilleImg,
    imgPosition: 'center top',
    alt: 'NEF123123 report on emails showing DA recommended Shadrack Sibiya under Herman Mashaba',
    label: 'LATEST NEWS',
    category: 'NEF123123 NEWS | SOUTH AFRICA',
    title: 'Emails Prove DA—Not Julius Malema or the EFF—Recommended Shadrack Sibiya’s Appointment Under Herman Mashaba',
    desc: 'Emails and testimony detail how the DA recommended Shadrack Sibiya’s appointment under former Johannesburg mayor Herman Mashaba.',
    cta: 'Read Full Story',
    ariaLabel: 'Read full story: Emails Prove DA—Not Julius Malema or the EFF—Recommended Shadrack Sibiya’s Appointment Under Herman Mashaba',
  },
  {
    href: '/news/malema-challenges-helen-zille-court-venue',
    articleId: 'malemaZille',
    img: malemaZilleImg,
    imgPosition: 'center top',
    alt: 'EFF leader Julius Malema smiling in a red beret while speaking with journalists',
    label: 'LATEST NEWS',
    category: 'NEF123123 NEWS | SOUTH AFRICA',
    title: 'Malema Challenges Helen Zille Over Court Venue as Legal Battle Intensifies',
    desc: "Julius Malema questions Helen Zille's decision to oppose proceedings in the Western Cape High Court, insisting that the legal dispute should be heard in Johannesburg, where the alleged conduct took place.",
    cta: 'Read Full Story',
    ariaLabel: 'Read full story: Malema Challenges Helen Zille Over Court Venue as Legal Battle Intensifies',
  },
  {
    href: '/news/eff-omphile-maotwe-insourcing-bill-parliament',
    articleId: 'agriculture',
    img: effInsourcingImg,
    imgPosition: 'center top',
    alt: 'EFF Treasurer-General and MP Hon. Omphile Maotwe speaking outside Parliament on the EFF Insourcing Bill',
    label: 'PARLIAMENT',
    category: 'NEF123123 NEWS | PARLIAMENT',
    title: 'EFF’s Omphile Maotwe Urges Swift Progress on Insourcing Bill After Four Years',
    desc: 'EFF Treasurer-General & MP Hon. Omphile Maotwe reflects on the Insourcing Bill’s four-year journey since Nov 2022, confirming Treasury, Presidency & DPSA support and urging no further delays.',
    cta: 'Read Full Story',
    ariaLabel: 'Read full story: EFF Omphile Maotwe Urges Swift Progress on Insourcing Bill After Four Years',
  },
  {
    href: 'https://news.google.com/rss/articles/CBMiZkFVX3lxTE04OFkwUERQQ2VSeVFud1cyUWhVdnlhTUFmeHZvd2YwUWJiX2ViVjVqdVRwZjRTVThEX2tjZkhoM0Z6WHVqTmN6ZDVSbUxJdHRjX0tFeUVmdUtERUV3bVlrczFwLUw0UQ?oc=5',
    articleId: 'effWorldAidsDay2026',
    img: effWorldAidsDayImg,
    imgPosition: 'center top',
    alt: 'Official EFF Statement on World AIDS Day 2026 welcoming South Africa Lenacapavir HIV prevention rollout',
    label: '1 DEC 2026',
    category: 'NEF123123 NEWS | WORLD AIDS DAY 2026',
    title: 'EFF Statement on World AIDS Day 2026: Welcomes Lenacapavir Rollout Reaching 55,123 People',
    desc: 'EFF welcomes twice-yearly Lenacapavir HIV prevention injections across 360 South African public health facilities in six provinces.',
    cta: 'Read Full Story',
    ariaLabel: 'Read full story: EFF Statement on World AIDS Day 2026',
  },
  {
    href: '/news/eff-sihle-lonzi-weekly-parliament-youth-initiative',
    articleId: 'sihleLonzi',
    img: sihleLonziImg,
    imgPosition: 'center top',
    alt: 'EFF MP Hon. Sihle Lonzi addressing Parliament in Cape Town',
    label: 'PARLIAMENT YOUTH',
    category: 'NEF123123 NEWS | PARLIAMENT',
    title: 'EFF MP Hon. Sihle Lonzi Invites Students & Young Professionals Into Parliament Weekly',
    desc: 'Hon. Sihle Lonzi opens weekly seats in Parliament for South African students and young professionals to observe legislative debates firsthand.',
    cta: 'Read Full Story',
    ariaLabel: 'Read full story: EFF MP Hon. Sihle Lonzi Invites Students and Young Professionals Into Parliament Weekly',
  },
  {
    href: '/news/malema-past-warning-south-africa-water-crisis',
    articleId: 'malemaWaterCrisis',
    img: malemaWaterCrisisImg,
    imgPosition: 'center top',
    alt: 'NEF123123 video report featuring Julius Malema and Bronkhorstspruit residents facing a worsening water crisis',
    label: 'SOUTH AFRICA',
    category: 'NEF123123 NEWS | WATER CRISIS',
    title: 'Julius Malema’s Past Warning Comes True as South Africa’s Water Crisis Escalates',
    desc: 'As South Africa’s municipal water crisis deepens across Tshwane, Bronkhorstspruit, and Johannesburg, Julius Malema’s past warning resurfaces.',
    cta: 'Read Full Story',
    ariaLabel: 'Read full story: Julius Malema Past Warning Comes True as South Africa Water Crisis Escalates',
  },
  {
    href: 'https://www.facebook.com/share/v/1JNzB5KvMC/',
    external: true,
    externalRel: 'noopener noreferrer',
    img: malemaBombshellNamesImg,
    imgPosition: 'center top',
    alt: 'EFF President Julius Malema speaking at a studio microphone in a red beret during an explosive interview on NEF123123',
    label: 'NEF123123 VIDEO',
    category: 'NEF123123 NEWS | EXCLUSIVE INTERVIEW',
    title: 'Julius Malema Drops Bombshell: “You Will Die If I Release The Names!”',
    desc: 'EFF leader Julius Malema explains why he refuses to publicly name trusted figures allegedly working against the party during an explosive interview.',
    cta: 'Watch Video on Facebook',
    ariaLabel: 'Watch NEF123123 video on Facebook: Julius Malema Drops Bombshell — You Will Die If I Release The Names',
  },
  {
    href: '/news/project-mayibuye-spy-operation',
    articleId: 'projectMayibuyeSpyOperation',
    img: 'https://images.unsplash.com/photo-1589829545856-d10d557cf95f?auto=format&fit=crop&w=1100&q=85',
    imgPosition: 'center',
    alt: 'Legal and parliamentary investigation gavel and archive records',
    label: 'INVESTIGATIONS',
    category: 'SOUTH AFRICA · INVESTIGATIONS',
    title: 'Project Mayibuye Spy Operation: Declassified Records & Accountability',
    desc: 'Declassified archives and public accountability debates surrounding covert operations in South African politics.',
    cta: 'Read Full Story',
    ariaLabel: 'Read full story: Project Mayibuye Spy Operation: Declassified Records and Accountability',
  },
  {
    href: '/news/african-owned-supply-chains',
    articleId: 'africanOwnedSupplyChains',
    img: 'https://images.unsplash.com/photo-1586528116311-ad8dd3c8310d?auto=format&fit=crop&w=1100&q=85',
    imgPosition: 'center',
    alt: 'African container logistics and sovereign supply chain terminal',
    label: 'AFRICA TRADE',
    category: 'AFRICA · ECONOMIC FREEDOM',
    title: 'African-Owned Supply Chains: Building Continental Value & Sovereign Trade',
    desc: 'How intra-African logistics, port ownership, and sovereign regional trade networks unlock lasting continental prosperity.',
    cta: 'Read Full Story',
    ariaLabel: 'Read full story: African-Owned Supply Chains: Building Continental Value and Sovereign Trade',
  },
  {
    href: '/news/stokvels-and-savings-circles',
    articleId: 'stokvelsAndSavingsCircles',
    img: 'https://images.unsplash.com/photo-1579621970563-ebec7560ff3e?auto=format&fit=crop&w=1100&q=85',
    imgPosition: 'center',
    alt: 'Community capital and savings growth',
    label: 'COLLECTIVE CAPITAL',
    category: 'ECONOMIC FREEDOM · FINANCE',
    title: 'Stokvels and Savings Circles: Mobilising Collective African Capital',
    desc: 'Turning South Africa’s multibillion-rand stokvel economy into productive community-owned enterprises and wealth.',
    cta: 'Read Full Story',
    ariaLabel: 'Read full story: Stokvels and Savings Circles: Mobilising Collective African Capital',
  },
  {
    href: '/news/african-future-dignity-self-determination',
    articleId: 'africaDignity',
    img: 'https://images.unsplash.com/photo-1516026672322-bc52d61a55d5?auto=format&fit=crop&w=1100&q=80',
    imgPosition: 'center 72%',
    alt: 'African landscape at sunrise',
    label: 'AFRICA IN FOCUS',
    category: 'CONTINENTAL PERSPECTIVE',
    title: 'Building an African future rooted in dignity and self-determination',
    desc: 'Explore the ideas, institutions and partnerships helping communities build durable wealth, local skills, and regional resilience across the continent.',
    cta: 'Read Full Story',
    ariaLabel: 'Read full story: Building an African future rooted in dignity and self-determination',
  },
  {
    href: '/news/who-owns-future-of-african-development',
    articleId: 'africaDevelopment',
    img: 'https://images.unsplash.com/photo-1486406146926-c627a92ad1ab?auto=format&fit=crop&w=1100&q=80',
    imgPosition: 'center',
    alt: 'Modern African urban skyline and infrastructure',
    label: 'AFRICA DEVELOPMENT',
    category: 'DEVELOPMENT · INFRASTRUCTURE',
    title: 'Who owns the future of African development?',
    desc: 'Why infrastructure, energy, and digital networks across Africa must be anchored in African ownership and public benefit.',
    cta: 'Read Full Story',
    ariaLabel: 'Read full story: Who owns the future of African development?',
  },
  {
    href: '/news/land-resources-shared-prosperity',
    articleId: 'africaLand',
    img: 'https://images.unsplash.com/photo-1532629345422-7515f3d16bb6?auto=format&fit=crop&w=1100&q=80',
    imgPosition: 'center',
    alt: 'Community partnership and shared prosperity',
    label: 'LAND & RESOURCES',
    category: 'AFRICA · SHARED PROSPERITY',
    title: 'Land, resources and the promise of shared prosperity',
    desc: 'Examining equitable land reform, mineral beneficiation, and community-centred resource governance in Southern Africa.',
    cta: 'Read Full Story',
    ariaLabel: 'Read full story: Land, resources and the promise of shared prosperity',
  },
  {
    href: '/news/continental-value-addition-local-manufacturing',
    articleId: 'industrialisation',
    img: 'https://images.unsplash.com/photo-1504917595217-d4dc5ebe6122?auto=format&fit=crop&w=1100&q=85',
    imgPosition: 'center 72%',
    alt: 'Industrial production facility',
    label: 'INDUSTRIALISATION',
    category: 'BEYOND EXTRACTION · MANUFACTURING',
    title: 'Continental Value Addition & Local Manufacturing',
    desc: 'African resources should support African industrial capacity, local processing, skills, and manufacturing jobs.',
    cta: 'Read Full Story',
    ariaLabel: 'Read full story: Continental Value Addition and Local Manufacturing',
  },
  {
    href: 'https://link.amazon/B0d0vNini',
    external: true,
    img: faoSchwarzImg,
    imgPosition: 'center',
    alt: 'FAO Schwarz Official Amazon Storefront — A World of Wonder Awaits featuring plush teddy bears, toys, and musical gifts',
    label: 'AMAZON BRAND STORE',
    category: 'SPONSORED · FAO SCHWARZ OFFICIAL STORE',
    title: 'FAO Schwarz on Amazon: A World of Wonder Awaits',
    desc: 'Explore the official FAO Schwarz storefront featuring iconic plush toys, musical gifts, and seasonal savings.',
    cta: 'Shop FAO Schwarz Store',
    ariaLabel: 'Shop the official FAO Schwarz storefront on Amazon',
  },
  {
    href: 'https://link.amazon/B02EcbnxA',
    external: true,
    img: amazonBfImg,
    imgPosition: 'center',
    alt: 'Amazon Trending Now showcase featuring streetwear, seasonal apparel, holiday decor, and trending gifts',
    label: 'TRENDING NOW',
    category: 'SPONSORED · AMAZON TRENDING NOW',
    title: 'Amazon Trending Now — Viral Styles, Outerwear & Gifts',
    desc: 'Shop the latest trending picks on Amazon including streetwear trousers, oversized denim, festive decor, and popular gifts.',
    cta: 'Explore Trending Now',
    ariaLabel: 'Explore Amazon Trending Now picks on Amazon',
  },
  ...affiliateStyleSlides,
  {
    href: '#markets',
    img: 'https://images.unsplash.com/photo-1611974789855-9c2a0a7236a3?auto=format&fit=crop&w=1100&q=80',
    imgPosition: 'center',
    alt: 'Live financial market charts, ZAR exchange rates, gold bullion, and crypto quotes',
    label: 'LIVE MARKETS & FX',
    category: 'MARKETS · ZAR · GOLD · CRYPTO',
    title: 'Live South African Markets, Gold Bullion & 8 African FX Cross Rates',
    desc: 'Track real-time USD/ZAR, Gold, Bitcoin, Ethereum, African currencies, and South African property trends.',
    cta: 'Open Live Markets',
    ariaLabel: 'Jump to Live Markets and African FX section',
  },
  {
    href: '#markets',
    img: 'https://images.unsplash.com/photo-1504608524841-42fe6f032b4b?auto=format&fit=crop&w=1100&q=80',
    imgPosition: 'center',
    alt: 'South African sky and live weather conditions across provinces',
    label: 'LIVE WEATHER SA',
    category: 'SOUTH AFRICA · WEATHER DESK',
    title: 'Live Weather Forecast Across South African Cities & Provinces',
    desc: 'Check real-time temperature, hourly outlook, wind, and 5-day forecasts for Johannesburg, Cape Town, Durban, and more.',
    cta: 'Check Live Weather',
    ariaLabel: 'Jump to Live Weather section',
  },
  {
    href: '#sport',
    img: 'https://images.unsplash.com/photo-1574629810360-7efbbe195018?auto=format&fit=crop&w=1100&q=80',
    imgPosition: 'center',
    alt: 'South African stadium football, rugby, and cricket action',
    label: 'SOUTH AFRICAN SPORT',
    category: 'BAFANA BAFANA · SPRINGBOKS · PROTEAS',
    title: 'Live South African Sport: Bafana Bafana, Springboks, Proteas & PSL',
    desc: 'Follow live fixtures, scores, AFCON qualifiers, rugby, cricket, golf, F1, and MMA headlines across South Africa.',
    cta: 'Explore Live Sport Hub',
    ariaLabel: 'Jump to Live South African Sport section',
  },
  {
    href: '#economy',
    img: regeneratedImg,
    imgPosition: 'center top',
    alt: 'Navigant Economic Freedom vision and community movement',
    label: 'NAVIGANT VISION',
    category: 'THE SEVEN PILLARS · MOVEMENT',
    title: 'Navigant Economic Freedom: The Seven Pillars, Movement & Affiliates',
    desc: 'Discover the Seven Pillars of Navigant Economic Freedom, strategic affiliates, and how to join the NEF123123 movement.',
    cta: 'Explore Navigant Vision',
    ariaLabel: 'Jump to Navigant Vision, Movement, and Affiliates section',
  },
];

let currentSlide = 0;
let newsSlides = [];
let heroSlides = newsSlides;
let showingFeatures = false;
let pendingNews = null;
let updateNationalSlides;
const heroMode = document.getElementById('heroMode');
let heroShuffleQueue = [];
const heroHistory = [];
const insertDynamicHeroSlide = createBoundedHeroDeck(featureSlides, 24);
const heroCard = document.querySelector('#top-stories .msn-hero-card');
const heroLink = document.getElementById('heroSlideLink');
const heroImg = document.getElementById('heroSlideImg');
const heroLabel = document.getElementById('heroSlideLabel');
const heroCategory = document.getElementById('heroSlideCategory');
const heroTitle = document.getElementById('heroSlideTitle');
const heroDesc = document.getElementById('heroSlideDesc');
const heroCta = document.getElementById('heroSlideCta');
const heroDots = document.querySelectorAll('.hero-dot');

function shuffleArray(indices) {
  const arr = [...indices];
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function refillHeroShuffleQueue(excludeIdx = -1) {
  const allIndices = featureSlides.map((_, idx) => idx);
  heroShuffleQueue = shuffleArray(allIndices);
  if (excludeIdx >= 0 && heroShuffleQueue.length > 1 && heroShuffleQueue[0] === excludeIdx) {
    const swapPos = 1 + Math.floor(Math.random() * (heroShuffleQueue.length - 1));
    [heroShuffleQueue[0], heroShuffleQueue[swapPos]] = [heroShuffleQueue[swapPos], heroShuffleQueue[0]];
  }
}

function nextHeroIndex() {
  if (!showingFeatures) return currentSlide + 1;
  if (heroShuffleQueue.length === 0) {
    refillHeroShuffleQueue(currentSlide);
  }
  return heroShuffleQueue.shift() ?? 0;
}

function renderSlide(index, options = {}) {
  if (!heroSlides.length) return;
  const nextIdx = ((index % heroSlides.length) + heroSlides.length) % heroSlides.length;
  if (showingFeatures && options.recordHistory && nextIdx !== currentSlide) {
    heroHistory.push(currentSlide);
    if (heroHistory.length > 40) heroHistory.shift();
  }
  currentSlide = nextIdx;
  const slide = heroSlides[currentSlide];
  heroLink?.setAttribute('href', safeStoryLink(slide.href));
  if (slide.external) {
    heroLink?.setAttribute('target', '_blank');
    heroLink?.setAttribute('rel', slide.externalRel || 'noopener noreferrer sponsored');
  } else {
    heroLink?.removeAttribute('target');
    heroLink?.removeAttribute('rel');
  }
  heroLink?.setAttribute('aria-label', slide.ariaLabel || slide.title);
  if (heroImg) {
    const safeImg = slide.img || regeneratedImg;
    heroImg.setAttribute('referrerpolicy', /^https:\/\//i.test(safeImg) ? 'no-referrer' : '');
    heroImg.onerror = () => {
      heroImg.onerror = null;
      heroImg.src = '/assets/nef123123-logo.svg';
      heroImg.alt = 'NEF123123';
    };
    // Keep the pre-rendered lead photo if it already matches this story.
    heroImg.setAttribute('alt', slide.alt || slide.title);
    if (heroImg.getAttribute('src') !== safeImg) heroImg.setAttribute('src', safeImg);
    if (heroImg.complete && !heroImg.naturalWidth) heroImg.onerror();
    heroImg.classList.toggle('hero-img-top', slide.imgPosition === 'center top');
  }
  if (heroLink) {
    const fields = {publishedAt:slide.pubDate, publisher:slide.label,
      priority:slide.priority, reportUrl:slide.readerArticle?.reportUrl};
    for (const [key,value] of Object.entries(fields)) {
      if (value) heroLink.dataset[key] = value;
      else delete heroLink.dataset[key];
    }
  }
  if (heroLabel) heroLabel.textContent = slide.label || 'NEF123123';
  if (heroCategory) heroCategory.textContent = slide.articleId ? 'FROM THE ARCHIVE' : slide.category || 'NEF123123 PORTAL';
  if (heroTitle) heroTitle.textContent = slide.title;
  if (heroDesc) heroDesc.textContent = slide.desc || '';
  if (heroCta) {
    heroCta.textContent = '';
    heroCta.append(document.createTextNode(`${slide.cta || 'Explore'} `));
    const arrow = document.createElement('b');
    arrow.textContent = '→';
    heroCta.appendChild(arrow);
  }
  if (heroDots.length > 0) {
    heroDots.forEach((dot) => {
      const isActive = Number(dot.dataset.slide) === currentSlide;
      dot.classList.toggle('active', isActive);
      dot.setAttribute('aria-pressed', String(isActive));
    });
  }
}

window.nefAddDynamicHeroSlides = function addDynamicHeroSlides(incomingSlides) {
  if (!Array.isArray(incomingSlides) || incomingSlides.length === 0) return;
  incomingSlides.forEach((item) => {
    const result = insertDynamicHeroSlide(item, showingFeatures ? currentSlide : -1);
    if (!result) return;
    const newIndex = result.index;
    if (result.replaced) {
      heroShuffleQueue = heroShuffleQueue.filter(index => index !== newIndex);
      for (let i = heroHistory.length - 1; i >= 0; i--) {
        if (heroHistory[i] === newIndex) heroHistory.splice(i, 1);
      }
    }
    // Splice new live slide at a random upcoming spot so viewers see fresh updates quickly
    const insertAt = Math.floor(Math.random() * (heroShuffleQueue.length + 1));
    heroShuffleQueue.splice(insertAt, 0, newIndex);
  });
};

heroLink?.addEventListener('click', (event) => {
  const slide = heroSlides[currentSlide];
  if (slide?.articleId) {
    event.preventDefault();
    openArticleReader(slide.articleId, heroLink);
  } else if (slide?.readerArticle) {
    event.preventDefault();
    openArticleReader(slide.readerArticle, heroLink);
  }
});

let heroAutoTimer = null;
const reducedMotionQuery = window.matchMedia?.('(prefers-reduced-motion: reduce)');
const motionToggle = document.getElementById('portalMotionToggle');
let motionPaused = false;
try { motionPaused = sessionStorage.getItem('nef123123.motion.paused') === '1'; } catch {}
const prefersReducedMotion = () => reducedMotionQuery?.matches === true || motionPaused;
const resetCardDepth = bindCardDepth(() => !prefersReducedMotion());

function syncMotionPreference() {
  const systemReduced = reducedMotionQuery?.matches === true;
  document.documentElement.dataset.portalMotion = prefersReducedMotion() ? 'paused' : 'enabled';
  resetCardDepth();
  if (motionToggle) {
    motionToggle.disabled = systemReduced;
    motionToggle.textContent = systemReduced ? 'Motion off' : motionPaused ? 'Resume' : 'Pause';
    motionToggle.setAttribute('aria-label', systemReduced ? 'Motion disabled by your device preference' :
      motionPaused ? 'Resume automatic slides and card motion' : 'Pause automatic slides and card motion');
  }
}
motionToggle?.addEventListener('click', () => {
  motionPaused = !motionPaused;
  try { sessionStorage.setItem('nef123123.motion.paused', motionPaused ? '1' : '0'); } catch {}
  syncMotionPreference();
});
reducedMotionQuery?.addEventListener('change', syncMotionPreference);
syncMotionPreference();

function stopHeroAuto() {
  if (heroAutoTimer) {
    clearInterval(heroAutoTimer);
    heroAutoTimer = null;
  }
}

function startHeroAuto() {
  stopHeroAuto();
  if (heroSlides.length <= 1) return;
  heroAutoTimer = setInterval(() => {
    if (!document.hidden && !prefersReducedMotion()) {
      if (!isElementInViewport(heroCard) || heroCard?.contains(document.activeElement) || heroCard?.matches(':hover')) return;
      renderSlide(nextHeroIndex(), { recordHistory: true });
    }
  }, 5500);
}

heroCard?.addEventListener('mouseenter', stopHeroAuto);
heroCard?.addEventListener('mouseleave', startHeroAuto);
heroCard?.addEventListener('focusin', stopHeroAuto);
heroCard?.addEventListener('focusout', startHeroAuto);

document.getElementById('heroPrev')?.addEventListener('click', () => {
  const prevIdx = !showingFeatures ? currentSlide - 1 : heroHistory.length > 0 ? heroHistory.pop() : nextHeroIndex();
  renderSlide(prevIdx, { recordHistory: false });
  startHeroAuto();
});
document.getElementById('heroNext')?.addEventListener('click', () => {
  renderSlide(nextHeroIndex(), { recordHistory: true });
  startHeroAuto();
});
bindSwipeNavigation(heroLink,
  () => document.getElementById('heroPrev')?.click(),
  () => document.getElementById('heroNext')?.click());
const heroDotGroup = heroCard?.querySelector('.hero-dots');
heroDots.forEach(dot => {
  const index = Number(dot.dataset.slide);
  dot.addEventListener('click', () => {
    if (showingFeatures) heroShuffleQueue = heroShuffleQueue.filter(i => i !== index);
    renderSlide(index, {recordHistory:true});
    startHeroAuto();
  });
});

function displayHeroDeck(index = 0) {
  heroSlides = showingFeatures ? featureSlides : newsSlides;
  heroDots.forEach((dot,i) => {
    if (!heroSlides[i]) { dot.remove(); return; }
    dot.setAttribute('aria-label','Show story '+(i+1)+': '+heroSlides[i].title);
    if (!dot.isConnected) heroDotGroup?.append(dot);
  });
  for (const button of heroCard?.querySelectorAll('.hero-nav-btn') || []) {
    button.disabled = heroSlides.length < 2;
  }
  renderSlide(index);
  startHeroAuto();
}

function heroReport(item) {
  const category = newsCaption(item);
  return {
    href:item.link, title:item.title, priority:item.priority, pubDate:item.pubDate, img:item.img, alt:item.title,
    imgPosition:'center top', label:item.sourceName, category, desc:item.description,
    cta:'Read report', ariaLabel:'Read report: '+item.title,
    readerArticle:{
      reportUrl:item.reportUrl || item.link, dot:item.priority==='critical'?'CR':'ZA',
      category, title:item.title, img:item.img, alt:item.title,
      paragraphs:[item.description || item.title], source:'Source: '+item.sourceName+' · ',
      externalUrl:item.link, externalLabel:'Read source on '+item.sourceName+' ↗'
    }
  };
}

// Only advance the lead for a new story. A repeated poll must not restart a
// reader's slide or replace the target under a pointer or a focused control.
let latestReports = [];
function applyNewsDeck() {
  if (!pendingNews) return;
  if (!showingFeatures && newsSlides.length && (heroCard?.contains(document.activeElement) ||
      (matchMedia('(hover: hover)').matches && heroCard?.matches(':hover')) || !document.getElementById('articleReaderModal')?.hidden)) return;
  const previous = newsSlides[currentSlide];
  const keepPosition = newsSlides[0]?.href === pendingNews[0].href;
  newsSlides = pendingNews;
  pendingNews = null;
  if (!showingFeatures) {
    const index = keepPosition ? newsSlides.findIndex(item=>item.href===previous?.href) : 0;
    displayHeroDeck(Math.max(0,index));
  }
}
function refreshLead(reports) {
  const first = latestReports[0];
  if (reports.length && (!first || Date.parse(reports[0].pubDate) >= Date.parse(first.pubDate))) {
    latestReports = reports;
  }
  const next = rankNewsSlides(latestReports).map(heroReport);
  if (!next.length || JSON.stringify(next) === JSON.stringify(pendingNews || newsSlides)) return;
  pendingNews = next;
  applyNewsDeck();
}
heroCard?.addEventListener('mouseleave',applyNewsDeck);
heroCard?.addEventListener('focusout',()=>queueMicrotask(applyNewsDeck));
function selectHeroMode(features) {
  showingFeatures = features;
  if (heroMode) heroMode.textContent = showingFeatures ? 'News' : 'Features';
  heroHistory.length = 0;
  if (showingFeatures) {
    refillHeroShuffleQueue(0);
    heroShuffleQueue = heroShuffleQueue.filter(i=>i!==0);
    applyNewsDeck();
  }
  displayHeroDeck();
}
heroMode?.addEventListener('click', () => selectHeroMode(!showingFeatures));
if (heroLink?.dataset.publishedAt) {
  refreshLead([{
    title:heroTitle.textContent, description:heroDesc.textContent, img:heroImg.getAttribute('src'),
    pubDate:heroLink.dataset.publishedAt, link:heroLink.href, sourceName:heroLink.dataset.publisher,
    priority:heroLink.dataset.priority, reportUrl:heroLink.dataset.reportUrl
  }]);
}

// MSN-style Top Search Filtering across cards & pillars
const searchForm = document.getElementById('portalSearchForm');
const searchInput = document.getElementById('portalSearchInput');
const searchClear = document.getElementById('portalSearchClear');
const searchStatus = document.getElementById('searchStatus');
let searchRefreshScheduled = false;

let setWireSearchMode;
function applyPortalSearch(scrollToMatch) {
  const query = searchInput.value.trim().toLowerCase();
  setWireSearchMode?.(Boolean(query));
  const searchableItems = Array.from(document.querySelectorAll('[data-searchable]'));
  searchClear.hidden = query.length === 0;

  if (!query) {
    searchableItems.forEach((el) => {
      el.classList.remove('search-hidden', 'search-match');
    });
    searchStatus.hidden = true;
    searchStatus.textContent = '';
    return;
  }

  let firstMatch = null;
  let matchCount = 0;

  searchableItems.forEach((el) => {
    const text = el.textContent.toLowerCase();
    const matches = text.includes(query);
    el.classList.toggle('search-hidden', !matches);
    el.classList.toggle('search-match', matches);
    if (matches) {
      matchCount += 1;
      if (!firstMatch) firstMatch = el;
    }
  });

  searchStatus.hidden = false;
  const queryText = searchInput.value.trim();
  const summary = matchCount > 0
    ? `Showing ${matchCount} matching item${matchCount === 1 ? '' : 's'} for "${queryText}".`
    : `No items matched "${queryText}".`;
  let summarySpan = searchStatus.querySelector('span');
  if (!summarySpan) {
    searchStatus.textContent = '';
    summarySpan = document.createElement('span');
    const resetBtn = document.createElement('button');
    resetBtn.type = 'button';
    resetBtn.className = 'portal-search-submit';
    resetBtn.id = 'resetFilterBtn';
    resetBtn.textContent = 'Show all';
    resetBtn.addEventListener('click', () => {
      searchInput.value = '';
      applyPortalSearch(false);
      searchInput.focus();
    });
    searchStatus.append(summarySpan, resetBtn);
  }
  if (summarySpan.textContent !== summary) summarySpan.textContent = summary;

  if (scrollToMatch && firstMatch) {
    firstMatch.scrollIntoView({ behavior: prefersReducedMotion() ? 'auto' : 'smooth', block: 'center' });
  }
}

searchInput?.addEventListener('input', () => applyPortalSearch(false));
searchClear?.addEventListener('click', () => {
  searchInput.value = '';
  applyPortalSearch(false);
  searchInput.focus();
});
searchForm?.addEventListener('submit', (event) => {
  event.preventDefault();
  applyPortalSearch(true);
});

// Live cards are replaced as feeds refresh. Re-apply an active query to the current DOM.
const searchRoot = document.getElementById('home');
if (searchRoot && searchInput && searchStatus && typeof MutationObserver === 'function') {
  const observer = new MutationObserver((records) => {
    if (!searchInput.value.trim() || searchRefreshScheduled) return;
    if (!records.some(({ target }) => target !== searchStatus && !searchStatus.contains(target))) return;
    searchRefreshScheduled = true;
    requestAnimationFrame(() => {
      searchRefreshScheduled = false;
      if (searchInput.value.trim()) applyPortalSearch(false);
    });
  });
  observer.observe(searchRoot, { childList: true, subtree: true, characterData: true });
}

// Dynamic SEO & Canonical URL Helpers (Official domain: https://www.nef123123.co.za)
const OFFICIAL_SITE_ORIGIN = 'https://www.nef123123.co.za';
const HOME_SEO = {
  title: 'NEF123123 | Navigating the Path to Economic Freedom',
  description:
    'NEF123123 — Navigant Economic Freedom. Navigating the path to African liberation, wealth sovereignty and economic justice. Unity, Land, and Freedom.',
  canonicalUrl: `${OFFICIAL_SITE_ORIGIN}/`,
  ogType: 'website',
  image: `${OFFICIAL_SITE_ORIGIN}/nef123123-social-card.png`,
};

function buildDynamicCanonicalUrl(pathname) {
  const rawPath = String(pathname || '/').split('?')[0].split('#')[0];
  const normalized = rawPath
    .replace(/\/+/g, '/')
    .replace(/\.html$/i, '')
    .replace(/\/+$/, '')
    .toLowerCase();
  if (!normalized || normalized === '/' || normalized === '/index') {
    return `${OFFICIAL_SITE_ORIGIN}/`;
  }
  if (normalized === '/news' || normalized === '/news/index') {
    return `${OFFICIAL_SITE_ORIGIN}/news/`;
  }
  return `${OFFICIAL_SITE_ORIGIN}${normalized.startsWith('/') ? normalized : `/${normalized}`}`;
}

function upsertMetaTag(attrName, attrValue, content) {
  if (!content) return;
  let el = document.head.querySelector(`meta[${attrName}="${attrValue}"]`);
  if (!el) {
    el = document.createElement('meta');
    el.setAttribute(attrName, attrValue);
    document.head.appendChild(el);
  }
  el.setAttribute('content', content);
}

function upsertCanonicalTag(canonicalUrl) {
  const existing = Array.from(document.head.querySelectorAll('link[rel="canonical"]'));
  let link = document.getElementById('canonicalLink') || existing[0] || null;
  for (const candidate of existing) {
    if (candidate !== link) {
      candidate.remove();
    }
  }
  if (!link) {
    link = document.createElement('link');
    link.setAttribute('rel', 'canonical');
    link.id = 'canonicalLink';
    document.head.appendChild(link);
  }
  link.setAttribute('href', canonicalUrl);
}

function resolveAbsoluteImageUrl(imgUrl) {
  if (!imgUrl) return `${OFFICIAL_SITE_ORIGIN}/nef123123-social-card.png`;
  if (/^https?:\/\//i.test(imgUrl)) return imgUrl;
  const cleaned = imgUrl.replace(/^\.\//, '').replace(/^\/+/, '');
  return `${OFFICIAL_SITE_ORIGIN}/${cleaned}`;
}

function updateStructuredData(schemaObj) {
  let script = document.getElementById('structuredData');
  if (!script) {
    script = document.createElement('script');
    script.type = 'application/ld+json';
    script.id = 'structuredData';
    document.head.appendChild(script);
  }
  script.textContent = JSON.stringify(schemaObj);
}

function applyPageSeo({ title, description, canonicalUrl, ogType, image, article }) {
  const resolvedCanonical = canonicalUrl || buildDynamicCanonicalUrl(window.location.pathname);
  const resolvedTitle = title || HOME_SEO.title;
  const resolvedDesc = description || HOME_SEO.description;
  const resolvedImage = resolveAbsoluteImageUrl(image);

  document.title = resolvedTitle;
  upsertCanonicalTag(resolvedCanonical);
  upsertMetaTag('name', 'description', resolvedDesc);
  upsertMetaTag('property', 'og:site_name', 'NEF123123');
  upsertMetaTag('property', 'og:title', resolvedTitle);
  upsertMetaTag('property', 'og:description', resolvedDesc);
  upsertMetaTag('property', 'og:type', ogType || 'website');
  upsertMetaTag('property', 'og:url', resolvedCanonical);
  upsertMetaTag('property', 'og:image', resolvedImage);
  upsertMetaTag('name', 'twitter:title', resolvedTitle);
  upsertMetaTag('name', 'twitter:description', resolvedDesc);
  upsertMetaTag('name', 'twitter:image', resolvedImage);

  if (article && article.slug) {
    updateStructuredData({
      '@context': 'https://schema.org',
      '@type': 'NewsArticle',
      mainEntityOfPage: {
        '@type': 'WebPage',
        '@id': resolvedCanonical,
      },
      headline: article.title,
      description: resolvedDesc,
      image: [resolvedImage],
      datePublished: article.publishedDate || '2026-04-15',
      dateModified: article.updatedDate || article.publishedDate || '2026-04-15',
      author: {
        '@type': 'Organization',
        name: 'NEF123123 Editorial Desk',
        url: `${OFFICIAL_SITE_ORIGIN}/`,
      },
      publisher: {
        '@type': 'NewsMediaOrganization',
        name: 'NEF123123',
        alternateName: 'Navigant Economic Freedom',
        logo: {
          '@type': 'ImageObject',
          url: `${OFFICIAL_SITE_ORIGIN}/favicon.png`,
        },
      },
      articleSection: article.category || 'News',
      url: resolvedCanonical,
    });
  } else {
    updateStructuredData({
      '@context': 'https://schema.org',
      '@graph': [
        {
          '@type': 'NewsMediaOrganization',
          '@id': `${OFFICIAL_SITE_ORIGIN}/#organization`,
          name: 'NEF123123',
          alternateName: 'Navigant Economic Freedom',
          url: `${OFFICIAL_SITE_ORIGIN}/`,
          logo: {
            '@type': 'ImageObject',
            url: `${OFFICIAL_SITE_ORIGIN}/favicon.png`,
          },
          sameAs: [
            'https://www.youtube.com/@NEF12312',
            'https://www.facebook.com/Nef1231231',
            'https://www.instagram.com/nef123123/',
            'https://www.tiktok.com/@NEF123123',
          ],
        },
        {
          '@type': 'WebSite',
          '@id': `${OFFICIAL_SITE_ORIGIN}/#website`,
          name: 'NEF123123',
          alternateName: 'Navigant Economic Freedom',
          url: `${OFFICIAL_SITE_ORIGIN}/`,
          description: HOME_SEO.description,
          publisher: {
            '@id': `${OFFICIAL_SITE_ORIGIN}/#organization`,
          },
        },
      ],
    });
  }
}

// In-page article reader modal for Latest News story bodies
const articleCatalog = {
  africanOwnedSupplyChains: {
    slug: 'african-owned-supply-chains',
    seoTitle: 'African-Owned Supply Chains & Continental Trade | NEF123123',
    metaDescription:
      'How African-owned supply chains, local beneficiation, and intra-continental logistics build sovereign wealth and economic freedom across Africa.',
    publishedDate: '2026-04-15',
    dot: 'N',
    category: 'AFRICA · ECONOMIC FREEDOM',
    title: 'African-Owned Supply Chains: Building Continental Value & Sovereign Trade',
    img: 'https://images.unsplash.com/photo-1586528116311-ad8dd3c8310d?auto=format&fit=crop&w=1100&q=85',
    alt: 'Container logistics and freight corridors powering African-owned supply chains',
    imgPosition: 'center',
    source: 'NEF123123 Editorial Desk · Economic Sovereignty',
    paragraphs: [
      'Across Africa, true economic freedom depends on more than extracting raw materials—it requires African ownership and control over the entire supply chain, from local sourcing and industrial processing to freight logistics, cold-chain storage, and cross-border wholesale distribution.',
      'For decades, colonial-era trade corridors were designed to move unprocessed minerals, timber, and agricultural harvests directly to ports for export, leaving African producers locked out of packaging, refining, shipping, and retail margins.',
      'Building African-owned supply chains under the African Continental Free Trade Area (AfCFTA) framework means investing in regional rail networks, cooperative aggregation hubs, domestic agro-processing plants, and African-financed trade credit so smallholder farmers and local manufacturers can supply continental supermarkets and state procurement directly.',
      'Within the Seven Pillars of Navigant Economic Freedom, strengthening African-owned supply chains retains capital inside local communities, reduces import vulnerability, creates skilled jobs across logistics and manufacturing, and anchors long-term continental wealth sovereignty.',
    ],
  },
  stokvelsAndSavingsCircles: {
    slug: 'stokvels-and-savings-circles',
    seoTitle: 'Stokvels and Savings Circles: Collective Capital | NEF123123',
    metaDescription:
      'Exploring how South African stokvels and community savings circles pool grassroots capital to fund cooperative enterprise and shared wealth.',
    publishedDate: '2026-04-15',
    dot: 'N',
    category: 'ECONOMIC FREEDOM · FINANCE',
    title: 'Stokvels and Savings Circles: Mobilising Collective African Capital',
    img: 'https://images.unsplash.com/photo-1579621970563-ebec7560ff3e?auto=format&fit=crop&w=1100&q=85',
    alt: 'Community savings and collective investment capital growth representing stokvels',
    imgPosition: 'center',
    source: 'NEF123123 Editorial Desk · Cooperative Finance',
    paragraphs: [
      'South Africa’s stokvels and Africa’s rotating savings circles represent one of the continent’s most resilient, trusted grassroots financial institutions—mobilising tens of billions of rand every year through disciplined collective saving, mutual accountability, and Ubuntu.',
      'Traditionally used for groceries, burials, and education expenses, modern investment stokvels are increasingly channelling pooled community capital into bulk procurement, property acquisition, agricultural cooperatives, renewable energy micro-projects, and community-owned retail outlets.',
      'By formalising transparent constitutions, collective bargaining with wholesalers, and cooperative banking partnerships, stokvels can negotiate lower input costs and retain financial returns inside townships and rural economies rather than losing wealth to predatory high-interest lending.',
      'Within Navigant Economic Freedom, stokvels and savings circles demonstrate that African communities already possess the social trust and capital discipline required to build democratic, community-owned wealth from the ground up.',
    ],
  },
  projectMayibuyeSpyOperation: {
    slug: 'project-mayibuye-spy-operation',
    seoTitle: 'Project Mayibuye Spy Operation & Accountability | NEF123123',
    metaDescription:
      'Inside the declassified State Security Agency Project Mayibuye operation, intelligence oversight concerns, and calls for democratic accountability.',
    publishedDate: '2026-04-15',
    dot: 'N',
    category: 'SOUTH AFRICA · INVESTIGATIONS',
    title: 'Project Mayibuye Spy Operation: Declassified Records & Accountability',
    img: 'https://images.unsplash.com/photo-1589829545856-d10d557cf95f?auto=format&fit=crop&w=1100&q=85',
    alt: 'Parliamentary accountability and legal oversight gavel representing public scrutiny',
    imgPosition: 'center',
    source: 'NEF123123 News Desk · South Africa Oversight',
    paragraphs: [
      'Public disclosures and testimony surrounding the State Security Agency’s (SSA) covert "Project Mayibuye" operation have renewed national scrutiny over how South Africa’s intelligence services operated, how secret funds were authorised, and whether covert programmes strayed beyond their constitutional mandate.',
      'Records cited in parliamentary oversight and inquiry proceedings indicate that Project Mayibuye operated within the SSA’s Special Operations structures, raising urgent questions from civil society, opposition parties, and legal analysts about domestic surveillance, political interference, and weak oversight controls.',
      'Constitutional law experts and accountability advocates emphasise that Section 199 of South Africa’s Constitution prohibits security services from furthering any partisan political interest or prejudicing legitimate political activity, making independent parliamentary review and declassification essential to public trust.',
      'Calls continue for full transparency, strengthened powers for the Inspector-General of Intelligence, and clear legislative safeguards to ensure state intelligence institutions protect national sovereignty and citizens’ constitutional rights rather than factional agendas.',
    ],
  },
  malemaFiresBackZille: {
    slug: 'malema-fires-back-at-helen-zille-mashaba-affidavit-da-emails',
    seoTitle: 'Emails Rebut Helen Zille: DA Recommended Shadrack Sibiya | NEF123123',
    metaDescription:
      'Emails between Glynnis Breytenbach and Herman Mashaba rebut Helen Zille, proving the DA—not Julius Malema or the EFF—recommended Shadrack Sibiya.',
    publishedDate: '2026-04-15',
    updatedDate: '2026-11-26',
    dot: 'N',
    category: 'NEF123123 NEWS | SOUTH AFRICA',
    title: 'Emails Prove DA—Not Julius Malema or the EFF—Recommended Shadrack Sibiya’s Appointment Under Herman Mashaba',
    img: malemaFiresBackZilleImg,
    alt: 'Split-screen showing Glynnis Breytenbach, Helen Zille, and EFF President Julius Malema speaking into a studio microphone in his red EFF beret',
    imgPosition: 'center 28%',
    source: 'NEF123123 · Facebook Video',
    externalUrl: 'https://www.facebook.com/share/v/18wMnUjfC7/',
    externalLabel: 'Watch Video on Facebook →',
    paragraphs: [
      'Following a statement from EFF President Julius Malema objecting to lies told about him, the NEF123123 report addresses claims made by Helen Zille alleging that Malema and the EFF influenced Herman Mashaba’s Johannesburg government between 2016 and 2019, specifically regarding the appointment of Shadrack Sibiya.',
      'According to the report, emails exchanged between senior Democratic Alliance figure Glynnis Breytenbach and former Johannesburg Mayor Herman Mashaba prove that it was actually the DA that advised Sibiya’s appointment as a fit and proper candidate.',
      'Those emails were handed over to the EFF’s legal team, now form part of the official court record, and have been submitted as evidence to the Matlanga Commission investigating the processes surrounding Shadrack Sibiya’s appointment.',
      'The disclosures directly challenge public narratives attempting to blame Julius Malema and the Economic Freedom Fighters for staffing decisions taken inside the 2016–2019 Johannesburg coalition administration.',
    ],
  },
  malemaZille: {
    slug: 'malema-challenges-helen-zille-court-venue',
    seoTitle: 'Malema Challenges Helen Zille Over Court Venue | NEF123123',
    metaDescription:
      'EFF leader Julius Malema challenges Helen Zille over her push to move their High Court legal dispute from Johannesburg to Cape Town.',
    publishedDate: '2026-04-15',
    dot: 'N',
    category: 'NEF123123 NEWS | SOUTH AFRICA',
    title: 'Malema Challenges Helen Zille Over Court Venue as Legal Battle Intensifies',
    img: malemaZilleImg,
    alt: 'EFF leader Julius Malema smiling in a red beret while speaking with journalists',
    imgPosition: 'center 15%',
    source: 'NEF123123 News | South Africa',
    paragraphs: [
      "Julius Malema questions Helen Zille's decision to oppose proceedings in the Western Cape High Court, insisting that the legal dispute should be heard in Johannesburg, where the alleged conduct took place.",
      "Economic Freedom Fighters (EFF) leader Julius Sello Malema has publicly questioned Helen Zille's decision to oppose a legal application brought against her in the Western Cape Division of the High Court in Cape Town.",
      'In a statement published on his official X account, Malema indicated that he and the EFF intend to pursue the matter in Johannesburg, arguing that the alleged conduct at the centre of the dispute took place there.',
      'Malema questioned why Zille appears determined to have the proceedings heard in Cape Town rather than Johannesburg.',
      '"We are suing her in Johannesburg, but she insists that the case be heard in Cape Town. What does she know about that court that gives her such confidence?" Malema stated.',
      'He further argued that Zille made the remarks in Johannesburg and is also a mayoral candidate in the city, questioning why she would prefer the matter to be heard outside Johannesburg.',
      'Malema maintained that the applicants would fight to have the case heard where the alleged conduct took place.',
    ],
  },
  effWorldAidsDay2026: {
    dot: 'N',
    category: 'NEF123123 NEWS | WORLD AIDS DAY 2026',
    title: 'EFF Statement on World AIDS Day 2026: Welcomes Lenacapavir Rollout Reaching 55,123 People',
    img: effWorldAidsDayImg,
    alt: 'Official EFF Statement on World AIDS Day 2026 dated 1 December 2026',
    imgPosition: 'center top',
    source: 'Economic Freedom Fighters via Google News · 1 December 2026',
    externalUrl:
      'https://news.google.com/rss/articles/CBMiZkFVX3lxTE04OFkwUERQQ2VSeVFud1cyUWhVdnlhTUFmeHZvd2YwUWJiX2ViVjVqdVRwZjRTVThEX2tjZkhoM0Z6WHVqTmN6ZDVSbUxJdHRjX0tFeUVmdUtERUV3bVlrczFwLUw0UQ?oc=5',
    externalLabel: 'Read Original Source →',
    paragraphs: [
      'On Tuesday, 1 December 2026, the Economic Freedom Fighters (EFF) joined the international community in commemorating World AIDS Day, remembering those who have lost their lives to AIDS-related illnesses and reaffirming its commitment to ending HIV/AIDS as a public health threat.',
      'The EFF noted that South Africa has made significant progress in combating HIV/AIDS through the expansion of antiretroviral treatment, expanded testing, and improved prevention methods—demonstrating what intentional public investment and scientific advancement can achieve.',
      'In particular, the EFF welcomed the introduction and rollout of Lenacapavir (LEN), a long-acting HIV prevention injection administered twice a year. By 7 September 2026, 55,123 people had initiated the injection across 360 public healthcare facilities in 24 districts and six provinces, with 71% of recipients being women—predominantly pregnant and breastfeeding mothers.',
      'Despite declining national HIV incidence, the EFF highlighted that infection remains concentrated among vulnerable groups—including female sex workers, young women aged 15–24, transgender women, and men who have sex with men—calling for sustained targeted prevention and equitable public healthcare.',
    ],
  },
  coalition: {
    slug: 'da-invites-eff-mk-party-municipal-coalition-talks',
    seoTitle: 'DA Invites EFF & MK to Municipal Coalition Talks | NEF123123',
    metaDescription:
      'In a major political shift, the Democratic Alliance formally invites the EFF and MK Party to municipal coalition talks across South Africa.',
    publishedDate: '2026-04-15',
    dot: 'N',
    category: 'SOUTH AFRICA · POLITICS',
    title: 'DA Makes U-Turn, Invites EFF and MK Party to Municipal Coalition Talks',
    img: coalitionImg,
    alt: 'EFF leader Julius Malema waving in an EFF cap surrounded by supporters',
    imgPosition: 'center 14%',
    source: 'Sources cited: TimesLIVE & SABC',
    paragraphs: [
      'In a surprising political shift, the Democratic Alliance (DA) has formally initiated coalition discussions with both the Economic Freedom Fighters (EFF) and the uMkhonto weSizwe (MK) Party as political parties scramble to form municipal coalition governments.',
      'According to confirmation from the EFF to TimesLIVE, the party received an official letter from the DA expressing interest in working together at the municipal level. EFF leadership has reportedly already held an initial meeting with the DA regarding the proposal, though the party stated it has not yet issued a formal response.',
      'Simultaneously, the DA is preparing to sit down with the MK Party within the next 48 hours. Speaking to the SABC, the MK Party’s national negotiator, Advocate Dali Mpofu, confirmed that the party has officially accepted the DA\'s invitation to begin coalition talks.',
      'The move has sparked wide debate across the political landscape, given the DA\'s long-standing public stance against partnering with either party. The DA previously entered the Government of National Unity (GNU) explicitly to keep the EFF and MK Party out of national governance, frequently warning voters against what it termed a "doomsday coalition" involving the ANC, EFF, and MK Party. With meetings now underway and scheduled, all eyes are on how these unexpected negotiations will reshape local governance.',
    ],
  },
  agriculture: {
    slug: 'eff-omphile-maotwe-insourcing-bill-parliament',
    seoTitle: 'Omphile Maotwe Urges Insourcing Bill Progress | NEF123123',
    metaDescription:
      'EFF Treasurer-General Hon. Omphile Maotwe urges Parliament to advance the Insourcing Bill to the desirability stage after four years.',
    publishedDate: '2026-04-15',
    dot: 'N',
    category: 'NEF123123 NEWS | PARLIAMENT',
    title: 'EFF’s Omphile Maotwe Urges Swift Progress on Insourcing Bill After Four Years',
    img: effInsourcingImg,
    alt: 'EFF Treasurer-General and MP Hon. Omphile Maotwe speaking outside Parliament on the EFF Insourcing Bill',
    imgPosition: 'center 12%',
    source: 'Economic Freedom Fighters · Parliament Reel',
    externalUrl: 'https://www.facebook.com/share/v/1JN4arz1oe/',
    externalLabel: 'Watch Video on Facebook →',
    paragraphs: [
      'In a video address from Parliament, EFF Treasurer-General and Member of Parliament Hon. Omphile Maotwe reflects on the four-year legislative journey of the Economic Freedom Fighters’ Insourcing Bill, which was first tabled in Parliament on 18 November 2022.',
      'Hon. Maotwe confirms that key state institutions—including National Treasury, the Presidency, and the Department of Public Service and Administration (DPSA)—have all expressed support for insourcing, noting that the remaining outstanding matters relate strictly to the technicalities of implementation.',
      'Addressing workers and the broader public, she stresses that the Insourcing Bill must now advance to the desirability stage without any further delays.',
      'She warns that workers and ordinary citizens cannot be expected to wait indefinitely for the legislation to be enacted into law, calling for decisive parliamentary momentum to end precarious outsourcing.',
    ],
  },
  sihleLonzi: {
    slug: 'eff-sihle-lonzi-weekly-parliament-youth-initiative',
    seoTitle: 'Hon. Sihle Lonzi Invites Youth Into Parliament | NEF123123',
    metaDescription:
      'EFF MP Hon. Sihle Lonzi launches a weekly initiative inviting South African students and young professionals to observe Parliamentary committees.',
    publishedDate: '2026-04-15',
    dot: 'N',
    category: 'NEF123123 NEWS | PARLIAMENT',
    title: 'EFF MP Hon. Sihle Lonzi Invites Students & Young Professionals Into Parliament Weekly',
    img: sihleLonziImg,
    alt: 'EFF Member of Parliament Hon. Sihle Lonzi speaking outside Parliament about inviting students and young professionals to observe Portfolio Committee proceedings',
    imgPosition: 'center 12%',
    source: 'Economic Freedom Fighters · Parliament Video',
    externalUrl: 'https://www.facebook.com/share/v/1KMb6CGar7/',
    externalLabel: 'Watch Video on Facebook →',
    paragraphs: [
      'Standing on the steps of Parliament, Economic Freedom Fighters (EFF) Member of Parliament Hon. Sihle Lonzi announced a weekly initiative welcoming students and young professionals from across South Africa to attend and observe Parliamentary Portfolio Committee proceedings.',
      'Hon. Lonzi explained that the programme is designed to give young citizens firsthand exposure to how Parliament operates, how oversight of government departments takes place, and how legislation and public budgets are interrogated.',
      'He emphasised that youth must be brought closer to Parliament and given meaningful opportunities to participate in decisions shaping their future, rather than having their future discussed behind closed doors without their involvement.',
    ],
  },
  malemaWaterCrisis: {
    slug: 'malema-past-warning-south-africa-water-crisis',
    seoTitle: 'Julius Malema’s Warning as SA Water Crisis Grows | NEF123123',
    metaDescription:
      'Julius Malema’s past warning on water shortages resurfaces as Bronkhorstspruit, Tshwane, and Johannesburg face escalating water restrictions.',
    publishedDate: '2026-04-15',
    dot: 'N',
    category: 'NEF123123 NEWS | SOUTH AFRICA',
    title: 'Julius Malema’s Past Warning Comes True as South Africa’s Water Crisis Escalates',
    img: malemaWaterCrisisImg,
    alt: 'NEF123123 video report featuring Julius Malema and Bronkhorstspruit residents facing a worsening water crisis',
    imgPosition: 'center',
    source: 'NEF123123 · Facebook Video',
    externalUrl: 'https://www.facebook.com/share/v/1Drffe8xqh/',
    externalLabel: 'Watch Video on Facebook →',
    paragraphs: [
      'Julius Malema previously told communities facing water shortages to demand help from the party they voted for. Now, as reported from the ground, the water crisis has become a serious concern for South Africans across multiple municipalities.',
      'In Bronkhorstspruit, desperate residents are forced to fetch water from a local stream after a chlorine issue at the water treatment facility left over 500 people hospitalised with stomach cramps.',
      'Since 20 October, the City of Tshwane has restricted residents in affected areas to using tap water only to flush toilets as municipal water supply and safety pressures mount.',
      'Meanwhile, the City of Johannesburg is implementing Level 2 water restrictions starting on the 21st—banning the watering of gardens and hosing down of driveways to support strained reservoir levels while multiple areas remain without water.',
    ],
  },
  africaDignity: {
    slug: 'african-future-dignity-self-determination',
    seoTitle: 'African Future Rooted in Dignity & Self-Rule | NEF123123',
    metaDescription:
      'Examining how accountable institutions, regional trade corridors, and economic agency build an African future rooted in dignity and self-determination.',
    publishedDate: '2026-04-15',
    dot: 'N',
    category: 'AFRICA',
    title: 'Building an African future rooted in dignity and self-determination',
    img: 'https://images.unsplash.com/photo-1516026672322-bc52d61a55d5?auto=format&fit=crop&w=900&q=80',
    alt: 'African landscape',
    imgPosition: 'center',
    source: 'NEF123123 Perspective · Africa in Focus',
    paragraphs: [
      'Across the continent, a renewed conversation is taking shape around what true self-determination requires in the twenty-first century: institutions built to serve citizens, regional trade corridors controlled by African producers, and civic education rooted in shared accountability.',
      'Economists and community organisers point out that political independence reaches its full promise only when accompanied by economic agency—where households, workers, and local enterprises participate directly in value creation.',
      'Strengthening cross-border partnerships between African universities, cooperatives, and municipal planners is creating practical pathways to share technical skills, lower barriers to intra-African commerce, and build resilient public institutions.',
      'At the heart of this vision is human dignity: ensuring that policy decisions prioritise safe neighbourhoods, quality education, reliable infrastructure, and opportunities that allow young people to build lasting prosperity at home.',
    ],
  },
  africaDevelopment: {
    slug: 'who-owns-future-of-african-development',
    seoTitle: 'Who Owns the Future of African Development? | NEF123123',
    metaDescription:
      'As infrastructure reshapes African cities, domestic procurement, local engineering, and transparent financing determine who owns long-term value.',
    publishedDate: '2026-04-15',
    dot: 'N',
    category: 'DEVELOPMENT',
    title: 'Who owns the future of African development?',
    img: 'https://images.unsplash.com/photo-1486406146926-c627a92ad1ab?auto=format&fit=crop&w=900&q=80',
    alt: 'Modern city buildings',
    imgPosition: 'center',
    source: 'NEF123123 Perspective · Development & Infrastructure',
    paragraphs: [
      'From ports and power grids to digital backbone networks and urban transit, infrastructure investment is reshaping African cities at unprecedented speed. Yet a critical question remains at the centre of every project: who captures the long-term economic value?',
      'When public-interest safeguards, domestic procurement rules, and local engineering participation are embedded from the outset, major capital projects build lasting domestic industrial capacity rather than leaving behind debt and imported dependency.',
      'Regional development specialists advocate transparent financing terms, municipal technical capacity building, and stronger participation by local pension funds and development banks so communities share in the returns of productive assets.',
      'Owning the future of development means measuring success not merely by ribbon-cutting ceremonies, but by reliable energy for small manufacturers, affordable logistics for local producers, and durable public value for generations.',
    ],
  },
  africaLand: {
    slug: 'land-resources-shared-prosperity',
    seoTitle: 'Land, Resources & Shared African Prosperity | NEF123123',
    metaDescription:
      'How equitable land tenure, local mineral beneficiation, and stewardship turn Africa’s natural wealth into durable, shared prosperity.',
    publishedDate: '2026-04-15',
    dot: 'N',
    category: 'LAND & RESOURCES',
    title: 'Land, resources and the promise of shared prosperity',
    img: 'https://images.unsplash.com/photo-1532629345422-7515f3d16bb6?auto=format&fit=crop&w=900&q=80',
    alt: 'Hands holding soil and a seedling',
    imgPosition: 'center',
    source: 'NEF123123 Perspective · Land & Resources',
    paragraphs: [
      'Land and natural resources form the foundation of Africa’s economic potential—spanning fertile arable soils, freshwater basins, critical transition minerals, and renewable energy corridors.',
      'For decades, raw resource extraction without local beneficiation exported jobs and industrial margins abroad while leaving host communities vulnerable to ecological strain and volatile boom-and-bust cycles.',
      'A stewardship-driven model places equitable land tenure, environmental restoration, and domestic mineral and agricultural processing at the centre of national development strategies.',
      'By pairing fair ownership frameworks with accessible credit, extension services, and community equity stakes, Africa’s natural wealth can anchor broad-based opportunity and shared prosperity across both rural and urban communities.',
    ],
  },
  industrialisation: {
    slug: 'continental-value-addition-local-manufacturing',
    seoTitle: 'Continental Value Addition & Manufacturing | NEF123123',
    metaDescription:
      'Why shifting from raw commodity exports to African beneficiation and local manufacturing strengthens jobs, currencies, and economic sovereignty.',
    publishedDate: '2026-04-15',
    dot: 'N',
    category: 'INDUSTRIALISATION',
    title: 'Continental Value Addition & Local Manufacturing',
    img: 'https://images.unsplash.com/photo-1504917595217-d4dc5ebe6122?auto=format&fit=crop&w=1100&q=85',
    alt: 'Industrial production facility',
    imgPosition: 'center',
    source: 'NEF123123 Editorial Desk · Industrialisation',
    paragraphs: [
      'Across Africa’s industrial corridors, policy attention is increasingly shifting away from exporting raw commodities and toward domestic beneficiation, component assembly, and finished-goods manufacturing.',
      'Economists note that exporting unprocessed minerals and agricultural crops transfers the highest-margin stages of production—and the skilled engineering, logistics, and fabrication jobs tied to them—to external markets.',
      'Expanding special industrial zones powered by reliable electricity, regional rail links, and technical training colleges enables domestic enterprises to turn local raw materials into construction steel, processed foods, pharmaceuticals, and clean-energy hardware.',
      'Retaining value addition on the continent strengthens currency stability, widens the tax base for public services, and creates durable pathways for youth employment and technological sovereignty.',
    ],
  },
  affiliatePartners: {
    dot: 'A',
    category: 'AMAZON & SHOPIFY PARTNERS',
    title: 'Amazon & Shopify Partner Marketing',
    img: null,
    alt: '',
    imgPosition: 'center',
    source: 'Partner Marketing Overview · Amazon & Shopify',
    paragraphs: [
      'Partner marketing through Amazon and Shopify gives publishers, creators, and online storefronts a direct way to recommend verified products and earn referral commissions when visitors complete qualifying purchases.',
      'With Amazon Partner storefronts, featured links direct shoppers straight to marketplace listings across home essentials, electronics, books, and everyday goods, with real-time pricing and checkout handled securely on Amazon.',
      'Shopify partner marketing complements marketplace links by connecting audiences to independent direct-to-consumer brands, niche retail stores, and digital product storefronts powered by Shopify’s e-commerce platform and partner tracking tools.',
      'Clear sponsorship disclosure ensures shoppers always know when links are sponsored, while curated Amazon and Shopify recommendations keep product discovery focused on practical value at no extra cost to the buyer.',
    ],
  },
};

// Permanent client-side duplicate prevention for live RSS, Atom, WP-JSON, and Sport API feeds.
// Uses normalized canonical URLs, content fingerprints, 4-gram shingles, cosine similarity,
// and novel-fact checks (never relies on headlines alone) against both existing NEF123123
// articles and items within the same feed batch.
const LIVE_FEED_STOPWORDS = new Set([
  'the', 'and', 'for', 'with', 'that', 'this', 'from', 'have', 'has', 'had',
  'are', 'was', 'were', 'been', 'will', 'would', 'could', 'should', 'into',
  'over', 'after', 'before', 'their', 'they', 'them', 'which', 'about', 'more',
  'also', 'than', 'when', 'what', 'where', 'while', 'says', 'said', 'told',
  'not', 'but', 'can', 'its', 'our', 'out', 'all', 'who', 'how', 'why', 'now',
  'new', 'one', 'two', 'his', 'her', 'she', 'him', 'you', 'your', 'may', 'must',
]);

function normalizeFeedUrlKey(rawUrl) {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed, OFFICIAL_SITE_ORIGIN);
    const host = parsed.hostname.toLowerCase().replace(/^www\./, '');
    const pathname = parsed.pathname.replace(/\/+$/, '').toLowerCase();
    const kept = [];
    parsed.searchParams.forEach((v, k) => {
      const lk = k.toLowerCase();
      if (
        lk.startsWith('utm_') ||
        lk.startsWith('at_') ||
        ['fbclid', 'gclid', 'ref', 'source', 'si', 'igshid', 'ocid', 'cmpid'].includes(lk)
      ) {
        return;
      }
      kept.push([lk, v.trim()]);
    });
    kept.sort((a, b) => a[0].localeCompare(b[0]));
    const qs = kept.length ? `?${kept.map(([k, v]) => `${k}=${v}`).join('&')}` : '';
    return `https://${host}${pathname}${qs}`;
  } catch {
    return trimmed.toLowerCase().replace(/\/+$/, '');
  }
}

function normalizeLiveFeedText(text) {
  return String(text || '')
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function tokenizeLiveFeedText(normText) {
  if (!normText) return [];
  return normText
    .split(' ')
    .filter((w) => w.length >= 3 && !LIVE_FEED_STOPWORDS.has(w));
}

function buildLiveShingles(normText, n = 4) {
  const words = normText ? normText.split(' ').filter((w) => w.length >= 2) : [];
  const set = new Set();
  for (let i = 0; i <= words.length - n; i += 1) {
    set.add(words.slice(i, i + n).join(' '));
  }
  return set;
}

function liveCosine(tokensA, tokensB) {
  if (!tokensA.length || !tokensB.length) return 0;
  const fA = new Map();
  const fB = new Map();
  tokensA.forEach((t) => fA.set(t, (fA.get(t) || 0) + 1));
  tokensB.forEach((t) => fB.set(t, (fB.get(t) || 0) + 1));
  let dot = 0;
  let nA = 0;
  let nB = 0;
  fA.forEach((v, k) => {
    nA += v * v;
    if (fB.has(k)) dot += v * fB.get(k);
  });
  fB.forEach((v) => {
    nB += v * v;
  });
  return nA && nB ? dot / (Math.sqrt(nA) * Math.sqrt(nB)) : 0;
}

function liveJaccard(setA, setB) {
  if (!setA.size || !setB.size) return 0;
  let inter = 0;
  setA.forEach((v) => {
    if (setB.has(v)) inter += 1;
  });
  return inter / (setA.size + setB.size - inter);
}

const PUBLISHED_CATALOG_FEED_SIGNATURES = Object.values(articleCatalog)
  .filter((a) => a && a.slug)
  .map((a) => {
    const normTitle = normalizeLiveFeedText(a.title);
    const normBody = normalizeLiveFeedText((a.paragraphs || []).join(' '));
    const titleTokens = tokenizeLiveFeedText(normTitle);
    const bodyTokens = tokenizeLiveFeedText(normBody);
    return {
      urlKey: normalizeFeedUrlKey(a.externalUrl || `/news/${a.slug}`),
      normTitle,
      normBody,
      titleTokens,
      bodyTokens,
      bodyShingles: buildLiveShingles(normBody, 4),
      distinctive: new Set([...titleTokens, ...bodyTokens].filter((t) => t.length >= 4)),
    };
  });

function deduplicateLiveNewsItems(items, extractor) {
  const accepted = [];
  const acceptedSigs = [...PUBLISHED_CATALOG_FEED_SIGNATURES];

  for (const item of items || []) {
    const info = extractor(item);
    const forecastDate = info.forecastDate;
    const normTitle = normalizeLiveFeedText(info.title);
    if (!normTitle) continue;
    const normBody = normalizeLiveFeedText(info.body || '');
    const urlKey = normalizeFeedUrlKey(info.url || '');
    const titleTokens = tokenizeLiveFeedText(normTitle);
    const bodyTokens = tokenizeLiveFeedText(normBody);
    const bodyShingles = buildLiveShingles(normBody, 4);
    const distinctive = new Set(bodyTokens.filter((t) => t.length >= 4));

    let isDuplicate = false;
    for (const prev of acceptedSigs) {
      if (urlKey && prev.urlKey && urlKey === prev.urlKey) {
        isDuplicate = true;
        break;
      }
      if (normBody.length >= 60 && prev.normBody && normBody === prev.normBody) {
        isDuplicate = true;
        break;
      }
      // Recurring forecasts often reuse a template. Different explicit forecast
      // dates are distinct reports, even when almost all summary words match.
      if (forecastDate && prev.forecastDate && forecastDate !== prev.forecastDate) continue;
      const shJac = liveJaccard(bodyShingles, prev.bodyShingles);
      const bodyCos = liveCosine(bodyTokens, prev.bodyTokens);
      const headCos = liveCosine(titleTokens, prev.titleTokens);

      let novel = 0;
      distinctive.forEach((tok) => {
        if (!prev.distinctive.has(tok)) novel += 1;
      });
      const novelRatio = distinctive.size > 0 ? novel / distinctive.size : 1;

      if (shJac >= 0.42 || (bodyCos >= 0.8 && shJac >= 0.22)) {
        isDuplicate = true;
        break;
      }
      if (headCos >= 0.5 && bodyCos >= 0.55 && novelRatio < 0.42) {
        isDuplicate = true;
        break;
      }
      if (!normBody && normTitle === prev.normTitle) {
        isDuplicate = true;
        break;
      }
    }

    if (isDuplicate) continue;

    accepted.push(item);
    acceptedSigs.push({
      forecastDate,
      urlKey,
      normTitle,
      normBody,
      titleTokens,
      bodyTokens,
      bodyShingles,
      distinctive: new Set([...titleTokens, ...bodyTokens].filter((t) => t.length >= 4)),
    });
  }

  return accepted;
}

function findArticleByPath(pathname) {
  const cleaned = String(pathname || '')
    .split('?')[0]
    .split('#')[0]
    .replace(/\.html$/i, '')
    .replace(/\/+$/, '');
  const match = cleaned.match(/^\/news\/([a-z0-9-]+)$/i);
  if (!match) return null;
  const slug = match[1].toLowerCase();
  return Object.values(articleCatalog).find((item) => item.slug === slug) || null;
}

const clickableStoryContainers = Array.from(
  document.querySelectorAll(
    '.story-body-clickable[data-article-id], .news-dispatch-clickable[data-article-id], .affiliate-ad-clickable-card[data-article-id]'
  )
);
const articleReaderModal = document.getElementById('articleReaderModal');
const closeArticleModalBtn = document.getElementById('closeArticleModal');
const closeArticleModalFooterBtn = document.getElementById('closeArticleModalFooter');
const articleModalBackdrop = document.getElementById('articleModalBackdrop');
const articleModalDot = document.getElementById('articleModalDot');
const articleModalCategory = document.getElementById('articleModalCategory');
const articleReaderTitle = document.getElementById('articleReaderTitle');
const articleModalMedia = articleReaderModal?.querySelector('.article-modal-media');
const articleModalImg = document.getElementById('articleModalImg');
const articleModalText = document.getElementById('articleModalText');
const articleModalSource = document.getElementById('articleModalSource');
let lastReaderTrigger = null;
let activeEditorialSlug = null;

// Share only links included in the deployed edition. A browser fallback
// or a failed lookup must leave the original publisher link usable.
let readerVersion = 0;
async function addPublishedReportLink(article, version) {
  try {
    const links = await getFeedJson('/data/report-links.json', { cache:'no-cache' });
    if (version !== readerVersion || articleReaderModal.hidden) return;
    const id = Array.isArray(links) ? links.find(row=>row.url===article.reportUrl)?.id : links?.[article.reportUrl];
    const html = reportShareHtml(id, article.title);
    if (!html) return;
    articleReaderTitle.insertAdjacentHTML('afterend', html);
    enableSharing(articleReaderModal.querySelector('.story-share'), article.title);
  } catch {
    // The report and its source are independent of the sharing lookup.
  }
}

function openArticleReader(articleOrId, triggerEl, options = {}) {
  const article =
    typeof articleOrId === 'string' ? articleCatalog[articleOrId] : articleOrId;
  if (!articleReaderModal || !article) return;
  lastReaderTrigger = triggerEl || null;
  if (articleModalDot) articleModalDot.textContent = article.dot || 'N';
  if (articleModalCategory) articleModalCategory.textContent = article.category || 'NEF123123';
  if (articleReaderTitle) articleReaderTitle.textContent = article.title || '';
  // A live wire brief may have no NEF article URL. Never reuse the last story's buttons.
  readerVersion++;
  articleReaderModal.querySelector('.story-share')?.remove();
  if (articleReaderTitle && article.slug && Object.values(articleCatalog).some(entry => entry.slug === article.slug)) {
    articleReaderTitle.insertAdjacentHTML('afterend', storyShareHtml(article.slug, article.title));
    enableSharing(articleReaderModal.querySelector('.story-share'), article.title);
  } else if (articleReaderTitle && article.reportUrl && !article.slug) {
    addPublishedReportLink(article, readerVersion);
  }
  if (articleModalMedia && articleModalImg) {
    if (article.img) {
      articleModalMedia.hidden = false;
      articleModalImg.setAttribute('referrerpolicy', 'no-referrer');
      articleModalImg.setAttribute('src', article.img);
      articleModalImg.setAttribute('alt', article.alt || article.title || '');
      articleModalImg.style.objectFit = article.imgFit || '';
      articleModalImg.style.objectPosition = article.imgPosition || 'center';
      articleModalImg.onerror = () => {
        articleModalMedia.hidden = true;
      };
    } else {
      articleModalMedia.hidden = true;
      articleModalImg.removeAttribute('src');
      articleModalImg.setAttribute('alt', '');
      articleModalImg.style.objectFit = '';
      articleModalImg.onerror = null;
    }
  }
  if (articleModalText) {
    articleModalText.textContent = '';
    (article.paragraphs || []).forEach((copy) => {
      const p = document.createElement('p');
      p.textContent = copy;
      articleModalText.appendChild(p);
    });
  }
  if (articleModalSource) {
    articleModalSource.textContent = article.source || '';
    if (article.externalUrl && /^https:\/\//i.test(article.externalUrl)) {
      const extLink = document.createElement('a');
      extLink.className = 'article-modal-ext-link';
      extLink.href = safeStoryLink(article.externalUrl, '/news/');
      extLink.target = '_blank';
      extLink.rel = 'noopener noreferrer';
      extLink.textContent = article.externalLabel || 'Read full report →';
      articleModalSource.appendChild(extLink);
    }
  }

  if (article.slug) {
    activeEditorialSlug = article.slug;
    const articlePath = `/news/${article.slug}`;
    if (
      !options.skipHistory &&
      /^https?:$/i.test(window.location.protocol) &&
      window.location.pathname !== articlePath
    ) {
      try {
        window.history.pushState({ articleSlug: article.slug }, '', articlePath);
      } catch {
        // Ignore history pushState restrictions in sandboxed environments
      }
    }
    const dynamicCanonical = buildDynamicCanonicalUrl(articlePath);
    applyPageSeo({
      title: article.seoTitle || `${article.title} | NEF123123`,
      description: article.metaDescription || (article.paragraphs && article.paragraphs[0]) || HOME_SEO.description,
      canonicalUrl: dynamicCanonical,
      ogType: 'article',
      image: article.img,
      article,
    });
  }

  articleReaderModal.hidden = false;
  document.body.style.overflow = 'hidden';
  closeArticleModalBtn?.focus();
}

function closeArticleReader(options = {}) {
  if (!articleReaderModal || articleReaderModal.hidden) return;
  articleReaderModal.hidden = true;
  queueMicrotask(applyNewsDeck);
  document.body.style.overflow = '';
  if (activeEditorialSlug) {
    activeEditorialSlug = null;
    if (
      !options.skipHistory &&
      /^https?:$/i.test(window.location.protocol) &&
      /^\/news\//i.test(window.location.pathname)
    ) {
      try {
        window.history.pushState({}, '', '/');
      } catch {
        // Ignore history pushState restrictions
      }
    }
    applyPageSeo(HOME_SEO);
  }
  lastReaderTrigger?.focus();
}

// Sync initial SEO and support direct /news/<slug> routing if served via fallback
(() => {
  const matchedArticle = findArticleByPath(window.location.pathname);
  if (matchedArticle) {
    openArticleReader(matchedArticle, null, { skipHistory: true });
  } else {
    applyPageSeo({
      ...HOME_SEO,
      canonicalUrl: buildDynamicCanonicalUrl(window.location.pathname),
    });
  }
})();

window.addEventListener('popstate', () => {
  const matchedArticle = findArticleByPath(window.location.pathname);
  if (matchedArticle) {
    openArticleReader(matchedArticle, null, { skipHistory: true });
  } else if (articleReaderModal && !articleReaderModal.hidden) {
    closeArticleReader({ skipHistory: true });
  } else {
    applyPageSeo({
      ...HOME_SEO,
      canonicalUrl: buildDynamicCanonicalUrl(window.location.pathname),
    });
  }
});

clickableStoryContainers.forEach((storyContainer) => {
  const articleId = storyContainer.dataset.articleId;
  const readBtn = storyContainer.querySelector('.story-read-btn, .dispatch-read-btn, .ad-read-btn');

  storyContainer.addEventListener('click', (event) => {
    if (event.target.closest('a')) return;
    if (event.target.closest('button') && event.target.closest('button') !== readBtn) return;
    openArticleReader(articleId, readBtn || storyContainer);
  });

  // Native buttons and links provide keyboard activation; keep the body
  // clickable for pointer users without making it a nested interactive control.
  readBtn?.addEventListener('click', (event) => {
    event.stopPropagation();
    openArticleReader(articleId, readBtn);
  });
});

document
  .querySelectorAll('.msn-card-media-btn[data-article-id], .affiliate-ad-clickable[data-article-id]')
  .forEach((mediaBtn) => {
    mediaBtn.addEventListener('click', () => {
      openArticleReader(mediaBtn.dataset.articleId, mediaBtn);
    });
  });

closeArticleModalBtn?.addEventListener('click', () => closeArticleReader());
closeArticleModalFooterBtn?.addEventListener('click', () => closeArticleReader());
articleModalBackdrop?.addEventListener('click', () => closeArticleReader());

document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && articleReaderModal && !articleReaderModal.hidden) {
    closeArticleReader();
  }
});

// Live Weather Section (Open-Meteo live forecast & city search)
(() => {
  const cities = {
    johannesburg: { name: 'Johannesburg', region: 'Gauteng · South Africa', lat: -26.2041, lon: 28.0473 },
    'cape-town': { name: 'Cape Town', region: 'Western Cape · South Africa', lat: -33.9249, lon: 18.4241 },
    durban: { name: 'Durban', region: 'KwaZulu-Natal · South Africa', lat: -29.8587, lon: 31.0218 },
    pretoria: { name: 'Pretoria', region: 'Gauteng · South Africa', lat: -25.7479, lon: 28.2293 },
    gqeberha: { name: 'Gqeberha', region: 'Eastern Cape · South Africa', lat: -33.9608, lon: 25.6022 },
    nairobi: { name: 'Nairobi', region: 'Nairobi County · Kenya', lat: -1.2921, lon: 36.8219 },
    lagos: { name: 'Lagos', region: 'Lagos State · Nigeria', lat: 6.5244, lon: 3.3792 },
  };

  const saSnapshotKeys = ['johannesburg', 'cape-town', 'durban', 'gqeberha'];
  const saRegionShortLabels = {
    johannesburg: 'Joburg · GP',
    'cape-town': 'Cape Town · WC',
    durban: 'Durban · KZN',
    gqeberha: 'Gqeberha · EC',
  };

  const cityTabs = Array.from(document.querySelectorAll('.weather-city-tab'));
  const unitBtns = Array.from(document.querySelectorAll('.weather-unit-btn'));
  const searchForm = document.getElementById('weatherSearchForm');
  const cityInput = document.getElementById('weatherCityInput');
  const locateBtn = document.getElementById('weatherLocateBtn');
  const refreshBtn = document.getElementById('weatherRefreshBtn');

  const regionEl = document.getElementById('weatherRegionLabel');
  const cityEl = document.getElementById('weatherCityName');
  const updatedEl = document.getElementById('weatherUpdatedText');
  const iconHeroEl = document.getElementById('weatherCurrentIcon');
  const tempMainEl = document.getElementById('weatherTempMain');
  const condLabelEl = document.getElementById('weatherConditionLabel');
  const highLowEl = document.getElementById('weatherHighLow');
  const feelsEl = document.getElementById('weatherFeelsLike');
  const humidityEl = document.getElementById('weatherHumidity');
  const windEl = document.getElementById('weatherWind');
  const rainEl = document.getElementById('weatherRainChance');
  const forecastListEl = document.getElementById('weatherForecastList');
  const regionalGridEl = document.getElementById('weatherRegionalGrid');
  const feedbackEl = document.getElementById('weatherSearchFeedback');

  const compactTriggerEl = document.getElementById('weatherCompactTrigger');
  const compactIconEl = document.getElementById('weatherCompactIcon');
  const compactTempEl = document.getElementById('weatherCompactTemp');
  const compactCityEl = document.getElementById('weatherCompactCity');
  const compactMetaEl = document.getElementById('weatherCompactMeta');
  const compactHiLoEl = document.getElementById('weatherCompactHiLo');
  const compactHumidityEl = document.getElementById('weatherCompactHumidity');
  const compactWindEl = document.getElementById('weatherCompactWind');
  const compactRainEl = document.getElementById('weatherCompactRain');
  const compactRegionsEl = document.getElementById('weatherCompactRegions');

  const weatherModalEl = document.getElementById('weatherDetailModal');
  const weatherModalBackdropEl = document.getElementById('weatherModalBackdrop');
  const closeWeatherModalBtn = document.getElementById('closeWeatherModal');
  const closeWeatherModalFooterBtn = document.getElementById('closeWeatherModalFooter');

  if (!cityEl || !forecastListEl) return;

  function openWeatherModal() {
    if (!weatherModalEl) return;
    weatherModalEl.hidden = false;
    compactTriggerEl?.setAttribute('aria-expanded', 'true');
    document.body.style.overflow = 'hidden';
    closeWeatherModalBtn?.focus();
    refreshWeather().catch(()=>{});
  }

  function closeWeatherModal() {
    if (!weatherModalEl || weatherModalEl.hidden) return;
    weatherModalEl.hidden = true;
    compactTriggerEl?.setAttribute('aria-expanded', 'false');
    document.body.style.overflow = '';
    compactTriggerEl?.focus();
  }

  compactTriggerEl?.addEventListener('click', openWeatherModal);
  closeWeatherModalBtn?.addEventListener('click', closeWeatherModal);
  closeWeatherModalFooterBtn?.addEventListener('click', closeWeatherModal);
  weatherModalBackdropEl?.addEventListener('click', closeWeatherModal);
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && weatherModalEl && !weatherModalEl.hidden) {
      closeWeatherModal();
    }
  });

  let activeCityKey = 'johannesburg';
  let activeLocation = { ...cities.johannesburg };
  let activeUnit = 'c';
  let lastWeatherPayload = null;
  let lastWeatherRetrievedAt = null;
  let weatherRefreshFailed = false;
  const nextWeatherRequest = createLatestRequestGuard();
  const nextWeatherSelection = createLatestRequestGuard();
  let lastSnapshotPayloads = null;

  function wmoLabel(code) {
    if (code === 0) return 'Clear sky';
    if (code === 1) return 'Mainly clear';
    if (code === 2) return 'Partly cloudy';
    if (code === 3) return 'Overcast';
    if (code === 45 || code === 48) return 'Fog & mist';
    if ([51, 53, 55, 56, 57].includes(code)) return 'Light drizzle';
    if ([61, 63, 65, 66, 67].includes(code)) return 'Rain';
    if ([71, 73, 75, 77, 85, 86].includes(code)) return 'Snow';
    if ([80, 81, 82].includes(code)) return 'Rain showers';
    if ([95, 96, 99].includes(code)) return 'Thunderstorm';
    return Number.isInteger(code) ? 'Variable clouds' : 'Conditions unavailable';
  }

  function formatTemp(celsius) {
    if (typeof celsius !== 'number' || Number.isNaN(celsius)) return '--°';
    const val = activeUnit === 'f' ? (celsius * 9) / 5 + 32 : celsius;
    return `${Math.round(val)}°${activeUnit.toUpperCase()}`;
  }

  function createWeatherSvg(code, isDay, size, onDark) {
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('viewBox', '0 0 32 32');
    svg.setAttribute('width', String(size));
    svg.setAttribute('height', String(size));
    svg.setAttribute('aria-hidden', 'true');

    const sunColor = '#ffd54f';
    const cloudColor = onDark ? '#ffffff' : '#0d6bb0';
    const rainColor = onDark ? '#bae6fd' : '#1888d6';

    const addCloud = (yOffset = 0) => {
      const path = document.createElementNS(ns, 'path');
      path.setAttribute(
        'd',
        `M9 ${22 + yOffset}h14a4.5 4.5 0 0 0 .6-8.96A6.5 6.5 0 0 0 11.2 11a5 5 0 0 0-2.2 11z`
      );
      path.setAttribute('fill', cloudColor);
      svg.appendChild(path);
    };

    const addSun = (cx, cy, r) => {
      const circle = document.createElementNS(ns, 'circle');
      circle.setAttribute('cx', String(cx));
      circle.setAttribute('cy', String(cy));
      circle.setAttribute('r', String(r));
      circle.setAttribute('fill', sunColor);
      svg.appendChild(circle);
    };

    if (code === 0 || code === 1) {
      if (isDay === 0) {
        const moon = document.createElementNS(ns, 'path');
        moon.setAttribute('d', 'M19.5 7.5a8.5 8.5 0 1 0 5 15.2A7 7 0 0 1 19.5 7.5z');
        moon.setAttribute('fill', sunColor);
        svg.appendChild(moon);
      } else {
        addSun(16, 16, 6.2);
        const rays = document.createElementNS(ns, 'path');
        rays.setAttribute(
          'd',
          'M16 4v3M16 25v3M4 16h3M25 16h3M7.5 7.5l2.2 2.2M22.3 22.3l2.2 2.2M24.5 7.5l-2.2 2.2M9.7 22.3l-2.2 2.2'
        );
        rays.setAttribute('stroke', sunColor);
        rays.setAttribute('stroke-width', '2');
        rays.setAttribute('stroke-linecap', 'round');
        svg.appendChild(rays);
      }
    } else if (code === 2) {
      addSun(11.5, 11.5, 4.5);
      addCloud(1);
    } else if ([51, 53, 55, 56, 57, 61, 63, 65, 66, 67, 80, 81, 82].includes(code)) {
      addCloud(-2);
      const drops = document.createElementNS(ns, 'path');
      drops.setAttribute('d', 'M11 23l-1.5 4M16.5 23l-1.5 4M22 23l-1.5 4');
      drops.setAttribute('stroke', rainColor);
      drops.setAttribute('stroke-width', '2.1');
      drops.setAttribute('stroke-linecap', 'round');
      svg.appendChild(drops);
    } else if ([95, 96, 99].includes(code)) {
      addCloud(-2);
      const bolt = document.createElementNS(ns, 'path');
      bolt.setAttribute('d', 'M17 20l-3.5 5h3l-1.5 4 4.5-5.5h-3z');
      bolt.setAttribute('fill', sunColor);
      svg.appendChild(bolt);
    } else {
      addCloud(0);
    }
    return svg;
  }

  function renderWeatherUI() {
    if (!lastWeatherPayload) return;
    const { current, daily, timezone } = lastWeatherPayload;
    if (regionEl) regionEl.textContent = activeLocation.region || 'Live Coordinates';
    if (cityEl) cityEl.textContent = activeLocation.name || 'Weather';

    const updatedTime = lastWeatherRetrievedAt?.toLocaleString('en-ZA', {
      timeZone: 'Africa/Johannesburg', day:'numeric',month:'short',hour:'2-digit',minute:'2-digit',
    }) || '—';
    if (updatedEl) {
      updatedEl.textContent = (weatherRefreshFailed ? 'Last known forecast · retrieved ' : 'Forecast retrieved ') + updatedTime + ' SAST';
    }

    if (iconHeroEl) {
      iconHeroEl.textContent = '';
      iconHeroEl.appendChild(
        createWeatherSvg(current?.weather_code ?? 2, current?.is_day ?? 1, 44, true)
      );
    }

    if (tempMainEl) tempMainEl.textContent = formatTemp(current?.temperature_2m);
    if (condLabelEl) condLabelEl.textContent = wmoLabel(current?.weather_code);
    if (highLowEl && daily) {
      const hi = daily.temperature_2m_max?.[0];
      const lo = daily.temperature_2m_min?.[0];
      highLowEl.textContent = `High ${formatTemp(hi)} / Low ${formatTemp(lo)}`;
    }
    if (feelsEl) feelsEl.textContent = formatTemp(current?.apparent_temperature);
    if (humidityEl) {
      humidityEl.textContent =
        typeof current?.relative_humidity_2m === 'number'
          ? `${Math.round(current.relative_humidity_2m)}%`
          : '--%';
    }
    if (windEl) {
      windEl.textContent =
        typeof current?.wind_speed_10m === 'number'
          ? `${Math.round(current.wind_speed_10m)} km/h`
          : '-- km/h';
    }
    if (rainEl) {
      const prob = daily?.precipitation_probability_max?.[0];
      rainEl.textContent = Number.isFinite(prob) ? `${Math.round(prob)}%` : '—';
    }

    if (compactIconEl) {
      compactIconEl.textContent = '';
      compactIconEl.appendChild(
        createWeatherSvg(current?.weather_code ?? 2, current?.is_day ?? 1, 28, true)
      );
    }
    const condText = wmoLabel(current?.weather_code);
    const humText =
      typeof current?.relative_humidity_2m === 'number'
        ? `${Math.round(current.relative_humidity_2m)}%`
        : '--%';
    const windText =
      typeof current?.wind_speed_10m === 'number'
        ? `${Math.round(current.wind_speed_10m)} km/h`
        : '-- km/h';
    const prob = daily?.precipitation_probability_max?.[0];
    const rainText = Number.isFinite(prob) ? `${Math.round(prob)}%` : '—';

    if (compactTempEl) compactTempEl.textContent = formatTemp(current?.temperature_2m);
    if (compactCityEl) {
      compactCityEl.textContent = `${activeLocation.name || 'Weather'}: ${condText}`;
    }
    if (compactMetaEl) {
      const regionText = activeLocation.region || 'South Africa';
      compactMetaEl.textContent = `${weatherRefreshFailed ? 'Last known · ' : ''}${regionText} · Humidity ${humText} · Wind ${windText} · Rain ${rainText}`;
    }
    if (compactHiLoEl && daily) {
      compactHiLoEl.textContent = `H ${formatTemp(daily.temperature_2m_max?.[0])} / L ${formatTemp(
        daily.temperature_2m_min?.[0]
      )}`;
    }
    if (compactHumidityEl) compactHumidityEl.textContent = `Humidity ${humText}`;
    if (compactWindEl) compactWindEl.textContent = `Wind ${windText}`;
    if (compactRainEl) compactRainEl.textContent = `Rain ${rainText}`;

    forecastListEl.textContent = '';
    const days = daily?.time || [];
    days.slice(0, 5).forEach((dateStr, idx) => {
      const row = document.createElement('div');
      row.className = 'weather-forecast-row';

      const daySpan = document.createElement('span');
      daySpan.className = 'weather-day-name';
      if (idx === 0) {
        daySpan.textContent = 'Today';
      } else {
        const dt = new Date(`${dateStr}T12:00:00`);
        daySpan.textContent = dt.toLocaleDateString('en-ZA', { weekday: 'short', day: 'numeric' });
      }

      const code = daily.weather_code?.[idx];
      const iconWrap = document.createElement('span');
      iconWrap.className = 'weather-day-icon';
      if (Number.isInteger(code)) iconWrap.appendChild(createWeatherSvg(code, 1, 22, false));

      const condSpan = document.createElement('span');
      condSpan.className = 'weather-day-cond';
      condSpan.textContent = wmoLabel(code);

      const tempsWrap = document.createElement('span');
      tempsWrap.className = 'weather-day-temps';

      const rainSpan = document.createElement('span');
      rainSpan.className = 'weather-day-rain';
      const rainPct = daily.precipitation_probability_max?.[idx];
      rainSpan.textContent = typeof rainPct === 'number' ? `${rainPct}%` : '—';
      rainSpan.title = 'Precipitation chance';

      const hiSpan = document.createElement('span');
      hiSpan.className = 'weather-temp-hi';
      hiSpan.textContent = formatTemp(daily.temperature_2m_max?.[idx]);

      const loSpan = document.createElement('span');
      loSpan.className = 'weather-temp-lo';
      loSpan.textContent = formatTemp(daily.temperature_2m_min?.[idx]);

      tempsWrap.append(rainSpan, hiSpan, loSpan);
      row.append(daySpan, iconWrap, condSpan, tempsWrap);
      forecastListEl.appendChild(row);
    });
  }

  function renderRegionalSnapshot() {
    if (!regionalGridEl || !Array.isArray(lastSnapshotPayloads)) return;
    regionalGridEl.textContent = '';
    saSnapshotKeys.forEach((key, index) => {
      const city = cities[key];
      const payload = lastSnapshotPayloads[index];
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `weather-mini-btn${activeCityKey === key ? ' active' : ''}`;
      btn.addEventListener('click', () => selectPresetCity(key));

      const nameEl = document.createElement('span');
      nameEl.textContent = city.name;
      const tempEl = document.createElement('strong');
      tempEl.textContent = formatTemp(payload?.current?.temperature_2m);
      const condEl = document.createElement('small');
      condEl.textContent = wmoLabel(payload?.current?.weather_code);

      btn.append(nameEl, tempEl, condEl);
      regionalGridEl.appendChild(btn);
    });

    if (compactRegionsEl) {
      compactRegionsEl.textContent = '';
      saSnapshotKeys.forEach((key, index) => {
        const city = cities[key];
        const payload = lastSnapshotPayloads[index];
        const chip = document.createElement('span');
        chip.className = `hero-weather-region-chip${activeCityKey === key ? ' active' : ''}`;

        const labelEl = document.createElement('span');
        labelEl.className = 'hw-reg-name';
        labelEl.textContent = saRegionShortLabels[key] || city.name;

        const rightWrap = document.createElement('span');
        rightWrap.className = 'hw-reg-right';
        if (Number.isInteger(payload?.current?.weather_code)) rightWrap.appendChild(createWeatherSvg(payload.current.weather_code, 1, 14, true));

        const tempEl = document.createElement('strong');
        tempEl.className = 'hw-reg-temp';
        tempEl.textContent = formatTemp(payload?.current?.temperature_2m);

        rightWrap.appendChild(tempEl);
        chip.append(labelEl, rightWrap);
        compactRegionsEl.appendChild(chip);
      });
    }
  }

  async function loadCityWeather(locationObj) {
    const isCurrent = nextWeatherRequest();
    if (activeLocation.lat !== locationObj.lat || activeLocation.lon !== locationObj.lon) {
      lastWeatherPayload = null;
      lastWeatherRetrievedAt = null;
      weatherRefreshFailed = false;
      if (cityEl) cityEl.textContent = locationObj.name || 'Weather';
      if (regionEl) regionEl.textContent = locationObj.region || 'Live Coordinates';
      if (compactCityEl) compactCityEl.textContent = locationObj.name || 'Weather';
      if (compactMetaEl) compactMetaEl.textContent = 'Checking forecast…';
      if (iconHeroEl) iconHeroEl.textContent = '';
      if (compactIconEl) compactIconEl.textContent = '';
      for (const el of [tempMainEl, compactTempEl, highLowEl, compactHiLoEl, feelsEl, humidityEl, windEl, rainEl, condLabelEl]) {
        if (el) el.textContent = '—';
      }
      if (forecastListEl) forecastListEl.textContent = 'Checking forecast…';
    }
    activeLocation = locationObj;
    if (updatedEl) updatedEl.textContent = 'Refreshing live conditions…';
    try {
      const url = `https://api.open-meteo.com/v1/forecast?latitude=${encodeURIComponent(
        locationObj.lat
      )}&longitude=${encodeURIComponent(
        locationObj.lon
      )}&current=temperature_2m,relative_humidity_2m,apparent_temperature,weather_code,wind_speed_10m,is_day&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max&forecast_days=5&timezone=auto`;
      const res = await getFeedResponse(url);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const payload = await res.json();
      if (!isCurrent()) return;
      if (!isUsableWeather(payload)) throw new Error('Incomplete weather feed');
      weatherRefreshFailed = false;
      lastWeatherPayload = payload;
      lastWeatherRetrievedAt = new Date();
      if (feedbackEl) feedbackEl.textContent = '';
      renderWeatherUI();
      renderRegionalSnapshot();
    } catch (err) {
      if (!isCurrent()) return;
      weatherRefreshFailed = true;
      if (lastWeatherPayload) { renderWeatherUI(); return; }
      if (updatedEl) updatedEl.textContent = 'Live weather feed unavailable right now.';
      if (compactMetaEl) compactMetaEl.textContent = 'Forecast unavailable';
      forecastListEl.textContent = '';
      const errRow = document.createElement('div');
      errRow.className = 'weather-loading-row';
      errRow.textContent = 'Could not load forecast data. Please retry.';
      const retry = document.createElement('button');
      retry.type = 'button';
      retry.className = 'weather-ctrl-btn sport-retry-btn';
      retry.textContent = 'Retry weather';
      retry.addEventListener('click', () => loadCityWeather(activeLocation));
      forecastListEl.append(errRow, retry);
    }
  }

  async function loadRegionalSnapshot() {
    try {
      const lats = saSnapshotKeys.map((k) => cities[k].lat).join(',');
      const lons = saSnapshotKeys.map((k) => cities[k].lon).join(',');
      const url = `https://api.open-meteo.com/v1/forecast?latitude=${lats}&longitude=${lons}&current=temperature_2m,weather_code&timezone=Africa%2FJohannesburg`;
      const res = await getFeedResponse(url);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      const next = Array.isArray(data) ? data : [data];
      if (next.length !== saSnapshotKeys.length) return;
      // Missing regional temperatures stay blank instead of inventing a forecast.
      lastSnapshotPayloads = next.map((item,index)=>Number.isFinite(item?.current?.temperature_2m) ? item : null);
      renderRegionalSnapshot();
    } catch {
      // Regional mini strip is supplementary; leave quiet on transient error
    }
  }

  function selectPresetCity(key) {
    if (!cities[key]) return;
    nextWeatherSelection();
    activeCityKey = key;
    cityTabs.forEach((tab) => {
      const isActive = tab.dataset.cityKey === key;
      tab.classList.toggle('active', isActive);
      tab.setAttribute('aria-pressed', String(isActive));
    });
    loadCityWeather(cities[key]);
  }

  cityTabs.forEach((tab) => {
    tab.addEventListener('click', () => {
      const key = tab.dataset.cityKey;
      if (key) selectPresetCity(key);
    });
  });

  unitBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      activeUnit = btn.dataset.unit === 'f' ? 'f' : 'c';
      unitBtns.forEach((b) => {
        const active = b === btn;
        b.classList.toggle('active', active);
        b.setAttribute('aria-pressed', String(active));
      });
      renderWeatherUI();
      renderRegionalSnapshot();
    });
  });

  searchForm?.addEventListener('submit', async (event) => {
    event.preventDefault();
    const q = cityInput?.value.trim();
    if (!q) return;
    const selectionIsCurrent = nextWeatherSelection();
    if (feedbackEl) feedbackEl.textContent = `Searching "${q}"…`;
    try {
      const res = await getFeedResponse(
        `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(
          q
        )}&count=1&language=en&format=json`
      );
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      if (!selectionIsCurrent()) return;
      const match = data.results?.[0];
      if (!match) {
        if (feedbackEl) feedbackEl.textContent = `No city matched "${q}".`;
        return;
      }
      activeCityKey = '';
      cityTabs.forEach((t) => {
        t.classList.remove('active');
        t.setAttribute('aria-pressed', 'false');
      });
      const regionParts = [match.admin1, match.country].filter(Boolean);
      loadCityWeather({
        name: match.name,
        region: regionParts.join(' · ') || 'Global Forecast',
        lat: match.latitude,
        lon: match.longitude,
      });
    } catch {
      if (selectionIsCurrent() && feedbackEl) feedbackEl.textContent = 'City lookup failed. Try again.';
    }
  });

  locateBtn?.addEventListener('click', () => {
    if (!navigator.geolocation) {
      if (feedbackEl) feedbackEl.textContent = 'Location access unavailable in this browser.';
      return;
    }
    const selectionIsCurrent = nextWeatherSelection();
    if (feedbackEl) feedbackEl.textContent = 'Checking your coordinates…';
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        if (!selectionIsCurrent()) return;
        activeCityKey = '';
        cityTabs.forEach((t) => {
          t.classList.remove('active');
          t.setAttribute('aria-pressed', 'false');
        });
        loadCityWeather({
          name: 'Your Location',
          region: `${pos.coords.latitude.toFixed(2)}°, ${pos.coords.longitude.toFixed(2)}°`,
          lat: pos.coords.latitude,
          lon: pos.coords.longitude,
        });
      },
      () => {
        if (selectionIsCurrent() && feedbackEl) feedbackEl.textContent = 'Location permission declined.';
      },
      { timeout: 8000 }
    );
  });

  const refreshWeather = createRefreshGate(async () => {
    await Promise.allSettled([loadCityWeather(activeLocation), loadRegionalSnapshot()]);
  }, {intervalMs:15*60*1000});
  refreshBtn?.addEventListener('click', () => { refreshWeather(true); });
  startVisibleRefresh(refreshWeather,15*60*1000,{target:document.getElementById('weather')});
})();

// Live Sport Section (ESPN public scoreboards & trending news across SA, African, and global leagues)
(() => {
  const leagues = {
    trending: {
      title: 'Trending Sport & SA Soccer · Live Scores',
      newsTitle: 'Latest Trending South African Soccer & Sport',
    },
    'sa-soccer': {
      title: 'South African Soccer · Betway Premiership',
      newsTitle: 'Latest Trending South African Soccer News',
      scoreboard: 'https://site.web.api.espn.com/apis/site/v2/sports/soccer/rsa.1/scoreboard',
      news: 'https://site.web.api.espn.com/apis/site/v2/sports/soccer/rsa.1/news',
    },
    bafana: {
      title: 'Bafana Bafana · African Football',
      newsTitle: 'Bafana Bafana & Mofokeng News',
      scoreboard: 'https://site.web.api.espn.com/apis/site/v2/sports/soccer/caf.nations/scoreboard',
      news: 'https://site.web.api.espn.com/apis/site/v2/sports/soccer/caf.nations/news',
    },
    'rsa-psl': {
      title: 'South African Premiership · Matchday',
      newsTitle: 'SA Premiership Headlines',
      scoreboard: 'https://site.web.api.espn.com/apis/site/v2/sports/soccer/rsa.1/scoreboard',
      news: 'https://site.web.api.espn.com/apis/site/v2/sports/soccer/rsa.1/news',
    },
    'caf-cl': {
      title: 'CAF Champions League · Matchday',
      newsTitle: 'African Club Football',
      scoreboard: 'https://site.web.api.espn.com/apis/site/v2/sports/soccer/caf.champions/scoreboard',
      news: 'https://site.web.api.espn.com/apis/site/v2/sports/soccer/caf.champions/news',
    },
    'eng-pl': {
      title: 'English Premier League · Matchday',
      newsTitle: 'Premier League Headlines',
      scoreboard: 'https://site.web.api.espn.com/apis/site/v2/sports/soccer/eng.1/scoreboard',
      news: 'https://site.web.api.espn.com/apis/site/v2/sports/soccer/eng.1/news',
    },
    'uefa-cl': {
      title: 'UEFA Champions League · Matchday',
      newsTitle: 'Champions League Headlines',
      scoreboard: 'https://site.web.api.espn.com/apis/site/v2/sports/soccer/uefa.champions/scoreboard',
      news: 'https://site.web.api.espn.com/apis/site/v2/sports/soccer/uefa.champions/news',
    },
    'rugby-intl': {
      title: 'International Test Rugby',
      newsTitle: 'Rugby Headlines',
      scoreboard: 'https://site.web.api.espn.com/apis/site/v2/sports/rugby/289234/scoreboard',
      news: 'https://site.web.api.espn.com/apis/site/v2/sports/rugby/all/news',
    },
    f1: {
      title: 'Formula 1 · Grand Prix Weekend',
      newsTitle: 'Formula 1 Headlines',
      scoreboard: 'https://site.web.api.espn.com/apis/site/v2/sports/racing/f1/scoreboard',
      news: 'https://site.web.api.espn.com/apis/site/v2/sports/racing/f1/news',
    },
  };

  const tabs = Array.from(document.querySelectorAll('.sport-tab'));
  const refreshBtn = document.getElementById('sportRefreshBtn');
  const liveStatusTextEl = document.getElementById('sportLiveStatusText');
  const boardTitleEl = document.getElementById('sportBoardTitle');
  const boardUpdatedEl = document.getElementById('sportBoardUpdated');
  const matchesListEl = document.getElementById('sportMatchesList');
  const newsTitleEl = document.getElementById('sportNewsTitle');
  const newsListEl = document.getElementById('sportNewsList');

  if (!matchesListEl || !newsListEl) return;

  let activeLeagueKey = 'trending';
  const nextLeagueRequest = createLatestRequestGuard();
  const headlineFeeds = createTimedFeedReader(getFeedJson);
  const isScoreFeed = url=>String(url).includes('/scoreboard');
  const getSportFeedJson = url=>isScoreFeed(url)?getFeedJson(url):headlineFeeds.get(url);
  const getSportFeedResponse = url=>isScoreFeed(url)?getFeedResponse(url):headlineFeeds.response(url);
  let leagueState = {scores:null,articles:null,spotlight:null,scoreSignature:null,newsSignature:null};
  let refreshDistinctSportGrid = () => {};
  const sportStoryInfo = item => ({
    title: item?.headline || item?.title || '',
    body: item?.description || item?.summary || '',
    url: item?.link || item?.links?.web?.href || '',
  });
  function distinctSportStories(items, excluded = []) {
    const seenTitles = new Set(excluded.map(item => normalizeLiveFeedText(sportStoryInfo(item).title)).filter(Boolean));
    const candidates = items.filter(item => {
      const title = normalizeLiveFeedText(sportStoryInfo(item).title);
      if (!title || seenTitles.has(title)) return false;
      seenTitles.add(title);
      return true;
    });
    const blocked = new Set(excluded);
    return deduplicateLiveNewsItems([...excluded, ...candidates], sportStoryInfo)
      .filter(item => !blocked.has(item));
  }
  function visibleLeagueHeadlines() {
    const spotlight = activeLeagueKey === 'trending' && leagueState.spotlight ? [leagueState.spotlight] : [];
    return distinctSportStories(leagueState.articles || [], spotlight).slice(0, 6);
  }
  function markSavedScores() {
    matchesListEl.querySelectorAll('.sport-match-status.is-live').forEach(el=>{
      el.classList.remove('is-live');
      el.textContent = el.textContent.replace(/^LIVE\s*·\s*/,'LAST REPORTED · ');
    });
  }
  function applyLeagueEdition({scores=null,articles=null,spotlight=null,label='SPORT',trending=false}) {
    const hasScores = Array.isArray(scores);
    const hasNews = Array.isArray(articles);
    const savedScores = !hasScores && leagueState.scores!==null;
    const savedNews = !hasNews && leagueState.articles!==null;
    if (hasScores) leagueState.scores=scores;
    if (hasNews) { leagueState.articles=articles;leagueState.spotlight=spotlight; }
    const scoreSignature=JSON.stringify([leagueState.scores,trending?leagueState.spotlight:null,hasScores,savedScores]);
    const newsSignature=JSON.stringify([leagueState.articles,label]);
    if (scoreSignature!==leagueState.scoreSignature) {
      if (trending) renderTrendingSpotlightAndMatches(leagueState.spotlight,leagueState.scores||[],leagueState.scores!==null);
      else renderMatches(leagueState.scores||[],leagueState.scores!==null?undefined:'Fixture feed unavailable. Please retry.');
      leagueState.scoreSignature=scoreSignature;
    }
    if (savedScores) markSavedScores();
    if (newsSignature!==leagueState.newsSignature) {
      renderSportNews(leagueState.articles||[],label,leagueState.articles!==null?undefined:'Headlines unavailable. Please retry.');
      leagueState.newsSignature=newsSignature;
    }
    if (hasNews) refreshDistinctSportGrid();
    const status = hasScores&&hasNews ? 'FEEDS CHECKED' : savedScores||savedNews ?
      (hasScores||hasNews?'PARTIAL FEED · SOME SAVED':'REFRESH FAILED · LAST DISPLAYED DATA') :
      hasScores||hasNews?'PARTIAL FEED':'FEEDS UNAVAILABLE';
    const stamp=new Date().toLocaleTimeString('en-ZA',{timeZone:'Africa/Johannesburg',hour:'2-digit',minute:'2-digit'});
    if(boardUpdatedEl)boardUpdatedEl.textContent=status+(hasScores||hasNews?' · '+stamp+' SAST':'');
    if(liveStatusTextEl)liveStatusTextEl.textContent=hasScores?'SPORT · SCORES CHECKED '+stamp+' SAST':
      savedScores?'SPORT · LAST REPORTED SCORES':hasNews?'SPORT · HEADLINES AVAILABLE':'SPORT · FEEDS UNAVAILABLE';
  }

  function formatSportAgo(dateStr) {
    if (!dateStr) return 'Latest';
    const d = new Date(dateStr);
    if (Number.isNaN(d.getTime())) return 'Latest';
    const diffMin = Math.max(1, Math.round((Date.now() - d.getTime()) / 60000));
    if (diffMin < 60) return `${diffMin}m ago`;
    const diffHr = Math.round(diffMin / 60);
    if (diffHr < 24) return `${diffHr}h ago`;
    return d.toLocaleDateString('en-ZA', { day: 'numeric', month: 'short' });
  }


  function formatKickoff(isoDate) {
    if (!isoDate) return 'Scheduled';
    const dt = new Date(isoDate);
    if (Number.isNaN(dt.getTime())) return 'Scheduled';
    return dt.toLocaleString('en-ZA', {
      weekday: 'short',
      day: 'numeric',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    });
  }

  function makeTeamCrest(logoUrl, name) {
    const initials = (name || 'TM')
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((w) => w[0].toUpperCase())
      .join('');

    const fallback = () => {
      const badge = document.createElement('span');
      badge.className = 'sport-team-fallback';
      badge.textContent = initials || 'FC';
      return badge;
    };

    if (!logoUrl) return fallback();
    const img = document.createElement('img');
    img.loading = 'lazy';
    img.decoding = 'async';
    img.className = 'sport-team-crest';
    img.setAttribute('referrerpolicy', 'no-referrer');
    img.src = logoUrl;
    img.alt = '';
    img.addEventListener('error', () => {
      img.replaceWith(fallback());
    });
    return img;
  }

  function renderMatches(events, emptyMessage = 'No upcoming fixtures or recent matches listed for this competition right now.') {
    matchesListEl.textContent = '';
    if (!Array.isArray(events) || events.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'sport-loading';
      empty.textContent = emptyMessage;
      matchesListEl.appendChild(empty);
      return;
    }

    events.slice(0, 6).forEach((ev) => {
      const comp = ev.competitions?.[0];
      const statusType = ev.status?.type || {};
      const state = statusType.state || 'pre';
      const card = document.createElement('article');
      card.className = 'sport-match-card';

      const head = document.createElement('div');
      head.className = 'sport-match-head';

      const statusSpan = document.createElement('span');
      statusSpan.className = `sport-match-status${
        state === 'in' ? ' is-live' : state === 'post' ? ' is-final' : ''
      }`;
      if (state === 'in') {
        statusSpan.textContent = `LIVE · ${ev.status?.displayClock || statusType.shortDetail || ''}`;
      } else if (state === 'post') {
        statusSpan.textContent = statusType.shortDetail || 'Full Time';
      } else {
        statusSpan.textContent = formatKickoff(ev.date);
      }

      const stageSpan = document.createElement('span');
      stageSpan.textContent = ev.season?.slug ? ev.season.slug.replace(/-/g, ' ') : 'Matchday';
      head.append(statusSpan, stageSpan);
      card.appendChild(head);

      const competitors = comp?.competitors;
      if (Array.isArray(competitors) && competitors.length >= 2) {
        const sorted = [...competitors].sort((a, b) => (a.homeAway === 'home' ? -1 : 1));
        const teamsBox = document.createElement('div');
        teamsBox.className = 'sport-teams';

        sorted.slice(0, 2).forEach((teamEntry) => {
          const teamName =
            teamEntry.team?.shortDisplayName ||
            teamEntry.team?.displayName ||
            teamEntry.athlete?.shortName ||
            'TBD';
          const logo = teamEntry.team?.logo || teamEntry.athlete?.flag?.href;

          const row = document.createElement('div');
          row.className = `sport-team-row${teamEntry.winner ? ' is-winner' : ''}`;

          const idWrap = document.createElement('div');
          idWrap.className = 'sport-team-id';
          idWrap.appendChild(makeTeamCrest(logo, teamName));

          const nameSpan = document.createElement('span');
          nameSpan.className = 'sport-team-name';
          nameSpan.textContent = teamName;
          idWrap.appendChild(nameSpan);

          const scoreSpan = document.createElement('span');
          scoreSpan.className = 'sport-team-score';
          scoreSpan.textContent = state === 'pre' ? '—' : String(teamEntry.score ?? '—');

          row.append(idWrap, scoreSpan);
          teamsBox.appendChild(row);
        });
        card.appendChild(teamsBox);
      } else {
        card.classList.add('sport-event-card');
        const eventTitle = document.createElement('strong');
        eventTitle.className = 'sport-team-name';
        eventTitle.textContent = ev.name || ev.shortName || 'Scheduled Event';
        card.appendChild(eventTitle);
      }

      const foot = document.createElement('div');
      foot.className = 'sport-match-foot';
      const venueName = comp?.venue?.fullName || ev.shortName || 'Confirmed fixture';
      foot.textContent = venueName;
      card.appendChild(foot);

      matchesListEl.appendChild(card);
    });
  }

  function renderSportNews(articles, leagueLabel, emptyMessage = 'No recent sport headlines available.') {
    newsListEl.textContent = '';
    if (!Array.isArray(articles) || articles.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'sport-loading';
      empty.textContent = emptyMessage;
      newsListEl.appendChild(empty);
      return;
    }

    const uniqueArticles = distinctSportStories(articles,
      activeLeagueKey === 'trending' && leagueState.spotlight ? [leagueState.spotlight] : []);

    uniqueArticles.slice(0, 6).forEach((item) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'sport-news-item';

      const thumb = document.createElement('div');
      thumb.className = 'sport-news-thumb';
      const imgUrl = item.images?.[0]?.url || item.img || '';
      if (imgUrl) {
        const img = document.createElement('img');
        img.loading = 'lazy';
        img.decoding = 'async';
        img.setAttribute('referrerpolicy', 'no-referrer');
        img.src = imgUrl;
        img.alt = item.headline || '';
        img.addEventListener('error', () => {
          const fb = document.createElement('div');
          fb.className = 'sport-news-thumb-fallback';
          fb.textContent = item.fallbackTag || 'SPORT';
          img.replaceWith(fb);
        });
        thumb.appendChild(img);
      } else {
        const fb = document.createElement('div');
        fb.className = 'sport-news-thumb-fallback';
        fb.textContent = item.fallbackTag || 'SPORT';
        thumb.appendChild(fb);
      }

      const copy = document.createElement('div');
      copy.className = 'sport-news-copy';

      const cardLabel = item.sourceTag || leagueLabel;
      const pubSource = item.sourceName || 'ESPN';
      const meta = document.createElement('span');
      meta.className = 'sport-news-meta';
      const pubStr = formatSportAgo(item.published);
      meta.textContent = `${cardLabel} · ${pubStr}`;

      const title = document.createElement('h4');
      title.textContent = item.headline || 'Sport Dispatch';

      const desc = document.createElement('p');
      desc.textContent = item.description || 'Tap to read the full sport report.';

      copy.append(meta, title, desc);
      btn.append(thumb, copy);

      btn.addEventListener('click', () => {
        openArticleReader(
          {
            dot: 'S',
            category: `NEF123123 SPORT · ${cardLabel.toUpperCase()}`,
            title: item.headline || 'Sport Dispatch',
            img: imgUrl || null,
            alt: item.headline || 'Sport photo',
            imgPosition: 'center',
            source: `Source: ${pubSource} · ${pubStr}`,
            externalUrl: item.links?.web?.href || item.link || '',
            externalLabel: `Read full coverage on ${pubSource} →`,
            paragraphs: [
              item.description || 'Live sport coverage via NEF123123 Sport Desk.',
              `Published: ${
                item.published
                  ? new Date(item.published).toLocaleString('en-ZA', {
                      dateStyle: 'medium',
                      timeStyle: 'short',
                    })
                  : 'Recent'
              }. Follow live fixtures, scores, and South African soccer dispatches in the NEF123123 Sport hub.`,
            ],
          },
          btn
        );
      });

      newsListEl.appendChild(btn);
    });
  }

  function upgradeSportThumbUrl(url) {
    if (!url || !/^https:\/\//i.test(url)) return '';
    return String(url)
      .replace(/^https:\/\/farpost\.co\.za\/farpost\.co\.za\//i, 'https://farpost.co.za/')
      .replace(/(ichef\.bbci\.co\.uk\/(?:ace\/standard|news)\/)\d+\//i, '$1800/');
  }

  function renderTrendingSpotlightAndMatches(leadStory, events, scoresAvailable = true) {
    matchesListEl.textContent = '';

    if (leadStory) {
      const spotlightBtn = document.createElement('button');
      spotlightBtn.type = 'button';
      spotlightBtn.className = 'sport-bafana-spotlight';
      spotlightBtn.setAttribute('aria-haspopup', 'dialog');
      spotlightBtn.setAttribute('aria-controls', 'articleReaderModal');

      const media = document.createElement('div');
      media.className = 'sport-spotlight-media';
      if (leadStory.img) {
        const photo = document.createElement('img');
        photo.loading = 'lazy';
        photo.decoding = 'async';
        photo.setAttribute('referrerpolicy', 'no-referrer');
        photo.src = leadStory.img;
        photo.alt = leadStory.headline;
        photo.addEventListener('error', () => {
          const fb = document.createElement('div');
          fb.className = 'sport-news-thumb-fallback';
          fb.textContent = leadStory.sourceTag || 'SPORT';
          photo.replaceWith(fb);
        });
        media.appendChild(photo);
      } else {
        const fb = document.createElement('div');
        fb.className = 'sport-news-thumb-fallback';
        fb.textContent = leadStory.sourceTag || 'SPORT';
        media.appendChild(fb);
      }

      const copy = document.createElement('div');
      copy.className = 'sport-spotlight-copy';

      const tag = document.createElement('span');
      tag.className = 'sport-spotlight-tag';
      tag.textContent = `TRENDING NOW · ${leadStory.sourceName.toUpperCase()} · ${formatSportAgo(leadStory.published)}`;

      const heading = document.createElement('h4');
      heading.textContent = leadStory.headline;

      const summary = document.createElement('p');
      summary.textContent =
        leadStory.description || 'Tap to read the top trending sport story in the NEF123123 Sport Desk.';

      const cta = document.createElement('span');
      cta.className = 'sport-spotlight-cta';
      cta.textContent = 'Read trending report →';

      copy.append(tag, heading, summary, cta);
      spotlightBtn.append(media, copy);

      spotlightBtn.addEventListener('click', () => {
        openArticleReader(
          {
            dot: 'S',
            category: `NEF123123 SPORT · ${leadStory.sourceName.toUpperCase()}`,
            title: leadStory.headline,
            img: leadStory.img || null,
            alt: leadStory.headline,
            imgPosition: 'center',
            source: `Source: ${leadStory.sourceName} · ${formatSportAgo(leadStory.published)}`,
            externalUrl: leadStory.link || '',
            externalLabel: `Read full story on ${leadStory.sourceName} ↗`,
            paragraphs: [
              leadStory.description || 'Trending sport coverage via NEF123123 Sport Desk.',
              `Published: ${
                leadStory.published
                  ? new Date(leadStory.published).toLocaleString('en-ZA', {
                      dateStyle: 'medium',
                      timeStyle: 'short',
                    })
                  : 'Recent'
              }. Follow live scores and trending stories across South Africa and global sport.`,
            ],
          },
          spotlightBtn
        );
      });

      matchesListEl.appendChild(spotlightBtn);
    }

    if (Array.isArray(events) && events.length > 0) {
      const fragmentWrap = document.createElement('div');
      const prevEl = matchesListEl;
      events.slice(0, 3).forEach((ev) => {
        const comp = ev.competitions?.[0];
        const statusType = ev.status?.type || {};
        const state = statusType.state || 'pre';
        const card = document.createElement('article');
        card.className = 'sport-match-card';

        const head = document.createElement('div');
        head.className = 'sport-match-head';

        const statusSpan = document.createElement('span');
        statusSpan.className = `sport-match-status${
          state === 'in' ? ' is-live' : state === 'post' ? ' is-final' : ''
        }`;
        if (state === 'in') {
          statusSpan.textContent = `LIVE · ${ev.status?.displayClock || statusType.shortDetail || ''}`;
        } else if (state === 'post') {
          statusSpan.textContent = statusType.shortDetail || 'Full Time';
        } else {
          statusSpan.textContent = formatKickoff(ev.date);
        }

        const stageSpan = document.createElement('span');
        stageSpan.textContent = ev.season?.slug ? ev.season.slug.replace(/-/g, ' ') : 'Matchday';
        head.append(statusSpan, stageSpan);
        card.appendChild(head);

        const competitors = comp?.competitors;
        if (Array.isArray(competitors) && competitors.length >= 2) {
          const sorted = [...competitors].sort((a, b) => (a.homeAway === 'home' ? -1 : 1));
          const teamsBox = document.createElement('div');
          teamsBox.className = 'sport-teams';

          sorted.slice(0, 2).forEach((teamEntry) => {
            const teamName =
              teamEntry.team?.shortDisplayName ||
              teamEntry.team?.displayName ||
              teamEntry.athlete?.shortName ||
              'TBD';
            const logo = teamEntry.team?.logo || teamEntry.athlete?.flag?.href;

            const row = document.createElement('div');
            row.className = `sport-team-row${teamEntry.winner ? ' is-winner' : ''}`;

            const idWrap = document.createElement('div');
            idWrap.className = 'sport-team-id';
            idWrap.appendChild(makeTeamCrest(logo, teamName));

            const nameSpan = document.createElement('span');
            nameSpan.className = 'sport-team-name';
            nameSpan.textContent = teamName;
            idWrap.appendChild(nameSpan);

            const scoreSpan = document.createElement('span');
            scoreSpan.className = 'sport-team-score';
            scoreSpan.textContent = state === 'pre' ? '—' : String(teamEntry.score ?? '—');

            row.append(idWrap, scoreSpan);
            teamsBox.appendChild(row);
          });
          card.appendChild(teamsBox);
        }

        const foot = document.createElement('div');
        foot.className = 'sport-match-foot';
        foot.textContent = comp?.venue?.fullName || ev.shortName || 'Matchday update';
        card.appendChild(foot);
        fragmentWrap.appendChild(card);
      });
      while (fragmentWrap.firstChild) {
        prevEl.appendChild(fragmentWrap.firstChild);
      }
    } else {
      const empty = document.createElement('div');
      empty.className = 'sport-loading';
      empty.textContent = scoresAvailable ? 'No fixtures listed in the feed right now.' : 'Live fixture feed unavailable. Please retry.';
      matchesListEl.appendChild(empty);
    }
  }

  const saSoccerKeywordsRx =
    /\bpsl\b|betway premiership|kaizer chiefs|amakhosi|orlando pirates|buccaneers|mamelodi sundowns|sundowns|bafana|chippa|stellenbosch|stellies|sekhukhune|amazulu|ts galaxy|golden arrows|polokwane|supersport united|marumo|mofokeng|rayners|cardoso|ouaddou|benni mccarthy|motsepe|carling|nedbank cup|mtn8|south africa|phakaaathi|farpost/i;

  function parseRssItemsToSportArticles(json, sourceName, sourceTag, fallbackTag, stripTxt) {
    const out = [];
    (Array.isArray(json?.items) ? json.items : []).forEach((item) => {
      const headline = stripTxt(item.title);
      if (!headline) return;
      const img = upgradeSportThumbUrl(item.thumbnail || item.enclosure?.link || item.enclosure?.thumbnail || '');
      out.push({
        headline,
        description: stripTxt(item.description || item.content || ''),
        published: item.pubDate || '',
        images: img ? [{ url: img }] : [],
        img,
        link: item.link || '',
        links: { web: { href: item.link || '' } },
        sourceName,
        sourceTag,
        fallbackTag,
      });
    });
    return out;
  }

  async function fetchLiveSaSoccerPool(stripTxt) {
    const [tsaRes, phakRes, farpostRes, espnPslRes] = await Promise.allSettled([
      getSportFeedResponse('https://api.rss2json.com/v1/api.json?rss_url=https%3A%2F%2Fwww.thesouthafrican.com%2Fsport%2Fsoccer%2Ffeed%2F'),
      getSportFeedResponse('https://api.rss2json.com/v1/api.json?rss_url=https%3A%2F%2Fwww.citizen.co.za%2Fsport%2Fsoccer%2Fphakaaathi%2Ffeed%2F'),
      getSportFeedResponse('https://api.rss2json.com/v1/api.json?rss_url=https%3A%2F%2Ffarpost.co.za%2Ffeed%2F'),
      getSportFeedResponse('https://site.web.api.espn.com/apis/site/v2/sports/soccer/rsa.1/news?limit=8'),
    ]);

    const pool = [];
    const readRss = async (res, sourceName, sourceTag, fallbackTag) => {
      if (res.status !== 'fulfilled' || !res.value.ok) return;
      try {
        const json = await res.value.json();
        pool.push(...parseRssItemsToSportArticles(json, sourceName, sourceTag, fallbackTag, stripTxt));
      } catch {
        // Ignore malformed upstream feed
      }
    };

    await Promise.all([
      readRss(tsaRes, 'The South African', 'SA SOCCER · THE SOUTH AFRICAN', 'PSL'),
      readRss(phakRes, 'Phakaaathi · The Citizen', 'SA SOCCER · PHAKAAATHI', 'PSL'),
      readRss(farpostRes, 'FARPost', 'SA SOCCER · FARPOST', 'PSL'),
      (async () => {
        if (espnPslRes.status !== 'fulfilled' || !espnPslRes.value.ok) return;
        try {
          const json = await espnPslRes.value.json();
          (json.articles || []).forEach((a) => {
            if (!a.headline) return;
            const img = upgradeSportThumbUrl(a.images?.[0]?.url || '');
            pool.push({
              headline: a.headline,
              description: a.description || '',
              published: a.published || '',
              images: img ? [{ url: img }] : [],
              img,
              link: a.links?.web?.href || '',
              links: a.links,
              sourceName: 'ESPN SA Football',
              sourceTag: 'SA PREMIERSHIP',
              fallbackTag: 'PSL',
            });
          });
        } catch {
          // Ignore malformed upstream feed
        }
      })(),
    ]);

    pool.sort((a, b) => (Date.parse(b.published) || 0) - (Date.parse(a.published) || 0));
    return deduplicateLiveNewsItems(pool, (item) => ({
      title: item?.headline || '',
      body: item?.description || '',
      url: item?.link || '',
    }));
  }

  async function loadTrendingSport(options = {}) {
    const parser = new DOMParser();
    const stripTxt = (raw) => {
      if (!raw) return '';
      return (parser.parseFromString(String(raw), 'text/html').body.textContent || '')
        .replace(/\s+/g, ' ')
        .trim();
    };

    const [
      saSoccerItems,
      citizenSportRes,
      bbcSportRes,
      espnPlRes,
      espnCafRes,
      espnPslScoreRes,
      espnPlScoreRes,
    ] = await Promise.all([
      fetchLiveSaSoccerPool(stripTxt),
      getSportFeedResponse('https://api.rss2json.com/v1/api.json?rss_url=https%3A%2F%2Fwww.citizen.co.za%2Fsport%2Ffeed%2F').catch(() => null),
      getSportFeedResponse('https://api.rss2json.com/v1/api.json?rss_url=https%3A%2F%2Ffeeds.bbci.co.uk%2Fsport%2Frss.xml').catch(() => null),
      getSportFeedResponse('https://site.web.api.espn.com/apis/site/v2/sports/soccer/eng.1/news?limit=8').catch(() => null),
      getSportFeedResponse('https://site.web.api.espn.com/apis/site/v2/sports/soccer/caf.nations/news?limit=6').catch(() => null),
      getSportFeedResponse('https://site.web.api.espn.com/apis/site/v2/sports/soccer/rsa.1/scoreboard').catch(() => null),
      getSportFeedResponse('https://site.web.api.espn.com/apis/site/v2/sports/soccer/eng.1/scoreboard').catch(() => null),
    ]);

    const generalPool = [];
    const pushRssResp = async (resp, sourceName, sourceTag, fallbackTag) => {
      if (!resp || !resp.ok) return;
      try {
        const json = await resp.json();
        generalPool.push(...parseRssItemsToSportArticles(json, sourceName, sourceTag, fallbackTag, stripTxt));
      } catch {
        // Ignore malformed upstream feed
      }
    };

    const pushEspnResp = async (resp, sourceName, sourceTag, fallbackTag) => {
      if (!resp || !resp.ok) return;
      try {
        const json = await resp.json();
        (json.articles || []).forEach((a) => {
          if (!a.headline) return;
          const img = upgradeSportThumbUrl(a.images?.[0]?.url || '');
          generalPool.push({
            headline: a.headline,
            description: a.description || '',
            published: a.published || '',
            images: img ? [{ url: img }] : [],
            img,
            link: a.links?.web?.href || '',
            links: a.links,
            sourceName,
            sourceTag,
            fallbackTag,
          });
        });
      } catch {
        // Ignore malformed upstream feed
      }
    };

    const scoreEvents = [];
    let scoresAvailable = false;
    const pushScoreResp = async (resp) => {
      if (!resp || !resp.ok) return;
      try {
        const json = await resp.json();
        if (Array.isArray(json.events)) {
          scoresAvailable = true;
          scoreEvents.push(...json.events);
        }
      } catch {
        // Ignore malformed upstream feed
      }
    };

    await Promise.all([
      pushRssResp(citizenSportRes, 'The Citizen SA', 'SA SPORT · CITIZEN', 'SA'),
      pushRssResp(bbcSportRes, 'BBC Sport', 'GLOBAL · BBC SPORT', 'BBC'),
      pushEspnResp(espnPlRes, 'ESPN Football', 'PREMIER LEAGUE', 'EPL'),
      pushEspnResp(espnCafRes, 'ESPN Africa', 'CAF · AFRICA', 'AFCON'),
      pushScoreResp(espnPslScoreRes),
      pushScoreResp(espnPlScoreRes),
    ]);

    generalPool.sort((a, b) => (Date.parse(b.published) || 0) - (Date.parse(a.published) || 0));

    // Blend latest South African soccer news prominently (spotlight + top slots) with fresh global sport stories
    const saSpotlightPool = saSoccerItems.filter(
      (item) => saSoccerKeywordsRx.test(`${item.headline} ${item.description}`) || item.sourceTag?.includes('SA SOCCER')
    );
    const blendedPool = [];
    const maxLen = Math.max(saSoccerItems.length, generalPool.length);
    for (let i = 0; i < maxLen; i += 1) {
      if (saSoccerItems[i * 2]) blendedPool.push(saSoccerItems[i * 2]);
      if (saSoccerItems[i * 2 + 1]) blendedPool.push(saSoccerItems[i * 2 + 1]);
      if (generalPool[i]) blendedPool.push(generalPool[i]);
    }

    const uniqueTrending = deduplicateLiveNewsItems([...saSpotlightPool.slice(0, 2), ...blendedPool], (item) => ({
      title: item?.headline || '',
      body: item?.description || '',
      url: item?.link || '',
    }));

    if (!options.isCurrent()) return;
    const spotlightStory = saSpotlightPool.find(item=>item.img) || uniqueTrending.find(item=>item.img) || uniqueTrending[0] || null;
    const remainingNews = distinctSportStories(uniqueTrending, spotlightStory ? [spotlightStory] : []);
    applyLeagueEdition({scores:scoresAvailable?scoreEvents:null,articles:uniqueTrending.length?remainingNews:null,spotlight:spotlightStory,label:'TRENDING',trending:true});
  }

  async function loadSaSoccerLeague(options = {}) {
    const parser = new DOMParser();
    const stripTxt = (raw) => {
      if (!raw) return '';
      return (parser.parseFromString(String(raw), 'text/html').body.textContent || '')
        .replace(/\s+/g, ' ')
        .trim();
    };

    const [saSoccerItems, pslScoreResp] = await Promise.all([
      fetchLiveSaSoccerPool(stripTxt),
      getSportFeedResponse('https://site.web.api.espn.com/apis/site/v2/sports/soccer/rsa.1/scoreboard').catch(() => null),
    ]);

    let scoreEvents = [];
    let scoresAvailable = false;
    if (pslScoreResp && pslScoreResp.ok) {
      try {
        const sj = await pslScoreResp.json();
        if (Array.isArray(sj.events)) { scoresAvailable = true; scoreEvents = sj.events; }
      } catch {
        // Ignore malformed upstream feed
      }
    }

    if (!options.isCurrent()) return;
    const spotlightStory = saSoccerItems.find(item=>item.img) || saSoccerItems[0] || null;
    const remainingNews = saSoccerItems.filter(item=>item!==spotlightStory);
    applyLeagueEdition({scores:scoresAvailable?scoreEvents:null,articles:saSoccerItems.length?remainingNews:null,spotlight:spotlightStory,label:'SA SOCCER',trending:true});
  }

  async function loadLeague(key, options = {}) {
    const cfg = leagues[key] || leagues.trending;
    const changedLeague = key !== activeLeagueKey;
    options = { ...options, isCurrent: nextLeagueRequest() };
    activeLeagueKey = key;
    if (changedLeague) {
      leagueState = {scores:null,articles:null,spotlight:null,scoreSignature:null,newsSignature:null};
      renderMatches([], 'Checking fixtures for this competition…');
      renderSportNews([], cfg.newsTitle, 'Checking headlines for this competition…');
    }
    if (boardTitleEl) boardTitleEl.textContent = cfg.title;
    if (newsTitleEl) newsTitleEl.textContent = cfg.newsTitle;
    if (boardUpdatedEl && !options.silent) boardUpdatedEl.textContent = 'UPDATING…';

    if (key === 'trending') {
      await loadTrendingSport(options);
      return;
    }

    if (key === 'sa-soccer') {
      await loadSaSoccerLeague(options);
      return;
    }

    if (key === 'bafana') {
      const [newsResult, scoreResult] = await Promise.allSettled([
        getSportFeedJson(cfg.news),
        getSportFeedJson(cfg.scoreboard),
      ]);
      if (!options.isCurrent()) return;
      const newsData = newsResult.status === 'fulfilled' ? newsResult.value : null;
      const scoreData = scoreResult.status === 'fulfilled' ? scoreResult.value : null;
      const validNews = Array.isArray(newsData?.articles);
      const validScores = Array.isArray(scoreData?.events);
      const bafanaRx = /mofokeng|yama\s*2k|bafana|south africa/i;
      const articles = (validNews ? newsData.articles : []).filter(a => a?.headline && bafanaRx.test(`${a.headline || ''} ${a.description || ''}`));
      const fixtures = selectSouthAfricaFixtures(scoreData?.events);
      applyLeagueEdition({scores:validScores?fixtures:null,articles:validNews?articles:null,label:'BAFANA · AFRICAN FOOTBALL'});
      return;
    }

    try {
      const parser = new DOMParser();
      const stripTxt = (raw) =>
        raw
          ? (parser.parseFromString(String(raw), 'text/html').body.textContent || '').replace(/\s+/g, ' ').trim()
          : '';
      const [scoreResult, newsResult, saPslPool] = await Promise.all([
        getSportFeedJson(cfg.scoreboard).catch(() => null),
        getSportFeedJson(cfg.news).catch(() => null),
        key === 'rsa-psl' ? fetchLiveSaSoccerPool(stripTxt) : Promise.resolve([]),
      ]);
      if (!options.isCurrent()) return;
      const scoreJson = Array.isArray(scoreResult?.events) ? scoreResult : null;
      const newsJson = Array.isArray(newsResult?.articles) ? newsResult : null;
      const combinedNews = key==='rsa-psl'&&saPslPool.length?[...saPslPool,...(newsJson?.articles||[])]:newsJson?.articles||[];
      applyLeagueEdition({scores:scoreJson?.events??null,articles:newsJson||saPslPool.length?combinedNews:null,label:scoreJson?.leagues?.[0]?.abbreviation||'SPORT'});
    } catch {
      if (!options.isCurrent()) return;
      applyLeagueEdition({label:'SPORT'});
    }
  }

  tabs.forEach((tab) => {
    tab.addEventListener('click', () => {
      const key = tab.dataset.league;
      if (!key) return;
      tabs.forEach((t) => {
        const isActive = t === tab;
        t.classList.toggle('active', isActive);
        t.setAttribute('aria-pressed', String(isActive));
      });
      loadLeague(key);
    });
  });

  // Unified Multi-Sport Latest News (Football/PSL, Springboks Rugby, Proteas Cricket, Golf, F1 & MMA)
  const saOtherSportsEl = document.getElementById('saOtherSportsList');
  const saOtherSportsUpdatedEl = document.getElementById('saOtherSportsUpdated');
  const saOtherSportTabs = Array.from(document.querySelectorAll('#saOtherSportTabs .sa-re-tab'));

  const sportHtmlParser = new DOMParser();
  function stripSportHtml(raw) {
    if (!raw) return '';
    const doc = sportHtmlParser.parseFromString(String(raw), 'text/html');
    return (doc.body.textContent || '').replace(/\s+/g, ' ').trim();
  }

  let saOtherSportBuckets = {
    football: [],
    rugby: [],
    cricket: [],
    other: [],
  };
  let activeSaSportFilter = 'all';

  function classifyCitizenSportItem(item) {
    const cats = Array.isArray(item.categories) ? item.categories.join(' ') : '';
    const hay = `${cats} ${item.title || ''} ${item.description || ''}`;
    if (/\bpsl\b|phakaaathi|bafana|kaizer chiefs|orlando pirates|sundowns|afcon|soccer|football|premier league/i.test(hay)) {
      return { bucket: 'football', tag: 'SA FOOTBALL · PSL' };
    }
    if (/rugby|springbok|boks|urc|stormers|bulls|sharks|lions|blitzboks|nations championship/i.test(hay)) {
      return { bucket: 'rugby', tag: 'SPRINGBOKS · RUGBY' };
    }
    if (/cricket|proteas|bavuma|sa20|test career|odi|t20|wicket|bowler|batting/i.test(hay)) {
      return { bucket: 'cricket', tag: 'PROTEAS · CRICKET' };
    }
    return { bucket: 'other', tag: 'SA SPORT' };
  }

  function renderSaOtherSports() {
    if (!saOtherSportsEl) return;
    saOtherSportsEl.textContent = '';

    let items = [];
    if (activeSaSportFilter === 'all') {
      const football = saOtherSportBuckets.football;
      const rugby = saOtherSportBuckets.rugby;
      const cricket = saOtherSportBuckets.cricket;
      const other = saOtherSportBuckets.other;
      // Blend Football/PSL, Springboks Rugby, Proteas Cricket, and Golf/F1/MMA evenly across the 10-card live grid
      const maxLen = Math.max(football.length, rugby.length, cricket.length, other.length);
      for (let i = 0; i < maxLen; i += 1) {
        if (football[i]) items.push(football[i]);
        if (rugby[i]) items.push(rugby[i]);
        if (cricket[i]) items.push(cricket[i]);
        if (other[i]) items.push(other[i]);
      }
    } else {
      items = saOtherSportBuckets[activeSaSportFilter] || [];
    }

    const excluded = [...(activeLeagueKey === 'trending' && leagueState.spotlight ? [leagueState.spotlight] : []), ...visibleLeagueHeadlines()];
    const uniqueItems = distinctSportStories(items, excluded);

    if (uniqueItems.length === 0) {
      const box = document.createElement('div');
      box.className = 'sport-state-box';
      const msg = document.createElement('div');
      msg.className = 'sport-loading';
      msg.textContent = items.length ? 'No additional distinct stories in this category right now.' : 'Unable to reach live sports news feeds right now.';
      const retry = document.createElement('button');
      retry.type = 'button';
      retry.className = 'weather-ctrl-btn sport-retry-btn';
      retry.textContent = 'Retry live sports feeds';
      retry.addEventListener('click', () => loadSaOtherSports());
      box.append(msg, retry);
      saOtherSportsEl.appendChild(box);
      return;
    }

    uniqueItems.slice(0, 10).forEach((entry) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'sport-news-item sa-other-sport-card';
      btn.setAttribute('aria-haspopup', 'dialog');
      btn.setAttribute('aria-controls', 'articleReaderModal');

      const thumb = document.createElement('div');
      thumb.className = 'sport-news-thumb';
      if (entry.img && /^https:\/\//i.test(entry.img)) {
        const img = document.createElement('img');
        img.loading = 'lazy';
        img.decoding = 'async';
        img.setAttribute('referrerpolicy', 'no-referrer');
        img.src = entry.img;
        img.alt = entry.title;
        img.addEventListener('error', () => {
          const fb = document.createElement('div');
          fb.className = 'sport-news-thumb-fallback';
          fb.textContent = entry.fallbackTag || 'SA';
          img.replaceWith(fb);
        });
        thumb.appendChild(img);
      } else {
        const fb = document.createElement('div');
        fb.className = 'sport-news-thumb-fallback';
        fb.textContent = entry.fallbackTag || 'SA';
        thumb.appendChild(fb);
      }

      const copy = document.createElement('div');
      copy.className = 'sport-news-copy';

      const meta = document.createElement('span');
      meta.className = 'sport-news-meta';
      const pubStr = formatSportAgo(entry.published);
      meta.textContent = `${entry.tag} · ${pubStr}`;

      const title = document.createElement('h4');
      title.textContent = entry.title;

      const desc = document.createElement('p');
      desc.textContent = entry.summary || 'Tap to read the full South African sport dispatch.';

      copy.append(meta, title, desc);
      btn.append(thumb, copy);

      btn.addEventListener('click', () => {
        openArticleReader(
          {
            dot: 'S',
            category: `NEF123123 SPORT · ${entry.tag}`,
            title: entry.title,
            img: entry.img || null,
            alt: entry.title,
            imgPosition: 'center',
            source: `Source: ${entry.source} · ${pubStr}`,
            externalUrl: entry.link || '',
            externalLabel: `Read full story on ${entry.source} →`,
            paragraphs: [
              entry.summary || 'Live South African multi-sport coverage via NEF123123 Sport Desk.',
              `Published: ${
                entry.published
                  ? new Date(entry.published).toLocaleString('en-ZA', {
                      dateStyle: 'medium',
                      timeStyle: 'short',
                    })
                  : 'Recent'
              }. Follow Springboks rugby, Proteas cricket, golf, motorsport, and MMA updates in the NEF123123 Sport hub.`,
            ],
          },
          btn
        );
      });

      saOtherSportsEl.appendChild(btn);
    });
  }

  let otherSportsRefresh = null;
  function loadSaOtherSports(options = {}) {
    if (otherSportsRefresh) return otherSportsRefresh;
    otherSportsRefresh = fetchSaOtherSports(options).finally(() => { otherSportsRefresh = null; });
    return otherSportsRefresh;
  }
  async function fetchSaOtherSports(options = {}) {
    if (!saOtherSportsEl) return;
    if (saOtherSportsUpdatedEl && !options.silent) {
      saOtherSportsUpdatedEl.textContent = 'UPDATING LIVE SPORTS…';
    }

    const saAthleteRx =
      /south africa|springbok|proteas|bafana|kaizer chiefs|orlando pirates|sundowns|du plessis|dricus|binder|higgo|lawrence|bezuidenhout|van rooyen|oosthuizen|schwartzel|harris|simbine|van niekerk|tatjana|blitzboks|stormers|bulls|sharks|lions/i;

    const [
      tsaSoccerRes,
      phakaaathiRes,
      farpostRes,
      citizenRes,
      citizenSoccerRes,
      citizenRugbyRes,
      bbcSportRes,
      saCricketRes,
      espnPslRes,
      espnPlRes,
      espnRugbyRes,
      espnF1Res,
      espnGolfRes,
      espnUfcRes,
    ] = await Promise.allSettled([
      getSportFeedResponse('https://api.rss2json.com/v1/api.json?rss_url=https%3A%2F%2Fwww.thesouthafrican.com%2Fsport%2Fsoccer%2Ffeed%2F'),
      getSportFeedResponse('https://api.rss2json.com/v1/api.json?rss_url=https%3A%2F%2Fwww.citizen.co.za%2Fsport%2Fsoccer%2Fphakaaathi%2Ffeed%2F'),
      getSportFeedResponse('https://api.rss2json.com/v1/api.json?rss_url=https%3A%2F%2Ffarpost.co.za%2Ffeed%2F'),
      getSportFeedResponse('https://api.rss2json.com/v1/api.json?rss_url=https%3A%2F%2Fwww.citizen.co.za%2Fsport%2Ffeed%2F'),
      getSportFeedResponse('https://api.rss2json.com/v1/api.json?rss_url=https%3A%2F%2Fwww.citizen.co.za%2Fsport%2Fsoccer%2Ffeed%2F'),
      getSportFeedResponse('https://api.rss2json.com/v1/api.json?rss_url=https%3A%2F%2Fwww.citizen.co.za%2Fsport%2Frugby%2Ffeed%2F'),
      getSportFeedResponse('https://api.rss2json.com/v1/api.json?rss_url=https%3A%2F%2Ffeeds.bbci.co.uk%2Fsport%2Frss.xml'),
      getSportFeedResponse('https://www.sacricketmag.com/wp-json/wp/v2/posts?per_page=8&_embed=1'),
      getSportFeedResponse('https://site.web.api.espn.com/apis/site/v2/sports/soccer/rsa.1/news?limit=8'),
      getSportFeedResponse('https://site.web.api.espn.com/apis/site/v2/sports/soccer/eng.1/news?limit=8'),
      getSportFeedResponse('https://site.web.api.espn.com/apis/site/v2/sports/rugby/all/news?limit=8'),
      getSportFeedResponse('https://site.web.api.espn.com/apis/site/v2/sports/racing/f1/news?limit=6'),
      getSportFeedResponse('https://site.web.api.espn.com/apis/site/v2/sports/golf/pga/news?limit=6'),
      getSportFeedResponse('https://site.web.api.espn.com/apis/site/v2/sports/mma/ufc/news?limit=6'),
    ]);

    const nextBuckets = { football: [], rugby: [], cricket: [], other: [] };

    const pushRssSportsFeed = (resObj, forceBucket, forceTag, forceFallback, sourceLabel) => {
      if (resObj.status !== 'fulfilled' || !resObj.value.ok) return null;
      return resObj.value
        .json()
        .then((cj) => {
          (cj.items || []).forEach((item) => {
            const classified = forceBucket
              ? { bucket: forceBucket, tag: forceTag }
              : classifyCitizenSportItem(item);
            if (!classified) return;
            const cleanTitle = stripSportHtml(item.title);
            if (!cleanTitle) return;
            nextBuckets[classified.bucket].push({
              title: cleanTitle,
              summary: stripSportHtml(item.description || item.content || ''),
              img: upgradeSportThumbUrl(item.thumbnail || item.enclosure?.link || item.enclosure?.thumbnail || ''),
              published: item.pubDate || '',
              link: item.link || '',
              tag: classified.tag,
              source: sourceLabel || 'The Citizen SA',
              fallbackTag:
                forceFallback ||
                (classified.bucket === 'football'
                  ? 'PSL'
                  : classified.bucket === 'rugby'
                    ? 'BOKS'
                    : classified.bucket === 'cricket'
                      ? 'PRO'
                      : 'SA'),
            });
          });
        })
        .catch(() => {});
    };

    await Promise.all([
      pushRssSportsFeed(tsaSoccerRes, 'football', 'TRENDING SA SOCCER', 'PSL', 'The South African'),
      pushRssSportsFeed(phakaaathiRes, 'football', 'TRENDING SA SOCCER', 'PSL', 'Phakaaathi'),
      pushRssSportsFeed(farpostRes, 'football', 'TRENDING SA SOCCER', 'PSL', 'FARPost'),
      pushRssSportsFeed(citizenSoccerRes, 'football', 'TRENDING · FOOTBALL', 'PSL', 'The Citizen SA'),
      pushRssSportsFeed(citizenRes, null, null, null, 'The Citizen SA'),
    ]);

    if (bbcSportRes.status === 'fulfilled' && bbcSportRes.value.ok) {
      try {
        const bj = await bbcSportRes.value.json();
        (bj.items || []).forEach((item) => {
          const cleanTitle = stripSportHtml(item.title);
          if (!cleanTitle) return;
          nextBuckets.football.push({
            title: cleanTitle,
            summary: stripSportHtml(item.description || item.content || ''),
            img: upgradeSportThumbUrl(item.thumbnail || item.enclosure?.link || ''),
            published: item.pubDate || '',
            link: item.link || '',
            tag: 'TRENDING · BBC SPORT',
            source: 'BBC Sport',
            fallbackTag: 'BBC',
          });
        });
      } catch {
        // Ignore malformed upstream feed
      }
    }

    const espnFootballFeeds = [
      { res: espnPslRes, tag: 'SA PREMIERSHIP', source: 'ESPN SA Football', fallbackTag: 'PSL' },
      { res: espnPlRes, tag: 'PREMIER LEAGUE', source: 'ESPN Football', fallbackTag: 'EPL' },
    ];
    for (const feed of espnFootballFeeds) {
      if (feed.res.status !== 'fulfilled' || !feed.res.value.ok) continue;
      try {
        const fj = await feed.res.value.json();
        (fj.articles || []).forEach((a) => {
          if (!a.headline) return;
          nextBuckets.football.push({
            title: a.headline,
            summary: a.description || '',
            img: a.images?.[0]?.url || '',
            published: a.published || '',
            link: a.links?.web?.href || '',
            tag: feed.tag,
            source: feed.source,
            fallbackTag: feed.fallbackTag,
          });
        });
      } catch {
        // Ignore malformed upstream feed
      }
    }

    if (citizenRugbyRes.status === 'fulfilled' && citizenRugbyRes.value.ok) {
      try {
        const rj = await citizenRugbyRes.value.json();
        (rj.items || []).forEach((item) => {
          const cleanTitle = stripSportHtml(item.title);
          if (!cleanTitle) return;
          nextBuckets.rugby.push({
            title: cleanTitle,
            summary: stripSportHtml(item.description || item.content || ''),
            img: item.thumbnail || item.enclosure?.link || '',
            published: item.pubDate || '',
            link: item.link || '',
            tag: 'SPRINGBOKS · RUGBY',
            source: 'The Citizen SA',
            fallbackTag: 'BOKS',
          });
        });
      } catch {
        // Ignore malformed upstream feed
      }
    }

    if (saCricketRes.status === 'fulfilled' && saCricketRes.value.ok) {
      try {
        const posts = await saCricketRes.value.json();
        if (Array.isArray(posts)) {
          posts.forEach((post) => {
            const cleanTitle = stripSportHtml(post.title?.rendered || '');
            if (!cleanTitle) return;
            nextBuckets.cricket.push({
              title: cleanTitle,
              summary: stripSportHtml(post.excerpt?.rendered || ''),
              img: post._embedded?.['wp:featuredmedia']?.[0]?.source_url || '',
              published: post.date || '',
              link: post.link || '',
              tag: 'PROTEAS · CRICKET',
              source: 'SA Cricket Mag',
              fallbackTag: 'PRO',
            });
          });
        }
      } catch {
        // Ignore malformed upstream feed
      }
    }

    if (espnRugbyRes.status === 'fulfilled' && espnRugbyRes.value.ok) {
      try {
        const erj = await espnRugbyRes.value.json();
        const raw = Array.isArray(erj.articles) ? erj.articles : [];
        const sorted = [
          ...raw.filter((a) => saAthleteRx.test(`${a.headline || ''} ${a.description || ''}`)),
          ...raw.filter((a) => !saAthleteRx.test(`${a.headline || ''} ${a.description || ''}`)),
        ];
        sorted.forEach((a) => {
          if (!a.headline) return;
          nextBuckets.rugby.push({
            title: a.headline,
            summary: a.description || '',
            img: a.images?.[0]?.url || '',
            published: a.published || '',
            link: a.links?.web?.href || '',
            tag: 'TEST RUGBY',
            source: 'ESPN Rugby',
            fallbackTag: 'RUGBY',
          });
        });
      } catch {
        // Ignore malformed upstream feed
      }
    }

    const otherEspnFeeds = [
      { res: espnGolfRes, tag: 'GOLF · PGA', source: 'ESPN Golf', fallbackTag: 'GOLF' },
      { res: espnF1Res, tag: 'FORMULA 1', source: 'ESPN F1', fallbackTag: 'F1' },
      { res: espnUfcRes, tag: 'UFC · MMA', source: 'ESPN MMA', fallbackTag: 'MMA' },
    ];

    const espnOtherItems = [];
    for (const feed of otherEspnFeeds) {
      if (feed.res.status !== 'fulfilled' || !feed.res.value.ok) continue;
      try {
        const ej = await feed.res.value.json();
        (ej.articles || []).forEach((a) => {
          if (!a.headline) return;
          espnOtherItems.push({
            title: a.headline,
            summary: a.description || '',
            img: a.images?.[0]?.url || '',
            published: a.published || '',
            link: a.links?.web?.href || '',
            tag: feed.tag,
            source: feed.source,
            fallbackTag: feed.fallbackTag,
          });
        });
      } catch {
        // Ignore malformed upstream feed
      }
    }

    const saPriorityOther = espnOtherItems.filter((i) => saAthleteRx.test(`${i.title} ${i.summary}`));
    const generalOther = espnOtherItems.filter((i) => !saAthleteRx.test(`${i.title} ${i.summary}`));
    const byTag = {
      'GOLF · PGA': generalOther.filter((i) => i.tag === 'GOLF · PGA'),
      'FORMULA 1': generalOther.filter((i) => i.tag === 'FORMULA 1'),
      'UFC · MMA': generalOther.filter((i) => i.tag === 'UFC · MMA'),
    };
    const interleavedOther = [];
    const maxTagLen = Math.max(
      byTag['GOLF · PGA'].length,
      byTag['FORMULA 1'].length,
      byTag['UFC · MMA'].length
    );
    for (let i = 0; i < maxTagLen; i += 1) {
      if (byTag['GOLF · PGA'][i]) interleavedOther.push(byTag['GOLF · PGA'][i]);
      if (byTag['FORMULA 1'][i]) interleavedOther.push(byTag['FORMULA 1'][i]);
      if (byTag['UFC · MMA'][i]) interleavedOther.push(byTag['UFC · MMA'][i]);
    }
    nextBuckets.other.push(...saPriorityOther, ...interleavedOther);

    const sortByNewest = (arr) =>
      arr.sort((a, b) => (Date.parse(b.published) || 0) - (Date.parse(a.published) || 0));
    sortByNewest(nextBuckets.football);
    nextBuckets.football = [
      ...nextBuckets.football.filter(
        (i) => i.tag === 'TRENDING SA SOCCER' || saSoccerKeywordsRx.test(`${i.title} ${i.summary}`)
      ),
      ...nextBuckets.football.filter(
        (i) => i.tag !== 'TRENDING SA SOCCER' && !saSoccerKeywordsRx.test(`${i.title} ${i.summary}`)
      ),
    ];
    sortByNewest(nextBuckets.rugby);
    sortByNewest(nextBuckets.cricket);

    const hasAnyFresh =
      nextBuckets.football.length +
        nextBuckets.rugby.length +
        nextBuckets.cricket.length +
        nextBuckets.other.length >
      0;
    if (!hasAnyFresh) {
      const hasSaved = Object.values(saOtherSportBuckets).some(items => items.length);
      if (saOtherSportsUpdatedEl) saOtherSportsUpdatedEl.textContent =
        hasSaved ? 'REFRESH UNAVAILABLE · LAST DISPLAYED NEWS' : 'LIVE SPORTS FEEDS UNAVAILABLE';
      if (!hasSaved) renderSaOtherSports();
      return;
    }
    let hasSavedBucket=false;
    for(const key of Object.keys(nextBuckets)){
      if(!nextBuckets[key].length&&saOtherSportBuckets[key]?.length){
        nextBuckets[key]=saOtherSportBuckets[key];
        hasSavedBucket=true;
      }
    }
    const changed=JSON.stringify(nextBuckets)!==JSON.stringify(saOtherSportBuckets);
    saOtherSportBuckets = nextBuckets;
    const nowStr=new Date().toLocaleTimeString('en-ZA',{timeZone:'Africa/Johannesburg',hour:'2-digit',minute:'2-digit'});
    if(saOtherSportsUpdatedEl)saOtherSportsUpdatedEl.textContent=(hasSavedBucket?'PARTIAL · SOME SAVED':'SPORTS NEWS CHECKED')+' · '+nowStr+' SAST · 5 MIN';
    if(!changed)return;
    renderSaOtherSports();

    if (typeof window.nefAddDynamicHeroSlides === 'function') {
      const sportHeroPicks = [
        ...nextBuckets.football.slice(0, 2),
        ...nextBuckets.rugby.slice(0, 2),
        ...nextBuckets.cricket.slice(0, 2),
        ...nextBuckets.other.slice(0, 2),
      ]
        .filter((item) => item.title && item.img)
        .map((item) => ({
          href: '#sport',
          img: item.img,
          imgPosition: 'center top',
          alt: item.title,
          label: 'LIVE SA SPORT',
          category: `${item.tag || 'SOUTH AFRICA SPORT'} · ${item.source || 'LIVE'}`,
          title: item.title,
          desc: item.summary || 'Latest South African sports news and updates.',
          cta: 'Read Sport Update',
          ariaLabel: `Read live South Africa sport update: ${item.title}`,
          readerArticle: {
            dot: item.fallbackTag || 'SA',
            category: `${item.tag || 'SOUTH AFRICA SPORT'} | LIVE`,
            title: item.title,
            img: item.img,
            alt: item.title,
            paragraphs: [
              item.summary || 'Latest South African sports update.',
              `Published by ${item.source || 'SA Sport Desk'}.`,
            ],
            source: `Source: ${item.source || 'SA Sport Desk'} · `,
            externalUrl: item.link && /^https:\/\//i.test(item.link) ? item.link : undefined,
            externalLabel: `Read full report on ${item.source || 'publisher'} ↗`,
          },
        }));
      window.nefAddDynamicHeroSlides(sportHeroPicks);
    }
  }

  saOtherSportTabs.forEach((tab) => {
    tab.addEventListener('click', () => {
      const nextFilter = tab.dataset.saSport || 'all';
      if (nextFilter === activeSaSportFilter) return;
      activeSaSportFilter = nextFilter;
      saOtherSportTabs.forEach((t) => {
        const isActive = t === tab;
        t.classList.toggle('active', isActive);
        t.setAttribute('aria-pressed', String(isActive));
      });
      renderSaOtherSports();
    });
  });

  refreshDistinctSportGrid = renderSaOtherSports;
  const refreshScores=createRefreshGate(()=>loadLeague(activeLeagueKey,{silent:true}),{intervalMs:60000});
  const refreshHeadlines=createRefreshGate(()=>loadSaOtherSports({silent:true}));
  refreshBtn?.addEventListener('click',()=>{
    headlineFeeds.clear();
    refreshScores(true).catch(()=>{});
    refreshHeadlines(true).catch(()=>{});
  });
  const sportSection=document.getElementById('sport');
  startVisibleRefresh(refreshScores,60000,{target:sportSection,margin:navigator.connection?.saveData?300:1250});
  startVisibleRefresh(refreshHeadlines,5*60*1000,{target:sportSection,margin:navigator.connection?.saveData?300:1250});
})();

// Global Live Markets, FX Strip, Property Value Converter & Real-Estate News
(() => {
  const quoteGridEl = document.getElementById('marketsQuoteGrid');
  const fxListEl = document.getElementById('marketsFxList');
  const updatedTextEl = document.getElementById('marketsUpdatedText');
  const compactTriggerEl = document.getElementById('marketsCompactTrigger');
  const compactPrimarySymEl = document.getElementById('marketsCompactPrimarySym');
  const compactPrimaryValEl = document.getElementById('marketsCompactPrimaryVal');
  const compactChipsEl = document.getElementById('marketsCompactChips');
  const compactMetaEl = document.getElementById('marketsCompactMeta');
  const compactUpdatedEl = document.getElementById('marketsCompactUpdated');
  const marketsModalEl = document.getElementById('marketsDetailModal');
  const marketsModalBackdropEl = document.getElementById('marketsModalBackdrop');
  const closeMarketsModalBtn = document.getElementById('closeMarketsModal');
  const closeMarketsModalFooterBtn = document.getElementById('closeMarketsModalFooter');
  const globalNewsEl = document.getElementById('globalMarketsNewsList');
  const realEstateNewsEl = document.getElementById('realEstateNewsList');
  const realEstateSnapshotMeta = document.getElementById('realEstateSnapshotMeta');
  const currButtons = document.querySelectorAll('.markets-curr-btn');
  const refreshBtn = document.getElementById('marketsRefreshBtn');
  const reFormEl = document.getElementById('reConverterForm');
  const reAmountEl = document.getElementById('reAmountInput');
  const reCurrencyEl = document.getElementById('reFromCurrency');
  const reBondRateEl = document.getElementById('reBondRateSelect');
  const reResultsEl = document.getElementById('reConverterResults');
  const saPropTabs = document.querySelectorAll('#saPropertyTabs .sa-re-tab');

  if (!quoteGridEl || !fxListEl || !globalNewsEl || !realEstateNewsEl) return;

  function openMarketsModal() {
    if (!marketsModalEl) return;
    marketsModalEl.hidden = false;
    document.body.style.overflow = 'hidden';
    compactTriggerEl?.setAttribute('aria-expanded', 'true');
    closeMarketsModalBtn?.focus();
    refreshMarkets().catch(()=>{});
  }

  function closeMarketsModal() {
    if (!marketsModalEl || marketsModalEl.hidden) return;
    marketsModalEl.hidden = true;
    document.body.style.overflow = '';
    compactTriggerEl?.setAttribute('aria-expanded', 'false');
    compactTriggerEl?.focus();
  }

  compactTriggerEl?.addEventListener('click', openMarketsModal);
  marketsModalBackdropEl?.addEventListener('click', closeMarketsModal);
  closeMarketsModalBtn?.addEventListener('click', closeMarketsModal);
  closeMarketsModalFooterBtn?.addEventListener('click', closeMarketsModal);
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && marketsModalEl && !marketsModalEl.hidden) {
      closeMarketsModal();
    }
  });

  const RSS_FEEDS = {
    markets: {
      url: 'https://api.rss2json.com/v1/api.json?rss_url=https%3A%2F%2Ffeeds.bbci.co.uk%2Fnews%2Fbusiness%2Frss.xml',
      sourceLabel: 'BBC Business',
      category: 'GLOBAL MARKETS',
      fallbackTag: 'MKT',
      dot: 'M',
    },
    saRealEstate: {
      url: 'https://businesstech.co.za/news/wp-json/wp/v2/posts?categories=12755&per_page=15&_embed=1',
      sourceLabel: 'BusinessTech SA',
      category: 'SOUTH AFRICA REAL ESTATE',
      fallbackTag: 'SA',
      dot: 'Z',
    },
  };

  let quoteCurrency = 'usd';
  let marketSnapshot = null;
  let fxPerUsd = { USD: 1, ZAR: null, EUR: null, GBP: null };
  let isLoadingNews = false;
  let saPropertyPosts = [];
  let propertySnapshot = null;
  let propertyRefreshPromise = null;
  let activeSaFilter = 'all';

  const htmlParser = new DOMParser();
  function stripHtml(raw) {
    if (!raw) return '';
    const doc = htmlParser.parseFromString(String(raw), 'text/html');
    return (doc.body.textContent || '').replace(/\s+/g, ' ').trim();
  }

  function formatNumber(val, decimals = 2) {
    if (typeof val !== 'number' || !Number.isFinite(val)) return '--';
    return val.toLocaleString('en-ZA', {
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals,
    });
  }

  function formatMoney(val, currency, decimals = 2) {
    if (typeof val !== 'number' || !Number.isFinite(val)) return '--';
    const prefix = currency === 'zar' || currency === 'ZAR' ? 'R ' : '$';
    return `${prefix}${formatNumber(val, decimals)}`;
  }

  function calcPctChange(prevVal, nextVal) {
    if (
      typeof prevVal !== 'number' ||
      typeof nextVal !== 'number' ||
      !Number.isFinite(prevVal) ||
      !Number.isFinite(nextVal) ||
      prevVal === 0
    ) {
      return null;
    }
    return ((nextVal - prevVal) / prevVal) * 100;
  }

  function createDeltaEl(pct) {
    const el = document.createElement('div');
    el.className = 'market-delta';
    if (typeof pct !== 'number' || !Number.isFinite(pct)) {
      el.classList.add('is-flat');
      el.textContent = 'Change unavailable';
      return el;
    }
    if (Math.abs(pct) < 0.005) {
      el.classList.add('is-flat');
      el.textContent = '• 0.00%';
    } else if (pct > 0) {
      el.classList.add('is-up');
      el.textContent = `▲ +${pct.toFixed(2)}%`;
    } else {
      el.classList.add('is-down');
      el.textContent = `▼ ${pct.toFixed(2)}%`;
    }
    return el;
  }

  function renderQuoteCards() {
    if (!marketSnapshot) return;
    const { latestFx, prevFx, crypto } = marketSnapshot;
    const isZar = quoteCurrency === 'zar';
    const quoteRates = selectMarketQuoteRates(marketSnapshot);
    const usdToZarNow = quoteRates?.ZAR ?? null;
    const eurPerUsdNow = quoteRates?.EUR ?? null;
    const gbpPerUsdNow = quoteRates?.GBP ?? null;

    const cards = [];

    if (isZar) {
      const eurZarNow = usdToZarNow && eurPerUsdNow ? usdToZarNow / eurPerUsdNow : null;
      const eurZarPrev =
        prevFx?.ZAR && prevFx?.EUR ? prevFx.ZAR / prevFx.EUR : null;
      const gbpZarNow = usdToZarNow && gbpPerUsdNow ? usdToZarNow / gbpPerUsdNow : null;
      const gbpZarPrev =
        prevFx?.ZAR && prevFx?.GBP ? prevFx.ZAR / prevFx.GBP : null;

      cards.push(
        {
          symbol: 'USD / ZAR',
          kind: 'FOREX',
          name: 'US Dollar to Rand',
          price: usdToZarNow ? `R ${formatNumber(usdToZarNow, 2)}` : '--',
          delta: calcPctChange(prevFx?.ZAR, latestFx?.ZAR),
        },
        {
          symbol: 'EUR / ZAR',
          kind: 'FOREX',
          name: 'Euro to Rand',
          price: eurZarNow ? `R ${formatNumber(eurZarNow, 2)}` : '--',
          delta: calcPctChange(eurZarPrev, latestFx?.ZAR && latestFx?.EUR ? latestFx.ZAR / latestFx.EUR : null),
        },
        {
          symbol: 'GBP / ZAR',
          kind: 'FOREX',
          name: 'British Pound to Rand',
          price: gbpZarNow ? `R ${formatNumber(gbpZarNow, 2)}` : '--',
          delta: calcPctChange(gbpZarPrev, latestFx?.ZAR && latestFx?.GBP ? latestFx.ZAR / latestFx.GBP : null),
        }
      );
    } else {
      const zarUsdNow = usdToZarNow ? 1 / usdToZarNow : null;
      const eurUsdNow = eurPerUsdNow ? 1 / eurPerUsdNow : null;
      const gbpUsdNow = gbpPerUsdNow ? 1 / gbpPerUsdNow : null;

      cards.push(
        {
          symbol: 'ZAR / USD',
          kind: 'FOREX',
          name: 'South African Rand to USD',
          price: zarUsdNow ? `$${formatNumber(zarUsdNow, 4)}` : '--',
          delta: calcPctChange(
            prevFx?.ZAR ? 1 / prevFx.ZAR : null,
            latestFx?.ZAR ? 1 / latestFx.ZAR : null
          ),
        },
        {
          symbol: 'EUR / USD',
          kind: 'FOREX',
          name: 'Euro to US Dollar',
          price: eurUsdNow ? `$${formatNumber(eurUsdNow, 4)}` : '--',
          delta: calcPctChange(
            prevFx?.EUR ? 1 / prevFx.EUR : null,
            latestFx?.EUR ? 1 / latestFx.EUR : null
          ),
        },
        {
          symbol: 'GBP / USD',
          kind: 'FOREX',
          name: 'Pound Sterling to USD',
          price: gbpUsdNow ? `$${formatNumber(gbpUsdNow, 4)}` : '--',
          delta: calcPctChange(
            prevFx?.GBP ? 1 / prevFx.GBP : null,
            latestFx?.GBP ? 1 / latestFx.GBP : null
          ),
        }
      );
    }

    const gold = crypto?.['pax-gold'];
    const btc = crypto?.bitcoin;
    const eth = crypto?.ethereum;

    cards.push(
      {
        symbol: 'PAXG',
        kind: 'GOLD TOKEN',
        name: 'PAX Gold (token price)',
        price: formatMoney(isZar ? gold?.zar : gold?.usd, quoteCurrency, 0),
        delta: isZar ? gold?.zar_24h_change : gold?.usd_24h_change,
      },
      {
        symbol: 'BTC',
        kind: 'DIGITAL ASSET',
        name: 'Bitcoin',
        price: formatMoney(isZar ? btc?.zar : btc?.usd, quoteCurrency, 0),
        delta: isZar ? btc?.zar_24h_change : btc?.usd_24h_change,
      },
      {
        symbol: 'ETH',
        kind: 'DIGITAL ASSET',
        name: 'Ethereum',
        price: formatMoney(isZar ? eth?.zar : eth?.usd, quoteCurrency, 0),
        delta: isZar ? eth?.zar_24h_change : eth?.usd_24h_change,
      }
    );

    quoteGridEl.textContent = '';
    cards.forEach((item) => {
      const card = document.createElement('article');
      card.className = 'market-quote-card';

      const top = document.createElement('div');
      top.className = 'market-quote-top';
      const sym = document.createElement('span');
      sym.className = 'market-quote-symbol';
      sym.textContent = item.symbol;
      const kind = document.createElement('span');
      kind.className = 'market-quote-kind';
      kind.textContent = item.kind;
      top.append(sym, kind);

      const name = document.createElement('div');
      name.className = 'market-quote-name';
      name.textContent = item.name;

      const price = document.createElement('div');
      price.className = 'market-quote-price';
      price.textContent = item.price;

      card.append(top, name, price, createDeltaEl(item.delta));
      quoteGridEl.appendChild(card);
    });

    const primaryCard = cards[0];
    if (primaryCard) {
      if (compactPrimarySymEl) compactPrimarySymEl.textContent = primaryCard.symbol;
      if (compactPrimaryValEl) compactPrimaryValEl.textContent = primaryCard.price;
    }

    if (compactChipsEl) {
      compactChipsEl.textContent = '';
      cards.slice(1, 5).forEach((item) => {
        const chip = document.createElement('span');
        chip.className = 'markets-visual-chip';

        const sym = document.createElement('span');
        sym.className = 'mv-chip-sym';
        sym.textContent = item.symbol.replace(/\s*\/\s*/g, '/');

        const val = document.createElement('strong');
        val.className = 'mv-chip-val';
        val.textContent = item.price;

        chip.append(sym, val);
        compactChipsEl.appendChild(chip);
      });
    }

    const ethCard = cards[5];
    if (compactMetaEl && ethCard) {
      compactMetaEl.textContent = `ETH ${ethCard.price} · ${quoteCurrency.toUpperCase()} quotes`;
    }
  }

  function renderFxStrip(rates) {
    fxListEl.textContent = '';
    const pairs = [
      { code: 'NGN', label: 'USD / NGN', dec: 2 },
      { code: 'KES', label: 'USD / KES', dec: 2 },
      { code: 'GHS', label: 'USD / GHS', dec: 2 },
      { code: 'EGP', label: 'USD / EGP', dec: 2 },
      { code: 'BWP', label: 'USD / BWP', dec: 2 },
      { code: 'EUR', label: 'USD / EUR', dec: 4 },
      { code: 'GBP', label: 'USD / GBP', dec: 4 },
      { code: 'JPY', label: 'USD / JPY', dec: 2 },
    ];

    pairs.forEach((p) => {
      const cell = document.createElement('div');
      cell.className = 'markets-fx-cell';
      const lbl = document.createElement('span');
      lbl.textContent = p.label;
      const val = document.createElement('strong');
      const num = rates?.[p.code];
      val.textContent = typeof num === 'number' ? formatNumber(num, p.dec) : '--';
      cell.append(lbl, val);
      fxListEl.appendChild(cell);
    });
  }

  function formatRandsScale(amount) {
    if (!Number.isFinite(amount)) return '';
    const rounded = Math.round(amount);
    if (rounded >= 1000000) {
      const millions = (rounded / 1000000).toFixed(2).replace(/\.?0+$/, '');
      return `${millions} million Rands`;
    }
    return `${rounded.toLocaleString('en-ZA')} Rands`;
  }

  function renderPropertyConverter() {
    if (!reResultsEl) return;
    const rawAmount = parseFloat(reAmountEl?.value || '');
    const fromCode = reCurrencyEl?.value || 'ZAR';
    const ratePct = parseFloat(reBondRateEl?.value || '11');

    if (!Number.isFinite(rawAmount) || rawAmount <= 0) {
      reResultsEl.textContent =
        'Enter a positive property value to calculate South African Rands bond & property figures.';
      return;
    }

    if (fromCode !== 'ZAR' && (!fxPerUsd.ZAR || !fxPerUsd[fromCode])) {
      reResultsEl.textContent = 'Waiting for live exchange rates…';
      return;
    }

    const zarTotal = fromCode === 'ZAR' ? rawAmount : rawAmount / fxPerUsd[fromCode] * fxPerUsd.ZAR;

    const monthlyRate = ratePct / 100 / 12;
    const nMonths = 240;
    const pow = Math.pow(1 + monthlyRate, nMonths);
    const monthlyBond = (zarTotal * monthlyRate * pow) / (pow - 1);
    const deposit10 = zarTotal * 0.1;

    reResultsEl.textContent = '';

    const valueSpan = document.createElement('span');
    const valueStrong = document.createElement('strong');
    valueStrong.textContent = 'Value in Rands: ';
    valueSpan.append(
      valueStrong,
      document.createTextNode(
        `R ${Math.round(zarTotal).toLocaleString('en-ZA')} (${formatRandsScale(zarTotal)})`
      )
    );
    reResultsEl.appendChild(valueSpan);

    const bondSpan = document.createElement('span');
    bondSpan.className = 're-bond-highlight';
    const bondStrong = document.createElement('strong');
    bondStrong.textContent = `20-Yr Bond (${ratePct.toFixed(2)}%): `;
    bondSpan.append(
      bondStrong,
      document.createTextNode(`R ${Math.round(monthlyBond).toLocaleString('en-ZA')} Rands/mo`)
    );
    reResultsEl.appendChild(bondSpan);

    const depSpan = document.createElement('span');
    const depStrong = document.createElement('strong');
    depStrong.textContent = '10% Deposit: ';
    depSpan.append(
      depStrong,
      document.createTextNode(`R ${Math.round(deposit10).toLocaleString('en-ZA')} Rands`)
    );
    reResultsEl.appendChild(depSpan);

    const targets = [
      { code: 'USD', prefix: '$' },
      { code: 'GBP', prefix: '£' },
      { code: 'EUR', prefix: '€' },
    ].filter((t) => t.code !== fromCode);

    targets.forEach((t) => {
      const span = document.createElement('span');
      const converted = usdBase * fxPerUsd[t.code];
      const strong = document.createElement('strong');
      strong.textContent = `${t.code}: `;
      const amountTxt = document.createTextNode(
        `${t.prefix}${Math.round(converted).toLocaleString('en-ZA')}`
      );
      span.append(strong, amountTxt);
      reResultsEl.appendChild(span);
    });
  }

  function renderRssNewsList(containerEl, items, feedMeta, onRetry, emptyMessage) {
    containerEl.textContent = '';
    if (!items || !items.length) {
      const box = document.createElement('div');
      box.className = 'sport-state-box';
      const msg = document.createElement('div');
      msg.className = 'sport-loading';
      msg.textContent = emptyMessage || `Unable to load ${feedMeta.sourceLabel} feed right now.`;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'weather-ctrl-btn sport-retry-btn';
      btn.textContent = 'Retry feed';
      btn.addEventListener('click', onRetry);
      box.append(msg, btn);
      containerEl.appendChild(box);
      return;
    }

    const uniqueItems = deduplicateLiveNewsItems(items, (item) => ({
      title: stripHtml(item?.title || ''),
      body: stripHtml(item?.description || item?.content || ''),
      url: item?.link || '',
    }));

    // The quote tile occupies the first spot in the markets grid.
    const limit = containerEl === globalNewsEl ? 9 : 10;
    uniqueItems.slice(0, limit).forEach((item) => {
      const cleanTitle = stripHtml(item.title);
      const cleanDesc = stripHtml(item.description || item.content || '');
      if (!cleanTitle) return;
      const publisher = item.sourceName || feedMeta.sourceLabel;

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'sport-news-item';
      btn.setAttribute('aria-haspopup', 'dialog');
      btn.setAttribute('aria-controls', 'articleReaderModal');

      const thumbWrap = document.createElement('div');
      thumbWrap.className = 'sport-news-thumb';
      const rawImgUrl =
        item.thumbnail && /^https:\/\//i.test(item.thumbnail)
          ? item.thumbnail
          : item.enclosure?.link && /^https:\/\//i.test(item.enclosure.link)
            ? item.enclosure.link
            : '';
      const imgUrl = rawImgUrl
        ? rawImgUrl.replace(/(ichef\.bbci\.co\.uk\/(?:ace\/standard|news)\/)\d+\//i, '$1800/')
        : '';

      const makeFallback = () => {
        thumbWrap.textContent = '';
        const fb = document.createElement('div');
        fb.className = 'sport-news-thumb-fallback';
        fb.textContent = feedMeta.fallbackTag;
        thumbWrap.appendChild(fb);
      };

      if (imgUrl) {
        const img = document.createElement('img');
        img.loading = 'lazy';
        img.decoding = 'async';
        img.src = imgUrl;
        img.alt = '';

        img.referrerPolicy = 'no-referrer';
        img.onerror = () => {
          if (rawImgUrl && img.src !== rawImgUrl) {
            img.src = rawImgUrl;
            img.onerror = makeFallback;
          } else {
            makeFallback();
          }
        };
        thumbWrap.appendChild(img);
      } else {
        makeFallback();
      }

      const copy = document.createElement('div');
      copy.className = 'sport-news-copy';

      const meta = document.createElement('span');
      meta.className = 'sport-news-meta';
      const rawDate = String(item.pubDate || '').trim();
      const pubDate = rawDate ? new Date(/(?:Z|[+-]\d{2}:?\d{2}|GMT)$/i.test(rawDate) ? rawDate : rawDate.replace(' ', 'T') + 'Z') : null;
      const dateStr =
        pubDate && !Number.isNaN(pubDate.getTime())
          ? pubDate.toLocaleDateString('en-ZA', { month: 'short', day: 'numeric' })
          : 'LIVE';
      meta.textContent = `${publisher.toUpperCase()} · ${dateStr.toUpperCase()}`;

      const h4 = document.createElement('h4');
      h4.textContent = cleanTitle;

      const p = document.createElement('p');
      p.textContent = cleanDesc || `Open ${publisher} report.`;

      copy.append(meta, h4, p);
      btn.append(thumbWrap, copy);

      btn.addEventListener('click', () => {
        openArticleReader(
          {
            dot: feedMeta.dot,
            category: feedMeta.category,
            title: cleanTitle,
            img: imgUrl,
            alt: cleanTitle,
            source: `Source: ${publisher}`,
            externalUrl: httpsUrl(item.link),
            externalLabel: `Read full report on ${publisher} →`,
            paragraphs: [
              cleanDesc || cleanTitle,
              `Syndicated report from ${publisher}. Read the source publication for the complete story.`,
            ],
          },
          btn
        );
      });

      containerEl.appendChild(btn);
    });
  }

  const refreshMarkets = createRefreshGate(fetchMarketData);
  function loadMarketData() { return refreshMarkets(true); }
  async function fetchMarketData() {
    if (updatedTextEl) updatedTextEl.textContent = 'SYNCING LIVE MARKETS…';
    if (compactUpdatedEl) compactUpdatedEl.textContent = 'SYNCING LIVE…';

    const today = new Date();
    const weekAgo = new Date(today.getTime() - 7 * 86400000);
    const toIso = today.toISOString().slice(0, 10);
    const fromIso = weekAgo.toISOString().slice(0, 10);

    const [frankRes, erRes, cgRes] = await Promise.allSettled([
      getFeedResponse(
        `https://api.frankfurter.dev/v1/${fromIso}..${toIso}?base=USD&symbols=ZAR,EUR,GBP,JPY,CNY,AUD,CHF`
      ),
      getFeedResponse('https://open.er-api.com/v6/latest/USD'),
      getFeedResponse(
        'https://api.coingecko.com/api/v3/simple/price?ids=pax-gold,bitcoin,ethereum&vs_currencies=usd,zar&include_24hr_change=true'
      ),
    ]);

    let latestFx = null;
    let prevFx = null;
    let liveRates = null;
    let crypto = null;
    let referenceDate = '';
    let rateDate = '';

    if (frankRes.status === 'fulfilled' && frankRes.value.ok) {
      try {
        const fj = await frankRes.value.json();
        if (fj.base && fj.base !== 'USD') throw new Error('Unexpected FX base');
        const dates = Object.keys(fj.rates || {}).filter(d=>/^\d{4}-\d{2}-\d{2}$/.test(d)&&d<=toIso).sort();
        if (dates.length >= 1) {
          referenceDate = dates[dates.length - 1];
          latestFx = fj.rates[referenceDate];
        }
        if (dates.length >= 2) prevFx = fj.rates[dates[dates.length - 2]];
      } catch {
        latestFx = null;
      }
    }

    if (erRes.status === 'fulfilled' && erRes.value.ok) {
      try {
        const ej = await erRes.value.json();
        if (ej && ej.rates && (!ej.base_code || ej.base_code === 'USD') && (!ej.result || ej.result === 'success')) {
          liveRates = ej.rates;
          if (Number.isFinite(ej.time_last_update_unix) && ej.time_last_update_unix > 0) {
            const stamp = new Date(ej.time_last_update_unix*1000);
            if (!Number.isNaN(stamp.getTime()) && stamp.getTime() <= Date.now()+300000) rateDate=stamp.toISOString().slice(0,10);
          }
        }
      } catch {
        liveRates = null;
      }
    }

    if (cgRes.status === 'fulfilled' && cgRes.value.ok) {
      try {
        crypto = await cgRes.value.json();
      } catch {
        crypto = null;
      }
    }

    const nextMarket = mergeMarketFeedState(marketSnapshot, {latestFx,prevFx,liveRates,crypto,referenceDate,rateDate});
    if (!nextMarket.anyFresh) {
      if (updatedTextEl) updatedTextEl.textContent = marketSnapshot ? 'REFRESH UNAVAILABLE · LAST DISPLAYED VALUES' : 'FEEDS TEMPORARILY UNAVAILABLE';
      if (compactUpdatedEl) compactUpdatedEl.textContent = marketSnapshot ? 'SAVED' : 'OFFLINE';
      if (!marketSnapshot && compactMetaEl) compactMetaEl.textContent = 'Quotes unavailable · open to retry';
      if (marketSnapshot) { marketSnapshot = nextMarket; return; }
      quoteGridEl.textContent = '';
      const box = document.createElement('div');
      box.className = 'sport-state-box';
      const errMsg = document.createElement('div');
      errMsg.className = 'sport-loading';
      errMsg.textContent = 'Unable to reach live FX & commodity feeds right now.';
      const retry = document.createElement('button');
      retry.type = 'button';
      retry.className = 'weather-ctrl-btn sport-retry-btn';
      retry.textContent = 'Retry market feeds';
      retry.addEventListener('click', loadMarketData);
      box.append(errMsg, retry);
      quoteGridEl.appendChild(box);
      return;
    }

    marketSnapshot = nextMarket;
    const quoteRates = selectMarketQuoteRates(marketSnapshot);
    fxPerUsd = {
      USD: 1,
      ZAR: quoteRates?.ZAR ?? null,
      EUR: quoteRates?.EUR ?? null,
      GBP: quoteRates?.GBP ?? null,
    };

    renderQuoteCards();
    renderFxStrip({...marketSnapshot.latestFx,...marketSnapshot.liveRates,...quoteRates});
    renderPropertyConverter();

    if (fxPerUsd.ZAR) {
      const formatZar = (amount) =>
        `R${amount.toLocaleString('en-US', {
          minimumFractionDigits: 2,
          maximumFractionDigits: 2,
        })}`;
      document.querySelectorAll('.ad-price[data-usd-price]').forEach((priceEl) => {
        const usdPrice = Number(priceEl.dataset.usdPrice);
        if (!Number.isFinite(usdPrice) || usdPrice <= 0) return;
        const zarTotal = usdPrice * fxPerUsd.ZAR;
        const prefix = priceEl.dataset.pricePrefix || '';
        priceEl.textContent = `${prefix}${formatZar(zarTotal)} ZAR`;
        const unitEl = priceEl.closest('.ad-price-row')?.querySelector('.ad-price-unit[data-unit-count]');
        const unitCount = Number(unitEl?.dataset.unitCount);
        if (unitEl && Number.isFinite(unitCount) && unitCount > 0) {
          const unitLabel = unitEl.dataset.unitLabel || 'count';
          unitEl.textContent = `${formatZar(zarTotal / unitCount)} / ${unitLabel} · Amazon`;
        }
      });
    }

    const nowStr = new Date().toLocaleTimeString('en-ZA', {timeZone:'Africa/Johannesburg',hour:'2-digit',minute:'2-digit'});
    const label = nextMarket.complete ? 'CHECKED' : nextMarket.retained ? 'PARTIAL FEED · SOME SAVED' : 'PARTIAL FEED';
    if (updatedTextEl) updatedTextEl.textContent = `${label} · ${nowStr} SAST`;
    if (compactUpdatedEl) compactUpdatedEl.textContent = nextMarket.complete ? `CHECKED ${nowStr}` : nextMarket.retained ? 'PARTIAL · SAVED' : 'PARTIAL FEED';
    const marketSourceStatus = document.getElementById('marketSourceStatus');
    if (marketSourceStatus) {
      const fxSource = quoteRates === marketSnapshot.liveRates ? 'Open ER-API' : 'Frankfurter';
      const fxDate = quoteRates === marketSnapshot.liveRates ? marketSnapshot.rateDate : marketSnapshot.referenceDate;
      marketSourceStatus.textContent = `FX: ${quoteRates ? fxSource + (fxDate ? ' · ' + fxDate : '') : 'unavailable'} · FX changes: Frankfurter daily reference${marketSnapshot.referenceDate ? ' · ' + marketSnapshot.referenceDate : ''} · PAXG & crypto: CoinGecko.`;
    }
  }

  async function fetchSingleFeed(feedMeta, containerEl, retryFn) {
    try {
      const data = await getFeedJson(feedMeta.url,{timeout:5000,cache:'no-cache'});
      if(!Array.isArray(data?.items)||!data.items.length)throw Error('Feed unavailable');
      renderRssNewsList(containerEl, data.items, feedMeta, retryFn);
    } catch {
      if(containerEl?.querySelector('.sport-news-item')){
        if(!containerEl.querySelector('.feed-saved-notice')){
          const note=document.createElement('div');
          note.className='sport-loading feed-saved-notice';
          note.textContent='Last displayed reports · refresh unavailable';
          containerEl.prepend(note);
        }
      }else renderRssNewsList(containerEl, [], feedMeta, retryFn);
    }
  }

  function renderSaPropertyNews() {
    const patterns = {
      cape: /cape|western cape|coastal|llandudno|wine|superyacht|franschhoek|stell|george|hermanus|club med/i,
      gauteng: /johannesburg|gauteng|saxonwold|sandton|pretoria|bryanston|cedar|smart city|skyscraper|midrand|waterfall/i,
      commercial: /mall|hotel|resort|development|skyscraper|retail|auction|estate|billion/i,
    };

    let filtered = saPropertyPosts;
    if (activeSaFilter !== 'all' && patterns[activeSaFilter]) {
      const matches = saPropertyPosts.filter((post) =>
        patterns[activeSaFilter].test(`${post.title} ${post.description}`)
      );
      filtered = matches;
    }

    renderRssNewsList(
      realEstateNewsEl,
      filtered,
      RSS_FEEDS.saRealEstate,
      fetchSouthAfricaRealEstate,
      activeSaFilter !== 'all' && !filtered.length ? 'No saved property reports match this region. Choose All SA Property for more reports.' : undefined
    );
  }

  function applyPropertySnapshot(snapshot, live = false) {
    const safe = normalizePropertySnapshot(snapshot);
    if (!safe) return;
    propertySnapshot = safe;
    saPropertyPosts = safe.items.map(item => ({
      title: item.title, description: item.excerpt, pubDate: item.publishedDate,
      link: item.sourceUrl, thumbnail: item.thumbnailUrl, sourceName: item.sourceName,
    }));
    renderSaPropertyNews();
    if (realEstateSnapshotMeta) {
      const stamp = new Date(safe.retrievedAt).toLocaleString('en-ZA', { timeZone: 'Africa/Johannesburg', day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
      const latest = new Date(safe.items[0].publishedDate).toLocaleDateString('en-ZA', {timeZone:'Africa/Johannesburg', day:'numeric', month:'short', year:'numeric'});
      realEstateSnapshotMeta.textContent = 'Latest story: ' + latest + ' · Feed checked ' + stamp + ' SAST · Every 8 hours';

    }
  }

  function addPropertyHeroPicks() {
    if (typeof window.nefAddDynamicHeroSlides !== 'function') return;
    const picks = saPropertyPosts.filter(p => p.title && p.thumbnail).slice(0, 3).map(p => ({
      href: '#markets', img: p.thumbnail, imgPosition: 'center', alt: p.title,
      label: 'SA PROPERTY & BUSINESS', category: 'SOUTH AFRICA · REAL ESTATE',
      title: p.title, desc: p.description || 'Read the source report.', cta: 'Read Property Brief',
      ariaLabel: 'Read South Africa property update: ' + p.title,
      readerArticle: {
        dot: 'RE', category: 'SOUTH AFRICA · REAL ESTATE & BUSINESS', title: p.title,
        img: p.thumbnail, alt: p.title, paragraphs: [p.description || p.title, 'Published by ' + p.sourceName + '.'],
        source: 'Source: ' + p.sourceName, externalUrl: httpsUrl(p.link),
        externalLabel: 'Read full report on ' + p.sourceName + ' ↗',
      },
    }));
    window.nefAddDynamicHeroSlides(picks);
  }

  async function fetchSouthAfricaRealEstate() {
    if (propertyRefreshPromise) return propertyRefreshPromise;
    propertyRefreshPromise = (async () => {
      let cached = null;
      try { cached = JSON.parse(localStorage.getItem(PROPERTY_CACHE_KEY) || 'null'); } catch {}
      const initial = choosePropertySnapshot([cached, propertySnapshot]);
      if (initial) applyPropertySnapshot(initial);
      const savedRequest = getFeedJson(PROPERTY_SNAPSHOT_PATH, { timeout: 4000, cache: 'no-cache' }).then(raw => {
        const saved = normalizePropertySnapshot(raw);
        if (saved) {
          saved.items = normalizePropertyItems([...saved.items, ...(propertySnapshot?.items || [])]);
          try { localStorage.setItem(PROPERTY_CACHE_KEY, JSON.stringify(saved)); } catch {}
        }
        if (saved) applyPropertySnapshot(saved);
        return saved;
      });
      const liveRequest = getFeedJson(RSS_FEEDS.saRealEstate.url, { timeout: 6500, cache: 'no-cache' }).then(propertyFromWp);
      const [, live] = await Promise.allSettled([savedRequest, liveRequest]);
      if (live.status === 'fulfilled' && live.value.length &&
          (!propertySnapshot || live.value[0].publishedDate > propertySnapshot.items[0].publishedDate)) {
        const merged = normalizePropertyItems([...live.value, ...(propertySnapshot?.items || [])]);
        const fresh = { retrievedAt: new Date().toISOString(), items: merged };
        applyPropertySnapshot(fresh, true);
        try { localStorage.setItem(PROPERTY_CACHE_KEY, JSON.stringify(fresh)); } catch {}
      } else if (!propertySnapshot) {
        // Never erase build-time cards merely because a network request failed.
        if (realEstateSnapshotMeta) realEstateSnapshotMeta.textContent += ' · Live source unavailable.';
       } else if (realEstateSnapshotMeta && propertySnapshotStatus(propertySnapshot) === 'stale') {
        realEstateSnapshotMeta.textContent += ' · Showing saved reports.';
      }
      addPropertyHeroPicks();
    })().finally(() => { propertyRefreshPromise = null; });
    return propertyRefreshPromise;
  }

  async function loadNewsFeedsSequentially() {
    if (isLoadingNews) return;
    isLoadingNews = true;
    try {
      await Promise.allSettled([
        fetchSingleFeed(RSS_FEEDS.markets, globalNewsEl, () =>
          fetchSingleFeed(RSS_FEEDS.markets, globalNewsEl, loadNewsFeedsSequentially)
        ),
        fetchSouthAfricaRealEstate(),
      ]);
    } finally {
      isLoadingNews = false;
    }
  }

  currButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
      const nextCurr = btn.dataset.currency;
      if (!nextCurr || nextCurr === quoteCurrency) return;
      quoteCurrency = nextCurr;
      currButtons.forEach((b) => {
        const isActive = b === btn;
        b.classList.toggle('active', isActive);
        b.setAttribute('aria-pressed', String(isActive));
      });
      renderQuoteCards();
    });
  });

  saPropTabs.forEach((tab) => {
    tab.addEventListener('click', () => {
      const filterKey = tab.dataset.saFilter || 'all';
      if (filterKey === activeSaFilter) return;
      activeSaFilter = filterKey;
      saPropTabs.forEach((t) => {
        const isActive = t === tab;
        t.classList.toggle('active', isActive);
        t.setAttribute('aria-pressed', String(isActive));
      });
      if (saPropertyPosts.length) renderSaPropertyNews();
    });
  });

  reFormEl?.addEventListener('submit', (e) => {
    e.preventDefault();
    renderPropertyConverter();
  });
  reAmountEl?.addEventListener('input', renderPropertyConverter);
  reCurrencyEl?.addEventListener('change', renderPropertyConverter);
  reBondRateEl?.addEventListener('change', renderPropertyConverter);

  refreshBtn?.addEventListener('click', () => {
    loadMarketData();
    refreshMarketNews(true).catch(()=>{});
  });

  const marketSection=document.getElementById('markets');
  startVisibleRefresh(refreshMarkets,5*60*1000,{target:marketSection,margin:navigator.connection?.saveData?300:1250});
  const refreshMarketNews=createRefreshGate(loadNewsFeedsSequentially,{intervalMs:15*60*1000});
  startVisibleRefresh(refreshMarketNews,15*60*1000,{target:marketSection,margin:navigator.connection?.saveData?300:1250});
})();

// Latest South Africa News Slides (#saNewsSlidesCard) & Advertising Slide Board (#adSlideBoardCard)
(() => {
  const saCard = document.getElementById('saNewsSlidesCard');
  const adCard = document.getElementById('adSlideBoardCard');

  function cleanPlainText(rawHtml, maxLen = 220) {
    if (!rawHtml) return '';
    try {
      const parsed = new DOMParser().parseFromString(String(rawHtml), 'text/html');
      const text = (parsed.body?.textContent || '').replace(/\s+/g, ' ').trim();
      return text.length > maxLen ? `${text.slice(0, maxLen - 1).trim()}…` : text;
    } catch {
      return String(rawHtml).replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, maxLen);
    }
  }

  function formatSlideTime(dateStr) {
    if (!dateStr) return 'Latest SA';
    const d = new Date(dateStr);
    if (Number.isNaN(d.getTime())) return 'Latest SA';
    const diffMin = Math.max(1, Math.round((Date.now() - d.getTime()) / 60000));
    if (diffMin < 60) return `${diffMin}m ago`;
    const diffHr = Math.round(diffMin / 60);
    if (diffHr < 24) return `${diffHr}h ago`;
    return d.toLocaleDateString('en-ZA', { day: 'numeric', month: 'short' });
  }

  // 1. Live Latest South Africa News Slides Controller
  if (saCard) {
    const imgEl = document.getElementById('saNewsSlideImg');
    const countEl = document.getElementById('saNewsSlideCount');
    const prevBtn = document.getElementById('saNewsSlidePrev');
    const nextBtn = document.getElementById('saNewsSlideNext');
    const dotsEl = document.getElementById('saNewsSlideDots');
    const mediaBtn = document.getElementById('saNewsSlideMediaBtn');
    const bodyEl = document.getElementById('saNewsSlideBody');
    const dotEl = document.getElementById('saNewsSlideDot');
    const catEl = document.getElementById('saNewsSlideCat');
    const titleEl = document.getElementById('saNewsSlideTitle');
    const descEl = document.getElementById('saNewsSlideDesc');
    const readBtn = document.getElementById('saNewsSlideReadBtn');
    const timeEl = document.getElementById('saNewsSlideTime');

    const FALLBACK_IMG = partnerDeskImg;
    let saSlides = [];
    let activeIdx = 0;
    let timerId = null;
    let isPaused = false;

    const SA_FALLBACK_SLIDES = [
      {
        title: 'South Africa National News Desk: Live Updates Across All Nine Provinces',
        description:
          'Follow breaking governance, economy, municipal service delivery, and parliamentary developments across South Africa.',
        img: FALLBACK_IMG,
        sourceName: 'NEF123123 SA Desk',
        dot: 'ZA',
        category: 'SOUTH AFRICA LIVE | NATIONAL',
        pubDate: '',
        link: 'https://www.citizen.co.za/news/south-africa/',
      },
    ];

    function buildDots() {
      if (!dotsEl) return;
      dotsEl.textContent = '';
      saSlides.forEach((slide, idx) => {
        const dot = document.createElement('button');
        dot.type = 'button';
        dot.className = `msn-mini-dot${idx === activeIdx ? ' active' : ''}`;
        dot.setAttribute('aria-controls', 'saNewsSlideImg saNewsSlideBody');
        dot.setAttribute('aria-pressed', String(idx === activeIdx));
        dot.setAttribute('aria-label', `Show South Africa news slide ${idx + 1}: ${slide.title}`);
        dot.addEventListener('click', (e) => {
          e.stopPropagation();
          renderSlide(idx);
          restartTimer();
        });
        dotsEl.appendChild(dot);
      });
    }

    function renderSlide(idx) {
      if (!saSlides.length) return;
      activeIdx = ((idx % saSlides.length) + saSlides.length) % saSlides.length;
      const slide = saSlides[activeIdx];

      if (imgEl) {
        imgEl.setAttribute('referrerpolicy', 'no-referrer');
        imgEl.onerror = () => {
          if (imgEl.getAttribute('src') !== FALLBACK_IMG) {
            imgEl.setAttribute('src', FALLBACK_IMG);
          }
        };
        imgEl.setAttribute('src', slide.img || FALLBACK_IMG);
        imgEl.setAttribute('alt', slide.title);
      }
      if (countEl) countEl.textContent = `${activeIdx + 1} / ${saSlides.length}`;
      if (dotEl) dotEl.textContent = slide.dot || 'ZA';
      if (catEl) catEl.textContent = slide.pubDate ? newsCaption(slide) : slide.category;
      if (titleEl) titleEl.textContent = slide.title;
      if (descEl) descEl.textContent = slide.description;
      if (timeEl) timeEl.textContent = (slide.category?.includes('SAVED NEWS') ? 'Saved · ' : '') + formatSlideTime(slide.pubDate);
      if (mediaBtn) mediaBtn.setAttribute('aria-label', `Read full story: ${slide.title}`);
      if (readBtn) readBtn.setAttribute('aria-label', `Read Full Story: ${slide.title}`);

      if (dotsEl) {
        Array.from(dotsEl.children).forEach((dot, i) => {
          dot.classList.toggle('active', i === activeIdx);
          dot.setAttribute('aria-pressed', String(i === activeIdx));
        });
      }
    }

    function openActiveSaSlide(triggerEl) {
      const slide = saSlides[activeIdx];
      if (!slide || typeof openArticleReader !== 'function') return;
      openArticleReader(
        {
          reportUrl: slide.reportUrl,
          dot: slide.dot || 'ZA',
          category: slide.pubDate ? newsCaption(slide) : slide.category,
          title: slide.title,
          img: slide.img || FALLBACK_IMG,
          alt: slide.title,
          paragraphs: [
            slide.description,
            `Published by ${slide.sourceName}. Click the source link below to read the full report directly from the publisher.`,
          ],
          source: `Source: ${slide.sourceName} · South Africa Live News Slides · `,
          externalUrl: slide.link && /^https:\/\//i.test(slide.link) ? slide.link : undefined,
          externalLabel: `Read full report on ${slide.sourceName} ↗`,
        },
        triggerEl
      );
    }

    function restartTimer() {
      if (timerId) window.clearInterval(timerId);
      if (saSlides.length <= 1) return;
      timerId = window.setInterval(() => {
        if (!isPaused && !document.hidden && !prefersReducedMotion()) {
          if (!isElementInViewport(saCard)) return;
          renderSlide(activeIdx + 1);
        }
      }, 6000);
    }

    prevBtn?.addEventListener('click', (e) => {
      e.stopPropagation();
      renderSlide(activeIdx - 1);
      restartTimer();
    });
    nextBtn?.addEventListener('click', (e) => {
      e.stopPropagation();
      renderSlide(activeIdx + 1);
      restartTimer();
    });
    bindSwipeNavigation(mediaBtn, () => prevBtn?.click(), () => nextBtn?.click());
    mediaBtn?.addEventListener('click', () => openActiveSaSlide(mediaBtn));
    readBtn?.addEventListener('click', (e) => {
      e.stopPropagation();
      openActiveSaSlide(readBtn);
    });
    bodyEl?.addEventListener('click', () => openActiveSaSlide(readBtn || mediaBtn));

    saCard.addEventListener('mouseenter', () => {
      isPaused = true;
    });
    saCard.addEventListener('mouseleave', () => {
      isPaused = false;
    });
    saCard.addEventListener('focusin', () => {
      isPaused = true;
    });
    saCard.addEventListener('focusout', () => {
      isPaused = false;
    });

    async function loadSouthAfricaNewsSlides() {
      const citizenUrl =
        'https://api.rss2json.com/v1/api.json?rss_url=https%3A%2F%2Fwww.citizen.co.za%2Fnews%2Fsouth-africa%2Ffeed%2F';
      const businessTechUrl =
        'https://businesstech.co.za/news/wp-json/wp/v2/posts?per_page=6&_embed=1';

      const [citizenRes, btRes] = await Promise.allSettled([
        getFeedJson(citizenUrl, { timeout: 6500 }),
        getFeedJson(businessTechUrl, { timeout: 6500 }),
      ]);

      const citizenItems =
        citizenRes.status === 'fulfilled' && Array.isArray(citizenRes.value?.items)
          ? citizenRes.value.items.map((item) => ({
              title: cleanPlainText(item.title, 140),
              description:
                cleanPlainText(item.description || item.content, 200) ||
                'Read the latest South African news coverage from The Citizen.',
              img: item.enclosure?.link || item.thumbnail || '',
              sourceName: 'The Citizen SA',
              dot: 'CT',
              category: 'SOUTH AFRICA | THE CITIZEN',
              pubDate: item.pubDate?.replace(/^(\d{4}-\d{2}-\d{2}) (\d{2}:\d{2}:\d{2})$/, '$1T$2Z') || '',
              link: item.link || '',
            }))
          : [];

      const btItems =
        btRes.status === 'fulfilled' && Array.isArray(btRes.value)
          ? btRes.value.map((post) => ({
              title: cleanPlainText(post.title?.rendered, 140),
              description:
                cleanPlainText(post.excerpt?.rendered, 200) ||
                'Latest South African economy, business, and national news from BusinessTech.',
              img: post._embedded?.['wp:featuredmedia']?.[0]?.source_url || '',
              sourceName: 'BusinessTech SA',
              dot: 'BT',
              category: 'SOUTH AFRICA | BUSINESSTECH',
              pubDate: wpDate(post),
              link: post.link || '',
            }))
          : [];

      updateNationalSlides([...citizenItems,...btItems]);
    }

    let nationalReports = [];
    function applyNationalSlides() {
      if (saSlides.length && (saCard.contains(document.activeElement) || (matchMedia('(hover: hover)').matches && saCard.matches(':hover')))) return;
      const selected = nationalReports.length ? nationalReports : SA_FALLBACK_SLIDES;
      if (JSON.stringify(selected) === JSON.stringify(saSlides)) {
        const current = saSlides[activeIdx];
        if (current?.pubDate && catEl) catEl.textContent = newsCaption(current);
        return;
      }
      const keepPosition = selected[0].link === saSlides[0]?.link;
      const index = keepPosition ? selected.findIndex(s=>s.link===saSlides[activeIdx]?.link) : 0;
      saSlides = selected;
      activeIdx = Math.max(0,index);
      buildDots();
      renderSlide(activeIdx);
      restartTimer();
    }
    updateNationalSlides = incoming => {
      nationalReports = rankNewsSlides([...incoming,...nationalReports]);
      applyNationalSlides();
    };
    saCard.addEventListener('mouseleave', applyNationalSlides);
    saCard.addEventListener('focusout', ()=>queueMicrotask(applyNationalSlides));
    if (mediaBtn?.dataset.publishedAt) {
      updateNationalSlides([{
        title:titleEl.textContent, description:descEl.textContent, img:imgEl.getAttribute('src'),
        sourceName:mediaBtn.dataset.publisher, pubDate:mediaBtn.dataset.publishedAt,
        link:mediaBtn.dataset.sourceUrl, priority:mediaBtn.dataset.priority, dot:'ZA',
        category:'SOUTH AFRICA | SAVED NEWS'
      }]);
    }
    loadSouthAfricaNewsSlides().catch(()=>{ /* Keep the published wire edition. */ });
  }

  // 2. Advertising Slide Board Controller
  if (adCard) {
    const mediaLinkEl = document.getElementById('adSlideMediaLink');
    const imgEl = document.getElementById('adSlideImg');
    const badgeEl = document.getElementById('adSlideBadge');
    const countEl = document.getElementById('adSlideCount');
    const prevBtn = document.getElementById('adSlidePrev');
    const nextBtn = document.getElementById('adSlideNext');
    const dotsEl = document.getElementById('adSlideDots');
    const dotEl = document.getElementById('adSlideDot');
    const brandEl = document.getElementById('adSlideBrand');
    const titleLinkEl = document.getElementById('adSlideTitleLink');
    const descEl = document.getElementById('adSlideDesc');
    const priceEl = document.getElementById('adSlidePrice');
    const ctaLinkEl = document.getElementById('adSlideCtaLink');

    const advertiseHereSlide = {
      badge: 'ADVERTISE HERE',
      dot: 'SA',
      brand: 'NEF123123 | BRAND PLACEMENTS',
      title: 'Advertise Your Brand on NEF123123',
      description:
        'Reach engaged South African news readers on our front-page slide board and partner showcase.',
      img: partnerDeskImg,
      alt: 'Advertise on NEF123123 South Africa news portal',
      href: '/contact',
      external: false,
      priceFallback: 'Partner Desk Open',
      ctaLabel: 'Book Ad Space →',
    };

    let adSlides = [
      {
        badge: 'AD SLIDE BOARD',
        dot: 'AD',
        brand: 'SPONSORED | AMAZON TRENDING NOW',
        title: 'Amazon Trending Now Picks',
        description:
          'Curated trending deals, home essentials, electronics, and popular picks from Amazon.',
        img: 'https://m.media-amazon.com/images/G/01/Associates/Marketing/TrendingNow/Onsite_Fallback_Banner_DT_2880x738_1.png',
        alt: 'Amazon Trending Now featured products on NEF123123',
        href: 'https://link.amazon/B0fHX002w',
        external: true,
        priceFallback: 'Trending Now · Amazon',
        ctaLabel: 'Explore Picks ↗',
      },
      {
        badge: 'AD SLIDE BOARD',
        dot: 'AD',
        brand: 'SPONSORED | AMAZON AFFILIATE',
        title: 'Fisoew Wide-Leg Baggy Cotton Pants',
        description:
          'Soft drawstring elastic-waist barrel trousers with deep pockets for everyday streetwear and travel.',
        img: 'https://m.media-amazon.com/images/I/61Or9fvOdNL._AC_UL640_QL65_.jpg',
        alt: 'Fisoew Wide-Leg Baggy Cotton Pants promotional slide',
        href: 'https://www.amazon.com/dp/B0GLFLN11K?tag=nef123123-20&linkCode=sl2&language=en_US&ref_=as_li_ss_tl',
        external: true,
        priceFallback: 'Trending · Streetwear',
        ctaLabel: 'View Pick ↗',
      },
      {
        badge: 'AD SLIDE BOARD',
        dot: 'AD',
        brand: 'SPONSORED | AMAZON AFFILIATE',
        title: 'PRETTYGARDEN 2-Piece Sweater & Skirt Set',
        description:
          'Matching long-sleeve crewneck knit pullover and high-waist A-line mini skirt.',
        img: 'https://m.media-amazon.com/images/I/813kmndibVL._AC_UL640_QL65_.jpg',
        alt: 'PRETTYGARDEN 2-Piece Sweater and Mini Skirt Set promotional slide',
        href: 'https://www.amazon.com/dp/B0H4GDT2WP?tag=nef123123-20&linkCode=sl2&language=en_US&ref_=as_li_ss_tl',
        external: true,
        priceFallback: 'Trending · Apparel',
        ctaLabel: 'View Pick ↗',
      },
      {
        badge: 'AD SLIDE BOARD',
        dot: 'AD',
        brand: 'SPONSORED | AMAZON AFFILIATE',
        title: 'Tankaneo Oversized Denim Jacket',
        description:
          'Relaxed loose-fit boyfriend jean coat with stand collar and classic zip-and-snap front.',
        img: 'https://m.media-amazon.com/images/I/71qlba5VgnL._AC_UL640_QL65_.jpg',
        alt: 'Tankaneo Oversized Denim Boyfriend Jacket promotional slide',
        href: 'https://www.amazon.com/dp/B0H9S464NJ?tag=nef123123-20&linkCode=sl2&language=en_US&ref_=as_li_ss_tl',
        external: true,
        priceFallback: 'Trending · Outerwear',
        ctaLabel: 'View Pick ↗',
      },
      {
        badge: 'AD SLIDE BOARD',
        dot: 'AD',
        brand: 'SPONSORED | AMAZON AFFILIATE',
        title: '4-Pack 18" Velvet Christmas Stockings',
        description:
          'Oversized velvet holiday stockings with reinforced hanging loops for festive mantel and gift decor.',
        img: 'https://m.media-amazon.com/images/I/81ds5hg9AeL._AC_UL640_QL65_.jpg',
        alt: '4-Pack 18-Inch Velvet Christmas Stockings promotional slide',
        href: 'https://www.amazon.com/dp/B0H4ZN1RGG?tag=nef123123-20&linkCode=sl2&language=en_US&ref_=as_li_ss_tl',
        external: true,
        priceFallback: 'Trending · Holiday',
        ctaLabel: 'View Pick ↗',
      },
      advertiseHereSlide,
    ];

    // Start with the published product already visible in the generated homepage.
    // Do not swap it for an unrelated fallback banner while the saved feed loads.
    const publishedHref = titleLinkEl?.getAttribute('href');
    const publishedImage = imgEl?.getAttribute('src');
    const publishedTitle = titleLinkEl?.textContent.trim();
    if (publishedImage && publishedTitle && (httpsUrl(publishedHref) || publishedHref === '/contact')) {
      adSlides.unshift({
        badge: badgeEl?.textContent || 'AD SLIDE BOARD',
        dot: dotEl?.textContent || 'AD',
        brand: brandEl?.textContent || 'SPONSORED',
        title: publishedTitle,
        description: descEl?.textContent || '',
        img: publishedImage,
        alt: imgEl?.getAttribute('alt') || publishedTitle,
        href: publishedHref,
        external: /^https:\/\//i.test(publishedHref),
        priceFallback: priceEl?.textContent || 'Partner pick',
        ctaLabel: ctaLinkEl?.textContent || 'View Deal ↗',
      });
    }
    let adIdx = 0;
    let adEditionSignature = '';
    let adTimer = null;
    let adPaused = false;

    function applyLinkAttrs(anchorEl, slide) {
      if (!anchorEl) return;
      anchorEl.setAttribute('href', safeStoryLink(slide.href));
      if (slide.external) {
        anchorEl.setAttribute('target', '_blank');
        anchorEl.setAttribute('rel', 'noopener noreferrer sponsored');
      } else {
        anchorEl.removeAttribute('target');
        anchorEl.removeAttribute('rel');
      }
    }

    function buildAdDots() {
      if (!dotsEl) return;
      dotsEl.textContent = '';
      adSlides.forEach((slide, idx) => {
        const dot = document.createElement('button');
        dot.type = 'button';
        dot.className = `msn-mini-dot${idx === adIdx ? ' active' : ''}`;
        dot.setAttribute('aria-controls', 'adSlideImg adSlideTitleLink');
        dot.setAttribute('aria-pressed', String(idx === adIdx));
        dot.setAttribute('aria-label', `Show advertising slide ${idx + 1}: ${slide.title}`);
        dot.addEventListener('click', (e) => {
          e.stopPropagation();
          renderAdSlide(idx);
          restartAdTimer();
        });
        dotsEl.appendChild(dot);
      });
    }

    function renderAdSlide(idx) {
      adIdx = ((idx % adSlides.length) + adSlides.length) % adSlides.length;
      const slide = adSlides[adIdx];

      applyLinkAttrs(mediaLinkEl, slide);
      applyLinkAttrs(titleLinkEl, slide);
      applyLinkAttrs(ctaLinkEl, slide);

      if (mediaLinkEl) mediaLinkEl.setAttribute('aria-label', `${slide.title} — ${slide.ctaLabel}`);
      setAdImage(imgEl,slide.img,slide.alt,slide.sceneUrl);
      if (badgeEl) badgeEl.textContent = slide.badge;
      if (countEl) countEl.textContent = `${adIdx + 1} / ${adSlides.length}`;
      if (dotEl) dotEl.textContent = slide.dot;
      if (brandEl) brandEl.textContent = slide.brand;
      if (titleLinkEl) titleLinkEl.textContent = slide.title;
      if (descEl) descEl.textContent = slide.description;
      updateOfferView(priceEl,document.getElementById('adSlideDiscount'),document.getElementById('adSlidePriceChecked'),slide.offer,slide.priceFallback||'Check current price & deals');
      if (ctaLinkEl) ctaLinkEl.textContent = slide.ctaLabel;

      if (dotsEl) {
        Array.from(dotsEl.children).forEach((dot, i) => {
          dot.classList.toggle('active', i === adIdx);
          dot.setAttribute('aria-pressed', String(i === adIdx));
        });
      }
    }

    function restartAdTimer() {
      if (adTimer) window.clearInterval(adTimer);
      adTimer = window.setInterval(() => {
        if (!adPaused && !document.hidden && !prefersReducedMotion()) {
          if (!isElementInViewport(adCard)) return;
          renderAdSlide(adIdx + 1);
        }
      }, 5500);
    }

    window.nefUpdateAdSlideBoard = function (items) {
      const safeItems=normalizeAffiliateProducts(items,5);
      if(!safeItems.length)return;
      const signature=JSON.stringify(safeItems);
      if(signature===adEditionSignature)return;
      const currentHref=adEditionSignature?adSlides[adIdx]?.href:null;
      const dynamicSlides=safeItems.map(item=>({
        badge:'SPONSORED · AFFILIATE',dot:'AD',brand:'SPONSORED | AMAZON AFFILIATE',
        title:item.title,description:item.description,img:item.imageUrl,alt:item.imageAlt,sceneUrl:item.sceneUrl,
        href:item.url,external:true,offer:item.offer,priceFallback:'Check current price & deals',ctaLabel:'View on Amazon ↗',
      }));
      adEditionSignature=signature;
      adSlides=[...dynamicSlides,advertiseHereSlide];
      adIdx=Math.max(0,adSlides.findIndex(slide=>slide.href===currentHref));
      buildAdDots();
      renderAdSlide(adIdx);
      restartAdTimer();
    };

    prevBtn?.addEventListener('click', (e) => {
      e.stopPropagation();
      renderAdSlide(adIdx - 1);
      restartAdTimer();
    });
    nextBtn?.addEventListener('click', (e) => {
      e.stopPropagation();
      renderAdSlide(adIdx + 1);
      restartAdTimer();
    });

    bindSwipeNavigation(mediaLinkEl, () => prevBtn?.click(), () => nextBtn?.click());
    adCard.addEventListener('mouseenter', () => {
      adPaused = true;
    });
    adCard.addEventListener('mouseleave', () => {
      adPaused = false;
    });
    adCard.addEventListener('focusin', () => {
      adPaused = true;
    });
    adCard.addEventListener('focusout', () => {
      adPaused = false;
    });

    buildAdDots();
    renderAdSlide(0);
    restartAdTimer();
  }
})();

// Live Trending Amazon Products Updater (#news-ads blocks + #adSlideBoardCard from https://link.amazon/B0fHX002w)
(() => {
  const adsGrid =
    document.getElementById('liveTrendingAdsGrid') ||
    document.querySelector('#news-ads .affiliate-ad-grid');

  function applyLiveTrendingItemsToAdsGrid(items) {
    if (!adsGrid || !Array.isArray(items) || items.length === 0) return;
    const cards = Array.from(adsGrid.querySelectorAll('a.affiliate-ad-card'));
    // A partial edition must not mix mismatched old and new products.
    if(items.length<cards.length)return;
    const limit=cards.length;
    for (let i = 0; i < limit; i += 1) {
      const card = cards[i];
      const item = items[i];
      if (
        !item ||
        !/^https:\/\//i.test(item.url || '') ||
        !/^https:\/\//i.test(item.imageUrl || '') ||
        !item.title
      ) {
        continue;
      }

      card.setAttribute('href', item.url);
      card.setAttribute('title', item.fullTitle || item.title);
      card.setAttribute('aria-label', item.label);
      card.dataset.market = item.market;
      card.setAttribute('target', '_blank');
      card.setAttribute('rel', 'noopener noreferrer sponsored');
      if (item.asin) {
        card.setAttribute('data-live-ad-asin', item.asin);
      }

      const img = card.querySelector('.ad-thumb img');
      setAdImage(img,item.imageUrl,item.imageAlt||item.title,item.sceneUrl);

      const badge = card.querySelector('.ad-brand-badge');
      if (badge) {
        badge.textContent = item.badge;
      }

      const titleEl = card.querySelector('h4');
      if (titleEl) {
        titleEl.textContent = item.title;
      }

      const descEl = card.querySelector('p');
      if (descEl) {
        descEl.textContent = item.description || item.fullTitle || item.title;
      }

      updateOfferView(card.querySelector('.ad-offer-price'),card.querySelector('.ad-offer-discount'),card.querySelector('.ad-offer-checked'),item.offer,item.fallback);

      const ctaEl = card.querySelector('.ad-cta');
      if (ctaEl && ctaEl.textContent.trim() !== 'View on Amazon →') {
        ctaEl.textContent = '';
        ctaEl.appendChild(document.createTextNode('View on Amazon '));
        const arrow = document.createElement('b');
        arrow.textContent = '→';
        ctaEl.appendChild(arrow);
      }
    }
  }

  function fetchLiveAdsSnapshot() {
    return loadPublishedSnapshot(getFeedJson, {
      hostname: publishedHost,
      apiPath: '/api/ads/live-trending?limit=20',
      snapshotPath: '/data/live-trending-ads.json',
      allowEmpty: true,
    });
  }

  const adsStatus=document.getElementById('adSnapshotMeta');
  const stores=document.querySelector("#advertise .amazon-stores");
  const adBoard=document.getElementById('adSlideBoardCard');
  let lastAdsLabel=adsStatus?.textContent||'Saved product picks';
  let adsSignature='';
  let lastAdsStamp=Date.parse(adsStatus?.dataset.retrievedAt||'')||0;
  adsGrid?.querySelectorAll('.ad-thumb img').forEach(img=>setAdImage(img,img.getAttribute('src'),img.getAttribute('alt')));
  let savedAds=null, savedOffers=null, displayedSlot=null, deferred=false;
  function showAdEdition(){
    if(document.hidden||!savedAds)return;
    const now=Date.now();
    const items=mergeAffiliateOffers(affiliateEdition(savedAds.items,now),savedOffers,now);
    const gridItems=affiliateGrid(items,now);
    const previews=storePreviews(now);
    const signature=JSON.stringify([items,gridItems,previews]);
    if(signature!==adsSignature){
      // Never replace a destination under a pointer or focused keyboard link.
      const focused=document.activeElement;
      if(stores?.contains(focused)||stores?.matches(":hover")||adsGrid?.contains(focused)||adBoard?.contains(focused)||
        adsGrid?.querySelector('a.affiliate-ad-card:hover')||adBoard?.matches(':hover')){
        deferred=true;
        if(adsStatus)adsStatus.textContent=lastAdsLabel+' · product update deferred while browsing';
        return;
      }
      stores?.querySelectorAll('.market-product').forEach((link,i)=>{
        const item=previews[i];
        if(!item)return;
        link.href=item.url;
        link.setAttribute('aria-label',item.label);
        link.querySelector('.market-title').textContent=item.title;
        setAdImage(link.querySelector('img'),item.imageUrl,'');
      });
      applyLiveTrendingItemsToAdsGrid(gridItems);
      window.nefUpdateAdSlideBoard?.(items);
      adsSignature=signature;
    }
    displayedSlot=affiliateSlot(now);
    deferred=false;
    if(adsStatus&&adsStatus.textContent!==lastAdsLabel)adsStatus.textContent=lastAdsLabel;
  }
  async function updateLiveTrendingAds(){
    const [payload,offers]=await Promise.all([fetchLiveAdsSnapshot(),getFeedJson('/data/affiliate-offers.json').catch(()=>null)]);
    const stamp=Date.parse(payload?.updatedAt||'')||0;
    if(!payload||payload.hasLatestProducts===false||normalizeAffiliateProducts(payload.items).length<7||stamp<lastAdsStamp){
      if(adsStatus)adsStatus.textContent=lastAdsLabel+' · latest list unavailable';
      return;
    }
    savedAds=payload;
    savedOffers=offers;
    lastAdsStamp=stamp;
    if(adsStatus&&stamp)adsStatus.dataset.retrievedAt=new Date(stamp).toISOString();
    lastAdsLabel=affiliateSnapshotLabel(payload);
    showAdEdition();
  }
  // Rotate from the validated catalogue even when a scheduled publish is late.
  function scheduleEdition(){
    const now=Date.now();
    window.setTimeout(()=>{
      showAdEdition();
      scheduleEdition();
    },nextAffiliateChange(now)-now);
  }
  scheduleEdition();
  document.addEventListener('visibilitychange',()=>{
    if(!document.hidden&&(deferred||displayedSlot!==affiliateSlot()))showAdEdition();
  });
  for(const region of [adsGrid,adBoard,stores]){
    const retry=()=>{if(deferred)window.requestAnimationFrame(showAdEdition);};
    region?.addEventListener('focusout',retry);
    region?.addEventListener('pointerout',retry);
  }
  const refreshAds=createRefreshGate(updateLiveTrendingAds,{intervalMs:15*60*1000});
  startVisibleRefresh(refreshAds,15*60*1000);
})();

// Live & Trending News (#latestNewsMsnGrid) — Critical & High Photo News from NEF123123 Intelligence Desk & Breaking News Wire
(() => {
  const panel = document.getElementById('liveTrendingWirePanel');
  const gridEl = document.getElementById('latestNewsMsnGrid');
  if (!gridEl) return;

  const badgeEl = document.getElementById('liveWireUpdatedBadge');
  const wireRefreshBtn = document.getElementById('liveWireRefreshBtn');
  let lastWireLabel = '';
  let wireSignature = '';
  let lastSnapshotTime = 0;
  let hasRenderedWire = false;
  const pages = document.getElementById('wirePages');
  const range = document.getElementById('wireRange');
  let currentPage = 0;
  let pageCount = 1;
  let searching = Boolean(searchInput?.value.trim());
  const newsFeatures = [...gridEl.querySelectorAll(':scope > .news-feature')];
  const slidesAnchor = newsFeatures[0] || gridEl.querySelector('.hero-side-stack');
  const deskButtons = panel ? Array.from(panel.querySelectorAll('[data-wire-desk]')) : [];
  const priorityButtons = panel ? Array.from(panel.querySelectorAll('[data-wire-priority]')) : [];

  const INTELLIGENCE_DESK = 'NEF123123 Intelligence Desk';
  const BREAKING_WIRE = 'Breaking News Wire';
  const FALLBACK_NEWS_IMAGE = '/assets/nef-fast-news.webp';

  const CRITICAL_SIGNAL_RE =
    /\b(breaking|urgent|alert|critical|state of disaster|constitutional court|supreme court|impeachment|motion of no confidence|reserve bank|sarb|repo rate|sovereign debt|national grid|loadshedding|load shedding|blackout|water crisis|cholera|hospitalis|outbreak|emergency|presidential address|state security|espionage|spying|declassified|treason|bombshell|commission of inquiry|madlanga|matlanga|corruption|assassination)\b/i;
  const HIGH_SIGNAL_RE =
    /\b(parliament|parliamentary|cabinet|minister|treasury|budget|sars|tax|eskom|transnet|prasa|municipality|municipal|coalition|mayor|metro|tshwane|johannesburg|cape town|durban|ethekwini|gauteng|kwazulu-natal|eastern cape|limpopo|mpumalanga|free state|northern cape|north west|western cape|eff|anc|mk party|da\b|gnu|sadc|afcfta|brics|african union|high court|magistrate|court|ruling|judgment|tariff|inflation|cpi|gdp|unemployment|strike|protest|mining|beneficiation|supply chain|stokvel|bill\b|legislation|insourcing|energy|water|lenacapavir|hiv)\b/i;
  const NON_PRIORITY_RE =
    /\b(horoscope|lottery|powerball|lotto results|celebrity|gossip|recipe|review:|black friday deal|gift guide|fashion week|tv guide)\b/i;

  let allItems = [];
  let activeDesk = 'all';
  let activePriority = 'all';

  function isVerifiedWirePhoto(candidate) {
    const trimmed = String(candidate || '').trim();
    if (!trimmed) return false;
    if (/\/favicon(?:-96x96)?\.(?:png|ico)(?:\?.*)?$/i.test(trimmed)) return false;
    if (/^\/assets\//i.test(trimmed) || /^\.\/assets\//i.test(trimmed)) return true;
    return /^https:\/\//i.test(trimmed);
  }

  function resolveNewsImageSrc(candidate) {
    const trimmed = String(candidate || '').trim();
    if (trimmed === '/nef123123-social-card.png' || trimmed === OFFICIAL_SITE_ORIGIN+'/nef123123-social-card.png' || !isVerifiedWirePhoto(trimmed)) return FALLBACK_NEWS_IMAGE;
    if (trimmed.startsWith(`${OFFICIAL_SITE_ORIGIN}/`)) {
      return trimmed.slice(OFFICIAL_SITE_ORIGIN.length);
    }
    return trimmed;
  }

  function classifyPriority(item) {
    const raw = String(item?.priority || '').trim().toLowerCase();
    if (raw === 'critical' || raw === 'high' || raw === 'medium' || raw === 'low') {
      return raw;
    }
    const safeCategory = String(item?.category || '')
      .replace(/breaking\s*news\s*wire/gi, ' ')
      .replace(/nef123123\s*intelligence\s*desk/gi, ' ');
    const text = `${safeCategory} ${item?.title || ''} ${item?.summary || ''}`;
    if (NON_PRIORITY_RE.test(text)) return 'low';
    if (CRITICAL_SIGNAL_RE.test(text)) return 'critical';
    if (HIGH_SIGNAL_RE.test(text)) return 'high';
    return 'medium';
  }

  function formatDisplayDate(iso) {
    const d = new Date(iso || '');
    if (Number.isNaN(d.getTime())) return 'Daily Wire';
    return d.toLocaleDateString('en-ZA', {
      timeZone:'Africa/Johannesburg', day: '2-digit',
      month: 'short',
      year: 'numeric',
    });
  }

  function cleanPlainText(raw, maxLen = 200) {
    const str = String(raw || '')
      .replace(/<[^>]*>/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    return str.length > maxLen ? `${str.slice(0, maxLen - 1).trim()}…` : str;
  }

  function normalizeSafeUrl(rawUrl) {
    const trimmed = String(rawUrl || '').trim();
    if (!trimmed) return null;
    if (trimmed.startsWith('/news/')) return `${OFFICIAL_SITE_ORIGIN}${trimmed}`;
    try {
      const parsed = new URL(trimmed, OFFICIAL_SITE_ORIGIN);
      if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;
      return httpsUrl(parsed.href) || null;
    } catch {
      return null;
    }
  }

  function buildCatalogIntelligenceItems() {
    return Object.values(articleCatalog)
      .filter((entry) => entry && entry.slug && entry.title)
      .map((entry) => {
        const priority = classifyPriority({
          title: entry.title,
          summary: entry.metaDescription || (entry.paragraphs && entry.paragraphs[0]) || '',
          category: entry.category,
        });
        return {
          id: `desk:${entry.slug}`,
          slug: entry.slug,
          title: entry.title,
          summary: entry.metaDescription || (entry.paragraphs && entry.paragraphs[0]) || '',
          paragraphs: Array.isArray(entry.paragraphs) ? entry.paragraphs : [],
          url: `${OFFICIAL_SITE_ORIGIN}/news/${entry.slug}`,
          externalUrl: entry.externalUrl,
          isInternalArticle: true,
          publishedAt: entry.publishedDate || '',
          imageUrl: resolveNewsImageSrc(entry.img),
          category: entry.category || 'NEF123123 NEWS',
          desk: INTELLIGENCE_DESK,
          publisherName: entry.source || INTELLIGENCE_DESK,
          priority,
          trendingScore: priority === 'critical' ? 1100 : 600,
        };
      })
      .filter((item) => item.priority === 'critical' || item.priority === 'high');
  }

  async function fetchBrowserWireFallback() {
    const citizenUrl =
      'https://api.rss2json.com/v1/api.json?rss_url=https%3A%2F%2Fwww.citizen.co.za%2Fnews%2Fsouth-africa%2Ffeed%2F';
    const dmUrl =
      'https://api.rss2json.com/v1/api.json?rss_url=https%3A%2F%2Fwww.dailymaverick.co.za%2Fdmrss%2F';
    const businessTechUrl =
      'https://businesstech.co.za/news/wp-json/wp/v2/posts?per_page=10&_embed=1';

    const [citizenRes, dmRes, btRes] = await Promise.allSettled([
      getFeedJson(citizenUrl),
      getFeedJson(dmUrl),
      getFeedJson(businessTechUrl),
    ]);

    const items = [];
    const collectRss2Json = (res, feedKey, publisherName) => {
      if (res.status !== 'fulfilled' || !Array.isArray(res.value?.items)) return;
      for (const entry of res.value.items) {
        if (!entry) continue;
        const publishedAt = validDate(entry.pubDate);
        if (!publishedAt || Date.parse(publishedAt) > Date.now() + 300000) continue;
        const title = cleanPlainText(entry.title, 160);
        const summary = cleanPlainText(entry.description || entry.content, 200);
        const url = normalizeSafeUrl(entry.link);
        const rawImg = entry.enclosure?.link || entry.thumbnail || '';
        if (!title || !url || !isVerifiedWirePhoto(rawImg)) continue;
        const priority = classifyPriority({ title, summary, category: 'BREAKING NEWS WIRE' });
        if (priority !== 'critical' && priority !== 'high') continue;
        items.push({
          id: `wire:${feedKey}:${url}`,
          slug: null,
          title,
          summary: summary || `Live breaking news report from ${publisherName}.`,
          paragraphs: [summary || `Live breaking news report from ${publisherName}.`],
          url,
          externalUrl: url,
          isInternalArticle: false,
          publishedAt,
          imageUrl: rawImg,
          category: 'BREAKING NEWS WIRE | SOUTH AFRICA',
          desk: BREAKING_WIRE,
          publisherName,
          priority,
          trendingScore: priority === 'critical' ? 1080 : 580,
        });
      }
    };

    collectRss2Json(citizenRes, 'citizen', 'The Citizen Wire');
    collectRss2Json(dmRes, 'dailymaverick', 'Daily Maverick Wire');

    if (btRes.status === 'fulfilled' && Array.isArray(btRes.value)) {
      for (const post of btRes.value) {
        if (!post) continue;
        const publishedAt = wpDate(post);
        if (!publishedAt || Date.parse(publishedAt) > Date.now() + 300000) continue;
        const title = cleanPlainText(post.title?.rendered, 160);
        const summary = cleanPlainText(post.excerpt?.rendered, 200);
        const url = normalizeSafeUrl(post.link);
        const mediaUrl = post._embedded?.['wp:featuredmedia']?.[0]?.source_url || '';
        if (!title || !url || !isVerifiedWirePhoto(mediaUrl)) continue;
        const priority = classifyPriority({ title, summary, category: 'BREAKING NEWS WIRE' });
        if (priority !== 'critical' && priority !== 'high') continue;
        items.push({
          id: `wire:bt:${url}`,
          slug: null,
          title,
          summary: summary || 'Live economy and policy report from BusinessTech Wire.',
          paragraphs: [summary || 'Live economy and policy report from BusinessTech Wire.'],
          url,
          externalUrl: url,
          isInternalArticle: false,
          publishedAt,
          imageUrl: mediaUrl,
          category: 'BREAKING NEWS WIRE | ECONOMY & POLICY',
          desk: BREAKING_WIRE,
          publisherName: 'BusinessTech Wire',
          priority,
          trendingScore: priority === 'critical' ? 1070 : 570,
        });
      }
    }
    return items;
  }

  function openWireItem(item, triggerEl) {
    if (!item) return;
    if (item.slug && articleCatalog[item.slug] && typeof openArticleReader === 'function') {
      openArticleReader(articleCatalog[item.slug], triggerEl);
      return;
    }
    const matchingKey = Object.keys(articleCatalog).find(
      (key) => articleCatalog[key]?.slug === item.slug
    );
    if (matchingKey && typeof openArticleReader === 'function') {
      openArticleReader(matchingKey, triggerEl);
      return;
    }
    if (typeof openArticleReader === 'function') {
      openArticleReader(
        {
          slug: item.slug || undefined,
          reportUrl: item.url,
          dot: item.priority === 'critical' ? 'CR' : 'HI',
          category: `${item.priority.toUpperCase()} · ${item.desk.toUpperCase()}`,
          title: item.title,
          img: resolveNewsImageSrc(item.imageUrl),
          alt: item.imageAlt || item.title,
          paragraphs:
            Array.isArray(item.paragraphs) && item.paragraphs.length > 0
              ? item.paragraphs
              : [item.summary],
          source: `Desk: ${item.desk} (${item.publisherName || item.desk}) · `,
          externalUrl:
            item.externalUrl && /^https:\/\//i.test(item.externalUrl)
              ? item.externalUrl
              : item.url && /^https:\/\//i.test(item.url)
                ? item.url
                : undefined,
          externalLabel: item.isInternalArticle
            ? 'Open permanent article page →'
            : `Read source on ${item.publisherName || BREAKING_WIRE} ↗`,
        },
        triggerEl
      );
    }
  }

  function clearRenderedWireCards() {
    Array.from(
      gridEl.querySelectorAll('[data-live-trending-card="true"], .live-wire-empty-card')
    ).forEach((el) => el.remove());
  }

  function insertCardBeforeSlides(el) {
    if (slidesAnchor && slidesAnchor.parentElement === gridEl) {
      gridEl.insertBefore(el, slidesAnchor);
    } else {
      gridEl.appendChild(el);
    }
  }

  const topics = document.getElementById('newsTopics');
  const topicCount = document.getElementById('newsTopicCount');
  const effSource = document.getElementById('effSource');
  const effArchive = document.getElementById('effArchive');
  let topic = 'all';
  function chooseTopic(value) {
    topic = value;
    currentPage = 0;
    for (const btn of topics?.querySelectorAll('button') || []) {
      btn.setAttribute('aria-pressed', String(btn.dataset.topic === value));
    }
  }
  topics?.addEventListener('click', event => {
    const button = event.target.closest('button[data-topic]');
    if (!button || !hasRenderedWire) return;
    chooseTopic(button.dataset.topic);
    renderNewsCardsGrid();
    gridEl.scrollIntoView({block:'start'});
  });

  function renderNewsCardsGrid() {
    if (topics) topics.hidden = !hasRenderedWire || searching;
    if (effSource) effSource.hidden = topic !== 'eff' || searching;
    if (effArchive) effArchive.hidden = allItems.some(item =>
      item.url?.includes('/eff-statement-congratulating-dr-lindiswa-pezisa-on-her-phd'));

    const pool = allItems
      .filter((item) => item.priority === 'critical' || item.priority === 'high')
      .filter((item) => {
        if (activeDesk === 'intelligence') return item.desk === INTELLIGENCE_DESK;
        if (activeDesk === 'wire') return item.desk === BREAKING_WIRE;
        return true;
      })
      .filter((item) => {
        if (activePriority === 'critical') return item.priority === 'critical';
        if (activePriority === 'high') return item.priority === 'high';
        return true;
      });

    const pageSize = LATEST_NEWS_PAGE_SIZE;
    const ordered = searching ? pool : pool.filter(item => matchesNewsTopic(item, topic));
    if (topicCount) topicCount.textContent = topic === 'all' ? '' :
      ordered.length + (ordered.length === 1 ? ' report' : ' reports') + ' in this edition';
    pageCount = Math.max(1, Math.ceil(ordered.length / pageSize));
    currentPage = Math.min(currentPage, pageCount - 1);
    const start = currentPage * pageSize;
    const filtered = searching ? ordered : ordered.slice(start, start + pageSize);
    if (pages) {
      pages.hidden = searching || pageCount === 1;
      if (!pages.hidden) range.textContent = `${start + 1}–${start + filtered.length} of ${ordered.length}`;
    }

    const showFeatures = searching || (currentPage === 0 && (topic === 'all' || topic === 'eff') &&
      activeDesk === 'all' && activePriority === 'all');
    for (const feature of newsFeatures) feature.hidden = !showFeatures;
    clearRenderedWireCards();

    if (filtered.length === 0) {
      if (showFeatures && newsFeatures.length) return;
      const emptyBox = document.createElement('div');
      emptyBox.className = 'live-wire-empty-card';
      emptyBox.textContent =
        'No matching reports in this edition. Select All news to see other headlines.';
      insertCardBeforeSlides(emptyBox);
      return;
    }

    for (const item of filtered) insertCardBeforeSlides(createWireCard(item));
  }

  function createWireCard(item, section = 'liveTrendingCard') {
      const isInternal = Boolean(item.isInternalArticle && item.slug);
      const href = isInternal ? '/news/' + encodeURIComponent(item.slug) : safeStoryLink(item.url, '/news/');
      const prioLabel = item.priority.toUpperCase();
      const deskLabel = item.desk || INTELLIGENCE_DESK;

      const card = document.createElement('article');
      card.className = 'msn-card live-trending-msn-card';
      card.dataset[section] = 'true';
      card.dataset.priority = item.priority;
      card.dataset.desk = deskLabel;
      if (item.slug) card.dataset.slug = item.slug;
      card.dataset.wireId = String(item.id || href);
      card.setAttribute('data-searchable', '');

      // Top photo media box matching .msn-card-media
      const media = document.createElement('div');
      media.className = 'msn-card-media';

      const mediaLink = document.createElement('a');
      mediaLink.className = 'msn-card-media-link';
      mediaLink.href = href;
      mediaLink.setAttribute('aria-label', item.title);
      if (!isInternal && !item.directBrief) {
        mediaLink.target = '_blank';
        mediaLink.rel = 'noopener noreferrer';
      }
      if (!item.directBrief) mediaLink.addEventListener('click', (e) => {
        e.preventDefault();
        openWireItem(item, mediaLink);
      });

      const img = document.createElement('img');
      img.loading = 'lazy';
      img.decoding = 'async';
      img.className = 'msn-card-photo-top';
      img.setAttribute('referrerpolicy', 'no-referrer');
      img.src = resolveNewsImageSrc(item.imageUrl);
      img.alt = item.imageAlt || item.title;
      img.addEventListener('error', () => {
        if (section === 'africaFocus') {
          // Do not illustrate an African report with an unrelated stock photo.
          media.classList.add('focus-photo-unavailable');
          return;
        }
        if (!img.dataset.fallbackApplied) {
          img.dataset.fallbackApplied = '1';
          img.src = FALLBACK_NEWS_IMAGE;
        }
      });

      mediaLink.appendChild(img);
      media.appendChild(mediaLink);

      // Story body matching .msn-card .story-body
      const body = document.createElement('div');
      body.className = 'story-body story-body-clickable';
      // Keep the body semantic; its title and read link are native controls.

      const meta = document.createElement('div');
      meta.className = 'msn-meta';

      const dot = document.createElement('span');
      dot.className = `msn-source-dot${deskLabel === BREAKING_WIRE ? ' is-wire-dot' : ''}`;
      dot.textContent = deskLabel === BREAKING_WIRE ? 'BW' : 'N';

      const catSpan = document.createElement('span');
      catSpan.className = 'category';
      catSpan.textContent = String(item.publisherName || deskLabel).toUpperCase();

      meta.append(dot, catSpan);

      const heading = document.createElement('h3');
      const titleLink = document.createElement('a');
      titleLink.className = 'story-article-link';
      titleLink.href = href;
      titleLink.textContent = item.title;
      if (!item.directBrief) titleLink.setAttribute('aria-haspopup', 'dialog');
      if (!item.directBrief) titleLink.setAttribute('aria-controls', 'articleReaderModal');
      if (!item.directBrief) mediaLink.setAttribute('aria-haspopup', 'dialog');
      if (!item.directBrief) mediaLink.setAttribute('aria-controls', 'articleReaderModal');
      if (!isInternal && !item.directBrief) {
        titleLink.target = '_blank';
        titleLink.rel = 'noopener noreferrer';
      }
      if (!item.directBrief) titleLink.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        openWireItem(item, titleLink);
      });
      heading.appendChild(titleLink);

      const summaryP = document.createElement('p');
      summaryP.textContent = item.summary;

      const actionsRow = document.createElement('div');
      actionsRow.className = 'story-card-actions';

      const readLink = document.createElement('a');
      readLink.className = 'story-read-btn';
      readLink.href = href;
      readLink.setAttribute('aria-label', `${isInternal ? 'Read Full Story' : 'Read Story'}: ${item.title}`);
      if (!item.directBrief) readLink.setAttribute('aria-haspopup', 'dialog');
      if (!item.directBrief) readLink.setAttribute('aria-controls', 'articleReaderModal');
      if (!isInternal && !item.directBrief) {
        readLink.target = '_blank';
        readLink.rel = 'noopener noreferrer';
      }
      readLink.innerHTML = isInternal
        ? 'Read Full Story <span>→</span>'
        : 'Read Story <span>→</span>';
      if (!item.directBrief) readLink.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        openWireItem(item, readLink);
      });

      const dateTag = document.createElement('time');
      dateTag.className = 'live-wire-date-tag';
      dateTag.dateTime = item.publishedAt || '';
      dateTag.textContent = (Date.now()-Date.parse(item.publishedAt)>72*3600000?'Archive · ':'') + formatDisplayDate(item.publishedAt);

      actionsRow.append(readLink, dateTag);

      body.addEventListener('click', (event) => {
        if (event.target.closest('a, button')) return;
        if (item.directBrief) return readLink.click();
        openWireItem(item, readLink);
      });

      body.append(meta, heading, summaryP, actionsRow);
      card.append(media, body);
      return card;
  }

  function turnPage(step) {
    currentPage = (currentPage + step + pageCount) % pageCount;
    renderNewsCardsGrid();
    gridEl.scrollIntoView({block:'start'});
  }
  document.getElementById('wirePrev')?.addEventListener('click', () => turnPage(-1));
  document.getElementById('wireNext')?.addEventListener('click', () => turnPage(1));

  // Return to the opening cards even when News is tapped again at the same hash.
  // The native link handles scrolling after the mobile menu has closed.
  topNewsLink?.addEventListener('click', event => {
    if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    const restoreFirstPage = (topic !== 'all' || currentPage !== 0) && !searching;
    chooseTopic('all');
    currentPage = 0;
    if (searchInput) {
      searchInput.value = '';
      applyPortalSearch(false);
    }
    if (restoreFirstPage && hasRenderedWire) renderNewsCardsGrid();
    selectHeroMode(false);
  });

  // Search all loaded headlines. Clearing the search restores the reader's page.
  setWireSearchMode = active => {
    if (searching === active) return;
    searching = active;
    if (hasRenderedWire) renderNewsCardsGrid();
  };

  deskButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
      currentPage = 0;
      activeDesk = btn.dataset.wireDesk || 'all';
      deskButtons.forEach((b) => {
        const isActive = b === btn;
        b.classList.toggle('active', isActive);
        b.setAttribute('aria-pressed', String(isActive));
      });
      renderNewsCardsGrid();
    });
  });

  priorityButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
      currentPage = 0;
      activePriority = btn.dataset.wirePriority || 'all';
      priorityButtons.forEach((b) => {
        const isActive = b === btn;
        b.classList.toggle('active', isActive);
        b.setAttribute('aria-pressed', String(isActive));
      });
      renderNewsCardsGrid();
    });
  });

  // Only a new published edition can announce a story. No permissions,
  // background subscriptions or reading history are needed.
  const notice = document.getElementById('wireNotice');
  const noticeStory = notice?.querySelector('.notice-story');
  let announced = null;
  function hideNotice() {
    announced = null;
    notice.hidden = true;
    noticeStory.textContent = '';
    notice.querySelector('[role="status"]').textContent = '';
  }
  noticeStory?.addEventListener('click', () => openWireItem(announced, noticeStory));
  notice?.querySelector('.notice-dismiss')?.addEventListener('click', () => {
    hideNotice();
    wireRefreshBtn?.focus({preventScroll:true});
  });

  function announceEdition(reports, snapshotTime) {
    if (!notice || !lastSnapshotTime || snapshotTime <= lastSnapshotTime) return;
    const oldUrls = new Set(allItems.map(item => item.externalUrl || item.url));
    const next = reports.filter(item => {
      const url = item.externalUrl || item.url;
      const published = Date.parse(item.publishedAt);
      return item.desk === BREAKING_WIRE && item.priority === 'critical' &&
        item.title && httpsUrl(url) && !oldUrls.has(url) &&
        published > lastSnapshotTime && published <= snapshotTime;
    }).sort((a,b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt))[0];
    if (next) {
      announced = next;
      noticeStory.textContent = next.title;
      notice.hidden = false;
      notice.querySelector('[role="status"]').textContent = 'New report';
    } else if (announced && !reports.some(item =>
      (item.externalUrl || item.url) === (announced.externalUrl || announced.url))) {
      hideNotice();
    }
  }

  async function loadDailyLiveTrendingWire() {
    const snapshot = await loadPublishedSnapshot(getFeedJson, {
      hostname: publishedHost,
      apiPath: '/api/news/live-trending?limit=20',
      snapshotPath: '/data/live-trending-wire.json',
    });

    const snapshotTime = Date.parse(snapshot?.updatedAt || '') || 0;
    const publishedItems = (snapshot?.items || []).filter(item =>
      typeof item?.title === 'string' && item.title.trim() && isVerifiedWirePhoto(item.imageUrl) &&
      ['critical', 'high'].includes(classifyPriority(item)) &&
      (item.desk === BREAKING_WIRE
        ? httpsUrl(item.url) && (!item.externalUrl || httpsUrl(item.externalUrl))
        : item.desk === INTELLIGENCE_DESK && item.isInternalArticle && item.slug &&
          Object.values(articleCatalog).some(entry => entry.slug === item.slug))
    );
    const hasPublishedWire = publishedItems.some(item => item.desk === BREAKING_WIRE);
    // Both lead cards receive an accepted edition before any grid interaction
    // guard. Each card separately defers replacement while being read.
    const edition = hasPublishedWire && snapshotTime >= lastSnapshotTime ? snapshot : null;
    refreshLead(selectNewsSlides(edition));
    updateNationalSlides?.(selectSaWireSlides(edition));
    // The HTML edition is already readable before the first successful request.
    // Preserve it on an outage instead of falling back to unrelated archive cards.
    if ((hasRenderedWire || gridEl.querySelector('[data-live-trending-card="true"]')) &&
        (!hasPublishedWire || snapshotTime < lastSnapshotTime)) {
      if (badgeEl) badgeEl.textContent = (lastWireLabel || 'Saved news reports') + ' · Refresh unavailable';
      return;
    }

    const combinedRaw = [
      ...publishedItems,
      ...buildCatalogIntelligenceItems(),
    ];

    // If static snapshot had no verified-image Breaking News Wire items yet, top up live in the browser
    const hasWireItems = combinedRaw.some(
      (i) => i.desk === BREAKING_WIRE && isVerifiedWirePhoto(i.imageUrl)
    );
    let browserWireFound = false;
    if (!hasWireItems) {
      const liveWireExtra = await fetchBrowserWireFallback();
      browserWireFound = liveWireExtra.length > 0;
      combinedRaw.push(...liveWireExtra);
    }

    const strictItems = combinedRaw
      .map((item) => ({
        ...item,
        priority: classifyPriority(item),
        imageUrl: resolveNewsImageSrc(item.imageUrl),
      }))
      .filter(
        (item) =>
          (item.priority === 'critical' || item.priority === 'high') &&
          (item.desk === INTELLIGENCE_DESK || item.desk === BREAKING_WIRE)
      )
      .sort((a, b) => {
        if (a.priority !== b.priority) return a.priority === 'critical' ? -1 : 1;
        return (Date.parse(b.publishedAt) || 0) - (Date.parse(a.publishedAt) || 0);
      });

    const deskSeenUrls = new Set();
    const deskItems = [];
    for (const item of strictItems) {
      if (item.desk !== INTELLIGENCE_DESK) continue;
      const key = String(item.url || item.id).toLowerCase().replace(/\/+$/, '');
      if (deskSeenUrls.has(key)) continue;
      deskSeenUrls.add(key);
      deskItems.push(item);
    }

    const forecastDay = item => {
      const text = `${item.title} ${item.summary || ''}`;
      if (!/\b(?:weather|forecast)\b/i.test(text)) return;
      return text.match(/\b\d{1,2}\s+(?:January|February|March|April|May|June|July|August|September|October|November|December)\s+\d{4}\b/i)?.[0].toLowerCase();
    };
    const wireItemsRaw = strictItems.filter((item) => item.desk === BREAKING_WIRE);
    const wireItemsDeduped =
      typeof deduplicateLiveNewsItems === 'function'
        ? deduplicateLiveNewsItems(wireItemsRaw, (item) => ({
            forecastDate: forecastDay(item),
            title: item.title,
            body: item.summary || (item.paragraphs && item.paragraphs[0]) || '',
            url: item.externalUrl || item.url,
          }))
        : wireItemsRaw;

    let mergedUnique = [...deskItems, ...wireItemsDeduped];
    const editionTime = Date.now();
    mergedUnique.sort((a, b) => compareNewsReports(a, b, editionTime));

    mergedUnique = placeRecallBrief(orderEdition(mergedUnique, editionTime), LATEST_NEWS_PAGE_SIZE);
    const signature = JSON.stringify(mergedUnique);
    if (signature !== wireSignature) {
      // A refreshed grid must not remove the trigger that an open reader will
      // return focus to, or move a story underneath an interacting visitor.
      const focused = document.activeElement?.closest?.('[data-live-trending-card="true"]');
      if (focused || notice?.contains(document.activeElement) || (articleReaderModal && !articleReaderModal.hidden) ||
          gridEl.querySelector('[data-live-trending-card="true"]:hover')) {
        if (badgeEl) badgeEl.textContent = (lastWireLabel || 'Saved news reports') + ' · New reports available · Refresh when ready';
        return;
      }
    }
    const changed = !hasRenderedWire || signature !== wireSignature;
    if (changed && hasPublishedWire && snapshot.liveFetched !== false && !snapshot.staleFallback) {
      announceEdition(mergedUnique, snapshotTime);
    }
    allItems = mergedUnique;
    wireSignature = signature;
    hasRenderedWire = true;
    lastSnapshotTime = Math.max(lastSnapshotTime, snapshotTime);

    const dayText = /^\d{4}-\d{2}-\d{2}$/.test(snapshot?.dayKey || '') ? snapshot.dayKey : '';
    const timeText = snapshotTime
      ? new Date(snapshotTime).toLocaleTimeString('en-ZA', {timeZone:'Africa/Johannesburg',hour:'2-digit',minute:'2-digit'}) + ' SAST'
      : '';
    const label = snapshot && hasPublishedWire ? `Saved wire${dayText ? ' · ' + dayText : ''}${timeText ? ' ' + timeText : ''}` : browserWireFound ? 'Browser wire checked' : 'Saved editorial reports';
    const sourceStatus = snapshot?.liveFetched === false ? ' · Source refresh unavailable'
      : snapshot?.partialRefresh ? ' · Partial source refresh' : '';
    const critCount = allItems.filter((i) => i.priority === 'critical').length;
    const highCount = allItems.filter((i) => i.priority === 'high').length;
    const ageNotice = snapshotTime && Date.now()-snapshotTime>6*3600000 ? ' · Over 6 hours old' : '';
    lastWireLabel = `${label}${sourceStatus}${ageNotice} · ${critCount} Critical · ${highCount} High`;
    if (badgeEl && badgeEl.textContent !== lastWireLabel) badgeEl.textContent = lastWireLabel;

    if (!changed) return;
    renderNewsCardsGrid();

  }

  const pollMs = 60000;
  const africa = document.getElementById('africaLiveGrid');
  const focusGrid = document.getElementById('africaFocusGrid');
  const focusStatus = document.getElementById('africaFocusStatus');
  const africaStatus = document.getElementById('africaUpdated');
  const africaButton = document.getElementById('africaRefresh');
  if (africa && focusGrid && africaStatus && africaButton) {
    let lastTime = 0, lastLabel = africaStatus.textContent;
    let leadKey = '', focusKey = '', saved = null, timer;
    const schedule = new Intl.DateTimeFormat('en-GB', {
      timeZone:'Africa/Johannesburg', hour:'2-digit', minute:'2-digit'
    });
    const busy = grid => grid.contains(document.activeElement) ||
      (matchMedia('(hover: hover)').matches && grid.querySelector('article:hover'));

    function showAfrica(snapshot) {
      const time = Date.parse(snapshot.updatedAt);
      const reports = snapshot.items.filter(item =>
        item?.desk === BREAKING_WIRE && typeof item.title === 'string' && item.title.trim() &&
        ['critical','high'].includes(item.priority) && isVerifiedWirePhoto(item.imageUrl) &&
        httpsUrl(item.imageUrl) && httpsUrl(item.url) && (!item.externalUrl || httpsUrl(item.externalUrl)) &&
        Date.parse(item.publishedAt) <= time && !item.slug
      );
      if (!reports.length || !time || time < lastTime) throw new Error('Invalid Africa edition');
      const now = Date.now();
      const {lead, focus, nextChange, history} = africaEdition(reports, now, snapshot.focus);
      const leads = JSON.stringify(lead), features = JSON.stringify(focus);
      if ((leads !== leadKey || features !== focusKey) &&
          (busy(africa) || busy(focusGrid) || (articleReaderModal && !articleReaderModal.hidden))) {
        africaStatus.textContent = lastLabel + ' · Refresh when ready';
        return;
      }
      if (leads !== leadKey || time !== lastTime) {
        const previous = new Set([...africa.children].map(el => el.dataset.wireId));
        const fresh = lead.find(item => !previous.has(item.id) && Date.parse(item.publishedAt) > lastTime);
        if (leads !== leadKey) africa.replaceChildren(...lead.map(item => createWireCard(item, 'africaLive')));
        const alert = lastTime && fresh ? (fresh.priority === 'critical' ? 'Breaking' : 'New report') + ' · ' : '';
        lastLabel = alert + 'Source update ' + new Date(time).toLocaleString('en-ZA', {
          timeZone:'Africa/Johannesburg', day:'numeric', month:'short', hour:'2-digit', minute:'2-digit'
        }) + ' SAST';
      }
      if (features !== focusKey) {
        focusGrid.hidden = !focus.length;
        focusGrid.replaceChildren(...focus.map(item => createWireCard(item, 'africaFocus')));
      }
      if (searching && (leads !== leadKey || features !== focusKey)) applyPortalSearch(false);
      leadKey = leads;
      focusKey = features;
      lastTime = time;
      saved = {...snapshot, focus:history, nextChange};
      const label = lastLabel + (snapshot.staleFallback || now - time > 21600000 ? ' · Saved reports' :
        snapshot.partialRefresh ? ' · Partial source refresh' : '');
      if (africaStatus.textContent !== label) africaStatus.textContent = label;
      if (focusStatus) {
        const stale = !focus.length || snapshot.staleFallback || now - time > 21600000;
        focusStatus.textContent = (stale ? 'Saved reports · ' : '') +
          'Next edition ' + schedule.format(nextChange) + ' SAST';
      }
      clearTimeout(timer);
      timer = setTimeout(changeEdition, Math.max(1, nextChange - now));
    }

    const refreshAfrica = createRefreshGate(async () => {
      africaButton.disabled = true;
      try {
        const snapshot = await getFeedJson('/data/live-africa.json', {cache:'no-cache'});
        // Keep a local rollover stable while the scheduled publisher catches up.
        if (saved && snapshot.updatedAt === saved.updatedAt &&
            (!snapshot.focus || snapshot.focus.slot < saved.focus.slot)) snapshot.focus = saved.focus;
        showAfrica(snapshot);
      } catch {
        africaStatus.textContent = lastLabel + ' · Refresh unavailable';
      } finally {
        africaButton.disabled = false;
      }
    }, {intervalMs: pollMs - 1000});

    function changeEdition() {
      if (document.hidden || !saved) return;
      showAfrica(saved);
      refreshAfrica(true);
    }
    document.addEventListener('visibilitychange', () => {
      if (saved && Date.now() >= saved.nextChange) changeEdition();
    });
    africaButton.addEventListener('click', () => refreshAfrica(true));
    startVisibleRefresh(refreshAfrica, pollMs);
  }

  const refreshWire = createRefreshGate(async () => {
    if (wireRefreshBtn) {
      wireRefreshBtn.disabled = true;
      wireRefreshBtn.setAttribute('aria-busy','true');
      wireRefreshBtn.textContent = 'Checking…';
    }
    try {
      await loadDailyLiveTrendingWire();
    } catch {
      if (badgeEl) badgeEl.textContent = (lastWireLabel || 'Saved news reports') + ' · Refresh unavailable';
    } finally {
      if (wireRefreshBtn) {
        wireRefreshBtn.disabled = false;
        wireRefreshBtn.removeAttribute('aria-busy');
        wireRefreshBtn.textContent = 'Refresh news';
      }
    }
  }, {intervalMs: pollMs - 1000});
  wireRefreshBtn?.addEventListener('click', () => { refreshWire(true); });
  startVisibleRefresh(refreshWire, pollMs);
})();




// Keyboard focus stays inside whichever dialog is currently open.
document.addEventListener('keydown', (event) => {
  if (event.key !== 'Tab') return;
  const dialog = document.querySelector('#nefConsentModal:not([hidden])') ||
    document.querySelector('.article-modal[aria-modal="true"]:not([hidden])');
  if (!dialog) return;
  const controls = Array.from(dialog.querySelectorAll('a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'))
    .filter((el) => el.tabIndex >= 0 && !el.closest('[hidden], [inert]') && el.getClientRects().length > 0);
  if (!controls.length) return;
  const first = controls[0], last = controls[controls.length - 1], active = document.activeElement;
  if (!dialog.contains(active) || (event.shiftKey && active === first) || (!event.shiftKey && active === last)) {
    event.preventDefault();
    (event.shiftKey ? last : first).focus();
  }
});


// Keep open pages in sync with our own published card without loading X.
(() => {
  const card=document.getElementById('malemaXCard');
  if(!card)return;
  const links=[...card.querySelectorAll('.malema-post')];
  const photo=card.querySelector('.malema-x-photo');
  if(!photo)return;
  // Vite fingerprints the source image. The other three are public files.
  const pictures=MALEMA_PORTRAITS.map(path=>path.startsWith('/src/') ? regeneratedImg : path==='/assets/malema-x-portrait.jpg' ? '/assets/nef-fast-portrait.webp' : path);
  const initial=photo.getAttribute('src');
  let base=Number(photo.dataset.portraitBase ?? MALEMA_PORTRAITS.indexOf(initial));
  if(!Number.isInteger(base)||!pictures[base])base=0;

  // Keep the clock independent of X, connectivity and the visibility of the
  // news feed. Recompute from wall time after the browser sleeps or restores.
  let timer, revision=0;
  function rotatePortrait(){
    clearTimeout(timer);
    const now=Date.now();
    const {index,nextChange}=malemaPortraitAt(base,now);
    timer=setTimeout(rotatePortrait,nextChange-now);
    const version=++revision;
    function show(offset){
      if(version!==revision||offset>=pictures.length)return;
      const url=new URL(pictures[(index+offset)%pictures.length],document.baseURI).href;
      if(photo.src===url && photo.naturalWidth>0)return;
      // Avoid replacing a working photo with a broken one during an outage.
      const candidate=new Image();
      candidate.onload=()=>{
        if(version===revision && photo.src!==url)photo.src=url;
      };
      candidate.onerror=()=>show(offset+1);
      candidate.src=url;
    }
    show(0);
  }
  rotatePortrait();
  window.addEventListener('pageshow',rotatePortrait);
  window.addEventListener('online',rotatePortrait);
  document.addEventListener('visibilitychange',()=>{if(!document.hidden)rotatePortrait();});

  if(links.length!==2)return;
  let latest=links[0].href.split('/').pop();
  const check=createRefreshGate(async()=>{
    const activity=await getFeedJson('/data/malema-activity.json',{cache:'no-cache',timeout:4500});
    const posts=activity?.posts;
    if(!Array.isArray(posts)||posts.length!==2||!Number.isInteger(activity.photo)||!pictures[activity.photo]||
      !posts.every(p=>/^\d{19}$/.test(p?.id)&&/^\d{4}-\d{2}-\d{2}$/.test(p.date)&&typeof p.label==='string'&&typeof p.text==='string')||
      posts[0].id<=latest||posts[1].id>=posts[0].id)return;
    if(links.some(link=>link.matches(':hover,:focus')))return;
    for(const [index,post] of posts.entries()){
      const link=links[index],time=link.querySelector('time');
      link.href='https://x.com/Julius_S_Malema/status/'+post.id;
      time.dateTime=post.date;
      time.textContent=post.label;
      link.querySelector('span').textContent=post.text;
    }
    latest=posts[0].id;
    base=activity.photo;
    rotatePortrait();
  },{intervalMs:60000});
  startVisibleRefresh(check,60000,{target:card,margin:0});
})();

// Visitor-activated official X profile timeline. No X requests happen until the
// visitor chooses to load the frame. Removing it stops the third-party widget.
(() => {
  const card=document.getElementById('malemaXCard');
  if(!card)return;
  const intro=document.getElementById('malemaXIntro');
  const timeline=document.getElementById('malemaXTimeline');
  const host=document.getElementById('malemaXFrameHost');
  const status=document.getElementById('malemaXStatus');
  const loadBtn=document.getElementById('malemaXLoad');
  const refreshBtn=document.getElementById('malemaXRefresh');
  const stopBtn=document.getElementById('malemaXStop');
  const refreshMs=3*60*1000;
  let active=false,frame=null,deadline=null,lastCheck=0,loading=false;

  function report(text){status.textContent=text;}
  function clearDeadline(){if(deadline!==null){clearTimeout(deadline);deadline=null;}}
  function loadTimeline(){
    if(!active)return;
    clearDeadline();
    loading=true;
    lastCheck=Date.now();
    report('Connecting to X…');
    const next=document.createElement('iframe');
    next.title='Public X posts by Julius Sello Malema';
    next.setAttribute('sandbox','allow-scripts allow-popups allow-popups-to-escape-sandbox');
    next.referrerPolicy='no-referrer';
    next.src='/x-malema-timeline.html?refresh='+lastCheck;
    frame=next;
    host.replaceChildren(next);
    deadline=setTimeout(()=>{
      if(frame!==next||!active)return;
      loading=false;
      report('X has not supplied a timeline. Open the profile or try Refresh.');
    },15000);
  }
  function enable(){
    active=true;intro.hidden=true;timeline.hidden=false;host.hidden=false;refreshBtn.hidden=false;stopBtn.hidden=false;
    loadBtn.setAttribute('aria-expanded','true');
    loadTimeline();
    refreshBtn.focus();
  }
  function disable(restoreFocus=true){
    if(!active)return;
    active=false;loading=false;clearDeadline();frame=null;host.replaceChildren();host.hidden=true;timeline.hidden=true;
    loadBtn.setAttribute('aria-expanded','false');
    intro.hidden=false;refreshBtn.hidden=true;stopBtn.hidden=true;
    report('X content loads only when requested.');
    if(restoreFocus)loadBtn.focus();
  }
  window.addEventListener('nef:consent-updated',()=>disable(false));
  window.addEventListener('message',event=>{
    // Sandboxed frames have an opaque origin: accept status only from our current frame.
    if(!active||!frame||event.source!==frame.contentWindow||event.data?.source!=='nef-malema-x-timeline')return;
    if(event.data.state==='embedded'){
      clearDeadline();loading=false;
      report('Timeline supplied by X · refreshes every 3 min when visible.');
    }else if(event.data.state==='unavailable'){
      clearDeadline();loading=false;
      report('X timeline unavailable. Open the profile or try Refresh.');
    }
  });
  function refreshIfVisible(){
    if(!active||loading||document.hidden||!isElementInViewport(card)||Date.now()-lastCheck<refreshMs)return;
    // Don't interrupt a visitor actively reading or clicking within the timeline.
    if(document.activeElement===frame||card.matches(':hover')||card.contains(document.activeElement))return;
    loadTimeline();
  }
  loadBtn.addEventListener('click',enable);
  refreshBtn.addEventListener('click',loadTimeline);
  stopBtn.addEventListener('click',()=>disable());
  window.setInterval(refreshIfVisible,30000);
  document.addEventListener('visibilitychange',refreshIfVisible);
})();
