// The editor: every list and every field in the trip, drawn from the descriptions in edit.js.
import { glyph } from './art.js';
import { countEdits, edited, items, LISTS, NESTED, readField } from './edit.js';
import { h } from './html.js';
import { clock, dayLabel, localDate, signs } from './logic.js';
import { editBtn } from './parts.js';
import { state, view } from './store.js';

/** The same item as the trip file has it, without your changes. */
export const original = (name, id, parent) => items(edited(view.plan, {}), name, name === 'stops' ? '' : parent).find(x => x.id === id);
export const current = (name, id, parent) => items(view.flat, name, name === 'stops' ? '' : parent).find(x => x.id === id);

const GROUPS = [['Your plan', ['days', 'wallet', 'todos', 'checks', 'pack', 'shop']], ['Money', ['accounts', 'categories', 'prepaid', 'currencies', 'take', 'cashdays']], ['Guide', ['notes', 'phrases', 'sos', 'tax', 'passes', 'stories']], ['App', ['settings']]];
const back = (href, text) => h`<a class="btn backbtn" href="${href}">${glyph('back')} ${text}</a>`;
const label = (name, x) => LISTS[name].name(x) || 'No name';
/** A second line, so that two items with the same name can be told apart. */
const detail = (name, x) => ({ days: () => dayLabel(x.date), stops: () => clock(x.start, x.tz), meals: () => x.slot, take: () => dayLabel(x.date), cashdays: () => dayLabel(x.date), shop: () => x.date && dayLabel(x.date), pack: () => x.group, checks: () => (x.part === 'morning' ? 'Before you leave' : 'Before you sleep'), wallet: () => x.when, prepaid: () => x.category })[name]?.();

function index() {
  const n = countEdits(state.edits);
  return h`${back('#more', 'More')}<h1>Edit everything</h1><p class="lead">Change, add or remove anything in the app. Your changes stay when you download a newer trip.</p>
    ${GROUPS.map(([title, lists]) => h`<h2>${title}</h2><ul class="menu">${lists.map(k => { const mine = Object.keys(state.edits[k] || {}).length; return h`<li><a href="#edit/${k}"><span>${LISTS[k].title}</span>${mine > 0 && h`<span class="flag">${mine} changed</span>`}</a></li>`; })}</ul>`)}
    ${n > 0 && h`<div class="btns"><button class="bad" data-act="undoall">Undo all ${n} changes</button></div>`}
    <p class="soft">Stops, routes and places to eat: open a day or a stop, then tap Edit. The PDF copy always shows the plan from the trip file.</p>`;
}

export function editPage(name, parent) {
  if (!Object.hasOwn(LISTS, name || '')) return index();
  const L = LISTS[name], nested = NESTED.includes(name), list = items(view.flat, name, parent), mine = state.edits[name] || {};
  if (nested && !parent) return index();
  const home = !nested ? back('#edit', 'Edit everything') : name === 'stops' ? back(`#days/${parent}`, dayLabel(parent)) : back(`#stop/${parent}`, current('stops', parent)?.title || 'Back');
  const gone = items(edited(view.plan, {}), name, parent).filter(x => mine[x.id]?.gone);
  return h`${home}<h1>${L.title}</h1>${!L.fixed && h`<div class="btns">${editBtn(`Add a ${L.one}`, name, '', parent)}</div>`}
    <ul class="menu edits">${list.map(x => h`<li><button class="entry" data-act="edit" data-list="${name}" data-id="${x.id}" data-parent="${parent || ''}"><span><b>${label(name, x)}</b>${detail(name, x) && h`<i>${detail(name, x)}</i>`}</span>${x.touched && h`<span class="flag">${x.added ? 'Added' : 'Changed'}</span>`}</button>${name === 'days' && h`<a class="btn small" href="#edit/stops/${x.date}">Stops</a>`}</li>`)}</ul>
    ${!list.length && h`<p class="empty">Nothing here yet.</p>`}
    ${gone.length > 0 && h`<h2>Removed</h2><ul class="menu">${gone.map(x => h`<li class="row"><span>${label(name, x)}</span><button class="small" data-act="putback" data-list="${name}" data-id="${x.id}">Put back</button></li>`)}</ul>`}`;
}

/** Times with a date are typed in home time. */
export const toLocal = iso => (iso ? `${localDate(iso, view.trip.settings.homeZone)}T${clock(iso, view.trip.settings.homeZone)}` : '');
const unit = d => ({ home: ` (${signs.home.symbol})`, local: ` (${signs.local.symbol})`, moment: ` (${view.trip.settings.homeName} time)` })[d.type] || '';
const words = (d, v, t) => { if (v === '' || (Array.isArray(v) && !v.length)) return 'empty'; if (d.type === 'tick') return v ? 'on' : 'off'; if (d.type === 'moment') return toLocal(v).replace('T', ' '); if (d.type === 'many') return `${v.length} chosen`; if (d.type === 'pick') return d.of(t).find(([k]) => k === String(v))?.[1] || v; return v; };

function input(d, x, file) {
  const t = view.flat, v = x ? readField(x, d) : '', need = d.must ? 'required' : '', was = file && JSON.stringify(readField(file, d)) !== JSON.stringify(v) && h`<small class="soft">In the trip file: ${words(d, readField(file, d), t)}</small>`;
  const named = text => (/^\d{4}-\d\d-\d\d$/.test(text) ? dayLabel(text) : text);
  if (d.type === 'tick') return h`<label class="check"><input type="checkbox" name="${d.key}" ${v ? 'checked' : ''}><span>${d.label}</span></label>${was}`;
  if (d.type === 'many') return h`<fieldset class="pick"><legend>${d.label}</legend>${d.of(t).map(([k, text]) => h`<label><input type="checkbox" name="${d.key}" value="${k}" ${v.includes(k) ? 'checked' : ''}><span>${named(text)}</span></label>`)}</fieldset>${was}`;
  const inside = d.type === 'long' ? h`<textarea name="${d.key}" rows="${Math.min(8, Math.max(2, Math.ceil(String(v).length / 34) + (String(v).match(/\n/g) || []).length))}" ${need}>${v}</textarea>`
    : d.type === 'pick' ? h`<select name="${d.key}">${[...(v !== '' && !d.of(t).some(([k]) => k === String(v)) ? [[String(v), String(v)]] : []), ...d.of(t)].map(([k, text]) => h`<option value="${k}" ${k === String(v) ? 'selected' : ''}>${named(text)}</option>`)}</select>`
    : h`<input name="${d.key}" ${{ time: h`type="time"`, date: h`type="date"`, moment: h`type="datetime-local"`, link: h`inputmode="url"`, number: h`inputmode="decimal"`, home: h`inputmode="decimal"`, local: h`inputmode="decimal"` }[d.type] || ''} value="${d.type === 'moment' ? toLocal(v) : v}" autocomplete="off" ${need} ${d.near && h`list="near-${d.key}"`}>${d.near && h`<datalist id="near-${d.key}">${d.near(t).map(o => h`<option value="${o}">`)}</datalist>`}`;
  return h`<label class="field">${d.label}${unit(d)}${inside}</label>${d.hint && h`<small class="soft">${d.hint}</small>`}${was}`;
}

/** The form for one item. An empty id makes a new one. */
export function editForm(name, id, parent) {
  const L = LISTS[name], patch = state.edits[name]?.[id], x = id ? current(name, id, parent) : { ...structuredClone(L.blank || {}), ...(name === 'stops' && { day: parent, tz: view.flat.days.find(d => d.date === parent)?.tz }) }, file = patch && !patch.added ? original(name, id, parent) : null;
  const ticket = name === 'stops' && id && view.trip.wallet.find(c => c.stop === id && c.mine?.time);
  return h`<form class="editor" data-form="edit" data-list="${name}" data-id="${id}" data-parent="${parent || ''}"><div class="sheethead"><h2>${id ? `Edit ${L.one}` : `New ${L.one}`}</h2><button type="button" data-act="close">Cancel</button></div><div class="scroll">
    ${ticket && h`<p class="callout">The app shows ${ticket.mine.time}, the time on your ticket. To change that, edit the booking on its card in Wallet.</p>`}
    ${L.fields(view.flat).map(d => input(d, x, file))}
    ${id && !L.fixed && h`<div class="btns"><button type="button" class="bad" data-act="remove" data-list="${name}" data-id="${id}">Remove this ${L.one}</button></div>`}${file && h`<div class="btns"><button type="button" data-act="putback" data-list="${name}" data-id="${id}">Go back to the trip file</button></div>`}</div>
    <div class="savebar"><button class="main wide">Save</button></div></form>`;
}
