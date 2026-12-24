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
