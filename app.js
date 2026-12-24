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
let store = { edits: {}, added: [], hidden: [], choice: {} };
try {
  const s = JSON.parse(ls.get(KEY));
  if (s && typeof s === 'object') store = { edits: s.edits || {}, added: s.added || [], hidden: s.hidden || [], choice: s.choice || {} };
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
const TABS = [{ id: 'today', label: 'Today', short: 'Today', icon: 'cal' }, ...CATS];
const SLOTS = ['breakfast', 'lunch', 'dinner', 'snacks'];
let cur = 'today', q = '';
let showK = ls.get('mfg-kcal') !== '0';
/* Meal choices (egg cooking, bread type). lo/hi = calories added to the meal's base estimate. */
const CHOICES = {
  eggs: { q: 'How are the eggs cooked?', note: 'Sunny-side up: the eggs soak up only a little of the 20 g oil if you leave the rest in the pan.', opts: [
    { id: 'boiled', label: 'Boiled', dd: 'Boiled · no extra', lo: 0, hi: 0 },
    { id: 'scrambled', label: 'Scrambled, no oil', short: 'Scrambled', dd: 'Scrambled · +0–10', lo: 0, hi: 10 },
    { id: 'omelette', label: 'Omelette, no oil', short: 'Omelette', dd: 'Omelette · +0–10', lo: 0, hi: 10 },
    { id: 'splash', label: 'Splash of oil (about 1 tsp)', short: 'Splash of oil', dd: 'Splash of oil · +40–45', lo: 40, hi: 45 },
    { id: 'sunny', label: 'Sunny-side up in ~20 g oil, oil removed', short: 'Sunny-side up', dd: 'Sunny-side · +20–50', lo: 20, hi: 50 }] },
  mayo: { q: 'How much mayonnaise?', note: 'Heinz Incredibly Light: 199 kcal per 100 g, so 15 g (1 tbsp) is about 30 kcal.', re: /mayo|مايونيز/i, opts: [
    { dd: 'No mayo', id: 'none', label: 'No mayo', short: 'No mayo', tag: 'no extra', row: ['Light mayonnaise (Heinz)', '0 g'], lo: 0, hi: 0 },
    { dd: '1 tsp (5 g) · 10', id: 'tsp', label: '1 tsp (5 g)', short: '1 tsp mayo', tag: '≈ 10 kcal', row: ['Light mayonnaise (Heinz)', '5 g'], lo: 10, hi: 10 },
    { dd: '1 tbsp (15 g) · 30', id: 'tbsp', label: '1 tbsp (15 g) — usual', short: '1 tbsp mayo', tag: '≈ 30 kcal', row: ['Light mayonnaise (Heinz)', '15 g'], lo: 30, hi: 30 },
    { dd: '2 tbsp (30 g) · 60', id: 'two', label: '2 tbsp (30 g)', short: '2 tbsp mayo', tag: '≈ 60 kcal', row: ['Light mayonnaise (Heinz)', '30 g'], lo: 60, hi: 60 }] },
  cheese: { q: 'Add جبنة شركسية?', note: 'Circassian cheese is about 270–280 kcal per 100 g.', re: /cheese|جبن/i, opts: [
    { id: 'none', label: 'No cheese', dd: 'No cheese', row: ['جبنة شركسية', '0 g'], lo: 0, hi: 0 },
    { id: 'slice', label: '1 slice (20 g)', dd: '1 slice · 55', row: ['جبنة شركسية', '20 g'], lo: 55, hi: 55 },
    { id: 'two', label: '2 slices (40–50 g)', dd: '2 slices · 110–140', row: ['جبنة شركسية', '40–50 g'], lo: 110, hi: 140 }] },
  bread: { q: 'Which bread?', re: /bread|toast|خبز|توست/i, note: 'Meals assume about 160 kcal of bread; the choice adjusts from there.', opts: [
    { dd: 'Arabic bread · 160–170', id: 'arabic', label: 'Arabic bread', tag: '60 g · ≈ 160–170 kcal', row: ['Arabic bread', '60 g'], lo: 0, hi: 10 },
    { dd: 'Toast · 130–160', id: 'toast', label: 'Toast', tag: '2 slices · ≈ 130–160 kcal', row: ['Toast', '2 slices'], lo: -30, hi: 0 }] }
};
const KINDS = ['eggs', 'bread', 'mayo', 'cheese'];
const ckey = (i, k) => k === 'eggs' ? i.id : i.id + '|' + k;
const defOf = (i, k) => typeof i[k] === 'string' ? i[k] : null;
const pick = (i, k) => { const os = CHOICES[k].opts, v = store.choice[ckey(i, k)] || defOf(i, k); return os.find(o => o.id === v) || os[0]; };
const kindsOf = i => KINDS.filter(k => i[k]);
function kOf(i) {
  const r = parseK(i.kcal);
  if (!r) return r;
  return kindsOf(i).reduce((s, k) => { const o = pick(i, k); return [Math.max(0, s[0] + o.lo), Math.max(0, s[1] + o.hi)]; }, r);
}
const kText = i => kindsOf(i).length && parseK(i.kcal) ? rng(...kOf(i)) : (i.kcal || '');
const chosenTags = i => kindsOf(i).map(k => { const o = pick(i, k); return o.id === (defOf(i, k) || CHOICES[k].opts[0].id) ? '' : (o.short || o.label); }).filter(Boolean);
const choiceName = i => { const p = kindsOf(i).map(k => pick(i, k).short || pick(i, k).label); return p.length ? `${i.name} · ${p.join(', ')}` : i.name; };
const rowIdx = (rows, k) => rows.findIndex(x => !/^(—|-|or\b)/i.test(x[0]) && CHOICES[k].re.test(x[0]));
function rowsFor(i, ch) {
  const rows = (i.portions || []).map(x => [...x]);
  kindsOf(i).filter(k => CHOICES[k].re).forEach(k => {
    const o = CHOICES[k].opts.find(x => x.id === (ch && ch[k])) || CHOICES[k].opts[0], n = rowIdx(rows, k);
    if (n > -1) { if (o.id === 'none') rows.splice(n, 1); else rows[n] = [...o.row]; }
    else if (o.id !== 'none') rows.push([...o.row]);
  });
  return rows;
}
const plateRows = i => { const ch = {}; kindsOf(i).forEach(k => { ch[k] = pick(i, k).id; }); return rowsFor(i, ch); };
const kc = i => showK && i.kcal ? `<span class="kc">≈ ${esc(kText(i))} kcal${chosenTags(i).map(t => ` · ${esc(t)}`).join('')}</span>` : '';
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
  return hint() + hero(c) + `<ul class="guide">${list.map(i => `<li><button class="card" type="button" data-open="${esc(i.id)}">${thumb(i)}<span class="txt"><span class="nm" dir="auto">${esc(i.name)}</span>${i.summary ? `<span class="alt" dir="auto">${esc(i.summary)}</span>` : ''}${kc(i)}</span><span class="amt" dir="auto">${esc((plateRows(i)[0] || [])[1] || '')}</span></button></li>`).join('')}</ul>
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
  view.innerHTML = q ? viewSearch() : cur === 'today' ? viewToday() : cur === 'guide' ? viewGuide(c) : viewCat(c);
  document.querySelectorAll('.tab').forEach(t => {
    const on = t.dataset.tab === cur && !q;
    t.classList.toggle('on', on);
    if (on) t.setAttribute('aria-current', 'page'); else t.removeAttribute('aria-current');
  });
}
function route() {
  const h = location.hash.slice(1);
  cur = TABS.some(c => c.id === h) ? h : 'today';
  render();
}

/* ---------- Daily tracker ---------- */
const LKEY = 'mfg-log-v1';
let log = {};
try { const l = JSON.parse(ls.get(LKEY)); if (l && typeof l === 'object') log = l; } catch (e) {}
const saveLog = () => { if (!ls.set(LKEY, JSON.stringify(log))) toast('Couldn’t save on this device'); };
const dkey = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const today = () => dkey(new Date());
const fromKey = k => { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d); };
const shift = (k, n) => { const d = fromKey(k); d.setDate(d.getDate() + n); return dkey(d); };
let day = today();
function parseK(s) {
  const m = String(s || '').replace(/,/g, '').match(/(\d+)(?:\s*[–-]\s*(\d+))?/);
  return m ? [+m[1], m[2] ? +m[2] : +m[1]] : null;
}
const fmt = n => Math.round(n).toLocaleString('en-US');
const rng = (lo, hi) => Math.round(lo) === Math.round(hi) ? fmt(lo) : `${fmt(lo)}–${fmt(hi)}`;
const qtyTxt = x => { const w = Math.floor(x), h = x - w >= 0.5; return (w ? w : '') + (h ? '½' : '') || '0'; };
function total(list) {
  let lo = 0, hi = 0, miss = 0;
  list.forEach(e => { if (e.lo == null) { miss++; return; } lo += e.lo * e.qty; hi += e.hi * e.qty; });
  return { lo, hi, miss, n: list.length };
}
const slotFor = i => i.cat !== 'guide' ? i.cat : (h => h < 11 ? 'breakfast' : h < 16 ? 'lunch' : h < 21 ? 'dinner' : 'snacks')(new Date().getHours());
function addLog(k, entry) {
  (log[k] || (log[k] = [])).push({ uid: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), qty: 1, ...entry });
  saveLog();
}
function logItem(i, slot, k) {
  const r = kOf(i);
  const name = choiceName(i);
  addLog(k, { item: i.id, name, kcal: kText(i), lo: r ? r[0] : null, hi: r ? r[1] : null, slot });
  const lbl = k === today() ? 'today' : fromKey(k).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
  toast(`Added to ${lbl}${r ? ` · ≈ ${rng(r[0], r[1])} kcal` : ''}`);
}
/* ---------- Targets, weekly balance and cycle (all saved on this phone) ---------- */
const SKEY = 'mfg-settings-v1';
let S = { target: 1600, floor: 1350, weekStart: 6, cycleOn: false, cycleLen: 28, flex: 100, starts: [] };
try { const s = JSON.parse(ls.get(SKEY)); if (s && typeof s === 'object') S = { ...S, ...s }; } catch (e) {}
const saveS = () => { if (!ls.set(SKEY, JSON.stringify(S))) toast('Couldn’t save on this device'); };
const diffDays = (a, b) => Math.round((fromKey(b) - fromKey(a)) / 864e5);
const weekStartKey = k => shift(k, -((fromKey(k).getDay() - S.weekStart + 7) % 7));
const midOf = k => { const t = total(log[k] || []); return t.n ? (t.lo + t.hi) / 2 : null; };
function cycleLen() {
  const st = [...S.starts].sort(), gaps = [];
  for (let n = 1; n < st.length; n++) { const g = diffDays(st[n - 1], st[n]); if (g >= 21 && g <= 40) gaps.push(g); }
  const recent = gaps.slice(-3);
  return recent.length ? Math.round(recent.reduce((x, y) => x + y, 0) / recent.length) : S.cycleLen;
}
function cycleInfo(k) {
  if (!S.cycleOn || !S.starts.length) return null;
  const st = [...S.starts].sort().filter(x => x <= k);
  if (!st.length) return null;
  const len = cycleLen(), dayN = diffDays(st[st.length - 1], k) + 1;
  const toNext = len - dayN + 1;
  const phase = dayN <= 5 ? 'period' : dayN >= len - 6 && dayN <= len ? 'pre' : Math.abs(dayN - (len - 14)) <= 1 ? 'ovulation' : dayN < len - 14 ? 'follicular' : dayN <= len ? 'luteal' : 'late';
  return { dayN, len, toNext, phase, flex: phase === 'pre' };
}
const baseOf = k => { const c = cycleInfo(k); return S.target + (c && c.flex ? S.flex : 0); };
function plan(k) {
  const ws = weekStartKey(k), days = Array.from({ length: 7 }, (_, n) => shift(ws, n)), idx = days.indexOf(k);
  const budget = days.reduce((s, d) => s + baseOf(d), 0);
  let bal = 0; days.slice(0, idx).forEach(d => { const m = midOf(d); if (m != null) bal += baseOf(d) - m; });
  const base = baseOf(k), raw = base + bal / (7 - idx);
  const tgt = Math.round(Math.min(base + 300, Math.max(S.floor, raw)) / 10) * 10;
  const eatenWeek = days.slice(0, idx + 1).reduce((s, d) => s + (midOf(d) || 0), 0);
  return { days, tgt, base, budget, eatenWeek, bal, floored: raw < S.floor, capped: raw > base + 300 };
}
const PHASE = {
  period: 'Period days', follicular: 'After your period', ovulation: 'Around ovulation',
  luteal: 'Second half of your cycle', pre: 'The week before your period', late: 'Period may be due'
};
function cycleRow(k) {
  if (!S.cycleOn) return `<div class="cyc"><p>Track your cycle to get a little extra flex in the week before your period.</p><button class="btn soft sm" type="button" data-settings>Set up</button></div>`;
  const c = cycleInfo(k), logged = S.starts.includes(k);
  const txt = !c ? 'Tap “Period started” on day 1 of your next period.'
    : `<b>Cycle day ${c.dayN}</b> · ${PHASE[c.phase]}${c.toNext > 0 ? ` · next period in about ${c.toNext} day${c.toNext > 1 ? 's' : ''}` : ''}${c.flex ? `<br>Appetite may be higher now — your target includes +${S.flex} kcal.` : ''}`;
  return `<div class="cyc"><p>${txt}</p><button class="btn ${logged ? 'ghost' : 'soft'} sm" type="button" data-period="${k}">${logged ? 'Undo period start' : 'Period started'}</button></div>`;
}
function openSettings() {
  const st = [...S.starts].sort().reverse();
  sheet(`<form id="st" class="ed" novalidate><h2>Targets & cycle</h2>
  <label>Daily target (kcal)<input name="target" type="number" inputmode="numeric" min="1000" max="4000" step="10" value="${S.target}"></label>
  <label>Never suggest below (kcal)<input name="floor" type="number" inputmode="numeric" min="1000" max="3000" step="10" value="${S.floor}"></label>
  <label>Week starts on<select name="weekStart">${[[6, 'Saturday'], [0, 'Sunday'], [1, 'Monday']].map(([v, l]) => `<option value="${v}"${S.weekStart === v ? ' selected' : ''}>${l}</option>`).join('')}</select></label>
  <label class="chk"><input type="checkbox" name="cycleOn"${S.cycleOn ? ' checked' : ''}> Track my cycle</label>
  <label>Usual cycle length (days) <small>(learned from your dates once you log two)</small><input name="cycleLen" type="number" inputmode="numeric" min="21" max="40" value="${S.cycleLen}"></label>
  <label>Extra in the week before your period<select name="flex">${[0, 100, 150, 200].map(v => `<option value="${v}"${S.flex === v ? ' selected' : ''}>${v ? `+${v} kcal a day` : 'None'}</option>`).join('')}</select></label>
  ${st.length ? `<fieldset><legend>Period start dates</legend><ul class="dates">${st.map(x => `<li><span>${fromKey(x).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })}</span><button type="button" class="x" data-pdel="${x}" aria-label="Remove this date">×</button></li>`).join('')}</ul></fieldset>` : ''}
  <p class="fine left">Weekly balance: if one day runs high, the extra is spread over the rest of the week — never below your floor, and never more than 300 kcal above your normal target.</p>
  <div class="acts"><button class="btn pri" type="submit">Save</button><button class="btn ghost" type="button" data-close>Cancel</button></div></form>`);
}

function viewToday() {
  const k = day, isToday = k === today(), list = log[k] || [], t = total(list), d = fromKey(k);
  const name = isToday ? 'Today' : k === shift(today(), -1) ? 'Yesterday' : d.toLocaleDateString('en-GB', { weekday: 'long' });
  const P = plan(k), days = P.days;
  const mids = days.map(x => midOf(x) || 0);
  const max = Math.max(1, ...mids, ...days.map(baseOf));
  const eaten = t.n ? (t.lo + t.hi) / 2 : 0, left = P.tgt - eaten, pct = Math.min(100, Math.round(eaten / P.tgt * 100));
  const wpct = Math.min(100, Math.round(P.eatenWeek / P.budget * 100));
  const note = P.floored ? `Earlier days ran high — today’s target stays at your ${fmt(S.floor)} floor and the rest is spread over the week.`
    : P.capped ? 'You’ve eaten less than planned this week — a little extra is fine today.'
    : P.bal < -50 ? `Spreading earlier extra over the rest of the week: about ${fmt(-P.bal / (7 - days.indexOf(k)))} less a day.`
    : P.bal > 50 ? `You have about ${fmt(P.bal / (7 - days.indexOf(k)))} kcal a day to spare this week.` : '';
  const ent = e => `<li class="ent"><button type="button" class="et" data-entry="${esc(e.uid)}" aria-label="Adjust ${esc(e.name)}"><span class="nm" dir="auto">${esc(e.name)}</span><span class="kc">${e.lo != null ? `≈ ${rng(e.lo * e.qty, e.hi * e.qty)} kcal` : 'No calories set'}${e.qty !== 1 ? ` · ${qtyTxt(e.qty)} portions` : ''}${e.adj ? ' · adjusted' : ''} · <u>edit</u></span></button>
    <div class="qty"><button type="button" data-q="-1" data-u="${esc(e.uid)}" aria-label="Less">−</button><span>${qtyTxt(e.qty)}</span><button type="button" data-q="1" data-u="${esc(e.uid)}" aria-label="More">+</button></div></li>`;
  return hint() + `<section class="day"><button class="nav" type="button" data-day="-1" aria-label="Previous day">‹</button>
  <div><p class="ar">${d.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' })}</p><h2>${name}</h2></div>
  <button class="nav" type="button" data-day="1" aria-label="Next day"${isToday ? ' disabled' : ''}>›</button></section>
  <section class="tot"><div class="toth"><p>Approximately eaten</p><button class="gear" type="button" data-settings aria-label="Targets and cycle settings">Targets & cycle</button></div>
  <b>≈ ${t.n ? rng(t.lo, t.hi) : '0'} kcal</b>
  <p class="sm">${t.n ? `${t.n} item${t.n > 1 ? 's' : ''}${t.miss ? ` · ${t.miss} without calories` : ''}` : 'Tap “Add” below or “I ate this” on any meal.'}</p>
  <div class="goal"><div class="gl"><span>Target ${isToday ? 'today' : 'this day'} ≈ <b>${fmt(P.tgt)}</b></span><span>${left >= 0 ? `≈ ${fmt(left)} left` : `≈ ${fmt(-left)} over`}</span></div>
  <div class="bar"><i style="width:${pct}%"${left < 0 ? ' class="over"' : ''}></i></div>
  <div class="gl"><span>This week ≈ ${fmt(P.eatenWeek)} of ${fmt(P.budget)}</span><span>${Math.round(P.eatenWeek / P.budget * 100)}%</span></div>
  <div class="bar wk"><i style="width:${wpct}%"></i></div>
  ${note ? `<p class="sm gnote">${note}</p>` : ''}</div>
  <div class="week">${days.map((x, n) => { const c = cycleInfo(x), fut = x > today(); return `<button type="button" class="wd${x === k ? ' on' : ''}${mids[n] > baseOf(x) * 1.1 ? ' hi' : ''}" data-goto="${x}"${fut ? ' disabled' : ''} aria-label="${fromKey(x).toLocaleDateString('en-GB', { weekday: 'long' })}${mids[n] ? `, about ${fmt(mids[n])} kcal` : ''}"><i style="height:${Math.max(6, Math.round(mids[n] / max * 64))}px"></i>${fromKey(x).toLocaleDateString('en-GB', { weekday: 'narrow' })}${c && (c.phase === 'period' || c.flex) ? `<em class="${c.phase === 'period' ? 'pd' : 'fx'}"></em>` : '<em></em>'}</button>`; }).join('')}</div>
  ${cycleRow(k)}</section>` +
  SLOTS.map(s => {
    const c = catOf(s), es = list.filter(e => e.slot === s), st = total(es);
    return `<section class="slot"><div class="sh"><h3>${c.label}</h3><span>${es.length && st.hi ? `≈ ${rng(st.lo, st.hi)} kcal` : ''}</span></div>
    ${es.length ? `<ul class="ents">${es.map(ent).join('')}</ul>` : ''}
    <button class="add sm2" type="button" data-pick="${s}">${ic('plus')}Add to ${c.label.toLowerCase()}</button></section>`;
  }).join('') +
  `<button class="link" type="button" data-quick>Something else? Quick add with your own calories</button>
  <p class="fine">Calories are approximate guides, not exact counts.</p>`;
}
function pickList(slot, term) {
  const t = norm(term);
  const items = all().filter(i => !t || norm([i.name, i.alt, i.summary].join(' ')).includes(t));
  const mine = items.filter(i => i.cat === slot), rest = items.filter(i => i.cat !== slot);
  const row = i => `<li><button class="card" type="button" data-log="${esc(i.id)}" data-slot="${slot}">${thumb(i)}<span class="txt"><span class="nm" dir="auto">${esc(i.name)}</span>${i.alt ? `<span class="alt" dir="auto">${esc(i.alt)}</span>` : ''}${i.kcal ? `<span class="kc">≈ ${esc(kText(i))} kcal</span>` : ''}</span>${ic('plus', 'i chev')}</button></li>`;
  return (mine.length ? `<ul class="cards">${mine.map(row).join('')}</ul>` : '') +
    (rest.length ? `<h3>Other foods</h3><ul class="cards">${rest.map(row).join('')}</ul>` : '') +
    (!items.length ? '<p class="empty">Nothing found — try Quick add.</p>' : '');
}
function openPicker(slot) {
  const c = catOf(slot);
  sheet(`<h2>Add to ${c.label.toLowerCase()}</h2><p class="alt">${day === today() ? 'Today' : fromKey(day).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'short' })}</p>
  <label class="search pk">${ic('search')}<input id="pq" type="search" placeholder="Search…" autocomplete="off" data-slot="${slot}" aria-label="Search foods"></label>
  <div id="plist">${pickList(slot, '')}</div>
  <button class="link" type="button" data-quick="${slot}">Not here? Quick add</button>`);
}
function openQuick(slot, e) {
  sheet(`<form id="qa" class="ed" novalidate data-uid="${e ? esc(e.uid) : ''}"><h2>${e ? 'Edit entry' : 'Quick add'}</h2>
  <label>What did you eat?<input name="name" dir="auto" maxlength="80" autocomplete="off" value="${e ? esc(e.name) : ''}"></label>
  <label>Approx. calories <small>(e.g. 400 or 350–450)</small><input name="kcal" maxlength="40" inputmode="text" autocomplete="off" value="${e ? esc(e.kcal || '') : ''}"></label>
  <label>Meal<select name="slot">${SLOTS.map(s => `<option value="${s}"${s === (e ? e.slot : (slot || slotFor({ cat: 'guide' }))) ? ' selected' : ''}>${catOf(s).label}</option>`).join('')}</select></label>
  <div class="acts"><button class="btn pri" type="submit">${e ? 'Save' : 'Add'}</button>${e ? `<button class="btn ghost" type="button" data-ldel="${esc(e.uid)}">Remove</button>` : `<button class="btn ghost" type="button" data-close>Cancel</button>`}</div></form>`);
}

/* ---------- Log sheet: adjust ingredients for one entry ---------- */
let L = null;
const fmtNum = x => { const r = Math.round(x * 10) / 10, w = Math.floor(r); return Math.abs(r - w - 0.5) < 0.01 ? (w ? w : '') + '½' : String(r); };
const mid = x => { const p = x.split(/\s*[–-]\s*/).map(Number); return p.length > 1 ? (p[0] + p[1]) / 2 : p[0]; };
function stepAmt(s, dir, ref) {
  const str = String(s || '').replace(/(\d)\s*½/g, '$1.5').replace(/½/g, '0.5');
  const m = str.match(/(\d+(?:\.\d+)?)(?:\s*[–-]\s*(\d+(?:\.\d+)?))?/);
  if (!m) return null;
  const lead = +m[1], hi = m[2] != null ? +m[2] : null, rest = str.slice(m.index + m[0].length);
  const grams = /^\s*(g|ml)\b/.test(rest);
  const cur = hi != null ? (lead + hi) / 2 : lead;
  const step = grams ? (cur >= 40 ? 10 : 5) : /^\s*(tbsp|tsp|cups?|ladles?)\b/.test(rest) ? 0.5 : 1;
  const nv = Math.max(0, Math.round((cur + dir * step) / step) * step);
  // Scale the amount in brackets, e.g. "1 bowl (about 250 g)", from the meal's original row so it never gets lost at 0.
  const NUM = /\d+(?:\.\d+)?(?:\s*[–-]\s*\d+(?:\.\d+)?)?/;
  let perUnit = null;
  const r = String(ref || '').replace(/(\d)\s*½/g, '$1.5').replace(/½/g, '0.5'), rm = r.match(NUM), rp = r.match(/\(([^)]*)\)/);
  if (rm && rp && rp[1].match(NUM) && mid(rm[0]) > 0) perUnit = mid(rp[1].match(NUM)[0]) / mid(rm[0]);
  else { const sp = rest.match(/\(([^)]*)\)/); if (sp && sp[1].match(NUM) && cur > 0) perUnit = mid(sp[1].match(NUM)[0]) / cur; }
  const tail = perUnit == null ? rest : rest.replace(/\(([^)]*)\)/, (all, inner) => '(' + inner.replace(NUM, () => String(Math.round(nv * perUnit))) + ')');
  const noun = tail.replace(/^(\s*(?:small |medium |large )?)(bowl|biscuit|slice|piece|bar|roll|shot|cup|ladle|can|plate|egg|handful)(s?)\b/i, (all, pre, w) => pre + w + (nv > 1 ? 's' : ''));
  return str.slice(0, m.index) + fmtNum(nv) + noun;
}
const optOf = (k, id) => CHOICES[k].opts.find(o => o.id === id) || CHOICES[k].opts[0];
function lKcal() {
  const i = L.item, r = parseK(i.kcal), now = est(L.rows);
  if (!r) return now.any ? [Math.round(now.lo), Math.round(now.hi)] : null;
  let lo = r[0], hi = r[1];
  kindsOf(i).forEach(k => { const o = optOf(k, L.choices[k]); lo += o.lo; hi += o.hi; });
  const base = est(rowsFor(i, L.choices)), dl = now.lo - base.lo, dh = now.hi - base.hi;
  if (Math.abs(dl) < 1 && Math.abs(dh) < 1) return [Math.max(0, lo), Math.max(0, hi)];
  const r5 = x => Math.max(0, Math.round(x / 5) * 5);
  return [r5(lo + dl), r5(hi + dh)];
}
function lName() {
  const i = L.item, p = kindsOf(i).map(k => { const o = optOf(k, L.choices[k]); return o.short || o.label; });
  return p.length ? `${i.name} · ${p.join(', ')}` : i.name;
}
function lUpdate(which) {
  const k = lKcal(), el = $('#lk');
  if (el) el.innerHTML = k ? `≈ ${rng(k[0], k[1])} kcal <small>approximate</small>` : 'No calories set';
  if (which === 'rows') $('#lrows').innerHTML = L.rows.map(lrow).join('');
  if (which === 'ch') $('#lch').innerHTML = lChoices();
}
const lrow = (r, n) => {
  const can = stepAmt(r[1], 1) != null;
  return `<li class="lr"><span class="ll" dir="auto">${esc(r[0])}</span><div class="lc">${can ? `<button type="button" data-ls="-1" data-n="${n}" aria-label="Less ${esc(r[0])}">−</button>` : ''}<input value="${esc(r[1])}" data-li="${n}" dir="auto" aria-label="Amount of ${esc(r[0])}" autocomplete="off">${can ? `<button type="button" data-ls="1" data-n="${n}" aria-label="More ${esc(r[0])}">+</button>` : ''}</div></li>`;
};
const SHORTQ = { eggs: 'Eggs', bread: 'Bread', mayo: 'Mayo', cheese: 'Cheese' };
const optParts = o => { const p = (o.dd || `${o.short || o.label} · ${o.hi ? `+${rng(o.lo, o.hi)}` : 'no extra'}`).split(' · '); return [p[0], (p[1] || '').replace(/ kcal$/, '')]; };
const optText = o => optParts(o)[0];
const choiceSelects = (kinds, curOf, attr) => kinds.length ? `<div class="chs">${kinds.map(k => { const cur = optOf(k, curOf(k)), kc = optParts(cur)[1]; return `<label class="chsel"><span>${SHORTQ[k]}</span><select ${attr}="${k}" aria-label="${CHOICES[k].q}">${CHOICES[k].opts.map(o => `<option value="${o.id}"${o.id === cur.id ? ' selected' : ''}>${optText(o)}</option>`).join('')}</select><em class="chk-kc">${kc === 'no extra' ? 'no extra' : `${kc} kcal`}</em></label>`; }).join('')}</div>` : '';
const lChoices = () => choiceSelects(kindsOf(L.item), k => L.choices[k], 'data-lchs');
function openLog(itemId, slot, k, entry) {
  const i = byId(itemId);
  if (!i) { if (entry) openQuick(entry.slot, entry); return; }
  const choices = {};
  kindsOf(i).forEach(x => { choices[x] = (entry && entry.choices && entry.choices[x]) || pick(i, x).id; });
  L = { item: i, slot, day: k, choices, ref: rowsFor(i, choices), rows: entry && entry.rows ? entry.rows.map(r => [...r]) : rowsFor(i, choices), uid: entry ? entry.uid : null };
  const when = k === today() ? 'Today' : fromKey(k).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'short' });
  sheet(`<p class="kicker">${entry ? 'Edit entry' : 'Add'} · ${when}</p>
  <h2 dir="auto">${esc(i.name)}</h2>${i.alt ? `<p class="alt" dir="auto">${esc(i.alt)}</p>` : ''}
  <p class="kcal big" id="lk"></p>
  <div id="lch">${lChoices()}</div>
  <h3>What you ate</h3><p class="fine left">Adjust any amount for this time only — your saved meal stays the same.</p>
  <ul class="lrows" id="lrows">${L.rows.map(lrow).join('')}</ul>
  <label class="lslot">Meal<select id="lslot">${SLOTS.map(s => `<option value="${s}"${s === slot ? ' selected' : ''}>${catOf(s).label}</option>`).join('')}</select></label>
  <div class="acts"><button class="btn pri full" type="button" data-lsave>${entry ? 'Save changes' : `${ic('plus')}Add to ${when === 'Today' ? 'today' : when}`}</button>
  ${entry ? `<button class="btn ghost" type="button" data-ldel="${esc(entry.uid)}">Remove</button>` : ''}<button class="btn ghost" type="button" data-close>Cancel</button></div>`);
  lUpdate();
}
function lSave() {
  const i = L.item, k = lKcal();
  const adj = JSON.stringify(L.rows) !== JSON.stringify(rowsFor(i, L.choices));
  const data = { item: i.id, name: lName(), kcal: k ? rng(k[0], k[1]) : '', lo: k ? k[0] : null, hi: k ? k[1] : null, slot: L.slot, choices: { ...L.choices }, rows: L.rows, adj };
  if (L.uid) { const e = (log[L.day] || []).find(x => x.uid === L.uid); if (e) Object.assign(e, data); saveLog(); }
  else addLog(L.day, data);
  kindsOf(i).forEach(x => { store.choice[ckey(i, x)] = L.choices[x]; }); persist();
  const when = L.day === today() ? 'today' : fromKey(L.day).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
  closeSheet(); render(); toast(L.uid ? 'Saved' : `Added to ${when}${k ? ` · ≈ ${rng(k[0], k[1])} kcal` : ''}`);
}

/* ---------- Calories from ingredient amounts (approximate) ---------- */
const NUTR = [
  [/makdous|maqdous|مكدوس/, { count: 100, piece: 100 }],
  [/peanut|فول سوداني/, { g: 6, tbsp: 95, tsp: 32 }],
  [/olive oil|oil|زيت/, { g: 9, tbsp: 120, tsp: 40, ml: 8 }],
  [/ghee|butter|سمن|زبدة/, { g: 9, tbsp: 115, tsp: 38 }],
  [/pesto|بيستو/, { g: 3.66, tbsp: 55, tsp: 18 }], // her jar: 366 kcal / 100 g
  [/soup|شوربة/, { count: 290, bowl: 290 }],
  [/lasagn|لازانيا/, { g: 1.9 }],
  [/hummus|حمص/, { g: 1.7, tbsp: 27 }],
  [/labneh|لبنة/, { g: 1.7, tbsp: 50 }],
  [/jameed|جميد/, { ml: 1.3, g: 1.3 }],
  [/cheese|جبن/, { g: 2.8, slice: 60 }],
  [/mayo|مايونيز/, { g: 2, ml: 2, tsp: 10, tbsp: 30 }], // her Heinz light mayo: 199 kcal / 100 g
  [/nut|almond|pine|مكسرات|لوز|صنوبر/, { g: 6, tbsp: 50 }],
  [/chips|crisps|شيبس/, { g: 5.4 }],
  [/wafer|ويفر/, { g: 5.23, count: 68 }],
  [/biscuit|بسكويت/, { g: 4.2 }],
  [/chocolate|شوكولا/, { g: 5.4, count: 35 }],
  [/egg(?!plant)|بيض/, { count: 75 }],
  [/coffee|espresso|قهوة/, { count: 3, shot: 3, tsp: 4 }],
  [/milk|حليب/, { ml: 0.52, g: 0.52, cup: 125 }], // her low-fat milk: 52 kcal / 100 ml
  [/yogh?urt|لبن|زبادي/, { g: 0.65, cup: 100, count: 100 }],
  [/tuna|تونا/, { g: 1.1, count: 100 }],
  [/fish|salmon|سمك/, { g: 1.5 }],
  [/kofta|كفتة|minced|مفروم/, { g: 2.5 }],
  [/(meat|lamb|لحم).*(chicken|دجاج)|(chicken|دجاج).*(meat|lamb|لحم)/, { g: 2.0 }],
  [/lamb|meat|beef|لحم/, { g: 2.3 }],
  [/chicken|دجاج/, { g: 1.75 }],
  [/peas|بازيلا/, { count: 180, bowl: 180, g: 0.7 }],
  [/stew|يخنة/, { count: 120, bowl: 120, g: 0.5 }],
  [/rice|رز/, { g: 1.3, cup: 200 }],
  [/potato|بطاط/, { g: 0.9 }],
  [/stuffed|zucchini|كوسا|محشي/, { count: 90, piece: 90 }],
  [/vine|ورق/, { count: 35, roll: 35 }],
  [/eggplant|cauliflower|باذنجان|زهرة/, { g: 1.1, plate: 220 }],
  [/toast|توست/, { slice: 80, count: 80, g: 2.7 }],
  [/bread|خبز|شراك|shrak/, { g: 2.7, slice: 80, count: 160 }],
  [/sugar-free|sugar free|دايت/, { g: 0.33, ml: 0.33, tbsp: 5, tsp: 2 }], // her syrup: 10 kcal / 30 ml
  [/sugar|syrup|honey|سكر|عسل/, { tsp: 16, tbsp: 48, g: 4 }]
];
const UNIT = { slices: 'slice', pieces: 'piece', rolls: 'roll', cups: 'cup', shots: 'shot', bowls: 'bowl', plates: 'plate' };
function parseAmt(s) {
  s = String(s || '').toLowerCase().replace(/(\d)\s*½/g, '$1.5').replace(/½/g, '0.5');
  let m = s.match(/\((?:about\s*)?([\d.]+)(?:\s*[–-]\s*([\d.]+))?\s*(g|ml)\)/);
  if (!m) m = s.match(/([\d.]+)(?:\s*[–-]\s*([\d.]+))?\s*(g|ml|tbsp|tsp|slices?|pieces?|rolls?|cups?|shots?|bowls?|plates?)?(?![a-z])/);
  if (!m) return null;
  const u = m[3] || 'count';
  return { lo: +m[1], hi: m[2] ? +m[2] : +m[1], unit: UNIT[u] || u };
}
function est(rows) {
  let lo = 0, hi = 0, any = false;
  rows.forEach(([label, amount]) => {
    const l = String(label || '').toLowerCase().trim();
    if (!l || /^(—|-|or\b)/.test(l)) return; // alternatives ("— or yogurt") aren't added
    const n = NUTR.find(x => x[0].test(l)), p = parseAmt(amount);
    if (!n || !p) return;
    const per = n[1][p.unit] ?? (p.unit === 'piece' || p.unit === 'roll' ? n[1].count : undefined);
    if (per == null) return;
    lo += p.lo * per; hi += p.hi * per; any = true;
  });
  return { lo, hi, any };
}
let editBase = null, kTouched = false;
function recalc() {
  if (kTouched || !editBase) return;
  const f = $('#ed'); if (!f) return;
  const rows = [...f.querySelectorAll('.row')].map(r => [r.querySelector('[name=pl]').value, r.querySelector('[name=pa]').value]);
  const ne = est(rows), b = editBase, ki = f.elements.namedItem('kcal'), note = $('#knote');
  const dLo = ne.lo - b.e.lo, dHi = ne.hi - b.e.hi;
  if (Math.abs(dLo) < 1 && Math.abs(dHi) < 1) { ki.value = b.text; note.hidden = true; return; }
  if (!b.k && !ne.any) return;
  const r10 = x => Math.max(0, Math.round(x / 10) * 10);
  const lo = r10(b.k ? b.k[0] + dLo : ne.lo), hi = r10(b.k ? b.k[1] + dHi : ne.hi);
  ki.value = lo === hi ? String(lo) : `${lo}–${hi}`;
  note.hidden = false;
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
  ${showK && i.kcal ? `<p class="kcal" id="kchip">≈ ${esc(kText(i))} kcal <small>approximate</small></p>` : ''}
  ${choiceSelects(kindsOf(i), k => pick(i, k).id, `data-id="${esc(id)}" data-chs`)}
  ${(i.portions || []).length ? `<h3>${i.cat === 'guide' ? 'Portion' : 'Your plate'}</h3><ul class="por">${plateRows(i).map(x => `<li><span dir="auto">${esc(x[0])}</span><b dir="auto">${amt(x[1])}</b></li>`).join('')}</ul>` : ''}
  ${(i.tips || []).length ? `<h3>Notes</h3><ul class="tips">${i.tips.map(t => `<li dir="auto">${esc(t)}</li>`).join('')}</ul>` : ''}
  <div class="acts"><button class="btn pri full" type="button" data-ate="${esc(id)}">${ic('plus')}I ate this</button><button class="btn soft" type="button" data-edit="${esc(id)}">Edit portions</button>
  ${i.custom ? `<button class="btn ghost" type="button" data-del="${esc(id)}">Delete</button>`
    : i.edited ? `<button class="btn ghost" type="button" data-reset="${esc(id)}">Reset to original</button>`
    : `<button class="btn ghost" type="button" data-hide="${esc(id)}">Hide</button>`}</div>`);
}

const row = p => `<div class="row"><input name="pl" placeholder="Ingredient" aria-label="Ingredient" value="${esc(p[0])}" dir="auto"><input name="pa" placeholder="Amount" aria-label="Amount" value="${esc(p[1])}" dir="auto"><button type="button" class="x" data-rm aria-label="Remove ingredient">×</button></div>`;
let editing = null, pend; // pend: undefined = unchanged, '' = removed, data URL = new photo

function openEditor(id, cat, presetName) {
  const i = id ? byId(id) : { id: null, cat: cat || cur, name: presetName || '', alt: '', summary: '', kcal: '', portions: [['', '']], tips: [], icon: 'plate' };
  if (!i) return;
  editing = i; pend = undefined; kTouched = false;
  editBase = { k: parseK(i.kcal), e: est(i.portions || []), text: i.kcal || '' };
  const p = id ? photo(id) : null;
  sheet(`<form id="ed" class="ed" novalidate>
  <h2>${id ? 'Edit meal' : 'Add my meal'}</h2>
  <label>Name<input name="name" value="${esc(i.name)}" dir="auto" maxlength="80" autocomplete="off"></label>
  <label>Second name <small>(optional — Arabic or English)</small><input name="alt" value="${esc(i.alt)}" dir="auto" maxlength="80" autocomplete="off"></label>
  <label>Section<select name="cat">${CATS.map(c => `<option value="${c.id}"${c.id === i.cat ? ' selected' : ''}>${c.label}</option>`).join('')}</select></label>
  <label>Short description<input name="summary" value="${esc(i.summary)}" dir="auto" maxlength="120" placeholder="e.g. 120 g rice + 150 g chicken" autocomplete="off"></label>
  <label>Approx. calories <small>(updates when you change grams below)</small><input name="kcal" value="${esc(i.kcal)}" maxlength="60" inputmode="text" autocomplete="off"></label>
  <p class="knote" id="knote" hidden>Calories updated from your new portions — you can still type your own number.</p>
  <fieldset><legend>Portions</legend><div id="rows">${((i.portions && i.portions.length) ? i.portions : [['', '']]).map(row).join('')}</div>
  <button type="button" class="btn soft sm" data-addrow>+ Add ingredient</button></fieldset>
  <label class="chk"><input type="checkbox" name="eggs"${i.eggs ? ' checked' : ''}> Show egg cooking choices</label>
  <label class="chk"><input type="checkbox" name="bread"${i.bread ? ' checked' : ''}> Show bread choices (Arabic bread / toast)</label>
  <label class="chk"><input type="checkbox" name="mayo"${i.mayo ? ' checked' : ''}> Show mayonnaise choices</label>
  <label class="chk"><input type="checkbox" name="cheese"${i.cheese ? ' checked' : ''}> Show جبنة شركسية choices</label>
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
    eggs: fd.get('eggs') === 'on',
    bread: fd.get('bread') === 'on' ? (defOf(editing, 'bread') || 'arabic') : false,
    mayo: fd.get('mayo') === 'on' ? (defOf(editing, 'mayo') || 'tbsp') : false,
    cheese: fd.get('cheese') === 'on' ? (defOf(editing, 'cheese') || 'none') : false,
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
$('#tabs').innerHTML = TABS.map(c => `<a class="tab" href="#${c.id}" data-tab="${c.id}"><span class="pill">${ic(c.icon)}</span><span>${c.short}</span></a>`).join('');

document.addEventListener('click', e => {
  if (e.target === sheetEl) { closeSheet(); return; }
  const t = e.target.closest('[data-tab],[data-open],[data-add],[data-edit],[data-del],[data-reset],[data-hide],[data-restore],[data-close],[data-rm],[data-addrow],[data-hint],[data-kcal],[data-day],[data-goto],[data-pick],[data-log],[data-q],[data-quick],[data-ate],[data-ch],[data-entry],[data-ls],[data-lch],[data-lsave],[data-ldel],[data-settings],[data-period],[data-pdel],#prm');
  if (!t) return;
  const d = t.dataset;
  if (d.ch) {
    const i = byId(d.id); if (!i) return;
    store.choice[ckey(i, d.ch)] = d.v; persist(); render();
    const st = panel.scrollTop; openItem(d.id);
    requestAnimationFrame(() => requestAnimationFrame(() => { panel.scrollTop = st; }));
    return;
  }
  if (d.settings !== undefined) { openSettings(); return; }
  if (d.period) {
    if (S.starts.includes(d.period)) { S.starts = S.starts.filter(x => x !== d.period); toast('Removed'); }
    else { S.starts.push(d.period); S.cycleOn = true; toast('Saved — cycle day 1'); }
    saveS(); render(); return;
  }
  if (d.pdel) { S.starts = S.starts.filter(x => x !== d.pdel); saveS(); t.closest('li').remove(); render(); return; }
  if (d.day) { const n = shift(day, +d.day); if (n <= today()) { day = n; render(); } return; }
  if (d.goto) { day = d.goto; render(); return; }
  if (d.pick) { openPicker(d.pick); return; }
  if (d.log) { openLog(d.log, d.slot, day); return; }
  if (d.ate) { const i = byId(d.ate); if (i) openLog(i.id, slotFor(i), cur === 'today' ? day : today()); return; }
  if (d.entry) { const e = (log[day] || []).find(x => x.uid === d.entry); if (e) { if (e.item) openLog(e.item, e.slot, day, e); else openQuick(e.slot, e); } return; }
  if (d.ls) {
    const n = +d.n, rr = L.ref && L.ref.find(x => x[0] === L.rows[n][0]), v = stepAmt(L.rows[n][1], +d.ls, rr ? rr[1] : null); if (v == null) return;
    L.rows[n][1] = v; const inp = document.querySelector(`[data-li="${n}"]`); if (inp) inp.value = v; lUpdate(); return;
  }
  if (d.lch) {
    L.choices[d.lch] = d.v;
    if (CHOICES[d.lch].re) { const o = optOf(d.lch, d.v), idx = rowIdx(L.rows, d.lch); if (idx > -1) L.rows[idx] = [...o.row]; else L.rows.push([...o.row]); L.ref = rowsFor(L.item, L.choices); lUpdate('rows'); }
    lUpdate('ch'); return;
  }
  if (d.lsave !== undefined) { lSave(); return; }
  if (d.ldel) { log[day] = (log[day] || []).filter(x => x.uid !== d.ldel); saveLog(); closeSheet(); render(); toast('Removed'); return; }
  if (d.quick !== undefined) { openQuick(d.quick); return; }
  if (d.q) {
    const list = log[day] || [], e = list.find(x => x.uid === d.u); if (!e) return;
    e.qty = Math.round((e.qty + 0.5 * +d.q) * 2) / 2;
    if (e.qty <= 0) { log[day] = list.filter(x => x !== e); toast('Removed'); }
    saveLog(); render(); return;
  }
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
    recalc();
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
  if (e.target.id === 'lslot' && L) { L.slot = e.target.value; return; }
  const t = e.target;
  if (t.dataset && t.dataset.lchs && L) {
    const k = t.dataset.lchs; L.choices[k] = t.value;
    const tag = t.parentElement.querySelector('.chk-kc'); if (tag) { const kc = optParts(optOf(k, t.value))[1]; tag.textContent = kc === 'no extra' ? 'no extra' : `${kc} kcal`; }
    if (CHOICES[k].re) { const o = optOf(k, t.value), idx = rowIdx(L.rows, k); if (o.id === 'none') { if (idx > -1) L.rows.splice(idx, 1); } else if (idx > -1) L.rows[idx] = [...o.row]; else L.rows.push([...o.row]); L.ref = rowsFor(L.item, L.choices); lUpdate('rows'); }
    else lUpdate();
    return;
  }
  if (t.dataset && t.dataset.chs && t.dataset.id) {
    const i = byId(t.dataset.id); if (!i) return;
    store.choice[ckey(i, t.dataset.chs)] = t.value; persist(); render();
    const st = panel.scrollTop; openItem(t.dataset.id);
    requestAnimationFrame(() => requestAnimationFrame(() => { panel.scrollTop = st; }));
    return;
  }
  if (e.target.id !== 'pf' || !e.target.files || !e.target.files[0]) return;
  try {
    pend = await shrink(e.target.files[0]);
    $('#pv').innerHTML = `<img src="${pend}" alt="">`; $('#prm').hidden = false;
  } catch (err) { toast('Couldn’t read that photo'); }
  e.target.value = '';
});
document.addEventListener('submit', e => {
  if (e.target.id === 'st') {
    e.preventDefault();
    const f = e.target, num = (n, lo, hi, dflt) => { const v = Math.round(+f.elements.namedItem(n).value); return v >= lo && v <= hi ? v : dflt; };
    S.target = num('target', 1000, 4000, S.target);
    S.floor = Math.min(num('floor', 1000, 3000, S.floor), S.target);
    S.weekStart = +f.elements.namedItem('weekStart').value;
    S.cycleOn = f.elements.namedItem('cycleOn').checked;
    S.cycleLen = num('cycleLen', 21, 40, S.cycleLen);
    S.flex = +f.elements.namedItem('flex').value;
    saveS(); closeSheet(); render(); toast('Saved'); return;
  }
  if (e.target.id === 'ed') { e.preventDefault(); saveForm(e.target); }
  if (e.target.id === 'qa') {
    e.preventDefault();
    const f = e.target, name = f.elements.namedItem('name').value.trim(), kc = f.elements.namedItem('kcal').value.trim().replace(/\s*kcal$/i, '');
    if (!name) { f.elements.namedItem('name').focus(); toast('Please write what you ate'); return; }
    const r = parseK(kc);
    const data = { item: null, name, kcal: kc, lo: r ? r[0] : null, hi: r ? r[1] : null, slot: f.elements.namedItem('slot').value };
    const ex = f.dataset.uid && (log[day] || []).find(x => x.uid === f.dataset.uid);
    if (ex) { Object.assign(ex, data); saveLog(); } else addLog(day, data);
    closeSheet(); if (cur !== 'today') { location.hash = 'today'; } else render(); toast(ex ? 'Saved' : 'Added');
  }
});
document.addEventListener('input', e => {
  const t = e.target;
  if (t.id === 'pq') $('#plist').innerHTML = pickList(t.dataset.slot, t.value);
  else if (t.dataset && t.dataset.li != null && L) { L.rows[+t.dataset.li][1] = t.value; lUpdate(); }
  else if (t.closest && t.closest('#ed')) {
    if (t.name === 'kcal') { kTouched = true; const n = $('#knote'); if (n) n.hidden = true; }
    else if (t.name === 'pl' || t.name === 'pa') recalc();
  }
});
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
