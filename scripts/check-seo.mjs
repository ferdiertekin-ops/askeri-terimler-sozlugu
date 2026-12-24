import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { json } from '../functions/_lib/http.js';
import { renderRobots, renderSitemap, renderTermPage, renderTermsIndex } from '../functions/_lib/site.js';
import { onRequest } from '../functions/_middleware.js';
import { onRequest as publicTermDetail } from '../functions/api/terms/[slug].js';

const ORIGIN = 'https://askeriterimlersozlugu.com';
const terms = [
  {
    id: 1,
    slug: '1st-corps',
    headword_en: '1st Corps',
    ottoman_period_term: 'Birinci Kolordu',
    modern_equivalent_tr: '1. Kolordu',
    category: 'Teşkilat',
    explanation_tr: 'Bir askerî teşkilat terimidir.',
    explanation_en: 'A military organization term.',
    updated_at: '2026-07-16T10:00:00Z',
    published_at: '2026-07-15T10:00:00Z',
    version: 1
  },
  {
    id: 2,
    slug: 'absolute-government',
    headword_en: 'Absolute Government',
    ottoman_period_term: 'Hükûmet-i Mutlaka',
    modern_equivalent_tr: 'Mutlakiyet',
    category: 'Diplomasi/Siyaset',
    explanation_tr: 'Mutlak yönetim.',
    explanation_en: 'Absolute rule.',
    updated_at: '2026-07-17T10:00:00Z',
    published_at: '2026-07-15T10:00:00Z',
    version: 1
  },
  { id: 3, slug: 'conscription-compulsory-military-service', headword_en: 'SEO redirect fixture' },
  { id: 4, slug: 'k-rk-kilisse', headword_en: 'SEO language fixture', explanation_tr: 'Sentetik Türkçe açıklama.' },
  { id: 5, slug: 'seo-draft-fixture', headword_en: 'SEO draft fixture', status: 'draft' }
];
const publishedTerms = terms.filter(term => term.status !== 'draft');

const redirects = [
  ['/terim/conscription', '/terim/conscription-compulsory-military-service/'],
  ['/terim/kirk-kilisse', '/terim/k-rk-kilisse/'],
  ['/en/term/kirk-kilisse', '/en/term/k-rk-kilisse/']
];

function fakeDb() {
  return {
    prepare(sql) {
      const statement = {
        args: [],
        bind(...args) {
          this.args = args;
          return this;
        },
        async all() {
          if (/FROM term_variants/.test(sql)) {
            return { results: this.args[0] === 2 ? [{ variant: 'Absolute rule', variant_type: 'variant', language: 'en' }] : [] };
          }
          if (/FROM term_sources/.test(sql)) {
            return { results: this.args[0] === 2 ? [{ citation: 'Test source', url: 'https://example.com/source', source_type: 'book', page_reference: '1' }] : [] };
          }
          if (/SELECT slug, headword_en, updated_at/.test(sql)) {
            return { results: publishedTerms.map(({ slug, headword_en, updated_at }) => ({ slug, headword_en, updated_at })) };
          }
          throw new Error(`Unhandled all() query: ${sql}`);
        },
        async first() {
          if (/FROM terms/.test(sql) && /WHERE slug = \?1 AND status = 'published'/.test(sql)) {
            return publishedTerms.find(term => term.slug === this.args[0]) || null;
          }
          if (/FROM site_pages/.test(sql)) {
            const dates = {
              'home-notice': '2026-07-17T09:00:00Z',
              'publication-note': '2026-07-10T09:00:00Z',
              bibliography: '2026-07-11T09:00:00Z'
            };
            return dates[this.args[0]] ? { page_key: this.args[0], updated_at: dates[this.args[0]] } : null;
          }
          throw new Error(`Unhandled first() query: ${sql}`);
        }
      };
      return statement;
    }
  };
}

function jsonLdFrom(html) {
  const match = html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/);
  assert.ok(match, 'JSON-LD block is missing');
  return JSON.parse(match[1]);
}

function assertStaticHome(html, { titleStart, canonical, tr, en }) {
  assert.match(html, new RegExp(`<title>${titleStart.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`));
  assert.equal((html.match(/<link rel="canonical"/g) || []).length, 1);
  assert.ok(html.includes(`<link rel="canonical" href="${canonical}">`));
  assert.ok(html.includes(`<link rel="alternate" hreflang="tr" href="${tr}">`));
  assert.ok(html.includes(`<link rel="alternate" hreflang="en" href="${en}">`));
  assert.ok(html.includes(`<link rel="alternate" hreflang="x-default" href="${ORIGIN}/">`));
  assert.equal(jsonLdFrom(html)['@graph'][0]['@type'], 'WebSite');
}

async function middlewareResponse(path, {
  host = 'askeriterimlersozlugu.com', db = fakeDb(), method = 'GET', headers, next = async () => new Response('next')
} = {}) {
  const request = new Request('https://' + host + path, { method, headers });
  return onRequest({
    request,
    env: {
      DB: db,
      ASSETS: {
        fetch: async assetRequest => {
          const assetPath = new URL(assetRequest.url).pathname;
          const assetFile = {
            '/404': '404.html',
            '/dictionary-d1-preview': 'dictionary-d1-preview.html',
            '/dictionary-d1-preview-en': 'dictionary-d1-preview-en.html'
          }[assetPath];
          assert.ok(assetFile, 'Unexpected asset request: ' + assetPath);
          if (assetPath === '/404') {
            assert.equal(assetRequest.headers.has('if-none-match'), false);
            assert.equal(assetRequest.headers.has('range'), false);
          }
          const body = assetRequest.method === 'HEAD' ? null : await readFile(new URL('../' + assetFile, import.meta.url), 'utf8');
          return new Response(body, { headers: { 'Content-Type': 'text/html; charset=utf-8' } });
        }
      }
    },
    next
  });
}

const [trHome, enHome] = await Promise.all([
  readFile(new URL('../dictionary-d1-preview.html', import.meta.url), 'utf8'),
  readFile(new URL('../dictionary-d1-preview-en.html', import.meta.url), 'utf8')
]);
assertStaticHome(trHome, {
  titleStart: 'Askerî Terimler Sözlüğü',
  canonical: `${ORIGIN}/`,
  tr: `${ORIGIN}/`,
  en: `${ORIGIN}/en/`
});
assertStaticHome(enHome, {
  titleStart: 'Military Terms Dictionary',
  canonical: `${ORIGIN}/en/`,
  tr: `${ORIGIN}/`,
  en: `${ORIGIN}/en/`
});

const db = fakeDb();
const trTerm = await renderTermPage(db, 'absolute-government', 'tr');
const trTermHtml = await trTerm.text();
assert.equal(trTerm.status, 200);
assert.ok(trTermHtml.includes('hreflang="x-default" href="https://askeriterimlersozlugu.com/terim/absolute-government/"'));
assert.ok(trTermHtml.includes('href="/en/term/absolute-government/" lang="en"'));
assert.ok(trTermHtml.includes('<span class="label">Harf</span><div class="value">A</div>'));
assert.ok(jsonLdFrom(trTermHtml)['@graph'].some(node => node['@type'] === 'BreadcrumbList'));

const enTerm = await renderTermPage(db, 'absolute-government', 'en');
const enTermHtml = await enTerm.text();
assert.ok(enTermHtml.includes('href="/terim/absolute-government/" lang="tr"'));
assert.ok(enTermHtml.includes('Modern Turkish: Mutlakiyet.'));
assert.ok(enTermHtml.includes('<span class="label">Explanation</span><div class="value">Absolute rule.</div>'));

const translatedFallback = await middlewareResponse('/en/term/k-rk-kilisse/');
assert.equal(translatedFallback.status, 200);
assert.ok((await translatedFallback.text()).includes(
  '<span class="label">Explanation</span><div class="value" lang="tr">Sentetik Türkçe açıklama.</div>'
));
const nativeExplanation = await middlewareResponse('/terim/k-rk-kilisse/');
assert.ok((await nativeExplanation.text()).includes(
  '<span class="label">Açıklama</span><div class="value">Sentetik Türkçe açıklama.</div>'
));
const noExplanation = await middlewareResponse('/en/term/conscription-compulsory-military-service/');
assert.ok((await noExplanation.text()).includes('<span class="label">Explanation</span><div class="value">—</div>'));

const missing = await renderTermPage(db, 'missing', 'tr');
assert.equal(missing.status, 404);
assert.equal(missing.headers.get('x-robots-tag'), 'noindex, follow');
assert.ok((await missing.text()).includes('name="robots" content="noindex,follow"'));

const indexResponse = await renderTermsIndex(db, 'tr');
const indexHtml = await indexResponse.text();
assert.ok(indexHtml.includes('id="letter-number"'));
assert.ok(indexHtml.includes('id="letter-a"'));
assert.ok(indexHtml.includes('/terim/absolute-government/'));
assert.ok(jsonLdFrom(indexHtml)['@graph'].some(node => node['@type'] === 'CollectionPage'));

const sitemap = await renderSitemap(db);
const sitemapXml = await sitemap.text();
assert.equal((sitemapXml.match(/<loc>/g) || []).length, 16);
assert.ok(sitemapXml.includes('<lastmod>2026-07-17</lastmod>'));
assert.ok(!sitemapXml.includes('/gizlilik-politikasi/'));
assert.ok(!sitemapXml.includes('/en/contact/'));
assert.ok(!sitemapXml.includes('seo-draft-fixture'));
assert.ok(!sitemapXml.includes('<loc>' + ORIGIN + '/404'));
assert.ok(!sitemapXml.includes('<loc>' + ORIGIN + '/default-content.json'));

const robots = await renderRobots();
assert.ok((await robots.text()).includes(`Sitemap: ${ORIGIN}/sitemap.xml`));

const apiResponse = json({ ok: true });
assert.equal(apiResponse.headers.get('x-robots-tag'), 'noindex, nofollow, noarchive');

for (const [path, lang, otherPath, titleStart] of [
  ['/', 'tr', '/en/', 'Askerî Terimler Sözlüğü'],
  ['/en/', 'en', '/', 'Military Terms Dictionary']
]) {
  const home = await middlewareResponse(path);
  assert.equal(home.status, 200);
  assert.equal(home.headers.get('x-robots-tag'), null);
  const homeHtml = await home.text();
  assert.ok(homeHtml.includes('<html lang="' + lang + '">'));
  assertStaticHome(homeHtml, { titleStart, canonical: ORIGIN + path, tr: ORIGIN + '/', en: ORIGIN + '/en/' });
  assert.ok(homeHtml.includes('href="' + otherPath + '"'));
  const searchHome = await middlewareResponse(path + '?q=army');
  assert.equal(searchHome.status, 200);
  assert.equal(searchHome.headers.get('x-robots-tag'), 'noindex, follow');
}

const checkedSlugs = new Set();
for (const [oldPath, target] of redirects) {
  for (const path of [oldPath, oldPath + '/']) {
    const expected = ORIGIN + target;
    for (const host of ['askeriterimlersozlugu.com', 'www.askeriterimlersozlugu.com']) {
      const response = await middlewareResponse(path + '?ref=bibliography', { host });
      assert.equal(response.status, 301, path + ' must redirect permanently');
      assert.equal(response.headers.get('location'), expected + '?ref=bibliography');
      const head = await middlewareResponse(path, { host, method: 'HEAD' });
      assert.equal(head.status, 301);
      assert.equal(head.headers.get('location'), expected);
    }
  }
  assert.ok(!sitemapXml.includes('<loc>' + ORIGIN + oldPath + '/</loc>'));
  checkedSlugs.add(target.split('/').at(-2));
}

for (const slug of checkedSlugs) {
  const trPath = '/terim/' + slug + '/';
  const enPath = '/en/term/' + slug + '/';
  for (const path of [trPath, enPath]) {
    const response = await middlewareResponse(path);
    assert.equal(response.status, 200, path + ' must resolve in one hop');
    assert.equal(response.headers.get('location'), null);
    const html = await response.text();
    assert.ok(html.includes('<link rel="canonical" href="' + ORIGIN + path + '">'));
    assert.ok(html.includes('hreflang="tr" href="' + ORIGIN + trPath + '"'));
    assert.ok(html.includes('hreflang="en" href="' + ORIGIN + enPath + '"'));
    assert.ok(html.includes('hreflang="x-default" href="' + ORIGIN + trPath + '"'));
    assert.ok(sitemapXml.includes('<loc>' + ORIGIN + path + '</loc>'));
  }
}

for (const prefix of ['/terim/', '/en/term/']) {
  for (const slug of ['seo-missing-fixture', 'seo-draft-fixture', 'captain', 'lieutenant', '%FF']) {
    const response = await middlewareResponse(prefix + slug + '/');
    assert.equal(response.status, 404, prefix + slug);
    assert.equal(response.headers.get('location'), null);
    assert.match(response.headers.get('x-robots-tag'), /\bnoindex\b/);
  }
}

for (const path of ['/404', '/404.html']) {
  const response = await middlewareResponse(path + '?ref=archive', {
    headers: { 'If-None-Match': '"cached-template"', Range: 'bytes=0-10' }
  });
  assert.equal(response.status, 404);
  assert.equal(response.headers.get('location'), null);
  assert.equal(response.headers.get('x-robots-tag'), 'noindex, nofollow');
  assert.match(response.headers.get('cache-control'), /\bno-store\b/);
  assert.match(await response.text(), /<h1>Sayfa bulunamadı<\/h1>/);
  const head = await middlewareResponse(path, { method: 'HEAD' });
  assert.equal(head.status, 404);
  assert.equal(await head.text(), '');
}

for (const path of ['/editor/panel/', '/editor-panel-private.html']) {
  const response = await middlewareResponse(path);
  assert.equal(response.status, 303);
  assert.equal(response.headers.get('location'), ORIGIN + '/editor/');
}
for (const [path, method] of [
  ['/api/editor/terms', 'GET'], ['/api/editor/terms', 'POST'], ['/api/editor/export', 'GET']
]) {
  const response = await middlewareResponse(path, { method });
  assert.equal(response.status, 401);
  assert.equal((await response.json()).error, 'unauthorized');
  assert.match(response.headers.get('x-robots-tag'), /\bnoindex\b/);
}
for (const [slug, status] of [['absolute-government', 200], ['seo-draft-fixture', 404]]) {
  const response = await middlewareResponse('/api/terms/' + slug, {
    next: () => publicTermDetail({ request: new Request(ORIGIN + '/api/terms/' + slug), env: { DB: db }, params: { slug } })
  });
  assert.equal(response.status, status);
  assert.match(response.headers.get('x-robots-tag'), /\bnoindex\b/);
  assert.equal((await response.json()).ok, status === 200);
}

const staticHeaders = await readFile(new URL('../_headers', import.meta.url), 'utf8');
assert.match(staticHeaders, /^\/default-content\.json\r?\n[ \t]+X-Robots-Tag: noindex\r?$/m);
for (const [path, file, contentType] of [
  ['/default-content.json', 'default-content.json', 'application/json'],
  ['/site.webmanifest', 'site.webmanifest', 'application/manifest+json'],
  ['/sw.js', 'sw.js', 'application/javascript'],
  ['/uygulama/', 'uygulama/index.html', 'text/html']
]) {
  const content = await readFile(new URL('../' + file, import.meta.url), 'utf8');
  const response = await middlewareResponse(path, {
    next: async () => new Response(content, { headers: { 'Content-Type': contentType } })
  });
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('content-type'), contentType);
  assert.equal(await response.text(), content);
}

for (const [path, location] of [
  ['/index.html', `${ORIGIN}/`],
  ['/en', `${ORIGIN}/en/`],
  ['/dictionary-d1-preview.html', `${ORIGIN}/`],
  ['/gizlilik', `${ORIGIN}/gizlilik-politikasi/`],
  ['/terim/absolute-government', `${ORIGIN}/terim/absolute-government/`]
]) {
  const response = await middlewareResponse(path);
  assert.equal(response.status, 301, `${path} must redirect permanently`);
  assert.equal(response.headers.get('location'), location);
}

const www = await middlewareResponse('/terimler/?test=1', { host: 'www.askeriterimlersozlugu.com' });
assert.equal(www.status, 301);
assert.equal(www.headers.get('location'), `${ORIGIN}/terimler/?test=1`);

const noDbSitemap = await middlewareResponse('/sitemap.xml', { db: null });
assert.equal(noDbSitemap.status, 503);
assert.equal(noDbSitemap.headers.get('x-robots-tag'), 'noindex, follow');

console.log('SEO checks passed.');
