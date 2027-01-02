// Drawings used across the app: motifs, station stamps and kanji dates. No trip data here.
import { h } from './html.js';

const M = {
  torii: 'M5 9q19 5 38 0l1 6q-20 5-40 0zM10 21h28v4H10zM13 17h4v26h-4zM31 17h4v26h-4z',
  pagoda: 'M23 3h2v6h-2zM24 8l13 7H11zM17 16h14v4H17zM24 17l15 9H9zM15 27h18v4H15zM24 28l18 10H6zM13 39h22v5H13z',
  fuji: 'M3 41 18 14q6-5 12 0l15 27zM17 21l3 3 4-3 4 3 3-3-3-5q-4-3-8 0z',
  wave: 'M4 36C4 18 16 8 28 9c8 1 13 7 12 13-4-5-10-5-12-1-3 6 4 12 16 11v9H4z',
  tower: 'M23 3h2l1 9h-4zM21 13h6l2 12h-10zM18 27h12l5 17h-6l-5-9-5 9h-6z',
  castle: 'M24 4l10 7H14zM17 12h14v4H17zM24 13l15 9H9zM14 23h20v5H14zM6 30h36l3 14H3z',
  bridge: 'M4 30Q24 8 44 30v5Q24 14 4 35zM9 29h3v13H9zM18 23h3v19h-3zM27 23h3v19h-3zM36 29h3v13h-3z',
  bowl: 'M5 22h38c0 10-6 16-12 18v3H17v-3C11 38 5 32 5 22zM15 6q4 5 0 11h3q4-6 0-11zM24 4q4 6 0 13h3q4-7 0-13zM33 6q4 5 0 11h3q4-6 0-11z',
  cup: 'M8 18h26v4h4a5 5 0 0 1 0 12h-5c-2 5-6 7-12 7S8 37 8 28zM34 26v4h3a2 2 0 0 0 0-4zM16 5q4 4 0 9h3q4-5 0-9zM24 5q4 4 0 9h3q4-5 0-9z',
  bag: 'M9 16h30l3 28H6zM16 20v-6a8 8 0 0 1 16 0v6h-4v-6a4 4 0 0 0-8 0v6z',
  train: 'M13 5h22q5 0 5 6v20q0 6-6 6h-1l5 7h-5l-3-4H18l-3 4h-5l5-7h-1q-6 0-6-6V11q0-6 5-6zM13 11v10h22V11zM16 26a3 3 0 1 0 .100 0zM32 26a3 3 0 1 0 .100 0z',
  tram: 'M20 3h8v3h-2v4h8q4 0 4 4v20q0 4-4 4h-1l3 6h-5l-2-4H19l-2 4h-5l3-6h-1q-4 0-4-4V14q0-4 4-4h8V6h-2zM14 15v9h20v-9zM17 28a3 3 0 1 0 .100 0zM31 28a3 3 0 1 0 .100 0z',
  bus: 'M9 8h30q4 0 4 4v26h-4v4h-6v-4H15v4H9v-4H5V12q0-4 4-4zM9 13v12h30V13zM13 29a3 3 0 1 0 .100 0zM35 29a3 3 0 1 0 .100 0z',
  plane: 'M24 3q4 2 4 10v6l16 10v5l-16-5v9l5 4v3l-9-2-9 2v-3l5-4v-9L4 34v-5l16-10v-6q0-8 4-10z',
  walk: 'M26 4a4 4 0 1 0 .100 0zM21 14l8 1 3 8 6 3-1 4-8-4-2-4-2 7 6 6 2 10h-5l-2-8-6-5-3 7-6 7-3-3 5-6 5-15-3 2-2 6h-4l2-9z',
  key: 'M15 13a11 11 0 1 0 10.500 14H31v6h6v-6h7v-6H25.500A11 11 0 0 0 15 13zm0 7a4 4 0 1 1-.100 0z',
  lantern: 'M17 4h14v5H17zM14 11h20q8 12 0 26H14q-8-14 0-26zM12 19h24v2H12zM12 27h24v2H12zM17 39h14v4H17z',
  star: 'M24 4l6 13 14 2-10 10 2 14-12-7-12 7 2-14L4 19l14-2z',
  sun: 'M24 13a11 11 0 1 0 .100 0zM22 3h4v6h-4zM22 39h4v6h-4zM3 22h6v4H3zM39 22h6v4h-6z',
  cloud: 'M13 39a10 10 0 0 1-1-20A13 13 0 0 1 37 18a10.500 10.500 0 0 1-1 21z',
  partly: 'M17 5h3v6h-3zM5 17h6v3H5zM8 7l5 4-2 2-4-4zM29 7l2 2-4 4-2-2zM18 13q7 0 8 5-7 0-10 7-5 0-6-4 0-7 8-8zM19 42a8 8 0 0 1 0-16 11 11 0 0 1 20 1 7.500 7.500 0 0 1-1 15z',
  rain: 'M13 30a9 9 0 0 1-1-18A12 12 0 0 1 36 11a9.500 9.500 0 0 1-1 19zM14 34h4l-3 9h-4zM24 34h4l-3 9h-4zM34 34h4l-3 9h-4z',
  snow: 'M13 30a9 9 0 0 1-1-18A12 12 0 0 1 36 11a9.500 9.500 0 0 1-1 19zM14 34a2.500 2.500 0 1 0 .100 0zM25 38a2.500 2.500 0 1 0 .100 0zM35 34a2.500 2.500 0 1 0 .100 0z',
  days: 'M7 9h7V4h4v5h12V4h4v5h7v34H7zM12 19v19h24V19zM16 23h6v5h-6zM26 23h6v5h-6z',
  wallet: 'M5 13q0-6 6-6h26v5H12q-2 0-2 2h33v28H11q-6 0-6-6zM35 25a3.500 3.500 0 1 0 .100 0z',
  yen: 'M9 6h7l8 14 8-14h7l-9 16h6v4h-9v4h9v4h-9v9h-6v-9h-9v-4h9v-4h-9v-4h6z',
  menu: 'M6 11h36v5H6zM6 22h36v5H6zM6 33h36v5H6z',
  bell: 'M24 4q12 2 12 17 0 9 5 14H7q5-5 5-14Q12 6 24 4zM19 38h10q-1 6-5 6t-5-6z',
  tick: 'M7 25l5-5 8 8L37 10l5 5-22 23z',
  phone: 'M12 4h7l4 11-5 4q3 7 11 11l4-5 11 4v7q0 7-8 7Q6 41 5 12q0-8 7-8z',
  back: 'M29 7l5 5-12 12 12 12-5 5-17-17z',
  pin: 'M24 3q15 1 15 16 0 12-15 26Q9 31 9 19 9 4 24 3zm0 9a7 7 0 1 0 .100 0z',
};
const KIND = { sight: 'torii', food: 'bowl', cafe: 'cup', shop: 'bag', train: 'train', bus: 'bus', tram: 'tram', walk: 'walk', flight: 'plane', hotel: 'key', errand: 'star', ticket: 'star' };
export const motifOf = s => (M[s.motif] ? s.motif : KIND[s.kind] || 'star');
export const glyph = (name, cls) => h`<svg class="glyph ${cls || ''}" viewBox="0 0 48 48" aria-hidden="true"><path fill-rule="evenodd" d="${M[name] || M.star}"/></svg>`;

const hash = s => [...String(s)].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7);
const ring = (n, r1, r2) => Array.from({ length: n * 2 }, (_, i) => { const r = i % 2 ? r2 : r1, a = Math.PI * i / n; return `${(50 + r * Math.sin(a)).toFixed(1)},${(50 - r * Math.cos(a)).toFixed(1)}`; }).join(' ');
const EDGES = [
  h`<circle cx="50" cy="50" r="46" stroke-width="3.500"/><circle cx="50" cy="50" r="40" stroke-width="1.500"/>`,
  h`<polygon points="${ring(24, 48, 44)}" stroke-width="3"/><circle cx="50" cy="50" r="39" stroke-width="1.500"/>`,
  h`<rect x="6" y="6" width="88" height="88" rx="9" stroke-width="3.500"/><rect x="12" y="12" width="76" height="76" rx="5" stroke-width="1.500"/>`,
  h`<polygon points="50,3 90.700,26.500 90.700,73.500 50,97 9.300,73.500 9.300,26.500" stroke-width="3.500"/><polygon points="50,10 84.600,30 84.600,70 50,90 15.400,70 15.400,30" stroke-width="1.500"/>`,
];
/** A station stamp. The same place always gets the same shape and tilt. */
export function stamp(s, date, cls) {
  const n = hash(s.id);
  return h`<svg class="stamp t${n % 5} ${cls || ''}" viewBox="0 0 100 100" aria-hidden="true"><g fill="none" stroke="currentColor">${EDGES[n % 4]}</g>
    <g fill="currentColor"><svg x="26" y="17" width="48" height="48" viewBox="0 0 48 48"><path fill-rule="evenodd" d="${M[motifOf(s)]}"/></svg><text x="50" y="81" text-anchor="middle">${Number(date.slice(5, 7))}.${Number(date.slice(8))}</text></g></svg>`;
}

const DIGIT = '〇一二三四五六七八九';
export const kanji = n => (n < 10 ? DIGIT[n] : (n < 20 ? '' : DIGIT[Math.floor(n / 10)]) + '十' + (n % 10 ? DIGIT[n % 10] : ''));
export const kanjiDay = date => `${kanji(Number(date.slice(5, 7)))}月${kanji(Number(date.slice(8)))}日`;
export const kanjiWeekday = date => '日月火水木金土'[new Date(date + 'T00:00:00Z').getUTCDay()];
