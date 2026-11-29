'use strict';
// Administrace: Perličky. Seznam zákaznických účtů, jejich perličky a nákupy, tlačítka Přidat a Odebrat.
// Používá api(), toast(), ask(), esc() a kc() z admin.js.

(() => {
  const S = { list: [], mode: 'off', loaded: false, q: '', open: '', detail: null, busy: false };
  const num = n => Number(n).toLocaleString('cs-CZ');
  const day = iso => (iso ? new Date(iso).toLocaleDateString('cs-CZ', { timeZone: 'Europe/Prague' }) : '');
  const norm = t => String(t).toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
  const el = id => document.getElementById(id);

  function detailHtml(a) {
    const d = S.detail;
    if (!d || d.account.id !== a.id) return '<div class="pl-detail"><p class="muted">Načítám…</p></div>';
    const orders = d.history.length
      ? '<ul class="pl-lines">' + d.history.map(o => `<li><span><b>${esc(o.number)}</b> ${esc(day(o.date))} · ${esc(o.status)}<small>${o.lines.map(l => esc(l.name) + ' × ' + Number(l.qty)).join(', ')}</small></span><b>${kc(o.total)}</b></li>`).join('') + '</ul>'
      : '<p class="muted">Zatím žádná objednávka.</p>';
    const entries = d.entries.length
      ? '<ul class="pl-lines">' + d.entries.map(e => `<li><span>${esc(day(e.date))}${e.note ? ' · ' + esc(e.note) : ''}<small>potom na účtu ${num(e.balance)}</small></span><b class="${e.delta > 0 ? 'pl-plus' : 'pl-minus'}">${e.delta > 0 ? '+' : '−'}${num(Math.abs(e.delta))}</b></li>`).join('') + '</ul>'
      : '<p class="muted">Zatím žádný pohyb.</p>';
    const waiting = (d.pending || []).length
      ? '<h3 style="margin-top:14px">Na cestě (připíšou se samy)</h3><ul class="pl-lines">' + d.pending.map(p => `<li><span>Objednávka ${esc(p.number)}<small>${p.held ? 'zákazník odstoupil od smlouvy, samy se nepřipíšou' : p.date ? 'připíšou se ' + esc(day(p.date)) : 'připíšou se 21 dní po odeslání'}</small></span><b>+${num(p.amount)}</b></li>`).join('') + '</ul>'
      : '';
    return `<div class="pl-detail">
      <div class="pl-edit">
        <label class="field"><span>Kolik perliček</span><input type="number" id="plAmount" min="1" max="1000000" step="1" inputmode="numeric" placeholder="např. 100"></label>
        <label class="field pl-note"><span>Poznámka <small class="muted">uvidí ji i zákaznice</small></span><input type="text" id="plNote" maxlength="200" placeholder="např. nákup na trhu"></label>
        <div class="pl-btns">
          <button type="button" class="btn btn-accent" data-action="plAdd" data-arg="${esc(a.id)}">Přidat</button>
          <button type="button" class="btn btn-ghost danger" data-action="plTake" data-arg="${esc(a.id)}">Odebrat</button>
        </div>
      </div>
      <div class="pl-cols">
        <div><h3>Historie nákupů</h3>${orders}</div>
        <div><h3>Historie perliček</h3>${entries}${waiting}</div>
      </div>
    </div>`;
  }

  function render() {
    const box = el('plList');
    if (!box) return;
    el('plMode').textContent = S.mode === 'on' ? 'Účty jsou zapnuté pro všechny.'
      : S.mode === 'test' ? 'Zkušební provoz: přihlásit se můžou jen vybrané e-maily.' : 'Přihlašování pro zákazníky je vypnuté.';
    if (!S.loaded) { box.innerHTML = '<div class="skel" style="height:200px;border-radius:0"></div>'; return; }
    const q = norm(S.q);
    const list = S.list.filter(a => !q || norm(a.name + ' ' + a.email).includes(q));
    if (!list.length) {
      box.innerHTML = `<div class="list-empty"><p class="big">${S.list.length ? 'Nikoho takového tu nemám' : 'Zatím žádný účet'}</p><p>${S.list.length ? 'Zkuste jiné jméno nebo e-mail.' : 'Účet se objeví, jakmile se někdo poprvé přihlásí.'}</p></div>`;
      return;
    }
    box.innerHTML = list.map(a => `<div class="pl-item">
        <button type="button" class="pl-row" data-action="plOpen" data-arg="${esc(a.id)}" aria-expanded="${S.open === a.id}">
          <span class="pl-who"><b>${esc(a.name || 'Bez jména')}</b><small>${esc(a.email)}${a.phone ? ' · ' + esc(a.phone) : ''}</small></span>
          <span class="pl-buys">${a.orders ? 'zaplacené objednávky: ' + Number(a.orders) + ' · ' + kc(a.spent) : 'zatím bez nákupu'}</span>
          <span class="pl-count"><b>${num(a.pearls)}</b><small>perliček</small></span>
        </button>
        ${S.open === a.id ? detailHtml(a) : ''}
      </div>`).join('');
  }

  async function load() {
    try {
      const j = await api('/api/pearls');
      S.list = j.accounts; S.mode = j.mode; S.loaded = true; render();
    } catch (err) { if (err.message !== 'unauthorized') toast(err.message || 'Perličky se nepodařilo načíst', { err: true }); }
  }
  async function loadDetail(id) {
    try {
      const j = await api('/api/pearls?id=' + encodeURIComponent(id));
      if (S.open !== id) return;
      S.detail = j;
      const row = S.list.find(a => a.id === id);
      if (row) row.pearls = j.account.pearls;
      render();
    } catch (err) { if (err.message !== 'unauthorized') toast(err.message, { err: true }); }
  }

  async function change(id, sign) {
    if (S.busy) return;
    const amount = Number(el('plAmount').value), note = el('plNote').value.trim();
    if (!Number.isInteger(amount) || amount < 1 || amount > 1000000) { toast('Napište, kolik perliček (celé číslo).', { err: true }); el('plAmount').focus(); return; }
    const a = S.list.find(x => x.id === id);
    if (sign < 0 && !(await ask({ title: `Odebrat ${num(amount)} perliček?`, text: `${a.name || a.email}: teď má ${num(a.pearls)}.`, yes: 'Odebrat', danger: true }))) return;
    S.busy = true;
    try {
      const j = await api('/api/pearls', 'POST', { id, delta: sign * amount, note });
      a.pearls = j.pearls;
      toast(`${sign > 0 ? 'Přidáno' : 'Odebráno'} ${num(amount)}. Na účtu je teď ${num(j.pearls)}.`);
      await loadDetail(id);
    } catch (err) { if (err.message !== 'unauthorized') toast(err.message, { err: true }); }
    finally { S.busy = false; }
  }

  Object.assign(ACTIONS, {
    plOpen: id => { S.open = S.open === id ? '' : id; S.detail = null; render(); if (S.open) loadDetail(id); },
    plAdd: id => change(id, 1),
    plTake: id => change(id, -1),
    plReload: () => { S.loaded = false; S.open = ''; render(); load(); },
  });
  el('plSearch').addEventListener('input', e => { S.q = e.target.value.trim(); render(); });
  window.PearlViews = { show() { render(); load(); } };
})();
