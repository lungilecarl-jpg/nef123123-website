// Real Chromium smoke test against the built production homepage, with external feeds
// deliberately offline for deterministic layout and interaction checks.
// Run via the isolated Playwright install in website-validation.yml.
import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { preview } from 'vite';

const modulePath = process.env.NEF_PLAYWRIGHT_MODULE;
if (!modulePath) throw new Error('NEF_PLAYWRIGHT_MODULE must point to the isolated Playwright install');
const { chromium } = await import(pathToFileURL(modulePath).href);
const server = await preview({ preview: { host: '127.0.0.1', port: 4173, strictPort: true } });
const origin = 'http://127.0.0.1:4173';
let browser;
const results=[];
try {
  browser = await chromium.launch({
    headless: true,
    ...(process.env.NEF_CHROME_BIN ? { executablePath: process.env.NEF_CHROME_BIN } : {}),
    args: ['--no-sandbox', '--disable-dev-shm-usage'],
  });

  for (const [width,height,mobile] of [[320,720,true],[390,844,true],[768,1024,false],[1366,900,false]]) {
    const context = await browser.newContext({
      viewport: { width, height }, deviceScaleFactor:1, isMobile:mobile, hasTouch:mobile,
      reducedMotion:'reduce', locale:'en-ZA', timezoneId:'Africa/Johannesburg', serviceWorkers:'block',
    });
    const page = await context.newPage();
    const errors=[], imageRequests=[];
    page.on('pageerror', error => errors.push(error.message));
    page.on('request', request => {
      if(request.resourceType()==='image') imageRequests.push(request.url());
    });
    // Same-origin static assets are real build artifacts. Do not contact third-party publishers,
    // advertising services, analytics, image hosts or fake a successful feed response.
    await page.route('**/*', async route => {
      const url=new URL(route.request().url());
      if(url.origin!==origin) return route.abort('internetdisconnected');
      if(url.pathname.startsWith('/api/')) return route.fulfill({status:404,body:'Not available on static hosting'});
      return route.continue();
    });

    try {
      const response=await page.goto(origin+'/',{waitUntil:'load'});
      assert.equal(response.status(),200);
      await page.waitForFunction(()=>typeof window.nefAddDynamicHeroSlides==='function');
      await page.locator('#nefConsentBanner').waitFor({state:'visible'});
      await page.locator('#nefConsentBanner [data-consent-action="essential"]').click();
      await page.locator('#nefConsentBanner').waitFor({state:'hidden'});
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
      const premature=imageRequests.filter(url=>/\/assets\/(?:fao-schwarz-store-b0d0vnini|regenerated_image_1794523988514|malema-bombshell-names)-[A-Za-z0-9_-]+\.jpg(?:\?|$)|Onsite_Fallback_Banner_DT_2880x738_1/.test(url));
      assert.deepEqual(premature,[],'Non-visible hero images were requested before the carousel moved');
      await page.locator('#heroSlideImg').waitFor({state:'visible'});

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
      assert.equal(await page.evaluate(()=>document.activeElement.id),'closeArticleModal');
      await page.keyboard.press('Shift+Tab');
      assert.equal(await page.evaluate(()=>document.activeElement.id),'closeArticleModalFooter');
      await page.keyboard.press('Tab');
      assert.equal(await page.evaluate(()=>document.activeElement.id),'closeArticleModal');
      await page.keyboard.press('Escape');
      await page.locator('#articleReaderModal').waitFor({state:'hidden'});
      assert.equal(await page.evaluate(()=>document.activeElement.id),'heroSlideLink');

      for(const [trigger,modal,close] of [
        ['weatherCompactTrigger','weatherDetailModal','closeWeatherModal'],
        ['marketsCompactTrigger','marketsDetailModal','closeMarketsModal'],
      ]){
        await page.locator('#'+trigger).click();
        await page.locator('#'+modal).waitFor({state:'visible'});
        assert.equal(await page.evaluate(()=>document.activeElement.id),close);
        await page.keyboard.press('Escape');
        await page.locator('#'+modal).waitFor({state:'hidden'});
        assert.equal(await page.evaluate(()=>document.activeElement.id),trigger);
      }

      await page.locator('#openConsentSettingsBtn').click();
      await page.locator('#nefConsentModal').waitFor({state:'visible'});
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
        update.updatedAt=new Date(Date.parse(snapshot.updatedAt)+60000).toISOString();
        let requests=0;
        await page.route('**/data/live-trending-wire.json',async route=>{
          requests++;
          await new Promise(resolve=>setTimeout(resolve,150));
          if(mode==='offline')return route.fulfill({status:503,body:'Test publisher outage'});
          return route.fulfill({json:mode==='same'?snapshot:update});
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
        mode='new';
        await refresh.click();
        await page.waitForFunction(()=>document.getElementById('latestNewsMsnGrid').textContent.includes('[QA refreshed]'));
        assert.equal(await cards.first().getAttribute('data-qa-retained'),null);
        assert.equal(requests,3);
        console.log('BROWSER_NEWS_REFRESH outage retained, unchanged edition retained, changed edition applied');
      }
      if (width===1366) {
        const toggle=page.locator('#portalMotionToggle');
        await page.emulateMedia({reducedMotion:'no-preference'});
        await page.waitForFunction(()=>document.documentElement.dataset.portalMotion==='enabled');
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
      }
      assert.deepEqual(errors,[],'Uncaught browser errors at '+width+'px: '+errors.join('; '));
      const result={width,height,mobile,scrollWidth:layout.scrollWidth,viewport:layout.viewport,domContentLoadedMs:layout.domContentLoadedMs,loadMs:layout.loadMs,deferredHeroRequests:premature.length,checks:'passed'};
      results.push(result);
      console.log('BROWSER_SMOKE '+JSON.stringify(result));
    } catch (error) {
      console.error('BROWSER_SMOKE_FAILED '+JSON.stringify({width,height,errors,location:page.url(),badge:await page.locator('#liveWireUpdatedBadge').textContent({timeout:1000}).catch(()=>null)}));
      throw error;
    } finally {await context.close();}
  }
  console.log('BROWSER_SMOKE_COMPLETE '+JSON.stringify(results));
} finally {
  if(browser) await browser.close();
  await new Promise((resolve,reject)=>server.httpServer.close(err=>err?reject(err):resolve()));
}
