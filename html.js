// Safe HTML: every value is escaped unless it came from h`` itself.
class Html { constructor(s) { this.s = s; } toString() { return this.s; } }
const esc = v => String(v).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const put = v => (v === null || v === undefined || v === false || v === '' ? '' : Array.isArray(v) ? v.map(put).join('') : v instanceof Html ? v.s : esc(v));
export const h = (t, ...v) => new Html(t.reduce((a, s, i) => a + put(v[i - 1]) + s));
