'use strict';
// Administrace: Blog. Seznam článků a editor (nadpis, adresa, krátký popis, fotka, text, zveřejnění).
// Používá api(), toast(), ask(), esc(), uploadImage() a ACTIONS z admin.js.

(() => {
  const S = { list: [], loaded: false, edit: null };
  const body = () => document.getElementById('blogBody');
  const day = iso => (iso ? new Date(iso).toLocaleDateString('cs-CZ') : '');
  const slugify = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80);
  const SAFE = /^(\/img\/[A-Za-z0-9\/_-]+\.(?:jpg|png|webp)|\/media\/[a-f0-9]{24}\.(?:jpg|png|webp)|https:\/\/res\.cloudinary\.com\/[^\s"'<>]+)$/;
  const $ = id => document.getElementById(id);

  function renderList() {
    if (!S.loaded) { body().innerHTML = '<div class="skel" style="height:200px"></div>'; return; }
    const rows = S.list.map(p => `<div class="bg-row">
        ${p.image && SAFE.test(p.image) ? `<img class="bg-thumb" src="${esc(p.image)}" alt="">` : '<span class="bg-thumb"></span>'}
        <span class="bg-title"><b>${esc(p.title)}</b><small>${p.status === 'published' ? 'Zveřejněno ' + esc(day(p.publishedAt)) : 'Koncept'} · /blog/${esc(p.slug)}</small></span>
        <span class="bg-tools">
          <span class="pill ${p.status === 'published' ? 'ok' : 'mute'}">${p.status === 'published' ? 'Na webu' : 'Koncept'}</span>
          ${p.status === 'published' ? `<a class="btn btn-ghost btn-sm" href="/blog/${esc(p.slug)}" target="_blank" rel="noopener">Zobrazit</a>` : ''}
          <button class="btn btn-ghost btn-sm" data-action="blogEdit" data-arg="${esc(p.slug)}">Upravit</button>
          <button class="btn btn-ghost btn-sm danger" data-action="blogDelete" data-arg="${esc(p.slug)}">Smazat</button>
        </span></div>`).join('');
    body().innerHTML = `<p class="muted bg-help">Napište článek a zveřejněte ho. Hned se objeví na webu v sekci Blog a v mapě stránek a oznámí se vyhledávačům Seznam a Bing. Google ho najde z mapy stránek do několika dní, rychleji pomůže Google Search Console (Kontrola adresy URL, Požádat o indexaci).</p>
      <div class="orders">${rows || '<div class="list-empty"><p class="big">Zatím žádný článek</p><p>Klikněte na Nový článek.</p></div>'}</div>`;
  }

  function renderEditor() {
    const e = S.edit, isNew = !e.slug0;
    body().innerHTML = `<form class="bg-edit" id="blogForm" novalidate>
      <label class="field"><span>Nadpis</span><input type="text" id="bgTitle" maxlength="120" value="${esc(e.title)}" placeholder="Např. Jak pečovat o pravé perly" autocomplete="off"></label>
      <label class="field"><span>Adresa článku <small class="muted">${isNew ? 'vytvoří se z nadpisu' : 'po vytvoření se nemění'}</small></span><input type="text" id="bgSlug" maxlength="80" value="${esc(e.slug)}" ${isNew ? '' : 'readonly'} autocomplete="off" spellcheck="false"><small class="muted">sagaart.cz/blog/<b id="bgSlugShow">${esc(e.slug)}</b></small></label>
      <label class="field"><span>Krátký popis <small class="muted"><b id="bgExc">${e.excerpt.length}</b> / 240, ukáže se ve vyhledávači</small></span><textarea id="bgExcerpt" rows="3" maxlength="240" placeholder="Jedna až dvě věty, o čem článek je">${esc(e.excerpt)}</textarea></label>
      <div class="bg-photo">${e.image && SAFE.test(e.image) ? `<img src="${esc(e.image)}" alt="">` : ''}
        <button type="button" class="btn btn-ghost btn-sm" data-action="blogPhoto">${e.image ? 'Změnit fotku' : 'Nahrát hlavní fotku'}</button>
        ${e.image ? '<button type="button" class="btn btn-ghost btn-sm danger" data-action="blogPhotoOff">Odebrat</button>' : ''}
        <small class="muted" id="bgPhotoMsg"></small></div>
      <label class="field"><span>Text článku</span></label>
      <div class="bg-bar">
        <button type="button" class="btn btn-ghost btn-sm" data-action="blogIns" data-arg="h">Podnadpis</button>
        <button type="button" class="btn btn-ghost btn-sm" data-action="blogIns" data-arg="b">Tučně</button>
        <button type="button" class="btn btn-ghost btn-sm" data-action="blogIns" data-arg="l">Odrážka</button>
        <button type="button" class="btn btn-ghost btn-sm" data-action="blogIns" data-arg="a">Odkaz</button>
        <button type="button" class="btn btn-ghost btn-sm" data-action="blogIns" data-arg="i">Vložit fotku</button>
      </div>
      <div class="field"><textarea class="bg-text" id="bgText" maxlength="30000" placeholder="Pište normálně. Prázdný řádek znamená nový odstavec.">${esc(e.body)}</textarea>
        <small class="muted">Řádek začínající <b>## </b> je podnadpis, <b>- </b> je odrážka. Fotku, tučné písmo a odkaz vložíte tlačítky nahoře.</small></div>
      <label class="th-switch"><input type="checkbox" id="bgPublish" ${e.status === 'published' ? 'checked' : ''}><span>Zveřejnit na webu<small>Bez zaškrtnutí zůstane článek jako koncept a nikdo ho neuvidí.</small></span></label>
      <div class="bg-save">
        <button type="submit" class="btn btn-accent" id="bgSave">Uložit</button>
        <button type="button" class="btn btn-ghost" data-action="blogCancel">Zpět na seznam</button>
        <small class="muted" id="bgMsg" role="status"></small>
      </div></form>`;
    $('bgTitle').addEventListener('input', () => {
      if (isNew && !S.edit.slugTouched) { S.edit.slug = slugify($('bgTitle').value); $('bgSlug').value = S.edit.slug; $('bgSlugShow').textContent = S.edit.slug; }
    });
    $('bgSlug').addEventListener('input', () => { S.edit.slugTouched = true; $('bgSlugShow').textContent = $('bgSlug').value; });
    $('bgExcerpt').addEventListener('input', () => { $('bgExc').textContent = $('bgExcerpt').value.length; });
    $('blogForm').addEventListener('submit', save);
    $('bgTitle').focus();
  }
  const sync = () => {
    const e = S.edit;
    e.title = $('bgTitle').value; e.excerpt = $('bgExcerpt').value; e.body = $('bgText').value; e.status = $('bgPublish').checked ? 'published' : 'draft';
    if (!e.slug0) e.slug = slugify($('bgSlug').value);
  };

  async function save(ev) {
    ev.preventDefault(); sync();
    const e = S.edit, msg = $('bgMsg'), btn = $('bgSave');
    if (e.title.trim().length < 3) { msg.textContent = 'Napište prosím nadpis.'; $('bgTitle').focus(); return; }
    btn.disabled = true; msg.textContent = 'Ukládám…';
    try {
      const data = { title: e.title, excerpt: e.excerpt, body: e.body, image: e.image, status: e.status };
      const r = e.slug0 ? await api('/api/blog-admin', 'PATCH', { slug: e.slug0, ...data }) : await api('/api/blog-admin', 'POST', { slug: e.slug, ...data });
      toast(e.status === 'published' ? 'Článek je na webu.' + (r.indexed ? ' Vyhledávače jsou informované.' : '') : 'Koncept je uložený.');
      S.edit = null; S.loaded = false; renderList(); await load();
    } catch (err) {
      if (err.message !== 'unauthorized') { msg.textContent = err.message; toast(err.message, { err: true }); }
      btn.disabled = false;
    }
  }

  function insert(kind) {
    const t = $('bgText'); sync();
    const a = t.selectionStart, b = t.selectionEnd, sel = t.value.slice(a, b);
    let text, from, to;
    if (kind === 'h') { text = (a && t.value[a - 1] !== '\n' ? '\n' : '') + '## ' + (sel || 'Podnadpis'); from = text.length - (sel || 'Podnadpis').length; to = text.length; }
    else if (kind === 'b') { text = '**' + (sel || 'tučný text') + '**'; from = 2; to = text.length - 2; }
    else if (kind === 'l') { text = (a && t.value[a - 1] !== '\n' ? '\n' : '') + '- ' + (sel || 'první bod') + '\n- '; from = text.length; to = text.length; }
    else if (kind === 'a') {
      const url = window.prompt('Adresa odkazu (začíná https://):', 'https://');
      if (!url || !/^https:\/\/\S+$/.test(url)) { if (url) toast('Odkaz musí začínat https://', { err: true }); return; }
      text = '[' + (sel || 'text odkazu') + '](' + url + ')'; from = 1; to = text.length - url.length - 3;
    } else return;
    t.value = t.value.slice(0, a) + text + t.value.slice(b);
    t.focus(); t.setSelectionRange(a + from, a + to);
  }
  async function pick(onUrl) {
    const input = document.createElement('input'); input.type = 'file'; input.accept = 'image/jpeg,image/png,image/webp';
    input.addEventListener('change', async () => {
      const f = input.files[0]; if (!f) return;
      const msg = $('bgPhotoMsg'); if (msg) msg.textContent = 'Nahrávám…';
      try { onUrl(await uploadImage(f)); if (msg) msg.textContent = ''; } catch (err) { if (msg) msg.textContent = err.message; toast(err.message, { err: true }); }
    });
    input.click();
  }

  async function load() {
    try { S.list = await api('/api/blog-admin'); S.loaded = true; if (!S.edit) renderList(); }
    catch (err) { if (err.message !== 'unauthorized') toast(err.message || 'Blog se nepodařilo načíst', { err: true }); }
  }
  const blank = () => ({ slug0: '', slug: '', title: '', excerpt: '', body: '', image: '', status: 'draft', slugTouched: false });

  Object.assign(ACTIONS, {
    blogNew: () => { S.edit = blank(); renderEditor(); },
    blogEdit: slug => { const p = S.list.find(x => x.slug === slug); if (!p) return; S.edit = { slug0: p.slug, slug: p.slug, title: p.title, excerpt: p.excerpt, body: p.body, image: p.image, status: p.status }; renderEditor(); },
    blogCancel: () => { S.edit = null; renderList(); },
    blogIns: kind => (kind === 'i'
      ? pick(url => { const alt = window.prompt('Krátký popis fotky (pro nevidomé a Google):', '') || ''; sync(); const t = $('bgText'); const pos = t.selectionStart; t.value = t.value.slice(0, pos) + '\n\n![' + alt.replace(/[\]\n]/g, ' ') + '](' + url + ')\n\n' + t.value.slice(pos); sync(); })
      : insert(kind)),
    blogPhoto: () => pick(url => { sync(); S.edit.image = url; renderEditor(); }),
    blogPhotoOff: () => { sync(); S.edit.image = ''; renderEditor(); },
    blogDelete: async slug => {
      const p = S.list.find(x => x.slug === slug); if (!p) return;
      if (!(await ask({ title: `Smazat „${p.title}“?`, text: 'Článek zmizí z webu i z administrace a nejde ho vrátit. Chcete-li ho jen schovat, zrušte u něj Zveřejnit.', yes: 'Smazat', danger: true }))) return;
      try { await api('/api/blog-admin', 'DELETE', { slug }); S.list = S.list.filter(x => x.slug !== slug); renderList(); toast('Článek je smazaný.'); }
      catch (err) { if (err.message !== 'unauthorized') toast(err.message, { err: true }); }
    },
  });
  window.BlogView = { show() { if (S.edit) return; renderList(); load(); } };
})();
