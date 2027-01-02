import { glyph } from './art.js';
import * as db from './db.js';
import { changes, edited, LISTS, readField, wrong } from './edit.js';
import { editForm, original, toLocal } from './editscreens.js';
import { h } from './html.js';
import { checkBackup, checkImport, clock, dayLabel, instant, leftOver, myCalendar, rm, signs, toCsv, unlock, withMine } from './logic.js';
import { amountOf, balance, convert, currency, toNumber } from './money.js';
import { nameOf, purseSheet, show, today } from './moneyscreens.js';
import { cardSheet, findStop, screens } from './screens.js';
import { app, KEYS, media, state, view } from './store.js';
import { forecastUrl, readForecast, STALE } from './weather.js';

const $ = s => document.querySelector(s);
const main = $('#main'), dialog = $('#dialog');
let waiting = null, updating = false, tapped = -1e4, last = {};
/** Build what you see: the trip file, your changes on top, then the times on your tickets. */
const refresh = () => {
  view.flat = view.plan && edited(view.plan, state.edits); view.trip = view.flat && withMine(view.flat, state.mine);
  if (view.flat) for (const k of ['home', 'local']) signs[k] = currency(view.flat.money, view.flat.money[k]);
};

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
  main.innerHTML = screens[key](arg, part).s;
  $('#nav').innerHTML = h`${TABS.map(([k, t, g]) => h`<a href="#${k}" ${k === ({ stop: 'days', edit: 'more' }[key] || key) ? h`aria-current="page"` : ''}>${glyph(g)}${t}</a>`)}`.s;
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
  freshen();
  const left = leftOver(view.flat, state, media.pics), lost = left.notes.length + left.bookings.length + left.pics.length;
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
  spend: (id, { plan = '', stop = '', method = '' } = {}) => {
    const e = state.expenses.find(x => x.id === id), t = view.trip, m = t.money, s = !e && stop && findStop(stop)?.s, want = !e && plan && t.cash.list.find(x => x.id === plan), old = e && amountOf(e);
    const kind = k => m.categories.find(c => c.kinds.includes(k))?.id, cur = old?.cur || (want || s ? m.local : last.cur) || m.local, exact = e?.exact;
    const on = { category: e?.category || (s && kind(s.kind)) || (want && kind('food')) || last.category || m.categories[0]?.id, method: e?.method || method || last.method || m.accounts[0]?.id };
    const radios = (name, list) => { const all = !on[name] || list.some(x => x.id === on[name]) ? list : [...list, { id: on[name], name: on[name] }]; return all.map(x => h`<label><input type="radio" name="${name}" value="${x.id}" ${x.id === on[name] ? 'checked' : ''}><span>${x.name}</span></label>`); };
    ask(h`<h2>${e ? 'Edit expense' : 'Add expense'}</h2><form data-form="spend" data-id="${id}" data-plan="${e?.plan || plan}" data-stop="${e?.stop || stop}"><div class="sumrow"><label class="field amount">Amount<input name="amount" inputmode="decimal" autocomplete="off" required value="${old ? Math.abs(old.amount) : want?.yen || s?.spend || ''}" autofocus></label>
      <label class="field">Currency<select name="cur">${m.currencies.map(c => h`<option value="${c.id}" ${c.id === cur ? 'selected' : ''}>${c.symbol} ${c.name}</option>`)}</select></label></div><p class="num" id="myr"></p>
      <fieldset class="pick"><legend>Category</legend>${radios('category', m.categories)}</fieldset><fieldset class="pick"><legend>Paid with</legend>${radios('method', m.accounts)}</fieldset>
      <label class="field">Note<input name="note" value="${e?.note || want?.name || s?.title || ''}" autocomplete="off"></label><label class="field">Date<input type="date" name="date" value="${e?.date || today()}" required></label>
      <label class="field" id="exact">Exact amount on your bank app, if you know it (${signs.home.symbol})<input name="exact" inputmode="decimal" autocomplete="off" value="${exact ? Math.abs(e.myr) : ''}"></label>
      <label class="check"><input type="checkbox" name="back" ${old?.amount < 0 ? 'checked' : ''}><span>This is money back, like a refund</span></label>
      <div class="btns"><button type="button" data-act="close">Cancel</button><button class="main">Save expense</button></div>${e && h`<div class="btns"><button type="button" class="bad" data-act="unspend" data-id="${id}">Delete expense</button></div>`}</form>`);
    worth();
  },
  unspend: id => { const e = state.expenses.find(x => x.id === id); confirmBox('Delete this expense?', `${show(amountOf(e).amount, amountOf(e).cur)}, ${e.note || nameOf('categories', e.category)}, ${dayLabel(e.date)}.`, 'Delete expense', 'unspend2:' + id); },
  unspend2: id => { state.expenses = state.expenses.filter(e => e.id !== id); save('expenses'); dialog.close(); draw(); toast('Expense deleted'); },
  csv: () => {
    const m = view.trip.money, cell = (id, list) => (id ? nameOf(list, id) : ''), purse = id => m.accounts.find(a => a.id === id);
    const rows = [...state.expenses.map(e => { const { cur, amount } = amountOf(e); return [e.date, amount < 0 ? 'Money back' : 'Expense', cell(e.category, 'categories'), amount, cur, e.myr.toFixed(2), cell(e.method, 'accounts'), '', e.note, e.at]; }),
      ...state.moves.map(x => [x.date, 'Move', '', x.out, purse(x.from)?.cur || purse(x.to)?.cur || '', (x.fee || 0).toFixed(2), cell(x.from, 'accounts') || 'Outside', cell(x.to, 'accounts') || 'Outside', [x.note, `arrived ${x.in} ${purse(x.to)?.cur || ''}`.trim(), x.fee && 'the home value is the fee'].filter(Boolean).join(', '), x.at])];
    return give(`trip-money-${stampName()}.csv`, toCsv(rows.sort((a, b) => (a[0] + a[9] < b[0] + b[9] ? -1 : 1)).map(r => r.slice(0, 9)), m.home), 'text/csv');
  },
  filter: () => {},
  purse: id => ask(purseSheet(view.trip.money.accounts.find(a => a.id === id)), 'full'),
  planned: id => actions.spend(state.expenses.find(e => e.plan === id).id, {}),
  move: (id, { plan = '', to = '' } = {}) => {
    const m = state.moves.find(x => x.id === id), t = view.trip, list = t.money.accounts, want = t.cash.take.find(x => x.id === plan), first = test => list.find(test)?.id || '';
    const into = m ? m.to : to || first(a => a.kind === 'cash' && a.cur === t.money.local) || list[0]?.id || '', from = m ? m.from : first(a => a.kind === 'bank' && a.id !== into);
    const choose = (name, label, on, none) => h`<label class="field">${label}<select name="${name}">${list.map(a => h`<option value="${a.id}" ${a.id === on ? 'selected' : ''}>${a.name}</option>`)}<option value="" ${on ? '' : 'selected'}>${none}</option></select></label>`;
    const symbol = signs.home.symbol;
    ask(h`<h2>${m ? 'Edit this move' : 'Move money'}</h2><form data-form="move" data-id="${id}" data-plan="${m?.plan || plan}">${choose('from', 'From', from, 'Outside the app')}${choose('to', 'To', into, 'Outside the app')}
      <label class="field"><span id="inunit">Amount that arrives</span><input name="in" inputmode="decimal" autocomplete="off" required value="${m?.in ?? want?.yen ?? ''}"></label><label class="field"><span id="outunit">Amount taken out</span><input name="out" inputmode="decimal" autocomplete="off" value="${m?.out ?? ''}"></label><p class="soft">Leave it empty to use your rate. Your bank app shows the exact amount.</p>
      <label class="field">Fee, if any (${symbol})<input name="fee" inputmode="decimal" autocomplete="off" value="${m?.fee || ''}"></label><label class="field">Note<input name="note" value="${m?.note || want?.title || ''}" autocomplete="off"></label><label class="field">Date<input type="date" name="date" value="${m?.date || today()}" required></label>
      <div class="btns"><button type="button" data-act="close">Cancel</button><button class="main">Save</button></div>${m && h`<div class="btns"><button type="button" class="bad" data-act="unmove" data-id="${id}">Delete this move</button></div>`}</form>`);
    moveHints();
  },
  unmove: id => confirmBox('Delete this move?', 'The amounts go back to the wallets they came from.', 'Delete', 'unmove2:' + id),
  unmove2: id => { state.moves = state.moves.filter(m => m.id !== id); save('moves'); dialog.close(); draw(); toast('Deleted'); },
  edit: (id, { list, parent }) => ask(editForm(list, id, parent), 'full'),
  remove: (id, { list }) => {
    const why = inUse(list, id);
    if (why) { toast(why, 8000); return; }
    removing = { list, id };
    confirmBox(`Remove this ${LISTS[list].one}?`, state.edits[list]?.[id]?.added ? 'You added this one, so it cannot be put back.' : 'You can put it back later: More, Edit everything.', 'Remove', 'remove2');
  },
  remove2: () => { const { list, id } = removing, l = state.edits[list] ||= {}; if (l[id]?.added) delete l[id]; else l[id] = { gone: true }; keepEdits('Removed'); },
  putback: (id, { list }) => { delete state.edits[list][id]; keepEdits('Back to the trip file'); },
  undoall: () => confirmBox('Undo all your changes?', 'Everything you changed, added or removed goes back to the trip file, also your wallets and budgets. Expenses, stamps, notes and bookings stay.', 'Undo all', 'undoall2'),
  undoall2: () => { state.edits = {}; keepEdits('All changes undone'); },
  fetch: async () => {
    if (view.trip) locked = null; // always the newest one
    getLocked().catch(() => {}); // a failed early download is tried again on submit
    const code = await db.get('code').catch(() => '');
    ask(h`<h2>Download my trip</h2><form data-form="fetch"><label class="field">Trip code<input name="code" value="${code}" autocomplete="off" autocapitalize="characters" spellcheck="false" required></label><p id="getting" role="status">Paste the code. Dashes and spaces do not matter.</p><div class="btns"><button type="button" data-act="close">Cancel</button><button class="main">Open my trip</button></div></form>`);
  },
  weather: async () => {
    toast('Getting the forecast', 20000);
    try { await getWeather(); draw(); toast('The forecast is up to date'); } catch { toast('No forecast. Check your internet, then try again. The last one stays here.'); }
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
  actions[act]?.(id ?? el.dataset.id, el.dataset);
});
document.addEventListener('change', e => {
  const { act, id } = e.target.dataset;
  if (act === 'check') { state.checks[id] = e.target.checked; save('checks'); draw(); }
  if (act === 'filter') { view.filter[id] = e.target.value; draw(); }
  const form = e.target.closest('form')?.dataset.form;
  if (form === 'move') moveHints();
  if (form === 'spend') worth();
});
document.addEventListener('input', e => {
  const { act, id } = e.target.dataset;
  if (act === 'note') { if (e.target.value.trim()) state.notes[id] = e.target.value; else delete state.notes[id]; save('notes'); }
  const form = e.target.closest('form')?.dataset.form;
  if (form === 'spend') worth();
  if (form === 'move') moveHints();
});
document.addEventListener('submit', e => {
  e.preventDefault();
  const f = Object.fromEntries(new FormData(e.target)), { form, id } = e.target.dataset;
  if (form === 'book') { state.mine[id] = { time: f.time || '', seat: f.seat.trim(), code: f.code.trim() }; save('mine'); refresh(); toast('Booking saved'); draw(); openCard(id); return; }
  if (form === 'fetch') { openTrip(e.target, f.code); return; }
  if (form === 'edit') { saveEdit(e.target); return; }
  if (form === 'count') { saveCount(id, f); return; }
  if (form === 'move') { saveMove(e.target.dataset, f); return; }
  if (form === 'spend') {
    const m = view.trip.money, { plan, stop } = e.target.dataset, n = toNumber(f.amount), bill = f.cur === m.home ? '' : toNumber(f.exact), sign = f.back ? -1 : 1;
    if (!(n > 0) || Number.isNaN(bill)) { toast('Check the amount. Use a plain number, like 1,234.50.'); return; }
    const old = state.expenses.find(x => x.id === id), was = old && amountOf(old), kept = old && !old.exact && !bill && was.cur === f.cur && was.amount === n * sign; // a new rate must not change an old expense
    const x = { id: old?.id || crypto.randomUUID(), at: old?.at || new Date().toISOString(), date: f.date, cur: f.cur, amount: n * sign, myr: kept ? old.myr : (bill || convert(m, n, f.cur, m.home)) * sign, ...(bill && { exact: true }), category: f.category || '', method: f.method || '', note: f.note.trim(), ...(plan && { plan }), ...(stop && { stop }) };
    state.expenses = old ? state.expenses.map(y => (y === old ? x : y)) : [...state.expenses, x];
    last = { category: x.category, method: x.method, cur: x.cur }; save('expenses'); toast(`${show(n, x.cur)} saved`);
  }
  dialog.close(); draw();
});
document.addEventListener('toggle', e => { const id = e.target.dataset?.id; if (id && e.target.tagName === 'DETAILS') e.target.open ? view.open.add(id) : view.open.delete(id); }, true);
dialog.addEventListener('close', () => { view.pin = null; });

// ---- money ----
const wallet = id => view.trip.money.accounts.find(a => a.id === id);
/** Show what an amount is worth at home while you type. */
function worth() {
  const f = Object.fromEntries(new FormData($('form[data-form=spend]'))), m = view.trip.money, n = toNumber(f.amount), exact = toNumber(f.exact), home = f.cur === m.home;
  $('#exact').hidden = home;
  $('#myr').textContent = home || Number.isNaN(n) ? '' : rm(exact > 0 ? exact : convert(m, n || 0, f.cur, m.home));
}
/** Name the currency of each side, and offer the amount at your rate. */
function moveHints() {
  const form = $('form[data-form=move]'), m = view.trip.money, from = wallet(form.from.value), to = wallet(form.to.value), a = from?.cur || to?.cur, b = to?.cur || from?.cur, n = toNumber(form.in.value);
  const symbol = id => (id ? ` (${currency(m, id).symbol})` : '');
  $('#inunit').textContent = 'Amount that arrives' + symbol(b); $('#outunit').textContent = 'Amount taken out' + symbol(a);
  form.out.placeholder = n > 0 && a && b ? convert(m, n, b, a) : '';
}
function saveMove({ id, plan }, f) {
  const m = view.trip.money, from = wallet(f.from), to = wallet(f.to), arrive = toNumber(f.in), fee = toNumber(f.fee), old = state.moves.find(x => x.id === id);
  if (f.from === f.to) { toast('Choose two different places.'); return; }
  const out = f.out.trim() ? toNumber(f.out) : convert(m, arrive, (to || from).cur, (from || to).cur);
  if (!(arrive > 0) || !(out > 0) || Number.isNaN(fee)) { toast('Check the amounts. Use plain numbers, like 1,234.50.'); return; }
  const x = { id: old?.id || crypto.randomUUID(), at: old?.at || new Date().toISOString(), date: f.date, from: f.from, to: f.to, out, in: arrive, fee: fee || 0, note: f.note.trim(), ...(plan && { plan }) };
  state.moves = old ? state.moves.map(y => (y === old ? x : y)) : [...state.moves, x];
  save('moves'); dialog.close(); draw(); toast(to ? `${show(arrive, to.cur)} is now in ${to.name}` : 'Saved');
}
/** You counted a wallet. The difference is either forgotten spending or a wrong start. */
function saveCount(id, f) {
  const a = wallet(id), m = view.trip.money, now = toNumber(f.now);
  if (!(now >= 0)) { toast('Use a plain number, like 1,234.50.'); return; }
  const gap = balance(m, a, state.expenses, state.moves) - now;
  if (f.lost && gap > 0) {
    state.expenses = [...state.expenses, { id: crypto.randomUUID(), at: new Date().toISOString(), date: today(), cur: a.cur, amount: Number(gap.toFixed(2)), myr: convert(m, gap, a.cur, m.home), category: view.trip.settings.fees, method: a.id, note: 'Not written down' }];
    save('expenses');
  } else if (gap) {
    const l = state.edits.accounts ||= {};
    l[id] = { ...l[id], start: Number(((a.start || 0) - gap).toFixed(2)) }; save('edits'); refresh();
  } else if (!Number.isFinite(a.start)) { const l = state.edits.accounts ||= {}; l[id] = { ...l[id], start: 0 }; save('edits'); refresh(); }
  dialog.close(); draw(); toast(`${a.name}: ${show(now, a.cur)}`);
}

// ---- your changes ----
let removing = null;
function keepEdits(text) {
  for (const k of Object.keys(state.edits)) if (!Object.keys(state.edits[k]).length) delete state.edits[k];
  save('edits'); refresh(); if (dialog.open) dialog.close(); draw(); toast(text);
}
/** Things that entries still point at must not disappear from under them. */
function inUse(list, id) {
  const m = view.trip.money, n = (a, word) => a.length > 0 && `${a.length} ${word}`;
  const by = { accounts: () => [n(state.expenses.filter(e => e.method === id), 'expenses'), n(state.moves.filter(x => x.from === id || x.to === id), 'moves')],
    categories: () => [n(state.expenses.filter(e => e.category === id), 'expenses'), n(view.trip.prepaid.filter(p => p.category === id), 'paid items'), view.trip.settings.fees === id && 'the trip settings'],
    currencies: () => [(id === m.home || id === m.local) && 'the whole trip', n(m.accounts.filter(a => a.cur === id), 'wallets'), n(state.expenses.filter(e => amountOf(e).cur === id), 'expenses')] }[list]?.().filter(Boolean) || [];
  return by.length > 0 && `Still used by ${by.join(' and ')}. Change those first, or rename this one.`;
}
function saveEdit(form) {
  const { list, id, parent } = form.dataset, L = LISTS[list], fields = L.fields(view.flat), data = new FormData(form), mine = state.edits[list]?.[id], fresh = !id, file = !fresh && !mine?.added ? original(list, id, parent) : null, now = {};
  for (const d of fields) {
    const raw = String(data.get(d.key) ?? '').replace(/\r\n/g, '\n').trim(), was = file && readField(file, d);
    let v = d.type === 'tick' ? data.has(d.key) : d.type === 'many' ? data.getAll(d.key) : ['number', 'home', 'local'].includes(d.type) || d.number ? toNumber(raw) : raw;
    if (d.type === 'moment' && raw) v = instant(raw.slice(0, 10), raw.slice(11, 16), view.trip.settings.homeZone);
    if (file && (d.type === 'moment' ? toLocal(was) === raw : typeof was === 'string' && was.trim() === v)) v = was; // the same value, only written differently
    now[d.key] = v;
  }
  const bad = wrong(list, fields, now);
  if (bad) { toast(bad); return; }
  const l = state.edits[list] ||= {};
  if (file) { const c = changes(fields, file, now); if (Object.keys(c).length) l[id] = c; else delete l[id]; }
  else l[id || 'my-' + crypto.randomUUID()] = { added: true, ...(parent && { parent }), ...now };
  keepEdits('Saved');
}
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

// ---- weather: the one thing the app asks the internet for by itself ----
let asking = null;
function getWeather() {
  return asking ||= (async () => {
    const plan = view.trip.weather, r = await fetch(forecastUrl(plan), { cache: 'no-store', credentials: 'omit', signal: AbortSignal.timeout(20000) });
    if (!r.ok) throw new Error('forecast');
    view.weather = readForecast(plan, await r.json(), Date.now(), view.weather);
    await db.set('weather', view.weather).catch(() => {}); // still shown now, and asked again next time
  })().finally(() => { asking = null; });
}
/** Quietly, when the forecast is old and there is internet. */
const freshen = () => { if (view.trip?.weather && navigator.onLine && !(Date.now() - view.weather?.at < STALE)) getWeather().then(redraw, () => {}); };

// ---- offline and updates ----
function status(worker) {
  return new Promise(ok => { const c = new MessageChannel(); c.port1.onmessage = e => ok(e.data); worker.postMessage('status', [c.port2]); setTimeout(() => ok(null), 4000); });
}
async function offline() {
  setTimeout(() => { if (app.cached === null) { app.cached = false; redraw(); } }, 6000); // say nothing until we know
  if (!('serviceWorker' in navigator)) return;
  const reg = await navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' });
  const check = () => { if (reg.waiting && navigator.serviceWorker.controller) { waiting = reg.waiting; bar(); } };
  const watch = w => w && w.addEventListener('statechange', () => { if (w.state === 'installed') setTimeout(check, 1000); }); // on the first visit Safari reports "installed" late, when nothing is waiting
  check();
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
    view.weather = (await db.get('weather')) || null;
    await media.load();
    refresh();
  } catch { main.innerHTML = h`<h1>Your data could not be opened</h1><p>Close the app fully and open it again. Nothing has been deleted.</p>`.s; return; }
  draw();
  offline().catch(() => {});
  freshen();
  setInterval(redraw, 30000);
  let away = 0;
  document.addEventListener('visibilitychange', () => { if (document.hidden) away = Date.now(); else { if (Date.now() - away > 18e5) view.picked = null; redraw(); freshen(); } }); // back after half an hour: show today
}
start();
