const { getDb, guard, SITE_URL } = require('../_utils');
const { esc, shell, crumbs, safeImg, abs, czDate } = require('../_seo');
const B = require('../_blog');

// GET /blog            přehled článků (psaných v administraci i těch hotových)
// GET /blog/<adresa>   jeden článek
function notFound(res) {
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Cache-Control', 'public, s-maxage=60');
  return res.status(404).send(shell({
    title: 'Článek nenalezen | Sága Art', description: 'Tenhle článek tu není.', path: '/blog', noindex: true,
    body: '<main class="pp pp-empty"><h1>Tenhle článek tu nenajdu</h1><p>Možná byl odstraněn. Podívejte se na ostatní.</p><a class="btn-primary" href="/blog">Zpět na blog</a></main>',
  }));
}

module.exports = async function handler(req, res) {
  if (!guard(req, res, ['GET'])) return;
  try {
    const slug = req.query?.slug;
    if (slug === undefined) return list(res);
    if (typeof slug !== 'string' || !B.SLUG_RE.test(slug)) return notFound(res);
    const snap = await getDb().collection('posts').doc(slug).get();
    if (!snap.exists || snap.data().status !== 'published') return notFound(res);
    const p = { slug, ...snap.data() };
    const path = '/blog/' + slug;
    const img = safeImg(p.image);
    const published = B.iso(p.publishedAt), modified = B.iso(p.updatedAt) || published;
    const ld = [{
      '@context': 'https://schema.org', '@type': 'BlogPosting', headline: p.title, description: B.describe(p),
      ...(img ? { image: [abs(img)] } : {}), datePublished: published, dateModified: modified, inLanguage: 'cs',
      mainEntityOfPage: SITE_URL + path, author: { '@type': 'Person', name: 'Petra Miklušáková' },
      publisher: { '@type': 'Organization', name: 'Sága Art', logo: { '@type': 'ImageObject', url: SITE_URL + '/apple-touch-icon.png' } },
    }, crumbs([['Sága Art', '/'], ['Blog', '/blog'], [p.title, path]])];
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.setHeader('Cache-Control', 'public, s-maxage=60, stale-while-revalidate=300');
    return res.status(200).send(shell({
      title: `${p.title} | Sága Art`, description: B.describe(p), path, image: img, type: 'article', ld,
      body: `<main class="bl"><article>
<nav class="pp-crumbs" aria-label="Drobečková navigace"><a href="/">Sága Art</a> / <a href="/blog">Blog</a></nav>
<h1>${esc(p.title)}</h1>
<p class="bl-date"><time datetime="${esc(published)}">${esc(czDate(published))}</time></p>
${img ? `<img class="bl-cover" src="${esc(img)}" alt="${esc(p.title)}" referrerpolicy="no-referrer">` : ''}
<div class="bl-body">${B.renderBody(p.body)}</div>
<p><a class="btn-primary bl-cta" href="/#produkty">Prohlédnout šperky</a></p>
<p><a href="/blog">← Další články</a></p>
</article></main>`,
    }));
  } catch (err) {
    console.error('blog error:', err.message);
    return notFound(res);
  }
};

async function list(res) {
  const posts = await B.published();
  const items = [
    ...posts.map(p => ({ title: p.title, url: '/blog/' + p.slug, excerpt: B.describe(p), image: safeImg(p.image), date: B.iso(p.publishedAt) })),
    ...B.FEATURED.map(f => ({ ...f, date: '' })),
  ];
  const ld = [
    { '@context': 'https://schema.org', '@type': 'Blog', name: 'Blog Sága Art', url: SITE_URL + '/blog', inLanguage: 'cs' },
    crumbs([['Sága Art', '/'], ['Blog', '/blog']]),
    { '@context': 'https://schema.org', '@type': 'ItemList', itemListElement: items.map((x, i) => ({ '@type': 'ListItem', position: i + 1, url: SITE_URL + x.url, name: x.title })) },
  ];
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Cache-Control', 'public, s-maxage=60, stale-while-revalidate=300');
  return res.status(200).send(shell({
    title: 'Blog o šperkách z pravých perel a minerálů | Sága Art',
    description: 'Články o pravých perlách, minerálech, nerezové oceli a péči o šperky. Ručně vyráběné šperky Sága Art.', path: '/blog', ld,
    body: `<main class="bl bl-list"><h1>Blog</h1><p class="bl-lead">Články o perlách, minerálech a péči o šperky.</p>
<div class="bl-grid">${items.map(x => `<a class="bl-card" href="${esc(x.url)}">${x.image ? `<span class="bl-card-photo"><img src="${esc(x.image)}" alt="" loading="lazy" referrerpolicy="no-referrer"></span>` : ''}<span class="bl-card-body">${x.date ? `<small>${esc(czDate(x.date))}</small>` : ''}<strong>${esc(x.title)}</strong><span>${esc(x.excerpt)}</span></span></a>`).join('')}</div></main>`,
  }));
}
