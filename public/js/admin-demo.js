'use strict';
// Sága Art · ukázkový režim administrace (/admin?demo, jen localhost a *.vercel.app).
// Šperky jsou skutečné z /data/products.json, objednávky jsou smyšlené. Nic se neukládá.

(() => {
  let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const pick = a => a[Math.floor(rnd() * a.length)];

  const FIRST = ['Jana', 'Petra', 'Lucie', 'Kateřina', 'Tereza', 'Veronika', 'Markéta', 'Eva', 'Barbora', 'Klára', 'Zuzana', 'Michaela', 'Hana', 'Adéla', 'Nikola'];
  const LAST = ['Nováková', 'Svobodová', 'Dvořáková', 'Černá', 'Procházková', 'Kučerová', 'Veselá', 'Horáková', 'Němcová', 'Marková', 'Pokorná', 'Králová', 'Benešová'];
  const PLACES = [['Praha 3', '130 00'], ['Brno', '602 00'], ['Olomouc', '779 00'], ['Plzeň', '301 00'], ['Liberec', '460 01'], ['České Budějovice', '370 01'], ['Hradec Králové', '500 02'], ['Zlín', '760 01']];
  const STREETS = ['Lipová 12', 'Husova 5', 'Na Výsluní 1840', 'Masarykova 33', 'Polní 7', 'Dlouhá 21', 'Zahradní 402'];
  const SHIP = { zasilkovna: 109, balikovna: 109, posta: 130 };
  const NOTES = ['Prosím o dárkové balení, je to pro maminku.', 'Můžete přibalit malou kartičku? Děkuji!', ''];
  const TRANSITIONS = {
    awaiting_transfer: ['paid', 'cancelled'], awaiting_payment: ['cancelled'], amount_mismatch: ['paid', 'cancelled'],
    paid: ['shipped', 'cancelled'], shipped: ['paid'], cancelled: [],
  };

  let products = [];
  let orders = [];
  let loggedIn = true;
  const day = n => new Date(Date.now() - n * 864e5).toISOString();
  let devices = [
    { id: 'a'.repeat(32), label: 'Chrome · Windows', current: true, createdAt: day(12), lastUsedAt: day(0), expiresAt: day(-18) },
    { id: 'b'.repeat(32), label: 'Safari · iPhone / iPad', current: false, createdAt: day(20), lastUsedAt: day(2), expiresAt: day(-10) },
  ];
  const clone = v => JSON.parse(JSON.stringify(v));
  const wait = ms => new Promise(r => setTimeout(r, ms));

  function makeOrders() {
    const now = Date.now(), DAY = 864e5, out = [];
    for (let i = 0; i < 52; i++) {
      const age = i < 6 ? rnd() * 2.5 : Math.pow(rnd(), 1.4) * 95;
      const created = now - age * DAY - rnd() * 3600e3;
      const n = rnd() < .75 ? 1 : 2;
      const lines = [];
      for (let k = 0; k < n; k++) {
        const p = pick(products);
        if (!lines.some(l => l.id === p.id)) lines.push({ id: p.id, name: p.name, price: p.price, qty: rnd() < .9 ? 1 : 2 });
      }
      const shipping = pick(Object.keys(SHIP));
      const payment = rnd() < .62 ? 'card' : 'transfer';
      const subtotal = lines.reduce((s, l) => s + l.price * l.qty, 0);
      let status = age > 5 ? 'shipped' : age > 1.5 ? (rnd() < .5 ? 'shipped' : 'paid') : 'paid';
      if (payment === 'transfer' && age < 6 && rnd() < .7) status = 'awaiting_transfer';
      if (i === 9) status = 'cancelled';
      if (i === 3) status = 'awaiting_payment';
      const [mesto, psc] = pick(PLACES);
      const d = new Date(created);
      const number = String(d.getFullYear()).slice(2) + String(d.getMonth() + 1).padStart(2, '0') + String(d.getDate()).padStart(2, '0') + String(1000 + i * 137 % 9000).padStart(4, '0');
      const jmeno = pick(FIRST), prijmeni = pick(LAST);
      const iso = t => new Date(t).toISOString();
      out.push({
        number, status, payment, shipping, shippingPrice: SHIP[shipping], subtotal, total: subtotal + SHIP[shipping], lines,
        customer: {
          jmeno, prijmeni,
          email: (jmeno + '.' + prijmeni).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '') + '@email.cz',
          telefon: '+420 ' + (600 + Math.floor(rnd() * 199)) + ' ' + String(Math.floor(rnd() * 1e3)).padStart(3, '0') + ' ' + String(Math.floor(rnd() * 1e3)).padStart(3, '0'),
          ulice: pick(STREETS), mesto, psc, zeme: 'CZ', poznamka: i < 8 ? pick(NOTES) : '',
        },
        tracking: status === 'shipped' && shipping === 'zasilkovna' ? 'Z' + Math.floor(1e9 + rnd() * 9e9) : '',
        adminNote: '',
        emailsSent: status !== 'awaiting_payment',
        createdAt: iso(created),
        paidAt: ['paid', 'shipped'].includes(status) ? iso(created + (payment === 'card' ? 60e3 : DAY * rnd())) : null,
        shippedAt: status === 'shipped' ? iso(created + DAY * (1 + rnd() * 2)) : null,
        cancelledAt: status === 'cancelled' ? iso(created + DAY) : null,
      });
    }
    // ukázka dárkového balení a poukazu
    const g = out.find(o => o.status === 'paid');
    if (g) { g.giftWrap = true; g.giftWrapPrice = 59; g.giftMessage = 'Všechno nejlepší, mami!'; g.total += 59; }
    const v = out.find(o => o.status === 'shipped' && o !== g);
    if (v) { v.discount = 500; v.voucherLast4 = 'K7QM'; v.total -= 500; }
    return out.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  // Faktury v ukázce drží localStorage, aby je viděla i tisková stránka v novém okně
  const INV_KEY = 'sa_demo_invoices';
  const loadInv = () => { try { return JSON.parse(localStorage.getItem(INV_KEY)) || null; } catch { return null; } };
  const saveInv = () => { try { localStorage.setItem(INV_KEY, JSON.stringify(invoices)); } catch {} };
  let invoices = [];
  const SELLER = { name: 'Petra Miklušáková', brand: 'Sága Art', street: 'Městečko 212', zip: '270 23', city: 'Křivoklát', country: 'Česká republika', ico: '47055723', vatPayer: false, register: 'Fyzická osoba podnikající podle živnostenského zákona', email: '', web: location.host };
  const PAY = { prevod: 'Bankovním převodem', karta: 'Platební kartou', hotove: 'V hotovosti', dobirka: 'Na dobírku', poukaz: 'Dárkovým poukazem' };
  function sampleInvoices() {
    const y = new Date().getFullYear(), d = n => new Date(Date.now() - n * 864e5).toLocaleDateString('sv-SE');
    const mk = (n, days, cust, items, extra) => {
      const it = items.map(([name, qty, price]) => ({ name, qty, unit: 'ks', price, sum: qty * price }));
      return { number: y + n, issueDate: d(days), taxDate: d(days), dueDate: d(days - 14), payment: 'prevod', paymentLabel: PAY.prevod, vs: String(y) + n,
        customer: { country: 'Česká republika', ...cust }, items: it, total: it.reduce((s, i) => s + i.sum, 0), note: '', orderNumber: '',
        paid: false, storno: false, createdAt: new Date(Date.now() - days * 864e5).toISOString(), seller: SELLER, bank: { account: '123456789/0800', iban: '' }, ...extra };
    };
    return [
      mk('003', 3, { name: 'Kavárna U Lípy s.r.o.', street: 'Náměstí 4', zip: '270 23', city: 'Křivoklát', ico: '12345678' }, [['Náušnice z říčních perel, zakázka', 4, 690], ['Dárková krabička', 4, 40]], {}),
      mk('002', 20, { name: 'Jana Nováková', street: 'Lipová 12', zip: '130 00', city: 'Praha 3' }, [['Náhrdelník Charlotte, na míru', 1, 1490]], { dueDate: d(6) }),
      mk('001', 41, { name: 'Eva Veselá', street: 'Polní 7', zip: '602 00', city: 'Brno' }, [['Náramek z ametystu (trh Křivoklát)', 2, 450]], { payment: 'hotove', paymentLabel: PAY.hotove, paid: true, paidAt: d(41) }),
    ];
  }

  function invoicesApi(method, body) {
    if (method === 'GET') return clone(invoices);
    if (method === 'POST') {
      if (invoices.some(i => i.number === body.number)) throw new Error(`Faktura číslo ${body.number} už existuje`);
      const items = body.items.map(i => ({ ...i, sum: Math.round(i.qty * i.price * 100) / 100 }));
      const now = new Date().toISOString();
      const created = { ...body, items, total: Math.round(items.reduce((s, i) => s + i.sum, 0) * 100) / 100, paymentLabel: PAY[body.payment],
        vs: body.number.replace(/\D/g, '').slice(-10), storno: false, paidAt: body.paid ? now : null, createdAt: now, seller: SELLER, bank: { account: '123456789/0800', iban: '' } };
      if (body.orderNumber) {
        const o = orders.find(x => x.number === body.orderNumber);
        if (!o) throw new Error('Objednávka neexistuje');
        if (o.invoiceNumber) throw new Error(`K objednávce už je faktura ${o.invoiceNumber}`);
        o.invoiceNumber = body.number;
      }
      invoices.unshift(created); saveInv();
      return clone(created);
    }
    const i = invoices.find(x => x.number === body.number);
    if (!i) throw new Error('Faktura neexistuje');
    if (i.storno) throw new Error('Stornovanou fakturu nejde měnit');
    if (body.storno) {
      i.storno = true; i.stornoAt = new Date().toISOString();
      const o = orders.find(x => x.invoiceNumber === i.number);
      if (o) o.invoiceNumber = '';
    } else if (body.edit) {
      const items = body.items.map(x => ({ ...x, sum: Math.round(x.qty * x.price * 100) / 100 }));
      Object.assign(i, { issueDate: body.issueDate, taxDate: body.taxDate, dueDate: body.dueDate, payment: body.payment, paymentLabel: PAY[body.payment],
        customer: body.customer, items, total: Math.round(items.reduce((a, x) => a + x.sum, 0) * 100) / 100, note: body.note,
        paid: !!body.paid, paidAt: body.paid ? (i.paidAt || new Date().toISOString()) : null, editedAt: new Date().toISOString() });
    } else { i.paid = !!body.paid; i.paidAt = i.paid ? new Date().toISOString() : null; }
    saveInv();
    return clone(i);
  }

  // Vzhled webu: v ukázkovém režimu se drží jen v paměti
  const DEMO_FONTS = [
    ['newsreader', 'Newsreader', 'serif', 'Newsreader:ital,opsz,wght@0,6..72,400;1,6..72,400'], ['cormorant', 'Cormorant Garamond', 'serif', 'Cormorant+Garamond:ital,wght@0,400;0,500;1,400'],
    ['playfair', 'Playfair Display', 'serif', 'Playfair+Display:ital,wght@0,400;0,500;1,400'], ['lora', 'Lora', 'serif', 'Lora:ital,wght@0,400;0,500;1,400'],
    ['instrument', 'Instrument Sans', 'sans', 'Instrument+Sans:wght@400;500'], ['inter', 'Inter', 'sans', 'Inter:wght@400;500;600'],
    ['dmsans', 'DM Sans', 'sans', 'DM+Sans:wght@400;500;600'], ['montserrat', 'Montserrat', 'sans', 'Montserrat:wght@400;500;600'],
  ].map(([key, label, kind, gf]) => ({ key, label, kind, css: `'${label}', ${kind === 'serif' ? 'Georgia, serif' : 'system-ui, sans-serif'}`, gf }));
  const DEMO_DEFAULTS = { colors: { bg: '#f8f7fb', paper: '#fefdff', ink: '#3e3a52', ink2: '#5b566e', accent: '#83639f', accentDark: '#6a5089', pink: '#f8e9ef', sea: '#e6f2f1', lilac: '#efe9f7', line: '#e0dbe9' },
    fonts: { heading: 'newsreader', body: 'instrument' }, radius: 3, scale: 100 };
  let shopDoc = { shipping: { zasilkovna: { name: 'Zásilkovna, výdejní místo nebo Z-BOX', price: 89, on: true, freeFrom: true, country: 'CZ' }, zasilkovna_adresa: { name: 'Zásilkovna, doručení na adresu', price: 119, on: true, freeFrom: true, country: 'CZ' },
    balikovna: { name: 'Česká pošta, Balíkovna', price: 109, on: true, freeFrom: false, country: 'CZ' }, posta: { name: 'Česká pošta na adresu', price: 130, on: true, freeFrom: false, country: 'CZ' }, packeta_sk: { name: 'Packeta na Slovensko', price: 130, on: true, freeFrom: false, country: 'SK' } },
    collections: [{ name: 'Charlotte', desc: 'Jemný amazonit, pravé říční perly a čtyřlístek pro štěstí.', cover: '/img/produkty/charlotte-nahrdelnik/1.jpg', hidden: false }, { name: 'Euforie', desc: 'Drobné říční perly a zlatá ocel.', cover: '/img/produkty/euforie-gold-long/1.jpg', hidden: false }, { name: 'Moře', desc: 'Akvamarín a říční perly.', cover: '/img/produkty/more-kvet-nahrdelnik/1.jpg', hidden: false }],
    reviews: { show: true },
    freeFrom: 1490, giftWrap: { price: 59, on: true }, vouchers: { values: [500, 1000, 1500], months: 12, on: true }, payments: { card: true, transfer: true }, vacation: { on: false, block: false, message: '' } };
  function shopApi(method, body) {
    if (method === 'PUT') {
      Object.entries(body.shipping).forEach(([k, s]) => { shopDoc.shipping[k].price = s.price; shopDoc.shipping[k].on = s.on; });
      if (body.collections) shopDoc.collections = body.collections;
      if (body.reviews) shopDoc.reviews = body.reviews;
      Object.assign(shopDoc, { freeFrom: body.freeFrom, giftWrap: body.giftWrap, vouchers: body.vouchers, payments: body.payments, vacation: body.vacation });
    }
    return clone(shopDoc);
  }
  let reviews = [
    { id: 'a'.repeat(20), productId: 'charlotte-set', product: 'Charlotte SET', name: 'Jana K.', rating: 5, title: 'Krásný set', text: 'Set je ještě hezčí než na fotkách, perly jsou pravé a všechno sedí.', status: 'pending', verified: false, source: 'customer', createdAt: new Date().toISOString() },
    { id: 'b'.repeat(20), productId: 'duna-nahrdelnik', product: 'Duna náhrdelník', name: 'Eva V.', rating: 4, title: '', text: 'Pěkný náhrdelník, přišel zabalený v krabičce jako dárek.', status: 'approved', verified: true, source: 'manual', createdAt: new Date(Date.now() - 864e5 * 4).toISOString() },
  ];
  function reviewsApi(method, body) {
    if (method === 'GET') return clone(reviews);
    if (method === 'POST') { reviews.unshift({ id: Math.random().toString(16).slice(2, 22).padEnd(20, '0'), ...body, product: (products.find(p => p.id === body.productId) || {}).name || body.productId, status: 'approved', source: 'manual', createdAt: new Date().toISOString() }); return { ok: true }; }
    const r = reviews.find(x => x.id === body.id); if (!r) throw new Error('Recenze neexistuje');
    if (method === 'DELETE') { reviews = reviews.filter(x => x !== r); return { ok: true }; }
    Object.assign(r, Object.fromEntries(Object.entries(body).filter(([k]) => ['status', 'name', 'rating', 'title', 'text', 'verified', 'photos'].includes(k)))); return { ok: true };
  }
  let coupons = [
    { code: 'JARO10', type: 'percent', value: 10, minGoods: 0, validFrom: '', validTo: '', maxUses: 0, used: 4, enabled: true, note: 'Instagram', createdAt: new Date().toISOString() },
    { code: 'PRVNI100', type: 'amount', value: 100, minGoods: 800, validFrom: '', validTo: '', maxUses: 50, used: 12, enabled: true, note: 'Nová zákaznice', createdAt: new Date().toISOString() },
  ];
  function couponsApi(method, body) {
    if (method === 'GET') return clone(coupons);
    if (method === 'POST') { if (coupons.some(c => c.code === body.code.toUpperCase())) throw new Error('Kód už existuje'); const c = { ...body, code: body.code.toUpperCase(), used: 0, createdAt: new Date().toISOString() }; coupons.unshift(c); return clone(c); }
    const c = coupons.find(x => x.code === body.code); if (!c) throw new Error('Kód neexistuje');
    if (method === 'DELETE') { if (c.used) throw new Error('Kód už někdo použil, smazat ho nejde. Vypněte ho.'); coupons = coupons.filter(x => x !== c); return { ok: true }; }
    Object.assign(c, body, { used: c.used }); return clone(c);
  }
  let subs = ['jana.novakova@example.cz', 'petra.k@example.cz', 'eva.vesela@example.cz', 'lucie.m@example.cz'].map((e, i) => ({ id: String(i).repeat(40).slice(0, 40).replace(/\d/g, 'a'), email: e, consentAt: new Date(Date.now() - i * 864e5 * 3).toISOString(), unsubscribed: i === 3 }));
  subs.forEach((s, i) => { s.id = ('abcdef01'.repeat(5)).slice(0, 39) + i.toString(16); });
  function subsApi(method, body) {
    if (method === 'GET') return clone(subs);
    const s = subs.find(x => x.id === body.id); if (!s) throw new Error('Odběratel neexistuje');
    if (method === 'DELETE') { subs = subs.filter(x => x !== s); return { ok: true }; }
    s.unsubscribed = !!body.unsubscribed; return { ok: true };
  }
  const MAIL_DEFAULTS = { orderIntro: 'děkuji za vaši objednávku č. {cislo}. Tady je její shrnutí.', transferNote: 'Platbu čekám do 7 dnů, jinak objednávku zruším. Jakmile peníze dorazí, začnu balit.', paidNote: 'Platbu jsem přijala, děkuji.',
    shipNote: 'Zásilku odesílám nejpozději do 5 pracovních dnů od přijetí platby.', returnNote: 'Vrátit zboží do 14 dnů můžete podle obchodních podmínek. Kdyby cokoli nesedělo, stačí odpovědět na tento e-mail.',
    voucherIntro: 'děkuji za nákup. Tady je váš dárkový poukaz:', voucherIntroMany: 'děkuji za nákup. Tady jsou vaše dárkové poukazy:', sign: 'Petra, Sága Art' };
  let mailTexts = { ...MAIL_DEFAULTS };
  function mailApi(method, body) {
    if (method === 'PUT') { mailTexts = { ...MAIL_DEFAULTS, ...Object.fromEntries(Object.entries(body).filter(([, v]) => v)) }; }
    if (method === 'POST') return { ok: true, to: 'majitelka@example.cz' };
    return { texts: { ...mailTexts }, defaults: { ...MAIL_DEFAULTS } };
  }
  let siteDoc = null, siteHistory = [];
  function siteApi(method, body) {
    const view = () => ({ settings: siteDoc ? clone(siteDoc) : null, updatedAt: null,
      history: siteHistory.map((h, i) => ({ i, at: h.at })).reverse(), options: { fonts: DEMO_FONTS, defaults: DEMO_DEFAULTS, sections: ['about', 'materials', 'quote', 'collections', 'gallery', 'products', 'shipping', 'vouchers', 'custom', 'newsletter'], lockedSections: ['products'] } });
    if (method === 'GET') return view();
    const push = () => { if (siteDoc) siteHistory.push({ at: new Date().toISOString(), data: clone(siteDoc) }); };
    if (method === 'PUT') { push(); siteDoc = { theme: body.theme, texts: body.texts || {}, links: body.links || {}, flags: body.flags || {}, images: body.images || {}, sections: body.sections || [], seo: body.seo || {} }; return view(); }
    if (body.reset) { push(); siteDoc = null; return view(); }
    if (Number.isInteger(body.restore)) { const h = siteHistory[body.restore]; if (!h) throw new Error('Tahle verze už není k dispozici'); siteDoc = clone(h.data); return view(); }
    throw new Error('Není co udělat');
  }

  const ready = fetch('/data/products.json').then(r => r.json()).then(list => {
    products = list.map(p => ({ inStock: true, ...p }));
    products[4].inStock = false;
    products[11].inStock = false;
    orders = makeOrders();
    invoices = loadInv() || sampleInvoices();
    saveInv();
  });

  async function api(path, method, body) {
    await wait(180 + Math.random() * 220);
    // přihlášení v ukázce: jakékoli jméno a heslo, pak jakýkoli šestimístný kód
    if (path === '/api/auth?devices=1') return { devices: clone(devices) };
    if (path === '/api/auth') {
      if (method === 'GET') return { authenticated: loggedIn };
      if (method === 'DELETE') {
        if (body.revoke && body.revoke !== devices[0].id) { devices = devices.filter(d => d.id !== body.revoke); return { ok: true }; }
        loggedIn = false;
        return { ok: true, loggedOut: true };
      }
      if (body.code !== undefined) {
        if (!/^\d{6}$/.test(body.code)) throw new Error('Kód má 6 číslic.');
        loggedIn = true;
        return { ok: true };
      }
      if (!body.username || !body.password) throw new Error('Špatné jméno nebo heslo');
      return { needCode: true, email: 'i•••o@gmail.com' };
    }
    if (path.startsWith('/api/pearls')) {
      const acc = window.__demoPearls ||= [
        { id: 'a'.repeat(64), email: 'jana.novakova@example.cz', name: 'Jana Nováková', pearls: 1598, orders: 2, spent: 1598, createdAt: '2026-11-20T10:00:00Z', entries: [{ delta: 1598, balance: 1598, note: 'nákup před spuštěním', date: '2026-11-21T10:00:00Z' }] },
        { id: 'b'.repeat(64), email: 'eva.vesela@example.cz', name: 'Eva Veselá', pearls: 0, orders: 0, spent: 0, createdAt: '2026-11-22T10:00:00Z', entries: [] },
      ];
      if (method === 'POST') {
        const a = acc.find(x => x.id === body.id);
        if (a.pearls + body.delta < 0) throw new Error('Tolik perliček na účtu není.');
        a.pearls += body.delta;
        a.entries.unshift({ delta: body.delta, balance: a.pearls, note: body.note, date: new Date().toISOString() });
        return { ok: true, pearls: a.pearls };
      }
      const id = new URLSearchParams(path.split('?')[1] || '').get('id');
      if (!id) return { accounts: clone(acc), mode: 'off' };
      const a = acc.find(x => x.id === id);
      return { account: clone(a), entries: clone(a.entries), history: a.orders ? [{ number: '2611050002', date: '2026-11-05T10:00:00Z', status: 'Odesláno', total: 1598, lines: [{ name: 'Charlotte náramek', qty: 2, price: 799 }] }] : [] };
    }
    if (path === '/api/blog-admin') {
      const posts = window.__demoPosts ||= [{ slug: 'jak-pecovat-o-perly', title: 'Jak pečovat o pravé perly', excerpt: 'Pár rad, aby perlám vydržel lesk.', body: 'Perly chraňte před parfémem.', image: '', status: 'published', publishedAt: '2026-12-01T10:00:00Z', updatedAt: '2026-12-01T10:00:00Z' }];
      if (method === 'GET') return clone(posts);
      if (method === 'POST') { posts.unshift({ ...body, publishedAt: body.status === 'published' ? new Date().toISOString() : '', updatedAt: new Date().toISOString() }); return { ok: true, slug: body.slug, indexed: true }; }
      const p = posts.find(x => x.slug === body.slug);
      if (method === 'DELETE') { posts.splice(posts.indexOf(p), 1); return { ok: true }; }
      Object.assign(p, body); return { ok: true, indexed: true };
    }
    if (path === '/api/upload-sign') throw new Error('v ukázce se fotky nenahrávají');

    if (path === '/api/products') {
      if (method === 'GET') return clone(products).sort((a, b) => a.name.localeCompare(b.name, 'cs'));
      if (method === 'POST') { const id = 'demo-' + Date.now(); products.push({ id, ...body }); return { id }; }
      const p = products.find(x => x.id === body.id);
      if (!p) throw new Error('Šperk neexistuje');
      if (method === 'PUT') Object.assign(p, body);
      if (method === 'PATCH') p.inStock = body.inStock;
      if (method === 'DELETE') products = products.filter(x => x !== p);
      return { ok: true };
    }

    if (path === '/api/orders') {
      if (method === 'GET') return clone(orders);
      const o = orders.find(x => x.number === body.number);
      if (!o) throw new Error('Objednávka neexistuje');
      if (method === 'DELETE') {
        if (o.status !== 'cancelled') throw new Error('Smazat jde jen zrušenou objednávku. Nejdřív ji zrušte.');
        orders = orders.filter(x => x !== o);
        return { ok: true, number: o.number };
      }
      if (body.status && body.status !== o.status) {
        if (!TRANSITIONS[o.status].includes(body.status)) throw new Error('Tuhle změnu stavu nejde udělat');
        o.status = body.status;
        if (!o[body.status + 'At']) o[body.status + 'At'] = new Date().toISOString();
      }
      if (body.tracking !== undefined) o.tracking = String(body.tracking).slice(0, 40);
      if (body.adminNote !== undefined) o.adminNote = String(body.adminNote).slice(0, 1000);
      return clone(o);
    }
    if (path === '/api/invoices') return invoicesApi(method, body);
    if (path === '/api/site-settings') return siteApi(method, body);
    if (path === '/api/shop-settings') return shopApi(method, body);
    if (path === '/api/upload') return { url: '/img/produkty/more/1.jpg' };
    if (path === '/api/coupons') return couponsApi(method, body);
    if (path === '/api/reviews-admin') return reviewsApi(method, body);
    if (path === '/api/subscribers') return subsApi(method, body);
    if (path === '/api/mail-settings') return mailApi(method, body);
    if (path === '/api/account') {
      // v ukázce jde zkusit obě role: /admin?demo (majitelka) nebo /admin?demo=owner (hlavní účet)
      const who = new URLSearchParams(location.search).get('demo') === 'owner' ? 'owner' : 'client';
      if (method === 'GET') return { who, client: { set: true, username: 'petra', email: 'petra@example.cz' }, minPassword: 14 };
      if (who === 'client' && !body.current) throw new Error('Současné heslo není správné.');
      return { ok: true, client: { set: true, username: body.username, email: body.email } };
    }
    throw new Error('Neznámá adresa');
  }

  window.SA_DEMO = { api, ready };
})();
