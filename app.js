import * as db from './db.js';
import { at, checkBackup, checkTrip, clock, costText, dayLabel, nextDeparture, nowNext, pickDay, rm, sortBookings, spent, stopStatus, toCsv, withBookings, yen } from './logic.js';

const $ = s => document.querySelector(s);
const main = $('#main'), dialog = $('#dialog');

// ---- safe HTML: every value is escaped unless it came from h`` itself ----
class Html { constructor(s) { this.s = s; } toString() { return this.s; } }
const esc = v => String(v).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const put = v => (v === null || v === undefined || v === false || v === '' ? '' : Array.isArray(v) ? v.map(put).join('') : v instanceof Html ? v.s : esc(v));
const h = (t, ...v) => new Html(t.reduce((a, s, i) => a + put(v[i - 1]) + s));
const icon = d => h`<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;
const ICONS = {
  today: 'M12 7v5l3 2M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18', days: 'M4 6h16v14H4zM4 10h16M8 3v4M16 3v4', bookings: 'M4 7h16v3a2 2 0 0 0 0 4v3H4v-3a2 2 0 0 0 0-4zM14 7v10',
  stays: 'M3 18v-9M3 15h18v3M21 15v-2a3 3 0 0 0-3-3h-7v5M7 12h.01', money: 'M12 13v7M7 4l5 9 5-9M8 13h8M8 16.500h8', more: 'M5 7h14M5 12h14M5 17h14', tick: 'M5 13l4.500 4.500L19 7',
};
const web = (url, text) => /^https?:/.test(url) && h`<a href="${url}" target="_blank" rel="noopener noreferrer">${text} (needs data)</a>`;

// ---- state ----
const KEYS = { marks: {}, checks: {}, notes: {}, mine: {}, expenses: [] };
let plan = null, trip = null, state = structuredClone(KEYS), pics = [], pickedDate = null, app = { cached: null, version: '' }, waiting = null;
let last = { category: 'Food', method: 'Cash' };
const open = new Set(), urls = new Map();
const bookingOf = s => trip.bookings.find(b => b.id === s.booking);
const refresh = () => { trip = plan && withBookings(plan, state.mine); };

let saving = Promise.resolve();
function save(key) {
  const value = structuredClone(state[key]);
  saving = saving.then(() => db.set(key, value)).catch(() => toast('Not saved. Free up space on the phone, then try again.'));
  return saving;
}
let toastTimer;
function toast(text) {
  const t = $('#toast');
  t.textContent = text; t.classList.add('on');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('on'), 4500);
}

// ---- shared pieces ----
const LABEL = { booked: 'Booked', target: 'Target (not booked)', estimate: 'Estimate', unverified: 'Unverified' };
const tag = kind => h`<span class="tag ${kind}">${LABEL[kind]}</span>`;
const fold = (id, title, body, isOpen) => h`<details class="fold" data-id="${id}" ${open.has(id) || isOpen ? 'open' : ''}><summary>${title}</summary><div>${body}</div></details>`;
const pair = (k, v) => v && h`<div><dt>${k}</dt><dd>${v}</dd></div>`;
const head = (title, side) => h`<div class="head"><h1>${title}</h1>${side}</div>`;
const cn = s => s.cn && h`<p class="cn" lang="zh-Hans">${s.cn}</p>`;
const box = (id, text, on, act = 'check') => h`<label class="check"><input type="checkbox" data-act="${act}" data-id="${id}" ${on ? 'checked' : ''}><span>${text}</span></label>`;

function travel(s) {
  const minutes = s.mins === null ? 'time unknown' : s.mins ? `${s.mins} min` : '';
  return [s.how && s.how !== 'None' && s.how, minutes].filter(Boolean).join(', ');
}

function stopCard(s, isNow) {
  const mark = state.marks[s.id], b = bookingOf(s), cost = costText(s, trip.rate), place = s.history && trip.history[s.history];
  const legs = [['walk', s.walk], ['ride', s.ride], ['wait', s.wait]].filter(x => x[1]).map(x => `${x[1]} min ${x[0]}`).join(', ');
  return h`<li class="stop ${mark || ''} ${isNow ? 'is-now' : ''}" id="s-${s.id}"><div class="card">
    <div><p class="time">${s.time}${s.optional && h`<span class="soft"> Optional</span>`}</p><h3>${s.en}</h3>${cn(s)}</div>
    <button class="tick" data-act="done" data-id="${s.id}" aria-pressed="${mark === 'done'}" aria-label="Done: ${s.en}">${icon(ICONS.tick)}</button>
    <div class="wide">${travel(s) && h`<p>${travel(s)}</p>`}${cost && h`<p class="num">${cost}</p>`}<p>${tag(stopStatus(s, b))}</p>
    ${s.caution && h`<p class="caution">${s.caution}</p>`}</div>
    <details data-id="${s.id}" ${open.has(s.id) ? 'open' : ''}><summary>${mark === 'skipped' ? 'Skipped. More' : state.notes[s.id] ? 'More, with your note' : 'More'}</summary>
      <dl>${pair('What to do', s.what)}${pair('Known for', s.known)}${pair('Start from', s.from)}${pair('Travel time (estimate)', legs)}
      ${pair('Fare', s.fare === null ? 'Unknown' : s.fare && yen(s.fare))}${pair('Other cost', s.other === null ? 'Unknown' : s.other && yen(s.other))}
      ${pair('Payment', s.pay)}${pair('Ticket or pass', s.pass)}${b && pair('Booking', h`<a href="#bookings">${b.title}: ${b.booked ? 'booked' : 'not booked yet'}</a>`)}
      ${pair('Opening', s.opening)}${pair('Photos', s.photo)}${pair('Safety', s.safety)}${pair('How sure is this', s.evidence)}
      ${place && pair('Story', h`${place.story}<br>${place.notice}<br><span class="soft">${place.status}</span>`)}</dl>
      ${s.map && h`<p>${web(s.map, 'Map')}</p>`}${s.route && h`<p>${web(s.route, 'Directions')}</p>`}${s.official && h`<p>${web(s.official, 'Official page')}</p>`}
      <label class="field">Your note<textarea rows="2" data-act="note" data-id="${s.id}">${state.notes[s.id] || ''}</textarea></label>
      <div class="btns"><button data-act="skip" data-id="${s.id}" aria-pressed="${mark === 'skipped'}">${mark === 'skipped' ? 'Undo skip' : 'Skip this stop'}</button></div>
    </details></div></li>`;
}

function tonight(d) {
  const x = trip.hotels.find(y => y.id === d.hotel);
  if (!x) return h`<div class="card"><p>${d.noHotel}</p></div>`;
  return h`<div class="card"><h3>${x.name}</h3>${x.in === d.date && h`<p>Check-in ${x.checkin}. Aim for ${x.aim}.</p>`}<p>${x.address}</p>
    <div class="btns"><button data-act="driver" data-id="${x.id}">Show address</button><a class="btn" href="tel:${x.phone}">Call</a></div></div>`;
}

const daySummary = d => h`<p>${d.area}. ${d.temp}, typical.<br>Sunrise about ${d.sunrise}, sunset about ${d.sunset}.</p>`;
const warnings = d => d.warnings.map(w => h`<p class="note">${w}</p>`);
function dayChecks(d, part) {
  const items = trip.checks[part].filter(c => c.dates.includes(d.date));
  const left = items.filter(c => !state.checks[`${d.date}:${c.id}`]).length;
  return items.length ? fold(`${part}-${d.date}`, `${part === 'morning' ? 'Before leaving' : 'Before sleep'} (${left ? left + ' left' : 'done'})`,
    items.map(c => box(`${d.date}:${c.id}`, c.text, state.checks[`${d.date}:${c.id}`]))) : '';
}
const minutesText = ms => { const m = Math.max(0, Math.round(ms / 60000)); const d = Math.floor(m / 1440), hr = Math.floor(m % 1440 / 60); return d ? `${d} d ${hr} h` : hr ? `${hr} h ${m % 60} min` : `${m} min`; };

// ---- screens ----
const screens = {
  today() {
    const real = Date.now(), auto = pickDay(trip.days, real);
    const d = trip.days.find(x => x.date === pickedDate) || auto.day;
    const live = d === auto.day && auto.phase === 'during';
    const i = trip.days.indexOf(d), t = live ? real : at(d.starts) - 1;
    const { now, next, rest } = nowNext(d.stops, state.marks, t);
    const dep = nextDeparture(trip, state.marks, live ? real : Math.max(real, at(d.starts))), depB = dep && bookingOf(dep), main = now || next;
    const urgent = sortBookings(trip.bookings).filter(b => !b.booked && b.urgency === 0);
    return h`<div class="${d.line}">${head(dayLabel(d.date, true), app.cached ? h`<span class="tag booked">Offline ready</span>` : app.cached === false && h`<span class="tag unverified">Not offline yet</span>`)}
      <div class="row"><button data-act="day" data-id="${trip.days[i - 1]?.date || ''}" ${i ? '' : 'disabled hidden'}>Day before</button>
      <button data-act="day" data-id="${trip.days[i + 1]?.date || ''}" ${i < trip.days.length - 1 ? '' : 'disabled hidden'}>Day after</button></div>
      ${!live && h`<p class="note">${auto.phase === 'before' && d === auto.day ? `The trip starts in ${minutesText(at(d.starts) - real)}.` : auto.phase === 'after' && d === auto.day ? 'The trip is over. Export your expenses and save a backup.' : 'You are looking at a different day.'}
        ${d !== auto.day && h`<br><button data-act="day" data-id="">Back to ${auto.phase === 'during' ? 'today' : dayLabel(auto.day.date)}</button>`}</p>`}
      ${auto.phase === 'before' && urgent.length > 0 && h`<h2>Book now</h2><ul class="menu">${urgent.map(b => h`<li><a href="#bookings">${b.title}${b.deadline ? `, by ${dayLabel(b.deadline.slice(0, 10))}` : ''}</a></li>`)}</ul><h2>First day</h2>`}
      ${warnings(d)}
      ${main ? h`<section class="board" aria-label="${now ? 'Now' : 'Next'}"><div class="face">
          <p class="when">${now ? 'Now' : 'Next'}, ${main.time}${live && !now && main.start ? `, in ${minutesText(at(main.start) - real)}` : ''}</p>
          <h2>${main.en}</h2>${cn(main)}${main.what && h`<p class="what">${main.what}</p>`}${main.caution && h`<p class="caution">${main.caution}</p>`}
          <p class="what">${tag(stopStatus(main, bookingOf(main)))}</p></div>
        ${now && next && h`<div class="band"><span>Next, ${next.time}</span><b>${next.en}</b></div>`}
        <div class="foot">${now && next && travel(next) && h`<p class="what">${travel(next)}</p>`}
        <div class="btns"><button class="main" data-act="done" data-id="${main.id}">Done</button><button data-act="skip" data-id="${main.id}">Skip</button></div></div></section>`
      : h`<div class="card"><h3>Nothing left today</h3><p>Pack, charge your phone and check tomorrow.</p></div>`}
      ${dep && h`<h2>Next fixed departure</h2><div class="card"><p class="time">${dayLabel(dayOf(dep).date)}, ${clock(dep.start, dep.tz)}</p><h3>${dep.en}</h3><p>From ${dep.from}</p>
        <p>${tag(stopStatus(dep, depB))}</p>${depB && h`<p>${depB.mine?.seat || depB.seat}</p>`}</div>`}
      <h2>Tonight</h2>${tonight(d)}
      ${(now ? [next, ...rest] : rest).filter(Boolean).length > 0 && h`<h2>Still to come</h2><ol class="line">${(now ? [next, ...rest] : rest).filter(Boolean).map(s => stopCard(s))}</ol>`}
      ${dayChecks(d, 'morning')}${dayChecks(d, 'evening')}
      <h2>About today</h2><div class="card">${daySummary(d)}<p>${d.note}</p>${d.safety.map(x => h`<p>${x}</p>`)}</div></div>`;
  },

  days(date) {
    const auto = pickDay(trip.days, Date.now());
    const d = trip.days.find(x => x.date === date) || trip.days.find(x => x.date === pickedDate) || auto.day;
    const cur = auto.phase === 'during' && d === auto.day ? nowNext(d.stops, state.marks, Date.now()).now : null;
    const done = d.stops.filter(s => state.marks[s.id]).length, plans = trip.backup.filter(b => b.date === d.date), bus = trip.buses.filter(b => b.date === d.date);
    return h`<div class="cal">${trip.days.map(x => h`<a class="${x.line} ${auto.phase === 'during' && x === auto.day ? 'today' : ''}" href="#days/${x.date}" ${x === d ? h`aria-current="date"` : ''} aria-label="${dayLabel(x.date, true)}, ${x.area}"><small>${x.weekday.slice(0, 3)}</small>${Number(x.date.slice(8))}</a>`)}</div>
      <div class="${d.line}" id="swipe">${head(dayLabel(d.date, true), h`<span class="soft num">${done} of ${d.stops.length}</span>`)}${daySummary(d)}${warnings(d)}
      <ol class="line">${d.stops.map(s => stopCard(s, s === cur))}</ol>
      ${dayChecks(d, 'morning')}${dayChecks(d, 'evening')}
      ${plans.length > 0 && fold('plan-' + d.date, 'Backup plan', plans.map(planCard))}${bus.length > 0 && fold('bus-' + d.date, 'Bus details', bus.map(busCard))}
      <h2>Tonight</h2>${tonight(d)}</div>`;
  },

  bookings() {
    const all = sortBookings(trip.bookings), wait = all.filter(b => !b.booked), ok = all.filter(b => b.booked);
    const card = b => h`<div class="card"><div class="row"><h3>${b.title}</h3>${tag(b.booked ? 'booked' : 'target')}</div>
      <p class="time">${dayLabel(b.date)}${b.mine?.time ? `, ${b.mine.time}` : ''}</p><p>${b.mine?.time ? 'Planned: ' : ''}${b.target}</p>
      ${b.deadline && !b.booked && h`<p class="note">Book by ${dayLabel(b.deadline.slice(0, 10))}, ${clock(b.deadline, 'Asia/Kuala_Lumpur')} Malaysia time (${clock(b.deadline, 'Asia/Tokyo')} Japan time)${at(b.deadline) < Date.now() ? '. This has passed.' : '.'}</p>`}
      ${b.advice && !b.booked && h`<p class="note">${b.advice}</p>`}
      <p class="num">${yen(b.jpy)}${b.jpy !== null && ` (${rm(b.jpy * trip.rate)})`}</p><p>${b.mine?.seat ? `Yours: ${b.mine.seat}. Planned: ` : ''}${b.seat}</p>
      ${fold('b-' + b.id, 'Details', h`<p>${b.notes}</p>${b.collect && h`<p>${b.collect}</p>`}<p>${web(b.link, 'Booking site')}</p>`)}
      <div class="btns">${b.mine ? h`<button data-act="unbook" data-id="${b.id}">Undo booked</button><button data-act="book" data-id="${b.id}">Edit</button>` : !b.booked && h`<button class="main" data-act="book" data-id="${b.id}">I booked this</button>`}</div></div>`;
    return h`${head('Bookings', h`<span class="soft">${wait.length} to do</span>`)}<h2>Not booked yet</h2><div class="list">${wait.map(card)}</div>
      <h2>Booked</h2><div class="list">${ok.map(card)}</div>
      ${trip.ticket.length > 0 && h`<h2>Paper train ticket</h2><div class="card"><dl>${trip.ticket.map(t => pair(t.k, t.v))}</dl></div>`}`;
  },

  stays() {
    const shots = id => pics.filter(p => p.owner === id).map((p, i) => h`<button data-act="shot" data-id="${p.id}">Voucher${pics.filter(q => q.owner === id).length > 1 ? ' ' + (i + 1) : ''}</button>`);
    return h`${head('Stays and flights')}<div class="list">${trip.hotels.map(x => h`<div class="card"><h3>${x.name}</h3><p>${dayLabel(x.in)} to ${dayLabel(x.out)}, ${x.nights} nights</p>
      <p class="address">${x.address}</p><p>Check-in ${x.checkin}<br>Check-out ${x.checkout}</p>${x.warning && h`<p class="note">${x.warning}</p>`}
      <div class="btns"><button data-act="driver" data-id="${x.id}">Show address</button><button data-act="copy" data-id="${x.id}">Copy address</button><a class="btn" href="tel:${x.phone}">Call ${x.phoneText}</a>${shots(x.id)}</div>
      ${fold('h-' + x.id, 'Room, cancellation and tax', h`<dl>${pair('Room', x.room)}${pair('Paid', rm(x.paid))}${pair('Free cancellation until', `${dayLabel(x.cancel.slice(0, 10))}, ${clock(x.cancel, 'Asia/Tokyo')} Japan time`)}
        ${pair('After that', x.later)}${pair('Tax', x.tax)}${pair('Access and storage', x.access)}</dl>`)}</div>`)}</div>
      <h2>Flights</h2><div class="list">${trip.flights.map(f => h`<div class="card"><div class="row"><h3>${f.no}</h3>${tag('booked')}</div><p>${dayLabel(f.date, true)}</p>
      ${f.legs.map(l => h`<p class="address num">${l.dep} ${l.from}<br>${l.arr} ${l.to}</p>`)}<p>Checked ${f.checked} kg, cabin ${f.cabin} kg</p><p class="soft">${f.note}</p></div>`)}</div>
      <div class="btns">${shots('flights')}</div>
      <h2>Vouchers</h2><p>Stored only on this phone.</p><ul class="menu">${pics.map(p => h`<li class="row"><a href="#stays" data-act="shot" data-id="${p.id}">${p.name}</a><button class="quiet" data-act="dropshot" data-id="${p.id}">Remove</button></li>`)}</ul>
      <div class="btns"><button data-act="addshots">Add voucher images</button></div>`;
  },

  money() {
    const p = pickDay(trip.days, Date.now()), d = trip.days.find(x => x.date === pickedDate) || p.day, list = state.expenses;
    const meter = (name, cat, goal) => { const x = spent(list, d.date, cat); return h`<p class="row"><span>${name}</span><span class="num">${rm(x)}${goal ? ` of ${rm(goal)}` : ', no target set'}</span></p>${goal && h`<progress class="${x > goal ? 'over' : ''}" max="${goal}" value="${Math.min(x, goal)}" aria-label="${name} spent"></progress>`}`; };
    const dates = [...new Set(list.map(e => e.date))].sort().reverse();
    return h`${head('Money')}<button class="main" data-act="spend" data-id="">Add expense</button>
      <h2>${dayLabel(d.date, true)}</h2><div class="card">${meter('Food', 'Food', d.food)}${meter('Shopping', 'Shopping', d.shopping)}<p class="row"><b>All spending</b><b class="num">${rm(spent(list, d.date))}</b></p></div>
      <h2>Your expenses</h2><p class="row"><span>Total so far</span><b class="num">${rm(spent(list))}</b></p>
      ${dates.length ? dates.map(x => fold('e-' + x, `${dayLabel(x)}, ${rm(spent(list, x))}`, h`<ul class="menu">${list.filter(e => e.date === x).map(e => h`<li><a href="#money" data-act="spend" data-id="${e.id}"><span class="row" data-w>${e.note || e.category}, ${e.method}</span>&nbsp;<span class="num">${yen(e.jpy)}</span></a></li>`)}</ul>`, x === d.date)) : h`<p class="empty">No expenses yet. Add the first one above.</p>`}
      ${list.length > 0 && h`<div class="btns"><button data-act="csv">Export as CSV</button></div>`}
      <h2>Plan</h2>${fold('budget', 'Budget by category', trip.budget.map(b => h`<p class="row"><span>${b.name}</span><span class="num">${rm(b.myr)}</span></p>`))}
      ${fold('prepaid', 'Recorded before the trip', trip.prepaid.map(e => h`<p class="row"><span>${e.item} (${e.status})</span><span class="num">${e.myr === null ? 'unknown' : rm(e.myr)}</span></p>`))}
      <p class="soft">1 yen = ${trip.rate.toFixed(4)} ringgit, your Wise rate.</p>`;
  },

  more(page) {
    const P = MORE[page];
    if (P) return h`<p><a class="btn" href="#more">Back to More</a></p><h1>${P[0]}</h1><div>${P[1]()}</div>`;
    return h`${head('More')}<ul class="menu">${Object.entries(MORE).map(([k, v]) => h`<li><a href="#more/${k}">${v[0]}</a></li>`)}</ul>`;
  },
};

const dayOf = s => trip.days.find(d => d.stops.some(x => x.id === s.id));
const planCard = b => h`<div class="card"><h3>${b.title}</h3><p class="soft">${b.when}</p><p>${b.plan}</p><p class="caution">${b.fallback}</p></div>`;
const busCard = b => h`<div class="card"><h3>${b.name}</h3><p>${dayLabel(b.date)}. ${b.target}</p><dl>${pair('Get on', b.board)}${pair('Get off', b.alight)}${pair('Fare', b.fare)}${pair('Safety', b.safety)}</dl></div>`;
const byDay = (list, card) => [...new Set(list.map(x => x.date))].map(d => fold('m-' + d, d ? dayLabel(d) : 'Any day', h`<div class="list">${list.filter(x => x.date === d).map(card)}</div>`));
const MORE = {
  sos: ['Emergency', () => h`<div class="list">${trip.sos.map(s => { const tel = /^\+?[\d-]{3,}$/.test(s.contact); return h`<div class="card"><h3>${s.title}</h3>${tel ? h`<p><a class="sos" href="tel:${s.contact.replace(/-/g, '')}">${s.contact}</a></p>` : h`<p>${s.contact}</p>`}<p>${s.action}</p><p class="${/[\u3040-\u30ff]/.test(s.phrase) ? 'phrase' : ''}">${s.phrase}</p></div>`; })}</div>`],
  todo: ['Before you go', () => { const undone = trip.todos.filter(t => !(state.checks[t.id] ?? t.done)).length; return h`<p>${undone} left</p><div class="card">${trip.todos.map(t => box(t.id, h`<b>${t.title}</b><br>${t.when}. ${t.text}`, state.checks[t.id] ?? t.done))}</div>
    <h2>Links</h2><ul>${trip.todos.filter(t => t.link).map(t => h`<li><p>${web(t.link, t.title)}</p></li>`)}</ul>`; }],
  questions: ['Not confirmed yet', () => h`<div class="list">${trip.questions.map(q => h`<p class="note">${q}</p>`)}</div>`],
  packing: ['Packing', () => [...new Set(trip.pack.map(p => p.group))].map(g => h`<h2>${g}</h2><div class="card">${trip.pack.filter(p => p.group === g).map(p => box(p.id, h`${p.text}${p.notes && h`<br><span class="soft">${p.notes}</span>`}`, state.checks[p.id]))}</div>`)],
  food: ['Food', () => h`${byDay(trip.food, f => h`<div><h3>${f.name}</h3>${cn(f)}<p>${f.time}. ${f.order}</p><p>${f.jpy === null ? 'Price unknown' : f.jpy ? `${yen(f.jpy)} (${rm(f.jpy * trip.rate)})` : ''}</p><p>${f.pay}</p><p class="soft">${f.backup}</p>${f.hours && h`<p class="soft">${f.hours}</p>`}</div>`)}
    <h2>Optional treats</h2><div class="list">${trip.wish.map(w => h`<div class="card"><h3>${dayLabel(w.date)}, ${w.area}</h3><p>${w.items}</p><p>${w.rule}</p><p class="soft">${w.notes}</p></div>`)}</div>`],
  shopping: ['Shopping', () => h`<div class="card">${trip.shop.map(s => box(s.id, h`<b>${s.item}</b>, ${s.myr ? rm(s.myr) : 'no amount set'}<br>${dayLabel(s.date)}, ${s.city}. ${s.notes}`, state.checks[s.id]))}</div>`],
  backup: ['Backup plans', () => h`<div class="list">${trip.backup.map(planCard)}</div>`],
  passes: ['Transport passes', () => h`<div class="list">${trip.passes.map(p => h`<div class="card"><h3>${p.name}</h3><p>${p.date}. ${yen(p.jpy)}${p.single ? `, single fares about ${yen(p.single)}` : ''}</p><p class="caution">${p.decision}</p><p>${p.covers}</p><p class="soft">${p.where}</p><p>${web(p.link, 'Official page')}</p></div>`)}</div><h2>Lake buses</h2><div class="list">${trip.buses.map(busCard)}</div>`],
  tax: ['Tax refund', () => h`<div class="list">${trip.tax.map(t => h`<div class="card"><h3>${t.when}</h3><p>${t.action}</p>${t.notes && h`<p class="soft">${t.notes}</p>`}${web(t.link, 'Open the guide')}</div>`)}</div>`],
  history: ['Place stories', () => h`<p>Traditions and background, not all checked.</p>${Object.values(trip.history).map((p, i) => fold('y-' + i, p.name, h`${cn(p)}<p>${p.story}</p><p>${p.notice}</p><p class="soft">${p.status}</p><p>${web(p.link, 'Source')}</p>`))}`],
  data: ['Trip data and backup', () => h`<div class="card"><h3>Trip data</h3><p>Made ${new Date(trip.made).toLocaleString('en-GB')}. Importing a new file keeps your ticks, notes, bookings and expenses.</p><div class="btns"><button data-act="import">Import trip data</button></div></div><br>
    <div class="card"><h3>Backup</h3><p>Saves everything in one file, including voucher images. Keep it private.</p><div class="btns"><button class="main" data-act="backup">Save a backup</button><button data-act="restore">Restore from backup</button></div></div><br>
    <div class="card"><h3>This app</h3><p>${app.cached ? 'Offline ready.' : 'Not stored for offline use yet. Open it once with internet.'}<br>Version ${app.version || 'unknown'}</p><p id="persist"></p></div>`],
};

// ---- drawing ----
const TABS = [['today', 'Today'], ['days', 'Days'], ['bookings', 'Bookings'], ['stays', 'Stays'], ['money', 'Money'], ['more', 'More']];
let shown = '';
const route = () => location.hash.slice(1).split('/');
function draw() {
  const [name, arg] = route(), key = screens[name] ? name : 'today', here = key + '/' + (arg || '');
  $('#nav').hidden = !trip;
  bar();
  if (!trip) { main.innerHTML = welcome().s; return; }
  const focus = main.contains(document.activeElement) && document.activeElement.dataset;
  main.innerHTML = screens[key](arg).s;
  $('#nav').innerHTML = h`${TABS.map(([k, t]) => h`<a href="#${k}" ${k === key ? h`aria-current="page"` : ''}>${icon(ICONS[k])}${t}</a>`)}`.s;
  if (here !== shown) { scrollTo(0, 0); if (shown) main.focus({ preventScroll: true }); shown = here; }
  else if (focus?.act) main.querySelector(`[data-act="${focus.act}"][data-id="${CSS.escape(focus.id || '')}"]`)?.focus({ preventScroll: true });
  if (arg === 'data') navigator.storage?.persisted?.().then(ok => { const p = $('#persist'); if (p) p.textContent = ok ? 'The phone has agreed to keep this data.' : 'The phone may clear this data if storage runs out. Save a backup often.'; });
}
const installed = () => navigator.standalone === true || matchMedia('(display-mode: standalone)').matches;
const isPhone = () => /iPhone|iPad/.test(navigator.userAgent);
function welcome() {
  if (isPhone() && !installed()) return h`<h1>Add this app to your Home Screen</h1><ol><li><p>Tap the Share button in Safari.</p></li><li><p>Choose Add to Home Screen, then Add.</p></li><li><p>Close Safari and open Trip from the new icon.</p></li></ol><p class="note">Import your trip only after opening it from the icon. Safari and the icon keep separate storage.</p>`;
  return h`<h1>Import your trip</h1><p>Choose the trip-data.json file you copied to this phone. It stays on this phone.</p><div class="btns"><button class="main" data-act="import">Import trip data</button><button data-act="restore">Restore from backup</button></div>
    <p class="soft">${app.cached ? 'The app itself is stored for offline use.' : 'Storing the app for offline use. Stay online for a moment.'}</p>`;
}
function bar() { $('#bar').innerHTML = waiting ? h`<div class="note">A new version is ready. Your data stays as it is.<br><button data-act="update">Update now</button></div>`.s : ''; }

function ask(content, full) {
  dialog.className = full ? 'full' : ''; dialog.innerHTML = content.s;
  if (!dialog.open) dialog.showModal();
}
const confirmBox = (title, text, yes, act) => ask(h`<h2>${title}</h2><p>${text}</p><div class="btns"><button data-act="close">Cancel</button><button class="bad" data-act="${act}">${yes}</button></div>`);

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
const stamp = () => new Date().toISOString().slice(0, 16).replace(/[:T]/g, '-');
function owner(name) {
  if (/flight/i.test(name)) return 'flights';
  return plan?.hotels.find(x => name.toLowerCase().includes(x.city.toLowerCase()))?.id || '';
}
let restoring = null;

// ---- actions ----
const mark = (id, value) => { if (state.marks[id] === value) delete state.marks[id]; else state.marks[id] = value; save('marks'); draw(); };
const actions = {
  done: id => mark(id, 'done'),
  skip: id => mark(id, 'skipped'),
  day: id => { pickedDate = id || null; draw(); scrollTo(0, 0); },
  close: () => dialog.close(),
  update: () => waiting?.postMessage('update'),
  driver: id => { const x = trip.hotels.find(y => y.id === id), t = trip.sos.find(s => /taxi/i.test(s.title)); ask(h`<div class="row"><h2>Show the driver</h2><button data-act="close">Close</button></div>${t && h`<p class="phrase" lang="ja">${t.phrase}</p>`}<p class="address">${x.name}</p><p class="address">${x.address}</p><p class="address">${x.phoneText}</p>`, true); },
  copy: async id => { const x = trip.hotels.find(y => y.id === id); try { await navigator.clipboard.writeText(`${x.name}, ${x.address}`); toast('Address copied'); } catch { toast('Copying is not allowed here. Press and hold the address instead.'); } },
  shot: id => { const p = pics.find(x => x.id === id); if (!urls.has(id)) urls.set(id, URL.createObjectURL(new Blob([p.data], { type: p.type }))); ask(h`<div class="row"><button data-act="zoom">Zoom</button><button data-act="close">Close</button></div><div class="shot"><img src="${urls.get(id)}" alt="${p.name}"></div>`, true); },
  zoom: () => $('.shot').classList.toggle('zoom'),
  addshots: async () => {
    const files = (await choose('image/*', true)).filter(f => /^image\/(png|jpeg|webp|gif|heic|heif)$/.test(f.type));
    if (!files.length) return;
    const list = await Promise.all(files.map(async f => ({ id: crypto.randomUUID(), name: f.name.replace(/\.\w+$/, ''), type: f.type, owner: owner(f.name), data: await f.arrayBuffer() })));
    try { await db.putVouchers(list); pics = await db.vouchers(); draw(); toast(list.length === 1 ? '1 voucher added' : `${list.length} vouchers added`); } catch { toast('Not saved. Free up space on the phone, then try again.'); }
  },
  dropshot: id => confirmBox('Remove this voucher?', `${pics.find(p => p.id === id).name} will be deleted from this phone.`, 'Remove', 'dropshot2:' + id),
  dropshot2: async id => { await db.dropVoucher(id); pics = pics.filter(p => p.id !== id); dialog.close(); draw(); },
  book: id => {
    const b = trip.bookings.find(x => x.id === id), s = trip.days.flatMap(d => d.stops).find(x => x.id === b.stop);
    ask(h`<h2>${b.title}</h2><form data-form="book" data-id="${id}">${s?.start && h`<label class="field">Confirmed start time<input type="time" name="time" value="${b.mine?.time || clock(s.start, s.tz)}" required></label>`}
      <label class="field">Seat or note<input name="seat" value="${b.mine?.seat || ''}" autocomplete="off"></label><p class="soft">Local time in Japan. The calendar file still shows the planned time.</p>
      <div class="btns"><button type="button" data-act="close">Cancel</button><button class="main">Save as booked</button></div></form>`);
  },
  unbook: id => { delete state.mine[id]; save('mine'); refresh(); draw(); },
  spend: id => {
    const e = state.expenses.find(x => x.id === id), p = pickDay(trip.days, Date.now());
    const today = p.phase === 'during' ? p.day.date : new Date().toLocaleDateString('en-CA');
    const radios = (name, list, on) => list.map(x => h`<label><input type="radio" name="${name}" value="${x}" ${x === on ? 'checked' : ''}><span>${x}</span></label>`);
    ask(h`<h2>${e ? 'Edit expense' : 'Add expense'}</h2><form data-form="spend" data-id="${id}"><label class="field amount">Yen<input name="jpy" inputmode="numeric" pattern="[0-9,]*" autocomplete="off" required value="${e?.jpy ?? ''}" autofocus></label><p class="num" id="myr">${rm(e?.myr || 0)}</p>
      <fieldset class="pick"><legend>Category</legend>${radios('category', ['Food', 'Shopping', 'Transport', 'Attractions', 'Hotel', 'Other'], e?.category || last.category)}</fieldset>
      <fieldset class="pick"><legend>Paid with</legend>${radios('method', ['Cash', 'Suica', 'Wise', 'Card'], e?.method || last.method)}</fieldset>
      <label class="field">Note<input name="note" value="${e?.note || ''}" autocomplete="off"></label><label class="field">Date<input type="date" name="date" value="${e?.date || pickedDate || today}" required></label>
      <div class="btns"><button type="button" data-act="close">Cancel</button><button class="main">Save expense</button></div>${e && h`<div class="btns"><button type="button" class="bad" data-act="unspend" data-id="${id}">Delete expense</button></div>`}</form>`);
  },
  unspend: id => { const e = state.expenses.find(x => x.id === id); confirmBox('Delete this expense?', `${yen(e.jpy)}, ${e.note || e.category}, ${dayLabel(e.date)}.`, 'Delete expense', 'unspend2:' + id); },
  unspend2: id => { state.expenses = state.expenses.filter(e => e.id !== id); save('expenses'); dialog.close(); draw(); toast('Expense deleted'); },
  csv: () => give(`trip-expenses-${stamp()}.csv`, toCsv(state.expenses), 'text/csv'),
  import: async () => {
    const data = await readJson(checkTrip);
    if (!data) return;
    try { await db.set('trip', data); } catch { toast('Not saved. Free up space on the phone, then try again.'); return; }
    plan = data; refresh(); navigator.storage?.persist?.();
    const ids = new Set(trip.days.flatMap(d => d.stops.map(s => s.id))), lost = Object.keys(state.marks).filter(id => !ids.has(id)).length;
    draw(); toast(lost ? `Imported. ${lost} ticked stops are no longer in the plan.` : 'Trip data imported');
  },
  backup: async () => {
    const list = await Promise.all(pics.map(async p => ({ ...p, data: await b64(p.data) })));
    if (await give(`trip-backup-${stamp()}.json`, JSON.stringify({ app: 'trip-backup', format: 1, made: new Date().toISOString(), trip: plan, state, vouchers: list }), 'application/json')) toast('Backup made. Check that it is in Files.');
  },
  restore: async () => {
    const data = await readJson(checkBackup);
    if (!data) return;
    restoring = data;
    if (!trip) return actions.restore2();
    confirmBox('Replace everything?', `Ticks, notes, expenses and vouchers on this phone will be replaced by the backup from ${new Date(data.made).toLocaleString('en-GB')}.`, 'Replace', 'restore2');
  },
  restore2: async () => {
    try {
      const fresh = { ...structuredClone(KEYS), ...Object.fromEntries(Object.keys(KEYS).filter(k => restoring.state[k]).map(k => [k, restoring.state[k]])) };
      const list = (restoring.vouchers || []).filter(v => /^image\//.test(v.type)).map(v => ({ ...v, data: unb64(v.data) }));
      await saving;
      await db.replaceAll({ ...fresh, ...(restoring.trip && { trip: restoring.trip }) }, list);
      state = fresh; plan = restoring.trip || null; pics = await db.vouchers();
      refresh(); if (dialog.open) dialog.close(); draw(); toast('Backup restored');
    } catch { toast('The backup could not be restored. Nothing was changed.'); }
  },
};

document.addEventListener('click', e => {
  const el = e.target.closest('[data-act]');
  if (!el || el.matches('input, textarea')) return;
  if (el.tagName === 'A') e.preventDefault();
  const [act, id] = el.dataset.act.split(':');
  actions[act]?.(id ?? el.dataset.id);
});
document.addEventListener('change', e => {
  const { act, id } = e.target.dataset;
  if (act === 'check') { state.checks[id] = e.target.checked; save('checks'); draw(); }
});
document.addEventListener('input', e => {
  const { act, id } = e.target.dataset;
  if (act === 'note') { if (e.target.value.trim()) state.notes[id] = e.target.value; else delete state.notes[id]; save('notes'); }
  if (e.target.name === 'jpy') $('#myr').textContent = rm((Number(e.target.value.replace(/\D/g, '')) || 0) * trip.rate);
});
document.addEventListener('submit', e => {
  e.preventDefault();
  const f = Object.fromEntries(new FormData(e.target)), { form, id } = e.target.dataset;
  if (form === 'book') { state.mine[id] = { time: f.time || '', seat: f.seat.trim() }; save('mine'); refresh(); toast('Saved as booked'); }
  if (form === 'spend') {
    const jpy = Number(f.jpy.replace(/\D/g, ''));
    if (!jpy) { toast('Enter the amount in yen.'); return; }
    const old = state.expenses.find(x => x.id === id);
    const x = { id: old?.id || crypto.randomUUID(), at: old?.at || new Date().toISOString(), date: f.date, jpy, myr: Math.round(jpy * trip.rate * 100) / 100, category: f.category, method: f.method, note: f.note.trim() };
    state.expenses = old ? state.expenses.map(y => (y === old ? x : y)) : [...state.expenses, x];
    last = { category: f.category, method: f.method }; save('expenses'); toast(`${yen(jpy)} saved`);
  }
  dialog.close(); draw();
});
document.addEventListener('toggle', e => { const id = e.target.dataset?.id; if (id && e.target.tagName === 'DETAILS') e.target.open ? open.add(id) : open.delete(id); }, true);
addEventListener('hashchange', draw);

// Swipe between days. The calendar buttons do the same for anyone who cannot swipe.
let touch = null;
main.addEventListener('touchstart', e => { touch = e.touches.length === 1 && !e.target.closest('textarea') && $('#swipe') ? { x: e.touches[0].clientX, y: e.touches[0].clientY } : null; }, { passive: true });
main.addEventListener('touchend', e => {
  if (!touch || !e.changedTouches[0]) return;
  const dx = e.changedTouches[0].clientX - touch.x, dy = e.changedTouches[0].clientY - touch.y, edge = touch.x < 28; // leave iOS edge-swipe alone
  touch = null;
  if (edge || Math.abs(dx) < 70 || Math.abs(dy) > Math.abs(dx) * 0.5) return;
  const i = trip.days.findIndex(d => main.querySelector('.cal [aria-current]')?.hash.endsWith(d.date)) + (dx < 0 ? 1 : -1);
  if (trip.days[i]) location.hash = 'days/' + trip.days[i].date;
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
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (had) location.reload(); });
  const ready = await navigator.serviceWorker.ready;
  app = (await status(ready.active)) || app;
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
    plan = t || null;
    Object.keys(KEYS).forEach((k, i) => { if (rest[i]) state[k] = rest[i]; });
    pics = await db.vouchers();
    refresh();
  } catch { main.innerHTML = h`<h1>Your data could not be opened</h1><p>Close the app fully and open it again. Nothing has been deleted.</p>`.s; return; }
  draw();
  offline().catch(() => {});
  setInterval(redraw, 30000);
  document.addEventListener('visibilitychange', redraw);
}
start();
