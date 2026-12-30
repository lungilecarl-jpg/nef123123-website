(() => {
  const STORAGE_KEY = 'nef123123_consent_v1';
  const CONSENT_VERSION = 1;
  const DEFAULT_GA_ID = 'G-LRM7QXKF2Q';
  const DEFAULT_ADSENSE_CLIENT = 'ca-pub-7782426836472981';
  const GOOGLE_COOKIE_PREFIXES = ['_ga', '_gid', '_gat', '_gcl_au', '__gads', '__gpi', '__eoi'];

  const currentScript =
    document.currentScript ||
    document.querySelector('script[src*="consent-manager.js"]');
  const cfg = window.NEF_CONSENT_CONFIG || {};
  const GA_ID =
    (currentScript && currentScript.getAttribute('data-ga-id')) ||
    cfg.gaId ||
    DEFAULT_GA_ID;
  const ADSENSE_CLIENT =
    (currentScript && currentScript.getAttribute('data-adsense-client')) ||
    cfg.adsenseClient ||
    DEFAULT_ADSENSE_CLIENT;

  let inMemoryState = null;
  let gaConfigured = false;
  let gaScriptRequested = false;
  let adsenseScriptRequested = false;

  function ensureGtag() {
    window.dataLayer = window.dataLayer || [];
    if (typeof window.gtag !== 'function') {
      window.gtag = function gtag() {
        window.dataLayer.push(arguments);
      };
    }
    return window.gtag;
  }

  function normalizeState(raw) {
    if (!raw || typeof raw !== 'object') return null;
    if (typeof raw.analytics !== 'boolean' || typeof raw.advertising !== 'boolean') {
      return null;
    }
    return {
      version: CONSENT_VERSION,
      essential: true,
      analytics: Boolean(raw.analytics),
      advertising: Boolean(raw.advertising),
      decidedAt:
        typeof raw.decidedAt === 'string' && raw.decidedAt.trim()
          ? raw.decidedAt
          : new Date().toISOString(),
    };
  }

  function readStoredState() {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (!raw) return inMemoryState;
      const parsed = normalizeState(JSON.parse(raw));
      if (parsed) {
        inMemoryState = parsed;
      }
      return parsed;
    } catch {
      return inMemoryState;
    }
  }

  function writeStoredState(state) {
    const normalized = normalizeState(state);
    if (!normalized) return null;
    inMemoryState = normalized;
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(normalized));
    } catch {
      // Fallback to in-memory state if storage is unavailable
    }
    return normalized;
  }

  function clearFirstPartyGoogleCookies() {
    const cleared = [];
    let cookieStr = '';
    try {
      cookieStr = String(document.cookie || '');
    } catch {
      return cleared;
    }
    if (!cookieStr.trim()) return cleared;

    const names = cookieStr
      .split(';')
      .map((part) => part.split('=')[0].trim())
      .filter(Boolean)
      .filter((name) =>
        GOOGLE_COOKIE_PREFIXES.some(
          (prefix) => name === prefix || name.startsWith(prefix + '_')
        )
      );

    if (names.length === 0) return cleared;

    const hostname = String((window.location && window.location.hostname) || '').trim();
    const domainCandidates = [''];
    if (hostname && hostname !== 'localhost' && !/^\d+\.\d+\.\d+\.\d+$/.test(hostname)) {
      domainCandidates.push(hostname, '.' + hostname);
      const parts = hostname.split('.');
      if (parts.length >= 2) {
        const apex = parts.slice(-2).join('.');
        const threePart = parts.length >= 3 ? parts.slice(-3).join('.') : '';
        if (threePart && threePart !== hostname) {
          domainCandidates.push(threePart, '.' + threePart);
        }
        if (apex && apex !== hostname) {
          domainCandidates.push(apex, '.' + apex);
        }
      }
    }

    const expiry = 'Thu, 01 Jan 1970 00:00:00 GMT';
    const seen = new Set();
    for (const name of names) {
      if (seen.has(name)) continue;
      seen.add(name);
      cleared.push(name);
      for (const domain of domainCandidates) {
        try {
          document.cookie = domain
            ? `${name}=; expires=${expiry}; path=/; domain=${domain}`
            : `${name}=; expires=${expiry}; path=/`;
        } catch {
          // Ignore cookie write restrictions in restricted environments
        }
      }
    }
    return cleared;
  }

  function loadGa4Script() {
    if (!document.head) return;
    if (
      gaScriptRequested ||
      document.querySelector('script[data-nef-consent-script="ga4"]') ||
      document.querySelector('script[src*="googletagmanager.com/gtag/js"]')
    ) {
      gaScriptRequested = true;
      return;
    }
    gaScriptRequested = true;
    const script = document.createElement('script');
    script.async = true;
    script.src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(GA_ID)}`;
    script.setAttribute('data-nef-consent-script', 'ga4');
    document.head.appendChild(script);
  }

  function loadAdSenseScript() {
    if (!document.head) return;
    if (
      adsenseScriptRequested ||
      document.querySelector('script[data-nef-consent-script="adsense"]') ||
      document.querySelector('script[src*="pagead2.googlesyndication.com/pagead/js/adsbygoogle.js"]')
    ) {
      adsenseScriptRequested = true;
      return;
    }
    adsenseScriptRequested = true;
    const script = document.createElement('script');
    script.async = true;
    script.crossOrigin = 'anonymous';
    script.src = `https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${encodeURIComponent(ADSENSE_CLIENT)}`;
    script.setAttribute('data-nef-consent-script', 'adsense');
    document.head.appendChild(script);
  }

  function applyConsentState(state, options = {}) {
    const gtag = ensureGtag();
    if (!window.__nefConsentDefaultSet) {
      window.__nefConsentDefaultSet = true;
      gtag('consent', 'default', {
        ad_storage: 'denied',
        analytics_storage: 'denied',
        ad_user_data: 'denied',
        ad_personalization: 'denied',
        wait_for_update: 500,
      });
    }

    if (!state) {
      window[`ga-disable-${GA_ID}`] = true;
      return { loadedGa4: false, loadedAdSense: false, clearedCookies: [] };
    }

    const analyticsGranted = Boolean(state.analytics);
    const adsGranted = Boolean(state.advertising);

    gtag('consent', 'update', {
      analytics_storage: analyticsGranted ? 'granted' : 'denied',
      ad_storage: adsGranted ? 'granted' : 'denied',
      ad_user_data: adsGranted ? 'granted' : 'denied',
      ad_personalization: adsGranted ? 'granted' : 'denied',
    });

    let clearedCookies = [];
    if (analyticsGranted) {
      window[`ga-disable-${GA_ID}`] = false;
      loadGa4Script();
      if (!gaConfigured) {
        gaConfigured = true;
        gtag('js', new Date());
        gtag('config', GA_ID);
        // Only classify known referrals after analytics consent. Send no referrer path or query.
        try {
          const host = document.referrer ? new URL(document.referrer).hostname.toLowerCase() : '';
          const providers = ['chatgpt.com','chat.openai.com','perplexity.ai','claude.ai','gemini.google.com','copilot.microsoft.com','grok.com'];
          const provider = providers.find(domain => host === domain || host.endsWith('.' + domain));
          if (provider) gtag('event', 'ai_referral', { send_to: GA_ID, ai_source: provider });
        } catch { /* A missing referrer should not affect consent controls. */ }
      }
    } else {
      window[`ga-disable-${GA_ID}`] = true;
      if (options.clearDisabledCookies !== false) {
        clearedCookies = clearFirstPartyGoogleCookies();
      }
    }

    if (adsGranted) {
      if (currentScript?.getAttribute('data-no-ads') == null) loadAdSenseScript();
    } else if (options.clearDisabledCookies !== false && clearedCookies.length === 0) {
      clearedCookies = clearFirstPartyGoogleCookies();
    }

    return {
      loadedGa4: analyticsGranted,
      loadedAdSense: adsGranted,
      clearedCookies,
    };
  }

  function createEl(tag, className, textContent) {
    const el = document.createElement(tag);
    if (className) el.className = className;
    if (textContent !== undefined) el.textContent = textContent;
    return el;
  }

  function ensureBannerAndModal() {
    if (!document.body) return null;

    let banner = document.getElementById('nefConsentBanner');
    if (!banner) {
      banner = createEl('aside', 'nef-consent-banner');
      banner.id = 'nefConsentBanner';
      banner.setAttribute('role', 'region');
      banner.setAttribute('aria-label', 'Cookie and privacy choices');
      banner.hidden = true;

      const inner = createEl('div', 'nef-consent-banner-inner');
      const copy = createEl('div', 'nef-consent-banner-copy');
      const title = createEl('strong', 'nef-consent-banner-title', 'Your Privacy & Cookie Choices (POPIA)');
      const desc = createEl(
        'p',
        'nef-consent-banner-text',
        'NEF123123 keeps Google Analytics and Google AdSense scripts turned off until you choose to allow them. Select Essential Only to browse with zero analytics or ad tracking, or customise your choices. '
      );
      const policyLink = createEl('a', 'nef-consent-policy-link', 'Read Privacy Policy');
      policyLink.href = '/privacy';
      desc.appendChild(policyLink);
      copy.appendChild(title);
      copy.appendChild(desc);

      const actions = createEl('div', 'nef-consent-banner-actions');
      const essentialBtn = createEl('button', 'nef-consent-btn nef-consent-btn-secondary', 'Essential Only');
      essentialBtn.type = 'button';
      essentialBtn.setAttribute('data-consent-action', 'essential');

      const manageBtn = createEl('button', 'nef-consent-btn nef-consent-btn-outline', 'Manage Preferences');
      manageBtn.type = 'button';
      manageBtn.setAttribute('data-consent-action', 'customize');

      const acceptBtn = createEl('button', 'nef-consent-btn nef-consent-btn-primary', 'Accept All');
      acceptBtn.type = 'button';
      acceptBtn.setAttribute('data-consent-action', 'accept-all');

      actions.appendChild(essentialBtn);
      actions.appendChild(manageBtn);
      actions.appendChild(acceptBtn);

      inner.appendChild(copy);
      inner.appendChild(actions);
      banner.appendChild(inner);
      document.body.appendChild(banner);
    }

    let modal = document.getElementById('nefConsentModal');
    if (!modal) {
      modal = createEl('div', 'nef-consent-modal');
      modal.id = 'nefConsentModal';
      modal.setAttribute('role', 'dialog');
      modal.setAttribute('aria-modal', 'true');
      modal.setAttribute('aria-labelledby', 'nefConsentModalTitle');
      modal.hidden = true;

      const backdrop = createEl('div', 'nef-consent-backdrop');
      backdrop.setAttribute('data-consent-close', 'true');

      const card = createEl('div', 'nef-consent-card');
      card.setAttribute('role', 'document');

      const head = createEl('div', 'nef-consent-card-head');
      const headText = createEl('div');
      const kicker = createEl('span', 'nef-consent-kicker', 'POPIA · BASIC GOOGLE CONSENT MODE V2');
      const h2 = createEl('h2', '', 'Privacy & Cookie Settings');
      h2.id = 'nefConsentModalTitle';
      headText.appendChild(kicker);
      headText.appendChild(h2);

      const closeBtn = createEl('button', 'nef-consent-close', '×');
      closeBtn.type = 'button';
      closeBtn.id = 'nefConsentCloseBtn';
      closeBtn.setAttribute('aria-label', 'Close privacy settings');
      closeBtn.setAttribute('data-consent-close', 'true');

      head.appendChild(headText);
      head.appendChild(closeBtn);

      const body = createEl('div', 'nef-consent-card-body');
      const intro = createEl(
        'p',
        'nef-consent-intro',
        'Choose which optional third-party services may load on www.nef123123.co.za. Analytics and advertising operate independently and remain disabled unless you opt in.'
      );
      body.appendChild(intro);

      // Essential option
      const essentialRow = createEl('div', 'nef-consent-option');
      const essentialLabelWrap = createEl('div', 'nef-consent-option-info');
      essentialLabelWrap.appendChild(createEl('strong', '', 'Essential Site Storage (Always Active)'));
      essentialLabelWrap.appendChild(
        createEl(
          'span',
          '',
          'Saves your privacy selection locally in your browser so your choice is respected across pages without loading optional scripts.'
        )
      );
      const essentialInput = createEl('input', 'nef-consent-checkbox');
      essentialInput.type = 'checkbox';
      essentialInput.checked = true;
      essentialInput.disabled = true;
      essentialInput.id = 'nefConsentEssentialToggle';
      essentialInput.setAttribute('aria-label', 'Essential storage always active');
      essentialRow.appendChild(essentialLabelWrap);
      essentialRow.appendChild(essentialInput);
      body.appendChild(essentialRow);

      // Analytics option
      const analyticsRow = createEl('label', 'nef-consent-option nef-consent-option-interactive');
      analyticsRow.htmlFor = 'nefConsentAnalyticsToggle';
      const analyticsLabelWrap = createEl('div', 'nef-consent-option-info');
      analyticsLabelWrap.appendChild(createEl('strong', '', `Analytics — Google Analytics (${GA_ID})`));
      analyticsLabelWrap.appendChild(
        createEl(
          'span',
          '',
          'Measures visits, traffic sources and clicks on related stories, sharing buttons, Amazon, sponsorship email and social profile links. Analytics loads only with your permission.'
        )
      );
      const analyticsInput = createEl('input', 'nef-consent-checkbox');
      analyticsInput.type = 'checkbox';
      analyticsInput.id = 'nefConsentAnalyticsToggle';
      analyticsRow.appendChild(analyticsLabelWrap);
      analyticsRow.appendChild(analyticsInput);
      body.appendChild(analyticsRow);

      // Advertising option
      const adsRow = createEl('label', 'nef-consent-option nef-consent-option-interactive');
      adsRow.htmlFor = 'nefConsentAdsToggle';
      const adsLabelWrap = createEl('div', 'nef-consent-option-info');
      adsLabelWrap.appendChild(createEl('strong', '', `Advertising — Google AdSense (${ADSENSE_CLIENT})`));
      adsLabelWrap.appendChild(
        createEl(
          'span',
          '',
          'Loads Google AdSense display advertising and ad personalisation signals independently of analytics. Leave off for Essential Only or Analytics Only.'
        )
      );
      const adsInput = createEl('input', 'nef-consent-checkbox');
      adsInput.type = 'checkbox';
      adsInput.id = 'nefConsentAdsToggle';
      adsRow.appendChild(adsLabelWrap);
      adsRow.appendChild(adsInput);
      body.appendChild(adsRow);

      const disclosureBox = createEl('div', 'nef-consent-disclosure');
      disclosureBox.appendChild(
        createEl(
          'p',
          '',
          'Withdrawing consent updates Google Consent Mode signals to denied, sets ga-disable for future hits, clears accessible first-party Google Analytics cookies (_ga, _gid), and prevents disabled scripts from loading on subsequent visits. Withdrawing consent does not reverse or delete data already transmitted prior to withdrawal.'
        )
      );
      const statusNote = createEl('p', 'nef-consent-status-note');
      statusNote.id = 'nefConsentStatusNote';
      statusNote.setAttribute('aria-live', 'polite');
      disclosureBox.appendChild(statusNote);

      const reloadBtn = createEl('button', 'nef-consent-reload-btn', 'Reload page to apply withdrawal immediately');
      reloadBtn.type = 'button';
      reloadBtn.id = 'nefConsentReloadBtn';
      reloadBtn.hidden = true;
      disclosureBox.appendChild(reloadBtn);

      body.appendChild(disclosureBox);

      const foot = createEl('div', 'nef-consent-card-foot');
      const withdrawBtn = createEl('button', 'nef-consent-btn nef-consent-btn-secondary', 'Essential Only');
      withdrawBtn.type = 'button';
      withdrawBtn.id = 'nefConsentWithdrawBtn';

      const saveBtn = createEl('button', 'nef-consent-btn nef-consent-btn-outline', 'Save Preferences');
      saveBtn.type = 'button';
      saveBtn.id = 'nefConsentSaveBtn';

      const modalAcceptBtn = createEl('button', 'nef-consent-btn nef-consent-btn-primary', 'Accept All');
      modalAcceptBtn.type = 'button';
      modalAcceptBtn.id = 'nefConsentAcceptAllBtn';

      foot.appendChild(withdrawBtn);
      foot.appendChild(saveBtn);
      foot.appendChild(modalAcceptBtn);

      card.appendChild(head);
      card.appendChild(body);
      card.appendChild(foot);
      modal.appendChild(backdrop);
      modal.appendChild(card);
      document.body.appendChild(modal);

      reloadBtn.addEventListener('click', () => {
        if (window.location && typeof window.location.reload === 'function') {
          window.location.reload();
        }
      });
    }

    return { banner, modal };
  }

  function syncBottomClearance() {
    if (!document.body || !document.body.style) return;
    const banner = document.getElementById('nefConsentBanner');
    const toast = document.getElementById('nefConsentToast');

    let clearance = 0;
    if (banner && !banner.hidden) {
      const rectHeight =
        typeof banner.getBoundingClientRect === 'function' ? banner.getBoundingClientRect().height : 0;
      clearance = Math.ceil(Math.max(rectHeight || 0, banner.offsetHeight || 0));
      if (clearance > 0) clearance += 16;
    } else if (toast && !toast.hidden) {
      const rectHeight =
        typeof toast.getBoundingClientRect === 'function' ? toast.getBoundingClientRect().height : 0;
      clearance = Math.ceil(Math.max(rectHeight || 0, toast.offsetHeight || 0));
      if (clearance > 0) clearance += 28;
    }

    const px = clearance > 0 ? `${clearance}px` : '';
    document.body.style.paddingBottom = px;
    if (document.documentElement && document.documentElement.style) {
      document.documentElement.style.scrollPaddingBottom = px;
    }
  }

  function scheduleBottomClearanceSync() {
    syncBottomClearance();
    if (typeof window.requestAnimationFrame === 'function') {
      window.requestAnimationFrame(syncBottomClearance);
    }
  }

  function syncUiFromState(customStatusMessage) {
    const state = readStoredState();
    const banner = document.getElementById('nefConsentBanner');
    if (banner) {
      banner.hidden = state !== null;
    }

    const analyticsToggle = document.getElementById('nefConsentAnalyticsToggle');
    const adsToggle = document.getElementById('nefConsentAdsToggle');
    if (analyticsToggle) {
      analyticsToggle.checked = Boolean(state && state.analytics);
    }
    if (adsToggle) {
      adsToggle.checked = Boolean(state && state.advertising);
    }

    const statusNote = document.getElementById('nefConsentStatusNote');
    if (statusNote) {
      if (customStatusMessage) {
        statusNote.textContent = customStatusMessage;
      } else if (!state) {
        statusNote.textContent =
          'Current status: Undecided — zero Google Analytics or Google AdSense scripts have been loaded.';
      } else {
        const analyticsText = state.analytics ? 'Enabled' : 'Disabled';
        const adsText = state.advertising ? 'Enabled' : 'Disabled';
        statusNote.textContent = `Saved choice: Essential (Active), Analytics (${analyticsText}), Advertising (${adsText}).`;
      }
    }

    scheduleBottomClearanceSync();
  }

  function showWithdrawalToast(message) {
    if (!document.body) return;
    let toast = document.getElementById('nefConsentToast');
    if (!toast) {
      toast = createEl('div', 'nef-consent-toast');
      toast.id = 'nefConsentToast';
      toast.setAttribute('role', 'status');
      toast.setAttribute('aria-live', 'polite');

      const msgEl = createEl('p', 'nef-consent-toast-text');
      msgEl.id = 'nefConsentToastText';

      const btnGroup = createEl('div', 'nef-consent-toast-actions');
      const reloadBtn = createEl('button', 'nef-consent-btn nef-consent-btn-outline', 'Reload Page');
      reloadBtn.type = 'button';
      reloadBtn.id = 'nefConsentToastReloadBtn';
      reloadBtn.addEventListener('click', () => {
        if (window.location && typeof window.location.reload === 'function') {
          window.location.reload();
        }
      });

      const closeBtn = createEl('button', 'nef-consent-btn nef-consent-btn-secondary', 'Dismiss');
      closeBtn.type = 'button';
      closeBtn.id = 'nefConsentToastCloseBtn';
      closeBtn.addEventListener('click', () => {
        toast.hidden = true;
        scheduleBottomClearanceSync();
      });

      btnGroup.appendChild(reloadBtn);
      btnGroup.appendChild(closeBtn);
      toast.appendChild(msgEl);
      toast.appendChild(btnGroup);
      document.body.appendChild(toast);
    }

    const msgEl = document.getElementById('nefConsentToastText');
    if (msgEl) {
      msgEl.textContent = message;
    }
    toast.hidden = false;
    scheduleBottomClearanceSync();
  }

  function setConsent(choice) {
    const prevState = readStoredState();
    const nextState = writeStoredState({
      version: CONSENT_VERSION,
      essential: true,
      analytics: Boolean(choice && choice.analytics),
      advertising: Boolean(choice && choice.advertising),
      decidedAt: new Date().toISOString(),
    });

    const downgradedGa = Boolean(
      (prevState && prevState.analytics && !nextState.analytics) ||
        (gaScriptRequested && !nextState.analytics)
    );
    const downgradedAds = Boolean(
      (prevState && prevState.advertising && !nextState.advertising) ||
        (adsenseScriptRequested && !nextState.advertising)
    );
    const withdrewAny = downgradedGa || downgradedAds;

    applyConsentState(nextState, { clearDisabledCookies: true });

    const reloadBtn = document.getElementById('nefConsentReloadBtn');
    if (reloadBtn) {
      reloadBtn.hidden = !withdrewAny;
    }

    const statusMessage = withdrewAny
      ? 'Consent updated: disabled scripts will not load on future page views and accessible first-party Google Analytics cookies were cleared. Prior transmissions cannot be reversed.'
      : null;

    syncUiFromState(statusMessage);
    closePreferences();

    if (withdrewAny && statusMessage) {
      showWithdrawalToast(statusMessage);
    }

    if (typeof window.CustomEvent === 'function' && typeof window.dispatchEvent === 'function') {
      try {
        window.dispatchEvent(new window.CustomEvent('nef:consent-updated', { detail: nextState }));
      } catch {
        // Ignore in minimal environments
      }
    }

    return nextState;
  }

  function acceptAll() {
    return setConsent({ analytics: true, advertising: true });
  }

  function essentialOnly() {
    return setConsent({ analytics: false, advertising: false });
  }

  function withdrawConsent() {
    return essentialOnly();
  }

  function openPreferences() {
    const els = ensureBannerAndModal();
    if (!els || !els.modal) return;
    syncUiFromState();
    els.modal.hidden = false;
    const closeBtn = document.getElementById('nefConsentCloseBtn');
    if (closeBtn && typeof closeBtn.focus === 'function') {
      closeBtn.focus();
    }
  }

  function closePreferences() {
    const modal = document.getElementById('nefConsentModal');
    if (modal) {
      modal.hidden = true;
    }
  }

  // Keep reporting independent of navigation. Only send fixed labels and
  // validated product identifiers, never link text, email bodies or raw URLs.
  const storeLinks = new Map([
    ['https://www.amazon.co.uk/deals?tag=nef123123-21', 'amazon_uk_click'],
    ['https://link.amazon/B0fHX002w', 'amazon_us_click'],
    ['https://www.amazon.de/deals?tag=nef12312302-21', 'amazon_de_click'],
  ]);
  const profileLinks = new Map([
    ['https://www.facebook.com/Nef1231231', 'facebook'],
    ['https://www.instagram.com/nef123123/', 'instagram'],
    ['https://www.youtube.com/@NEF12312', 'youtube'],
    ['https://www.tiktok.com/@NEF123123', 'tiktok'],
  ]);

  function measureLink(event) {
    if (!event.isTrusted || event.defaultPrevented || !gaConfigured ||
        window['ga-disable-' + GA_ID] || typeof window.gtag !== 'function' ||
        (event.type === 'auxclick' && event.button !== 1)) return;
    const link = event.target?.closest?.('a[href]');
    if (!link || !readStoredState()?.analytics) return;
    const record = (name, fields) => window.gtag('event', name, { send_to: GA_ID, ...fields });
    const href = link.href;
    if (link.matches('[data-sponsor-email]') && href.startsWith('mailto:info@nef123123.co.za?')) {
      record('sponsor_email_click', { placement: link.closest('#advertise') ? 'sponsor_panel' : 'contact' });
    } else if (link.matches('.read-on-story, .news-related-list a') &&
               link.origin === location.origin && /^\/news\/[a-z0-9-]+$/.test(link.pathname)) {
      record('story_continue_click', {
        placement: link.matches('.read-on-story') ? 'article_end' : 'sidebar',
        next_story: link.pathname.slice(6),
      });
    } else if (link.matches('.story-share a.share-fb') &&
               href.startsWith('https://www.facebook.com/sharer/sharer.php?')) {
      record('story_facebook_share_click', { placement: link.closest('#articleReaderModal') ? 'reader' : 'article' });
    } else if (profileLinks.has(href)) {
      record('social_profile_click', { social_platform: profileLinks.get(href) });
    } else if (link.relList.contains('sponsored')) {
      if (storeLinks.has(href) && link.closest('.amazon-stores')) {
        record(storeLinks.get(href), { placement: 'storefront' });
        return;
      }
      if (link.closest('#liveTrendingAdsGrid') && link.pathname === '/s') {
        const query = new URL(href).searchParams;
        if (!query.get('k')?.trim() || query.getAll('tag').length !== 1) return;
        if (link.origin === 'https://www.amazon.co.uk' && query.get('tag') === 'nef123123-21') {
          record('amazon_uk_click', { placement: 'product_grid' });
        } else if (link.origin === 'https://www.amazon.de' && query.get('tag') === 'nef12312302-21') {
          record('amazon_de_click', { placement: 'product_grid' });
        }
        return;
      }
      const product = /^https:\/\/www\.amazon\.com\/dp\/([A-Z0-9]{10})(?:[/?#]|$)/.exec(href);
      if (!product || new URL(href).searchParams.get('tag') !== 'nef123123-20') return;
      const placement = link.closest('#liveTrendingAdsGrid') ? 'product_grid'
        : link.closest('#adSlideBoardCard') ? 'ad_slider'
        : link.id === 'heroSlideLink' ? 'hero' : '';
      if (placement) record('amazon_us_click', { placement, product_asin: product[1] });
    }
  }

  function bindGlobalEvents() {
    if (window.__nefConsentEventsBound) return;
    window.__nefConsentEventsBound = true;
    document.addEventListener('click', measureLink);
    document.addEventListener('auxclick', measureLink);

    document.addEventListener('click', (event) => {
      const target = event && event.target;
      if (!target || typeof target.closest !== 'function') return;

      if (target.closest('[data-consent-open]') || target.closest('#openConsentSettingsBtn')) {
        event.preventDefault();
        openPreferences();
        return;
      }

      if (target.closest('[data-consent-close="true"]')) {
        event.preventDefault();
        closePreferences();
        return;
      }

      const actionEl = target.closest('[data-consent-action]');
      if (actionEl) {
        const action = actionEl.getAttribute('data-consent-action');
        if (action === 'essential') {
          essentialOnly();
        } else if (action === 'accept-all') {
          acceptAll();
        } else if (action === 'customize') {
          openPreferences();
        }
        return;
      }

      if (target.closest('#nefConsentWithdrawBtn')) {
        essentialOnly();
      } else if (target.closest('#nefConsentAcceptAllBtn')) {
        acceptAll();
      } else if (target.closest('#nefConsentSaveBtn')) {
        const analyticsToggle = document.getElementById('nefConsentAnalyticsToggle');
        const adsToggle = document.getElementById('nefConsentAdsToggle');
        setConsent({
          analytics: Boolean(analyticsToggle && analyticsToggle.checked),
          advertising: Boolean(adsToggle && adsToggle.checked),
        });
      }
    });

    document.addEventListener('keydown', (event) => {
      if (event && event.key === 'Escape') {
        const modal = document.getElementById('nefConsentModal');
        if (modal && !modal.hidden) {
          closePreferences();
        }
      }
    });

    if (typeof window.addEventListener === 'function') {
      window.addEventListener('resize', scheduleBottomClearanceSync);
      window.addEventListener('load', scheduleBottomClearanceSync);
    }
  }

  function init() {
    const stored = readStoredState();
    applyConsentState(stored, { clearDisabledCookies: Boolean(stored && !stored.analytics) });
    bindGlobalEvents();

    const mountUi = () => {
      ensureBannerAndModal();
      syncUiFromState();
    };

    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', mountUi);
    } else {
      mountUi();
    }
  }

  window.nefConsent = {
    STORAGE_KEY,
    GA_ID,
    ADSENSE_CLIENT,
    getState: readStoredState,
    hasDecided: () => readStoredState() !== null,
    setConsent,
    acceptAll,
    essentialOnly,
    withdrawConsent,
    openPreferences,
    closePreferences,
    clearFirstPartyGoogleCookies,
  };

  init();
})();
