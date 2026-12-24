// Pure trip logic: no DOM, no storage. All comparisons use absolute instants, so the
// phone's own time zone never matters; times are only shown in the zone of the place.

export const at = iso => (iso ? Date.parse(iso) : null);

export function clock(iso, tz) {
  return new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: tz }).format(new Date(iso));
}

export function dayLabel(date, long) {
  const d = new Date(date + 'T00:00:00Z');
  return new Intl.DateTimeFormat('en-GB', { weekday: long ? 'long' : 'short', day: 'numeric', month: 'short', timeZone: 'UTC' }).format(d).replace(',', '');
}

/** Which trip day is it? Days overlap or leave gaps when the zone changes; the latest started day wins. */
export function pickDay(days, now) {
  if (now < at(days[0].starts)) return { day: days[0], phase: 'before' };
  const last = days[days.length - 1];
  if (now >= at(last.ends)) return { day: last, phase: 'after' };
  return { day: days.filter(d => at(d.starts) <= now).pop(), phase: 'during' };
}

/** Now and next. Ticks move stops without a clock time forward; the clock moves the rest. */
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

/** Next flight, train or bus with a fixed time, on any day. */
export function nextDeparture(trip, marks, now) {
  const kind = new Map(trip.bookings.map(b => [b.id, b.kind]));
  return trip.days.flatMap(d => d.stops).find(s => s.start && at(s.start) > now && !marks[s.id]
    && (s.flight || ['train', 'bus'].includes(kind.get(s.booking)))) || null;
}

/** One honest status per stop. An estimate is never shown as confirmed. */
export function stopStatus(stop, booking) {
  if (stop.flight || booking?.booked) return 'booked';
  if (booking || stop.target) return 'target';
  if (stop.routeOpen || [stop.mins, stop.fare, stop.other].includes(null)) return 'unverified';
  return 'estimate';
}

/** Apply what you confirmed on the phone on top of the imported plan, without changing the plan. */
export function withBookings(trip, mine) {
  const bookings = trip.bookings.map(b => mine[b.id] ? { ...b, booked: true, mine: mine[b.id] } : b);
  const byId = new Map(bookings.map(b => [b.id, b]));
  const days = trip.days.map(d => ({
    ...d, stops: d.stops.map(s => {
      const time = byId.get(s.booking)?.mine?.time;
      if (!time || !s.start) return s;
      const mins = t => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
      const shift = (mins(time) - mins(clock(s.start, s.tz))) * 60000;
      const move = iso => iso && new Date(at(iso) + shift).toISOString();
      const start = move(s.start), end = move(s.end);
      return { ...s, start, end, time: end ? `${time}–${clock(end, s.tzEnd)}` : time };
    }),
  }));
  return { ...trip, bookings, days };
}

export function sortBookings(bookings) {
  const key = b => [b.booked ? 1 : 0, b.urgency, b.deadline || '9', b.date];
  return [...bookings].sort((a, b) => {
    const x = key(a), y = key(b);
    for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) return x[i] < y[i] ? -1 : 1;
    return 0;
  });
}

export const yen = n => (n === null ? 'price unknown' : '¥' + Math.round(n).toLocaleString('en-US'));
export const rm = n => 'RM' + n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export function costText(stop, rate) {
  const parts = [stop.fare, stop.other];
  const known = parts.reduce((a, n) => a + (n || 0), 0);
  const unknown = parts.includes(null);
  if (!known) return unknown ? 'Cost unknown' : '';
  return `${yen(known)} (${rm(known * rate)})${unknown ? ' + unknown' : ''}`;
}

export function spent(expenses, date, category) {
  return expenses.filter(e => (!date || e.date === date) && (!category || e.category === category)).reduce((a, e) => a + e.myr, 0);
}

export function toCsv(expenses) {
  // A leading = + - @ would run as a formula when the file is opened in Excel.
  const cell = v => { const s = String(v ?? ''); return `"${(typeof v === 'string' && /^[=+\-@\t]/.test(s) ? "'" + s : s).replaceAll('"', '""')}"`; };
  const rows = [...expenses].sort((a, b) => (a.date + a.at < b.date + b.at ? -1 : 1))
    .map(e => [e.date, e.category, e.jpy, e.myr.toFixed(2), e.method, e.note]);
  return '\uFEFF' + [['Date', 'Category', 'JPY', 'MYR', 'Payment', 'Note'], ...rows].map(r => r.map(cell).join(',')).join('\r\n') + '\r\n';
}

export function checkTrip(t) {
  if (!t || typeof t !== 'object') return 'This file is not trip data.';
  if (t.app === 'trip-backup') return 'This is a backup file. Use Restore from backup instead.';
  if (t.format !== 1) return 'This file is not trip data made for this app version.';
  const lists = ['days', 'flights', 'hotels', 'bookings', 'todos', 'budget', 'prepaid', 'food', 'wish', 'shop', 'pack', 'backup', 'sos', 'tax', 'passes', 'buses', 'ticket', 'questions'];
  const gone = lists.filter(k => !Array.isArray(t[k]));
  if (gone.length || !t.days.length || !t.checks || !t.history || !(t.rate > 0)) return 'This trip data file is incomplete. Make it again on the computer.';
  return '';
}

export function checkBackup(b) {
  if (!b || b.app !== 'trip-backup' || b.format !== 1 || !b.state || typeof b.state !== 'object') return 'This file is not a backup from this app.';
  if (b.trip) { const bad = checkTrip(b.trip); if (bad) return bad; }
  const e = b.state.expenses;
  if (e && !(Array.isArray(e) && e.every(x => x && x.id && x.date && Number.isFinite(x.jpy) && Number.isFinite(x.myr)))) return 'The expenses in this backup are damaged.';
  return '';
}
