'use strict';
// Blog: články se píšou v administraci jako prostý text. Do stránky se vkládají vždy jen escapované,
// povolené značky jsou jen tyhle:
//   ## Podnadpis        ### Menší podnadpis       - odrážka (každá na vlastním řádku)
//   **tučně**           [text odkazu](https://…)  ![popis fotky](/media/…)   prázdný řádek = nový odstavec

const { getDb } = require('./_utils');
const { esc, safeImg } = require('./_seo');

const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const STATUSES = ['draft', 'published'];
const iso = v => (v && typeof v.toDate === 'function' ? v.toDate() : v instanceof Date ? v : null)?.toISOString() || '';

const cleanText = (v, max, multiline) => (typeof v === 'string'
  ? v.normalize('NFC').replace(/\r\n?/g, '\n').replace(multiline ? /[\u0000-\u0009\u000B-\u001F\u007F​-‏‪-‮⁦-⁩]/g : /[\u0000-\u001F\u007F​-‏‪-‮⁦-⁩]/g, ' ').trim().slice(0, max)
  : '');

// Kontrola z administrace. Vrací { data } nebo { error }.
function validate(b, { creating }) {
  if (!b || typeof b !== 'object') return { error: 'Chybí data' };
  const d = {
    title: cleanText(b.title, 120).replace(/\s+/g, ' '),
    excerpt: cleanText(b.excerpt, 240).replace(/\s+/g, ' '),
    body: cleanText(b.body, 30000, true),
    image: b.image ? safeImg(String(b.image)) : '',
    status: STATUSES.includes(b.status) ? b.status : 'draft',
  };
  if (d.title.length < 3) return { error: 'Napište prosím nadpis článku.' };
  if (b.image && !d.image) return { error: 'Fotka musí být nahraná přes administraci.' };
  if (d.status === 'published' && d.body.length < 30) return { error: 'Článek je moc krátký, napište aspoň pár vět.' };
  if (creating) {
    d.slug = String(b.slug || '').trim();
    if (!SLUG_RE.test(d.slug) || d.slug.length < 3 || d.slug.length > 80) return { error: 'Adresa článku má mít 3 až 80 znaků: malá písmena, číslice a pomlčky.' };
  }
  return { data: d };
}

// Inline značky v jednom řádku (text už je escapovaný)
function inline(t) {
  return t
    .replace(/\*\*([^*\n]{1,200})\*\*/g, '<strong>$1</strong>')
    .replace(/\[([^\]\n]{1,150})\]\((https:\/\/[^\s)"'<>]{1,300}|\/[^\s)"'<>]{0,300})\)/g, (m, text, url) => `<a href="${url}"${url.startsWith('/') ? '' : ' rel="noopener noreferrer" target="_blank"'}>${text}</a>`);
}

function renderBody(text) {
  const out = [];
  let list = null, para = [];
  const flushPara = () => { if (para.length) { out.push('<p>' + inline(para.join('<br>')) + '</p>'); para = []; } };
  const flushList = () => { if (list) { out.push('<ul>' + list.map(x => '<li>' + inline(x) + '</li>').join('') + '</ul>'); list = null; } };
  for (const raw of String(text).split('\n')) {
    const line = raw.trim();
    if (!line) { flushPara(); flushList(); continue; }
    let m;
    if ((m = /^(#{2,3})\s+(.+)$/.exec(line))) { flushPara(); flushList(); out.push(`<h${m[1].length}>${inline(esc(m[2]))}</h${m[1].length}>`); continue; }
    if ((m = /^!\[([^\]\n]{0,160})\]\(([^)\s]+)\)$/.exec(line))) {
      const src = safeImg(m[2]);
      flushPara(); flushList();
      if (src) out.push(`<figure class="bl-fig"><img src="${esc(src)}" alt="${esc(m[1])}" loading="lazy" referrerpolicy="no-referrer">${m[1] ? `<figcaption>${esc(m[1])}</figcaption>` : ''}</figure>`);
      continue;
    }
    if ((m = /^[-*]\s+(.+)$/.exec(line))) { flushPara(); (list ||= []).push(esc(m[1])); continue; }
    flushList(); para.push(esc(line));
  }
  flushPara(); flushList();
  return out.join('\n');
}

const plain = t => String(t).replace(/!\[[^\]]*\]\([^)]*\)/g, '').replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/[#*>_-]+/g, ' ').replace(/\s+/g, ' ').trim();
const describe = p => (p.excerpt || plain(p.body).slice(0, 155)).slice(0, 160);

// Články napsané ručně jako samostatné stránky, aby byly v přehledu blogu hned
const FEATURED = [
  { title: 'Pravé perly: jedinečný dar přírody', url: '/prave-perly', excerpt: 'Jak perly vznikají, jaké jsou druhy, tvary a barvy, jak je poznat od imitace a jak o ně pečovat.', image: '/img/clanky/perly-v-autorskem-sperku.jpg' },
  { title: 'MIYUKI: preciznost japonského sklářského umění', url: '/miyuki', excerpt: 'Proč pracuji s japonskými skleněnými korálky MIYUKI, jaké mají druhy a jak o ně pečovat.', image: '/img/clanky/perly-lesk.jpg' },
  { title: 'Nerezová ocel 316L a PVD zlacení', url: '/nerezova-ocel', excerpt: 'Čím je nerezová ocel výjimečná, co je PVD zlacení a jak pečovat o zlaté šperky.', image: '/img/clanky/perly-naramek.jpg' },
];

async function published() {
  const snap = await getDb().collection('posts').where('status', '==', 'published').get();
  return snap.docs.map(d => ({ slug: d.id, ...d.data() }))
    .sort((a, b) => iso(b.publishedAt).localeCompare(iso(a.publishedAt)));
}

module.exports = { SLUG_RE, validate, renderBody, describe, published, FEATURED, iso, plain };
