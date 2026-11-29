'use strict';
// Můj účet (/ucet). Přihlašovací formulář se ukáže jen tehdy, když jsou účty zapnuté,
// nebo ve zkušebním provozu na adrese /ucet?zkouska=1. Všechno z databáze se vkládá jen jako text.

(() => {
  const box = document.getElementById('account');
  if (!box) return;
  const trial = /(^|[?&])zkouska=1(&|$)/.test(location.search);
  const kc = n => Number(n).toLocaleString('cs-CZ') + ' Kč';

  const el = (tag, text, cls) => {
    const e = document.createElement(tag);
    if (text) e.textContent = text;
    if (cls) e.className = cls;
    return e;
  };
  async function api(body) {
    const res = await fetch('/api/ucet', body
      ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }
      : { headers: { Accept: 'application/json' } });
    const j = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(j.error || 'Něco se nepovedlo. Zkuste to prosím znovu.');
    return j;
  }
  function field(label, attrs) {
    const l = el('label', label), i = document.createElement('input');
    Object.entries(attrs).forEach(([k, v]) => i.setAttribute(k, v));
    l.appendChild(i);
    return [l, i];
  }
  function form(onSubmit, ...children) {
    const f = el('form', '', 'doc-form');
    f.noValidate = true;
    const msg = el('p', '', 'doc-msg');
    msg.setAttribute('role', 'status'); msg.setAttribute('aria-live', 'polite');
    f.append(...children, msg);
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
  const button = (text, type, cls) => { const b = el('button', text, cls || 'btn-primary'); b.type = type; return b; };

  function showEmail() {
    const [l, input] = field('Váš e-mail', { type: 'email', name: 'email', autocomplete: 'email', maxlength: '254', required: '' });
    const hp = document.createElement('input');
    hp.type = 'text'; hp.name = 'website'; hp.className = 'hp'; hp.tabIndex = -1; hp.autocomplete = 'off'; hp.setAttribute('aria-hidden', 'true');
    const f = form(async () => {
      const j = await api({ action: 'code', email: input.value.trim(), website: hp.value });
      showCode(j.message);
    }, l, hp, button('Poslat přihlašovací kód', 'submit'));
    box.replaceChildren(el('h2', 'Přihlášení'), el('p', 'Heslo nepotřebujete. Pošlu vám na e-mail jednorázový kód. Účet se založí při prvním přihlášení.'), f);
  }

  function showCode(info) {
    const [l, input] = field('Kód z e-mailu', { type: 'text', name: 'code', inputmode: 'numeric', autocomplete: 'one-time-code', maxlength: '7', required: '' });
    const back = button('Poslat nový kód', 'button', 'doc-link-btn');
    back.addEventListener('click', showEmail);
    const f = form(async () => {
      await api({ action: 'verify', code: input.value });
      await load();
    }, l, button('Přihlásit', 'submit'), back);
    const sent = el('div', '', 'sent-note');
    sent.setAttribute('role', 'status');
    sent.append(el('strong', '✓ Kód odeslán'), el('span', info || 'Zkontrolujte e-mail, i složku se spamem. Kód platí 10 minut.'));
    box.replaceChildren(el('h2', 'Zadejte kód'), sent, f);
    input.focus();
  }

  function showAccount(j) {
    const parts = [el('p', 'Přihlášený e-mail: ' + j.user.email), el('h2', 'Moje perličky')];
    parts.push(el('p', Number(j.pearls || 0).toLocaleString('cs-CZ') + ' perliček', 'acc-pearls'));
    if (j.history && j.history.length) {
      const list = el('ul');
      j.history.forEach(h => {
        const date = h.date ? new Date(h.date).toLocaleDateString('cs-CZ', { timeZone: 'Europe/Prague' }) : '';
        list.appendChild(el('li', date + ' · ' + (h.delta > 0 ? '+' : '−') + Math.abs(h.delta).toLocaleString('cs-CZ') + (h.note ? ' · ' + h.note : '')));
      });
      parts.push(list);
    }
    parts.push(el('h2', 'Moje objednávky'));
    if (!j.orders.length) parts.push(el('p', 'S tímto e-mailem tu zatím žádná objednávka není.'));
    for (const o of j.orders) {
      const card = el('article', '', 'acc-order');
      const head = el('div', '', 'acc-order-head');
      const date = o.date ? new Date(o.date).toLocaleDateString('cs-CZ', { timeZone: 'Europe/Prague' }) : '';
      head.append(el('strong', 'Objednávka ' + o.number), el('span', date));
      const list = el('ul');
      o.lines.forEach(x => list.appendChild(el('li', x.name + ' · ' + x.qty + ' × ' + kc(x.price))));
      const foot = el('div', '', 'acc-order-head');
      foot.append(el('span', o.status), el('strong', 'Celkem ' + kc(o.total)));
      card.append(head, list, foot);
      parts.push(card);
    }
    const act = (text, body, ask) => {
      const b = button(text, 'button', 'doc-link-btn');
      b.addEventListener('click', async () => {
        if (ask && !window.confirm(ask)) return;
        b.disabled = true;
        try { await api(body); await load(); } catch (err) { window.alert(err.message); b.disabled = false; }
      });
      return b;
    };
    const actions = el('div', '', 'doc-actions');
    actions.append(
      act('Odhlásit', { action: 'logout' }),
      act('Odhlásit na všech zařízeních', { action: 'logout', all: true }),
      act('Zrušit účet', { action: 'delete' }, 'Opravdu zrušit účet? Přijdete o nasbírané perličky. Objednávky a faktury zůstanou, ty musím ze zákona uchovat.'));
    box.replaceChildren(...parts, actions);
  }

  async function load() {
    try {
      const j = await api();
      if (!j.enabled && !(j.testing && trial)) { box.hidden = true; return; }
      box.hidden = false;
      // rámeček nahoře musí říkat pravdu i ve chvíli, kdy už přihlášení běží
      const note = document.querySelector('.dev-note');
      if (note) {
        note.querySelector('strong').textContent = j.enabled ? 'Ve vývoji. Perličky zatím nefungují.' : 'Zkušební přihlášení. Veřejnosti se neukazuje.';
        note.querySelector('p').textContent = j.enabled
          ? 'Přihlásit se a podívat se na svoje objednávky už můžete. Perličky se za nákupy zatím nepřipisují.'
          : 'Účty jsou ve vývoji. Perličky se za nákupy zatím nepřipisují.';
      }
      if (j.user) showAccount(j); else showEmail();
    } catch { box.hidden = true; }
  }
  load();
})();
