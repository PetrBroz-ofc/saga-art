'use strict';
// Můj účet (/ucet). Přihlášení se ukáže jen tehdy, když jsou účty zapnuté, nebo ve zkušebním provozu
// na adrese /ucet?zkouska=1. Všechno z databáze se vkládá jen jako text, fotky jen z vlastního webu.

(() => {
  const box = document.getElementById('account');
  if (!box) return;
  const teaser = document.getElementById('teaser');
  const trial = /(^|[?&])zkouska=1(&|$)/.test(location.search);
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const kc = n => Number(n).toLocaleString('cs-CZ') + ' Kč';
  const num = n => Number(n || 0).toLocaleString('cs-CZ');
  const day = iso => (iso ? new Date(iso).toLocaleDateString('cs-CZ', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/Prague' }) : '');
  const plural = (n, one, few, many) => (n === 1 ? one : n >= 2 && n <= 4 ? few : many);
  const pearlWord = n => plural(Math.abs(n), 'perlička', 'perličky', 'perliček');
  const SAFE_IMG = /^(\/img\/[a-z0-9\/-]+\.jpg|\/media\/[a-f0-9]{24}\.(jpg|png|webp)|https:\/\/res\.cloudinary\.com\/[^\s"'<>]+)$/;
  const store = {
    get(k, d) { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch {} },
    del(...k) { try { k.forEach(x => localStorage.removeItem(x)); } catch {} },
  };

  // ── stavebnice ──
  const el = (tag, cls, ...kids) => {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    kids.flat().forEach(k => { if (k !== null && k !== undefined && k !== '') e.append(k); });
    return e;
  };
  const link = (text, href, cls) => { const a = el('a', cls, text); a.href = href; return a; };
  const button = (text, cls, onClick, type = 'button') => { const b = el('button', cls, text); b.type = type; if (onClick) b.addEventListener('click', onClick); return b; };
  const ICONS = {
    heart: 'M12 20s-7-4.4-7-9.6A3.9 3.9 0 0 1 12 8a3.9 3.9 0 0 1 7 2.4C19 15.6 12 20 12 20Z',
    check: 'M5 12.5l4.2 4.2L19 7',
    bag: 'M6 8h12l-1 12H7L6 8Zm3 0a3 3 0 0 1 6 0',
  };
  function icon(name) {
    const NS = 'http://www.w3.org/2000/svg';
    const s = document.createElementNS(NS, 'svg'); s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('aria-hidden', 'true');
    const p = document.createElementNS(NS, 'path'); p.setAttribute('d', ICONS[name]); s.appendChild(p);
    return s;
  }
  function photo(src, alt, cls) {
    const wrap = el('span', cls || 'acc-pic');
    if (src && SAFE_IMG.test(src)) {
      const i = el('img'); i.src = src; i.alt = alt || ''; i.loading = 'lazy'; i.referrerPolicy = 'no-referrer';
      wrap.appendChild(i);
    } else wrap.classList.add('is-empty');
    return wrap;
  }

  async function api(body) {
    const res = await fetch('/api/ucet', body
      ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }
      : { headers: { Accept: 'application/json' } });
    const j = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(j.error || 'Něco se nepovedlo. Zkuste to prosím znovu.');
    return j;
  }

  // ── přihlášení ──
  function field(label, attrs) {
    const i = el('input');
    Object.entries(attrs).forEach(([k, v]) => i.setAttribute(k, v));
    return [el('label', 'acc-field', el('span', '', label), i), i];
  }
  function form(onSubmit, ...children) {
    const msg = el('p', 'doc-msg'); msg.setAttribute('role', 'status'); msg.setAttribute('aria-live', 'polite');
    const f = el('form', 'acc-form', children, msg);
    f.noValidate = true;
    f.say = (t, c) => { msg.className = 'doc-msg' + (c ? ' ' + c : ''); msg.textContent = t; };
    f.addEventListener('submit', async e => {
      e.preventDefault();
      const btn = f.querySelector('button[type="submit"]');
      btn.disabled = true; f.say('Chvilku…');
      try { await onSubmit(f); } catch (err) { f.say(err.message, 'err'); }
      btn.disabled = false;
    });
    return f;
  }
  function authLayout(...content) {
    // fotka má pevnou výšku a drží se na místě, takže se u dlouhého formuláře neroztahuje (nerozmaže se)
    const pic = photo('/img/produkty/more-kvet-nausnice/1.jpg', '', 'acc-pic');
    const img = pic.querySelector('img');
    if (img) { img.loading = 'eager'; img.width = 750; img.height = 1000; }
    const perks = el('ul', 'acc-perks', ['Objednávky a jejich stav na jednom místě', 'Oblíbené šperky na všech zařízeních', '1 Kč za šperky = 1 perlička', 'Pokladna se vyplní sama'].map(t => el('li', '', t)));
    const side = el('aside', 'acc-auth-side', el('div', 'acc-auth-figure', pic, el('div', 'acc-auth-caption', el('p', 'acc-auth-title', 'Váš účet v Sága Art'), perks)));
    box.replaceChildren(el('div', 'acc-auth acc-rise', side, el('div', 'acc-auth-card', content)));
  }
  const SENT_FALLBACK = 'Zkontrolujte e-mail, i složku se spamem. Kód platí 10 minut.';
  function passwordField(label, name, autocomplete) {
    const [l, input] = field(label, { type: 'password', name, autocomplete, maxlength: '200', required: '' });
    const eye = button('Zobrazit', 'acc-eye', () => {
      const show = input.type === 'password';
      input.type = show ? 'text' : 'password'; eye.textContent = show ? 'Skrýt' : 'Zobrazit';
    });
    l.classList.add('acc-pass');
    l.append(eye);
    return [l, input];
  }
  // Údaje, které se předvyplňují v pokladně (stejná pole v registraci i v nastavení)
  function profileFields(values) {
    const defs = [
      ['jmeno', 'Jméno', 'given-name', 60, true], ['prijmeni', 'Příjmení', 'family-name', 60, true],
      ['telefon', 'Telefon', 'tel', 20, true], ['ulice', 'Ulice a číslo', 'street-address', 120],
      ['mesto', 'Město', 'address-level2', 80], ['psc', 'PSČ', 'postal-code', 6],
    ];
    const inputs = {}, nodes = {};
    defs.forEach(([name, label, auto, max, required]) => {
      const [l, i] = field(label, { type: name === 'telefon' ? 'tel' : 'text', name, autocomplete: auto, maxlength: String(max) });
      if (required) i.required = true;
      i.value = (values && values[name]) || '';
      inputs[name] = i; nodes[name] = l;
    });
    const zeme = el('select');
    [['CZ', 'Česká republika'], ['SK', 'Slovensko']].forEach(([v, t]) => { const o = el('option', '', t); o.value = v; zeme.append(o); });
    zeme.value = (values && values.zeme) || 'CZ';
    inputs.zeme = zeme;
    return {
      who: el('div', 'acc-two', nodes.jmeno, nodes.prijmeni),
      phone: nodes.telefon,
      address: el('div', 'acc-address', el('p', 'acc-group', 'Doručovací adresa ', el('small', '', 'nepovinná')), nodes.ulice, el('div', 'acc-two', nodes.mesto, nodes.psc), el('label', 'acc-field', el('span', '', 'Země'), zeme)),
      values: () => Object.fromEntries(Object.entries(inputs).map(([k, i]) => [k, i.value.trim()])),
    };
  }
  function trap() {
    const hp = el('input', 'hp'); hp.type = 'text'; hp.name = 'website'; hp.tabIndex = -1; hp.autocomplete = 'off'; hp.setAttribute('aria-hidden', 'true');
    return hp;
  }
  const emailField = value => {
    const [l, i] = field('E-mail', { type: 'email', name: 'email', autocomplete: 'email', maxlength: '254', required: '' });
    i.value = value || '';
    return [l, i];
  };
  function switcher(active) {
    const tabs = el('div', 'acc-switch', [['login', 'Přihlásit se', showLogin], ['register', 'Založit účet', showRegister]].map(([id, text, go]) => {
      const b = button(text, id === active ? 'is-on' : '', () => go());
      b.setAttribute('aria-pressed', String(id === active));
      return b;
    }));
    return tabs;
  }
  function twice(a, b) {
    if (a.value.length < 8) throw new Error('Heslo musí mít aspoň 8 znaků.');
    if (a.value !== b.value) throw new Error('Hesla se neshodují.');
  }

  function showLogin(mail) {
    const [le, email] = emailField(typeof mail === 'string' ? mail : '');
    const [lp, pass] = passwordField('Heslo', 'password', 'current-password');
    const f = form(async () => {
      await api({ action: 'login', email: email.value.trim(), password: pass.value });
      await load();
    }, le, lp, button('Zapomněli jste heslo?', 'acc-textbtn acc-forgot', () => showReset(email.value)),
      button('Přihlásit se', 'btn-primary acc-wide', null, 'submit'),
      el('p', 'acc-or', el('span', '', 'nebo')),
      button('Poslat přihlašovací kód e-mailem', 'acc-ghost acc-wide-ghost', () => showByCode(email.value)));
    authLayout(switcher('login'), el('h1', '', 'Vítejte zpátky'), el('p', 'acc-lead', 'Přihlaste se e-mailem a heslem.'), f);
  }

  function showRegister() {
    const p = profileFields();
    const [le, email] = emailField('');
    const [l1, pass] = passwordField('Heslo (aspoň 8 znaků)', 'password', 'new-password');
    const [l2, again] = passwordField('Heslo znovu', 'password2', 'new-password');
    const hp = trap();
    const legal = el('p', 'acc-small', 'Údaje zpracovávám podle ', link('ochrany osobních údajů', '/ochrana-osobnich-udaju'), '.');
    const f = form(async () => {
      twice(pass, again);
      const j = await api({ action: 'register', email: email.value.trim(), password: pass.value, website: hp.value, ...p.values() });
      showCode(j.message, showRegister);
    }, p.who, le, p.phone, l1, l2, p.address, hp, legal, button('Založit účet', 'btn-primary acc-wide', null, 'submit'));
    authLayout(switcher('register'), el('h1', '', 'Nový účet'), el('p', 'acc-lead', 'Údaje se vám pak samy vyplní v pokladně.'), f);
  }

  function showReset(mail) {
    const [le, email] = emailField(mail);
    const [l1, pass] = passwordField('Nové heslo (aspoň 8 znaků)', 'password', 'new-password');
    const [l2, again] = passwordField('Nové heslo znovu', 'password2', 'new-password');
    const hp = trap();
    const f = form(async () => {
      twice(pass, again);
      const j = await api({ action: 'reset', email: email.value.trim(), password: pass.value, website: hp.value });
      showCode(j.message, () => showReset(email.value));
    }, le, l1, l2, hp, button('Poslat ověřovací kód', 'btn-primary acc-wide', null, 'submit'), button('Zpět na přihlášení', 'acc-textbtn', () => showLogin(email.value)));
    authLayout(el('h1', '', 'Nové heslo'), el('p', 'acc-lead', 'Zvolte nové heslo. Pošlu vám na e-mail kód, kterým ho potvrdíte.'), f);
  }

  function showByCode(mail) {
    const [le, email] = emailField(mail);
    const hp = trap();
    const f = form(async () => {
      const j = await api({ action: 'code', email: email.value.trim(), website: hp.value });
      showCode(j.message, () => showByCode(email.value));
    }, le, hp, button('Poslat přihlašovací kód', 'btn-primary acc-wide', null, 'submit'), button('Zpět na přihlášení', 'acc-textbtn', () => showLogin(email.value)));
    authLayout(el('h1', '', 'Přihlášení kódem'), el('p', 'acc-lead', 'Pošlu vám na e-mail jednorázový kód.'), f);
  }

  function showCode(info, back) {
    const [l, input] = field('Kód z e-mailu', { type: 'text', name: 'code', inputmode: 'numeric', autocomplete: 'one-time-code', maxlength: '7', placeholder: '······', required: '' });
    input.classList.add('acc-code');
    const f = form(async () => {
      await api({ action: 'verify', code: input.value });
      await load();
    }, l, button('Potvrdit', 'btn-primary acc-wide', null, 'submit'), button('Zpět', 'acc-textbtn', () => (back || showLogin)()));
    const sent = el('div', 'sent-note', el('strong', '', '✓ Kód odeslán'), el('span', '', info || SENT_FALLBACK));
    sent.setAttribute('role', 'status');
    authLayout(el('h1', '', 'Zadejte kód'), sent, f);
    input.focus();
  }

  // ── účet ──
  function countUp(node, to) {
    if (calm || to <= 0) { node.textContent = num(to); return; }
    const start = performance.now();
    const tick = now => {
      const t = Math.min(1, (now - start) / 1100);
      node.textContent = num(Math.round(to * (1 - Math.pow(1 - t, 3))));
      if (t < 1) requestAnimationFrame(tick);
    };
    node.textContent = '0';
    requestAnimationFrame(tick);
    setTimeout(() => { node.textContent = num(to); }, 1400); // pojistka pro kartu na pozadí
  }

  function pearlCard(j, big) {
    const strand = el('div', 'acc-strand');
    for (let i = 0; i < 15; i++) { const b = el('i'); b.style.setProperty('--i', i); strand.appendChild(b); }
    const count = el('b', 'acc-card-count', num(j.pearls));
    const card = el('div', 'acc-card',
      el('div', 'acc-card-top', el('span', 'acc-card-brand', 'Sága ', el('em', '', 'Art')), el('span', 'acc-card-pearl')),
      el('div', 'acc-card-mid', count, el('span', '', pearlWord(j.pearls))),
      strand,
      el('div', 'acc-card-bottom', el('span', '', j.user.name || j.user.email), el('span', '', j.user.since ? 'účet od ' + new Date(j.user.since).toLocaleDateString('cs-CZ', { month: 'numeric', year: 'numeric' }) : '')));
    if (big) countUp(count, Number(j.pearls) || 0);
    // karta se jemně naklání za kurzorem
    if (!calm && matchMedia('(hover: hover) and (pointer: fine)').matches) {
      card.addEventListener('pointermove', e => {
        const r = card.getBoundingClientRect(), x = (e.clientX - r.left) / r.width - 0.5, y = (e.clientY - r.top) / r.height - 0.5;
        card.style.setProperty('--rx', (-y * 7).toFixed(2) + 'deg'); card.style.setProperty('--ry', (x * 9).toFixed(2) + 'deg');
        card.style.setProperty('--gx', ((x + 0.5) * 100).toFixed(1) + '%'); card.style.setProperty('--gy', ((y + 0.5) * 100).toFixed(1) + '%');
      });
      card.addEventListener('pointerleave', () => ['--rx', '--ry', '--gx', '--gy'].forEach(p => card.style.removeProperty(p)));
    }
    return card;
  }

  function timeline(o) {
    if (o.step === 0) return el('p', 'acc-cancelled', 'Objednávka byla zrušena.');
    const steps = ['Přijato', 'Zaplaceno', 'Odesláno'];
    const list = el('ol', 'acc-steps', steps.map((label, i) => {
      const li = el('li', i < o.step ? 'is-done' : i === o.step ? 'is-next' : '', el('span', 'acc-dot', i < o.step ? icon('check') : ''), el('span', '', label));
      return li;
    }));
    list.setAttribute('aria-label', 'Stav objednávky: ' + o.status);
    return list;
  }

  function orderCard(o, products) {
    const lines = el('ul', 'acc-items', o.lines.map(l => {
      const p = products[l.id];
      const name = p && p.inStock ? link(l.name, '/sperk/' + encodeURIComponent(l.id)) : el('span', '', l.name);
      return el('li', '', photo(p && p.img, l.name, 'acc-pic acc-thumb'), el('span', 'acc-item-name', name, el('small', '', l.qty + ' × ' + kc(l.price))));
    }));
    const foot = el('div', 'acc-order-foot', el('span', '', o.status), el('strong', '', 'Celkem ' + kc(o.total)));
    const card = el('article', 'acc-order',
      el('header', 'acc-order-head', el('div', '', el('h3', '', 'Objednávka ' + o.number), el('small', '', day(o.date)))),
      timeline(o), lines, foot);
    if (o.step === 2 || o.step === 3) card.append(link('Odstoupit od smlouvy', '/odstoupeni?order=' + encodeURIComponent(o.number), 'acc-textbtn'));
    return card;
  }

  const empty = (title, text, cta) => el('div', 'acc-empty', el('h3', '', title), el('p', '', text), cta ? link(cta, '/#produkty', 'btn-primary acc-cta') : null);

  function wishGrid(j, limit, redraw) {
    const ids = j.wishlist.filter(id => j.products[id]);
    if (!ids.length) return empty('Zatím nic oblíbeného', 'Klikněte v obchodě na srdíčko u šperku a objeví se tady.', 'Vybrat šperky');
    return el('div', 'acc-wish', ids.slice(0, limit || ids.length).map((id, n) => {
      const p = j.products[id];
      const heart = button('', 'acc-heart', async () => {
        heart.disabled = true;
        try {
          const r = await api({ action: 'wish', productId: id, on: false });
          j.wishlist = r.wishlist; store.set('sa_wish', r.wishlist); redraw();
        } catch (err) { heart.disabled = false; window.alert(err.message); }
      });
      heart.append(icon('heart')); heart.setAttribute('aria-label', 'Odebrat z oblíbených: ' + p.name);
      const price = el('p', 'acc-price' + (p.was ? ' is-sale' : ''), kc(p.price), p.was ? el('s', '', kc(p.was)) : null);
      const card = el('article', 'acc-product' + (p.inStock ? '' : ' is-sold'),
        el('div', 'acc-product-photo', photo(p.img, p.name), heart, p.inStock ? null : el('span', 'acc-sold', 'Prodáno')),
        p.collection ? el('small', '', p.collection) : null, el('h3', '', p.name), price,
        p.inStock ? link('Zobrazit a koupit', '/?produkt=' + encodeURIComponent(id), 'acc-buy') : link('Chci podobný na míru', '/#na-miru', 'acc-buy'));
      card.style.setProperty('--d', (n * 60) + 'ms');
      return card;
    }));
  }

  const waitingSum = j => (j.pending || []).reduce((s, p) => s + p.amount, 0);
  // perličky na cestě a pravidla
  function waitingList(j) {
    if (!(j.pending || []).length) return null;
    return el('ul', 'acc-ledger acc-waiting', j.pending.map(p => el('li', '',
      el('span', 'acc-ledger-dot'),
      el('span', 'acc-ledger-text', el('strong', '', 'Objednávka ' + p.number),
        el('small', '', p.held ? 'čeká na vyřízení odstoupení' : p.date ? 'připíšou se ' + day(p.date) : 'připíšou se 21 dní po odeslání')),
      el('b', 'acc-soon', '+' + num(p.amount)))));
  }
  const rules = () => el('p', 'acc-small', 'Za každou korunu za šperky dostanete jednu perličku, počítá se cena po slevě bez dopravy a balení. Připíšou se 21 dní po odeslání zásilky, až uplyne lhůta na vrácení.');

  function ledger(j) {
    if (!j.history.length) return empty('Zatím žádný pohyb', 'Jakmile vám přibudou perličky, uvidíte je tady.');
    return el('ul', 'acc-ledger', j.history.map(h => el('li', '',
      el('span', 'acc-ledger-dot'),
      el('span', 'acc-ledger-text', el('strong', '', h.note || (h.delta > 0 ? 'Připsáno' : 'Odebráno')), el('small', '', day(h.date) + ' · potom ' + num(h.balance))),
      el('b', h.delta > 0 ? 'acc-plus' : 'acc-minus', (h.delta > 0 ? '+' : '−') + num(Math.abs(h.delta))))));
  }

  const TABS = [['prehled', 'Přehled'], ['objednavky', 'Objednávky'], ['oblibene', 'Oblíbené'], ['perlicky', 'Perličky'], ['ucet', 'Účet']];
  function showAccount(j) {
    const spent = j.orders.filter(o => o.step >= 2).reduce((s, o) => s + o.total, 0);
    const first = (j.user.name || '').split(' ')[0];
    const panel = el('div', 'acc-panel');
    panel.id = 'accPanel'; panel.setAttribute('role', 'tabpanel');
    const nav = el('div', 'acc-tabs'); nav.setAttribute('role', 'tablist'); nav.setAttribute('aria-label', 'Části účtu');
    let current = TABS.some(t => t[0] === location.hash.slice(1)) ? location.hash.slice(1) : 'prehled';

    const stat = tab => button('', 'acc-stat', () => open(tab));
    const stats = el('div', 'acc-stats');
    function drawStats() {
      const liked = j.wishlist.filter(id => j.products[id]).length;
      stats.replaceChildren(...[
        [num(j.orders.length), plural(j.orders.length, 'objednávka', 'objednávky', 'objednávek'), 'objednavky'],
        [num(liked), plural(liked, 'oblíbený šperk', 'oblíbené šperky', 'oblíbených šperků'), 'oblibene'],
        [kc(spent), 'za zaplacené nákupy', 'objednavky'],
      ].map(([v, label, tab]) => { const b = stat(tab); b.append(el('b', '', v), el('span', '', label)); return b; }));
    }

    const section = (title, body, more) => el('section', 'acc-section', el('div', 'acc-section-head', el('h2', '', title), more || null), body);
    const views = {
      prehled: () => [
        waitingSum(j) ? el('button', 'acc-soonbar', el('span', 'acc-ledger-dot'), el('span', '', 'Na cestě k vám: ', el('strong', '', num(waitingSum(j)) + ' ' + pearlWord(waitingSum(j))))) : null,
        section('Poslední objednávka', j.orders.length ? orderCard(j.orders[0], j.products) : empty('Zatím žádná objednávka', 'Objednávky zadané na ' + j.user.email + ' se ukážou tady.', 'Vybrat šperky'),
          j.orders.length > 1 ? button('Všechny objednávky', 'acc-textbtn', () => open('objednavky')) : null),
        section('Oblíbené', wishGrid(j, 4, redraw), j.wishlist.length > 4 ? button('Všechny oblíbené', 'acc-textbtn', () => open('oblibene')) : null),
      ],
      objednavky: () => [section('Moje objednávky', j.orders.length ? el('div', 'acc-orders', j.orders.map(o => orderCard(o, j.products))) : empty('Zatím žádná objednávka', 'Objednávky zadané na ' + j.user.email + ' se ukážou tady.', 'Vybrat šperky'))],
      oblibene: () => [section('Oblíbené šperky', wishGrid(j, 0, redraw))],
      perlicky: () => [(j.pending || []).length ? section('Na cestě', waitingList(j)) : null, section('Historie perliček', ledger(j)), rules()].filter(Boolean),
      ucet: () => {
        const act = (text, body, ask, cls) => button(text, cls || 'acc-ghost', async e => {
          if (ask && !window.confirm(ask)) return;
          const b = e.currentTarget; b.disabled = true;
          try {
            await api(body);
            store.del('sa_acc', 'sa_wish_merged', 'sa_wish'); // na sdíleném počítači nic nezůstane
            await load();
          } catch (err) { window.alert(err.message); b.disabled = false; }
        });
        const info = el('dl', 'acc-info', [['E-mail', j.user.email], ['Účet od', day(j.user.since)]]
          .map(([k, v]) => el('div', '', el('dt', '', k), el('dd', '', v))));

        const p = profileFields(j.profile);
        const profileForm = form(async f => {
          const r = await api({ action: 'profile', ...p.values() });
          j.profile = r.profile; j.user.name = (r.profile.jmeno + ' ' + r.profile.prijmeni).trim();
          showAccount(j); // jméno se hned ukáže i na kartě
          const msg = box.querySelector('.acc-panel .doc-msg');
          if (msg) { msg.className = 'doc-msg ok'; msg.textContent = '✓ Údaje jsou uložené. V pokladně se předvyplní samy.'; }
        }, p.who, p.phone, p.address, button('Uložit údaje', 'btn-primary acc-save', null, 'submit'));

        const [lc, current] = passwordField('Současné heslo', 'current', 'current-password');
        const [l1, pass] = passwordField('Nové heslo (aspoň 8 znaků)', 'password', 'new-password');
        const [l2, again] = passwordField('Nové heslo znovu', 'password2', 'new-password');
        if (!j.hasPassword) { lc.hidden = true; current.required = false; }
        const passForm = form(async f => {
          twice(pass, again);
          await api({ action: 'password', current: current.value, password: pass.value });
          j.hasPassword = true;
          current.value = pass.value = again.value = '';
          lc.hidden = false;
          f.say('✓ Heslo je uložené. Na ostatních zařízeních jsem vás odhlásila.', 'ok');
        }, lc, l1, l2, button(j.hasPassword ? 'Změnit heslo' : 'Nastavit heslo', 'btn-primary acc-save', null, 'submit'));

        return [section('Moje údaje', el('div', 'acc-box', profileForm)),
          section(j.hasPassword ? 'Změna hesla' : 'Nastavte si heslo', el('div', 'acc-box', passForm)),
          section('Přihlášení', el('div', '', info, el('div', 'acc-actions', act('Odhlásit', { action: 'logout' }), act('Odhlásit na všech zařízeních', { action: 'logout', all: true })))),
          el('div', 'acc-danger', el('p', '', 'Zrušením účtu přijdete o nasbírané perličky a oblíbené šperky. Objednávky a faktury zůstanou, ty musím ze zákona uchovat.'),
            act('Zrušit účet', { action: 'delete' }, 'Opravdu zrušit účet? Přijdete o nasbírané perličky a oblíbené šperky.', 'acc-textbtn acc-red'))];
      },
    };

    function redraw() {
      drawStats();
      panel.replaceChildren(...views[current]().filter(Boolean));
      const soon = panel.querySelector('.acc-soonbar');
      if (soon) { soon.type = 'button'; soon.addEventListener('click', () => open('perlicky')); }
      panel.classList.remove('acc-rise'); void panel.offsetWidth; panel.classList.add('acc-rise');
    }
    function open(id) {
      current = id;
      history.replaceState(null, '', location.pathname + location.search + '#' + id);
      nav.querySelectorAll('button').forEach(b => { const on = b.dataset.tab === id; b.classList.toggle('is-on', on); b.setAttribute('aria-selected', String(on)); });
      redraw();
      if (nav.getBoundingClientRect().top < 0) nav.scrollIntoView();
    }
    TABS.forEach(([id, label]) => {
      const b = button(label, id === current ? 'is-on' : '', () => open(id));
      b.dataset.tab = id; b.setAttribute('role', 'tab'); b.setAttribute('aria-selected', String(id === current)); b.setAttribute('aria-controls', 'accPanel');
      nav.appendChild(b);
    });

    const hero = el('div', 'acc-hero acc-rise',
      el('div', 'acc-welcome', el('h1', '', first ? 'Vítejte, ' : 'Vítejte', first ? el('em', '', first) : null), el('p', '', 'Tady máte svoje objednávky, oblíbené šperky a perličky.'), stats),
      pearlCard(j, true));
    box.replaceChildren(hero, nav, panel);
    redraw();
  }

  // Oblíbené z prohlížeče: poprvé se sloučí s účtem, potom platí to, co je v účtu
  async function syncWishlist(j) {
    const local = store.get('sa_wish', []).filter(x => typeof x === 'string');
    if (store.get('sa_wish_merged', '') !== j.user.since) {
      if (local.length) {
        const r = await api({ action: 'wishmerge', ids: local });
        const added = r.wishlist.filter(id => !j.products[id]);
        j.wishlist = r.wishlist;
        if (added.length) { const fresh = await api(); j.products = fresh.products || j.products; }
      }
      store.set('sa_wish_merged', j.user.since);
    }
    store.set('sa_wish', j.wishlist);
    store.set('sa_acc', true);
  }

  const loading = document.getElementById('accLoading');
  const done = () => { if (loading) loading.hidden = true; };
  // účet se nepodařilo načíst (výpadek spojení): říct to a nabídnout nový pokus
  function showFailed() {
    box.hidden = false;
    if (teaser) teaser.hidden = true;
    box.replaceChildren(el('div', 'acc-empty acc-failed', el('h3', '', 'Účet se nepodařilo načíst'), el('p', '', 'Zkontrolujte připojení a zkuste to znovu.'), button('Zkusit znovu', 'acc-ghost', () => load())));
  }

  async function load() {
    try {
      const j = await api();
      done();
      const visible = j.enabled || (j.testing && trial);
      if (!visible) { box.hidden = true; if (teaser) teaser.hidden = false; return; }
      box.hidden = false;
      if (teaser) teaser.hidden = true;
      if (!j.user) { store.del('sa_acc'); showLogin(); return; }
      j.orders = j.orders || []; j.history = j.history || []; j.wishlist = j.wishlist || []; j.products = j.products || {};
      try { await syncWishlist(j); } catch {}
      showAccount(j);
    } catch { done(); showFailed(); }
  }
  load();
})();
