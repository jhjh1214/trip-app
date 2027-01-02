// Shared state. app.js changes it; screens.js only reads it.
import * as db from './db.js';

export const KEYS = { marks: {}, checks: {}, notes: {}, mine: {}, expenses: [], moves: [], edits: {} };
export const state = structuredClone(KEYS);
// plan is the trip file, flat the plan with your edits, trip also has the times on your tickets
export const view = { plan: null, flat: null, trip: null, weather: null, picked: null, open: new Set(), pin: null, fresh: null, filter: { category: '', method: '' } };
export const app = { cached: null, version: '' };

const urls = new Map();
export const media = {
  pics: [], files: [], photos: new Map(),
  url(p) { if (!urls.has(p.id)) urls.set(p.id, URL.createObjectURL(new Blob([p.data], { type: p.type }))); return urls.get(p.id); },
  async load() {
    this.pics = await db.vouchers(); this.files = (await db.get('files')) || [];
    for (const u of [...this.photos.values(), ...urls.values()]) URL.revokeObjectURL(u);
    urls.clear();
    this.photos = new Map((await db.photos()).map(p => [p.id, URL.createObjectURL(new Blob([p.data], { type: p.type }))]));
  },
};
