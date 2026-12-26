import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import vm from 'node:vm';
import { getCanonicalArticles } from '../server/articles-catalog.ts';
import { renderDynamicArticleHtml } from '../server/news-article-renderer.ts';

const rootDir = process.cwd();
const GA_ID = 'G-LRM7QXKF2Q';
const ADSENSE_CLIENT = 'ca-pub-7782426836472981';

interface MockScriptElement {
  tagName: string;
  src: string;
  async: boolean;
  crossOrigin: string;
  attributes: Map<string, string>;
  setAttribute(name: string, value: string): void;
  getAttribute(name: string): string | null;
}

class MockElement {
  tagName: string;
  id = '';
  className = '';
  type = '';
  href = '';
  src = '';
  async = false;
  crossOrigin = '';
  checked = false;
  disabled = false;
  hidden = false;
  htmlFor = '';
  textContent = '';
  children: MockElement[] = [];
  parentNode: MockElement | null = null;
  attributes = new Map<string, string>();
  listeners = new Map<string, Array<(ev: unknown) => void>>();
  style: Record<string, string> = {};
  offsetHeight = 0;
  focused = false;

  constructor(tagName: string) {
    this.tagName = String(tagName || 'div').toUpperCase();
  }

  getBoundingClientRect(): { height: number; top: number; bottom: number; left: number; right: number } {
    const h = this.hidden ? 0 : this.id === 'nefConsentBanner' ? 96 : this.offsetHeight;
    return { height: h, top: 0, bottom: h, left: 0, right: 0 };
  }

  setAttribute(name: string, value: string): void {
    const val = String(value);
    this.attributes.set(name, val);
    if (name === 'id') this.id = val;
    if (name === 'class') this.className = val;
  }

  getAttribute(name: string): string | null {
    if (name === 'id' && this.id) return this.id;
    if (name === 'class' && this.className) return this.className;
    if (name === 'src' && this.src) return this.src;
    return this.attributes.has(name) ? this.attributes.get(name)! : null;
  }

  appendChild<T extends MockElement>(child: T): T {
    child.parentNode = this;
    this.children.push(child);
    return child;
  }

  addEventListener(type: string, fn: (ev: unknown) => void): void {
    if (!this.listeners.has(type)) this.listeners.set(type, []);
    this.listeners.get(type)!.push(fn);
  }

  focus(): void {
    this.focused = true;
  }

  matches(selector: string): boolean {
    if (!selector) return false;
    if (selector.startsWith('#')) return this.id === selector.slice(1);
    const attrEqMatch = /^\[([a-z0-9-]+)="([^"]+)"\]$/i.exec(selector);
    if (attrEqMatch) {
      return this.getAttribute(attrEqMatch[1]) === attrEqMatch[2];
    }
    const attrPresMatch = /^\[([a-z0-9-]+)\]$/i.exec(selector);
    if (attrPresMatch) {
      return this.getAttribute(attrPresMatch[1]) !== null;
    }
    return false;
  }

  closest(selector: string): MockElement | null {
    let curr: MockElement | null = this;
    while (curr) {
      if (curr.matches(selector)) return curr;
      curr = curr.parentNode;
    }
    return null;
  }
}

function findElements(root: MockElement, predicate: (el: MockElement) => boolean): MockElement[] {
  const results: MockElement[] = [];
  const walk = (node: MockElement) => {
    if (predicate(node)) results.push(node);
    for (const child of node.children) walk(child);
  };
  walk(root);
  return results;
}

function createConsentSandbox(
  pagePathname: string,
  options: {
    htmlContent: string;
    initialStorage?: Record<string, string>;
    initialCookies?: string[];
  }
) {
  const storageMap = new Map<string, string>(Object.entries(options.initialStorage || {}));
  const cookieStore = new Map<string, string>();
  const cookieWrites: string[] = [];
  for (const raw of options.initialCookies || []) {
    const eq = raw.indexOf('=');
    if (eq > 0) {
      cookieStore.set(raw.slice(0, eq).trim(), raw.slice(eq + 1).trim());
    }
  }

  const rootDocEl = new MockElement('html');
  const headEl = new MockElement('head');
  const bodyEl = new MockElement('body');
  rootDocEl.appendChild(headEl);
  rootDocEl.appendChild(bodyEl);

  // Add footer trigger present on every rendered page
  const footerTrigger = new MockElement('button');
  footerTrigger.type = 'button';
  footerTrigger.id = 'openConsentSettingsBtn';
  footerTrigger.setAttribute('data-consent-open', 'true');
  footerTrigger.textContent = 'Privacy & Cookie Settings';
  bodyEl.appendChild(footerTrigger);

  const appendedExternalScripts: MockScriptElement[] = [];
  const originalHeadAppend = headEl.appendChild.bind(headEl);
  headEl.appendChild = (<T extends MockElement>(child: T): T => {
    const res = originalHeadAppend(child);
    if (child.tagName === 'SCRIPT' && child.src) {
      appendedExternalScripts.push(child as unknown as MockScriptElement);
    }
    return res;
  }) as typeof headEl.appendChild;

  const docListeners = new Map<string, Array<(ev: unknown) => void>>();
  let reloaded = false;

  const documentObj = {
    readyState: 'complete',
    documentElement: rootDocEl,
    head: headEl,
    body: bodyEl,
    currentScript: null as MockElement | null,
    createElement: (tag: string) => new MockElement(tag),
    getElementById: (id: string) =>
      findElements(rootDocEl, (el) => el.id === id)[0] || null,
    querySelector: (selector: string) => {
      if (selector === 'script[src*="consent-manager.js"]') {
        const s = new MockElement('script');
        s.src = '/consent-manager.js';
        s.setAttribute('data-ga-id', GA_ID);
        s.setAttribute('data-adsense-client', ADSENSE_CLIENT);
        return s;
      }
      if (selector === 'script[data-nef-consent-script="ga4"]') {
        return appendedExternalScripts.find((s) => s.getAttribute('data-nef-consent-script') === 'ga4') || null;
      }
      if (selector === 'script[data-nef-consent-script="adsense"]') {
        return appendedExternalScripts.find((s) => s.getAttribute('data-nef-consent-script') === 'adsense') || null;
      }
      if (selector === 'script[src*="googletagmanager.com/gtag/js"]') {
        return appendedExternalScripts.find((s) => s.src.includes('googletagmanager.com/gtag/js')) || null;
      }
      if (selector === 'script[src*="pagead2.googlesyndication.com/pagead/js/adsbygoogle.js"]') {
        return appendedExternalScripts.find((s) => s.src.includes('pagead2.googlesyndication.com/pagead/js/adsbygoogle.js')) || null;
      }
      return findElements(rootDocEl, (el) => el.matches(selector))[0] || null;
    },
    addEventListener: (type: string, fn: (ev: unknown) => void) => {
      if (!docListeners.has(type)) docListeners.set(type, []);
      docListeners.get(type)!.push(fn);
    },
    get cookie(): string {
      return Array.from(cookieStore.entries())
        .map(([k, v]) => `${k}=${v}`)
        .join('; ');
    },
    set cookie(assignment: string) {
      cookieWrites.push(assignment);
      const firstPart = String(assignment).split(';')[0] || '';
      const eq = firstPart.indexOf('=');
      if (eq <= 0) return;
      const name = firstPart.slice(0, eq).trim();
      const val = firstPart.slice(eq + 1).trim();
      if (/expires=Thu,\s*01 Jan 1970/i.test(assignment) || val === '') {
        cookieStore.delete(name);
      } else {
        cookieStore.set(name, val);
      }
    },
  };

  const windowListeners = new Map<string, Array<(ev: unknown) => void>>();
  const windowObj: Record<string, unknown> = {
    location: {
      hostname: 'www.nef123123.co.za',
      pathname: pagePathname,
      href: `https://www.nef123123.co.za${pagePathname}`,
      reload: () => {
        reloaded = true;
      },
    },
    localStorage: {
      getItem: (key: string) => (storageMap.has(key) ? storageMap.get(key)! : null),
      setItem: (key: string, val: string) => {
        storageMap.set(key, String(val));
      },
      removeItem: (key: string) => {
        storageMap.delete(key);
      },
    },
    addEventListener: (type: string, fn: (ev: unknown) => void) => {
      if (!windowListeners.has(type)) windowListeners.set(type, []);
      windowListeners.get(type)!.push(fn);
    },
    dispatchEvent: (ev: unknown) => {
      const evType = (ev as { type?: string })?.type || '';
      for (const fn of windowListeners.get(evType) || []) fn(ev);
      return true;
    },
    CustomEvent: class CustomEvent {
      type: string;
      detail: unknown;
      constructor(type: string, init?: { detail?: unknown }) {
        this.type = type;
        this.detail = init?.detail;
      }
    },
    document: documentObj,
    console,
    Date,
    JSON,
    URL,
    encodeURIComponent,
    setTimeout,
    clearTimeout,
    requestAnimationFrame: (cb: () => void) => cb(),
  };
  windowObj.window = windowObj;
  windowObj.self = windowObj;
  windowObj.globalThis = windowObj;

  const sandbox = vm.createContext(windowObj);

  // Extract inline Consent Mode default head script from the real HTML page
  const inlineHeadMatch = /<script>\s*(window\.NEF_CONSENT_CONFIG[\s\S]*?)<\/script>/i.exec(
    options.htmlContent
  );
  assert.ok(inlineHeadMatch, `Expected inline Basic Consent Mode v2 head script on ${pagePathname}`);
  vm.runInContext(inlineHeadMatch[1], sandbox);

  const consentJs = fs.readFileSync(path.join(rootDir, 'public', 'consent-manager.js'), 'utf8');
  vm.runInContext(consentJs, sandbox);

  const clickElement = (el: MockElement) => {
    const ev = {
      target: el,
      preventDefault: () => {},
    };
    for (const fn of docListeners.get('click') || []) {
      fn(ev);
    }
  };

  return {
    windowObj,
    documentObj,
    storageMap,
    cookieStore,
    cookieWrites,
    appendedExternalScripts,
    clickElement,
    getGaRequests: () =>
      appendedExternalScripts.filter((s) => s.src.includes('googletagmanager.com/gtag/js')),
    getAdSenseRequests: () =>
      appendedExternalScripts.filter((s) =>
        s.src.includes('pagead2.googlesyndication.com/pagead/js/adsbygoogle.js')
      ),
    getConsentCalls: () => {
      const dl = (windowObj.dataLayer as unknown[]) || [];
      return dl
        .map((entry) => Array.from(entry as ArrayLike<unknown>))
        .filter((args) => args[0] === 'consent');
    },
    isReloaded: () => reloaded,
  };
}

test('POPIA-1. All static, generated (all 13 articles + archive), and built HTML pages have zero pre-consent GA4/AdSense requests and include Consent Mode v2 + settings button', () => {
  const articles = getCanonicalArticles();
  assert.equal(articles.length, 13);

  const rootPages = [
    'index.html',
    'about.html',
    'contact.html',
    'privacy.html',
    'terms.html',
    'editorial-policy.html',
    path.join('news', 'index.html'),
    ...articles.map((a) => path.join('news', `${a.slug}.html`)),
  ];

  const htmlTargets: string[] = [];
  for (const rel of rootPages) {
    htmlTargets.push(path.join(rootDir, rel));
    htmlTargets.push(path.join(rootDir, 'dist', rel));
  }

  for (const filePath of htmlTargets) {
    assert.ok(fs.existsSync(filePath), `Expected HTML file to exist: ${filePath}`);
    const html = fs.readFileSync(filePath, 'utf8');

    assert.equal(
      /<script[^>]+googletagmanager\.com\/gtag\/js/i.test(html),
      false,
      `Hardcoded pre-consent GA4 <script> still present in ${filePath}`
    );
    assert.equal(
      /<script[^>]+pagead2\.googlesyndication\.com\/pagead\/js\/adsbygoogle\.js/i.test(html),
      false,
      `Hardcoded pre-consent AdSense <script> still present in ${filePath}`
    );

    assert.ok(
      html.includes(`<meta name="google-adsense-account" content="${ADSENSE_CLIENT}">`),
      `Missing AdSense verification meta tag in ${filePath}`
    );
    assert.ok(html.includes(GA_ID), `Missing GA4 ID config in ${filePath}`);
    assert.ok(html.includes(ADSENSE_CLIENT), `Missing AdSense publisher ID config in ${filePath}`);
    assert.ok(
      html.includes("gtag('consent', 'default'") &&
        html.includes("analytics_storage: 'denied'") &&
        html.includes("ad_storage: 'denied'"),
      `Missing Basic Consent Mode v2 denied defaults in ${filePath}`
    );
    assert.ok(
      html.includes('consent-manager.js'),
      `Missing consent-manager.js script reference in ${filePath}`
    );
    assert.ok(
      html.includes('data-consent-open="true"'),
      `Missing footer Privacy & Cookie Settings button in ${filePath}`
    );
  }

  // Mirror parity between root and public/
  assert.equal(
    fs.readFileSync(path.join(rootDir, 'public', 'consent-manager.js'), 'utf8'),
    fs.readFileSync(path.join(rootDir, 'consent-manager.js'), 'utf8'),
    'consent-manager.js must remain identical between root and public/'
  );
  assert.ok(
    fs.existsSync(path.join(rootDir, 'dist', 'consent-manager.js')),
    'dist/consent-manager.js missing after Vite build'
  );
});

test('POPIA-2. Dynamic SSR article renderer gates GA4/AdSense via Basic Consent Mode v2 and renders footer Privacy & Cookie Settings button', () => {
  const articles = getCanonicalArticles();
  const html = renderDynamicArticleHtml(articles[0], articles, { isProduction: true });

  assert.equal(/<script[^>]+googletagmanager\.com\/gtag\/js/i.test(html), false);
  assert.equal(/<script[^>]+pagead2\.googlesyndication\.com\/pagead\/js\/adsbygoogle\.js/i.test(html), false);
  assert.ok(html.includes(`<meta name="google-adsense-account" content="${ADSENSE_CLIENT}">`));
  assert.ok(html.includes(GA_ID));
  assert.ok(html.includes(ADSENSE_CLIENT));
  assert.ok(html.includes("gtag('consent', 'default'"));
  assert.ok(html.includes('/consent-manager.js'));
  assert.ok(html.includes('data-consent-open="true"'));
});

test('POPIA-3. Full consent matrix (Undecided, Essential Only, Analytics Only, Advertising Only, Combined, Withdrawal + Reload) verified on homepage, privacy page, and ALL 13 historical article URLs', () => {
  const articles = getCanonicalArticles();
  const pagesToTest = [
    { path: '/', htmlPath: path.join(rootDir, 'index.html') },
    { path: '/privacy', htmlPath: path.join(rootDir, 'privacy.html') },
    ...articles.map((a) => ({
      path: `/news/${a.slug}`,
      htmlPath: path.join(rootDir, 'news', `${a.slug}.html`),
    })),
  ];

  assert.equal(pagesToTest.length, 15);

  for (const page of pagesToTest) {
    const htmlContent = fs.readFileSync(page.htmlPath, 'utf8');

    // A. Undecided visitor -> 0 GA requests, 0 AdSense requests, banner visible
    const undecided = createConsentSandbox(page.path, { htmlContent });
    assert.equal(undecided.getGaRequests().length, 0, `${page.path} loaded GA before consent`);
    assert.equal(undecided.getAdSenseRequests().length, 0, `${page.path} loaded AdSense before consent`);
    assert.equal(undecided.windowObj[`ga-disable-${GA_ID}`], true);
    const defaultCall = undecided.getConsentCalls().find((args) => args[1] === 'default');
    assert.ok(defaultCall, `${page.path} missing consent default`);
    assert.deepEqual(JSON.parse(JSON.stringify(defaultCall[2])), {
      ad_storage: 'denied',
      analytics_storage: 'denied',
      ad_user_data: 'denied',
      ad_personalization: 'denied',
      wait_for_update: 500,
    });
    const banner = undecided.documentObj.getElementById('nefConsentBanner');
    assert.ok(banner && banner.hidden === false, `${page.path} consent banner not shown when undecided`);
    assert.equal(undecided.documentObj.body.style.paddingBottom, '112px');

    // B. Essential Only -> 0 GA requests, 0 AdSense requests, persisted choice respected across reloads
    const essentialBtn = undecided.documentObj.querySelector('[data-consent-action="essential"]');
    assert.ok(essentialBtn, `${page.path} missing Essential Only button`);
    undecided.clickElement(essentialBtn);
    assert.equal(undecided.getGaRequests().length, 0);
    assert.equal(undecided.getAdSenseRequests().length, 0);
    assert.equal(banner.hidden, true);
    assert.equal(undecided.documentObj.body.style.paddingBottom, '');
    const storedEssential = JSON.parse(undecided.storageMap.get('nef123123_consent_v1') || '{}');
    assert.equal(storedEssential.essential, true);
    assert.equal(storedEssential.analytics, false);
    assert.equal(storedEssential.advertising, false);

    const essentialReload = createConsentSandbox(page.path, {
      htmlContent,
      initialStorage: {
        nef123123_consent_v1: undecided.storageMap.get('nef123123_consent_v1')!,
      },
    });
    assert.equal(essentialReload.getGaRequests().length, 0);
    assert.equal(essentialReload.getAdSenseRequests().length, 0);
    assert.equal(essentialReload.documentObj.getElementById('nefConsentBanner')?.hidden, true);

    // C. Analytics Only -> loads GA4 ONLY (0 AdSense) and leaves ad signals denied
    const analyticsOnly = createConsentSandbox(page.path, { htmlContent });
    const apiAnalytics = analyticsOnly.windowObj.nefConsent as {
      setConsent: (c: { analytics: boolean; advertising: boolean }) => void;
    };
    apiAnalytics.setConsent({ analytics: true, advertising: false });
    assert.equal(analyticsOnly.getGaRequests().length, 1, `${page.path} Analytics Only failed to load GA4`);
    assert.ok(analyticsOnly.getGaRequests()[0].src.includes(GA_ID));
    assert.equal(analyticsOnly.getAdSenseRequests().length, 0, `${page.path} Analytics Only illegally loaded AdSense`);
    assert.equal(analyticsOnly.windowObj[`ga-disable-${GA_ID}`], false);
    const analyticsUpdate = analyticsOnly
      .getConsentCalls()
      .reverse()
      .find((args) => args[1] === 'update');
    assert.equal((analyticsUpdate?.[2] as Record<string, string>)?.analytics_storage, 'granted');
    assert.equal((analyticsUpdate?.[2] as Record<string, string>)?.ad_storage, 'denied');
    assert.equal((analyticsUpdate?.[2] as Record<string, string>)?.ad_personalization, 'denied');

    // D. Advertising Only -> loads AdSense ONLY (0 GA4) and leaves analytics denied
    const adsOnly = createConsentSandbox(page.path, { htmlContent });
    const apiAds = adsOnly.windowObj.nefConsent as {
      setConsent: (c: { analytics: boolean; advertising: boolean }) => void;
    };
    apiAds.setConsent({ analytics: false, advertising: true });
    assert.equal(adsOnly.getAdSenseRequests().length, 1, `${page.path} Advertising Only failed to load AdSense`);
    assert.ok(adsOnly.getAdSenseRequests()[0].src.includes(ADSENSE_CLIENT));
    assert.equal(adsOnly.getGaRequests().length, 0, `${page.path} Advertising Only illegally loaded GA4`);
    assert.equal(adsOnly.windowObj[`ga-disable-${GA_ID}`], true);
    const adsUpdate = adsOnly
      .getConsentCalls()
      .reverse()
      .find((args) => args[1] === 'update');
    assert.equal((adsUpdate?.[2] as Record<string, string>)?.ad_storage, 'granted');
    assert.equal((adsUpdate?.[2] as Record<string, string>)?.ad_user_data, 'granted');
    assert.equal((adsUpdate?.[2] as Record<string, string>)?.ad_personalization, 'granted');
    assert.equal((adsUpdate?.[2] as Record<string, string>)?.analytics_storage, 'denied');

    // E + F. Accept All via footer settings trigger, then Withdraw Consent with first-party Google cookies
    const combined = createConsentSandbox(page.path, {
      htmlContent,
      initialCookies: [
        '_ga=GA1.2.123456.789',
        '_ga_LRM7QXKF2Q=GS1.1.123',
        '_gid=GA1.2.987654.321',
        '_gcl_au=1.1.444555.666',
        'theme_pref=light',
      ],
    });
    const footerSettingsBtn = combined.documentObj.getElementById('openConsentSettingsBtn');
    assert.ok(footerSettingsBtn);
    combined.clickElement(footerSettingsBtn);
    const modal = combined.documentObj.getElementById('nefConsentModal');
    assert.ok(modal && modal.hidden === false, `${page.path} Privacy settings modal failed to open from footer button`);

    const modalAcceptAllBtn = combined.documentObj.getElementById('nefConsentAcceptAllBtn');
    assert.ok(modalAcceptAllBtn);
    combined.clickElement(modalAcceptAllBtn);
    assert.equal(combined.getGaRequests().length, 1);
    assert.equal(combined.getAdSenseRequests().length, 1);
    assert.equal(modal.hidden, true);

    // Reopen footer privacy settings and withdraw via Essential Only button
    combined.clickElement(footerSettingsBtn);
    assert.equal(modal.hidden, false);
    const modalWithdrawBtn = combined.documentObj.getElementById('nefConsentWithdrawBtn');
    assert.ok(modalWithdrawBtn);
    combined.clickElement(modalWithdrawBtn);

    const lastUpdate = JSON.parse(
      JSON.stringify(
        combined
          .getConsentCalls()
          .reverse()
          .find((args) => args[1] === 'update')?.[2] || {}
      )
    ) as Record<string, string>;
    assert.deepEqual(lastUpdate, {
      analytics_storage: 'denied',
      ad_storage: 'denied',
      ad_user_data: 'denied',
      ad_personalization: 'denied',
    });
    assert.equal(combined.windowObj[`ga-disable-${GA_ID}`], true);

    // Accessible first-party Google cookies deleted; non-Google preferences preserved
    assert.equal(combined.cookieStore.has('_ga'), false);
    assert.equal(combined.cookieStore.has('_ga_LRM7QXKF2Q'), false);
    assert.equal(combined.cookieStore.has('_gid'), false);
    assert.equal(combined.cookieStore.has('_gcl_au'), false);
    assert.equal(combined.cookieStore.get('theme_pref'), 'light');

    // Withdrawal toast shows honest limitation message (does not claim reversal of prior transmissions)
    const toastText = combined.documentObj.getElementById('nefConsentToastText')?.textContent || '';
    assert.match(toastText, /Prior transmissions cannot be reversed/i);

    // Reloading after withdrawal triggers zero GA4/AdSense network requests
    const afterWithdrawalReload = createConsentSandbox(page.path, {
      htmlContent,
      initialStorage: {
        nef123123_consent_v1: combined.storageMap.get('nef123123_consent_v1')!,
      },
    });
    assert.equal(afterWithdrawalReload.getGaRequests().length, 0);
    assert.equal(afterWithdrawalReload.getAdSenseRequests().length, 0);
  }
});

test('POPIA-4. Privacy policy, newsletter disclosure, and commercial affiliate disclosures are accurate and make no fake legal or reversal claims', () => {
  const privacyHtml = fs.readFileSync(path.join(rootDir, 'privacy.html'), 'utf8');
  const indexHtml = fs.readFileSync(path.join(rootDir, 'index.html'), 'utf8');
  const scriptJs = fs.readFileSync(path.join(rootDir, 'script.js'), 'utf8');
  const consentJs = fs.readFileSync(path.join(rootDir, 'public', 'consent-manager.js'), 'utf8');

  // Privacy Policy honesty & completeness checks
  assert.match(privacyHtml, /Basic Google Consent Mode v2/i);
  assert.match(privacyHtml, /Analytics consent and Advertising consent operate independently/i);
  assert.match(privacyHtml, /does not reverse, erase, or recall telemetry or impressions already transmitted/i);
  assert.match(privacyHtml, /prevent website JavaScript from deleting cookies stored directly on Google/i);
  assert.match(privacyHtml, /newsletter subscription storage is currently paused/i);
  assert.match(privacyHtml, /nef123123-20/);
  assert.match(privacyHtml, /nef123123-21/);
  assert.match(privacyHtml, /nef12312302-21/);
  assert.equal(/popia certified|legally certified|100% popla compliant seal/i.test(privacyHtml), false);

  // Homepage commercial & newsletter disclosure checks
  assert.match(indexHtml, /SPONSORED\s*·\s*AFFILIATE LINKS/);
  assert.match(indexHtml, /nef123123-20/);
  assert.match(indexHtml, /Email newsletter storage is currently paused/);
  assert.doesNotMatch(indexHtml, /id="joinForm"|<input[^>]+type="email"/i);
  assert.doesNotMatch(scriptJs, /getElementById\('joinForm'\)/);
  assert.match(indexHtml, /class="nef-follow-links"/);

  // Consent manager UI copy does not claim reversal of prior transmissions
  assert.match(consentJs, /does not reverse or delete data already transmitted prior to withdrawal/i);
});
