// Pure trip logic: no DOM, no storage. All comparisons use absolute instants, so the
// phone's own time zone never matters; times are only shown in the zone of the place.

export const at = iso => (iso ? Date.parse(iso) : null);

export function clock(iso, tz) {
  return new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: tz }).format(new Date(iso));
}

/** The date on the wall at a place, as 2030-02-01. */
export const localDate = (when, tz) => new Intl.DateTimeFormat('sv-SE', { dateStyle: 'short', timeZone: tz }).format(new Date(when));

/** A date and a clock time at a place, as an absolute instant. */
export function instant(date, time, tz) {
  const show = new Intl.DateTimeFormat('sv-SE', { dateStyle: 'short', timeStyle: 'medium', timeZone: tz }), want = Date.parse(`${date}T${time}:00Z`);
  const off = ms => Date.parse(show.format(ms).replace(' ', 'T') + 'Z') - ms;
  return new Date(want - off(want - off(want))).toISOString();
}

export function dayLabel(date, long) {
  const d = new Date(date + 'T00:00:00Z');
  return new Intl.DateTimeFormat('en-GB', { weekday: long ? 'long' : 'short', day: 'numeric', month: long ? 'long' : 'short', timeZone: 'UTC' }).format(d).replace(',', '');
}

export function duration(ms) {
  const m = Math.max(0, Math.round(ms / 60000)), d = Math.floor(m / 1440), hr = Math.floor(m % 1440 / 60);
  return d ? `${d} ${d === 1 ? 'day' : 'days'}${hr ? ` ${hr} h` : ''}` : hr ? `${hr} h${m % 60 ? ` ${m % 60} min` : ''}` : `${m} min`;
}

/** Which trip day is it? Days overlap or leave gaps when the zone changes; the latest started day wins. */
export function pickDay(days, now) {
  if (now < at(days[0].starts)) return { day: days[0], phase: 'before' };
  const last = days[days.length - 1];
  if (now >= at(last.ends)) return { day: last, phase: 'after' };
  return { day: days.filter(d => at(d.starts) <= now).pop(), phase: 'during' };
}

/** Now and next. The clock decides where you should be; a tick or a skip moves you on early. */
export function nowNext(stops, marks, now) {
  const open = s => !marks[s.id];
  let base = -1;
  stops.forEach((s, i) => { if (s.start && at(s.start) <= now) base = i; });
  let cur = -1;
  if (base >= 0) {
    const s = stops[base];
    if (open(s) && !(s.end && at(s.end) <= now)) cur = base;
    else for (let i = base + 1; i < stops.length && !stops[i].start; i++) if (open(stops[i])) { cur = i; break; }
  }
  const from = Math.max(cur, base) + 1;
  const rest = stops.slice(from).filter(open);
  return { now: cur >= 0 ? stops[cur] : null, next: rest[0] || null, rest: rest.slice(1) };
}

const minutes = t => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));

/** When to set off for a stop: the first timed departure on the way, or its start minus the travel time.
    A stop that is itself a ride has no such time when its own start is the departure. */
export function leaveAt(stop) {
  const routes = stop.routes || [], ride = routes.find(r => r.depart);
  if (!stop.start) return null;
  if (ride) {
    const early = (minutes(clock(stop.start, stop.tz)) - minutes(ride.depart) + 1440) % 1440;
    return early && early < 720 ? { at: at(stop.start) - early * 60000, ride: ride.mode } : null;
  }
  const mins = ['train', 'bus', 'tram', 'flight'].includes(stop.kind) ? 0 : routes.reduce((a, r) => a + (r.mins || 0), 0);
  return mins ? { at: at(stop.start) - mins * 60000, ride: '' } : null;
}

/** Where the sun is, for the colour of the sky at the top of the day. */
export function skyAt(day, now, tz = 'Asia/Tokyo') {
  const t = minutes(clock(now, tz)), up = minutes(day.sunrise), down = minutes(day.sunset);
  if (t < up - 40 || t > down + 50) return 'night';
  if (t < up + 50) return 'dawn';
  return t > down - 60 ? 'dusk' : 'day';
}

/** Cards you confirmed on the phone, laid over the imported plan without changing the plan. */
export function withMine(trip, mine) {
  const wallet = trip.wallet.map(c => mine[c.id] ? { ...c, booked: true, mine: mine[c.id] } : c);
  const byStop = new Map(wallet.filter(c => c.stop).map(c => [c.stop, c]));
  const days = trip.days.map(d => ({
    ...d, stops: d.stops.map(s => {
      const card = byStop.get(s.id), time = card?.mine?.time;
      if (!card) return s;
      if (!time || !s.start) return { ...s, card: card.id };
      const shift = (minutes(time) - minutes(clock(s.start, s.tz))) * 60000;
      const move = iso => iso && new Date(at(iso) + shift).toISOString();
      return { ...s, card: card.id, start: move(s.start), end: move(s.end), remind: s.remind && { ...s.remind, at: move(s.remind.at) } };
    }).sort((a, b) => at(a.start) - at(b.start)), // a ticket for another time also changes the order
  }));
  return { ...trip, wallet, days };
}

/** What you saved for places that a newer trip file no longer has. It stays stored, so it must stay visible. */
export function leftOver(plan, state, pics) {
  const stops = new Set(plan.days.flatMap(d => d.stops.map(s => s.id))), cards = new Set(plan.wallet.map(c => c.id));
  return {
    notes: Object.entries(state.notes).filter(([id]) => !stops.has(id)).map(x => x[1]),
    bookings: Object.entries(state.mine).filter(([id]) => !cards.has(id)).map(x => x[1]),
    pics: pics.filter(p => p.owner && !cards.has(p.owner)),
  };
}

const icsText = v => String(v || '').replace(/([\\;,])/g, '\\$1').replace(/\n/g, '\\n');
const icsTime = ms => new Date(ms).toISOString().replace(/[-:]|\.\d+/g, '');
/** Calendar lines hold 75 bytes; longer ones go on after a line break and a space. */
function icsFold(line) {
  const out = [];
  let cur = '', size = 0;
  for (const ch of line) {
    const n = new TextEncoder().encode(ch).length;
    if (size + n > 73) { out.push(cur); cur = ' '; size = 1; }
    cur += ch; size += n;
  }
  return [...out, cur].join('\r\n');
}
/** Calendar events for everything you changed or added in the app: {uid: event text, or '' when it has no alarm any more}. */
function myEvents(trip, state, card) {
  const list = new Map(), add = (uid, on, title, from, to, place, about, mins, say) => list.set(uid, !on ? '' : ['BEGIN:VEVENT', `UID:${uid}@trip.local`, `DTSTAMP:${icsTime(at(trip.made))}`, `DTSTART:${icsTime(from)}`, `DTEND:${icsTime(to)}`,
    `SUMMARY:${icsText(title)}`, `LOCATION:${icsText(place)}`, `DESCRIPTION:${icsText(about)}`, 'BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${icsText(say)}`, `TRIGGER:-PT${Math.max(0, mins)}M`, 'END:VALARM', 'END:VEVENT'].map(icsFold).join('\r\n') + '\r\n');
  for (const s of trip.days.flatMap(d => d.stops)) if (s.touched) {
    const c = card.get(s.card), start = at(s.start);
    add(s.id, (s.remind || c) && !card.get(s.book)?.booked, (c && !c.booked ? 'NOT BOOKED YET: ' : '') + s.title, start, at(s.end) || start + 18e5, s.facts.addressJa?.v || s.ja, s.do, s.remind ? Math.round((start - at(s.remind.at)) / 60000) : 60, s.remind?.text || s.title);
  }
  for (const c of trip.wallet) if (c.touched) add(c.id + '-deadline', c.deadline && !c.booked, `Book by now: ${c.title}`, at(c.deadline) - 18e5, at(c.deadline), '', c.advice, 1440, `Book ${c.title} by tomorrow`);
  for (const t of trip.todos || []) if (t.touched) add(t.id + '-todo', t.due && !(state.checks[t.id] ?? t.done), t.title, at(t.due) - 18e5, at(t.due), '', t.text, 60, t.title);
  return list;
}

/** The calendar file with what you did on this phone: booked cards lose their warnings and take the time on your ticket,
    and whatever you changed, added or removed in the plan is changed here too. */
export function myCalendar(ics, trip, state) {
  const card = new Map(trip.wallet.map(c => [c.id, c])), stops = new Map(trip.days.flatMap(d => d.stops.map(s => [s.id, s])));
  const stampOf = (iso, tz) => new Intl.DateTimeFormat('sv-SE', { dateStyle: 'short', timeStyle: 'medium', timeZone: tz }).format(new Date(iso)).replace(/[-:]/g, '').replace(' ', 'T');
  const mine = myEvents(trip, state, card), inFile = new Set(), gone = (list, id) => state.edits?.[list]?.[id]?.gone;
  const kept = ics.replace(/BEGIN:VEVENT[\s\S]*?END:VEVENT\r\n/g, block => {
    const uid = /UID:(.*)@trip\.local/.exec(block)?.[1] || '', s = stops.get(uid), c = s?.card && card.get(s.card);
    inFile.add(uid);
    if (mine.has(uid)) return mine.get(uid);
    if (gone('stops', uid) || (uid.endsWith('-deadline') && gone('wallet', uid.slice(0, -9))) || (uid.endsWith('-todo') && gone('todos', uid.slice(0, -5)))) return '';
    if (uid.endsWith('-deadline') && card.get(uid.slice(0, -9))?.booked) return '';
    if (s?.book && card.get(s.book)?.booked) return '';
    if (uid.endsWith('-todo') && state.checks[uid.slice(0, -5)]) return '';
    if (!c?.mine) return block;
    const put = (line, iso, tz) => { if (iso) block = block.replace(new RegExp(`(${line};TZID=[^:]*:)\\d{8}T\\d{6}`), `$1${stampOf(iso, tz)}`); };
    put('DTSTART', s.start, s.tz); put('DTEND', s.end, s.tzEnd);
    return block.replace('SUMMARY:NOT BOOKED YET: ', 'SUMMARY:');
  });
  return kept.replace(/END:VCALENDAR/, () => [...mine].filter(([uid]) => !inFile.has(uid)).map(x => x[1]).join('') + 'END:VCALENDAR');
}

/** Cards to show on a day: hotel cards for the whole stay, tickets on the days they are used. */
export const cardsOn = (wallet, date) => wallet.filter(c => c.days[0] <= date && date <= c.days[1]);

/** One day of the workbook next to the plan as it is now, your own edits included: [{kind, was, now, from, to}].
    kind: same, time, name, new, in (from another day), out (to another day) or gone. was and now are {time, title}; from and to are dates. */
export function against(trip, d) {
  const was = new Map(trip.days.flatMap(x => (x.was || []).map(s => [s.id, { ...s, date: x.date }]))), now = new Map(trip.days.flatMap(x => x.stops.map(s => [s.id, x.date])));
  const rows = d.stops.map(s => {
    const o = was.get(s.id), n = { time: s.start ? clock(s.start, s.tz) : '', title: s.title }, row = { id: s.id, was: o && { time: o.time, title: o.title }, now: n };
    return !o ? { ...row, kind: 'new' } : o.date !== d.date ? { ...row, kind: 'in', from: o.date } : { ...row, kind: o.time !== n.time ? 'time' : o.title !== n.title ? 'name' : 'same' };
  });
  let before = ''; // what left this day stands where it was in the workbook
  for (const o of d.was || []) {
    if (!rows.some(r => r.id === o.id)) rows.splice(rows.findIndex(r => r.id === before) + 1, 0, { id: o.id, was: { time: o.time, title: o.title }, now: null, ...(now.has(o.id) ? { kind: 'out', to: now.get(o.id) } : { kind: 'gone' }) });
    before = o.id;
  }
  return rows;
}

/** Everything with a clock attached, soonest first. Done, skipped and booked things drop out; overdue ones stay. */
export function reminders(trip, state, now) {
  const list = [], home = trip.settings?.homeZone || 'Asia/Kuala_Lumpur';
  const booked = new Set(trip.wallet.filter(c => c.booked).map(c => c.id)); // a stop that is only for booking is then finished
  for (const d of trip.days) for (const s of d.stops) if (s.remind && !state.marks[s.id] && !booked.has(s.book)) list.push({ id: 'r-' + s.id, at: at(s.remind.at), until: at(s.start), text: s.remind.text, stop: s.id, date: d.date, tz: s.tz });
  for (const c of trip.wallet) if (c.deadline && !c.booked) list.push({ id: 'd-' + c.id, at: at(c.deadline), until: at(c.days[0] + 'T15:00:00Z'), text: `Book ${c.title}`, card: c.id, tz: home, deadline: true });
  for (const t of trip.todos) if (t.due && !(state.checks[t.id] ?? t.done)) list.push({ id: 't-' + t.id, at: at(t.due), until: Infinity, text: t.title, todo: t.id, tz: home, deadline: true });
  return list.filter(r => r.until > now).sort((a, b) => a.at - b.at);
}

/** An amount with its symbol. The two everyday currencies come from the trip, see refresh() in app.js. */
export const cash = (n, c) => { const s = Math.abs(n).toLocaleString('en-US', { minimumFractionDigits: c.decimals, maximumFractionDigits: c.decimals }); return (n < 0 && /[1-9]/.test(s) ? '-' : '') + c.symbol + s; };
export const signs = { home: { symbol: 'RM', decimals: 2 }, local: { symbol: '¥', decimals: 0 } };
export const yen = n => cash(n, signs.local);
export const rm = n => cash(n, signs.home);

export function spent(expenses, date, category) {
  return expenses.filter(e => (!date || e.date === date) && (!category || e.category === category)).reduce((a, e) => a + e.myr, 0);
}

/** rows: [date, type, category, amount, currency, value at home, wallet, to, note] */
export function toCsv(rows, home = 'MYR') {
  // A leading = + - @ would run as a formula when the file is opened in Excel.
  const cell = v => { const s = String(v ?? ''); return `"${(typeof v === 'string' && /^[=+\-@\t]/.test(s) ? "'" + s : s).replaceAll('"', '""')}"`; };
  return '\uFEFF' + [['Date', 'Type', 'Category', 'Amount', 'Currency', home, 'Wallet', 'To', 'Note'], ...rows].map(r => r.map(cell).join(',')).join('\r\n') + '\r\n';
}

export function checkTrip(t) {
  if (!t || typeof t !== 'object') return 'This file is not trip data.';
  if (t.app === 'trip-backup') return 'This is a backup file. Use Restore from backup instead.';
  if (t.format !== 2) return 'This file was not made for this version of the app. Make it again on the computer.';
  const lists = ['days', 'wallet', 'todos', 'budget', 'prepaid', 'shop', 'pack', 'sos', 'phrases', 'tax', 'passes', 'notes', 'decide'];
  if (lists.some(k => !Array.isArray(t[k])) || !t.days.length || !t.checks || !t.stories || !t.photos || !(t.rate > 0)) return 'This trip file is incomplete. Make it again on the computer.';
  return '';
}

/** Open the encrypted trip file from the app's own page. A wrong code or a changed file throws. */
export async function unlock(bytes, code) {
  const clean = code.toUpperCase().replace(/O/g, '0').replace(/[IL]/g, '1').replace(/[^0-9A-Z]/g, '');
  const raw = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('trip-app:' + clean));
  const key = await crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['decrypt']);
  const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: bytes.slice(5, 17), additionalData: bytes.slice(0, 5) }, key, bytes.slice(17));
  return JSON.parse(new TextDecoder().decode(plain));
}

/** The single file for the phone: trip, vouchers, photos, calendar and PDF. A plain trip file also works. */
export function checkImport(p) {
  if (p?.app !== 'trip-pack') return checkTrip(p);
  const fine = (list, type) => Array.isArray(list) && list.every(x => x && typeof x.data === 'string' && type.test(x.type));
  if (p.format !== 2 || !fine(p.vouchers, /^image\//) || !fine(p.photos, /^image\//) || !fine(p.files, /^(text\/calendar|application\/pdf)$/)) return 'This trip file is damaged or old. Make it again on the computer.';
  return checkTrip(p.trip);
}

export function checkBackup(b) {
  if (!b || b.app !== 'trip-backup' || b.format !== 2 || !b.state || typeof b.state !== 'object') return 'This file is not a backup from this app.';
  if (b.trip) { const bad = checkTrip(b.trip); if (bad) return bad; }
  const { expenses, moves, edits } = b.state, plain = x => x && typeof x === 'object' && !Array.isArray(x), row = (x, ...n) => plain(x) && x.id && x.date && n.every(Number.isFinite);
  if (expenses && !(Array.isArray(expenses) && expenses.every(x => row(x, x?.amount ?? x?.jpy, x?.myr)))) return 'The expenses in this backup are damaged.';
  if (moves && !(Array.isArray(moves) && moves.every(x => row(x, x?.out, x?.in)))) return 'The money moves in this backup are damaged.';
  if (edits && !(plain(edits) && Object.values(edits).every(l => plain(l) && Object.values(l).every(plain)))) return 'Your changes in this backup are damaged.';
  return '';
}
