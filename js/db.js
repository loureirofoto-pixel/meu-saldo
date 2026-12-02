const STORES = ["wallets", "categories", "recurring", "movements", "debts", "goals", "achievements", "closes"];

function request(req) {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export function openDatabase(name) {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(name, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      for (const store of STORES) {
        if (!db.objectStoreNames.contains(store)) db.createObjectStore(store, { keyPath: "id" });
      }
      if (!db.objectStoreNames.contains("meta")) db.createObjectStore("meta", { keyPath: "key" });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function loadModel(db) {
  const tx = db.transaction([...STORES, "meta"], "readonly");
  const model = { settings: null };
  for (const store of STORES) {
    model[store] = await request(tx.objectStore(store).getAll());
  }
  const settings = await request(tx.objectStore("meta").get("settings"));
  model.settings = settings?.value || null;
  return model;
}

export function saveModel(db, model) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction([...STORES, "meta"], "readwrite");
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error || new Error("Não foi possível gravar no aparelho."));
    for (const store of STORES) {
      const objectStore = tx.objectStore(store);
      const cleared = objectStore.clear();
      cleared.onsuccess = () => {
        for (const record of model[store] || []) objectStore.put(record);
      };
    }
    tx.objectStore("meta").put({ key: "settings", value: model.settings });
    tx.objectStore("meta").put({ key: "schema", value: 1 });
  });
}

export function saveSafety(db, payload) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction("meta", "readwrite");
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.objectStore("meta").put({ key: "safety", value: payload });
  });
}
