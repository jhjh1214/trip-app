// The Money tab: what is left, your wallets, the history, the budget and the cash plan. Reads state; changes nothing.
import { h } from './html.js';
import { cash, dayLabel, localDate, pickDay, rm, spent, yen } from './logic.js';
import { amountOf, balance, budget, cashAhead, convert, costs, currency, known } from './money.js';
import { editBtn, fold } from './parts.js';
import { state, view } from './store.js';

const money = () => view.trip.money;
export const show = (n, cur) => cash(n, currency(money(), cur));
export const nameOf = (list, id) => money()[list].find(x => x.id === id)?.name || id || 'None';
const balanceOf = a => balance(money(), a, state.expenses, state.moves);
const sum = list => list.reduce((n, x) => n + x.yen, 0);
/** The date where you are: the trip day during the trip, else the date at home. */
export function today() {
  const p = pickDay(view.trip.days, Date.now());
  return p.phase === 'during' ? p.day.date : localDate(Date.now(), view.trip.settings.homeZone);
}

const PAGES = [['', 'Overview'], ['wallets', 'Wallets'], ['history', 'History'], ['budget', 'Budget'], ['cash', 'Cash']];
const tabs = on => h`<div class="seg" role="group" aria-label="Money pages">${PAGES.map(([k, t]) => h`<a href="#money${k && '/' + k}" ${k === on ? h`aria-current="page"` : ''}>${t}</a>`)}</div>`;
const meter = (label, used, goal) => goal > 0 && h`<progress class="${used > goal ? 'over' : ''}" max="${goal}" value="${Math.min(Math.max(used, 0), goal)}" aria-label="${label}"></progress>`;

const entry = e => { const { cur, amount } = amountOf(e); return h`<li><button class="entry" data-act="${e.move ? 'move' : 'spend'}" data-id="${e.move || e.id}"><span><b>${e.note || nameOf('categories', e.category)}</b><i>${nameOf('categories', e.category)}, ${nameOf('accounts', e.method)}</i></span><span class="num"><b>${amount < 0 ? '+' + show(-amount, cur) : show(amount, cur)}</b>${cur !== money().home && h`<i>${rm(e.myr)}</i>`}</span></button></li>`; };
const place = id => (id ? nameOf('accounts', id) : 'outside the app');
const moved = m => { const to = money().accounts.find(a => a.id === m.to), from = money().accounts.find(a => a.id === m.from); return h`<li><button class="entry" data-act="move" data-id="${m.id}"><span><b>${m.note || 'Moved money'}</b><i>From ${place(m.from)} to ${place(m.to)}</i></span><span class="num"><b>${to ? show(m.in, to.cur) : show(m.out, from?.cur)}</b></span></button></li>`; };
const newest = (a, b) => (a.date + a.at < b.date + b.at ? 1 : -1);
const line = x => (x.out === undefined ? entry(x) : moved(x));

const KINDS = { cash: 'Cash', ic: 'Travel card', bank: 'Bank card', credit: 'Credit card' };
const purse = (a, flat) => { const b = balanceOf(a), set = known(a, state.moves), credit = a.kind === 'credit';
  const body = h`${KINDS[a.kind] !== a.name && h`<span>${KINDS[a.kind]}</span>`}<strong>${a.name}</strong><b class="num">${credit ? show(-b || 0, a.cur) : set ? show(b, a.cur) : 'Not set'}</b><i>${credit ? 'spent on this card' : set ? (b < 0 ? 'below zero, so count it again' : 'in it now') : 'Tap to enter what is in it'}</i>`; return flat === true ? h`<div class="purse k-${a.kind}">${body}</div>` : h`<button class="purse k-${a.kind}" data-act="purse" data-id="${a.id}">${body}</button>`; };

/** One wallet, opened. */
export function purseSheet(a) {
  const b = balanceOf(a), list = [...state.expenses.filter(e => e.method === a.id), ...state.moves.filter(m => m.from === a.id || m.to === a.id)].sort(newest);
  return h`<div class="sheethead"><h2>${a.name}</h2><button data-act="close">Close</button></div><div class="scroll">${purse(a, true)}
    ${a.kind !== 'credit' && h`<form data-form="count" data-id="${a.id}"><label class="field">Count it: what is in it now? (${currency(money(), a.cur).symbol})<input name="now" inputmode="decimal" autocomplete="off" required></label>
      ${known(a, state.moves) && h`<label class="check"><input type="checkbox" name="lost"><span>If money is missing, save it as an expense</span></label>`}<div class="btns"><button class="main">Save the amount</button></div></form>`}
    <div class="btns"><button data-act="spend" data-id="" data-method="${a.id}">Add expense</button><button data-act="move" data-id="" data-to="${a.id}">Put money in</button>${editBtn('Edit wallet', 'accounts', a.id)}</div>
    ${list.length > 0 && h`<h3>Latest</h3><ul class="menu">${list.slice(0, 15).map(line)}</ul>`}</div>`;
}

function lowCash() {
  const c = cashAhead(view.trip, state.expenses, state.moves, today());
  if (c.have === null || c.have >= c.need || !c.need) return '';
  return h`<p class="callout"><b>Cash is running low.</b> You hold ${yen(c.have)}. ${c.next ? `Until ${c.next.title} on ${dayLabel(c.next.date)}` : 'Until the end of the trip'} you need about ${yen(c.need)}.</p>`;
}

function dayPanel(d) {
  const all = costs(view.trip, state.expenses, state.moves), need = view.trip.cash.list.filter(x => x.date === d.date), rows = money().categories.filter(c => d.budgets[c.id] > 0);
  return h`<h2>${dayLabel(d.date, true)}</h2><div class="panel">${rows.map(c => { const x = spent(all, d.date, c.id), goal = d.budgets[c.id]; return h`<p class="row"><span>${c.name}</span><span class="num">${rm(x)} of ${rm(goal)}</span></p>${meter(c.name + ' today', x, goal)}`; })}
    ${need.length > 0 && h`<p class="row"><span>Cash to carry</span><span class="num">${yen(sum(need))}</span></p>`}<p class="row"><b>All spending</b><b class="num">${rm(spent(all, d.date))}</b></p><div class="btns">${editBtn('Edit the day budget', 'days', d.date)}</div></div>`;
}

const pages = {
  ''() {
    const p = pickDay(view.trip.days, Date.now()), b = budget(view.trip, state.expenses, state.moves), left = view.trip.days.filter(d => d.date >= p.day.date).length, latest = [...state.expenses, ...state.moves].sort(newest).slice(0, 5);
    return h`${b.budget > 0 ? h`<p class="soft">${b.left < 0 ? 'Over your budget by' : 'Left to spend'}</p><p class="total num ${b.left < 0 ? 'late' : ''}">${rm(Math.abs(b.left))}</p>${meter('Budget used', b.paid + b.spent, b.budget)}
      <p class="facts"><span>${rm(b.paid)} paid before</span><span>${rm(b.spent)} spent</span></p>${p.phase !== 'after' && b.left > 0 && h`<p>About <b>${rm(b.left / left)}</b> a day for ${left} ${left === 1 ? 'day' : 'days'}.</p>`}`
      : h`<p class="total num">${rm(b.spent)}</p><p class="soft">spent so far. <a href="#money/budget">Set a budget</a></p>`}
      <div class="btns"><button class="main" data-act="spend" data-id="">Add expense</button><button data-act="move" data-id="">Move money</button></div>${lowCash()}
      <h2>Your wallets</h2><div class="rail">${money().accounts.map(a => purse(a))}</div>${dayPanel(p.day)}
      <h2>Latest</h2>${latest.length ? h`<ul class="menu">${latest.map(line)}</ul>` : h`<p class="empty">Nothing yet. Add your first expense above.</p>`}`;
  },
  wallets: () => h`<p class="lead">Tap a wallet to count it, fill it or see where the money went.</p><div class="purses">${money().accounts.map(a => purse(a))}</div>
    <div class="btns"><button class="main" data-act="move" data-id="">Move money</button>${editBtn('Add a wallet', 'accounts', '')}</div><p class="soft">Use Move money when you take out cash, fill your travel card or change money.</p>`,
  history() {
    const f = view.filter, all = costs(view.trip, state.expenses, state.moves), used = new Set(all.map(e => e.category));
    const cats = [...money().categories, ...[...used].filter(id => !money().categories.some(c => c.id === id)).map(id => ({ id, name: id }))];
    const paid = all.filter(e => (!f.category || e.category === f.category) && (!f.method || e.method === f.method)), moves = f.category ? [] : state.moves.filter(m => !f.method || m.from === f.method || m.to === f.method);
    const list = [...paid, ...moves].sort(newest), dates = [...new Set(list.map(x => x.date))];
    const choose = (key, label, options) => h`<label class="field">${label}<select data-act="filter" data-id="${key}"><option value="">All</option>${options.map(x => h`<option value="${x.id}" ${f[key] === x.id ? 'selected' : ''}>${x.name}</option>`)}</select></label>`;
    return h`<div class="two">${choose('category', 'Category', cats)}${choose('method', 'Wallet', money().accounts)}</div><p class="row"><span>${paid.length} ${paid.length === 1 ? 'expense' : 'expenses'}</span><b class="num">${rm(spent(paid))}</b></p>
      ${dates.length ? dates.map((x, i) => fold('e-' + x, `${dayLabel(x)}, ${rm(spent(paid, x))}`, h`<ul class="menu">${list.filter(e => e.date === x).map(line)}</ul>`, i === 0)) : h`<p class="empty">Nothing here yet.</p>`}
      <div class="btns"><button class="main" data-act="spend" data-id="">Add expense</button>${state.expenses.length + state.moves.length > 0 && h`<button data-act="csv">Export as CSV</button>`}</div>`;
  },
  budget() {
    const b = budget(view.trip, state.expenses, state.moves), link = (list, title, info) => h`<li><a href="#edit/${list}"><span>${title}</span><span class="soft num">${info}</span></a></li>`, local = currency(money(), money().local);
    const row = c => { const used = c.paid + c.spent, body = h`<span class="row"><b>${c.name}</b><b class="num">${!c.budget ? rm(used) : c.left < 0 ? `${rm(-c.left)} over` : `${rm(c.left)} left`}</b></span>${meter(c.name, used, c.budget)}<span class="soft">${c.lost ? 'This category was removed' : c.reserve ? 'Emergency money, kept apart' : c.budget ? `${rm(used)} used of ${rm(c.budget)}` : 'No budget set'}</span>`; return h`<li>${c.lost ? body : h`<button class="budget" data-act="edit" data-list="categories" data-id="${c.id}">${body}</button>`}</li>`; };
    return h`<p class="lead">${rm(b.budget)} for the trip${b.reserve > 0 && `, plus ${rm(b.reserve)} for emergencies`}. Tap a category to change it.</p><ul class="menu">${b.rows.map(row)}</ul><div class="btns">${editBtn('Add a category', 'categories', '')}</div>
      <h2>Set up</h2><ul class="menu">${link('days', 'Budget for each day', '')}${link('prepaid', 'Paid before the trip', rm(b.paid))}${link('currencies', 'Currencies and rates', `${show(1000, local.id)} = ${rm(convert(money(), 1000, local.id, money().home))}`)}${link('settings', 'Trip settings', '')}</ul>`;
  },
  cash() {
    const c = view.trip.cash, set = view.trip.settings, got = new Map(state.moves.map(m => [m.plan, m])), paid = new Set(state.expenses.map(e => e.plan)), dates = [...new Set(c.list.map(x => x.date))];
    return h`${lowCash()}<h2>Getting cash</h2>${c.take.length > 0 && h`<div class="panel">${c.take.map(x => h`<div class="take"><p class="row"><b>${x.title}</b><b class="num">${yen(x.yen)}</b></p><p class="soft">${dayLabel(x.date)}. ${x.text}</p>${got.has(x.id) ? h`<p><span class="flag ok">In your wallet</span></p>` : h`<div class="btns"><button data-act="move" data-id="" data-plan="${x.id}">I have it</button></div>`}</div>`)}<p class="row"><b>Total</b><b class="num">${yen(sum(c.take))} (${rm(sum(c.take) * view.trip.rate)})</b></p></div>`}
      <p>${yen(sum(c.list))} is for places that need cash. ${set.cashReserve > 0 && `Keep ${yen(set.cashReserve)} apart. `}${set.cashWhy}</p>
      <h2>Cash for each day</h2><p class="soft">Tap one when you pay it. It opens as an expense.</p>${dates.map(d => { const list = c.list.filter(x => x.date === d); return fold('cash-' + d, h`<span class="row wide"><span>${dayLabel(d)}</span><span class="num">${yen(sum(list))}</span></span>`, h`<ul class="menu">${list.map(x => h`<li><button class="entry" data-act="${paid.has(x.id) ? 'planned' : 'spend'}" data-id="${paid.has(x.id) ? x.id : ''}" data-plan="${x.id}"><span>${x.name}${paid.has(x.id) && h` <span class="flag ok">Paid</span>`}</span><span class="num">${yen(x.yen)}</span></button></li>`)}</ul>`, d === today()); })}
      <div class="btns"><a class="btn" href="#edit/take">Edit getting cash</a><a class="btn" href="#edit/cashdays">Edit cash for each day</a></div>`;
  },
};
export const moneyPage = arg => { const page = Object.hasOwn(pages, arg || '') ? arg || '' : ''; return h`<h1>Money</h1>${tabs(page)}${pages[page]()}`; };
