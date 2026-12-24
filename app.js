import { glyph } from './art.js';
import * as db from './db.js';
import { h } from './html.js';
import { checkBackup, checkImport, clock, dayLabel, pickDay, leftOver, myCalendar, rm, toCsv, unlock, withMine, yen } from './logic.js';
import { cardSheet, findStop, screens } from './screens.js';
import { app, KEYS, media, state, view } from './store.js';

const $ = s => document.querySelector(s);
const main = $('#main'), dialog = $('#dialog');
let waiting = null, updating = false, tapped = -1e4, last = { category: 'Food', method: 'Cash' };
const refresh = () => { view.trip = view.plan && withMine(view.plan, state.mine); };

let saving = Promise.resolve();
function save(key) {
  const value = structuredClone(state[key]);
  saving = saving.then(() => db.set(key, value)).catch(() => toast(FULL, 15000));
  return saving;
}
let toastTimer;
function toast(text, ms = 4500) {
  const t = $('#toast');
  t.textContent = text; t.classList.add('on');
  if (t.showPopover) { if (t.matches(':popover-open')) t.hidePopover(); t.showPopover(); } // the only layer above an open dialog
  clearTimeout(toastTimer); toastTimer = setTimeout(() => { t.classList.remove('on'); if (t.showPopover && t.matches(':popover-open')) t.hidePopover(); }, ms);
}

// ---- drawing ----
const TABS = [['today', 'Today', 'sun'], ['days', 'Days', 'days'], ['wallet', 'Wallet', 'wallet'], ['money', 'Money', 'yen'], ['more', 'More', 'menu']];
let shown = '';
const places = new Map(); // how far down each screen was, for the way back from a stop
history.scrollRestoration = 'manual';
const route = () => location.hash.slice(1).split('/');
function draw() {
  const [name, arg, part] = route(), key = Object.hasOwn(screens, name) ? name : 'today', here = [key, arg, part].join('/');
  $('#nav').hidden = !view.trip;
  bar();
  if (!view.trip) { main.innerHTML = welcome().s; return; }
  const focus = main.contains(document.activeElement) && document.activeElement.dataset, rail = main.querySelector('.rail')?.scrollLeft;
  if (here !== shown) places.set(shown, scrollY);
  main.innerHTML = screens[key](arg).s;
  $('#nav').innerHTML = h`${TABS.map(([k, t, g]) => h`<a href="#${k}" ${k === key || (key === 'stop' && k === 'days') ? h`aria-current="page"` : ''}>${glyph(g)}${t}</a>`)}`.s;
  if (here !== shown) { const to = part && $('#' + CSS.escape(part)); if (to) to.scrollIntoView(); else scrollTo(0, shown.startsWith('stop/') ? places.get(here) || 0 : 0); if (shown) main.focus({ preventScroll: true }); shown = here; }
  else {
    if (rail && main.querySelector('.rail')) main.querySelector('.rail').scrollLeft = rail;
    if (focus?.act) main.querySelector(`[data-act="${focus.act}"][data-id="${CSS.escape(focus.id || '')}"]`)?.focus({ preventScroll: true });
  }
  if (arg === 'data') navigator.storage?.persisted?.().then(ok => { const p = $('#persist'); if (p) p.textContent = ok ? 'The phone has agreed to keep this data.' : 'The phone may clear this data if storage runs out. Save a backup often.'; });
}
const installed = () => navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;
const isPhone = () => /iPhone|iPad/.test(navigator.userAgent);
let locked = null, misses = 0;
/** The encrypted trip file. The download starts early and is kept until it has been opened. */
function getLocked() {
  return locked ||= (async () => {
    const r = await fetch('trip.enc', { cache: 'no-store' });
    if (!r.ok) throw new Error('download');
    const total = Number(r.headers.get('content-length')), parts = [], reader = r.body.getReader();
    let size = 0;
    const next = () => { let t; return Promise.race([reader.read(), new Promise((_, no) => { t = setTimeout(() => { no(new Error('stalled')); reader.cancel().catch(() => {}); }, 30000); })]).finally(() => clearTimeout(t)); };
    for (let x = await next(); !x.done; x = await next()) {
      parts.push(x.value); size += x.value.length;
      const p = $('#getting');
      if (p?.dataset.on) p.textContent = total ? `Downloading, ${Math.min(99, Math.round(size / total * 100))}%` : 'Downloading';
    }
    const all = new Uint8Array(await new Blob(parts).arrayBuffer());
    if (String.fromCharCode(...all.slice(0, 5)) !== 'TRIP1') throw new Error('not the trip'); // for example a hotel Wi-Fi sign-in page
    return all;
  })().catch(e => { locked = null; throw e; });
}
function welcome() {
  if (isPhone() && !installed()) return h`<div class="hello">${glyph('torii')}<h1>Put this on your Home Screen</h1><ol class="steps"><li>Tap the Share button in Safari.</li><li>Choose Add to Home Screen, then Add.</li><li>Close Safari and open Trip from the new icon.</li></ol><p class="callout">Download your trip only after opening it from the icon. Safari and the icon keep separate storage.</p></div>`;
  if (installed()) getLocked().catch(() => {});
  return h`<div class="hello">${glyph('torii')}<h1>Get your trip</h1><p class="lead">Download it once with your trip code. After that it works with no signal.</p><div class="btns"><button class="main" data-act="fetch">Download my trip</button><button data-act="import">Import trip file</button><button data-act="restore">Restore from backup</button></div>
    <p class="soft">${app.cached ? 'The app itself is ready to use with no signal.' : 'Storing the app for offline use. Stay online for a moment.'}</p></div>`;
}
function bar() { $('#bar').innerHTML = waiting ? h`<div class="callout">A new version is ready. Your data stays as it is. <button data-act="update">Update now</button></div>`.s : ''; }

function ask(content, full) {
  const act = dialog.contains(document.activeElement) && document.activeElement.dataset.act;
  dialog.className = full || ''; dialog.innerHTML = content.s;
  dialog.setAttribute('aria-label', dialog.querySelector('h2')?.textContent || 'Full screen');
  if (!dialog.open) dialog.showModal();
  else (act && dialog.querySelector(`[data-act="${act}"]`) || dialog.querySelector('[autofocus], button'))?.focus({ preventScroll: true });
}
const confirmBox = (title, text, yes, act) => ask(h`<h2>${title}</h2><p>${text}</p><div class="btns"><button data-act="close">Cancel</button><button class="bad" data-act="${act}">${yes}</button></div>`);
const showBig = (small, ja, under) => ask(h`<div class="sheethead"><span></span><button data-act="close">Close</button></div><div class="showbig"><p>${small}</p><p lang="ja" class="huge">${ja}</p><p>${under}</p></div>`, 'full');
const card = id => view.trip.wallet.find(c => c.id === id);
let shownCard = null;
const openCard = id => { shownCard = id; ask(cardSheet(card(id)), 'full'); };

// ---- files ----
function choose(accept, multiple) {
  return new Promise(done => {
    const f = $('#file');
    f.accept = accept; f.multiple = !!multiple; f.value = '';
    f.onchange = () => done([...f.files]); f.click();
  });
}
async function give(name, text, type) {
  const file = new File([text], name, { type });
  if (isPhone() && navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file] }); return true; } catch (e) { if (e.name === 'AbortError') return false; }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(file); a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  return true;
}
async function readJson(check) {
  const [f] = await choose('.json,application/json');
  if (!f) return null;
  let data;
  try { data = JSON.parse(await f.text()); } catch { toast('This file could not be read. Choose the .json file.'); return null; }
  const bad = check(data);
  if (bad) { toast(bad); return null; }
  return data;
}
const b64 = buf => new Promise(ok => { const r = new FileReader(); r.onload = () => ok(r.result.split(',')[1]); r.readAsDataURL(new Blob([buf])); });
const unb64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0)).buffer;
const stampName = () => new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-');
const FULL = 'Not saved. Free up space on the phone, then try again.';
let restoring = null;

// ---- actions ----
const mark = (id, value) => {
  const on = state.marks[id] !== value;
  if (on) state.marks[id] = value; else delete state.marks[id];
  view.fresh = on && value === 'done' ? id : null;
  save('marks'); draw(); view.fresh = null;
  if (on && value === 'done') toast(`${findStop(id).s.title} stamped`);
};
/** Put an imported trip on the phone. True when it worked. */
async function useTrip(got) {
  const pack = got.app === 'trip-pack' ? got : null, data = pack ? pack.trip : got;
  try {
    if (pack) { await db.putPack(data, pack.files, pack.vouchers.map(v => ({ ...v, data: unb64(v.data) })), pack.photos.map(p => ({ ...p, data: unb64(p.data) }))); await media.load(); }
    else await db.set('trip', data);
  } catch { toast(FULL); return false; }
  view.plan = data; refresh(); navigator.storage?.persist?.();
  const left = leftOver(data, state, media.pics), lost = left.notes.length + left.bookings.length + left.pics.length;
  draw(); toast(lost ? 'Your trip is ready. Something you saved is no longer in the plan: see More, Trip file and backup.' : 'Your trip is ready');
  return true;
}
async function openTrip(form, code) {
  const line = form.querySelector('#getting'), button = form.querySelector('.main'), say = text => { delete line.dataset.on; line.textContent = text; };
  button.disabled = true; line.textContent = 'Downloading'; line.dataset.on = '1';
  try {
    let bytes, got;
    try { bytes = await getLocked(); } catch { return say('The download stopped. Check your connection, or sign in to the Wi-Fi, and try again.'); }
    say('Opening your trip');
    try { got = await unlock(bytes, code); } catch { if (++misses % 2 === 0) locked = null; return say('That code does not open the trip. Check it and try again.'); }
    const wrong = checkImport(got);
    if (wrong) return say(wrong);
    if (await useTrip(got)) { locked = null; db.set('code', code.trim()).catch(() => {}); if (dialog.open) dialog.close(); }
    else say('Your trip was not saved.');
  } finally { button.disabled = false; }
}

const actions = {
  done: id => mark(id, 'done'),
  skip: id => mark(id, 'skipped'),
  day: id => { if (route()[0] === 'days' && id) location.hash = 'days/' + id; else { view.picked = id || null; draw(); scrollTo(0, 0); } },
  close: () => dialog.close(),
  update: () => { updating = true; waiting?.postMessage('update'); },
  card: openCard,
  pin: id => { view.pin = view.pin === id ? null : id; openCard(id); },
  driver: id => { const c = card(id); showBig(h`<span lang="ja">こちらまでお願いします。</span><br>Please take me here`, c.addressJa || c.address, h`<b>${c.ja || c.title}</b><br>${c.address}<br>${c.phoneText}`); },
  big: id => { const { s } = findStop(id); showBig(s.title, s.ja, s.facts.addressJa && h`<span lang="ja">${s.facts.addressJa.v}</span>`); },
  phrase: i => { const p = view.trip.phrases[i]; showBig(p.en, p.ja, p.romaji); },
  copy: async text => { try { await navigator.clipboard.writeText(text); toast('Copied'); } catch { toast('Copying is not allowed here. Press and hold the number instead.'); } },
  shot: id => { const p = media.pics.find(x => x.id === id); ask(h`<div class="sheethead"><button data-act="zoom">Zoom</button><button data-act="card" data-id="${shownCard}">Back to card</button></div><div class="shot"><img src="${media.url(p)}" alt="${p.name}"></div>`, 'full'); },
  zoom: () => $('.shot').classList.toggle('zoom'),
  addticket: async id => {
    const files = (await choose('image/*', true)).filter(f => /^image\/(png|jpeg|webp|gif|heic|heif)$/.test(f.type));
    if (!files.length) return;
    try {
      await db.putVouchers(await Promise.all(files.map(async f => ({ id: crypto.randomUUID(), name: f.name.replace(/\.\w+$/, ''), type: f.type, owner: id, data: await f.arrayBuffer() }))));
      media.pics = await db.vouchers(); openCard(id); toast('Saved on this phone');
    } catch { toast(FULL); }
  },
  dropshot: id => confirmBox('Remove this picture?', 'It will be deleted from this phone.', 'Remove', 'dropshot2:' + id),
  dropshot2: async id => { await db.dropVoucher(id); media.pics = media.pics.filter(p => p.id !== id); openCard(shownCard); },
  book: id => {
    const c = card(id), s = view.trip.days.flatMap(d => d.stops).find(x => x.id === c.stop);
    ask(h`<h2>${c.title}</h2><form data-form="book" data-id="${id}">${s?.start && c.kind !== 'hotel' && h`<label class="field">Start time on your ticket<input type="time" name="time" value="${c.mine?.time || clock(s.start, s.tz)}" required></label>`}
      <label class="field">Booking number<input name="code" value="${c.mine?.code || ''}" autocomplete="off" autocapitalize="characters" spellcheck="false"></label><label class="field">Seat<input name="seat" value="${c.mine?.seat || ''}" autocomplete="off" spellcheck="false"></label>
      <div class="btns"><button type="button" data-act="close">Cancel</button><button class="main">Save booking</button></div></form>`);
  },
  unbook: id => confirmBox('Mark as not booked?', 'The number, seat and time you saved will be deleted.', 'Mark as not booked', 'unbook2:' + id),
  unbook2: id => { delete state.mine[id]; save('mine'); refresh(); dialog.close(); draw(); },
  spend: id => {
    const e = state.expenses.find(x => x.id === id), p = pickDay(view.trip.days, Date.now());
    const today = p.phase === 'during' ? p.day.date : new Date().toLocaleDateString('en-CA');
    const radios = (name, list, on) => list.map(x => h`<label><input type="radio" name="${name}" value="${x}" ${x === on ? 'checked' : ''}><span>${x}</span></label>`);
    ask(h`<h2>${e ? 'Edit expense' : 'Add expense'}</h2><form data-form="spend" data-id="${id}"><label class="field amount">Yen<input name="jpy" inputmode="numeric" pattern="[0-9,]*" autocomplete="off" required value="${e?.jpy ?? ''}" autofocus></label><p class="num" id="myr">${rm(e?.myr || 0)}</p>
      <fieldset class="pick"><legend>Category</legend>${radios('category', ['Food', 'Shopping', 'Transport', 'Attractions', 'Hotel', 'Other'], e?.category || last.category)}</fieldset>
      <fieldset class="pick four"><legend>Paid with</legend>${radios('method', ['Cash', 'Suica', 'Wise', 'Card'], e?.method || last.method)}</fieldset>
      <label class="field">Note<input name="note" value="${e?.note || ''}" autocomplete="off"></label><label class="field">Date<input type="date" name="date" value="${e?.date || today}" required></label>
      <div class="btns"><button type="button" data-act="close">Cancel</button><button class="main">Save expense</button></div>${e && h`<div class="btns"><button type="button" class="bad" data-act="unspend" data-id="${id}">Delete expense</button></div>`}</form>`);
  },
  unspend: id => { const e = state.expenses.find(x => x.id === id); confirmBox('Delete this expense?', `${yen(e.jpy)}, ${e.note || e.category}, ${dayLabel(e.date)}.`, 'Delete expense', 'unspend2:' + id); },
  unspend2: id => { state.expenses = state.expenses.filter(e => e.id !== id); save('expenses'); dialog.close(); draw(); toast('Expense deleted'); },
  csv: () => give(`trip-expenses-${stampName()}.csv`, toCsv(state.expenses), 'text/csv'),
  fetch: async () => {
    if (view.trip) locked = null; // always the newest one
    getLocked().catch(() => {}); // a failed early download is tried again on submit
    const code = await db.get('code').catch(() => '');
    ask(h`<h2>Download my trip</h2><form data-form="fetch"><label class="field">Trip code<input name="code" value="${code}" autocomplete="off" autocapitalize="characters" spellcheck="false" required></label><p id="getting" role="status">Paste the code. Dashes and spaces do not matter.</p><div class="btns"><button type="button" data-act="close">Cancel</button><button class="main">Open my trip</button></div></form>`);
  },
  import: async () => { const got = await readJson(checkImport); if (got) await useTrip(got); },
  file: i => { const f = media.files[i], data = unb64(f.data); return give(f.name, f.type === 'text/calendar' ? myCalendar(new TextDecoder().decode(data), view.trip, state) : data, f.type); },
  backup: async () => {
    const list = await Promise.all(media.pics.map(async p => ({ ...p, data: await b64(p.data) })));
    if (await give(`trip-backup-${stampName()}.json`, JSON.stringify({ app: 'trip-backup', format: 2, made: new Date().toISOString(), trip: view.plan, state, vouchers: list }), 'application/json')) toast('Backup made. Check that it is in Files.');
  },
  restore: async () => {
    const data = await readJson(checkBackup);
    if (!data) return;
    restoring = data;
    if (!view.trip) return actions.restore2();
    confirmBox('Replace everything?', `Stamps, notes, expenses and tickets on this phone will be replaced by the backup from ${new Date(data.made).toLocaleString('en-GB')}.`, 'Replace', 'restore2');
  },
  restore2: async () => {
    try {
      const fresh = { ...structuredClone(KEYS), ...Object.fromEntries(Object.keys(KEYS).filter(k => restoring.state[k]).map(k => [k, restoring.state[k]])) };
      const list = (restoring.vouchers || []).filter(v => /^image\//.test(v.type)).map(v => ({ ...v, data: unb64(v.data) }));
      const trip = view.plan && !(restoring.trip?.made > view.plan.made) ? view.plan : restoring.trip, code = await db.get('code'); // never go back to an older plan
      await saving;
      await db.replaceAll({ ...fresh, files: media.files, ...(trip && { trip }), ...(code && { code }) }, list);
      Object.assign(state, fresh); view.plan = trip || null; await media.load();
      refresh(); if (dialog.open) dialog.close(); draw(); toast(media.photos.size ? 'Backup restored' : 'Backup restored. For the pictures and calendar, go to More, Trip file and backup, and download the trip.');
    } catch { toast('The backup could not be restored. Nothing was changed.'); }
  },
};

document.addEventListener('click', e => {
  if (e.target.closest('#nav a[href="#today"]')) { view.picked = null; if (route()[0] === 'today' || !route()[0]) { draw(); scrollTo(0, 0); } }
  const el = e.target.closest('[data-act]');
  if (!el || el.matches('input, textarea')) return;
  if (el.tagName === 'A') e.preventDefault();
  const [act, id] = el.dataset.act.split(':');
  if (act === 'done' && el.closest('.nowcard')) { if (e.timeStamp - tapped < 600) return; tapped = e.timeStamp; } // a double tap must not stamp the next stop
  actions[act]?.(id ?? el.dataset.id);
});
document.addEventListener('change', e => {
  const { act, id } = e.target.dataset;
  if (act === 'check') { state.checks[id] = e.target.checked; save('checks'); draw(); }
});
document.addEventListener('input', e => {
  const { act, id } = e.target.dataset;
  if (act === 'note') { if (e.target.value.trim()) state.notes[id] = e.target.value; else delete state.notes[id]; save('notes'); }
  if (e.target.name === 'jpy') $('#myr').textContent = rm((Number(e.target.value.replace(/\D/g, '')) || 0) * view.trip.rate);
});
document.addEventListener('submit', e => {
  e.preventDefault();
  const f = Object.fromEntries(new FormData(e.target)), { form, id } = e.target.dataset;
  if (form === 'book') { state.mine[id] = { time: f.time || '', seat: f.seat.trim(), code: f.code.trim() }; save('mine'); refresh(); toast('Booking saved'); draw(); openCard(id); return; }
  if (form === 'fetch') { openTrip(e.target, f.code); return; }
  if (form === 'spend') {
    const jpy = Number(f.jpy.replace(/\D/g, ''));
    if (!jpy) { toast('Enter the amount in yen.'); return; }
    const old = state.expenses.find(x => x.id === id);
    const x = { id: old?.id || crypto.randomUUID(), at: old?.at || new Date().toISOString(), date: f.date, jpy, myr: old?.jpy === jpy ? old.myr : Math.round(jpy * view.trip.rate * 100) / 100, category: f.category, method: f.method, note: f.note.trim() };
    state.expenses = old ? state.expenses.map(y => (y === old ? x : y)) : [...state.expenses, x];
    last = { category: f.category, method: f.method }; save('expenses'); toast(`${yen(jpy)} saved`);
  }
  dialog.close(); draw();
});
document.addEventListener('toggle', e => { const id = e.target.dataset?.id; if (id && e.target.tagName === 'DETAILS') e.target.open ? view.open.add(id) : view.open.delete(id); }, true);
dialog.addEventListener('close', () => { view.pin = null; });
addEventListener('hashchange', () => { if (dialog.open) dialog.close(); draw(); });

// Swipe between days. The arrow buttons do the same for anyone who cannot swipe.
let touch = null;
main.addEventListener('touchstart', e => { touch = e.touches.length === 1 && !e.target.closest('textarea, .rail') && $('#swipe') ? { x: e.touches[0].clientX, y: e.touches[0].clientY } : null; }, { passive: true });
main.addEventListener('touchend', e => {
  if (!touch || !e.changedTouches[0]) return;
  const dx = e.changedTouches[0].clientX - touch.x, dy = e.changedTouches[0].clientY - touch.y, edge = touch.x < 28; // leave the iOS edge swipe alone
  touch = null;
  if (edge || Math.abs(dx) < 70 || Math.abs(dy) > Math.abs(dx) * 0.5) return;
  const d = view.trip.days[view.trip.days.findIndex(x => x.date === (route()[1] || view.picked)) + (dx < 0 ? 1 : -1)];
  if (d) location.hash = 'days/' + d.date;
}, { passive: true });

// ---- offline and updates ----
function status(worker) {
  return new Promise(ok => { const c = new MessageChannel(); c.port1.onmessage = e => ok(e.data); worker.postMessage('status', [c.port2]); setTimeout(() => ok(null), 4000); });
}
async function offline() {
  setTimeout(() => { if (app.cached === null) { app.cached = false; redraw(); } }, 6000); // say nothing until we know
  if (!('serviceWorker' in navigator)) return;
  const reg = await navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' });
  const watch = w => w && w.addEventListener('statechange', () => { if (w.state === 'installed' && navigator.serviceWorker.controller) { waiting = w; bar(); } });
  if (reg.waiting && navigator.serviceWorker.controller) { waiting = reg.waiting; bar(); }
  watch(reg.installing);
  reg.addEventListener('updatefound', () => watch(reg.installing));
  const had = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (had || updating) location.reload(); });
  const ready = await navigator.serviceWorker.ready;
  Object.assign(app, await status(ready.active));
  redraw();
  document.addEventListener('visibilitychange', () => { if (!document.hidden) reg.update().catch(() => {}); });
}

/** Redraw on a timer, but never under someone's fingers. */
function redraw() {
  if (document.hidden || dialog.open || document.activeElement?.matches('input, textarea, select')) return;
  draw();
}

async function start() {
  try {
    const [t, ...rest] = await Promise.all(['trip', ...Object.keys(KEYS)].map(db.get));
    view.plan = t?.format === 2 ? t : null;
    Object.keys(KEYS).forEach((k, i) => { if (rest[i]) state[k] = rest[i]; });
    await media.load();
    refresh();
  } catch { main.innerHTML = h`<h1>Your data could not be opened</h1><p>Close the app fully and open it again. Nothing has been deleted.</p>`.s; return; }
  draw();
  offline().catch(() => {});
  setInterval(redraw, 30000);
  let away = 0;
  document.addEventListener('visibilitychange', () => { if (document.hidden) away = Date.now(); else { if (Date.now() - away > 18e5) view.picked = null; redraw(); } }); // back after half an hour: show today
}
start();
