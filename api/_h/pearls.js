const { getDb, fail, requireAdmin, limitOrReject } = require('../_utils');
const P = require('../_pearls');
const C = require('../_customer');
const Loyalty = require('../_loyalty');

// Perličky v administraci (jen přihlášená správa).
// GET  /api/pearls                       seznam účtů: jméno, e-mail, perličky, počet a součet nákupů
// GET  /api/pearls?id=<účet>             jeden účet: nákupy a historie perliček
// POST /api/pearls { id, delta, note }   přidat (kladné číslo) nebo odebrat (záporné) perličky
const PAID = ['paid', 'shipped'];
const iso = v => v?.toISOString?.() || '';
const ownName = a => `${a.profile?.jmeno || ''} ${a.profile?.prijmeni || ''}`.trim();
const withName = (a, s) => ({ ...s, name: ownName(a) || s.name, phone: a.profile?.telefon || '' });

// Jméno a nákupy se berou z objednávek se stejným e-mailem
function summary(orders) {
  const sorted = orders.slice().sort((a, b) => (b.createdAt?.getTime?.() || 0) - (a.createdAt?.getTime?.() || 0));
  const named = sorted.find(o => o.customer?.jmeno || o.customer?.prijmeni);
  const paid = sorted.filter(o => PAID.includes(o.status));
  return {
    name: named ? `${named.customer.jmeno || ''} ${named.customer.prijmeni || ''}`.trim() : '',
    orders: paid.length,
    spent: paid.reduce((s, o) => s + (Number(o.total) || 0), 0),
  };
}

module.exports = async function handler(req, res) {
  if (!(await requireAdmin(req, res, ['GET', 'POST']))) return;
  const db = getDb();
  try {
    if (req.method === 'POST') {
      if (!(await limitOrReject(res, 'pearls_adjust', 'global', 600, 60 * 60 * 1000))) return;
      const out = await P.adjust(req.body.id, req.body.delta, req.body.note, 'admin');
      if (out.error) return fail(res, out.status, out.error);
      return res.status(200).json({ ok: true, pearls: out.pearls });
    }

    const id = req.query?.id;
    if (id !== undefined) {
      if (typeof id !== 'string' || !P.ID_RE.test(id)) return fail(res, 400, 'Neplatný účet');
      const snap = await db.collection('customers').doc(id).get();
      if (!snap.exists) return fail(res, 404, 'Účet už neexistuje.');
      let a = snap.data();
      await Loyalty.settle(id, a);
      a = (await db.collection('customers').doc(id).get()).data();
      const found = await Loyalty.ordersOf(a.email);
      return res.status(200).json({
        account: { id, email: a.email, pearls: Number(a.pearls) || 0, createdAt: iso(a.createdAt), lastLoginAt: iso(a.lastLoginAt), ...withName(a, summary(found)) },
        history: await C.ordersFor(a.email),
        entries: await P.entriesFor(id),
        pending: await Loyalty.pending(a, found),
      });
    }

    const [accounts, orders] = await Promise.all([db.collection('customers').get(), db.collection('orders').get()]);
    const byMail = new Map();
    orders.docs.forEach(d => {
      const o = d.data(), mail = o.customer?.email;
      if (mail) { if (!byMail.has(mail)) byMail.set(mail, []); byMail.get(mail).push(o); }
    });
    // připsat uzrálé objednávky, ať seznam ukazuje skutečný stav
    const fresh = await Promise.all(accounts.docs.map(async d => {
      let a = d.data();
      const mine = orders.docs.map(o => ({ id: o.id, ...o.data() })).filter(o => o.customer?.email === a.email);
      if (await Loyalty.settle(d.id, a, mine)) a = (await db.collection('customers').doc(d.id).get()).data();
      return { id: d.id, data: () => a };
    }));
    const list = fresh.map(d => {
      const a = d.data();
      return { id: d.id, email: a.email, pearls: Number(a.pearls) || 0, createdAt: iso(a.createdAt), lastLoginAt: iso(a.lastLoginAt), ...withName(a, summary(byMail.get(a.email) || [])) };
    }).sort((x, y) => y.createdAt.localeCompare(x.createdAt));
    return res.status(200).json({ accounts: list, mode: C.publicOn() ? 'on' : C.testers().length ? 'test' : 'off' });
  } catch (err) {
    console.error('pearls error:', err.message);
    return fail(res, 500, 'Interní chyba serveru');
  }
};
