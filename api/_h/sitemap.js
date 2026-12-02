const { getDb, SITE_URL, guard, fail } = require('../_utils');
const { safeImg, abs, slugify } = require('../_seo');
const B = require('../_blog');
const { CATS, groups } = require('./listing');

// GET /sitemap.xml — mapa stránek pro vyhledávače: úvod, informační stránky, články blogu, kategorie, kolekce
// a každý šperk skladem. Každá adresa má datum poslední změny, šperky i články i fotky (kvůli vyhledávání obrázků).
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' }[c]));
const day = v => (v && typeof v.toDate === 'function' ? v.toDate() : v instanceof Date ? v : v ? new Date(v) : null);
const ymd = v => { const d = day(v); return d && !isNaN(d) ? d.toISOString().slice(0, 10) : ''; };
const STATIC = [['/', 'weekly', '1.0'], ['/blog', 'weekly', '0.7'], ['/pece-o-sperky', 'yearly', '0.5'], ['/miyuki', 'yearly', '0.5'], ['/prave-perly', 'yearly', '0.5'], ['/nerezova-ocel', 'yearly', '0.5'], ['/obchodni-podminky', 'yearly', '0.3'], ['/ochrana-osobnich-udaju', 'yearly', '0.3'], ['/cookies', 'yearly', '0.2']];

module.exports = async function handler(req, res) {
  if (!guard(req, res, ['GET'])) return;
  try {
    const [{ items, cols }, posts] = await Promise.all([groups(), B.published()]);
    const urls = [];
    const add = (path, f, pr, last, images = []) => urls.push({ loc: SITE_URL + path, f, pr, last: ymd(last), images: images.map(safeImg).filter(Boolean).slice(0, 6) });
    const newest = list => list.map(p => ymd(p.updatedAt || p.createdAt)).filter(Boolean).sort().pop() || '';

    STATIC.forEach(([p, f, pr]) => add(p, f, pr, p === '/' ? newest(items) : p === '/blog' ? posts[0] && posts[0].updatedAt || posts[0] && posts[0].publishedAt : ''));
    Object.keys(CATS).forEach(k => { const list = items.filter(p => p.cat === k); if (list.length) add('/kategorie/' + k, 'weekly', '0.8', newest(list), list.slice(0, 3).flatMap(p => (p.imgs || []).slice(0, 1))); });
    [...cols.keys()].forEach(s => { const list = items.filter(p => slugify(p.collection) === s); add('/kolekce/' + s, 'weekly', '0.8', newest(list), list.slice(0, 3).flatMap(p => (p.imgs || []).slice(0, 1))); });
    posts.forEach(p => add('/blog/' + p.slug, 'monthly', '0.7', p.updatedAt || p.publishedAt, [p.image].filter(Boolean)));
    items.filter(d => /^[A-Za-z0-9_-]{1,128}$/.test(d.id)).forEach(p => add('/sperk/' + encodeURIComponent(p.id), 'weekly', '0.9', p.updatedAt || p.createdAt, p.imgs || []));

    const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">\n${urls.map(u => `  <url><loc>${esc(u.loc)}</loc>${u.last ? `<lastmod>${u.last}</lastmod>` : ''}<changefreq>${u.f}</changefreq><priority>${u.pr}</priority>${u.images.map(i => `<image:image><image:loc>${esc(abs(i))}</image:loc></image:image>`).join('')}</url>`).join('\n')}\n</urlset>\n`;
    res.setHeader('Content-Type', 'application/xml; charset=utf-8');
    res.setHeader('Cache-Control', 'public, s-maxage=900, stale-while-revalidate=3600');
    return res.status(200).send(xml);
  } catch (err) {
    console.error('sitemap error:', err.message);
    return fail(res, 500, 'Interní chyba serveru');
  }
};
