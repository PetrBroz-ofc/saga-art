'use strict';
// Automatické perličky za objednávky.
//
// Pravidla:
//  • 1 Kč = 1 perlička z toho, co zákazník zaplatí za šperky po slevách. Doprava a balení se nepočítají.
//  • Počítá se jen objednávkám na e-mail účtu, vytvořeným po založení účtu a po spuštění (PEARLS_FROM).
//  • Připíšou se až po lhůtě na vrácení: 21 dní po odeslání zásilky; u samotných dárkových poukazů
//    15 dní po zaplacení. Objednávka s odstoupením se sama nepřipíše (rozhodne majitelka v administraci).
//  • Dárkový poukaz se počítá jen jednou: buď kupujícímu (když si to při nákupu přihlášený zvolí),
//    nebo tomu, kdo poukazem zaplatí. Nákup placený poukazem dává navíc perličky jen za doplatek.
//
// Připisuje se „líně“, když se účet otevře (zákazníkem nebo v administraci), takže není potřeba žádná
// pravidelná úloha. Každá objednávka se připíše nejvýš jednou (značka `pearlsCredited` a pevné id záznamu,
// obojí v jedné transakci).

const { getDb } = require('./_utils');

const PEARLS_FROM = new Date('2026-11-29T00:00:00+01:00');
const WAIT_SHIPPED_DAYS = 21;
const WAIT_VOUCHER_DAYS = 15;
const DAY = 864e5;

const time = v => (v && typeof v.getTime === 'function' ? v.getTime() : 0);
const sum = list => list.reduce((s, l) => s + (Number(l.price) || 0) * (Number(l.qty) || 0), 0);
const linesOf = o => (Array.isArray(o.lines) ? o.lines : []);
const onlyVouchers = o => linesOf(o).length > 0 && linesOf(o).every(l => l.voucher === true || /^voucher-\d+$/.test(String(l.id)));
const isVoucherLine = l => l.voucher === true || /^voucher-\d+$/.test(String(l.id));

// Perličky za zaplacené šperky (bez dopravy a balení). Poukaz nejdřív pokryje zboží i balení,
// takže perličky zůstanou jen z peněžního doplatku, nejvýš ale z ceny šperků po slevě.
function goodsPearls(o) {
  const goods = sum(linesOf(o).filter(l => !isVoucherLine(l)));
  const afterCoupon = Math.max(0, goods - (Number(o.couponDiscount) || 0));
  const cash = afterCoupon + (Number(o.giftWrapPrice) || 0) - (Number(o.discount) || 0);
  return Math.max(0, Math.floor(Math.min(afterCoupon, cash)));
}
// Perličky za koupené poukazy, jen když si je kupující nechal pro sebe
const boughtVoucherPearls = o => (o.pearlsForVouchers === true ? sum(linesOf(o).filter(isVoucherLine)) : 0);

// Kdy se perličky připíšou (Date), nebo null, když to ještě nejde určit
function releaseDate(o) {
  if (onlyVouchers(o)) {
    const paid = time(o.paidAt);
    return ['paid', 'shipped'].includes(o.status) && paid ? new Date(paid + WAIT_VOUCHER_DAYS * DAY) : null;
  }
  const shipped = time(o.shippedAt);
  return o.status === 'shipped' && shipped ? new Date(shipped + WAIT_SHIPPED_DAYS * DAY) : null;
}

// Patří objednávka do programu u tohoto účtu?
function counts(o, account) {
  const made = time(o.createdAt);
  return o.customer?.email === account.email && made >= PEARLS_FROM.getTime() && made >= time(account.createdAt) - 10 * 60 * 1000
    && o.status !== 'cancelled' && o.status !== 'awaiting_payment' && !o.pearlsCredited;
}

// Poukaz, kterým se platilo a jehož perličky ještě nikdo nedostal
async function unclaimedVoucher(read, o) {
  const id = o.voucher?.docId;
  if (!id || o.voucher.released) return null;
  const db = getDb();
  const ref = db.collection('vouchers').doc(id);
  const snap = await read(ref);
  if (!snap.exists) return null;
  const v = snap.data();
  if (v.pearlsClaimed || time(v.createdAt) < PEARLS_FROM.getTime()) return null;
  return { ref, value: Number(v.value) || 0 };
}

// Připíše jednu objednávku (jen jednou). Vrací počet připsaných perliček.
async function creditOrder(number, accountId, now) {
  const db = getDb();
  const orderRef = db.collection('orders').doc(number);
  const accountRef = db.collection('customers').doc(accountId);
  const entryRef = db.collection('pearl_entries').doc('order-' + number);
  return db.runTransaction(async tx => {
    const [os, as] = [await tx.get(orderRef), await tx.get(accountRef)];
    if (!os.exists || !as.exists) return 0;
    const o = os.data(), account = as.data();
    const due = releaseDate(o);
    if (!counts(o, account) || o.withdrawalAt || !due || due > now) return 0;
    const voucher = await unclaimedVoucher(r => tx.get(r), o);
    const amount = goodsPearls(o) + boughtVoucherPearls(o) + (voucher ? voucher.value : 0);
    const pearls = (Number(account.pearls) || 0) + amount;
    if (voucher) tx.update(voucher.ref, { pearlsClaimed: true, pearlsClaimedBy: number });
    tx.update(orderRef, { pearlsCredited: { amount, account: accountId, voucherDoc: voucher ? o.voucher.docId : '', at: now } });
    if (amount > 0) {
      tx.update(accountRef, { pearls });
      tx.create(entryRef, { customerId: accountId, delta: amount, note: 'Objednávka ' + number, by: 'order', balance: pearls, createdAt: now });
    }
    return amount;
  });
}

const ordersOf = async email => (await getDb().collection('orders').where('customer', '==', { email }).get()).docs.map(d => ({ id: d.id, ...d.data() }));

// Připíše všechno, co už uzrálo
async function settle(accountId, account, orders, now = new Date()) {
  let added = 0;
  for (const o of orders || await ordersOf(account.email)) {
    const due = releaseDate(o);
    if (!counts(o, account) || o.withdrawalAt || !due || due > now) continue;
    try { added += await creditOrder(o.id, accountId, now); } catch (err) { console.error('perličky za objednávku', o.id, 'selhaly:', err.message); }
  }
  return added;
}

// Co je „na cestě“: [{ number, amount, date ('' dokud není odesláno), held }]
async function pending(account, orders, now = new Date()) {
  const out = [];
  for (const o of orders || await ordersOf(account.email)) {
    if (!counts(o, account)) continue;
    const due = releaseDate(o);
    if (due && due <= now && !o.withdrawalAt) continue; // připíše se hned při vypořádání
    const voucher = await unclaimedVoucher(r => r.get(), o);
    const amount = goodsPearls(o) + boughtVoucherPearls(o) + (voucher ? voucher.value : 0);
    if (amount > 0) out.push({ number: String(o.id), amount, date: due && !o.withdrawalAt ? due.toISOString() : '', held: !!o.withdrawalAt });
  }
  return out.sort((a, b) => b.number.localeCompare(a.number));
}

// Zrušená objednávka: co se za ni připsalo, se zase odečte (nejvýš do nuly) a poukaz se uvolní
async function reverseForOrder(number) {
  const db = getDb();
  const orderRef = db.collection('orders').doc(number);
  await db.runTransaction(async tx => {
    const os = await tx.get(orderRef);
    const c = os.exists ? os.data().pearlsCredited : null;
    if (!c || c.reversed) return;
    const accountRef = db.collection('customers').doc(String(c.account));
    const as = await tx.get(accountRef);
    if (c.voucherDoc) tx.update(db.collection('vouchers').doc(c.voucherDoc), { pearlsClaimed: false });
    tx.update(orderRef, { 'pearlsCredited.reversed': true });
    if (!as.exists || !(c.amount > 0)) return;
    const before = Number(as.data().pearls) || 0;
    const take = Math.min(before, c.amount);
    if (!take) return;
    tx.update(accountRef, { pearls: before - take });
    tx.create(db.collection('pearl_entries').doc('storno-' + number), { customerId: String(c.account), delta: -take, note: 'Zrušená objednávka ' + number, by: 'order', balance: before - take, createdAt: new Date() });
  });
}

module.exports = { PEARLS_FROM, WAIT_SHIPPED_DAYS, WAIT_VOUCHER_DAYS, goodsPearls, boughtVoucherPearls, releaseDate, settle, pending, reverseForOrder, ordersOf };
