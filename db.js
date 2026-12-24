// Everything private lives here, in this phone's IndexedDB. App updates never touch it.
let opening;
function db() {
  return opening ||= new Promise((ok, no) => {
    const r = indexedDB.open('trip', 2);
    r.onupgradeneeded = e => {
      if (e.oldVersion < 1) { r.result.createObjectStore('kv'); r.result.createObjectStore('vouchers', { keyPath: 'id' }); }
      if (e.oldVersion < 2) r.result.createObjectStore('photos', { keyPath: 'id' });
    };
    r.onsuccess = () => {
      r.result.onclose = () => { opening = null; }; // iOS may close it while the app sleeps
      r.result.onversionchange = () => { r.result.close(); opening = null; };
      ok(r.result);
    };
    r.onerror = () => { opening = null; no(r.error); };
  });
}

async function run(stores, mode, work, again = true) {
  try {
    const d = await db();
    return await new Promise((ok, no) => {
      const tx = d.transaction(stores, mode, { durability: 'strict' });
      const req = work(tx);
      tx.oncomplete = () => ok(req?.result);
      tx.onerror = tx.onabort = () => no(tx.error);
    });
  } catch (e) {
    // After sleep, iOS reports a lost database in several ways. Try once more.
    if (again && e?.name !== 'QuotaExceededError') { opening = null; return run(stores, mode, work, false); }
    throw e;
  }
}

export const get = key => run(['kv'], 'readonly', t => t.objectStore('kv').get(key));
export const set = (key, value) => run(['kv'], 'readwrite', t => { t.objectStore('kv').put(value, key); });
export const vouchers = () => run(['vouchers'], 'readonly', t => t.objectStore('vouchers').getAll());
export const putVouchers = list => run(['vouchers'], 'readwrite', t => { for (const v of list) t.objectStore('vouchers').put(v); });
export const dropVoucher = id => run(['vouchers'], 'readwrite', t => { t.objectStore('vouchers').delete(id); });

export const photos = () => run(['photos'], 'readonly', t => t.objectStore('photos').getAll());

/** Import the single trip file. Ticks, notes, expenses and vouchers you added yourself stay. */
export const putPack = (trip, files, vouchers, photos) => run(['kv', 'vouchers', 'photos'], 'readwrite', t => {
  const kv = t.objectStore('kv'), v = t.objectStore('vouchers'), p = t.objectStore('photos');
  kv.put(trip, 'trip'); kv.put(files, 'files');
  v.delete(IDBKeyRange.bound('pack-', 'pack-\uffff'));
  for (const x of vouchers) v.put(x);
  p.clear();
  for (const x of photos) p.put(x);
});

/** Replace everything in one step: it either all lands or nothing changes. */
export const replaceAll = (kv, list) => run(['kv', 'vouchers'], 'readwrite', t => {
  const k = t.objectStore('kv'), v = t.objectStore('vouchers');
  k.clear(); v.clear();
  for (const [key, value] of Object.entries(kv)) k.put(value, key);
  for (const x of list) v.put(x);
});
