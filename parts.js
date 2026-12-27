// Small pieces of HTML that several screens share.
import { h } from './html.js';
import { view } from './store.js';

export const web = (url, text) => /^https?:/.test(url) && h`<a href="${url}" target="_blank" rel="noopener noreferrer">${text} (needs data)</a>`;
const host = u => { try { return new URL(u).hostname.replace(/^www\./, ''); } catch { return 'source'; } };
export const fold = (id, title, body, isOpen) => h`<details class="fold" data-id="${id}" ${view.open.has(id) || isOpen ? 'open' : ''}><summary>${title}</summary><div>${body}</div></details>`;
export const sources = list => list?.length > 0 && fold('src-' + list[0], 'Where this was checked', h`<ul class="plain">${list.map(u => h`<li>${web(u, host(u))}</li>`)}</ul>`);
export const pair = (k, v) => v && h`<div><dt>${k}</dt><dd>${v}</dd></div>`;
export const box = (id, text, on) => h`<label class="check"><input type="checkbox" data-act="check" data-id="${id}" ${on ? 'checked' : ''}><span>${text}</span></label>`;
/** A page title with a way to edit what is on the page. */
export const titled = (title, list) => h`<div class="headrow"><h1>${title}</h1>${list && h`<a class="btn small" href="#edit/${list}">Edit</a>`}</div>`;
export const editBtn = (label, list, id, parent) => h`<button class="small" data-act="edit" data-list="${list}" data-id="${id}" data-parent="${parent || ''}">${label}</button>`;
/** Facts you typed yourself were not checked against a source, so they say so. */
export const yours = x => x.touched && h`<span class="flag">${x.added ? 'Added by you' : 'Changed by you'}</span>`;
