/* My Food Guide — app logic. All changes are saved on this device (localStorage). */
{
const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const amt = s => esc(s).replace(/(\d)–(\d)/g, '$1–\u2060$2').replace(/(\d) (g|ml|kg)\b/g, '$1&nbsp;$2');
const ic = (n, cls = 'i') => `<svg class="${cls}" viewBox="0 0 64 64" aria-hidden="true">${ICONS[n] || ICONS.plate}</svg>`;

/* ---------- Storage ---------- */
const KEY = 'mfg-store-v1', PKEY = 'mfg-photo-';
const ls = {
  get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); return true; } catch (e) { return false; } },
  del(k) { try { localStorage.removeItem(k); } catch (e) {} }
};
let store = { edits: {}, added: [], hidden: [] };
try {
  const s = JSON.parse(ls.get(KEY));
  if (s && typeof s === 'object') store = { edits: s.edits || {}, added: s.added || [], hidden: s.hidden || [] };
} catch (e) {}
const persist = () => { if (!ls.set(KEY, JSON.stringify(store))) toast('Couldn’t save on this device'); };
const photo = id => { const p = ls.get(PKEY + id); return p && p.startsWith('data:image/') ? p : null; };

function all() {
  const base = DEFAULTS.filter(d => !store.hidden.includes(d.id))
    .map(d => store.edits[d.id] ? { ...d, ...store.edits[d.id], edited: true } : { ...d });
  return base.concat(store.added.map(a => ({ ...a, custom: true })));
}
const byId = id => all().find(i => i.id === id);
const catOf = id => CATS.find(c => c.id === id) || CATS[0];

/* ---------- Views ---------- */
let cur = 'breakfast', q = '';
let showK = ls.get('mfg-kcal') !== '0';
const kc = i => showK && i.kcal ? `<span class="kc">≈ ${esc(i.kcal)} kcal</span>` : '';
const view = $('#view'), qi = $('#q'), qx = $('#qx');

function thumb(i) {
  const p = photo(i.id);
  return `<span class="thumb">${p ? `<img src="${esc(p)}" alt="" loading="lazy">` : ic(i.icon)}</span>`;
}
function card(i, chip) {
  return `<li><button class="card" data-open="${esc(i.id)}" type="button">${thumb(i)}<span class="txt">${chip ? `<span class="chip">${esc(catOf(i.cat).label)}</span>` : ''}<span class="nm" dir="auto">${esc(i.name)}</span>${i.alt ? `<span class="alt" dir="auto">${esc(i.alt)}</span>` : ''}${i.summary ? `<span class="sum" dir="auto">${amt(i.summary)}</span>` : ''}${kc(i)}</span>${ic('chev', 'i chev')}</button></li>`;
}
function hero(c) {
  const [a, b, d] = c.art;
  return `<section class="hero"><div><p class="ar" dir="rtl">${c.ar}</p><h2>${c.label}</h2><p class="intro">${c.intro}</p></div>
  <svg class="art i" viewBox="0 0 160 120" aria-hidden="true"><path class="blob" d="M32 18C58 0 122 4 146 30s8 74-26 84-88 4-108-20S6 38 32 18z"/>
  <g transform="translate(46 20) scale(1.05)">${ICONS[a]}</g><g transform="translate(6 62) scale(.68)">${ICONS[b]}</g><g transform="translate(108 60) scale(.7)">${ICONS[d]}</g></svg></section>`;
}
function hint() {
  let inFrame = false; try { inFrame = window.top !== window.self; } catch (e) { inFrame = true; }
  const ios = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const standalone = navigator.standalone || matchMedia('(display-mode: standalone)').matches;
  if (!ios || standalone || inFrame || ls.get('mfg-hint')) return '';
  return `<div class="hint"><p>Install it: tap <b>Share</b> → <b>Add to Home Screen</b>.</p><button type="button" data-hint aria-label="Dismiss">×</button></div>`;
}
function viewCat(c) {
  const list = all().filter(i => i.cat === c.id);
  const hid = DEFAULTS.filter(d => d.cat === c.id && store.hidden.includes(d.id)).length;
  return hint() + hero(c) +
    (list.length ? `<ul class="cards">${list.map(i => card(i)).join('')}</ul>` : '<p class="empty">No meals here yet.</p>') +
    `<button class="add" type="button" data-add="${c.id}">${ic('plus')}Add my own meal</button>` +
    (hid ? `<button class="link" type="button" data-restore="${c.id}">Show ${hid} hidden meal${hid > 1 ? 's' : ''}</button>` : '');
}
function viewGuide(c) {
  const list = all().filter(i => i.cat === 'guide');
  const hid = DEFAULTS.filter(d => d.cat === 'guide' && store.hidden.includes(d.id)).length;
  return hint() + hero(c) + `<ul class="guide">${list.map(i => `<li><button class="card" type="button" data-open="${esc(i.id)}">${thumb(i)}<span class="txt"><span class="nm" dir="auto">${esc(i.name)}</span>${i.summary ? `<span class="alt" dir="auto">${esc(i.summary)}</span>` : ''}${kc(i)}</span><span class="amt" dir="auto">${esc((i.portions && i.portions[0] && i.portions[0][1]) || '')}</span></button></li>`).join('')}</ul>
  <button class="add" type="button" data-add="guide">${ic('plus')}Add a portion</button>` +
  (hid ? `<button class="link" type="button" data-restore="guide">Show ${hid} hidden item${hid > 1 ? 's' : ''}</button>` : '') +
  `<div class="note"><h3>Building a plate</h3><p>One starch (bread, rice or potatoes) + one protein (meat, chicken or fish), then vegetables as you like.</p></div>
  <div class="note"><h3>Calories</h3><p>Approximate ranges for a typical home-cooked portion — oil, ghee and cuts of meat change them. You can edit any number.</p><button class="btn soft sm kbtn" type="button" data-kcal>${showK ? 'Hide calories' : 'Show calories'}</button></div>`;
}
const norm = s => String(s || '').toLowerCase().normalize('NFKD')
  .replace(/[̀-ًͯ-ٰٟـ]/g, '')
  .replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي').trim();
function viewSearch() {
  const t = norm(q);
  const res = all().filter(i => norm([i.name, i.alt, i.summary, catOf(i.cat).label, catOf(i.cat).ar, ...(i.portions || []).map(p => p[0])].join(' ')).includes(t));
  if (!res.length) return `<p class="res">No dish found for “${esc(q)}”.</p><button class="add" type="button" data-add="${cur}" data-name="1">${ic('plus')}Add “${esc(q)}” as my meal</button>`;
  return `<p class="res">${res.length} result${res.length > 1 ? 's' : ''} for “${esc(q)}”</p><ul class="cards">${res.map(i => card(i, true)).join('')}</ul>`;
}
function render() {
  const c = catOf(cur);
  view.innerHTML = q ? viewSearch() : cur === 'guide' ? viewGuide(c) : viewCat(c);
  document.querySelectorAll('.tab').forEach(t => {
    const on = t.dataset.tab === cur && !q;
    t.classList.toggle('on', on);
    if (on) t.setAttribute('aria-current', 'page'); else t.removeAttribute('aria-current');
  });
}
function route() {
  const h = location.hash.slice(1);
  cur = CATS.some(c => c.id === h) ? h : 'breakfast';
  render();
}

/* ---------- Sheet (details + editor) ---------- */
const sheetEl = $('#sheet'), panel = sheetEl.querySelector('.panel');
let lastFocus = null;
function sheet(html) {
  lastFocus = document.activeElement;
  panel.innerHTML = `<div class="grab"></div><button class="close" type="button" data-close aria-label="Close">${ic('x')}</button>` + html;
  sheetEl.hidden = false;
  document.documentElement.classList.add('lock');
  requestAnimationFrame(() => { sheetEl.classList.add('on'); panel.scrollTop = 0; });
}
function closeSheet() {
  sheetEl.classList.remove('on');
  document.documentElement.classList.remove('lock');
  setTimeout(() => { if (!sheetEl.classList.contains('on')) { sheetEl.hidden = true; panel.innerHTML = ''; } }, 260);
  if (lastFocus && lastFocus.focus) try { lastFocus.focus({ preventScroll: true }); } catch (e) {}
}

function openItem(id) {
  const i = byId(id); if (!i) return;
  const p = photo(id), c = catOf(i.cat);
  const tag = i.custom ? ' · My meal' : i.edited ? ' · Edited' : '';
  sheet(`<div class="media">${p ? `<img src="${esc(p)}" alt="">` : ic(i.icon)}</div>
  <p class="kicker">${esc(c.label)}${tag}</p>
  <h2 dir="auto">${esc(i.name)}</h2>${i.alt ? `<p class="alt" dir="auto">${esc(i.alt)}</p>` : ''}
  ${i.summary ? `<p class="lead" dir="auto">${esc(i.summary)}</p>` : ''}
  ${showK && i.kcal ? `<p class="kcal">≈ ${esc(i.kcal)} kcal <small>approximate</small></p>` : ''}
  ${(i.portions || []).length ? `<h3>${i.cat === 'guide' ? 'Portion' : 'Your plate'}</h3><ul class="por">${i.portions.map(x => `<li><span dir="auto">${esc(x[0])}</span><b dir="auto">${amt(x[1])}</b></li>`).join('')}</ul>` : ''}
  ${(i.tips || []).length ? `<h3>Notes</h3><ul class="tips">${i.tips.map(t => `<li dir="auto">${esc(t)}</li>`).join('')}</ul>` : ''}
  <div class="acts"><button class="btn pri" type="button" data-edit="${esc(id)}">Edit portions</button>
  ${i.custom ? `<button class="btn ghost" type="button" data-del="${esc(id)}">Delete</button>`
    : i.edited ? `<button class="btn ghost" type="button" data-reset="${esc(id)}">Reset to original</button>`
    : `<button class="btn ghost" type="button" data-hide="${esc(id)}">Hide</button>`}</div>`);
}

const row = p => `<div class="row"><input name="pl" placeholder="Ingredient" aria-label="Ingredient" value="${esc(p[0])}" dir="auto"><input name="pa" placeholder="Amount" aria-label="Amount" value="${esc(p[1])}" dir="auto"><button type="button" class="x" data-rm aria-label="Remove ingredient">×</button></div>`;
let editing = null, pend; // pend: undefined = unchanged, '' = removed, data URL = new photo

function openEditor(id, cat, presetName) {
  const i = id ? byId(id) : { id: null, cat: cat || cur, name: presetName || '', alt: '', summary: '', kcal: '', portions: [['', '']], tips: [], icon: 'plate' };
  if (!i) return;
  editing = i; pend = undefined;
  const p = id ? photo(id) : null;
  sheet(`<form id="ed" class="ed" novalidate>
  <h2>${id ? 'Edit meal' : 'Add my meal'}</h2>
  <label>Name<input name="name" value="${esc(i.name)}" dir="auto" maxlength="80" autocomplete="off"></label>
  <label>Second name <small>(optional — Arabic or English)</small><input name="alt" value="${esc(i.alt)}" dir="auto" maxlength="80" autocomplete="off"></label>
  <label>Section<select name="cat">${CATS.map(c => `<option value="${c.id}"${c.id === i.cat ? ' selected' : ''}>${c.label}</option>`).join('')}</select></label>
  <label>Short description<input name="summary" value="${esc(i.summary)}" dir="auto" maxlength="120" placeholder="e.g. 120 g rice + 150 g chicken" autocomplete="off"></label>
  <label>Approx. calories <small>(e.g. 300–350)</small><input name="kcal" value="${esc(i.kcal)}" maxlength="60" inputmode="text" autocomplete="off"></label>
  <fieldset><legend>Portions</legend><div id="rows">${((i.portions && i.portions.length) ? i.portions : [['', '']]).map(row).join('')}</div>
  <button type="button" class="btn soft sm" data-addrow>+ Add ingredient</button></fieldset>
  <label>Notes <small>(one per line)</small><textarea name="tips" rows="3" dir="auto">${esc((i.tips || []).join('\n'))}</textarea></label>
  <div class="ph"><div class="pv" id="pv">${p ? `<img src="${esc(p)}" alt="">` : ic(i.icon)}</div>
  <div class="col"><label class="btn soft sm file">Choose a photo<input type="file" accept="image/*" id="pf"></label>
  <button type="button" class="btn ghost sm" id="prm"${p ? '' : ' hidden'}>Remove photo</button></div></div>
  <div class="acts"><button class="btn pri" type="submit">Save</button><button class="btn ghost" type="button" data-close>Cancel</button></div>
  </form>`);
}

function shrink(file) {
  return new Promise((res, rej) => {
    const r = new FileReader();
    r.onload = () => {
      const img = new Image();
      img.onload = () => {
        const m = 720, s = Math.min(1, m / Math.max(img.width, img.height));
        const c = document.createElement('canvas');
        c.width = Math.round(img.width * s); c.height = Math.round(img.height * s);
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        res(c.toDataURL('image/jpeg', 0.78));
      };
      img.onerror = rej; img.src = r.result;
    };
    r.onerror = rej; r.readAsDataURL(file);
  });
}

function saveForm(f) {
  const fd = new FormData(f);
  const name = String(fd.get('name') || '').trim();
  if (!name) { f.elements.namedItem('name').focus(); toast('Please give it a name'); return; }
  const pl = fd.getAll('pl'), pa = fd.getAll('pa');
  const data = {
    name, alt: String(fd.get('alt') || '').trim(), cat: String(fd.get('cat') || cur),
    summary: String(fd.get('summary') || '').trim(), kcal: String(fd.get('kcal') || '').trim().replace(/\s*kcal$/i, ''),
    portions: pl.map((l, k) => [String(l).trim(), String(pa[k] || '').trim()]).filter(x => x[0] || x[1]),
    tips: String(fd.get('tips') || '').split('\n').map(s => s.trim()).filter(Boolean)
  };
  let id = editing.id;
  if (!id) { id = 'my-' + Date.now().toString(36); store.added.push({ id, icon: 'plate', ...data }); }
  else {
    const a = store.added.find(x => x.id === id);
    if (a) Object.assign(a, data); else store.edits[id] = data;
  }
  persist();
  if (pend !== undefined) {
    if (pend) { if (!ls.set(PKEY + id, pend)) toast('Saved — but the photo was too large to keep'); }
    else ls.del(PKEY + id);
  }
  render(); openItem(id); toast('Saved');
}

/* ---------- Confirm dialog + toast ---------- */
const askEl = $('#ask'); let askFn = null;
function ask(msg, okText, fn) {
  $('#askmsg').textContent = msg; $('#askok').textContent = okText; askFn = fn;
  askEl.hidden = false; $('#askno').focus();
}
$('#askok').addEventListener('click', () => { askEl.hidden = true; const f = askFn; askFn = null; if (f) f(); });
$('#askno').addEventListener('click', () => { askEl.hidden = true; askFn = null; });
let tt;
function toast(m) { const t = $('#toast'); t.textContent = m; t.classList.add('on'); clearTimeout(tt); tt = setTimeout(() => t.classList.remove('on'), 2200); }

/* ---------- Events ---------- */
$('#tabs').innerHTML = CATS.map(c => `<a class="tab" href="#${c.id}" data-tab="${c.id}"><span class="pill">${ic(c.icon)}</span><span>${c.short}</span></a>`).join('');

document.addEventListener('click', e => {
  if (e.target === sheetEl) { closeSheet(); return; }
  const t = e.target.closest('[data-tab],[data-open],[data-add],[data-edit],[data-del],[data-reset],[data-hide],[data-restore],[data-close],[data-rm],[data-addrow],[data-hint],[data-kcal],#prm');
  if (!t) return;
  const d = t.dataset;
  if (d.tab) {
    e.preventDefault();
    q = ''; qi.value = ''; qx.hidden = true;
    if (location.hash !== '#' + d.tab) location.hash = d.tab; else render();
    window.scrollTo(0, 0);
  }
  else if (d.open) openItem(d.open);
  else if (d.add) openEditor(null, d.add === 'guide' || CATS.some(c => c.id === d.add) ? d.add : cur, d.name ? q : '');
  else if (d.edit) openEditor(d.edit);
  else if (d.del) ask('Delete this meal? This can’t be undone.', 'Delete', () => {
    store.added = store.added.filter(a => a.id !== d.del); ls.del(PKEY + d.del); persist(); closeSheet(); render(); toast('Deleted');
  });
  else if (d.reset) ask('Reset this meal to its original portions?', 'Reset', () => {
    delete store.edits[d.reset]; persist(); render(); openItem(d.reset); toast('Back to original');
  });
  else if (d.hide) { store.hidden.push(d.hide); persist(); closeSheet(); render(); toast('Hidden — restore it at the bottom of the list'); }
  else if (d.restore) {
    store.hidden = store.hidden.filter(h => { const x = DEFAULTS.find(y => y.id === h); return !x || x.cat !== d.restore; });
    persist(); render();
  }
  else if (d.close !== undefined) closeSheet();
  else if (d.rm !== undefined) {
    const rows = $('#rows'); t.closest('.row').remove();
    if (!rows.children.length) rows.insertAdjacentHTML('beforeend', row(['', '']));
  }
  else if (d.addrow !== undefined) {
    $('#rows').insertAdjacentHTML('beforeend', row(['', '']));
    const ins = $('#rows').querySelectorAll('.row:last-child input'); ins[0].focus();
  }
  else if (d.kcal !== undefined) { showK = !showK; ls.set('mfg-kcal', showK ? '1' : '0'); render(); }
  else if (d.hint !== undefined) { ls.set('mfg-hint', '1'); render(); }
  else if (t.id === 'prm') { pend = ''; $('#pv').innerHTML = ic(editing.icon); t.hidden = true; }
});

document.addEventListener('change', async e => {
  if (e.target.id !== 'pf' || !e.target.files || !e.target.files[0]) return;
  try {
    pend = await shrink(e.target.files[0]);
    $('#pv').innerHTML = `<img src="${pend}" alt="">`; $('#prm').hidden = false;
  } catch (err) { toast('Couldn’t read that photo'); }
  e.target.value = '';
});
document.addEventListener('submit', e => { if (e.target.id === 'ed') { e.preventDefault(); saveForm(e.target); } });
document.addEventListener('keydown', e => {
  if (e.key !== 'Escape') return;
  if (!askEl.hidden) { askEl.hidden = true; askFn = null; } else if (!sheetEl.hidden) closeSheet();
});

qi.addEventListener('input', () => { q = qi.value.trim(); qx.hidden = !qi.value; render(); });
qi.addEventListener('keydown', e => { if (e.key === 'Enter') qi.blur(); });
qx.addEventListener('click', () => { qi.value = ''; q = ''; qx.hidden = true; render(); qi.focus(); });
window.addEventListener('hashchange', route);
route();

/* ---------- Offline: service worker ---------- */
if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
  try {
    const had = !!navigator.serviceWorker.controller;
    let reloaded = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (had && !reloaded) { reloaded = true; location.reload(); } // a newer version just arrived
    });
    navigator.serviceWorker.register('sw.js').then(reg => {
      document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') reg.update().catch(() => {}); });
    }).catch(() => {});
  } catch (e) {}
}
}
