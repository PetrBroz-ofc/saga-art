const { getDb, fail, requireAdmin, limitOrReject } = require('../_utils');
const B = require('../_blog');
const { indexNow } = require('../_seo');

// Blog v administraci (jen přihlášená správa).
// GET    /api/blog-admin                 všechny články, i koncepty
// POST   /api/blog-admin                 nový článek
// PATCH  /api/blog-admin { slug, … }     úprava článku
// DELETE /api/blog-admin { slug }        smazání
// Zveřejněný článek se hned objeví na webu a mapě stránek a oznámí se vyhledávačům (IndexNow).
module.exports = async function handler(req, res) {
  if (!(await requireAdmin(req, res, ['GET', 'POST', 'PATCH', 'DELETE']))) return;
  const col = getDb().collection('posts');
  try {
    if (req.method === 'GET') {
      const snap = await col.get();
      return res.status(200).json(snap.docs.map(d => {
        const p = d.data();
        return { slug: d.id, title: p.title, excerpt: p.excerpt || '', body: p.body || '', image: p.image || '', status: p.status, publishedAt: B.iso(p.publishedAt), updatedAt: B.iso(p.updatedAt) || B.iso(p.createdAt) };
      }).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)));
    }
    if (!(await limitOrReject(res, 'blog_write', 'global', 200, 60 * 60 * 1000))) return;
    const slug = req.body?.slug;

    if (req.method === 'POST') {
      const v = B.validate(req.body, { creating: true });
      if (v.error) return fail(res, 400, v.error);
      const { slug: id, ...data } = v.data;
      const now = new Date();
      try {
        await col.doc(id).create({ ...data, createdAt: now, updatedAt: now, ...(data.status === 'published' ? { publishedAt: now } : {}) });
      } catch (err) {
        if (err.code === 6) return fail(res, 409, 'Článek s touhle adresou už existuje. Změňte adresu.');
        throw err;
      }
      let sent = false;
      if (data.status === 'published') sent = await indexNow(['/blog/' + id, '/blog']);
      return res.status(201).json({ ok: true, slug: id, indexed: sent });
    }

    if (typeof slug !== 'string' || !B.SLUG_RE.test(slug)) return fail(res, 400, 'Neplatný článek');
    const ref = col.doc(slug);
    const snap = await ref.get();
    if (!snap.exists) return fail(res, 404, 'Článek neexistuje');

    if (req.method === 'DELETE') {
      await ref.delete();
      if (snap.data().status === 'published') await indexNow(['/blog/' + slug, '/blog']);
      return res.status(200).json({ ok: true });
    }

    const v = B.validate(req.body, { creating: false });
    if (v.error) return fail(res, 400, v.error);
    const cur = snap.data(), now = new Date();
    await ref.update({ ...v.data, updatedAt: now, ...(v.data.status === 'published' && !cur.publishedAt ? { publishedAt: now } : {}) });
    let sent = false;
    if (v.data.status === 'published' || cur.status === 'published') sent = await indexNow(['/blog/' + slug, '/blog']);
    return res.status(200).json({ ok: true, indexed: sent });
  } catch (err) {
    console.error('blog admin error:', err.message);
    return fail(res, 500, 'Interní chyba serveru');
  }
};
