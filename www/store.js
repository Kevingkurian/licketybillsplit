// IndexedDB storage: "kv" for saved people and the bill in progress, "bills" for history (incl. photos).
const Store = (() => {
  let dbPromise;
  function db() {
    dbPromise =
      dbPromise ||
      new Promise((resolve, reject) => {
        const req = indexedDB.open("licketybillsplit", 1);
        req.onupgradeneeded = () => {
          req.result.createObjectStore("kv");
          req.result.createObjectStore("bills", { keyPath: "id" });
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      });
    return dbPromise;
  }

  async function run(storeName, mode, fn) {
    const d = await db();
    return new Promise((resolve, reject) => {
      const tx = d.transaction(storeName, mode);
      const req = fn(tx.objectStore(storeName));
      tx.oncomplete = () => resolve(req && req.result);
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  }

  return {
    get: (key) => run("kv", "readonly", (s) => s.get(key)),
    set: (key, value) => run("kv", "readwrite", (s) => s.put(value, key)),
    del: (key) => run("kv", "readwrite", (s) => s.delete(key)),
    allBills: () => run("bills", "readonly", (s) => s.getAll()),
    getBill: (id) => run("bills", "readonly", (s) => s.get(id)),
    putBill: (bill) => run("bills", "readwrite", (s) => s.put(bill)),
    deleteBill: (id) => run("bills", "readwrite", (s) => s.delete(id)),
  };
})();
