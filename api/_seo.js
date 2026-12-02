'use strict';
// Společný základ pro stránky, které web skládá na serveru (blog, kategorie, kolekce):
// hlavička s titulkem a popisem, kanonická adresa, strukturovaná data, a hlášení nových adres vyhledávačům.

const { SITE_URL } = require('./_utils');

const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const jsonLd = o => JSON.stringify(o).replace(/</g, '\\u003c');
const SAFE_IMG = /^(\/img\/[A-Za-z0-9\/_-]+\.(?:jpg|png|webp)|\/media\/[a-f0-9]{24}\.(?:jpg|png|webp)|https:\/\/res\.cloudinary\.com\/[^\s"'<>]+)$/;
const safeImg = u => (SAFE_IMG.test(String(u || '')) ? String(u) : '');
const abs = u => (u.startsWith('/') ? SITE_URL + u : u);
const kc = n => Number(n).toLocaleString('cs-CZ') + ' Kč';
const czDate = iso => (iso ? new Date(iso).toLocaleDateString('cs-CZ', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/Prague' }) : '');

// bez diakritiky, malá písmena, spojovníky: „Šperky z perel!“ → sperky-z-perel
const slugify = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80);

const FOOT = '<footer class="pp-foot"><a href="/">Sága Art</a> · <a href="/blog">Blog</a> · <a href="/obchodni-podminky">Obchodní podmínky</a> · <a href="/ochrana-osobnich-udaju">Ochrana osobních údajů</a> · <a href="/odstoupeni">Odstoupit od smlouvy</a> · <a href="/cookies">Cookies</a> · <button type="button" class="foot-cookie" data-cookie-settings>Nastavení cookies</button></footer>';

// Celá stránka. opts: { title, description, path, image, type, noindex, ld: [objekty], body }
function shell(o) {
  const url = SITE_URL + o.path;
  const img = o.image ? abs(o.image) : SITE_URL + '/img/og.jpg';
  return `<!doctype html>
<html lang="cs"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(o.title)}</title>
<meta name="description" content="${esc(o.description)}">
<link rel="canonical" href="${esc(url)}">
${o.noindex ? '<meta name="robots" content="noindex, follow">' : '<meta name="robots" content="index, follow, max-image-preview:large">'}
<meta property="og:type" content="${o.type || 'website'}"><meta property="og:site_name" content="Sága Art"><meta property="og:locale" content="cs_CZ">
<meta property="og:title" content="${esc(o.title)}"><meta property="og:description" content="${esc(o.description)}"><meta property="og:url" content="${esc(url)}"><meta property="og:image" content="${esc(img)}">
<meta name="twitter:card" content="summary_large_image">
<link rel="icon" href="/favicon.svg" type="image/svg+xml"><link rel="icon" href="/favicon-32.png" type="image/png" sizes="32x32"><link rel="apple-touch-icon" href="/apple-touch-icon.png">
<meta name="theme-color" content="#f8f7fb">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Instrument+Sans:wght@400;500&family=Newsreader:ital,opsz,wght@0,6..72,400;1,6..72,400&display=swap" rel="stylesheet">
<link rel="stylesheet" href="/css/shop.css"><link rel="stylesheet" href="/css/page.css">
<script src="/js/theme.js"></script>
${(o.ld || []).map(x => `<script type="application/ld+json">${jsonLd(x)}</script>`).join('\n')}
</head><body>
<header class="pp-head"><a href="/" class="nav-logo" data-cms-logo>Sága <em>Art</em></a><a class="pp-back" href="/#produkty">← Zpět do obchodu</a></header>
${o.body}
${FOOT}
<script src="/js/consent.js" defer></script>
</body></html>`;
}

function crumbs(list) {
  return { '@context': 'https://schema.org', '@type': 'BreadcrumbList', itemListElement: list.map(([name, path], i) => ({ '@type': 'ListItem', position: i + 1, name, item: SITE_URL + path })) };
}

// IndexNow: hlásí nové a změněné adresy vyhledávačům, které ho podporují (Seznam, Bing a další).
// Klíč je veřejný záměrně, ověřuje se souborem /<klíč>.txt na webu. Google IndexNow nepoužívá, ten čte mapu stránek.
const INDEXNOW_KEY = 'ce7debb90fe4aa18e8a4a6ddad94bbba';
async function indexNow(paths) {
  if (process.env.VERCEL_ENV !== 'production') return false;
  try {
    const r = await fetch('https://api.indexnow.org/indexnow', {
      method: 'POST', headers: { 'Content-Type': 'application/json; charset=utf-8' },
      body: JSON.stringify({ host: new URL(SITE_URL).host, key: INDEXNOW_KEY, keyLocation: `${SITE_URL}/${INDEXNOW_KEY}.txt`, urlList: paths.map(p => SITE_URL + p) }),
      signal: AbortSignal.timeout(5000),
    });
    return r.ok || r.status === 202;
  } catch (err) {
    console.error('IndexNow selhal:', err.message);
    return false;
  }
}

module.exports = { esc, jsonLd, safeImg, abs, kc, czDate, slugify, shell, crumbs, indexNow, INDEXNOW_KEY, SITE_URL };
