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
    const side = el('figure', 'acc-auth-photo', photo('/img/produkty/best-harmonie/1.jpg', '', 'acc-pic'));
    side.setAttribute('aria-hidden', 'true');
    box.replaceChildren(el('div', 'acc-auth acc-rise', side, el('div', 'acc-auth-card', content)));
  }
  function showEmail() {
    const [l, input] = field('Váš e-mail', { type: 'email', name: 'email', autocomplete: 'email', maxlength: '254', placeholder: 'jana@email.cz', required: '' });
    const hp = el('input', 'hp'); hp.type = 'text'; hp.name = 'website'; hp.tabIndex = -1; hp.autocomplete = 'off'; hp.setAttribute('aria-hidden', 'true');
    const f = form(async () => {
      const j = await api({ action: 'code', email: input.value.trim(), website: hp.value });
      showCode(j.message);
    }, l, hp, button('Poslat přihlašovací kód', 'btn-primary acc-wide', null, 'submit'));
    authLayout(el('h1', '', 'Přihlášení'), el('p', 'acc-lead', 'Heslo nepotřebujete. Pošlu vám na e-mail jednorázový kód. Účet se založí při prvním přihlášení.'), f);
  }
  function showCode(info) {
    const [l, input] = field('Kód z e-mailu', { type: 'text', name: 'code', inputmode: 'numeric', autocomplete: 'one-time-code', maxlength: '7', placeholder: '······', required: '' });
    input.classList.add('acc-code');
    const f = form(async () => {
      await api({ action: 'verify', code: input.value });
      await load();
    }, l, button('Přihlásit', 'btn-primary acc-wide', null, 'submit'), button('Poslat nový kód', 'acc-textbtn', showEmail));
    const sent = el('div', 'sent-note', el('strong', '', '✓ Kód odeslán'), el('span', '', info || 'Zkontrolujte e-mail, i složku se spamem. Kód platí 10 minut.'));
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
        section('Poslední objednávka', j.orders.length ? orderCard(j.orders[0], j.products) : empty('Zatím žádná objednávka', 'Objednávky zadané na ' + j.user.email + ' se ukážou tady.', 'Vybrat šperky'),
          j.orders.length > 1 ? button('Všechny objednávky', 'acc-textbtn', () => open('objednavky')) : null),
        section('Oblíbené', wishGrid(j, 4, redraw), j.wishlist.length > 4 ? button('Všechny oblíbené', 'acc-textbtn', () => open('oblibene')) : null),
        el('aside', 'acc-reward', el('span', 'acc-card-pearl'), el('div', '', el('h2', '', 'Odměny za perličky'), el('p', '', 'Odměny teprve připravuji. Za kolik perliček bude jaká, zveřejním při spuštění.'))),
      ],
      objednavky: () => [section('Moje objednávky', j.orders.length ? el('div', 'acc-orders', j.orders.map(o => orderCard(o, j.products))) : empty('Zatím žádná objednávka', 'Objednávky zadané na ' + j.user.email + ' se ukážou tady.', 'Vybrat šperky'))],
      oblibene: () => [section('Oblíbené šperky', wishGrid(j, 0, redraw))],
      perlicky: () => [section('Historie perliček', ledger(j)), el('p', 'acc-small', 'Za objednávky se perličky zatím samy nepřipisují.')],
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
        const info = el('dl', 'acc-info', [['E-mail', j.user.email], ['Jméno', j.user.name || 'doplní se z vaší objednávky'], ['Účet od', day(j.user.since)]]
          .map(([k, v]) => el('div', '', el('dt', '', k), el('dd', '', v))));
        return [section('Můj účet', el('div', '', info, el('div', 'acc-actions', act('Odhlásit', { action: 'logout' }), act('Odhlásit na všech zařízeních', { action: 'logout', all: true })))),
          el('div', 'acc-danger', el('p', '', 'Zrušením účtu přijdete o nasbírané perličky a oblíbené šperky. Objednávky a faktury zůstanou, ty musím ze zákona uchovat.'),
            act('Zrušit účet', { action: 'delete' }, 'Opravdu zrušit účet? Přijdete o nasbírané perličky a oblíbené šperky.', 'acc-textbtn acc-red'))];
      },
    };

    function redraw() {
      drawStats();
      panel.replaceChildren(...views[current]());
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

  async function load() {
    try {
      const j = await api();
      const visible = j.enabled || (j.testing && trial);
      if (!visible) { box.hidden = true; if (teaser) teaser.hidden = false; return; }
      box.hidden = false;
      if (teaser) teaser.hidden = true;
      // rámeček nahoře musí říkat pravdu i ve chvíli, kdy už přihlášení běží
      const note = document.querySelector('.dev-note');
      if (note) {
        note.classList.add('is-small');
        note.querySelector('strong').textContent = j.enabled ? 'Ve vývoji. Perličky se zatím samy nepřipisují.' : 'Zkušební provoz. Veřejnosti se neukazuje.';
        note.querySelector('p').textContent = j.enabled ? '' : 'Perličky se za nákupy zatím samy nepřipisují.';
      }
      if (!j.user) { store.del('sa_acc'); showEmail(); return; }
      j.orders = j.orders || []; j.history = j.history || []; j.wishlist = j.wishlist || []; j.products = j.products || {};
      try { await syncWishlist(j); } catch {}
      showAccount(j);
    } catch { box.hidden = true; if (teaser) teaser.hidden = false; }
  }
  load();
})();
