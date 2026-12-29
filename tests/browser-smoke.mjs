// Real Chromium smoke test against the built production homepage, with external feeds
// deliberately offline for deterministic layout and interaction checks.
// Run via the isolated Playwright install in website-validation.yml.
import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { preview } from 'vite';
import { affiliateEdition, selectNewsSlides } from '../live-feed-resilience.js';

const modulePath = process.env.NEF_PLAYWRIGHT_MODULE;
if (!modulePath) throw new Error('NEF_PLAYWRIGHT_MODULE must point to the isolated Playwright install');
const { chromium } = await import(pathToFileURL(modulePath).href);
const server = await preview({ preview: { host: '127.0.0.1', port: 4173, strictPort: true } });
const origin = 'http://127.0.0.1:4173';
const axePath=process.env.NEF_AXE_SCRIPT;
const semanticRules=[
  'aria-allowed-attr','aria-required-attr','aria-valid-attr-value','aria-roles',
  'aria-required-children','aria-required-parent','aria-dialog-name','button-name',
  'link-name','nested-interactive','label','duplicate-id-aria',
];
async function auditSemantics(page,state){
  if(!axePath)return; // CI supplies the pinned axe-core build; local smoke can run without it.
  if(!await page.evaluate(()=>Boolean(window.axe)))await page.addScriptTag({path:axePath});
  const violations=await page.evaluate(async rules=>{
    const {violations}=await window.axe.run(document,{runOnly:{type:'rule',values:rules}});
    return violations.map(v=>({rule:v.id,impact:v.impact,nodes:v.nodes.map(n=>({target:n.target,summary:n.failureSummary})).slice(0,12)}));
  },semanticRules);
  console.log('BROWSER_AXE_SEMANTICS '+JSON.stringify({state,violations}));
  assert.deepEqual(violations,[],'Automated accessibility rules failed: '+state);
}
let browser;
const results=[];
try {
  browser = await chromium.launch({
    headless: true,
    ...(process.env.NEF_CHROME_BIN ? { executablePath: process.env.NEF_CHROME_BIN } : {}),
    args: ['--no-sandbox', '--disable-dev-shm-usage'],
  });

  // No real users, subscriptions or notifications during CI.
  {
    const context=await browser.newContext({viewport:{width:360,height:800},reducedMotion:'reduce'});
    const page=await context.newPage();
    const calls=[];
    await page.addInitScript(()=>{
      window.permissionRequests=0;
      Object.defineProperty(window,'Notification',{value:{
        permission:'default',requestPermission:async()=>{window.permissionRequests++;return 'granted';}
      }});
      Object.defineProperty(window,'PushManager',{value:{}});
      const reg={pushManager:{getSubscription:async()=>null,subscribe:async options=>{
        if(!options.userVisibleOnly || options.applicationServerKey.length!==65)throw Error('Invalid push configuration');
        return {endpoint:'https://example.org/fixture',unsubscribe:async()=>true};
      }}};
      Object.defineProperty(navigator,'serviceWorker',{value:{
        getRegistration:async()=>null,register:async()=>reg,ready:Promise.resolve(reg)
      }});
    });
    await page.route('**/*',route=>{
      const url=new URL(route.request().url());
      if(url.origin===origin)return route.continue();
      if(url.origin!=='https://nef123123-news-alerts.docilebasin512.chatgpt.site')return route.abort();
      const path=url.pathname;
      calls.push(path);
      return route.fulfill({headers:{'access-control-allow-origin':'*'},
        json:path==='/key'?{key:Buffer.alloc(65,4).toString('base64url')}:
          path==='/enable'?{pending:true}:{active:path==='/status'}});
    });
    try {
      await page.goto(origin+'/');
      await page.locator('#nefConsentBanner [data-consent-action="essential"]').click();
      await page.locator('#newsAlerts').click();
      await page.locator('#alertEnable').waitFor({state:'visible'});
      assert.equal(await page.evaluate(()=>window.permissionRequests),0);
      assert.deepEqual(calls,[]);
      await page.locator('#alertEnable').click();
      await page.waitForFunction(()=>document.querySelector('#newsAlerts span').textContent==='Alerts on',null,{timeout:10000});
      assert.equal(await page.evaluate(()=>window.permissionRequests),1);
      await page.locator('#alertDisable').click();
      await page.waitForFunction(()=>document.getElementById('newsAlertStatus').textContent.includes('Alerts are off'));
      assert.deepEqual(calls,['/key','/enable','/status','/disable']);
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
      console.log('BROWSER_NEWS_ALERTS opt-in, delivery confirmation, mobile layout and opt-out passed');
    } finally {await context.close();}
  }

  for (const [width,height,mobile] of [[320,720,true],[390,844,true],[768,1024,false],[1366,900,false]]) {
    const context = await browser.newContext({
      viewport: { width, height }, deviceScaleFactor:1, isMobile:mobile, hasTouch:mobile,
      reducedMotion:'reduce', locale:'en-ZA', timezoneId:'Africa/Johannesburg',
      // Playwright's service-worker blocker injects a Navigator shim into opaque-origin
      // sandboxed frames. The X fixture instead blocks any service-worker script by route.
      serviceWorkers:width===390?'allow':'block',
    });
    const page = await context.newPage();
    const errors=[], imageRequests=[], feedRequests=[], xRequests=[];
    page.on('pageerror', error => errors.push(error.message));
    page.on('request', request => {
      if(request.resourceType()==='image') imageRequests.push(request.url());
      if(/https:\/\/(platform|syndication)\.twitter\.com\//.test(request.url()))xRequests.push(request.url());
      if(['fetch','xhr'].includes(request.resourceType()))feedRequests.push(request.url());
    });
    // Same-origin static assets are real build artifacts. Do not contact third-party publishers,
    // advertising services, analytics, image hosts or fake a successful feed response.
    await page.route('**/*', async route => {
      const url=new URL(route.request().url());
      if(url.origin!==origin) return route.abort('internetdisconnected');
      if(url.pathname.startsWith('/api/')) return route.fulfill({status:404,body:'Not available on static hosting'});
      if(url.pathname==='/sw.js')return route.fulfill({contentType:'application/javascript',body:'/* no service worker in browser validation */'});
      return route.continue();
    });

    // Isolated authorized-offer fixture: only the test browser sees these prices.
    if(width===390){
      const data=await (await page.request.get(origin+'/data/live-trending-ads.json')).json();
      const stamp=new Date().toISOString(),next=new Date(Date.now()+3600000).toISOString();
      const quote={source:'amazon-creators-api',currency:'USD',amount:99.95,discountPercent:25,
        checkedAt:stamp,validUntil:next,zarRate:18,zarRateDate:stamp.slice(0,10)};
      await page.route('**/data/affiliate-offers.json',route=>route.fulfill({json:{items:affiliateEdition(data.items).map(({asin})=>({asin,offer:quote}))}}));
    }

    // Exercise a cold start when the wire JSON fails before hydration.
    const unavailable=route=>route.fulfill({status:503,body:'Unavailable'});
    if(width===320)await page.route('**/data/live-trending-wire.json',unavailable);
    try {
      const response=await page.goto(origin+'/',{waitUntil:'load'});
      assert.equal(response.status(),200);
      await page.waitForFunction(()=>typeof window.nefAddDynamicHeroSlides==='function');
      const [expectedLead]=selectNewsSlides(await (await page.request.get(origin+'/data/live-trending-wire.json')).json());
      assert.equal(await page.locator('#heroSlideTitle').textContent(),expectedLead.title);
      assert.equal(await page.locator('#heroSlideLink').getAttribute('href'),expectedLead.link);
      // The client refreshes JSON-LD on startup. Keep the domain out of display names.
      const siteNames=await page.locator('#structuredData').evaluate(el=>
        JSON.parse(el.textContent)['@graph'].filter(node=>node['@type']==='WebSite')
          .map(node=>[node.name,node.alternateName,node.url]));
      assert.deepEqual(siteNames,[['NEF123123','Navigant Economic Freedom','https://www.nef123123.co.za/']]);
      const masthead=page.locator('header h1');
      assert.equal(await masthead.innerText(),'NEF123123');
      assert.ok(await masthead.isVisible());
      await page.locator('#nefConsentBanner').waitFor({state:'visible'});
      await page.locator('#nefConsentBanner [data-consent-action="essential"]').click();
      await page.locator('#nefConsentBanner').waitFor({state:'hidden'});
      if(width===320){
        await page.waitForFunction(()=>document.getElementById('liveWireUpdatedBadge').textContent.includes('Refresh unavailable'));
        const saved=page.locator('#latestNewsMsnGrid [data-live-trending-card="true"]');
        assert.equal(await saved.count(),16);
        assert.ok(await saved.locator('a.story-article-link[href^="https://"]').count()>0);
        assert.equal(await page.locator('#wirePages').isVisible(),false);
        await page.unroute('**/data/live-trending-wire.json',unavailable);
        await page.locator('#liveWireRefreshBtn').evaluate(btn=>btn.click());
      }
      await page.waitForFunction(()=>document.getElementById('liveWireUpdatedBadge')?.textContent.includes('Saved wire'),null,{timeout:15000});
      const layout=await page.evaluate(()=>{
        const viewport=document.documentElement.clientWidth;
        const scrollWidth=document.documentElement.scrollWidth;
        const culprits=Array.from(document.querySelectorAll('body *')).filter(el=>{
          const r=el.getBoundingClientRect();
          return r.width>0&&r.height>0&&r.right>viewport+2 && getComputedStyle(el).position!=='fixed';
        }).slice(0,12).map(el=>({tag:el.tagName,id:el.id,className:String(el.className).slice(0,100),right:Math.round(el.getBoundingClientRect().right)}));
        const nav=performance.getEntriesByType('navigation')[0];
        return {viewport,scrollWidth,culprits,domContentLoadedMs:Math.round(nav?.domContentLoadedEventEnd||0),loadMs:Math.round(nav?.loadEventEnd||0)};
      });
      console.log('BROWSER_SMOKE_LAYOUT '+JSON.stringify({width,...layout}));
      assert.ok(layout.scrollWidth<=layout.viewport+1,'Horizontal page overflow: '+JSON.stringify({width,...layout}));
      assert.equal(await page.locator('link[rel="preload"][as="image"]').count(),0);
      const cardPhoto=await page.locator('.malema-x-photo').evaluate(img=>img.src);
      const premature=imageRequests.filter(url=>url!==cardPhoto&&/\/assets\/(?:fao-schwarz-store-b0d0vnini|regenerated_image_1794523988514|malema-bombshell-names)-[A-Za-z0-9_-]+\.jpg(?:\?|$)|Onsite_Fallback_Banner_DT_2880x738_1/.test(url));
      assert.deepEqual(premature,[],'Non-visible hero images were requested before the carousel moved');
      await page.locator('#heroSlideImg').waitFor({state:'visible'});
      const initialWidgets=await page.evaluate(()=>({
        sport:document.getElementById('sport').getBoundingClientRect().top,
        markets:document.getElementById('markets').getBoundingClientRect().top,
        height:window.innerHeight
      }));
      const initialSportCalls=feedRequests.filter(url=>url.includes('site.web.api.espn.com')).length;
      const initialMarketCalls=feedRequests.filter(url=>/frankfurter\.dev|open\.er-api\.com|api\.coingecko\.com/.test(url)).length;
      if(initialWidgets.sport>initialWidgets.height+600)assert.equal(initialSportCalls,0,'Offscreen sport started requesting scores');
      if(initialWidgets.markets>initialWidgets.height+600)assert.equal(initialMarketCalls,0,'Offscreen markets started requesting prices');
      console.log('BROWSER_DEFERRED_WIDGETS '+JSON.stringify({width,initialSportCalls,initialMarketCalls,...initialWidgets}));
      const stores=page.locator('#news-ads .amazon-stores a');
      assert.equal(await stores.count(),3);
      const [uk,us,de]=await stores.evaluateAll(links=>links.map(a=>{
        const r=a.getBoundingClientRect();
        return {href:a.href,text:a.innerText,top:r.top,width:r.width,height:r.height,
          fits:a.scrollWidth<=a.clientWidth+1, safe:a.target==='_blank'&&a.relList.contains('sponsored')&&a.relList.contains('noopener')};
      }));
      assert.equal(uk.href,'https://www.amazon.co.uk/deals?tag=nef123123-21');
      assert.equal(us.href,'https://link.amazon/B0fHX002w');
      assert.equal(de.href,'https://www.amazon.de/deals?tag=nef12312302-21');
      assert.match(uk.text,/Amazon UK[\s\S]*GBP/);
      assert.match(us.text,/Amazon US[\s\S]*USD/);
      assert.match(de.text,/Amazon Germany[\s\S]*EUR/);
      if(width<=680) assert.ok(uk.top+uk.height<=us.top && us.top+us.height<=de.top);
      else assert.ok(uk.top===us.top && us.top===de.top);
      assert.ok([uk,us,de].every(s=>s.fits && s.safe && s.height>=44 && Math.abs(s.width-uk.width)<1));
      const placements=await page.locator('#liveTrendingAdsGrid .affiliate-ad-card').evaluateAll(cards=>cards.map(card=>{
        const pic=card.querySelector('img'),heading=card.querySelector('h4'),price=card.querySelector('.ad-offer-price');
        const r=card.getBoundingClientRect(),h=heading.getBoundingClientRect(),p=price.getBoundingClientRect(),im=pic.getBoundingClientRect();
        const fits=box=>box.top>=r.top-2&&box.bottom<=r.bottom+2&&box.left>=r.left-2&&box.right<=r.right+2&&box.height>0;
        const caption=card.querySelector('.ad-copy').getBoundingClientRect();
        return {market:card.dataset.market,price:price.textContent,studio:getComputedStyle(pic.parentElement).backgroundImage.includes('gradient')&&getComputedStyle(pic).mixBlendMode==='darken',
          fit:getComputedStyle(pic).objectFit,visible:fits(h)&&fits(p)&&fits(caption)&&im.height>=r.height*.74
          &&Math.abs(im.bottom-caption.top)<=1&&h.top>=caption.top&&p.bottom<=caption.bottom+1,
          summaryHidden:getComputedStyle(card.querySelector('.ad-copy p')).display==='none',
          imageClickable:pic.closest('a')===card,href:card.getAttribute('href'),rel:card.getAttribute('rel'),label:card.querySelector('.ad-brand-badge')?.textContent};
      }));
      assert.equal(placements.length,8);
      const marketDetails={
        us:['www.amazon.com','nef123123-20','US','USD'],
        uk:['www.amazon.co.uk','nef123123-21','UK','GBP'],
        de:['www.amazon.de','nef12312302-21','Germany','EUR']
      };
      const counts=Object.keys(marketDetails).map(key=>placements.filter(card=>card.market===key).length);
      const usCount=counts[0];
      assert.deepEqual(counts.sort(),[2,3,3]);
      for(const item of placements){
        assert.equal(item.studio,true,'Use a coloured product backdrop');
        assert.equal(item.fit,'contain');
        assert.equal(item.visible,true,'Advertisement heading or price clipped at '+width+'px');
        assert.equal(item.summaryHidden,true);
        assert.equal(item.imageClickable,true);
        const [host,tag,name,currency]=marketDetails[item.market];
        const url=new URL(item.href);
        assert.equal(url.origin,'https://'+host);
        assert.deepEqual(url.searchParams.getAll('tag'),[tag]);
        assert.ok(item.rel.includes('sponsored'));
        assert.equal(item.label,'Amazon '+name+' · Ad');
        if(item.market!=='us'){
          assert.ok(url.pathname==='/s'&&url.searchParams.get('k'));
          assert.equal(item.price,'Search '+name+' · '+currency);
        }else assert.match(url.pathname,/^\/dp\/[A-Z0-9]{10}$/);
      }
      if(width===390){
        const cols=await page.locator('#liveTrendingAdsGrid').evaluate(el=>getComputedStyle(el).gridTemplateColumns);
        assert.equal(cols.trim().split(/\s+/).length,2,'Compact mobile affiliate grid');
        const price=page.locator('#liveTrendingAdsGrid [data-market="us"] .ad-offer-price').first();
        await page.waitForFunction(()=>document.querySelector('#liveTrendingAdsGrid [data-market="us"] .ad-offer-price').textContent.includes('$99.95 USD'));
        assert.match(await price.innerText(),/R1,799\.10 ZAR/);
        assert.equal(await page.locator('#liveTrendingAdsGrid [data-market="us"] .ad-offer-discount').first().innerText(),'25% off');
        assert.equal(await page.locator('#liveTrendingAdsGrid [data-market="us"] .ad-offer-discount').first().isVisible(),true);
        assert.match(await page.locator('#adSlidePrice').innerText(),/\$99\.95 USD/);
        await page.waitForFunction(count=>document.querySelectorAll('#liveTrendingAdsGrid .ad-offer-checked:not([hidden])').length===count,usCount);
        const priced=await page.locator('#adSlideBoardCard,#liveTrendingAdsGrid .affiliate-ad-card:has(.ad-offer-checked:not([hidden]))').evaluateAll(cards=>cards.map(card=>{
          const r=card.getBoundingClientRect(),caption=card.querySelector('.ad-copy,.story-body').getBoundingClientRect();
          const dots=card.querySelector('.msn-mini-dots')?.getBoundingClientRect();
          const image=card.querySelector('img'),box=image.getBoundingClientRect();
          const details=[...card.querySelectorAll('.ad-offer-price,.ad-offer-discount,.ad-offer-checked')];
          return caption.top>=r.top+r.height*.74&&(!dots||dots.top>=box.bottom-parseFloat(getComputedStyle(image).paddingBottom)-1)
            &&details.every(el=>{
              const b=el.getBoundingClientRect();
              return b.height>0&&b.left>=r.left&&b.right<=r.right&&b.bottom<=r.bottom&&el.scrollHeight<=el.clientHeight+1;
            });
        }));
        assert.deepEqual(priced,Array(usCount+1).fill(true),'Offer details or product photo obscured');
        const originalLink=await page.locator('#adSlideMediaLink').getAttribute('href');
        await page.evaluate(()=>window.nefUpdateAdSlideBoard([{asin:'B0TEST0001',title:'QA invalid affiliate',url:'https://example.com/dp/B0TEST0001?tag=nef123123-20',imageUrl:'https://m.media-amazon.com/images/I/photo.jpg'}]));
        assert.equal(await page.locator('#adSlideMediaLink').getAttribute('href'),originalLink);

      }
      console.log('BROWSER_AD_PLACEMENTS '+width+' eight US, UK and German cards passed');

      // Button groups modify one shared view rather than switching between tab panels.
      // Their active state must be exposed, and carousel shortcuts must remain tappable.
      await page.waitForFunction(()=>document.querySelector('#saNewsSlideDots button')&&document.querySelector('#adSlideDots button'));
      // The NEF slide uses the original round mark, without its square photo corners.
      // Nine stories place the lazy-loaded slide below the mobile preload range.
      const adBoard=page.locator('#adSlideBoardCard');
      const priorSlide=await adBoard.locator('#adSlideDots button').evaluateAll(dots=>
        dots.findIndex(dot=>dot.getAttribute('aria-pressed')==='true'));
      const priorHref=await page.locator('#adSlideMediaLink').getAttribute('href');
      await adBoard.locator('#adSlideDots button').last().click();
      await page.waitForFunction(()=>{
        const logo=document.querySelector('#adSlideImg');
        return logo.complete && logo.naturalWidth>0 && logo.currentSrc===logo.src;
      },null,{timeout:10000});
      const studio=await adBoard.evaluate(card=>{
        const media=card.querySelector('#adSlideMediaLink');
        const logo=card.querySelector('#adSlideImg');
        const mark=logo.getBoundingClientRect(), frame=media.getBoundingClientRect();
        const reflection=getComputedStyle(media,'::after');
        const result={
          local:media.getAttribute('href')==='/contact' && !media.hasAttribute('target'),
          round:getComputedStyle(logo).borderRadius==='50%' && Math.abs(mark.width-mark.height)<1,
          centered:Math.abs(mark.left+mark.right-frame.left-frame.right)<2,
          floor:getComputedStyle(media).backgroundImage.includes('radial-gradient'),
          reflected:reflection.backgroundImage.includes(logo.currentSrc) && reflection.maskImage!=='none',
        };
        return result;
      });
      await adBoard.locator('#adSlideDots button').nth(priorSlide).click();
      studio.restored=await page.locator('#adSlideMediaLink').evaluate((media,href)=>
        media.getAttribute('href')===href && getComputedStyle(media,'::after').backgroundImage==='none',priorHref);
      assert.deepEqual(studio,{local:true,round:true,centered:true,floor:true,reflected:true,restored:true},
        'The Advertise Here logo must stay round and its reflection must clear on product slides at '+width);
      const controlAudit=await page.evaluate(()=>{
        const groups=['.hero-dots','#adSlideDots','#saNewsSlideDots','#saPropertyTabs','.sport-league-tabs','#saOtherSportTabs','#weatherCityTabs'];
        return groups.map(selector=>{
          const group=document.querySelector(selector),buttons=Array.from(group.querySelectorAll('button'));
          return {selector,role:group.getAttribute('role'),count:buttons.length,pressed:buttons.filter(b=>b.getAttribute('aria-pressed')==='true').length,
            invalid:buttons.filter(b=>!['true','false'].includes(b.getAttribute('aria-pressed')) || !b.getAttribute('aria-controls')?.split(' ').every(id=>document.getElementById(id))).length,
            tooSmall:selector.includes('Dots')||selector==='.hero-dots'?buttons.filter(b=>{const r=b.getBoundingClientRect();return r.width<23.9||r.height<23.9;}).length:0};
        });
      });
      for(const group of controlAudit){
        assert.equal(group.role,'group',group.selector);
        assert.ok(group.count>0);
        assert.equal(group.pressed,1,group.selector+' active shortcut/filter');
        assert.equal(group.invalid,0,group.selector+' valid state and controlled target');
        assert.equal(group.tooSmall,0,group.selector+' button target below 24 CSS px');
      }
      assert.equal(await page.locator('[role="tablist"],[role="tab"]').count(),0);
      console.log('BROWSER_CONTROL_TARGETS '+JSON.stringify({width,groups:controlAudit}));
      if(width===390||width===1366)await auditSemantics(page,'homepage '+width+'px');


      // On narrow screens the menu can open, close by Escape and close after navigation.
      if(mobile){
        const menu=page.locator('#menuToggle'), nav=page.locator('#mainNav');
        assert.equal(await nav.isVisible(),false);
        await menu.click();
        assert.equal(await menu.getAttribute('aria-expanded'),'true');
        assert.equal(await nav.isVisible(),true);
        await page.keyboard.press('Escape');
        assert.equal(await menu.getAttribute('aria-expanded'),'false');
        assert.equal(await nav.isVisible(),false);
        assert.equal(await page.evaluate(()=>document.activeElement.id),'menuToggle');
        await menu.click();
        await nav.locator('a[href="#markets"]').click();
        assert.equal(await menu.getAttribute('aria-expanded'),'false');
        assert.equal(new URL(page.url()).hash,'#markets');
        await menu.click();
        await page.locator('#portalSearchInput').click();
        assert.equal(await menu.getAttribute('aria-expanded'),'false');
      } else {
        assert.equal(await page.locator('#mainNav').isVisible(),true);
      }

      // Keep captions within the bottom quarter, allowing for rounding and font metrics.
      const pictureCards=await page.locator('#latestNewsMsnGrid > .live-trending-msn-card, #africa .msn-feed-grid > article.msn-card, #latest-news .msn-mini-slider-card, :is(#realEstateNewsList,#globalMarketsNewsList,#sportNewsList,#saOtherSportsList) .sport-news-item').evaluateAll(cards=>cards.map(card=>{
        const r=card.getBoundingClientRect(),media=card.querySelector('.msn-card-media,.sport-news-thumb'),heading=card.querySelector('h3,h4');
        const m=media.getBoundingClientRect(),h=heading.getBoundingClientRect();
        const body=card.querySelector('.story-body,.sport-news-copy'),summary=body?.querySelector('p');
        const caption=body.getBoundingClientRect(),image=media.querySelector('img')?.getBoundingClientRect();
        const clickable=media.querySelector('a,button')||card.closest('a,button');
        return {title:heading.textContent,fullImage:m.height>=r.height*.9,overlaid:h.top>=m.top-1&&h.bottom<=m.bottom+2&&h.left>=r.left-1&&h.right<=r.right+1,
          preview:(()=>{
            if(caption.top<r.top+r.height*.74||caption.bottom>r.bottom+1)return false;
            if(image&&(image.top>m.top+1||image.bottom<caption.top-1))return false;
            if(h.height>2*parseFloat(getComputedStyle(heading).lineHeight)+1)return false;
            if(card.matches('.msn-mini-slider-card'))return !summary||getComputedStyle(summary).display==='none';
            const box=summary?.getBoundingClientRect();
            const meta=body.querySelector('.msn-meta .category,.sport-news-meta');
            return !!box&&box.height>0&&box.height<=parseFloat(getComputedStyle(summary).lineHeight)+1&&box.top>=h.bottom-1&&box.bottom<=r.bottom+1&&box.left>=r.left-1&&box.right<=r.right+1
              &&meta?.getBoundingClientRect().height>0&&getComputedStyle(heading,'::after').width==='26px';
          })(),clickable:!!clickable};
      }));
      for(const card of pictureCards){
        assert.ok(card.fullImage&&card.overlaid&&card.preview&&card.clickable,'Picture-first card failed at '+width+'px: '+JSON.stringify(card));
      }
      assert.ok(await page.locator('.msn-hero-card').evaluate(card=>{
        const r=card.getBoundingClientRect(),caption=card.querySelector('.lead-copy').getBoundingClientRect();
        const controls=card.querySelector('.hero-carousel-controls').getBoundingClientRect();
        return caption.top>=r.top+r.height*.74&&controls.bottom<=caption.top;
      }),'Featured headline or controls cover the photo at '+width+'px');
      console.log('BROWSER_PICTURE_HEADLINES '+width+'px '+pictureCards.length+' photo-first cards checked');

      // External feeds are offline here. Exercise the first-item overrides with
      // existing local article markup, and remove the probes before the next check.
      const feedPhotos=await page.evaluate(()=>['globalMarketsNewsList','sportNewsList','saOtherSportsList'].map(id=>{
        const probe=document.querySelector('#realEstateNewsList .sport-news-item').cloneNode(true);
        const list=document.getElementById(id);
        list.prepend(probe);
        try {
          const r=probe.getBoundingClientRect(),photo=probe.querySelector('.sport-news-thumb').getBoundingClientRect();
          const summary=probe.querySelector('p').getBoundingClientRect();
          const caption=probe.querySelector('.sport-news-copy').getBoundingClientRect();
          return {id,ok:r.height>0&&photo.height>=r.height*.9&&caption.top>=r.top+r.height*.74&&summary.height>0&&summary.bottom<=r.bottom+1};
        } finally { probe.remove(); }
      }));
      for(const probe of feedPhotos)assert.ok(probe.ok,'First photo or preview clipped in '+probe.id+' at '+width+'px');
      console.log('BROWSER_FEED_PHOTOS '+width+'px '+feedPhotos.length+' layout probes checked');

      // Every edition item is reachable, including the short final page.
      {
        const pages=page.locator('#wirePages');
        const cards=page.locator('#latestNewsMsnGrid [data-live-trending-card="true"]');
        const ids=()=>cards.evaluateAll(els=>els.map(el=>el.dataset.wireId));
        const front=await ids();
        const total=Number((await page.locator('#wireRange').textContent()).split(' of ')[1]);
        assert.ok(total>16);
        const seen=[];
        const requests=()=>feedRequests.filter(url=>url.endsWith('/live-trending-wire.json')).length;
        const initialRequests=requests();
        let offPageTitle;
        for(let start=0;start<total;start+=16){
          const visible=await ids();
          assert.equal(visible.length,Math.min(total-start,16));
          seen.push(...visible);
          if(start===16)offPageTitle=await cards.first().locator('h3').textContent();
          await page.locator('#wireNext').click();
        }
        assert.equal(new Set(seen).size,total);
        assert.deepEqual(await ids(),front);
        await page.locator('#wirePrev').click();
        assert.deepEqual(await ids(),seen.slice(Math.floor((total-1)/16)*16));
        await page.locator('#wireNext').click();
        assert.equal(requests(),initialRequests);
        await page.locator('#portalSearchInput').fill(offPageTitle);
        assert.equal(await pages.isVisible(),false);
        assert.ok(await cards.filter({hasText:offPageTitle}).first().isVisible());
        await page.locator('#portalSearchClear').click();
        assert.deepEqual(await ids(),front);
        // News opens the 16 headlines and seven other cards before Africa, including the lead and resources.
        const newsLink=page.locator('#mainNav').getByRole('link',{name:'News',exact:true});
        const openingCards=page.locator('#top-stories [data-searchable]:visible, #latest-news [data-searchable]:visible');
        const openNews=async()=>{
          if (mobile) await page.locator('#menuToggle').click();
          await newsLink.click();
          await page.waitForURL('**/#top-stories');
          assert.equal(await openingCards.count(),23);
          assert.deepEqual(await ids(),front);
          assert.equal(await page.locator('#portalSearchInput').inputValue(),'');
          assert.equal(await page.locator('#heroMode').textContent(),'Features');
          if (mobile) assert.equal(await page.locator('#mainNav').isVisible(),false);
        };
        await page.locator('#heroMode').click();
        await page.locator('#wireNext').click();
        await openNews();
        await page.locator('#portalSearchInput').fill(offPageTitle);
        await openNews();
        assert.equal(await page.locator('.archive-shortcuts a[href="/news/"]').count(),1);
        console.log('BROWSER_EDITION '+width+'px: '+total+' headlines, search and page restoration passed');
      }

      // The permanent resources follow the headline on every viewport.
      const topCards=await page.locator('#top-stories .msn-bento-hero > article').evaluateAll(cards=>
        cards.map(card=>card.id||card.querySelector('h2')?.id));
      assert.deepEqual(topCards,['heroSlideTitle','effAssistanceCard','malemaXCard']);
      const assistance=page.locator('#top-stories .msn-bento-hero > #effAssistanceCard');
      assert.equal(await assistance.count(),1);
      assert.equal(await assistance.locator('a[href="https://effonline.org/"] img').count(),1);
      assert.equal(await page.locator('#latestNewsMsnGrid > [data-live-trending-card="true"]').count(),16);
      assert.equal(await assistance.getAttribute('data-live-trending-card'),null);
      assert.equal(await assistance.locator('a[href="https://effonline.org/labour-desk/"]').count(),1);
      assert.equal(await assistance.locator('a[href="https://effonline.org/eff-membership/"]').count(),1);
      assert.equal(await assistance.locator('a[href="mailto:info@effonline.org"]').count(),1);
      assert.equal(await assistance.locator('a[href="tel:+27114032313"]').count(),1);
      await assistance.scrollIntoViewIfNeeded();
      await page.waitForFunction(()=>document.querySelector('#effAssistanceCard img').naturalWidth>0);
      const emblem=assistance.locator('.eff-emblem');
      const emblemMotion=()=>emblem.evaluate(el=>getComputedStyle(el).animationName);
      assert.equal(await emblemMotion(),'none','Reduced motion should keep the EFF emblem still');
      assert.ok(await emblem.evaluate(el=>{
        const image=el.getBoundingClientRect(),frame=el.parentElement.getBoundingClientRect();
        return image.width>0&&image.height>0&&image.left>=frame.left&&image.right<=frame.right&&
          image.top>=frame.top&&image.bottom<=frame.bottom;
      }),'EFF emblem clipped at '+width+'px');
      const contactToggle=assistance.locator('summary');
      assert.ok(await assistance.evaluate(card=>{
        const r=card.getBoundingClientRect(),logo=card.querySelector('.eff-assistance-identity').getBoundingClientRect();
        return logo.height>=r.height*.73&&card.querySelector('.eff-assistance-copy').getBoundingClientRect().top>=r.top+r.height*.74;
      }),'EFF logo needs three quarters of the closed card');
      await contactToggle.click();
      await assistance.locator('address').waitFor({state:'visible'});
      const assistanceLayout=await assistance.evaluate(card=>{
        const r=card.getBoundingClientRect();
        return [...card.querySelectorAll('h3, a, address')].every(el=>{
          const b=el.getBoundingClientRect();
          return b.width>0&&b.height>0&&b.left>=r.left-1&&b.right<=r.right+1&&b.bottom<=r.bottom+1&&b.top>=r.top-1;
        });
      });
      assert.ok(assistanceLayout,'EFF assistance details clipped at '+width+'px');
      await contactToggle.click();
      assert.equal(await assistance.locator('address').isVisible(),false);
      console.log('BROWSER_EFF_ASSISTANCE '+width+'px: logo, links and address visible');
      const resourceSearch=page.locator('#portalSearchInput');
      await resourceSearch.fill('EFF Membership');
      await page.waitForFunction(()=>document.getElementById('effAssistanceCard').classList.contains('search-match'));
      assert.equal(await assistance.isVisible(),true);
      await page.locator('#portalSearchClear').click();
      await assistance.evaluate(el=>el.dataset.qaRetained='true');

      // The independent X resource is immediately after EFF, not a rotating story.
      const xCard=page.locator('#top-stories .msn-bento-hero > #malemaXCard');
      assert.equal(await xCard.count(),1);
      assert.equal(await xCard.getAttribute('data-live-trending-card'),null);
      assert.equal(await xCard.evaluate(el=>el.previousElementSibling?.id),'effAssistanceCard');
      assert.equal(await xCard.locator('a[href="https://x.com/Julius_S_Malema"]').count(),2);
      assert.equal(await xCard.locator('iframe').count(),0);
      assert.equal(xRequests.length,0,'X must not load before visitor opt-in');
      const adjacent=await xCard.evaluate(el=>{
        const x=el.getBoundingClientRect(),e=el.previousElementSibling.getBoundingClientRect();
        return {x:x.x,y:x.y,ex:e.x,ey:e.y,eb:e.bottom};
      });
      if(width>680)assert.equal(adjacent.y,adjacent.ey,'EFF and X should share a row');
      else assert.ok(adjacent.y>=adjacent.eb-1,'EFF and X stacked in sequence');
      await xCard.evaluate(el=>el.dataset.qaRetained='true');
      const xProfile=xCard.locator('#malemaXProfileLink');
      const xPhoto=xProfile.locator('img');
      assert.equal(await xProfile.getAttribute('href'),'https://x.com/Julius_S_Malema');
      assert.equal(await xProfile.getAttribute('target'),'_blank');
      assert.equal(await xProfile.locator('h3').innerText(),'Julius Sello Malema');
      assert.equal(await xCard.locator('#malemaXTimeline').isVisible(),false);
      await xPhoto.scrollIntoViewIfNeeded();
      await page.waitForFunction(()=>document.querySelector('#malemaXProfileLink img').naturalWidth>0);
      const portraitLayout=await xProfile.evaluate(link=>{
        const card=link.closest('.malema-x-portrait').getBoundingClientRect(),r=link.getBoundingClientRect();
        const photo=link.querySelector('img').getBoundingClientRect();
        const points=[[.5,.35],[.5,.65],[.15,.85],[.85,.85]];
        return {full:Math.abs(r.width-card.width)<=3&&Math.abs(r.height-card.height)<=3,
          photoCovers:Math.abs(photo.width-r.width)<=1&&Math.abs(photo.height-r.height)<=1,
          clickable:points.every(([x,y])=>link.contains(document.elementFromPoint(r.left+r.width*x,r.top+r.height*y)))};
      });
      assert.equal(portraitLayout.full,true,'Profile link should fill the entire portrait above the post links');
      assert.equal(portraitLayout.photoCovers,true,'Image should fill the clickable portrait');
      assert.ok(await xCard.evaluate(card=>{
        const r=card.getBoundingClientRect(),caption=card.querySelector('.malema-x-caption').getBoundingClientRect();
        return caption.top>=r.top+r.height*.74;
      }),'X portrait obstructed by headline or posts');
      const previews=xCard.locator('.malema-post');
      assert.equal(await previews.count(),2);
      const postLinks=await previews.evaluateAll(links=>links.map(a=>({
        url:a.href,excerpt:a.querySelector('span').textContent,day:a.querySelector('time').dateTime,
        fits:a.scrollWidth<=a.clientWidth+1 && a.scrollHeight<=a.clientHeight+1
      })));
      assert.ok(postLinks[0].day>=postLinks[1].day);
      for (const post of postLinks) {
        assert.match(post.url,/^https:\/\/x\.com\/Julius_S_Malema\/status\/\d{19}$/);
        assert.ok(post.fits && post.excerpt.length>2);
      }
      assert.equal(await previews.first().isVisible(),true);
      console.log('BROWSER_X_EXCERPTS '+width+'px: two visible, dated post links');
      // Validate real navigation without making an external request.
      if(width===390){
        await context.route('https://x.com/Julius_S_Malema',route=>route.fulfill({contentType:'text/html',body:'<title>Official X profile destination fixture</title>'}));
        const popupPromise=page.waitForEvent('popup');
        await xProfile.click({position:{x:Math.round((await xProfile.boundingBox()).width/2),y:140}});
        const popup=await popupPromise;
        await popup.waitForURL('https://x.com/Julius_S_Malema');
        assert.equal(await popup.title(),'Official X profile destination fixture');
        await popup.close();
        for (const [i,post] of postLinks.entries()) {
          await context.route(post.url,route=>route.fulfill({contentType:'text/html',body:'<title>X destination fixture</title>'}));
          const opened=page.waitForEvent('popup');
          await previews.nth(i).click();
          const destination=await opened;
          await destination.waitForURL(post.url);
          await destination.close();
        }
      }
      console.log('BROWSER_X_PORTRAIT '+JSON.stringify({width,...portraitLayout}));

      if(width===390){
        // Isolated mock of the official widget: verifies activation and refresh
        // without fetching, inventing or publishing any public person's posts.
        let xMode='working',widgetCalls=0;
        await page.route('https://platform.twitter.com/widgets.js',route=>{
          widgetCalls++;
          if(xMode==='offline')return route.abort('internetdisconnected');
          return route.fulfill({contentType:'application/javascript',body:
            'window.twttr={ready:fn=>fn({widgets:{createTimeline:(src,host,options)=>{if(src.screenName!=="Julius_S_Malema"||!options.dnt)throw Error("Incorrect source");const frame=document.createElement("iframe");frame.title="Widget fixture";frame.srcdoc="<p>Widget test only</p>";host.append(frame);return Promise.resolve(frame)}}})};'
          });
        });
        await page.locator('#malemaXLoad').click();
        await page.waitForFunction(()=>document.getElementById('malemaXStatus').textContent.includes('Timeline supplied by X'));
        assert.equal(widgetCalls,1);
        assert.equal(await xCard.locator('iframe').count(),1);
        assert.equal(await xCard.locator('iframe').getAttribute('sandbox'),'allow-scripts allow-popups allow-popups-to-escape-sandbox');
        await page.waitForTimeout(5);
        xMode='offline';
        await page.locator('#malemaXRefresh').click();
        await page.waitForFunction(()=>document.getElementById('malemaXStatus').textContent.includes('timeline unavailable'));
        assert.equal(widgetCalls,2);
        assert.equal(await previews.last().isVisible(),true);
        assert.equal(await xCard.locator('a[href="https://x.com/Julius_S_Malema"]').last().isVisible(),true);
        await page.locator('#malemaXStop').click();
        assert.equal(await xCard.locator('iframe').count(),0);
        assert.equal(await page.locator('#malemaXLoad').isVisible(),true);
        assert.equal(await page.evaluate(()=>document.activeElement.id),'malemaXLoad');
        console.log('BROWSER_X_TIMELINE opt-in, isolated widget, refresh, outage, stop and source link passed');
      }


      // The active search must apply to cards added by a live refresh.
      const search=page.locator('#portalSearchInput');
      const marker='NEF-browser-smoke-marker';
      await search.fill(marker);
      await page.waitForFunction(()=>document.getElementById('searchStatus')?.textContent.includes('No items matched'));
      await page.evaluate(marker=>{
        for(const [id,text] of [['browser-test-match',marker],['browser-test-no-match','Unrelated fixture']]){
          const card=document.createElement('article');card.id=id;
          card.setAttribute('data-searchable','');card.textContent=text;
          document.getElementById('latestNewsMsnGrid').appendChild(card);
        }
      },marker);
      await page.waitForFunction(()=>document.getElementById('searchStatus')?.textContent.includes('Showing 1 matching item'));
      assert.equal(await page.locator('#browser-test-match').isVisible(),true);
      assert.equal(await page.locator('#browser-test-no-match').isVisible(),false);
      await page.locator('#portalSearchClear').click();
      assert.equal(await page.locator('#browser-test-no-match').isVisible(),true);
      await page.evaluate(()=>{document.getElementById('browser-test-match').remove();document.getElementById('browser-test-no-match').remove();});

      assert.equal(await page.locator('html').getAttribute('data-portal-motion'),'paused');
      assert.equal(await page.locator('#portalMotionToggle').isDisabled(),true);

      await page.locator('#heroSlideLink').click();
      assert.equal(await page.locator('#articleReaderTitle').textContent(),expectedLead.title);
      await page.keyboard.press('Escape');
      await page.locator('#heroMode').click();
      // Shortcuts are deterministic, accessible and open the actual article reader.
      const dot0=page.locator('.hero-dot[data-slide="0"]'), dot1=page.locator('.hero-dot[data-slide="1"]');
      await dot0.click();
      const firstTitle=await page.locator('#heroSlideTitle').innerText();
      assert.equal(await dot0.getAttribute('aria-pressed'),'true');
      await dot1.click();
      assert.notEqual(await page.locator('#heroSlideTitle').innerText(),firstTitle);
      assert.equal(await dot1.getAttribute('aria-pressed'),'true');
      await dot0.click();
      assert.equal(await page.locator('#heroSlideTitle').innerText(),firstTitle);
      if (width===390) {
        // Actual Chromium touch input, not a manufactured click on arrows.
        const session=await context.newCDPSession(page);
        try {
          for (const [surface,indicator] of [
            ['heroSlideLink','heroSlideTitle'],
            ['saNewsSlideMediaBtn','saNewsSlideCount'],
            ['adSlideMediaLink','adSlideCount'],
          ]) {
            if (indicator==='saNewsSlideCount' && await page.locator('#saNewsSlideDots button').count()===1) {
              assert.equal(await page.locator('#saNewsSlideCount').innerText(),'1 / 1');
              continue;
            }
            const target=page.locator('#'+surface);
            await target.scrollIntoViewIfNeeded();
            const box=await target.boundingBox();
            assert.ok(box && box.width>100 && box.height>40,surface+' touch target');
            const previous=await page.locator('#'+indicator).innerText();
            const y=Math.round(box.y+box.height*.32);
            const points=[.78,.65,.49,.34,.20].map(r=>({x:Math.round(box.x+box.width*r),y}));
            const popupCount=context.pages().length;
            await session.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[points[0]]});
            for (const point of points.slice(1)) {
              await session.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[point]});
            }
            await session.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
            await page.waitForFunction(({indicator,previous})=>document.getElementById(indicator)?.innerText!==previous,{indicator,previous},{timeout:4000});
            assert.equal(await page.locator('#articleReaderModal').isVisible(),false,surface+' swipe opened an article');
            assert.equal(context.pages().length,popupCount,surface+' swipe opened a link');
          }
          console.log('BROWSER_MOTION_TOUCH three carousels passed');
        } finally { await session.detach(); }
        await dot0.click();
      }
      await page.locator('#heroSlideLink').click();
      await page.locator('#articleReaderModal').waitFor({state:'visible'});
      assert.equal(await page.locator('#articleReaderModal .story-share').getAttribute('data-url'),
        'https://www.nef123123.co.za'+new URL(page.url()).pathname);
      assert.equal(await page.evaluate(()=>document.activeElement.id),'closeArticleModal');
      const modalSave=page.locator('#articleReaderModal [data-save-story]');
      await modalSave.click();
      const shortcut=page.locator('.archive-shortcuts [data-saved-link]');
      assert.equal(await shortcut.textContent(),'Saved (1)');
      assert.ok(await shortcut.isVisible());
      await modalSave.click();
      assert.ok(await shortcut.isHidden());
      await page.locator('#closeArticleModal').focus();
      await page.keyboard.press('Shift+Tab');
      assert.equal(await page.evaluate(()=>document.activeElement.id),'closeArticleModalFooter');
      await page.keyboard.press('Tab');
      assert.equal(await page.evaluate(()=>document.activeElement.id),'closeArticleModal');
      await page.keyboard.press('Escape');
      await page.locator('#articleReaderModal').waitFor({state:'hidden'});
      assert.equal(await page.evaluate(()=>document.activeElement.id),'heroSlideLink');
      await page.locator('#heroMode').click();
      assert.equal(await page.locator('#heroSlideTitle').textContent(),expectedLead.title);

      // A story wrapper must not hide its nested links or buttons from assistive technology.
      const nestedStoryControls=await page.locator('.story-body-clickable').evaluateAll(bodies=>bodies.filter(body=>
        (body.hasAttribute('role') || body.tabIndex>=0) &&
        body.querySelector('a[href], button, input, select, textarea, [tabindex="0"]')
      ).map(body=>body.id||body.className));
      assert.deepEqual(nestedStoryControls,[]);
      if(width===390){
        for(const [container,indicator] of [['#saNewsSlideDots','#saNewsSlideCount'],['#adSlideDots','#adSlideCount']]){
          const group=page.locator(container);
          const buttons=group.locator('button');
          if (container==='#saNewsSlideDots' && await buttons.count()===1) {
            assert.equal(await page.locator(indicator).innerText(),'1 / 1');
            continue;
          }
          assert.ok(await buttons.count()>=2);
          const before=await page.locator(indicator).innerText();
          const inactiveIndex=await buttons.evaluateAll(nodes=>nodes.findIndex(node=>node.getAttribute('aria-pressed')==='false'));
          assert.ok(inactiveIndex>=0);
          const inactive=buttons.nth(inactiveIndex);
          await inactive.press('Space');
          await page.waitForFunction(({indicator,before})=>document.querySelector(indicator).innerText!==before,{indicator,before});
          assert.equal(await inactive.getAttribute('aria-pressed'),'true');
          assert.equal(await group.locator('button[aria-pressed="true"]').count(),1);
        }
        // Region and sport-category buttons work by keyboard, not only pointer taps.
        for(const [group,selector] of [['#saPropertyTabs','[data-sa-filter="cape"]'],['#saOtherSportTabs','[data-sa-sport="rugby"]']]){
          const list=page.locator(group);
          await list.locator(selector).press('Enter');
          assert.equal(await list.locator(selector).getAttribute('aria-pressed'),'true');
          assert.equal(await list.locator('button[aria-pressed="true"]').count(),1);
          assert.equal(await list.locator(selector).evaluate(el=>document.activeElement===el),true);
          await list.locator('button').first().press('Space');
          assert.equal(await list.locator('button').first().getAttribute('aria-pressed'),'true');
        }
        const controls=[
          page.locator('#saNewsSlideMediaBtn'),
          page.locator('#africaFocusGrid .msn-card-media-link').first(),
          page.locator('#latestNewsMsnGrid [data-live-trending-card="true"] .story-article-link').first(),
          page.locator('#latestNewsMsnGrid [data-live-trending-card="true"] .msn-card-media-link').first(),
        ];
        for(const trigger of controls){
          await trigger.focus();
          await trigger.press('Enter');
          await page.locator('#articleReaderModal').waitFor({state:'visible'});
          assert.equal(await page.evaluate(()=>document.activeElement.id),'closeArticleModal');
          await page.keyboard.press('Escape');
          await page.locator('#articleReaderModal').waitFor({state:'hidden'});
          assert.equal(await trigger.evaluate(el=>document.activeElement===el),true,'Article reader must restore focus to its activating control');
        }
        await page.locator('#africaFocusGrid .msn-card-media-link').first().click({position:{x:20,y:25}});
        await page.locator('#articleReaderModal').waitFor({state:'visible'});
        await page.keyboard.press('Escape');
        assert.ok(await page.locator('#africaFocusGrid .msn-card-media-link').first()
          .evaluate(el=>el===document.activeElement));
        console.log('BROWSER_ACCESSIBLE_CARD_ACTIONS keyboard and pointer passed');
      }

      for(const [trigger,modal,close] of [
        ['weatherCompactTrigger','weatherDetailModal','closeWeatherModal'],
        ['marketsCompactTrigger','marketsDetailModal','closeMarketsModal'],
      ]){
        await page.locator('#'+trigger).click();
        await page.locator('#'+modal).waitFor({state:'visible'});
        assert.equal(await page.evaluate(()=>document.activeElement.id),close);
        if(width===390)await auditSemantics(page,modal);
        await page.keyboard.press('Escape');
        await page.locator('#'+modal).waitFor({state:'hidden'});
        assert.equal(await page.evaluate(()=>document.activeElement.id),trigger);
      }

      await page.locator('#openConsentSettingsBtn').click();
      await page.locator('#nefConsentModal').waitFor({state:'visible'});
      if(width===390)await auditSemantics(page,'consent settings');
      await page.keyboard.press('Escape');
      await page.locator('#nefConsentModal').waitFor({state:'hidden'});
      if (width===390) {
        // Exercise the real built page on a failed refresh, unchanged edition and
        // a newer edition. Fixtures are isolated to this browser context.
        const refresh=page.locator('#liveWireRefreshBtn');
        const badge=page.locator('#liveWireUpdatedBadge');
        const cards=page.locator('#latestNewsMsnGrid [data-live-trending-card="true"]');
        const count=await cards.count();
        const original=await cards.first().getAttribute('data-wire-id');
        await cards.first().evaluate(el=>el.dataset.qaRetained='true');
        const snapshot=await (await page.request.get(origin+'/data/live-trending-wire.json')).json();
        let mode='offline';
        const update=structuredClone(snapshot);
        const visibleIds=await cards.evaluateAll(nodes=>nodes.map(el=>el.dataset.wireId));
        const changed=update.items.find(item=>item.desk==='Breaking News Wire'&&visibleIds.includes(String(item.id)));
        assert.ok(changed,'Visible wire item for test fixture');
        changed.title+=' [QA refreshed]';
        update.updatedAt=new Date(Date.parse(snapshot.updatedAt)+1).toISOString();
        let requests=0;
        await page.route('**/data/live-trending-wire.json',async route=>{
          requests++;
          await new Promise(resolve=>setTimeout(resolve,150));
          if(mode==='offline')return route.fulfill({status:503,body:'Test publisher outage'});
          return route.fulfill({json:mode==='same'?snapshot:mode==='saved'?{...snapshot,liveFetched:false,staleFallback:true,partialRefresh:false}:mode==='partial'?{...snapshot,liveFetched:true,staleFallback:false,partialRefresh:true}:update});
        });
        await refresh.click();
        await page.waitForFunction(()=>document.getElementById('liveWireUpdatedBadge').textContent.includes('Refresh unavailable'));
        assert.equal(await cards.count(),count);
        assert.equal(await cards.first().getAttribute('data-wire-id'),original);
        assert.equal(await cards.first().getAttribute('data-qa-retained'),'true');
        await page.waitForFunction(()=>!document.getElementById('liveWireRefreshBtn').disabled);
        mode='same';
        await refresh.click();
        await page.waitForFunction(()=>!document.getElementById('liveWireRefreshBtn').disabled&&!document.getElementById('liveWireUpdatedBadge').textContent.includes('Refresh unavailable'));
        assert.equal(await cards.first().getAttribute('data-qa-retained'),'true','Identical feed must not rebuild cards');
        mode='saved';
        await refresh.click();
        await page.waitForFunction(()=>document.getElementById('liveWireUpdatedBadge').textContent.includes('Source refresh unavailable'));
        assert.equal(await cards.first().getAttribute('data-qa-retained'),'true');
        await page.waitForFunction(()=>!document.getElementById('liveWireRefreshBtn').disabled);
        mode='partial';
        await refresh.click();
        await page.waitForFunction(()=>document.getElementById('liveWireUpdatedBadge').textContent.includes('Partial source refresh'));
        assert.equal(await cards.first().getAttribute('data-qa-retained'),'true');
        await page.waitForFunction(()=>!document.getElementById('liveWireRefreshBtn').disabled);
        mode='new';
        await refresh.click();
        await page.waitForFunction(()=>document.getElementById('latestNewsMsnGrid').textContent.includes('[QA refreshed]'));
        assert.equal(await cards.first().getAttribute('data-qa-retained'),null);
        assert.equal(requests,5);
        assert.equal(await assistance.count(),1);
        assert.equal(await assistance.getAttribute('data-qa-retained'),'true','Live refresh must preserve the permanent EFF assistance card');
        assert.equal(await xCard.count(),1);
        assert.equal(await xCard.getAttribute('data-qa-retained'),'true','Live wire refresh must preserve X card');
        assert.equal(await xCard.evaluate(el=>el.previousElementSibling?.id),'effAssistanceCard');
        const notice = page.locator('#wireNotice');
        assert.equal(await notice.isVisible(),false,'Old editions and headline edits do not trigger news notices');
        const freshTitle='Test report about local schools and community libraries';
        const freshPhoto='https://media.citizen.co.za/qa-schools.jpg';
        await page.route(freshPhoto,route=>route.fulfill({path:'public/assets/nef123123-logo.svg',contentType:'image/svg+xml'}));
        update.items.unshift({...changed,imageUrl:freshPhoto,id:'qa-schools',slug:null,title:freshTitle,summary:'School library fixture',
          paragraphs:['School library fixture'],priority:'critical',category:'SOUTH AFRICA',url:'https://www.citizen.co.za/news/qa-schools/',
          externalUrl:'https://www.citizen.co.za/news/qa-schools/',publishedAt:new Date(Date.now()-1000).toISOString()});
        update.liveFetched=true;
        update.staleFallback=false;
        update.updatedAt=new Date().toISOString();
        await refresh.click();
        await notice.waitFor({state:'visible',timeout:5000});
        assert.equal(await notice.locator('.notice-story').innerText(),freshTitle);
        assert.equal(await page.locator('#heroSlideTitle').textContent(),freshTitle);
        assert.equal(await page.locator('#heroSlideLink').getAttribute('href'),update.items[0].externalUrl);
        assert.equal(await page.locator('#saNewsSlideTitle').textContent(),freshTitle);
        for (const id of ['heroSlideImg','saNewsSlideImg']) {
          await page.locator('#'+id).evaluate(img=>img.decode());
          assert.equal(await page.locator('#'+id).getAttribute('src'),freshPhoto);
        }
        await notice.locator('.notice-story').click();
        await page.locator('#articleReaderModal').waitFor({state:'visible'});
        assert.equal(await page.locator('#articleReaderTitle').innerText(),freshTitle);
        await page.keyboard.press('Escape');
        await notice.locator('.notice-dismiss').click();
        assert.equal(await notice.isVisible(),false);
        await refresh.click();
        await page.waitForFunction(()=>!document.getElementById('liveWireRefreshBtn').disabled);
        assert.equal(await notice.isVisible(),false,'Dismissed notice should stay hidden for the same edition');
        const africa = page.locator('#africaLiveGrid [data-africa-live="true"]');
        assert.equal(await africa.count(), 4);
        const edition = await (await page.request.get(origin+'/data/live-africa.json')).json();
        const features = page.locator('#africaFocusGrid [data-africa-focus="true"]');
        assert.equal(await features.count(),4);
        const beforeFocus = await features.locator('h3').allTextContents();
        const oldHeadline = await africa.first().locator('h3').textContent();
        const africaRefresh = page.locator('#africaRefresh');
        let africaDown = true;
        await page.route('**/data/live-africa.json', route => africaDown
          ? route.fulfill({status:503, body:'Offline'}) : route.fulfill({json:edition}));
        await africaRefresh.click();
        await page.waitForFunction(()=>document.querySelector('#africaUpdated').textContent.includes('unavailable'));
        assert.equal(await africa.first().locator('h3').textContent(), oldHeadline);
        assert.deepEqual(await features.locator('h3').allTextContents(),beforeFocus);
        africaDown = false;
        const changedAt = Date.parse(edition.updatedAt) + 30000;
        const africaTitle = 'QA regional emergency update';
        edition.items.unshift({...edition.items[0], id:'qa-africa', priority:'critical',
          title:africaTitle, publishedAt:new Date(changedAt).toISOString()});
        edition.updatedAt = new Date(changedAt+30000).toISOString();
        await africaRefresh.click();
        await page.waitForFunction(()=>document.querySelector('#africaUpdated').textContent.includes('Breaking'));
        assert.equal(await africa.first().locator('h3').textContent(), africaTitle);
        await africa.first().locator('.msn-card-media-link').click();
        await page.locator('#articleReaderModal').waitFor({state:'visible'});
        assert.equal(await page.locator('#articleReaderTitle').innerText(), africaTitle);
        await page.keyboard.press('Escape');
        assert.equal(await xCard.getAttribute('data-qa-retained'),'true');
        console.log('BROWSER_AFRICA outage, breaking edition, reader and resource cards passed');
        console.log('BROWSER_NEW_REPORT new edition, open, dismiss and repeat checks passed');
        console.log('BROWSER_NEWS_REFRESH outage retained, unchanged edition retained, source status accurate, changed edition applied');
      }
      if (width===768) {
        // Isolated, provider-shaped fixtures exercise success, partial failure and
        // unavailable data in the real production UI; no fixture reaches the site.
        let weatherMode='good';
        const day=new Date().toISOString().slice(0,10);
        const weather={timezone:'Africa/Johannesburg',current:{temperature_2m:22,weather_code:1,is_day:1,relative_humidity_2m:65,apparent_temperature:21,wind_speed_10m:8},daily:{time:[day],temperature_2m_max:[26],temperature_2m_min:[16],weather_code:[1],precipitation_probability_max:[null]}};
        await page.route('https://api.open-meteo.com/v1/forecast?**',async route=>{
          const url=new URL(route.request().url());
          if(weatherMode==='bad')return route.fulfill({json:{current:{},daily:{}}});
          if(url.searchParams.get('latitude').includes(','))return route.fulfill({json:Array.from({length:url.searchParams.get('latitude').split(',').length},()=>weather)});
          return route.fulfill({json:weather});
        });
        await page.locator('#weatherCompactTrigger').click();
        const city=page.locator('.weather-city-tab[data-city-key="cape-town"]');
        await city.press('Enter');
        assert.equal(await city.getAttribute('aria-pressed'),'true');
        assert.equal(await page.locator('#weatherCityTabs button[aria-pressed="true"]').count(),1);
        await page.locator('#weatherRefreshBtn').click();
        await page.waitForFunction(()=>document.getElementById('weatherTempMain').textContent.includes('22'));
        assert.equal(await page.locator('#weatherRainChance').innerText(),'—');
        weatherMode='bad';
        await page.locator('#weatherRefreshBtn').click();
        await page.waitForFunction(()=>document.getElementById('weatherUpdatedText').textContent.includes('Last known'));
        assert.ok((await page.locator('#weatherTempMain').innerText()).includes('22'));
        await page.locator('.weather-unit-btn[data-unit="f"]').click();
        assert.ok((await page.locator('#weatherUpdatedText').innerText()).includes('Last known'));
        assert.ok((await page.locator('#weatherCompactMeta').textContent()).includes('Last known'));
        await page.keyboard.press('Escape');

        let marketMode='good';
        const date1=new Date(Date.now()-86400000).toISOString().slice(0,10);
        const date0=new Date(Date.now()-172800000).toISOString().slice(0,10);
        const rates=ZAR=>({ZAR,EUR:.9,GBP:.8,NGN:1600,KES:130,JPY:150});
        await page.route('https://api.frankfurter.dev/**',route=>marketMode==='offline'?route.fulfill({status:503,body:'Fixture outage'}):route.fulfill({json:{base:'USD',rates:{[date0]:rates(16),[date1]:rates(marketMode==='partial'?19:17)}}}));
        await page.route('https://open.er-api.com/**',route=>marketMode==='good'?route.fulfill({json:{result:'success',base_code:'USD',rates:rates(17.5)}}):route.fulfill({status:503,body:'Fixture outage'}));
        await page.route('https://api.coingecko.com/**',route=>marketMode==='good'?route.fulfill({json:{'pax-gold':{usd:2300,zar:40000},bitcoin:{usd:60000,zar:1050000},ethereum:{usd:3000,zar:52000}}}):route.fulfill({json:{bitcoin:{usd:0,zar:null}}}));
        await page.locator('#marketsCompactTrigger').click();
        await page.locator('#marketsRefreshBtn').click();
        await page.waitForFunction(()=>document.getElementById('marketsQuoteGrid').textContent.includes('PAX Gold'));
        const btc=page.locator('.market-quote-card').filter({hasText:'Bitcoin'}).locator('.market-quote-price');
        const usdBtc=await btc.innerText();
        assert.notEqual(usdBtc,'--');
        marketMode='partial';
        await page.locator('#marketsRefreshBtn').click();
        await page.waitForFunction(()=>document.getElementById('marketsUpdatedText').textContent.includes('SOME SAVED'));
        assert.equal(await btc.innerText(),usdBtc);
        assert.ok((await page.locator('#marketSourceStatus').innerText()).includes('Frankfurter'));
        await page.locator('.markets-curr-btn[data-currency="zar"]').click();
        const usdPair=page.locator('.market-quote-card').filter({hasText:'US Dollar to Rand'}).locator('.market-quote-price');
        const beforeOutage=await usdPair.innerText();
        assert.ok(beforeOutage.includes('19'));
        marketMode='offline';
        await page.locator('#marketsRefreshBtn').click();
        await page.waitForFunction(()=>document.getElementById('marketsUpdatedText').textContent.includes('LAST DISPLAYED VALUES'));
        assert.equal(await usdPair.innerText(),beforeOutage);
        await page.keyboard.press('Escape');

        let scoresAvailable=true;
        const leagueFixture={id:'qa-match',date:day+'T14:00:00Z',status:{type:{state:'in'},displayClock:'45:00'},competitions:[{competitors:[{homeAway:'home',team:{shortDisplayName:'QA Home'}},{homeAway:'away',team:{shortDisplayName:'QA Away'},score:'2'}]}]};
        await page.route('https://site.web.api.espn.com/apis/site/v2/sports/soccer/eng.1/scoreboard**',route=>scoresAvailable?route.fulfill({json:{events:[leagueFixture]}}):route.fulfill({status:503,body:'Fixture outage'}));
        await page.route('https://site.web.api.espn.com/apis/site/v2/sports/soccer/eng.1/news**',route=>route.fulfill({json:{articles:[{headline:'QA sport report',description:'Test fixture',published:new Date().toISOString(),links:{web:{href:'https://example.com/qa-sport'}}}]}}));
        await page.locator('.sport-tab[data-league="eng-pl"]').press('Enter');
        assert.equal(await page.locator('.sport-tab[data-league="eng-pl"]').getAttribute('aria-pressed'),'true');
        assert.equal(await page.locator('.sport-league-tabs button[aria-pressed="true"]').count(),1);
        await page.waitForFunction(()=>document.getElementById('sportMatchesList').textContent.includes('QA Home'));
        const scoreRows=page.locator('#sportMatchesList .sport-team-score');
        assert.equal(await scoreRows.nth(0).innerText(),'—');
        assert.equal(await scoreRows.nth(1).innerText(),'2');
        scoresAvailable=false;
        await page.locator('#sportRefreshBtn').click();
        await page.waitForFunction(()=>document.getElementById('sportBoardUpdated').textContent.includes('SOME SAVED'));
        assert.equal(await scoreRows.nth(1).innerText(),'2');
        assert.equal(await page.locator('#sportMatchesList .sport-match-status.is-live').count(),0);
        assert.ok((await page.locator('#sportMatchesList .sport-match-status').innerText()).includes('LAST REPORTED'));
        console.log('BROWSER_WIDGET_REFRESH weather missing value/retention, markets partial retention, sport score retention passed');
      }
      if (width===1366) {
        const toggle=page.locator('#portalMotionToggle');
        await page.emulateMedia({reducedMotion:'no-preference'});
        await page.waitForFunction(()=>document.documentElement.dataset.portalMotion==='enabled');
        assert.equal(await emblemMotion(),'eff-float');
        const hero=page.locator('#top-stories .msn-hero-card');
        await hero.evaluate(el=>el.scrollIntoView({block:'center',behavior:'instant'}));
        await page.mouse.move(1,1);
        // Ensure the hero is actually the hit target and not behind the sticky header.
        await page.waitForFunction(()=>{
          const card=document.querySelector('.msn-hero-card'), r=card.getBoundingClientRect();
          return card.contains(document.elementFromPoint(r.left+r.width*.7,r.top+r.height*.3));
        },null,{timeout:5000});
        const box=await hero.boundingBox();
        console.log('BROWSER_MOTION_ENV '+JSON.stringify(await page.evaluate(()=>{
          const card=document.querySelector('.msn-hero-card'),r=card.getBoundingClientRect();
          return {fine:matchMedia('(hover: hover) and (pointer: fine)').matches, reduced:matchMedia('(prefers-reduced-motion: reduce)').matches, rect:{x:r.x,y:r.y,w:r.width,h:r.height},hit:document.elementFromPoint(r.left+r.width*.7,r.top+r.height*.3)?.outerHTML.slice(0,150)};
        })));
        await page.mouse.move(box.x+box.width*.7,box.y+box.height*.3,{steps:6});
        await page.waitForFunction(()=>document.querySelector('.msn-hero-card')?.classList.contains('nef-depth-active'),null,{timeout:5000});
        await page.waitForFunction(()=>getComputedStyle(document.querySelector('.msn-hero-card')).transform!=='none',null,{timeout:5000});
        assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth+1),'Tilt introduced overflow');
        await page.mouse.move(1,1);
        await page.waitForFunction(()=>!document.querySelector('.msn-hero-card')?.classList.contains('nef-depth-active'));
        await toggle.click();
        assert.equal(await toggle.innerText(),'Resume');
        assert.equal(await emblemMotion(),'none');
        assert.equal(await page.locator('html').getAttribute('data-portal-motion'),'paused');
        assert.equal(await page.evaluate(()=>sessionStorage.getItem('nef123123.motion.paused')),'1');
        const pausedBox=await hero.boundingBox();
        await page.mouse.move(pausedBox.x+pausedBox.width*.7,pausedBox.y+pausedBox.height*.3);
        assert.equal(await hero.evaluate(el=>el.classList.contains('nef-depth-active')),false);
        await toggle.click();
        assert.equal(await toggle.innerText(),'Pause');
        assert.equal(await page.locator('html').getAttribute('data-portal-motion'),'enabled');
        await page.emulateMedia({reducedMotion:'reduce'});
        await page.waitForFunction(()=>document.documentElement.dataset.portalMotion==='paused');
        assert.equal(await toggle.isDisabled(),true);
        console.log('BROWSER_MOTION_DESKTOP depth, pause/resume and device preference passed');
        // Leave the hero during normal-motion browsing. No hidden slide should
        // advance (and consequently load another image) during its 5.5/6s tick.
        await page.emulateMedia({reducedMotion:'no-preference'});
        await page.locator('#sport').evaluate(el=>el.scrollIntoView({block:'start',behavior:'instant'}));
        await page.evaluate(()=>document.activeElement?.blur());
        await page.mouse.move(1,1);
        await page.waitForFunction(()=>document.querySelector('.msn-hero-card').getBoundingClientRect().bottom<0&&document.getElementById('adSlideBoardCard').getBoundingClientRect().bottom<0);
        const offscreenBefore=await Promise.all(['heroSlideTitle','adSlideCount','saNewsSlideCount'].map(id=>page.locator('#'+id).innerText()));
        await page.waitForTimeout(6400);
        const offscreenAfter=await Promise.all(['heroSlideTitle','adSlideCount','saNewsSlideCount'].map(id=>page.locator('#'+id).innerText()));
        assert.deepEqual(offscreenAfter,offscreenBefore,'Offscreen slides advanced');
        assert.ok(feedRequests.some(url=>url.includes('site.web.api.espn.com')),'Sports feeds did not start when the section was visited');
        console.log('BROWSER_OFFSCREEN_CAROUSELS all three stayed still');

      }
      assert.equal(await page.locator('#join .nef-follow-links a').count(),4);
      const sponsor = page.locator('#advertise .sponsor-action a');
      const contact = new URL(await sponsor.getAttribute('href'));
      assert.equal(contact.protocol,'mailto:');
      assert.equal(contact.pathname,'info@nef123123.co.za');
      assert.ok(contact.searchParams.get('body').includes('Campaign goal'));
      assert.ok(await sponsor.evaluate(el=>el.getBoundingClientRect().height>=44));
      const link=page.locator('.archive-shortcuts a[href="/news/?topic=parliament"]');
      await link.click();
      await page.locator('.archive-topics [aria-current="page"]').waitFor({state:'visible'});
      const visible=page.locator('.archive-card:visible');
      const allCount=await page.locator('.archive-card').count();
      assert.ok(await visible.count()>0 && await visible.count()<allCount);
      assert.ok(await visible.evaluateAll(items=>items.every(el=>el.dataset.topics.split(' ').includes('parliament'))));
      await page.locator('[data-topic="economy"]').click();
      assert.equal(new URL(page.url()).searchParams.get('topic'),'economy');
      await page.goBack();
      assert.equal(await page.locator('.archive-topics [aria-current="page"]').getAttribute('data-topic'),'parliament');
      await page.locator('#archiveSearch').fill('zzzz-no-such-story');
      assert.equal(await visible.count(),0);
      assert.match(await page.locator('#archiveCount').textContent(),/No matching stories/);
      await page.locator('#archiveClear').click();
      assert.equal(await visible.count(),allCount);
      const headlines = page.locator('.archive-bulletin');
      await headlines.locator('a').first().waitFor({state:'visible'});
      assert.equal(await headlines.locator('h2').textContent(),'Latest news');
      await page.locator('[data-topic="africa"]').click();
      assert.equal(await headlines.locator('h2').textContent(),'Latest from Africa');
      assert.match(await headlines.locator('a').first().getAttribute('href'),/^https:\/\//);
      await page.locator('#archiveClear').click();
      await page.locator('#archiveSearch').fill('Stokvels');
      assert.equal(await headlines.isVisible(),false);
      assert.ok(await visible.count()>0 && await visible.count()<allCount);
      assert.ok(!page.url().includes('Stokvels'));
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'Archive width '+width);
      console.log('BROWSER_ARCHIVE '+width+'px topic, back, empty result, reset, search and sponsor link passed');
      const canonical='https://www.nef123123.co.za/news/stokvels-and-savings-circles';
      await page.addInitScript(()=>{
        Object.defineProperty(navigator,'share',{value:async payload=>{window.testPayload=payload}});
        Object.defineProperty(navigator,'clipboard',{value:{writeText:async url=>{
          if(window.blockClipboard)throw Error('Denied');
          window.testCopied=url;
        }}});
      });
      await page.goto(origin+'/news/stokvels-and-savings-circles?utm_source=test&private=ignored#example');
      const group=page.locator('.story-share');
      await group.locator('[data-copy]').waitFor({state:'visible',timeout:6000});
      assert.equal(await group.getAttribute('data-url'),canonical);
      assert.ok(await group.evaluate(el=>[...el.querySelectorAll('a,button')].every(item=>{
        const b=item.getBoundingClientRect();
        return b.left>=0&&b.right<=innerWidth+1&&b.height>=44;
      })),'Sharing buttons fit at '+width+'px');
      const wa=new URL(await group.locator('.share-wa').getAttribute('href'));
      const fb=new URL(await group.locator('.share-fb').getAttribute('href'));
      assert.equal(wa.hostname,'wa.me');
      assert.equal(fb.hostname,'www.facebook.com');
      assert.equal(wa.searchParams.get('text'),(await page.locator('h1').textContent()).trim()+'\n'+canonical+'?utm_source=whatsapp&utm_medium=social&utm_campaign=reader_share');
      assert.equal(fb.searchParams.get('u'),canonical+'?utm_source=facebook&utm_medium=social&utm_campaign=reader_share');
      await group.locator('[data-native]').click();
      assert.equal(await page.evaluate(()=>window.testPayload.url),canonical);
      await group.locator('[data-copy]').click();
      assert.equal(await page.evaluate(()=>window.testCopied),canonical);
      await page.evaluate(()=>{window.blockClipboard=true});
      await group.locator('[data-copy]').click();
      await group.locator('input').waitFor({state:'visible'});
      assert.equal(await group.locator('input').inputValue(),canonical);
      const nextStory=page.locator('.read-on-story');
      assert.equal(await nextStory.getAttribute('href'),'/news/african-owned-supply-chains');
      assert.equal(await page.locator('.read-on-follow').getAttribute('href'),'https://www.facebook.com/Nef1231231');
      assert.ok(await page.locator('.read-on').evaluate(el=>[...el.querySelectorAll('a')].every(a=>{
        const b=a.getBoundingClientRect();
        return b.left>=0 && b.right<=innerWidth+1 && b.height>=44 && a.scrollWidth<=a.clientWidth+1;
      })), 'Read next controls fit at '+width+'px');
      const save=group.locator('[data-save-story]');
      const savedLink=group.locator('[data-saved-link]');
      assert.equal(await savedLink.textContent(),'Saved (0)');
      await save.click();
      assert.equal(await savedLink.textContent(),'Saved (1)');
      // An incoming referral, query string and anchor never enter the saved list.
      assert.equal(await page.evaluate(()=>localStorage.getItem('nef.saved-stories.v1')),
        '["stokvels-and-savings-circles"]');
      await savedLink.click();
      await page.waitForURL(origin+'/news/?topic=saved');
      await page.locator('[data-topic="saved"][aria-current="page"]').waitFor();
      assert.equal(await visible.count(),1);
      assert.equal(await visible.locator('h2 a').getAttribute('href'),'/news/stokvels-and-savings-circles');
      assert.ok(await headlines.isHidden());
      assert.deepEqual(await page.locator('.archive-commercial a').evaluateAll(links=>links.map(a=>a.hash)),
        ['#amazonDealsTitle','#advertise']);
      await page.locator('#archiveSearch').fill('missing-query');
      assert.equal(await visible.count(),0);
      await page.locator('#archiveClear').click();
      await visible.first().locator('[data-save-story]').click();
      await page.locator('[data-topic="saved"]').click();
      assert.equal(await visible.count(),2);
      await page.reload();
      await page.locator('[data-topic="saved"][aria-current="page"]').waitFor();
      assert.equal(await visible.count(),2);
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'Saved width '+width);
      await visible.first().locator('[data-save-story]').click();
      assert.equal(await visible.count(),1);
      assert.equal(await page.evaluate(()=>document.activeElement.dataset.saveStory),'stokvels-and-savings-circles');
      await page.keyboard.press('Enter');
      assert.equal(await visible.count(),0);
      assert.match(await page.locator('#archiveCount').textContent(),/No saved stories/);
      assert.equal(await page.evaluate(()=>localStorage.getItem('nef.saved-stories.v1')),null);
      await page.goto(origin+'/news/stokvels-and-savings-circles');
      await page.evaluate(()=>{
        const set=Storage.prototype.setItem;
        Storage.prototype.setItem=function(key,value){
          if(key==='nef.saved-stories.v1')throw new DOMException('Storage full','QuotaExceededError');
          return set.call(this,key,value);
        };
      });
      await save.click();
      assert.match(await group.locator('[role="status"]').textContent(),/Could not update/);
      assert.equal(await savedLink.textContent(),'Saved (0)');
      console.log('BROWSER_READING_LIST '+width+'px modal, archive, search, persistence, removal and blocked storage passed');
      await nextStory.click();
      await page.waitForURL(origin+'/news/african-owned-supply-chains');
      assert.equal(await page.locator('link[rel="canonical"]').getAttribute('href'),
        'https://www.nef123123.co.za/news/african-owned-supply-chains');
      console.log('BROWSER_STORY_SHARE '+width+'px direct links, native share and clipboard fallback passed');
      assert.deepEqual(errors,[],'Uncaught browser errors at '+width+'px: '+errors.join('; '));
      const result={width,height,mobile,scrollWidth:layout.scrollWidth,viewport:layout.viewport,domContentLoadedMs:layout.domContentLoadedMs,loadMs:layout.loadMs,deferredHeroRequests:premature.length,checks:'passed'};
      results.push(result);
      console.log('BROWSER_SMOKE '+JSON.stringify(result));
    } catch (error) {
      console.error('BROWSER_SMOKE_FAILED '+JSON.stringify({width,height,errors,location:page.url(),badge:await page.locator('#liveWireUpdatedBadge').textContent({timeout:1000}).catch(()=>null)}));
      throw error;
    } finally {await context.close();}
  }

  // Advance the browser clock only. No waiting on the live X account or interaction
  // with a real social network is necessary to verify an eight-hour rollover.
  {
    const ctx=await browser.newContext({viewport:{width:390,height:844},timezoneId:'America/New_York',serviceWorkers:'block'});
    try {
      const page=await ctx.newPage();
      const snapshot=await (await page.request.get(origin+'/data/malema-activity.json')).json();
      // Keep the rollover test independent of how many stories the publishers have today.
      const regional=await (await page.request.get(origin+'/data/live-africa.json')).json();
      regional.items=Array.from({length:16},(_,i)=>({
        ...regional.items[0], publishedAt:'2026-12-25T20:00:00Z', id:'qa-focus-'+i, title:'Regional update '+i, summary:'Report',
        url:'https://example.com/africa/'+i, imageUrl:'https://example.com/'+i+'.jpg',
      }));
      delete regional.focus;
      let activity=null;
      await page.route('**/*',route=>{
        const url=new URL(route.request().url());
        if(url.origin!==origin)return route.abort('internetdisconnected');
        if(url.pathname==='/data/live-africa.json')return route.fulfill({json:regional});
        if(url.pathname==='/data/malema-activity.json')return activity
          ? route.fulfill({json:activity}):route.fulfill({status:503,body:'Unavailable'});
        if(url.pathname.startsWith('/api/'))return route.fulfill({status:404,body:'Static hosting'});
        return route.continue();
      });
      const start=Date.parse('2026-12-26T08:00:00+02:00');
      const period=8*60*60*1000;
      await page.clock.install({time:new Date(start-120000)});
      await page.clock.pauseAt(new Date(start-60000));
      await page.goto(origin+'/');
      await page.evaluate(()=>window.nefConsent.essentialOnly());
      const card=page.locator('#malemaXCard');
      const names=['malema-x-portrait','1794523988514','malema-bombshell-names','malema-court-venue'];
      const expectPicture=async step=>{
        const expected=names[(snapshot.photo+step)%names.length];
        await page.waitForFunction(name=>{
          const img=document.querySelector('#malemaXCard .malema-x-photo');
          return img?.currentSrc.includes(name)&&img.complete&&img.naturalWidth>0;
        },expected,{timeout:10000});
        assert.equal(await card.locator('iframe').count(),0);
      };
      const posts=await card.locator('.malema-post').allTextContents();
      await expectPicture(0);
      await page.clock.fastForward(60000);
      await expectPicture(1);
      await page.waitForFunction(()=>document.querySelector('#africaFocusStatus')?.textContent.includes('12:00'));
      const photos=()=>page.locator('#africaFocusGrid img').evaluateAll(nodes=>nodes.map(el=>el.getAttribute('src')));
      const before=await photos();
      assert.equal(before.length,4);
      await page.clock.fastForward(period/2);
      await page.waitForFunction(()=>document.querySelector('#africaFocusStatus')?.textContent.includes('18:00'));
      const after=await photos();
      assert.equal(after.length,4);
      assert.ok(after.every(src=>!before.includes(src)), 'Focus photos must change at the SAST boundary');
      const rows=await page.locator('#africaFocusGrid article').evaluateAll(cards=>cards.map(card=>[
        card.querySelector('h3').textContent, card.querySelector('img').getAttribute('src'),
        card.querySelector('.msn-card-media-link').href
      ]));
      assert.ok(rows.every(([title,img,href])=>regional.items.some(item=>item.title===title&&item.imageUrl===img&&item.url===href)));
      console.log('BROWSER_AFRICA_FOCUS four matched photos, links and headlines rotated at 12:00 SAST');
      await page.clock.fastForward(period/2);
      await expectPicture(2);
      await page.clock.fastForward(period);
      await expectPicture(3);
      await page.reload();
      await expectPicture(3);
      await page.clock.setSystemTime(new Date(start+3*period));
      await page.evaluate(()=>window.dispatchEvent(new Event('pageshow')));
      await expectPicture(4);
      assert.deepEqual(await card.locator('.malema-post').allTextContents(),posts);
      const newer={...snapshot.posts[0],id:String(BigInt(snapshot.posts[0].id)+1n),text:'Test post'};
      activity={photo:(snapshot.photo+1)%4,posts:[newer,snapshot.posts[0]]};
      await card.evaluate(el=>el.scrollIntoView({block:'center',behavior:'instant'}));
      await page.clock.fastForward(61000);
      await expectPicture(5);
      assert.equal(await card.locator('.malema-post span').first().textContent(),newer.text);
      await page.clock.fastForward(period);
      await expectPicture(6);
      assert.equal(await card.locator('.malema-post span').first().textContent(),newer.text);
      console.log('BROWSER_PORTRAIT_CLOCK all four images, SAST, outage, reload, resume, new X activity and next timed change passed');
    } finally {await ctx.close()}
  }

  // Only public reports present in the deployed lookup may use a NEF share URL.
  {
    const ctx=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,serviceWorkers:'block'});
    try {
      const external=[];
      await ctx.route('**/*',route=>{
        const url=new URL(route.request().url());
        if(url.origin!==origin){external.push(url.href);return route.abort('internetdisconnected')}
        if(url.pathname.startsWith('/api/'))return route.fulfill({status:404,body:'Static hosting'});
        return route.continue();
      });
      const home=await ctx.newPage();
      await home.goto(origin+'/');
      await home.locator('#nefConsentBanner [data-consent-action="essential"]').click();
      const links=await (await home.request.get(origin+'/data/report-links.json')).json();
      const report=await ctx.newPage();
      for(const grid of ['#latestNewsMsnGrid','#africaLiveGrid','#africaFocusGrid']){
        const card=home.locator(grid+' [data-desk="Breaking News Wire"][data-wire-id] .msn-card-media-link').first();
        await card.waitFor();
        const source=await card.getAttribute('href');
        assert.match(links[source],/^[a-f0-9]{20}$/);
        await card.click();
        const share=home.locator('#articleReaderModal .story-share');
        await share.waitFor();
        const canonical='https://www.nef123123.co.za/brief/'+links[source]+'/';
        assert.equal(await share.getAttribute('data-url'),canonical);
        assert.equal(await share.locator('[data-save-story]').count(),0);
        const fb=new URL(await share.locator('.share-fb').getAttribute('href'));
        const tracked=fb.searchParams.get('u');
        assert.equal(tracked,canonical+'?utm_source=facebook&utm_medium=social&utm_campaign=reader_share');
        await report.goto(tracked.replace('https://www.nef123123.co.za',origin));
        assert.equal(await report.locator('h1').innerText(),await home.locator('#articleReaderTitle').innerText());
        assert.equal(await report.locator('meta[property="og:url"]').getAttribute('content'),canonical);
        const original=new URL(await report.locator('.brief-original').getAttribute('href'));
        assert.equal(original.origin+original.pathname,new URL(source).origin+new URL(source).pathname);
        assert.ok(await report.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
        assert.equal(await report.locator('script[data-nef-consent-script]').count(),0);
        await home.keyboard.press('Escape');
        await home.locator('#articleReaderModal').waitFor({state:'hidden'});
      }
      await report.evaluate(()=>window.nefConsent.acceptAll());
      assert.equal(await report.locator('script[data-nef-consent-script="ga4"]').count(),1);
      assert.equal(await report.locator('script[data-nef-consent-script="adsense"]').count(),0);
      assert.ok(!external.some(url=>url.startsWith('https://www.facebook.com/sharer/')));
      console.log('BROWSER_REPORT_LINKS news, Africa and focus, share target, publisher, preview and consent passed');
    } finally {await ctx.close()}
  }

  // Block every external request, including Analytics. Inspect the commands
  // queued for GA4 without sending test traffic, email or affiliate clicks.
  {
    const context=await browser.newContext({serviceWorkers:'block'});
    try {
      await context.route('**/*',route=>{
        const url=new URL(route.request().url());
        if(url.origin!==origin)return route.abort('internetdisconnected');
        if(url.pathname.startsWith('/api/'))return route.fulfill({status:404,body:'Static site'});
        return route.continue();
      });
      const page=await context.newPage();
      await page.addInitScript(()=>{
        // Cancel navigation after the document has handled the user's click.
        window.addEventListener('click',e=>{if(e.target.closest('a'))e.preventDefault()});
        window.addEventListener('auxclick',e=>e.preventDefault());
      });
      const events=()=>page.evaluate(()=>window.dataLayer.filter(cmd=>cmd[0]==='event').map(cmd=>[cmd[1],cmd[2]]));
      await page.goto(origin+'/?utm_source=facebook&utm_medium=social&utm_campaign=weekly_brief#news-ads');
      const uk=page.locator('.amazon-stores a').first();
      const de=page.locator('.amazon-stores').getByRole('link',{name:/Amazon Germany/});
      await uk.click();
      assert.deepEqual(await events(),[]);
      await page.evaluate(()=>window.nefConsent.setConsent({analytics:false,advertising:true}));
      await uk.click();
      assert.deepEqual(await events(),[]);
      await page.evaluate(()=>window.nefConsent.setConsent({analytics:true,advertising:false}));
      await uk.focus();
      await page.keyboard.press('Enter');
      await page.getByRole('link',{name:/Amazon US Shop deals/}).click();
      await de.click();
      const product=page.locator('#liveTrendingAdsGrid a[data-market=us]').first();
      const asin=new URL(await product.getAttribute('href')).pathname.split('/')[2];
      await product.locator('h4').click();
      await page.locator('#liveTrendingAdsGrid a[data-market=uk]').first().click();
      await page.locator('#liveTrendingAdsGrid a[data-market=de]').first().click();
      await page.locator('#advertise .sponsor-action a').click();
      await page.locator('.nef-follow-links a').first().click({button:'middle'});
      await uk.evaluate(el=>el.click());
      const send_to='G-LRM7QXKF2Q';
      assert.deepEqual(await events(),[
        ['amazon_uk_click',{send_to,placement:'storefront'}],
        ['amazon_us_click',{send_to,placement:'storefront'}],
        ['amazon_de_click',{send_to,placement:'storefront'}],
        ['amazon_us_click',{send_to,placement:'product_grid',product_asin:asin}],
        ['amazon_uk_click',{send_to,placement:'product_grid'}],
        ['amazon_de_click',{send_to,placement:'product_grid'}],
        ['sponsor_email_click',{send_to,placement:'sponsor_panel'}],
        ['social_profile_click',{send_to,social_platform:'facebook'}],
      ]);
      await page.evaluate(()=>window.nefConsent.withdrawConsent());
      await uk.click();
      await de.click();
      assert.equal((await events()).length,8);
      await page.goto(origin+'/contact.html');
      await page.evaluate(()=>window.nefConsent.setConsent({analytics:true,advertising:false}));
      await page.locator('a[data-sponsor-email]').click();
      await page.locator('a[href="mailto:info@nef123123.co.za"]').first().click();
      assert.deepEqual(await events(),[['sponsor_email_click',{send_to,placement:'contact'}]]);
      await page.evaluate(()=>window.nefConsent.essentialOnly());
      await page.goto(origin+'/news/malema-past-warning-south-africa-water-crisis?utm_source=facebook&utm_medium=social&utm_campaign=water&utm_content=post_a');
      const nextLink=page.locator('.read-on-story'), share=page.locator('.story-share .share-fb');
      await nextLink.click();
      await share.click();
      assert.deepEqual(await events(),[]);
      await page.evaluate(()=>window.nefConsent.setConsent({analytics:true,advertising:false}));
      await nextLink.click();
      await share.click();
      await page.locator('.read-on-follow').click();
      await page.evaluate(()=>window.nefConsent.withdrawConsent());
      await nextLink.click();
      assert.deepEqual(await events(),[
        ['story_continue_click',{send_to,placement:'article_end',next_story:'da-invites-eff-mk-party-municipal-coalition-talks'}],
        ['story_facebook_share_click',{send_to,placement:'article'}],
        ['social_profile_click',{send_to,social_platform:'facebook'}],
      ]);
      console.log('BROWSER_GROWTH opt-in, withdrawal, store, product, sponsor and social events passed');
    } finally { await context.close(); }
  }

  // GitHub Pages can serve the raw root HTML as well as the Vite artifact.
  // Verify native-browser ESM rather than allowing a bundler to hide unsupported
  // static asset imports in the entry module.
  {
    const context=await browser.newContext({viewport:{width:390,height:844},serviceWorkers:'allow'});
    try{
      const page=await context.newPage(),errors=[];
      page.on('pageerror',error=>errors.push(error.message));
      const rawFiles=new Set(['/index.html','/script.js','/news-alerts.js','/saved-stories.js','/story-sharing.js','/live-feed-resilience.js','/portal-motion.js','/styles.css',
        '/src/assets/images/regenerated_image_1794523988514.jpg',
        '/src/assets/images/fao-schwarz-store-b0d0vnini.jpg',
        '/src/assets/images/malema-bombshell-names.jpg',
        '/src/assets/images/regenerated_image_1794535449785.jpg',
        '/src/assets/images/assets/aistudio/image_e921a8c9.png']);
      let widgetCalls=0;
      await page.route('**/*',route=>{
        const url=new URL(route.request().url());
        if(url.href==='https://platform.twitter.com/widgets.js'){
          widgetCalls++;
          return route.fulfill({contentType:'application/javascript',body:'window.twttr={ready:fn=>fn({widgets:{createTimeline:(src,host)=>{if(src.screenName!=="Julius_S_Malema")throw Error("Incorrect source");const frame=document.createElement("iframe");frame.srcdoc="<p>Widget test only</p>";host.append(frame);return Promise.resolve(frame)}}})};'});
        }
        if(url.origin!==origin)return route.abort('internetdisconnected');
        if(url.pathname==='/sw.js')return route.fulfill({contentType:'application/javascript',body:'/* validation only */'});
        if(url.pathname.startsWith('/api/'))return route.fulfill({status:404,body:'Not available'});
        const raw=url.pathname==='/'?'/index.html':url.pathname;
        if(rawFiles.has(raw))return route.fulfill({path:'.'+raw});
        return route.continue();
      });
      await page.goto(origin+'/',{waitUntil:'load'});
      await page.waitForFunction(()=>typeof window.nefAddDynamicHeroSlides==='function',null,{timeout:10000});
      await page.locator('#nefConsentBanner [data-consent-action="essential"]').click();
      await page.locator('#nefConsentBanner').waitFor({state:'hidden'});
      assert.equal(widgetCalls,0,'Raw page must preserve the X opt-in');
      await page.locator('#malemaXLoad').click();
      await page.waitForFunction(()=>document.getElementById('malemaXStatus').textContent.includes('Timeline supplied by X'));
      assert.equal(widgetCalls,1);
      await page.locator('#malemaXStop').click();
      assert.equal(await page.locator('#malemaXFrameHost iframe').count(),0);
      assert.deepEqual(errors,[],'Uncaught errors on the native root page');
      console.log('BROWSER_RAW_ROOT native ESM startup and X activation passed');
    }finally{await context.close();}
  }
  console.log('BROWSER_SMOKE_COMPLETE '+JSON.stringify(results));
} finally {
  if(browser) await browser.close();
  await new Promise((resolve,reject)=>server.httpServer.close(err=>err?reject(err):resolve()));
}
