// Your own changes, laid over the trip file. The file is never touched, so a new trip keeps your edits and any edit can be undone.
// edits = { list name: { item id: { field: value } | { gone: true } | { added: true, parent, field: value } } }
import { at, clock, instant, localDate } from './logic.js';

const KIND = { sight: 'Sight', food: 'Food', cafe: 'Café', shop: 'Shop', walk: 'Walk', train: 'Train', bus: 'Bus', tram: 'Tram', flight: 'Flight', hotel: 'Hotel', errand: 'Errand' };
const pick = o => () => Object.entries(o);
const names = list => list.map(x => [x.id, x.name]);
const dates = t => t.days.map(d => [d.date, d.date]);
const zones = t => [...new Set([...t.days.flatMap(d => [d.tz, ...d.stops.flatMap(s => [s.tz, s.tzEnd])]), t.settings.homeZone])].filter(Boolean).map(z => [z, z.split('/').pop().replace(/_/g, ' ')]);
/** A field: where the value lives, what it is called, and what kind of input it needs. */
const f = (key, label, type = 'text', more = {}) => ({ key, label, type, ...more });
const must = { must: true };

const pairs = { get: (x, k) => (x[k] || []).map(r => `${r.k}: ${r.v}`).join('\n'),
  set: (x, k, v) => { x[k] = v.split('\n').map(r => /^([^:]+):\s*(.+)$/.exec(r.trim())).filter(Boolean).map(r => ({ k: r[1].trim(), v: r[2] })); } };
const fact = (k, label) => f(k, label, 'long', { get: x => x.facts?.[k]?.v || '', set: (x, _, v) => { x.facts = { ...x.facts }; if (v) x.facts[k] = { v, src: [] }; else delete x.facts[k]; } });
const side = (k, part, label) => f(`${k}.${part}`, label, 'text', { get: x => x[k]?.[part] || '',
  set: (x, _, v) => { const both = { a: { big: '', small: '', ...x.a }, b: { big: '', small: '', ...x.b } }; both[k][part] = v; const any = [...Object.values(both.a), ...Object.values(both.b)].some(Boolean); x.a = any ? both.a : null; x.b = any ? both.b : null; } });

export const LISTS = {
  days: { title: 'Days', one: 'day', key: x => x.date, name: x => x.title, fixed: true,
    fields: t => [f('title', 'Title', 'text', must), f('summary', 'Summary', 'long'), f('line', 'Colour', 'pick', { of: pick({ green: 'Green', teal: 'Teal', blue: 'Blue', plum: 'Plum', rust: 'Rust', air: 'Grey blue' }) }),
      ...t.money.categories.map(c => f('budget:' + c.id, `${c.name}, budget for this day`, 'home', { get: x => x.budgets?.[c.id] ?? '', set: (x, _, v) => { x.budgets = { ...x.budgets, [c.id]: v }; } }))] },
  stops: { title: 'Stops', one: 'stop', name: x => x.title, blank: { facts: {}, routes: [], meals: [], kind: 'sight', ja: '', do: '', map: '', story: null, photo: null, remind: null, motif: null, spend: null, end: null },
    fields: () => [f('title', 'Name', 'text', must), f('day', 'Day', 'pick', { of: dates }), f('start', 'Start', 'time', { ...must, get: x => (x.start ? clock(x.start, x.tz) : '') }), f('end', 'End', 'time', { get: x => (x.end ? clock(x.end, x.tzEnd) : '') }),
      f('do', 'What to do', 'long'), f('kind', 'Type', 'pick', { of: pick(KIND) }), f('spend', 'Budget here', 'local'),
      f('remindMins', 'Remind me, minutes before', 'number', { get: x => (x.remind ? Math.round((at(x.start) - at(x.remind.at)) / 60000) : '') }), f('remindText', 'Reminder text', 'text', { get: x => x.remind?.text || '' }),
      f('ja', 'Japanese name'), fact('hours', 'Open'), fact('price', 'Price'), fact('payment', 'Paying'), fact('access', 'Getting in'), fact('rule', 'Rules'), fact('tip', 'Good to know'), fact('addressJa', 'Address in Japanese'), f('map', 'Map link', 'link'), f('tz', 'Time zone', 'pick', { of: zones })] },
  meals: { title: 'Places to eat', one: 'place', name: x => x.name, blank: { ja: '', kind: '', why: '', rating: '', by: '', price: '', hours: '', closed: '', payment: '', walk: '', address: '', map: '', src: [], solo: null },
    fields: () => [f('name', 'Name', 'text', must), f('slot', 'Meal', 'pick', { of: pick({ breakfast: 'Breakfast', lunch: 'Lunch', dinner: 'Dinner', cafe: 'Café', snack: 'Snack' }) }), f('why', 'Why go', 'long'), f('kind', 'Food'), f('price', 'Price'), f('hours', 'Open'), f('closed', 'Closed'), f('payment', 'Paying'), f('walk', 'How far'), f('ja', 'Japanese name'), f('address', 'Address in Japanese'), f('map', 'Map link', 'link'), f('rating', 'Rating'), f('by', 'Rated by')] },
  routes: { title: 'Ways to get here', one: 'route', name: x => `${x.from} to ${x.to}`, blank: { mode: 'walk', line: '', code: '', direction: '', depart: '', arrive: '', every: '', first: '', last: '', limit: '', exit: '', platform: '', luggage: '', missed: '', signs: '', steps: [], fare: null, mins: null, src: [] },
    fields: () => [f('from', 'From', 'text', must), f('to', 'To', 'text', must), f('mode', 'By', 'pick', { of: pick({ walk: 'Walk', train: 'Train', bus: 'Bus', tram: 'Tram', flight: 'Flight' }) }), f('line', 'Line'), f('code', 'Line code'), f('direction', 'Toward'), f('depart', 'Leaves', 'time'), f('arrive', 'Arrives', 'time'), f('mins', 'Minutes', 'number'), f('fare', 'Fare', 'local'),
      f('steps', 'Steps, one on each line', 'long', { get: x => (x.steps || []).join('\n'), set: (x, k, v) => { x[k] = v.split('\n').map(s => s.trim()).filter(Boolean); } }), f('platform', 'Platform'), f('exit', 'Exit'), f('every', 'How often'), f('first', 'First one of the day', 'time'), f('last', 'Last one of the day', 'time'), f('limit', 'About the first and last one', 'long'), f('luggage', 'With your suitcase', 'long'), f('missed', 'If you miss it', 'long'), f('signs', 'Signs to look for')] },
  wallet: { title: 'Wallet cards', one: 'card', name: x => x.title, blank: { kind: 'ticket', ja: '', when: '', time: '', cells: [], more: [], vouchers: [], how: '', stop: '', src: [], big: '', booked: true },
    fields: () => [f('title', 'Name', 'text', must), f('kind', 'Type', 'pick', { of: pick({ ticket: 'Ticket', train: 'Train', bus: 'Bus', flight: 'Flight', hotel: 'Room' }) }), f('booked', 'Already booked', 'tick'),
      f('from', 'First day', 'date', { ...must, get: x => x.days?.[0] || '', set: (x, _, v) => { x.days = [v, x.days?.[1] > v ? x.days[1] : v]; } }),
      f('until', 'Last day', 'date', { get: x => x.days?.[1] || '', set: (x, _, v) => { x.days = [x.days[0], v > x.days[0] ? v : x.days[0]]; } }),
      f('when', 'Date shown on the card'), f('time', 'Time', 'time'), f('big', 'Large text'), side('a', 'big', 'From'), side('a', 'small', 'From, small text'), side('b', 'big', 'To'), side('b', 'small', 'To, small text'),
      f('code', 'Booking number', 'text', { get: x => x.code?.value || '', set: (x, _, v) => { x.code = v ? { label: 'Booking number', ...x.code, value: v } : null; } }),
      f('cells', 'Details on the card, one on each line, like “Seat: 11-D”', 'long', pairs), f('how', 'How to use it', 'long'), f('more', 'More details, one on each line', 'long', pairs),
      f('deadline', 'Book by', 'moment'), f('advice', 'Booking advice', 'long'), f('link', 'Booking link', 'link'), f('address', 'Address'), f('addressJa', 'Address in Japanese'), f('phoneText', 'Phone', 'text', { set: (x, k, v) => { x[k] = v; x.phone = v.replace(/[^\d+]/g, ''); } })] },
  todos: { title: 'Before you go', one: 'to-do', name: x => x.title, blank: { text: '', link: '', due: '', done: false }, fields: () => [f('title', 'What', 'text', must), f('text', 'Details', 'long'), f('due', 'Due', 'moment'), f('link', 'Link', 'link')] },
  checks: { title: 'Daily checks', one: 'check', name: x => x.text, blank: { part: 'morning', dates: [] }, fields: () => [f('text', 'What to check', 'text', must), f('part', 'When', 'pick', { of: pick({ morning: 'Before you leave', evening: 'Before you sleep' }) }), f('dates', 'Days', 'many', { of: dates })] },
  pack: { title: 'Packing', one: 'thing', name: x => x.text, blank: { notes: '' }, fields: () => [f('text', 'What', 'text', must), f('group', 'Group', 'text', { ...must, near: t => [...new Set(t.pack.map(p => p.group))] }), f('notes', 'Notes', 'long')] },
  shop: { title: 'Shopping list', one: 'thing', name: x => x.item, blank: { city: '', notes: '', myr: null }, fields: () => [f('item', 'What', 'text', must), f('date', 'Day', 'pick', { of: dates }), f('city', 'Where'), f('myr', 'Budget', 'home'), f('notes', 'Notes', 'long')] },
  phrases: { title: 'Phrases', one: 'phrase', key: x => x.en, name: x => x.en, blank: { romaji: '' }, fields: () => [f('en', 'English', 'text', must), f('ja', 'Japanese', 'text', must), f('romaji', 'How to say it')] },
  sos: { title: 'Emergency', one: 'contact', key: x => x.title, name: x => x.title, blank: { action: '', src: [] }, fields: () => [f('title', 'Who', 'text', must), f('contact', 'Phone number or place', 'text', must), f('action', 'What to do', 'long')] },
  tax: { title: 'Tax refund', one: 'step', key: x => x.when, name: x => x.when, blank: { src: [] }, fields: () => [f('when', 'When', 'text', must), f('action', 'What to do', 'long', must)] },
  passes: { title: 'Passes', one: 'pass', key: x => x.name, name: x => x.name, blank: { why: '', where: '', src: [], price: null, verdict: 'buy' }, fields: () => [f('name', 'Name', 'text', must), f('verdict', 'Plan', 'pick', { of: pick({ buy: 'Buy', skip: 'Skip' }) }), f('price', 'Price', 'local'), f('why', 'Why', 'long'), f('where', 'Where to buy')] },
  notes: { title: 'Good to know', one: 'note', key: x => x.topic, name: x => x.topic, blank: { src: [] }, fields: () => [f('topic', 'Title', 'text', must), f('text', 'Text', 'long', must)] },
  stories: { title: 'Place stories', one: 'story', name: x => x.name, blank: { notice: '', src: [] }, fields: () => [f('name', 'Place', 'text', must), f('story', 'Story', 'long', must), f('notice', 'Look for', 'long')] },
  accounts: { title: 'Money wallets', one: 'wallet', name: x => x.name, blank: { kind: 'cash', start: null }, fields: t => [f('name', 'Name', 'text', must), f('kind', 'Type', 'pick', { of: pick({ cash: 'Cash', ic: 'Travel card, like Suica', bank: 'Bank or debit card', credit: 'Credit card' }) }), f('cur', 'Currency', 'pick', { of: () => names(t.money.currencies) }), f('start', 'Money in it before your first entry', 'number', { hint: 'For a credit card, leave this empty.' })] },
  categories: { title: 'Budget categories', one: 'category', name: x => x.name, blank: { budget: null, kinds: [], reserve: false }, fields: () => [f('name', 'Name', 'text', must), f('budget', 'Budget for the whole trip', 'home'), f('reserve', 'Emergency money: do not count it as money to spend', 'tick'), f('kinds', 'Suggest it for these types of stop', 'many', { of: pick(KIND) })] },
  currencies: { title: 'Currencies and rates', one: 'currency', name: x => `${x.name} (${x.symbol})`, blank: { decimals: 2, rate: null }, fields: t => [f('name', 'Name', 'text', must), f('symbol', 'Symbol', 'text', must), f('decimals', 'Digits after the point', 'pick', { of: pick({ 0: 'None', 2: 'Two' }), number: true }), f('rate', `What 1 is worth in ${t.money.currencies.find(c => c.id === t.money.home)?.name || 'home money'}`, 'number', must)] },
  prepaid: { title: 'Paid before the trip', one: 'payment', key: x => x.item, name: x => x.item, blank: { status: 'Paid' }, fields: t => [f('item', 'What', 'text', must), f('myr', 'Amount', 'home', must), f('category', 'Category', 'pick', { of: () => names(t.money.categories) }), f('status', 'Status')] },
  take: { title: 'Getting cash', one: 'cash stop', key: x => x.date + '|' + x.title, name: x => x.title, blank: { text: '' }, fields: () => [f('title', 'Where', 'text', must), f('date', 'Day', 'pick', { of: dates }), f('yen', 'Amount', 'local', must), f('text', 'Notes', 'long')] },
  cashdays: { title: 'Cash for each day', one: 'cash cost', key: x => x.date + '|' + x.name, name: x => x.name, fields: () => [f('name', 'What', 'text', must), f('date', 'Day', 'pick', { of: dates }), f('yen', 'Amount', 'local', must)] },
  settings: { title: 'Trip settings', one: 'settings', name: () => 'Trip settings', fixed: true, fields: t => [f('title', 'Name of the trip', 'text', must), f('homeName', 'Home country', 'text', must), f('homeZone', 'Home time zone', 'pick', { of: zones }), f('fees', 'Count fees and missing money as', 'pick', { of: () => names(t.money.categories) }), f('cashReserve', 'Emergency cash to keep apart', 'local'), f('cashWhy', 'Note under the cash plan', 'long')] },
};
/** Lists that belong to one day or one stop. */
export const NESTED = ['stops', 'meals', 'routes'];
const NUMBERS = ['number', 'home', 'local'];

export const readField = (x, d) => { const v = d.get ? d.get(x, d.key) : x[d.key]; return v ?? (d.type === 'many' ? [] : d.type === 'tick' ? false : ''); };
const writeField = (x, d, v) => { if (d.set) d.set(x, d.key, v); else x[d.key] = v === '' && NUMBERS.includes(d.type) ? null : v; };
const plain = v => JSON.stringify(Array.isArray(v) ? [...v].sort() : v); // the order of ticked boxes means nothing
const same = (a, b) => plain(a) === plain(b);

/** Only what you really changed is stored, so everything else still follows the trip file. */
export function changes(fields, before, now) {
  return Object.fromEntries(fields.filter(d => !same(readField(before, d), now[d.key])).map(d => [d.key, now[d.key]]));
}

const mins = t => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
/** What is wrong with a filled-in form, in words for the person who filled it in. */
export function wrong(name, fields, now) {
  for (const d of fields) {
    const v = now[d.key] ?? '';
    if (d.must && v === '') return `Fill in: ${d.label}.`;
    if (NUMBERS.includes(d.type) && v !== '' && !(Number.isFinite(v) && v >= 0)) return `Use a plain number for: ${d.label}.`;
    if (d.type === 'link' && v && !/^https?:\/\/\S+$/.test(v)) return `A link starts with https://. Check: ${d.label}.`;
  }
  if (name === 'currencies' && !(now.rate > 0)) return 'The rate must be more than zero.';
  if (name === 'stops' && now.end && now.start && (mins(now.end) - mins(now.start) + 1440) % 1440 > 960) return 'The end is before the start.';
  return '';
}

function lay(name, list, edits, trip, parent) {
  const L = LISTS[name], fields = L.fields(trip), mine = edits[name] || {}, seen = new Map(), out = [];
  const write = (x, patch) => { for (const d of fields) if (Object.hasOwn(patch, d.key)) writeField(x, d, patch[d.key]); return x; };
  for (const x of list) {
    let id = L.key ? L.key(x) : x.id;
    if (L.key) { const n = seen.get(id) || 0; seen.set(id, n + 1); if (n) id += '|' + n; }
    const patch = mine[id];
    if (!patch?.gone || L.fixed) out.push(patch ? { ...write({ ...x }, patch), id, touched: true } : { ...x, id });
  }
  for (const [id, patch] of Object.entries(mine)) if (patch.added && (parent === undefined || patch.parent === parent)) out.push({ ...write(structuredClone(L.blank || {}), patch), id, touched: true, added: true });
  return out;
}

/** One changed or new stop. Returns the day it is on now. */
function place(x, patch, trip, from) {
  const day = trip.days.find(d => d.date === patch.day) || trip.days.find(d => d.date === from), to = day.date, old = x.start, was = { tz: x.tz, tzEnd: x.tzEnd }, moved = to !== from;
  const early = x.remind ? Math.round((at(old) - at(x.remind.at)) / 60000) : '';
  const start = patch.start || clock(old, was.tz), stop = patch.end ?? (x.end && clock(x.end, was.tzEnd));
  for (const d of LISTS.stops.fields(trip)) if (Object.hasOwn(patch, d.key) && !['day', 'start', 'end', 'remindMins', 'remindText', 'tz'].includes(d.key)) writeField(x, d, patch[d.key]);
  x.tz = patch.tz || was.tz || day.tz;
  x.tzEnd = patch.tz && was.tz === was.tzEnd ? patch.tz : was.tzEnd || x.tz;
  if (moved || patch.start || patch.tz || Object.hasOwn(patch, 'end')) {
    const date = moved || !old ? to : localDate(old, was.tz);
    x.start = instant(date, start, x.tz);
    x.end = stop ? instant(date, stop, x.tzEnd) : null;
    if (x.end && at(x.end) <= at(x.start)) x.end = new Date(at(x.end) + 864e5).toISOString();
  }
  const before = patch.remindMins ?? early;
  x.remind = before === '' || before === null ? null : { at: new Date(at(x.start) - before * 60000).toISOString(), text: (patch.remindText ?? x.remind?.text) || x.title };
  x.touched = true;
  return to;
}
function layStops(trip, edits) {
  const on = new Map(trip.days.map(d => [d.date, []])), mine = edits.stops || {};
  for (const d of trip.days) for (const s of d.stops) {
    const patch = mine[s.id], x = { ...s };
    if (!patch?.gone) on.get(patch ? place(x, patch, trip, d.date) : d.date).push(x);
  }
  for (const [id, patch] of Object.entries(mine)) if (patch.added && on.has(patch.day)) {
    const x = { ...structuredClone(LISTS.stops.blank), id, added: true };
    on.get(place(x, patch, trip, patch.day)).push(x);
  }
  return trip.days.map(d => ({ ...d, stops: on.get(d.date).sort((a, b) => at(a.start) - at(b.start)).map(s => {
    const food = lay('meals', (s.meals || []).flatMap(m => m.options.map(o => ({ ...o, slot: m.slot, id: `${s.id}|${m.slot}|${o.name}` }))), edits, trip, s.id);
    const ways = lay('routes', (s.routes || []).map((r, i) => ({ ...r, id: `${s.id}|${i}|${r.from}|${r.to}` })), edits, trip, s.id);
    return { ...s, routes: ways, meals: [...new Set(food.map(o => o.slot))].map(slot => ({ slot, options: food.filter(o => o.slot === slot) })) };
  }) }));
}

/** Trip files made before money wallets existed get a plain setup that can be edited in the app. */
export function complete(trip) {
  const money = trip.money || {
    home: 'MYR', local: 'JPY',
    currencies: [{ id: 'MYR', name: 'Ringgit', symbol: 'RM', decimals: 2, rate: 1 }, { id: 'JPY', name: 'Yen', symbol: '¥', decimals: 0, rate: trip.rate }],
    accounts: [['Cash', 'cash', 'JPY'], ['Suica', 'ic', 'JPY'], ['Wise', 'bank', 'MYR'], ['Card', 'credit', 'MYR']].map(([id, kind, cur]) => ({ id, name: id, kind, cur, start: null })),
    categories: ['Food', 'Shopping', 'Transport', 'Attractions', 'Hotel', 'Other'].map(id => ({ id, name: id, budget: null, kinds: [], reserve: false })),
  };
  const cash = trip.cash || { take: [], days: {}, reserve: 0, why: '' };
  return { ...trip, money: { ...money }, cash: { take: cash.take, list: Object.entries(cash.days).flatMap(([date, l]) => l.map(x => ({ ...x, date }))) },
    settings: { id: 'all', title: trip.title, homeName: 'Malaysia', homeZone: 'Asia/Kuala_Lumpur', fees: 'Other', ...trip.settings, cashReserve: cash.reserve, cashWhy: cash.why },
    days: trip.days.map(d => ({ ...d, budgets: { ...(d.food && { Food: d.food }), ...(d.shopping && { Shopping: d.shopping }) } })) };
}

/** The trip as you see it: the file, plus everything you changed, added or removed. */
export function edited(plan, edits) {
  const t = complete(plan), byDate = (a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0);
  for (const k of ['currencies', 'categories', 'accounts']) t.money[k] = lay(k, t.money[k], edits, t); // first, because other lists offer them as choices
  t.settings = lay('settings', [t.settings], edits, t)[0];
  t.title = t.settings.title;
  t.rate = t.money.currencies.find(c => c.id === t.money.local)?.rate || plan.rate;
  t.days = lay('days', t.days, edits, t);
  t.days = layStops(t, edits);
  for (const k of ['wallet', 'todos', 'pack', 'shop', 'phrases', 'sos', 'tax', 'passes', 'notes', 'prepaid']) t[k] = lay(k, t[k], edits, t);
  const checks = lay('checks', Object.entries(t.checks).flatMap(([part, l]) => l.map(c => ({ ...c, part }))), edits, t);
  t.checks = { morning: checks.filter(c => c.part === 'morning'), evening: checks.filter(c => c.part === 'evening') };
  t.stories = Object.fromEntries(lay('stories', Object.entries(t.stories).map(([id, s]) => ({ ...s, name: s.name || id, id })), edits, t).map(s => [s.id, s]));
  t.cash = { take: lay('take', t.cash.take, edits, t).sort(byDate), list: lay('cashdays', t.cash.list, edits, t).sort(byDate) };
  return t;
}

/** Every item of one list. Stops belong to a day, places to eat and routes to a stop. */
export function items(trip, name, parent) {
  const stop = () => trip.days.flatMap(d => d.stops).find(s => s.id === parent);
  switch (name) {
    case 'stops': return trip.days.filter(d => !parent || d.date === parent).flatMap(d => d.stops.map(s => ({ ...s, day: d.date })));
    case 'meals': return (stop()?.meals || []).flatMap(m => m.options);
    case 'routes': return stop()?.routes || [];
    case 'accounts': case 'categories': case 'currencies': return trip.money[name];
    case 'checks': return [...trip.checks.morning, ...trip.checks.evening];
    case 'stories': return Object.values(trip.stories);
    case 'take': return trip.cash.take;
    case 'cashdays': return trip.cash.list;
    case 'settings': return [trip.settings];
    default: return trip[name];
  }
}

export const countEdits = edits => Object.values(edits).reduce((n, l) => n + Object.keys(l).length, 0);
