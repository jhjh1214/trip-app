// Everything private lives here, in this phone's IndexedDB. App updates never touch it.
let opening;
function db() {
  return opening ||= new Promise((ok, no) => {
    const r = indexedDB.open('trip', 1);
    r.onupgradeneeded = () => { r.result.createObjectStore('kv'); r.result.createObjectStore('vouchers', { keyPath: 'id' }); };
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
    if (again && e?.name === 'InvalidStateError') { opening = null; return run(stores, mode, work, false); }
    throw e;
  }
}

export const get = key => run(['kv'], 'readonly', t => t.objectStore('kv').get(key));
export const set = (key, value) => run(['kv'], 'readwrite', t => { t.objectStore('kv').put(value, key); });
export const vouchers = () => run(['vouchers'], 'readonly', t => t.objectStore('vouchers').getAll());
export const putVouchers = list => run(['vouchers'], 'readwrite', t => { for (const v of list) t.objectStore('vouchers').put(v); });
export const dropVoucher = id => run(['vouchers'], 'readwrite', t => { t.objectStore('vouchers').delete(id); });

/** Replace everything in one step: it either all lands or nothing changes. */
export const replaceAll = (kv, list) => run(['kv', 'vouchers'], 'readwrite', t => {
  const k = t.objectStore('kv'), v = t.objectStore('vouchers');
  k.clear(); v.clear();
  for (const [key, value] of Object.entries(kv)) k.put(value, key);
  for (const x of list) v.put(x);
});
