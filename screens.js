// Every screen as HTML. Reads shared state from store.js; changes nothing.
import { glyph, kanjiDay, kanjiWeekday, motifOf, stamp } from './art.js';
import { h } from './html.js';
import { at, cardsOn, clock, dayLabel, duration, leaveAt, leftOver, nowNext, pickDay, reminders, rm, skyAt, spent, yen } from './logic.js';
import { app, media, state, view } from './store.js';

export const web = (url, text) => /^https?:/.test(url) && h`<a href="${url}" target="_blank" rel="noopener noreferrer">${text} (needs data)</a>`;
const host = u => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return 'source'; } };
const sources = list => list?.length > 0 && fold('src-' + list[0], 'Where this was checked', h`<ul class="plain">${list.map(u => h`<li>${web(u, host(u))}</li>`)}</ul>`);
export const fold = (id, title, body, isOpen) => h`<details class="fold" data-id="${id}" ${view.open.has(id) || isOpen ? 'open' : ''}><summary>${title}</summary><div>${body}</div></details>`;
const pair = (k, v) => v && h`<div><dt>${k}</dt><dd>${v}</dd></div>`;
const box = (id, text, on) => h`<label class="check"><input type="checkbox" data-act="check" data-id="${id}" ${on ? 'checked' : ''}><span>${text}</span></label>`;
const span = s => clock(s.start, s.tz) + (s.end ? ` to ${clock(s.end, s.tzEnd)}` : '');
export const findStop = id => { for (const d of view.trip.days) { const s = d.stops.find(x => x.id === id); if (s) return { d, s }; } return null; };
const dated = x => state.checks[x.id] ?? x.done;

const image = (key, cls, w = 800, hgt = 500) => {
  const p = view.trip.photos[key], url = p && media.photos.get(p.id);
  return url && h`<img class="${cls || ''}" src="${url}" alt="${p.shows || ''}" width="${w}" height="${hgt}" decoding="async">`;
};

// ---- the cover: a woodblock print of where the day goes, under a sky that follows the real sun ----
function cover(d, now, live) {
  const i = view.trip.days.indexOf(d), days = view.trip.days;
  const done = d.stops.filter(s => state.marks[s.id] === 'done').length;
  const go = (x, label, cls) => (x ? h`<button class="turn ${cls}" data-act="day" data-id="${x.date}" aria-label="${label}, ${dayLabel(x.date, true)}">${glyph('back')}</button>` : h`<span class="turn"></span>`);
  return h`<header class="cover ${live ? 'live' : ''} sky-${live ? skyAt(d, now, d.tz) : 'day'}">${image('print:' + d.date, 'print', 1024, 680) || h`<div class="print wagara"></div>`}<div class="sky"></div>
    <p class="cartouche" lang="ja" aria-hidden="true">${kanjiDay(d.date)}<i>${kanjiWeekday(d.date)}</i></p></header>
    <div class="titlebar">${go(days[i - 1], 'Day before', '')}<div><p class="date">${dayLabel(d.date, true)}</p><h1>${d.title}</h1></div>${go(days[i + 1], 'Day after', 'fwd')}</div>
    ${!live && h`<p class="lead">${d.summary}</p>`}
    <p class="facts"><span>${done} of ${d.stops.length} stamped</span><span>Sunset ${d.sunset}</span></p>`;
}

// ---- the timeline ----
const MODE = { train: 'train', bus: 'bus', tram: 'tram', walk: 'walk', flight: 'plane' };
function leg(s) {
  const r = s.routes || [];
  if (!r.length) return '';
  const mins = r.every(x => x.mins || x.mode === 'walk') && r.reduce((a, x) => a + (x.mins || 0), 0), fare = r.reduce((a, x) => a + (x.fare || 0), 0);
  const body = h`<span class="legicons">${r.map(x => glyph(MODE[x.mode] || 'walk'))}</span><span>${[mins && `${mins} min`, fare && yen(fare)].filter(Boolean).join(', ') || { flight: 'Flight', walk: 'Walk' }[r[0].mode] || 'Ride'}</span>`;
  return h`<li class="leg"><a href="#stop/${s.id}/way" aria-label="How to get to ${s.title}">${body}<b>Route</b></a></li>`;
}
function row(s, d, cur) {
  const mark = state.marks[s.id], card = s.card && view.trip.wallet.find(c => c.id === s.card);
  return h`${leg(s)}<li class="stop ${mark || ''} ${s === cur ? 'is-now' : ''} ${s.fixed ? 'fixed' : ''}" id="s-${s.id}"><span class="node">${glyph(motifOf(s))}</span>
    <a href="#stop/${s.id}"><span class="t">${clock(s.start, s.tz)}</span><span class="name">${s.title}</span>${s.do && h`<span class="do">${s.do}</span>`}
      ${card && h`<span class="flag ${card.booked ? 'ok' : 'todo'}">${card.booked ? 'Booked' : 'Not booked yet'}</span>`}${state.notes[s.id] && h`<span class="flag">Your note</span>`}</a>
    <button class="press" data-act="done" data-id="${s.id}" aria-pressed="${mark === 'done' ? 'true' : 'false'}" aria-label="${mark === 'done' ? 'Remove stamp' : 'Stamp as done'}: ${s.title}">${mark === 'done' ? stamp(s, d.date, view.fresh === s.id ? 'fresh' : '') : h`<span class="ghost"></span>`}</button></li>`;
}
function timeline(d, cur, hidden) {
  const past = d.stops.filter(s => hidden.has(s.id)), rest = d.stops.filter(s => !hidden.has(s.id));
  return h`${past.length > 0 && fold('past-' + d.date, `Earlier today (${past.length})`, h`<ol class="line">${past.map(s => row(s, d, cur))}</ol>`)}<ol class="line">${rest.map(s => row(s, d, cur))}</ol>`;
}

const checks = (d, part) => {
  const items = view.trip.checks[part].filter(c => c.dates.includes(d.date)), left = items.filter(c => !state.checks[`${d.date}:${c.id}`]).length;
  return items.length > 0 && fold(`${part}-${d.date}`, `${part === 'morning' ? 'Before you leave' : 'Before you sleep'} (${left ? `${left} left` : 'all done'})`, items.map(c => box(`${d.date}:${c.id}`, c.text, state.checks[`${d.date}:${c.id}`])));
};

// ---- wallet cards ----
const WAGARA = { flight: 'kasumi', hotel: 'asanoha', train: 'yagasuri', bus: 'seigaiha', ticket: 'shippo' };
const KINDNAME = { flight: 'Flight', hotel: 'Room', train: 'Train', bus: 'Bus', ticket: 'Ticket' };
const code = c => c.mine?.code || c.code?.value;
function pass(c, full) {
  const live = c.booked, start = c.mine?.time || c.time;
  const middle = c.a ? h`<span class="ends"><span><b>${c.a.big}</b><i>${c.a.small}</i></span>${glyph({ flight: 'plane', bus: 'bus' }[c.kind] || 'train', 'mid')}<span><b>${c.b.big}</b><i>${c.b.small}</i></span></span>` : h`<span class="solo">${c.big}</span>`;
  const inner = h`<span class="band"><span>${KINDNAME[c.kind]}</span><span>${c.when}</span></span><span class="face"><strong>${c.title}</strong>${c.ja && h`<span lang="ja" class="ja">${c.ja}</span>`}${middle}
    <span class="cells">${start && h`<span><i>Time</i><b>${start}</b></span>`}${(c.cells || []).map(x => h`<span><i>${x.k}</i><b>${x.k === 'Seat' && c.mine?.seat ? c.mine.seat : x.v}</b></span>`)}</span></span>
    <span class="stub">${live ? h`<span>${c.code && h`<i>${c.code.label}</i><b class="codeval">${code(c)}</b>`}${!c.code && c.mine?.code && h`<i>Booking number</i><b class="codeval">${c.mine.code}</b>`}</span>` : h`<span class="flag todo">Not booked yet</span>`}${!full && h`<span class="more">Open</span>`}</span>`;
  return full ? h`<div class="pass ${c.kind} w-${WAGARA[c.kind]} ${live ? '' : 'waiting'}">${inner}</div>` : h`<button class="pass ${c.kind} w-${WAGARA[c.kind]} ${live ? '' : 'waiting'}" data-act="card" data-id="${c.id}">${inner}</button>`;
}
/** The full card, for showing at a counter. */
export function cardSheet(c) {
  const mine = media.pics.filter(p => p.owner === c.id), papers = media.pics.filter(p => c.vouchers?.includes(p.name)), secret = c.pin && view.pin === c.id;
  return h`<div class="sheethead"><h2>${c.title}</h2><button data-act="close">Close</button></div><div class="scroll">
    ${pass(c, true)}
    ${mine.map(p => h`<figure class="scan"><img src="${media.url(p)}" alt="Your saved ticket for ${c.title}"><button class="quiet" data-act="dropshot" data-id="${p.id}">Remove this picture</button></figure>`)}
    <div class="btns">${c.booked && code(c) && h`<button data-act="copy" data-id="${code(c)}">Copy number</button>`}${c.pin && h`<button data-act="pin" data-id="${c.id}">${secret ? h`PIN <b class="num">${c.pin}</b>` : 'Show PIN'}</button>`}
      ${c.address && h`<button data-act="driver" data-id="${c.id}">Show address</button>`}${c.phone && h`<a class="btn" href="tel:${c.phone}">${glyph('phone')} Call</a>`}
      ${papers.map((p, i) => h`<button data-act="shot" data-id="${p.id}">Full voucher${papers.length > 1 ? ` ${i + 1}` : ''}</button>`)}
      ${c.booked && h`<button data-act="addticket" data-id="${c.id}">${mine.length ? 'Add another picture' : 'Add QR or ticket picture'}</button>`}</div>
    ${!c.booked && h`<div class="callout"><p><b>${c.deadline ? `Book by ${dayLabel(c.deadline.slice(0, 10))}, ${clock(c.deadline, 'Asia/Kuala_Lumpur')} Malaysia time` : 'Book this soon'}</b></p><p>${c.advice}</p><p>${web(c.link, 'Open the booking site')}</p><button class="main" data-act="book" data-id="${c.id}">I booked it</button></div>`}
    ${c.how && h`<h3>How to use it</h3><p>${c.how}</p>`}${c.more?.length > 0 && h`<dl>${c.more.map(x => pair(x.k, x.v))}</dl>`}
    ${c.mine && h`<div class="btns"><button data-act="book" data-id="${c.id}">Edit booking</button><button data-act="unbook" data-id="${c.id}">Mark as not booked</button></div>`}${sources(c.src)}</div>`;
}

// ---- one route, drawn like a line map ----
const routeCard = r => h`<section class="route"><h3>${glyph(MODE[r.mode] || 'walk')}<span>${r.from} to ${r.to}</span></h3>
  ${r.line && h`<p class="service">${r.code && h`<b class="code">${r.code}</b>`} ${r.line}${r.direction && `, toward ${r.direction}`}</p>`}
  <p class="big num">${[r.depart && `${r.depart}${r.arrive ? ` to ${r.arrive}` : ''}`, r.mins && `${r.mins} min`, r.fare ? yen(r.fare) : ''].filter(Boolean).join(', ')}</p>
  <ol class="steps">${r.steps.map(x => h`<li>${x}</li>`)}</ol>
  ${r.signs && h`<p class="signs"><i>Look for</i><span lang="ja">${r.signs}</span></p>`}
  <dl>${pair('How often', r.every)}${pair('Platform', r.platform)}${pair('Exit', r.exit)}${pair('With your suitcase', r.luggage)}${pair('If you miss it', r.missed)}</dl>${sources(r.src)}</section>`;
const MEAL = { cafe: 'Cafés nearby', breakfast: 'Breakfast choices', lunch: 'Lunch choices', dinner: 'Dinner choices', snack: 'Snacks nearby' };
/** "From 640" becomes "From ¥640", "1,000 to 2,000" becomes "¥1,000 to 2,000". */
const yenText = s => s && (/^[¥\d]/.test(s) ? '¥' + s.replace(/^¥/, '') : s.replace(/(?<![¥\d,])\d[\d,]{2,}/, '¥$&'));
/** Can one person eat here? "ask" and "none" mean it could not be proven. */
const alone = x => x && (x.s === 'none' ? h`<p class="forone none">No rule against one person found.</p>` : x.s === 'ask'
  ? h`<p class="forone ask"><b>Ask first: is one person OK?</b><span lang="ja">一人ですが、いいですか？</span></p>`
  : h`<p class="forone"><b>${x.s === 'ok' ? 'Good for one' : 'For one, but note'}</b>${x.v}</p>`);
const eat = o => h`<li><div class="eathead"><h4>${o.name}</h4>${o.rating && h`<span class="score"><b>${o.rating}</b> ${o.by}</span>`}</div>${o.ja && h`<p lang="ja">${o.ja}</p>`}<p>${o.why}</p>${alone(o.solo)}
  <p class="facts">${[o.kind, yenText(o.price), o.walk].filter(Boolean).map(x => h`<span>${x}</span>`)}</p><dl>${pair('Open', o.hours)}${pair('Closed', o.closed)}${pair('Paying', o.payment)}${pair('Address', o.address && h`<span lang="ja">${o.address}</span>`)}</dl>
  <p>${web(o.map, 'Map')}</p>${sources([...o.src, ...(o.solo?.src || []).filter(u => !o.src.includes(u))])}</li>`;
const FACT = { hours: 'Open', price: 'Price', payment: 'Paying', access: 'Getting in', rule: 'Rules', tip: 'Good to know', addressJa: 'Address' };

function stopPage(id) {
  const f = findStop(id);
  if (!f) return h`<p class="empty">This stop is no longer in the plan.</p><a class="btn" href="#today">Back to today</a>`;
  const { d, s } = f, mark = state.marks[s.id], card = view.trip.wallet.find(c => c.id === s.card), story = view.trip.stories[s.story], p = view.trip.photos[s.photo], go = leaveAt(s);
  const urls = [...new Set(Object.values(s.facts).flatMap(x => x.src))];
  return h`<div class="page ${d.line}"><a class="btn backbtn" href="#days/${d.date}">${glyph('back')} ${dayLabel(d.date)}</a>
    ${image(s.photo, 'hero')}${p && h`<p class="credit">${!p.exact && `${p.shows}. `}Photo: ${p.by || 'unknown'}, ${p.license}</p>`}
    <p class="date">${span(s)}</p><h1>${s.title}</h1>${s.ja && h`<button class="jabtn" data-act="big" data-id="${s.id}" aria-label="Show the Japanese name full screen"><span lang="ja">${s.ja}</span></button>`}
    <p class="lead">${s.do}</p>${go && h`<p class="callout">${go.ride ? h`Your ${go.ride} leaves at <b>${clock(go.at, s.tz)}</b>.` : h`<b>Leave by ${clock(go.at, s.tz)}</b> to arrive on time.`}</p>`}
    <div class="btns"><button class="${mark === 'done' ? '' : 'main'}" data-act="done" data-id="${s.id}">${mark === 'done' ? 'Remove stamp' : 'Stamp as done'}</button><button data-act="skip" data-id="${s.id}">${mark === 'skipped' ? 'Undo skip' : 'Skip'}</button></div>
    ${card && h`<h2>Your ${KINDNAME[card.kind].toLowerCase()}</h2>${pass(card)}`}
    ${Object.keys(s.facts).length > 0 && h`<dl class="sheet">${Object.entries(FACT).map(([k, label]) => s.facts[k] && pair(label, k === 'addressJa' ? h`<span lang="ja">${s.facts[k].v}</span>` : s.facts[k].v))}${s.spend > 0 && pair('Budget here', `${yen(s.spend)} (${rm(s.spend * view.trip.rate)})`)}</dl>`}
    ${s.routes?.length > 0 && h`<h2 id="way">How to get here</h2>${s.routes.map(routeCard)}`}
    ${(s.meals || []).map(m => h`<h2>${MEAL[m.slot] || 'Places to eat'}</h2><ul class="eats">${m.options.map(eat)}</ul>`)}
    ${story && h`<h2>The story</h2><p>${story.story}</p>${story.notice && h`<p class="callout"><b>Look for:</b> ${story.notice}</p>`}${sources(story.src)}`}
    <label class="field">Your note<textarea rows="3" data-act="note" data-id="${s.id}">${state.notes[s.id] || ''}</textarea></label>
    <p class="links">${web(s.map, 'Open in Maps')}</p>${sources(urls)}</div>`;
}

const remindRow = (r, now) => h`<li><a href="${r.stop ? `#stop/${r.stop}` : r.card ? '#wallet' : '#more/todo'}"><span class="t">${r.at <= now && !r.deadline ? 'Now' : r.deadline ? dayLabel(new Date(r.at + 8 * 36e5).toISOString().slice(0, 10)) : clock(r.at, r.tz)}</span><span>${r.text}</span><span class="in">${r.at > now ? `in ${duration(r.at - now)}` : r.deadline ? 'Overdue' : ''}</span></a></li>`;

export const screens = {
  today() {
    const now = Date.now(), auto = pickDay(view.trip.days, now), d = view.trip.days.find(x => x.date === view.picked) || auto.day, live = d === auto.day && auto.phase === 'during';
    const nn = nowNext(d.stops, state.marks, live ? now : at(d.starts) - 1), main = nn.now || nn.next, soon = reminders(view.trip, state, now);
    const mine = live ? [...soon.filter(r => r.date === d.date), ...soon.filter(r => r.deadline && r.at - now < 864e5)].slice(0, 3) : auto.phase === 'before' ? soon.filter(r => r.deadline).slice(0, 4) : [];
    const go = main && leaveAt(main), hidden = new Set(live ? d.stops.slice(0, Math.max(0, d.stops.indexOf(main))).filter(s => state.marks[s.id] || at(s.end || s.start) < now).map(s => s.id) : []);
    return h`<div class="${d.line}">${cover(d, now, live)}
      ${!live && h`<p class="callout">${d !== auto.day ? h`You are looking at another day. <button class="quiet" data-act="day" data-id="">Go to ${auto.phase === 'during' ? 'today' : dayLabel(auto.day.date)}</button>` : auto.phase === 'before' ? h`<b class="count">${duration(at((d.stops.find(s => s.kind === 'flight') || d.stops[0]).start) - now)}</b> until you fly.` : 'The trip is over. Export your expenses in Money and save a backup in More.'}</p>`}
      ${live && main && h`<section class="nowcard" aria-label="${nn.now ? 'Now' : 'Next'}">${image(main.photo, '')}<div><p class="date">${nn.now ? 'Now' : 'Next'}, ${span(main)}</p><h2>${main.title}</h2>${main.ja && h`<p lang="ja">${main.ja}</p>`}<p>${main.do}</p>
        ${nn.now && main.end ? h`<progress max="${at(main.end) - at(main.start)}" value="${Math.max(0, now - at(main.start))}" aria-label="Time used here"></progress><p class="soft">${duration(at(main.end) - now)} left here</p>` : go && h`<p class="leave ${go.at < now && !go.ride ? 'late' : ''}">${go.at > now ? h`${go.ride ? `Your ${go.ride} leaves` : 'Leave'} in <b>${duration(go.at - now)}</b>, at ${clock(go.at, main.tz)}` : h`<b>${go.ride ? `The ${clock(go.at, main.tz)} ${go.ride} has left. If you missed it, see Details.` : 'Leave now'}</b>`}</p>`}
        <div class="btns"><a class="btn" href="#stop/${main.id}">Details</a><button class="main" data-act="done" data-id="${main.id}">Stamp it</button></div>
        ${nn.now && nn.next && h`<a class="then" href="#stop/${nn.next.id}/way"><span>Then ${clock(nn.next.start, nn.next.tz)}</span><b>${nn.next.title}</b></a>`}</div></section>`}
      ${mine.length > 0 && h`<h2>${live ? 'Coming up' : 'To do before you go'}</h2><ul class="rem">${mine.map(r => remindRow(r, now))}</ul>`}
      ${live && !main && h`<section class="callout"><h3>All done for today</h3><p>Charge your phone, then look at tomorrow.</p></section>`}
      ${cardsOn(view.trip.wallet, d.date).length > 0 && h`<h2>Cards for this day</h2><div class="rail">${cardsOn(view.trip.wallet, d.date).map(c => pass(c))}</div>`}
      <h2>The day</h2>${timeline(d, live ? nn.now : null, hidden)}
      ${checks(d, 'morning')}${checks(d, 'evening')}${dayNotes(d)}</div>`;
  },
  days(date) {
    const auto = pickDay(view.trip.days, Date.now()), d = view.trip.days.find(x => x.date === (date || view.picked));
    if (d) { const live = d === auto.day && auto.phase === 'during'; return h`<div class="${d.line}" id="swipe"><a class="btn backbtn" href="#days/all">${glyph('back')} All days</a>${cover(d, Date.now(), live)}
      ${cardsOn(view.trip.wallet, d.date).length > 0 && h`<h2>Cards for this day</h2><div class="rail">${cardsOn(view.trip.wallet, d.date).map(c => pass(c))}</div>`}<h2>The day</h2>${timeline(d, live ? nowNext(d.stops, state.marks, Date.now()).now : null, new Set())}${checks(d, 'morning')}${checks(d, 'evening')}${dayNotes(d)}</div>`; }
    return h`<h1>${view.trip.days.length} days</h1><ul class="album">${view.trip.days.map(x => { const n = x.stops.filter(s => state.marks[s.id] === 'done').length; return h`<li class="${x.line}"><a href="#days/${x.date}" ${x === auto.day && auto.phase === 'during' ? h`aria-current="date"` : ''}>${image('print:' + x.date, '', 1024, 680)}<span class="cartouche" lang="ja" aria-hidden="true">${kanjiDay(x.date)}</span><span class="cap"><span class="date">${dayLabel(x.date)}</span><b>${x.title}</b><span class="soft">${n ? `${n} of ${x.stops.length} stamped` : `${x.stops.length} stops`}</span></span></a></li>`; })}</ul>`;
  },
  wallet() {
    const today = pickDay(view.trip.days, Date.now()), date = today.phase === 'during' ? today.day.date : '', all = view.trip.wallet;
    const near = date ? all.filter(c => c.booked && c.days[0] <= date && date <= c.days[1]) : [], wait = all.filter(c => !c.booked).sort((a, b) => ((a.deadline || a.days[0]) < (b.deadline || b.days[0]) ? -1 : 1)), rest = all.filter(c => c.booked && !near.includes(c) && !(date && c.days[1] < date)), used = all.filter(c => c.booked && date && c.days[1] < date);
    return h`<h1>Wallet</h1><p class="lead">Stored only on this phone. Works with no signal.</p>${near.length > 0 && h`<h2>For today</h2><div class="stack open">${near.map(c => pass(c))}</div>`}
      ${wait.length > 0 && h`<h2>Still to book</h2><div class="stack open">${wait.map(c => pass(c))}</div>`}${rest.length > 0 && h`<h2>${near.length ? 'Later' : 'Ready to use'}</h2><div class="stack">${rest.map(c => pass(c))}</div>`}${used.length > 0 && fold('used', `Used (${used.length})`, h`<div class="stack">${used.map(c => pass(c))}</div>`)}`;
  },
  stop: stopPage,
  money() {
    const p = pickDay(view.trip.days, Date.now()), d = p.day, list = state.expenses;
    const meter = (name, goal) => { const x = spent(list, d.date, name); return h`<p class="row"><span>${name}</span><span class="num">${rm(x)}${goal ? ` of ${rm(goal)}` : ''}</span></p>${goal && h`<progress class="${x > goal ? 'over' : ''}" max="${goal}" value="${Math.min(x, goal)}" aria-label="${name} spent"></progress>`}`; };
    const dates = [...new Set(list.map(e => e.date))].sort().reverse();
    return h`<h1>Money</h1><p class="total num">${rm(spent(list))}</p><p class="soft">spent on this trip so far</p><button class="main wide" data-act="spend" data-id="">Add expense</button>
      <h2>${dayLabel(d.date, true)}</h2><div class="panel">${meter('Food', d.food)}${meter('Shopping', d.shopping)}<p class="row"><b>All spending</b><b class="num">${rm(spent(list, d.date))}</b></p></div>
      <h2>Your expenses</h2>${dates.length ? dates.map(x => fold('e-' + x, `${dayLabel(x)}, ${rm(spent(list, x))}`, h`<ul class="menu">${list.filter(e => e.date === x).map(e => h`<li><a href="#money" data-act="spend" data-id="${e.id}"><span>${e.note || e.category}, ${e.method}</span><span class="num">${yen(e.jpy)}</span></a></li>`)}</ul>`, x === d.date)) : h`<p class="empty">Nothing yet. Add your first expense above.</p>`}
      ${list.length > 0 && h`<div class="btns"><button data-act="csv">Export as CSV</button></div>`}
      <h2>Plan</h2>${fold('budget', 'Budget by category', view.trip.budget.map(b => h`<p class="row"><span>${b.name}</span><span class="num">${rm(b.myr)}</span></p>`))}${fold('prepaid', 'Paid before the trip', view.trip.prepaid.filter(e => e.myr !== null).map(e => h`<p class="row"><span>${e.item}</span><span class="num">${rm(e.myr)}</span></p>`))}
      <p class="soft">¥1,000 is ${rm(1000 * view.trip.rate)} at your Wise rate.</p>`;
  },
  more(page) {
    const P = MORE[page];
    if (P) return h`<a class="btn backbtn" href="#more">${glyph('back')} More</a><h1>${P[1]}</h1>${P[2]()}`;
    return h`<h1>More</h1><ul class="tiles">${Object.entries(MORE).map(([k, v]) => h`<li><a href="#more/${k}">${glyph(v[0])}<span>${v[1]}</span></a></li>`)}</ul>`;
  },
};

const printCredit = d => { const art = view.trip.photos['print:' + d.date]; return art && h`<p class="credit">Picture at the top: ${art.shows}. ${art.by}.</p>`; };
const dayNotes = d => h`${d.changes.length > 0 && fold('chg-' + d.date, `Changed from your handbook (${d.changes.length})`, h`<ul class="plain">${d.changes.map(c => h`<li><b>${c.what}</b><br>${c.why}</li>`)}</ul>`)}${printCredit(d)}`;

const MORE = {
  stamps: ['torii', 'Stamp book', () => { const all = view.trip.days.map(d => [d, d.stops.filter(s => state.marks[s.id] === 'done')]).filter(x => x[1].length); return all.length ? all.map(([d, list]) => h`<h2>${dayLabel(d.date, true)}</h2><ul class="book">${list.map(s => h`<li><a href="#stop/${s.id}">${stamp(s, d.date)}<span>${s.title}</span></a></li>`)}</ul>`) : h`<p class="lead">Press the circle beside a stop when you finish it. Each place leaves its own stamp here, like the stamp desks in Japanese stations.</p>`; }],
  sos: ['bell', 'Emergency', () => h`<ul class="list">${view.trip.sos.map(s => { const tel = /^\+?[\d-]{3,}$/.test(s.contact); return h`<li class="panel"><h3>${s.title}</h3>${tel ? h`<a class="sos" href="tel:${s.contact.replace(/-/g, '')}">${s.contact}</a>` : h`<p><b>${s.contact}</b></p>`}<p>${s.action}</p></li>`; })}</ul>`],
  phrases: ['lantern', 'Say it in Japanese', () => h`<p class="lead">Tap one to show it full screen.</p><ul class="menu">${view.trip.phrases.map((p, i) => h`<li><button class="phraserow" data-act="phrase" data-id="${i}"><span>${p.en}</span><b lang="ja">${p.ja}</b><i>${p.romaji}</i></button></li>`)}</ul>`],
  todo: ['tick', 'Before you go', () => h`<div class="panel">${[...view.trip.todos].sort((a, b) => ((a.due || '9') < (b.due || '9') ? -1 : 1)).map(t => box(t.id, h`<b>${t.title}</b>${t.due && h`<span class="flag">by ${dayLabel(new Date(at(t.due) + 8 * 36e5).toISOString().slice(0, 10))}</span>`}<br>${t.text}`, dated(t)))}</div><ul class="plain">${view.trip.todos.filter(t => t.link).map(t => h`<li>${web(t.link, t.title)}</li>`)}</ul>`],
  remind: ['days', 'Reminders', () => { const now = Date.now(); return h`<p class="lead">For alerts on your lock screen, add them to the iPhone calendar. They then work with no signal. Your bookings and ticket times are used. If you book something later, delete the old calendar and add it again.</p>${media.files.some(f => f.type === 'text/calendar') && h`<button class="main wide" data-act="file" data-id="${media.files.findIndex(f => f.type === 'text/calendar')}">Add reminders to calendar</button>`}<ul class="rem">${reminders(view.trip, state, now).slice(0, 60).map(r => h`${remindRow(r, now)}`)}</ul>`; }],
  packing: ['bag', 'Packing', () => [...new Set(view.trip.pack.map(p => p.group))].map(g => h`<h2>${g}</h2><div class="panel">${view.trip.pack.filter(p => p.group === g).map(p => box(p.id, h`${p.text}${p.notes && h`<br><span class="soft">${p.notes}</span>`}`, state.checks[p.id]))}</div>`)],
  shopping: ['yen', 'Shopping list', () => h`<div class="panel">${view.trip.shop.map(s => box(s.id, h`<b>${s.item}</b>${s.myr ? `, ${rm(s.myr)}` : ''}<br>${dayLabel(s.date)}, ${s.city}`, state.checks[s.id]))}</div>`],
  tax: ['star', 'Tax refund', () => h`<ol class="steps">${view.trip.tax.map(t => h`<li><b>${t.when}</b><br>${t.action}</li>`)}</ol>${sources([...new Set(view.trip.tax.flatMap(t => t.src))])}`],
  passes: ['train', 'Passes: buy or skip', () => h`<ul class="list">${view.trip.passes.map(p => h`<li class="panel"><h3>${p.name}</h3><p><span class="flag ${p.verdict === 'buy' ? 'ok' : ''}">${p.verdict === 'buy' ? 'Buy' : 'Skip'}</span> ${p.price ? yen(p.price) : ''}</p><p>${p.why}</p><p class="soft">${p.where}</p></li>`)}</ul>`],
  notes: ['pin', 'Good to know', () => view.trip.notes.map((n, i) => fold('n-' + i, n.topic, h`<p>${n.text}</p>${sources(n.src)}`))],
  stories: ['pagoda', 'Place stories', () => Object.entries(view.trip.stories).map(([k, p]) => fold('y-' + k, p.name || k, h`<p>${p.story}</p>${p.notice && h`<p class="callout"><b>Look for:</b> ${p.notice}</p>`}${sources(p.src)}`))],
  data: ['wallet', 'Trip file and backup', () => { const left = leftOver(view.plan, state, media.pics); return h`<div class="panel"><h3>Trip file</h3><p>Made ${new Date(view.trip.made).toLocaleString('en-GB')}. A new file keeps your stamps, notes, bookings and expenses.</p><div class="btns"><button data-act="fetch">Download the newest trip</button><button data-act="import">Import trip file</button></div></div>
    ${left.notes.length + left.bookings.length + left.pics.length > 0 && h`<div class="panel"><h3>No longer in the plan</h3><p>You saved these for places that the newest trip file does not have.</p><ul class="plain">${left.bookings.map(b => h`<li>Booking ${[b.code, b.seat, b.time].filter(Boolean).join(', ')}</li>`)}${left.notes.map(n => h`<li>${n}</li>`)}</ul>${left.pics.map(p => h`<figure class="scan"><img src="${media.url(p)}" alt="Your saved ticket"></figure>`)}</div>`}
    ${media.files.length > 0 && h`<div class="panel"><h3>Calendar and printable copy</h3><div class="btns">${media.files.map((f, i) => h`<button data-act="file" data-id="${i}">${f.type === 'text/calendar' ? 'Share calendar' : 'Share PDF'}</button>`)}</div></div>`}
    <div class="panel"><h3>Backup</h3><p>Saves your stamps, notes, expenses, bookings and ticket pictures. Keep it private.</p><div class="btns"><button class="main" data-act="backup">Save a backup</button><button data-act="restore">Restore from backup</button></div></div>
    <div class="panel"><h3>This app</h3><p>${app.cached ? 'Ready to use with no signal.' : 'Not stored for offline use yet. Open it once with internet.'}<br>Version ${app.version || 'unknown'}</p><p id="persist"></p><p class="soft">Fonts: Dela Gothic One and Zen Maru Gothic, SIL Open Font License.</p></div>`; }],
};
