const { noStore, clientIp, fail, guard, limitOrReject } = require('../_utils');
const C = require('../_customer');
const P = require('../_pearls');
const Password = require('../_password');
const Loyalty = require('../_loyalty');
const { sendMail, notice } = require('../_mail');

const EMAIL_RE = /^[^\s@<>()[\]\\,;:"]{1,64}@[A-Za-z0-9.-]{1,253}\.[A-Za-z]{2,24}$/;
const SENT = 'Poslala jsem ho na váš e-mail, podívejte se i do spamu. Platí 10 minut.';

// Zákaznický účet (zapíná se proměnnou ACCOUNTS, viz _customer.js).
// GET  /api/ucet                                  stav, přihlášený e-mail a jeho objednávky
// POST /api/ucet { action: 'register', email, password, jmeno, prijmeni, telefon, ulice?, mesto?, psc?, zeme }
// POST /api/ucet { action: 'login', email, password }
// POST /api/ucet { action: 'reset', email, password }   zapomenuté heslo
// POST /api/ucet { action: 'profile', … }          uložit údaje (předvyplňují se v pokladně)
// POST /api/ucet { action: 'password', current, password }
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
      const mine = await C.details(who.id);
      // pokladna potřebuje jen údaje k předvyplnění
      if (req.query?.jen === 'udaje') return res.status(200).json({ ...state, user: { email: who.email }, profile: mine.profile });
      // nejdřív připsat, co už uzrálo, potom teprve číst stav
      const account = await C.account(who.id);
      const found = await Loyalty.ordersOf(who.email);
      await Loyalty.settle(who.id, account, found);
      const waiting = await Loyalty.pending(account, await Loyalty.ordersOf(who.email));
      const [orders, pearls, history, me, name] = await Promise.all([C.ordersFor(who.email), C.pearlsOf(who.id), P.entriesFor(who.id), C.profile(who.id), C.nameFor(who.email)]);
      const products = await C.productCards([...me.wishlist, ...orders.flatMap(o => o.lines.map(l => l.id))]);
      const own = `${mine.profile.jmeno} ${mine.profile.prijmeni}`.trim();
      return res.status(200).json({ ...state, user: { email: who.email, name: own || name, since: me.since }, profile: mine.profile, hasPassword: mine.hasPassword, pending: waiting, orders, pearls, history, wishlist: me.wishlist, products });
    }

    const b = req.body;
    if (b.action === 'logout') {
      const who = b.all === true && !off ? await C.customerSession(req) : null;
      if (who) await C.revokeAll(who.id);
      C.signOut(res);
      return res.status(200).json({ ok: true });
    }
    if (off) return fail(res, 403, 'Přihlášení zatím není spuštěné.');

    // přihlášení heslem
    if (b.action === 'login') {
      const email = typeof b.email === 'string' ? b.email.trim().toLowerCase() : '';
      if (email.length > 254 || !EMAIL_RE.test(email) || typeof b.password !== 'string' || !b.password) return fail(res, 400, 'Vyplňte prosím e-mail a heslo.');
      if (!(await limitOrReject(res, 'cust_login_ip', clientIp(req), 20, 60 * 60 * 1000))) return;
      if (!(await limitOrReject(res, 'cust_login_mail', email, 10, 60 * 60 * 1000))) return;
      if (!(await C.loginPassword(res, email, b.password))) return fail(res, 400, 'E-mail nebo heslo nesouhlasí.');
      return res.status(200).json({ ok: true });
    }

    // registrace, nové heslo i přihlášení kódem: vždy se nejdřív ověří e-mail
    if (b.action === 'code' || b.action === 'register' || b.action === 'reset') {
      if (b.website) return res.status(200).json({ ok: true, message: SENT }); // past na roboty
      const email = typeof b.email === 'string' ? b.email.trim().toLowerCase() : '';
      if (email.length > 254 || !EMAIL_RE.test(email)) return fail(res, 400, 'Zkontrolujte prosím e-mail.');
      // nejdřív zkontrolovat údaje, ať překlep ve formuláři nespotřebuje limit na kódy
      let profile = null;
      if (b.action !== 'code') {
        const bad = Password.problem(b.password, email);
        if (bad) return fail(res, 400, bad);
        if (b.action === 'register') {
          const v = C.validateProfile(b);
          if (v.error) return fail(res, 400, v.error);
          profile = v.data;
        }
      }
      if (!(await limitOrReject(res, 'cust_code_ip', clientIp(req), 5, 60 * 60 * 1000))) return;
      if (!(await limitOrReject(res, 'cust_code_mail', email, 3, 60 * 60 * 1000))) return;
      // otisk hesla se počítá vždy (i pro nepovolenou adresu), ať odpověď trvá stejně
      const pending = b.action === 'code' ? null : { passwordHash: await Password.hash(b.password), ...(profile ? { profile } : {}) };
      // odpověď je vždy stejná, takže nejde zjistit, kdo má účet nebo kdo je mezi testery
      if (!C.allowed(email)) return res.status(200).json({ ok: true, message: SENT });
      // strop pro celý web, aby se nedal vyčerpat denní limit e-mailů potřebný pro objednávky
      if (!(await limitOrReject(res, 'cust_code_all', 'global', 40, 24 * 60 * 60 * 1000))) return;
      const { cid, code } = await C.createChallenge(res, email, pending);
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
      await C.signIn(res, out.email, out.pending);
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

    if (b.action === 'profile' || b.action === 'password') {
      const who = await C.customerSession(req);
      if (!who) return fail(res, 401, 'Nejste přihlášeni.');
      if (b.action === 'profile') {
        if (!(await limitOrReject(res, 'cust_profile', who.id, 40, 60 * 60 * 1000))) return;
        const v = C.validateProfile(b);
        if (v.error) return fail(res, 400, v.error);
        await C.saveProfile(who.id, v.data);
        return res.status(200).json({ ok: true, profile: v.data });
      }
      if (!(await limitOrReject(res, 'cust_password', who.id, 10, 60 * 60 * 1000))) return;
      const a = await C.account(who.id);
      if (a?.passwordHash && !(await Password.verify(b.current, a.passwordHash))) return fail(res, 400, 'Současné heslo nesouhlasí.');
      const bad = Password.problem(b.password, who.email);
      if (bad) return fail(res, 400, bad);
      await C.setPassword(res, who, await Password.hash(b.password));
      return res.status(200).json({ ok: true });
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
