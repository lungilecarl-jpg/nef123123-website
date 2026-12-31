import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import { activitySnapshot, renderTimedPortrait } from './scripts/malema-posts.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const newsDir = path.resolve(__dirname, 'news');

const STATIC_ROOT_PAGES = ['about', 'contact', 'privacy', 'terms', 'editorial-policy'];

function getMultiPageInputs() {
  const inputs = {
    main: path.resolve(__dirname, 'index.html'),
  };
  for (const page of STATIC_ROOT_PAGES) {
    const filePath = path.resolve(__dirname, `${page}.html`);
    if (fs.existsSync(filePath)) {
      inputs[page] = filePath;
    }
  }
  const adminHtml = path.resolve(__dirname, 'admin', 'index.html');
  if (fs.existsSync(adminHtml)) {
    inputs.admin = adminHtml;
  }
  if (fs.existsSync(newsDir)) {
    for (const file of fs.readdirSync(newsDir)) {
      if (file.endsWith('.html')) {
        const slug = file.replace(/\.html$/i, '');
        inputs[slug === 'index' ? 'news-index' : `news-${slug}`] = path.resolve(newsDir, file);
      }
    }
  }
  return inputs;
}

function cleanNewsUrlMiddleware(baseDir) {
  return (req, _res, next) => {
    if (!req.url) return next();
    const [pathname, query] = req.url.split('?');
    const normalizedRoot = pathname.replace(/\/+$/, '').toLowerCase();
    if (/^\/admin\/?$/i.test(pathname)) {
      const adminCandidate = path.join(baseDir, 'admin', 'index.html');
      if (fs.existsSync(adminCandidate)) {
        req.url = `/admin/index.html${query ? `?${query}` : ''}`;
      }
    } else if (/^\/news\/?$/i.test(pathname)) {
      const archiveCandidate = path.join(baseDir, 'news', 'index.html');
      if (fs.existsSync(archiveCandidate)) {
        req.url = `/news/index.html${query ? `?${query}` : ''}`;
      }
    } else if (STATIC_ROOT_PAGES.includes(normalizedRoot.slice(1))) {
      const pageCandidate = path.join(baseDir, `${normalizedRoot.slice(1)}.html`);
      if (fs.existsSync(pageCandidate)) {
        req.url = `/${normalizedRoot.slice(1)}.html${query ? `?${query}` : ''}`;
      }
    } else if (/^\/news\/[a-z0-9-]+\/?$/i.test(pathname)) {
      const normalized = pathname.replace(/\/+$/, '');
      const candidateFile = path.join(baseDir, `${normalized}.html`);
      if (fs.existsSync(candidateFile)) {
        req.url = `${normalized}.html${query ? `?${query}` : ''}`;
      }
    }
    next();
  };
}

export default defineConfig({
  server: {
    allowedHosts: true,
  },
  plugins: [
    {
      name: 'nef-reader-assets',
      enforce: 'pre',
      transform(code,id) {
        if (!id.endsWith('/styles.css')) return;
        const lean=code.replaceAll('/assets/eff-assistance-logo.png','/assets/nef-fast-eff.webp');
        const stable='\n#nefConsentBanner, #nefConsentBanner * { font-family:system-ui,Arial,sans-serif; }';
        return lean.replace(/^@import url\('https:\/\/fonts\.googleapis\.com[^']+'\);/, '') + stable;
      },
      transformIndexHtml: {
        order: 'post',
        handler(html) {
          if (!html.includes('/assets/styles-')) return html;
          // Display system fallbacks immediately while the typefaces download.
          const fontUrl='https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;500;600;700;800&amp;family=Playfair+Display:wght@600;700;800&amp;display=swap';
          return html.replace('</head>', '<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin><link rel="stylesheet" href="'+fontUrl+'" media="print" onload="this.media=\'all\'"><noscript><link rel="stylesheet" href="'+fontUrl+'"></noscript></head>');
        }
      }
    },
    {
      name: 'nef123123-clean-news-urls',
      transformIndexHtml: {
        order: 'pre',
        handler(html) {
          return renderTimedPortrait(html).replace(/<img\b[^>]*>/g, tag=>tag
            .replace(/src="(?:\.\.?\/)?src\/assets\/images\/regenerated_image_(?:1794535449785|1794535451736|1794535452918|1794535454253)\.jpg"/,'src="/assets/nef-fast-brand.webp"')
            .replace('src="/assets/nef-fast-brand.webp" alt="NEF123123 Emblem Logo"','src="/assets/nef-fast-brand.webp" width="90" height="90" alt="NEF123123 Emblem Logo"')
            .replace('/assets/eff-assistance-logo.png','/assets/nef-fast-eff.webp')
            .replace('/assets/malema-x-portrait.jpg','/assets/nef-fast-portrait.webp')
            .replace('src="/nef123123-social-card.png"','src="/assets/nef-fast-news.webp"'));
        },
      },
      generateBundle(){
        const activity=activitySnapshot(fs.readFileSync(path.join(__dirname,'index.html'),'utf8'));
        this.emitFile({type:'asset',fileName:'data/malema-activity.json',source:JSON.stringify(activity)});
      },
      configureServer(server) {
        server.middlewares.use(cleanNewsUrlMiddleware(__dirname));
      },
      configurePreviewServer(server) {
        server.middlewares.use(cleanNewsUrlMiddleware(path.resolve(__dirname, 'dist')));
      },
    },
  ],
  build: {
    rollupOptions: {
      input: getMultiPageInputs(),
    },
  },
});
