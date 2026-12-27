// Pure money logic. Every entry keeps its own currency and its value at home, so a new rate never rewrites the past.
// expense = { id, at, date, cur, amount, myr (value in home money), exact, category, method (wallet id), note }; below zero is money back
// move    = { id, at, date, from, to (wallet ids, '' is outside the app), out, in, fee (home money), note }
export const amountOf = e => ({ cur: e.cur || 'JPY', amount: e.amount ?? e.jpy }); // the first version stored yen only
const round = (n, digits) => Number(Math.sign(n) * Math.round(Number(Math.abs(n).toFixed(6)) * 10 ** digits) / 10 ** digits) || 0;
export const currency = (money, id) => money.currencies.find(c => c.id === id) || { id, name: id, symbol: id + ' ', decimals: 2, rate: 0 };

/** Change an amount into another currency, rounded the way that currency is paid. */
export function convert(money, amount, from, to) {
  if (from === to) return amount;
  const a = currency(money, from), b = currency(money, to);
  return a.rate && b.rate ? round(amount * a.rate / b.rate, b.decimals) : 0;
}

/** What an expense took from the wallet that paid it. In a home-money wallet, the exact bill wins over the rate. */
export function taken(money, account, e) {
  const { cur, amount } = amountOf(e);
  return account.cur === cur ? amount : account.cur === money.home ? e.myr : convert(money, amount, cur, account.cur);
}

export function balance(money, account, expenses, moves) {
  let n = account.start || 0;
  for (const e of expenses) if (e.method === account.id) n -= taken(money, account, e);
  for (const m of moves) {
    if (m.from === account.id) n -= m.out + (m.fee ? convert(money, m.fee, money.home, account.cur) : 0);
    if (m.to === account.id) n += m.in;
  }
  return round(n, currency(money, account.cur).decimals);
}
/** A wallet that was never filled in has no balance to show. */
export const known = (account, moves) => Number.isFinite(account.start) || moves.some(m => m.to === account.id);

/** Expenses, and the fees you paid for moving money, as one list. */
export const costs = (trip, expenses, moves) => [...expenses, ...moves.filter(m => m.fee).map(m => ({ id: 'fee-' + m.id, move: m.id, at: m.at, date: m.date, cur: trip.money.home, amount: m.fee, myr: m.fee, category: trip.settings.fees, method: m.from, note: 'Fee' }))];

export function budget(trip, expenses, moves) {
  const all = costs(trip, expenses, moves), ids = new Set(trip.money.categories.map(c => c.id));
  const lost = [...new Set([...all, ...trip.prepaid].map(x => x.category))].filter(id => !ids.has(id)).map(id => ({ id, name: id || 'No category', budget: null, lost: true }));
  const sum = (list, k) => round(list.reduce((n, x) => n + (x[k] || 0), 0), 2);
  const rows = [...trip.money.categories, ...lost].map(c => {
    const paid = sum(trip.prepaid.filter(p => p.category === c.id), 'myr'), spent = sum(all.filter(e => e.category === c.id), 'myr');
    return { ...c, paid, spent, left: round((c.budget || 0) - paid - spent, 2) };
  });
  const plain = rows.filter(r => !r.reserve), kept = rows.filter(r => r.reserve);
  const over = kept.reduce((n, r) => n + Math.max(0, -r.left), 0); // spending more than the emergency money eats into the rest
  return { rows, budget: sum(plain, 'budget'), paid: sum(rows, 'paid'), spent: sum(rows, 'spent'), left: round(sum(plain, 'left') - over, 2), reserve: sum(kept, 'budget') };
}

/** Will the cash you hold last until you next take some out? Things from the plan that you already paid drop out. */
export function cashAhead(trip, expenses, moves, date) {
  const got = new Set(moves.map(m => m.plan)), paid = new Set(expenses.map(e => e.plan));
  const next = trip.cash.take.find(t => !got.has(t.id) && t.date >= date);
  const need = trip.cash.list.filter(x => x.date >= date && (!next || x.date < next.date) && !paid.has(x.id)).reduce((n, x) => n + x.yen, 0);
  const wallets = trip.money.accounts.filter(a => a.kind === 'cash' && a.cur === trip.money.local && known(a, moves));
  return { next, need, have: wallets.length ? wallets.reduce((n, a) => n + balance(trip.money, a, expenses, moves), 0) : null };
}

/** Commas group thousands, the point is the decimal. Anything unclear is not a number, so it is never saved wrong. */
export function toNumber(s) {
  const t = String(s ?? '').trim();
  if (t === '') return '';
  return /^(\d+|\d{1,3}(,\d{3})+)?(\.\d*)?$/.test(t) && /\d/.test(t) ? Number(t.replaceAll(',', '')) : NaN;
}
