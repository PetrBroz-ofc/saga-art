const { noStore, clientIp, fail, guard, limitOrReject } = require('../_utils');
const C = require('../_customer');
const P = require('../_pearls');
const { sendMail, notice } = require('../_mail');

const EMAIL_RE = /^[^\s@<>()[\]\\,;:"]{1,64}@[A-Za-z0-9.-]{1,253}\.[A-Za-z]{2,24}$/;
const SENT = 'Poslala jsem ho na váš e-mail, podívejte se i do spamu. Platí 10 minut.';

// Zákaznický účet (zatím ve vývoji, zapíná se proměnnou ACCOUNTS, viz _customer.js).
// GET  /api/ucet                                  stav, přihlášený e-mail a jeho objednávky
// POST /api/ucet { action: 'code', email }        poslat přihlašovací kód
// POST /api/ucet { action: 'verify', code }       přihlásit kódem
// POST /api/ucet { action: 'logout', all? }       odhlásit (případně všude)
// POST /api/ucet { action: 'delete' }             zrušit účet
// POST /api/ucet { action: 'wish', productId, on } přidat nebo odebrat oblíbený šperk
// POST /api/ucet { action: 'wishmerge', ids }     jednou sloučit oblíbené z prohlížeče s účtem
module.exports = async function handler(req, res) {
  noStore(res);
  if (!guard(req, res, ['GET', 'POST'])) return;
  try {
    const state = { enabled: C.publicOn(), testing: C.testers().length > 0 };
    const off = !state.enabled && !state.testing;

    if (req.method === 'GET') {
      if (off) return res.status(200).json({ ...state, user: null });
      const who = await C.customerSession(req);
      if (!who) return res.status(200).json({ ...state, user: null });
      const [orders, pearls, history, me, name] = await Promise.all([C.ordersFor(who.email), C.pearlsOf(who.id), P.entriesFor(who.id), C.profile(who.id), C.nameFor(who.email)]);
      const products = await C.productCards([...me.wishlist, ...orders.flatMap(o => o.lines.map(l => l.id))]);
      return res.status(200).json({ ...state, user: { email: who.email, name, since: me.since }, orders, pearls, history, wishlist: me.wishlist, products });
    }

    const b = req.body;
    if (b.action === 'logout') {
      const who = b.all === true && !off ? await C.customerSession(req) : null;
      if (who) await C.revokeAll(who.id);
      C.signOut(res);
      return res.status(200).json({ ok: true });
    }
    if (off) return fail(res, 403, 'Zákaznické účty jsou ve vývoji, zatím nefungují.');

    if (b.action === 'code') {
      if (b.website) return res.status(200).json({ ok: true, message: SENT }); // past na roboty
      const email = typeof b.email === 'string' ? b.email.trim().toLowerCase() : '';
      if (email.length > 254 || !EMAIL_RE.test(email)) return fail(res, 400, 'Zkontrolujte prosím e-mail.');
      if (!(await limitOrReject(res, 'cust_code_ip', clientIp(req), 5, 60 * 60 * 1000))) return;
      if (!(await limitOrReject(res, 'cust_code_mail', email, 3, 60 * 60 * 1000))) return;
      // odpověď je vždy stejná, takže nejde zjistit, kdo má účet nebo kdo je mezi testery
      if (!C.allowed(email)) return res.status(200).json({ ok: true, message: SENT });
      // strop pro celý web, aby se nedal vyčerpat denní limit e-mailů potřebný pro objednávky
      if (!(await limitOrReject(res, 'cust_code_all', 'global', 40, 24 * 60 * 60 * 1000))) return;
      const { cid, code } = await C.createChallenge(res, email);
      try {
        await sendMail({ to: email, ...notice('Přihlašovací kód: ' + code, `Dobrý den,\n\nváš kód pro přihlášení do účtu Sága Art je ${code}.\n\nPlatí 10 minut a jde použít jen jednou. Pokud jste o něj nežádali, nemusíte nic dělat.`) });
      } catch (err) {
        await C.dropChallenge(cid);
        console.error('přihlašovací kód se neodeslal:', err.message);
        return fail(res, 502, 'Kód se nepodařilo odeslat. Zkuste to prosím za chvíli.');
      }
      return res.status(200).json({ ok: true, message: SENT });
    }

    if (b.action === 'verify') {
      if (!(await limitOrReject(res, 'cust_verify_ip', clientIp(req), 20, 60 * 60 * 1000))) return;
      const code = String(b.code || '').replace(/\s/g, '');
      if (!/^\d{6}$/.test(code)) return fail(res, 400, 'Kód má 6 číslic.');
      const out = await C.verifyChallenge(req, res, code);
      if (out.error) return fail(res, 400, out.error);
      await C.signIn(res, out.email);
      return res.status(200).json({ ok: true });
    }

    if (b.action === 'wish' || b.action === 'wishmerge') {
      const who = await C.customerSession(req);
      if (!who) return fail(res, 401, 'Nejste přihlášeni.');
      if (!(await limitOrReject(res, 'cust_wish', who.id, 300, 60 * 60 * 1000))) return;
      if (b.action === 'wish') {
        if (!C.cleanIds([b.productId]).length || typeof b.on !== 'boolean') return fail(res, 400, 'Neplatný šperk');
        return res.status(200).json({ ok: true, wishlist: await C.changeWishlist(who.id, list => (b.on ? [...list, b.productId] : list.filter(x => x !== b.productId))) });
      }
      return res.status(200).json({ ok: true, wishlist: await C.changeWishlist(who.id, list => [...list, ...C.cleanIds(b.ids)]) });
    }

    if (b.action === 'delete') {
      const who = await C.customerSession(req);
      if (!who) return fail(res, 401, 'Nejste přihlášeni.');
      await C.removeAccount(who.id);
      C.signOut(res);
      return res.status(200).json({ ok: true });
    }
    return fail(res, 400, 'Neznámý požadavek');
  } catch (err) {
    console.error('ucet error:', err.message);
    return fail(res, 500, 'Interní chyba serveru');
  }
};
