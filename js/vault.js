// Fişçi — fiş kasası: fiş fotoğraflarını cihazda (IndexedDB) saklar
const DB = "fisci-kasa", STORE = "fisler";
let dbp = null;

function open() {
  if (!dbp) {
    dbp = new Promise((res, rej) => {
      try {
        const r = indexedDB.open(DB, 1);
        r.onupgradeneeded = () => r.result.createObjectStore(STORE);
        r.onsuccess = () => res(r.result);
        r.onerror = () => rej(r.error);
      } catch (e) { rej(e); }
    }).catch(e => { dbp = null; throw e; });
  }
  return dbp;
}

async function tx(mode, fn) {
  const db = await open();
  return new Promise((res, rej) => {
    const t = db.transaction(STORE, mode);
    const out = fn(t.objectStore(STORE));
    t.oncomplete = () => res(out?.result);
    t.onerror = () => rej(t.error);
  });
}

export const vault = {
  async put(id, blob) { try { await tx("readwrite", s => s.put(blob, id)); return true; } catch { return false; } },
  async get(id) { try { return await tx("readonly", s => s.get(id)); } catch { return null; } },
  async del(id) { try { await tx("readwrite", s => s.delete(id)); } catch { /* yok */ } },
  async clear() { try { await tx("readwrite", s => s.clear()); } catch { /* yok */ } },
  async keys() { try { return (await tx("readonly", s => s.getAllKeys())) || []; } catch { return []; } },
};

// Kasaya konacak fotoğrafı makul boyuta indir (~1400px, jpeg)
export async function compressForVault(file) {
  const bmp = await createImageBitmap(file).catch(() => null);
  if (!bmp) return file;
  const s = Math.min(1, 1400 / Math.max(bmp.width, bmp.height));
  const c = document.createElement("canvas");
  c.width = Math.round(bmp.width * s); c.height = Math.round(bmp.height * s);
  c.getContext("2d").drawImage(bmp, 0, 0, c.width, c.height);
  return new Promise(r => c.toBlob(b => r(b || file), "image/jpeg", 0.8));
}
