'use strict';
// Zákaznické účty: přihlášení e-mailem a heslem (otisk viz _password.js), nebo jednorázovým kódem z e-mailu.
// E-mail se při registraci i při novém hesle vždy ověří kódem, jinak by si někdo mohl založit účet
// na cizí adresu a vidět cizí objednávky.
//
// Zapíná se proměnnou ACCOUNTS ve Vercelu:
//   (prázdné)           účty jsou vypnuté (výchozí stav, dokud jsou ve vývoji)
//   a@b.cz,c@d.cz       zkušební provoz: přihlásit se můžou jen tyhle adresy
//   on                  zapnuté pro všechny
//
// Zabezpečení: kód je náhodný (6 číslic), platí 10 minut, jde zkusit nejvýš 5× a funguje jen v prohlížeči,
// který o něj požádal (cookie __Host-). V databázi je jen otisk kódu. Přihlášení drží podepsaná cookie
// HttpOnly; Secure; SameSite=Strict. Má vlastní klíč odvozený z ADMIN_JWT_SECRET, takže ji nejde použít
// v administraci ani naopak. Každý požadavek ověří účet v databázi, takže odhlášení všude platí hned.

const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const Password = require('./_password');
const { getDb, sha256, safeEqual, jwtSecret } = require('./_utils');

const SESSION_COOKIE = '__Host-sa_cust';
const CHALLENGE_COOKIE = '__Host-sa_cchal';
const SESSION_TTL_S = 30 * 24 * 60 * 60;
const CODE_TTL_S = 10 * 60;
const MAX_ATTEMPTS = 5;
const JWT_OPTS = { issuer: 'sagaart', audience: 'sagaart-customer' };

const mode = () => String(process.env.ACCOUNTS || '').trim().toLowerCase();
const publicOn = () => mode() === 'on';
const testers = () => (publicOn() ? [] : mode().split(',').map(s => s.trim()).filter(s => s.includes('@')));
const allowed = email => publicOn() || testers().includes(email);

const key = () => crypto.createHmac('sha256', jwtSecret()).update('sagaart-customer-v1').digest();
const codeHash = (cid, code) => crypto.createHmac('sha256', key()).update(cid + ':' + code).digest('hex');
const customerId = email => sha256(email);

function readCookie(req, name) {
  for (const part of String(req.headers.cookie || '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0 && part.slice(0, i).trim() === name) return part.slice(i + 1).trim();
  }
  return null;
}
function addCookie(res, name, value, maxAge) {
  const prev = res.getHeader('Set-Cookie');
  const list = Array.isArray(prev) ? prev : prev ? [String(prev)] : [];
  list.push(`${name}=${value}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=${maxAge}`);
  res.setHeader('Set-Cookie', list);
}

// Založí jednorázový kód. Vrací ho volajícímu, aby ho poslal e-mailem.
// `pending` = co se má po ověření e-mailu uložit (otisk hesla, údaje z registrace)
async function createChallenge(res, email, pending) {
  const cid = crypto.randomBytes(16).toString('hex');
  const code = String(crypto.randomInt(0, 1000000)).padStart(6, '0');
  await getDb().collection('customer_challenges').doc(cid).create({
    email, codeHash: codeHash(cid, code), attempts: 0, expiresAt: new Date(Date.now() + CODE_TTL_S * 1000), ...(pending ? { pending } : {}),
  });
  addCookie(res, CHALLENGE_COOKIE, cid, CODE_TTL_S);
  return { cid, code };
}
const dropChallenge = cid => getDb().collection('customer_challenges').doc(cid).delete();

// Ověří kód. Vrací { email } nebo { error }.
async function verifyChallenge(req, res, code) {
  const cid = readCookie(req, CHALLENGE_COOKIE);
  const gone = { error: 'Kód už neplatí. Nechte si poslat nový.' };
  if (!cid || !/^[a-f0-9]{32}$/.test(cid)) return gone;
  const db = getDb();
  const ref = db.collection('customer_challenges').doc(cid);
  const out = await db.runTransaction(async tx => {
    const snap = await tx.get(ref);
    if (!snap.exists) return gone;
    const c = snap.data();
    if (c.expiresAt.getTime() < Date.now() || c.attempts >= MAX_ATTEMPTS || !allowed(c.email)) { tx.delete(ref); return gone; }
    if (!safeEqual(codeHash(cid, String(code)), c.codeHash)) {
      const attempts = c.attempts + 1;
      if (attempts >= MAX_ATTEMPTS) { tx.delete(ref); return { error: 'Moc chybných pokusů. Nechte si poslat nový kód.' }; }
      tx.update(ref, { attempts });
      return { error: 'Kód nesouhlasí. Zkontrolujte ho prosím.' };
    }
    tx.delete(ref); // kód jde použít jen jednou
    return { email: c.email, pending: c.pending || null };
  });
  if (out.email) addCookie(res, CHALLENGE_COOKIE, '', 0);
  return out;
}

async function signIn(res, email, pending) {
  const ref = getDb().collection('customers').doc(customerId(email));
  const snap = await ref.get();
  let sv = snap.exists ? snap.data().sv || 1 : crypto.randomInt(1, 2 ** 31);
  const extra = {};
  if (pending?.passwordHash) {
    extra.passwordHash = pending.passwordHash;
    if (snap.exists) sv += 1; // nové heslo odhlásí všechna ostatní zařízení
  }
  if (pending?.profile) extra.profile = pending.profile;
  if (snap.exists) await ref.update({ ...extra, sv, lastLoginAt: new Date() });
  else await ref.create({ email, sv, pearls: 0, ...extra, createdAt: new Date(), lastLoginAt: new Date() });
  issue(res, email, sv);
}
function issue(res, email, sv) {
  const token = jwt.sign({ typ: 'customer', cid: customerId(email), sv }, key(), { ...JWT_OPTS, algorithm: 'HS256', expiresIn: SESSION_TTL_S });
  addCookie(res, SESSION_COOKIE, token, SESSION_TTL_S);
}
const account = async id => {
  const snap = await getDb().collection('customers').doc(id).get();
  return snap.exists ? snap.data() : null;
};
const findByEmail = email => account(customerId(email));

// Přihlášení heslem. Vrací true, když heslo sedí.
async function loginPassword(res, email, password) {
  const a = await findByEmail(email);
  const good = await Password.verify(password, a?.passwordHash);
  if (!good || !a || !allowed(email)) return false;
  await signIn(res, email);
  return true;
}

// Nové heslo přihlášeného: odhlásí ostatní zařízení a tomuhle dá novou cookie
async function setPassword(res, who, passwordHash) {
  const a = await account(who.id);
  const sv = (a?.sv || 1) + 1;
  await getDb().collection('customers').doc(who.id).update({ passwordHash, sv });
  issue(res, who.email, sv);
}

// Údaje, které se předvyplní v pokladně. Adresa je nepovinná, ale když je vyplněná, musí být celá.
const EMPTY_PROFILE = { jmeno: '', prijmeni: '', telefon: '', ulice: '', mesto: '', psc: '', zeme: 'CZ' };
function validateProfile(b) {
  const text = (v, max) => (typeof v === 'string' ? v.normalize('NFC').replace(/[\u0000-\u001F\u007F<>\u200B-\u200F\u202A-\u202E\u2066-\u2069]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max) : '');
  const d = {
    jmeno: text(b?.jmeno, 60), prijmeni: text(b?.prijmeni, 60), telefon: text(b?.telefon, 20),
    ulice: text(b?.ulice, 120), mesto: text(b?.mesto, 80), psc: text(b?.psc, 6), zeme: b?.zeme === 'SK' ? 'SK' : 'CZ',
  };
  const NAME_RE = /^[\p{L}\p{M}' .-]{1,60}$/u;
  if (!NAME_RE.test(d.jmeno)) return { error: 'Vyplňte prosím jméno.' };
  if (!NAME_RE.test(d.prijmeni)) return { error: 'Vyplňte prosím příjmení.' };
  if (!/^\+?[0-9 ]{9,19}$/.test(d.telefon)) return { error: 'Zkontrolujte prosím telefon.' };
  if (d.ulice || d.mesto || d.psc) {
    if (d.ulice.length < 3 || d.mesto.length < 2) return { error: 'Vyplňte prosím celou adresu, nebo ji nechte prázdnou.' };
    if (!/^\d{3} ?\d{2}$/.test(d.psc)) return { error: 'PSČ má 5 číslic.' };
  }
  return { data: d };
}
const saveProfile = (id, profileData) => getDb().collection('customers').doc(id).update({ profile: profileData });
// Co smí vidět sám přihlášený: údaje a jestli má heslo (otisk nikdy)
async function details(id) {
  const a = await account(id);
  return { profile: { ...EMPTY_PROFILE, ...(a?.profile || {}) }, hasPassword: !!a?.passwordHash };
}

const signOut = res => addCookie(res, SESSION_COOKIE, '', 0);

// Přihlášená zákaznice nebo zákazník: { id, email } nebo null.
async function customerSession(req) {
  const token = readCookie(req, SESSION_COOKIE);
  if (!token) return null;
  let p;
  try { p = jwt.verify(token, key(), { ...JWT_OPTS, algorithms: ['HS256'] }); } catch { return null; }
  if (p.typ !== 'customer' || !/^[a-f0-9]{64}$/.test(String(p.cid))) return null;
  const snap = await getDb().collection('customers').doc(p.cid).get();
  if (!snap.exists) return null;
  const c = snap.data();
  if (c.sv !== p.sv || !allowed(c.email)) return null;
  return { id: p.cid, email: c.email };
}

// Odhlášení ze všech zařízení
async function revokeAll(id) {
  const ref = getDb().collection('customers').doc(id);
  const snap = await ref.get();
  if (snap.exists) await ref.update({ sv: (snap.data().sv || 1) + 1 });
}
// Zrušení účtu i s perličkami. Objednávky a faktury zůstávají, ty se musí uchovat ze zákona.
async function removeAccount(id) {
  await require('./_pearls').removeFor(id);
  await getDb().collection('customers').doc(id).delete();
}
const pearlsOf = async id => {
  const snap = await getDb().collection('customers').doc(id).get();
  return snap.exists ? Number(snap.data().pearls) || 0 : 0;
};

// Koupila zákaznice tenhle šperk? (zaplacená nebo odeslaná objednávka s jejím e-mailem)
async function hasBought(customer, productId) {
  if (!customer || !customer.email) return false;
  const snap = await getDb().collection('orders').where('customer', '==', { email: String(customer.email).toLowerCase() }).get();
  return snap.docs.some(d => {
    const o = d.data();
    return ['paid', 'shipped'].includes(o.status) && Array.isArray(o.lines) && o.lines.some(l => l.id === productId);
  });
}

// Objednávky přihlášeného (jen to, co potřebuje vidět). Nedokončené platby kartou se neukazují.
const STATUS = {
  awaiting_transfer: 'Čeká na platbu převodem', amount_mismatch: 'Platba se kontroluje', paid: 'Zaplaceno, chystám k odeslání',
  shipped: 'Odesláno', cancelled: 'Zrušeno',
};
async function ordersFor(email) {
  const snap = await getDb().collection('orders').where('customer', '==', { email }).get();
  return snap.docs
    .map(d => ({ id: d.id, ...d.data() }))
    .filter(o => Object.prototype.hasOwnProperty.call(STATUS, o.status) && o.customer?.email === email)
    .sort((a, b) => (b.createdAt?.getTime?.() || 0) - (a.createdAt?.getTime?.() || 0))
    .slice(0, 50)
    .map(o => ({
      number: String(o.number || o.id), date: o.createdAt?.toISOString?.() || '', status: STATUS[o.status], total: Number(o.total) || 0,
      // kolik kroků je hotovo: 1 přijato, 2 zaplaceno, 3 odesláno, 0 zrušeno
      step: o.status === 'shipped' ? 3 : o.status === 'paid' ? 2 : o.status === 'cancelled' ? 0 : 1,
      lines: (Array.isArray(o.lines) ? o.lines : []).map(l => ({ id: String(l.id || ''), name: String(l.name || ''), qty: Number(l.qty) || 0, price: Number(l.price) || 0 })),
    }));
}

// Jméno z poslední objednávky se stejným e-mailem
async function nameFor(email) {
  const snap = await getDb().collection('orders').where('customer', '==', { email }).get();
  const named = snap.docs.map(d => d.data())
    .filter(o => o.customer?.email === email && o.customer?.jmeno)
    .sort((a, b) => (b.createdAt?.getTime?.() || 0) - (a.createdAt?.getTime?.() || 0))[0];
  return named ? `${named.customer.jmeno} ${named.customer.prijmeni || ''}`.trim() : '';
}

// ── Oblíbené šperky (uložené u účtu, aby byly na všech zařízeních) ──
const PRODUCT_ID = /^[A-Za-z0-9_-]{1,128}$/;
const MAX_WISH = 100;
const cleanIds = list => [...new Set((Array.isArray(list) ? list : []).filter(x => typeof x === 'string' && PRODUCT_ID.test(x) && !x.startsWith('voucher-')))].slice(0, MAX_WISH);

// change(starý seznam) → nový seznam; v transakci, ať se souběžné změny nepřepíšou
async function changeWishlist(id, change) {
  const db = getDb();
  const ref = db.collection('customers').doc(id);
  return db.runTransaction(async tx => {
    const snap = await tx.get(ref);
    if (!snap.exists) return [];
    const next = cleanIds(change(cleanIds(snap.data().wishlist)));
    tx.update(ref, { wishlist: next });
    return next;
  });
}
const profile = async id => {
  const snap = await getDb().collection('customers').doc(id).get();
  const c = snap.exists ? snap.data() : {};
  return { since: c.createdAt?.toISOString?.() || '', wishlist: cleanIds(c.wishlist) };
};

// Údaje o špercích pro fotky u objednávek a oblíbených (jen to, co je i v e-shopu)
async function productCards(ids) {
  const wanted = cleanIds(ids).slice(0, 150);
  if (!wanted.length) return {};
  const db = getDb();
  const snaps = await db.getAll(...wanted.map(i => db.collection('products').doc(i)));
  const Price = require('./_price');
  const out = {};
  snaps.forEach(s => {
    if (!s.exists) return;
    const p = s.data(), cost = Price.shown(p);
    out[s.id] = { name: String(p.name || ''), collection: String(p.collection || ''), img: String((Array.isArray(p.imgs) && p.imgs[0]) || ''), price: cost.price, was: cost.was, inStock: p.inStock !== false };
  });
  return out;
}

module.exports = {
  mode, publicOn, testers, allowed, createChallenge, dropChallenge, verifyChallenge, signIn, signOut, customerSession,
  account, findByEmail, loginPassword, setPassword, validateProfile, saveProfile, details,
  revokeAll, removeAccount, nameFor, changeWishlist, profile, productCards, cleanIds, pearlsOf, hasBought, ordersFor, SESSION_COOKIE, CHALLENGE_COOKIE, MAX_ATTEMPTS,
};
