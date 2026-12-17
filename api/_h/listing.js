const { getDb, guard, SITE_URL } = require('../_utils');
const { esc, shell, crumbs, safeImg, abs, kc, slugify } = require('../_seo');
const Price = require('../_price');
const { RULES, refresh } = require('../_rules');

// Samostatné adresy s vlastním titulkem pro každou kategorii a kolekci (aby je vyhledávače našly a rozlišily).
// GET /kategorie/<druh>     např. /kategorie/nahrdelniky
// GET /kolekce/<adresa>     např. /kolekce/charlotte
const CATS = {
  nahrdelniky: { one: 'Náhrdelníky', title: 'Náhrdelníky z pravých perel a minerálů', lead: 'Ručně vyráběné náhrdelníky z pravých říčních perel, přírodních minerálů a nerezové oceli. Každý kousek vzniká ručně a perly mají svůj vlastní tvar a lesk.' },
  nausnice: { one: 'Náušnice', title: 'Náušnice z pravých říčních perel', lead: 'Ručně vyráběné náušnice z pravých říčních perel, minerálů a nerezové oceli. Od drobných na každý den po výraznější kousky.' },
  naramky: { one: 'Náramky', title: 'Náramky z perel a přírodních minerálů', lead: 'Ručně vyráběné náramky z pravých říčních perel, minerálů, japonských korálků MIYUKI a nerezové oceli.' },
  prstynky: { one: 'Prstýnky', title: 'Prstýnky ručně vyráběné', lead: 'Ručně vyráběné prstýnky z pravých perel, minerálů a korálků.' },
  privesky: { one: 'Přívěsky', title: 'Přívěsky ručně vyráběné', lead: 'Ručně vyráběné přívěsky z pravých perel, minerálů a nerezové oceli.' },
  soupravy: { one: 'Sety', title: 'Sety šperků z perel a minerálů', lead: 'Sety, ve kterých k sobě náhrdelník, náramek a náušnice ladí. Ručně vyráběné z pravých říčních perel a minerálů.' },
};
const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

function notFound(res) {
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Cache-Control', 'public, s-maxage=60');
  return res.status(404).send(shell({
    title: 'Stránka nenalezena | Sága Art', description: 'Tahle stránka tu není.', path: '/', noindex: true,
    body: '<main class="pp pp-empty"><h1>Tuhle stránku tu nenajdu</h1><p>Podívejte se do nabídky.</p><a class="btn-primary" href="/#produkty">Zpět do obchodu</a></main>',
  }));
}

// Kategorie a kolekce, ze kterých se dají dělat stránky (jen s šperkem skladem). Používá i mapa stránek.
async function groups() {
  const snap = await getDb().collection('products').where('inStock', '==', true).get();
  const items = snap.docs.map(d => ({ id: d.id, ...d.data() }));
  const cols = new Map();
  items.forEach(p => { const s = slugify(p.collection); if (s && p.collection) { if (!cols.has(s)) cols.set(s, p.collection); } });
  return { items, cols };
}

module.exports = async function handler(req, res) {
  if (!guard(req, res, ['GET'])) return;
  try {
    await refresh();
    const { cat, col } = req.query || {};
    const { items, cols } = await groups();
    let name, title, h1, lead, path, list, cover = '';
    if (typeof cat === 'string') {
      const c = Object.prototype.hasOwnProperty.call(CATS, cat) ? CATS[cat] : null;
      if (!c) return notFound(res);
      list = items.filter(p => p.cat === cat);
      name = c.one; title = `${c.title} | Sága Art`; h1 = c.title; lead = c.lead; path = '/kategorie/' + cat;
    } else if (typeof col === 'string' && SLUG.test(col) && cols.has(col)) {
      name = cols.get(col);
      list = items.filter(p => slugify(p.collection) === col);
      const meta = (RULES.collections || []).find(x => slugify(x.name) === col);
      h1 = `Kolekce ${name}`; title = `Kolekce ${name}: ručně vyráběné šperky | Sága Art`;
      lead = (meta && meta.desc) || `Šperky z kolekce ${name} od Sága Art. Ručně vyráběné z pravých říčních perel a minerálů, které k sobě ladí.`;
      path = '/kolekce/' + col; cover = (meta && safeImg(meta.cover)) || '';
    } else return notFound(res);

    list = list.sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')));
    const first = list.map(p => safeImg((Array.isArray(p.imgs) ? p.imgs : [])[0])).find(Boolean) || '';
    const cards = list.map(p => {
      const img = safeImg((Array.isArray(p.imgs) ? p.imgs : [])[0]), c = Price.shown(p);
      return `<a class="pp-rel pl-card" href="/sperk/${encodeURIComponent(p.id)}"><span class="pp-rel-photo">${img ? `<img src="${esc(img)}" alt="${esc(p.name)}" loading="lazy" referrerpolicy="no-referrer">` : ''}</span><span class="pp-rel-name">${esc(p.name)}</span><span class="pp-rel-price">${esc(kc(c.price))}${c.was ? ` <s>${esc(kc(c.was))}</s>` : ''}</span></a>`;
    }).join('');
    const ld = [crumbs([['Sága Art', '/'], ['Šperky', '/#produkty'], [name, path]]), {
      '@context': 'https://schema.org', '@type': 'CollectionPage', name: h1, description: lead, url: SITE_URL + path, inLanguage: 'cs',
      mainEntity: { '@type': 'ItemList', itemListElement: list.slice(0, 50).map((p, i) => ({ '@type': 'ListItem', position: i + 1, url: `${SITE_URL}/sperk/${encodeURIComponent(p.id)}`, name: p.name })) },
    }];
    const otherCats = Object.entries(CATS).map(([k, v]) => `<a href="/kategorie/${k}"${path === '/kategorie/' + k ? ' aria-current="page"' : ''}>${esc(v.one)}</a>`).join('');
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Cache-Control', 'public, s-maxage=300, stale-while-revalidate=900');
    return res.status(200).send(shell({
      title, description: lead.slice(0, 158), path, image: cover || first, ld, noindex: list.length === 0,
      body: `<main class="pl"><nav class="pp-crumbs" aria-label="Drobečková navigace"><a href="/">Sága Art</a> / <a href="/#produkty">Šperky</a> / <span>${esc(name)}</span></nav>
<h1>${esc(h1)}</h1><p class="bl-lead">${esc(lead)}</p>
<nav class="pl-cats" aria-label="Druhy šperků">${otherCats}</nav>
${list.length ? `<div class="pp-related-grid">${cards}</div>` : '<p>Teď tu nic skladem není. Podívejte se do <a href="/#produkty">celé nabídky</a>, nebo mi napište a ráda vytvořím šperk na míru.</p>'}
<p><a class="btn-primary bl-cta" href="/#produkty">Celá nabídka</a></p></main>`,
    }));
  } catch (err) {
    console.error('listing error:', err.message);
    return notFound(res);
  }
};
module.exports.CATS = CATS;
module.exports.groups = groups;
