'use strict';
// Perličky. Stav je uložený u účtu (customers/<id>.pearls) a každá změna má záznam v pearl_entries
// (kolik, proč, kdo). Obojí se zapisuje v jedné transakci, takže stav a historie vždy sedí.
// Stav nejde dostat pod nulu. Automatické připisování za objednávky zatím není (přijde v dalším kroku).

const crypto = require('crypto');
const { getDb } = require('./_utils');

const ID_RE = /^[a-f0-9]{64}$/;
const MAX_DELTA = 1000000;
const MAX_BALANCE = 100000000;

const cleanNote = v => (typeof v === 'string'
  ? v.normalize('NFC').replace(/[\u0000-\u001F\u007F​-‏‪-‮⁦-⁩]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 200)
  : '');

// Přidá (kladné) nebo odebere (záporné) perličky. Vrací { pearls } nebo { error, status }.
async function adjust(id, delta, note, by) {
  if (!ID_RE.test(String(id))) return { error: 'Neplatný účet', status: 400 };
  if (!Number.isInteger(delta) || delta === 0 || Math.abs(delta) > MAX_DELTA) return { error: 'Počet perliček musí být celé číslo od 1 do 1 000 000.', status: 400 };
  const db = getDb();
  const ref = db.collection('customers').doc(id);
  const entry = db.collection('pearl_entries').doc(crypto.randomBytes(12).toString('hex'));
  return db.runTransaction(async tx => {
    const snap = await tx.get(ref);
    if (!snap.exists) return { error: 'Účet už neexistuje.', status: 404 };
    const before = Number(snap.data().pearls) || 0;
    const pearls = before + delta;
    if (pearls < 0) return { error: `Na účtu je jen ${before} perliček, tolik odebrat nejde.`, status: 400 };
    if (pearls > MAX_BALANCE) return { error: 'To už je příliš mnoho perliček.', status: 400 };
    tx.update(ref, { pearls });
    tx.create(entry, { customerId: id, delta, note: cleanNote(note), by, balance: pearls, createdAt: new Date() });
    return { pearls };
  });
}

async function entriesFor(id) {
  const snap = await getDb().collection('pearl_entries').where('customerId', '==', id).get();
  return snap.docs.map(d => d.data())
    .sort((a, b) => (b.createdAt?.getTime?.() || 0) - (a.createdAt?.getTime?.() || 0))
    .slice(0, 200)
    .map(e => ({ delta: e.delta, balance: e.balance, note: e.note || '', date: e.createdAt?.toISOString?.() || '' }));
}

// Zrušení účtu: historie perliček se maže s ním
async function removeFor(id) {
  const snap = await getDb().collection('pearl_entries').where('customerId', '==', id).get();
  for (const d of snap.docs) await d.ref.delete();
}

module.exports = { adjust, entriesFor, removeFor, cleanNote, ID_RE };
