'use strict';
// Hesla zákaznických účtů. Ukládá se jen otisk (scrypt s vlastní solí pro každé heslo), nikdy heslo samo.

const crypto = require('crypto');

const N = 32768, R = 8, P = 1, LEN = 64;
const scrypt = (pw, salt, n, r, p) => new Promise((ok, no) =>
  crypto.scrypt(pw.normalize('NFKC'), salt, LEN, { N: n, r, p, maxmem: 96 * 1024 * 1024 }, (e, key) => (e ? no(e) : ok(key))));

const COMMON = new Set(['12345678', '123456789', '1234567890', 'password', 'password1', 'heslo123', 'heslo1234', 'qwertyui', 'qwertzui', 'qwerty123', '11111111', 'sagaart1', 'sagaart123', 'abcd1234', 'iloveyou', 'martinka']);

// Vrací hlášku, proč heslo nejde použít, nebo ''.
function problem(pw, email) {
  if (typeof pw !== 'string' || pw.length < 8) return 'Heslo musí mít aspoň 8 znaků.';
  if (pw.length > 200) return 'Heslo je moc dlouhé.';
  const low = pw.toLowerCase();
  if (COMMON.has(low) || /^(.)\1+$/.test(pw)) return 'Tohle heslo je moc snadné uhodnout. Zvolte prosím jiné.';
  if (email && (low === email || low === email.split('@')[0])) return 'Heslo nesmí být stejné jako e-mail.';
  return '';
}

async function hash(pw) {
  const salt = crypto.randomBytes(16);
  const key = await scrypt(pw, salt, N, R, P);
  return ['scrypt', N, R, P, salt.toString('base64'), key.toString('base64')].join('$');
}

// Bez uloženého otisku se počítá naprázdno, aby odpověď trvala stejně dlouho a neprozradila, kdo má účet.
const DUMMY = crypto.randomBytes(16);
async function verify(pw, stored) {
  const text = typeof pw === 'string' ? pw.slice(0, 200) : '';
  const part = typeof stored === 'string' ? stored.split('$') : [];
  if (part.length !== 6 || part[0] !== 'scrypt') { await scrypt(text, DUMMY, N, R, P); return false; }
  const want = Buffer.from(part[5], 'base64');
  const got = await scrypt(text, Buffer.from(part[4], 'base64'), Number(part[1]), Number(part[2]), Number(part[3]));
  return want.length === got.length && crypto.timingSafeEqual(want, got);
}

module.exports = { problem, hash, verify };
