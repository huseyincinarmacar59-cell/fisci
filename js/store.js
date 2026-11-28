// Fişçi — veri katmanı (cihazda, localStorage)
const KEY = "fisci:v1";

const empty = () => ({
  islemler: [],
  butceler: {},
  sabitler: [],          // tekrarlayan gelir/gider: {id, baslik, tutar, tip, kat, gun, baslangic:"YYYY-MM", aktif}
  aylikHedef: 0,         // aylık toplam harcama hedefi (0 = gelire göre)
  tanitimGoruldu: false,
  olusturma: new Date().toISOString(),
});

let state = load();

function load() {
  try {
    const s = JSON.parse(localStorage.getItem(KEY));
    if (s && Array.isArray(s.islemler)) return { ...empty(), ...s };
  } catch (e) { /* bozuk veri */ }
  return empty();
}

function persist() {
  try { localStorage.setItem(KEY, JSON.stringify(state)); return true; }
  catch (e) { console.warn("Kaydedilemedi", e); return false; }
}

const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const pad = n => String(n).padStart(2, "0");
const ymOf = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
const daysIn = (y, m) => new Date(y, m + 1, 0).getDate();

export const store = {
  get all() { return state.islemler; },
  get budgets() { return state.butceler; },
  get name() { return state.ad ?? "Hüseyin Abi"; },
  setName(v) { state.ad = String(v || "").trim().slice(0, 30); persist(); },
  get monthlyTarget() { return state.aylikHedef || 0; },
  setMonthlyTarget(v) { state.aylikHedef = v > 0 ? v : 0; persist(); },
  get introSeen() { return !!state.tanitimGoruldu; },
  setIntroSeen() { state.tanitimGoruldu = true; persist(); },

  add(tx) {
    const t = { id: uid(), eklenme: new Date().toISOString(), ...tx };
    state.islemler.push(t);
    persist();
    return t;
  },
  update(id, patch) {
    const t = state.islemler.find(x => x.id === id);
    if (t) { Object.assign(t, patch); persist(); }
    return t;
  },
  remove(id) {
    const i = state.islemler.findIndex(x => x.id === id);
    if (i < 0) return null;
    const [t] = state.islemler.splice(i, 1);
    persist();
    return t;
  },
  restore(t) { state.islemler.push(t); persist(); },

  setBudget(kat, tutar) {
    if (tutar > 0) state.butceler[kat] = tutar; else delete state.butceler[kat];
    persist();
  },

  month(y, m) {
    const ym = `${y}-${pad(m + 1)}`;
    return state.islemler.filter(t => t.tarih.startsWith(ym))
      .sort((a, b) => b.tarih.localeCompare(a.tarih) || (b.eklenme || "").localeCompare(a.eklenme || ""));
  },

  // ---------- sabit ödemeler ----------
  get recurring() { return state.sabitler; },
  addRecurring(r) {
    const x = { id: uid(), aktif: true, baslangic: ymOf(new Date()), ...r };
    state.sabitler.push(x); persist(); return x;
  },
  updateRecurring(id, patch) {
    const r = state.sabitler.find(x => x.id === id);
    if (r) { Object.assign(r, patch); persist(); }
    return r;
  },
  removeRecurring(id) {
    state.sabitler = state.sabitler.filter(x => x.id !== id); persist();
  },
  // Günü gelmiş ama bu ay henüz eklenmemiş sabitleri işleme dönüştür (başlangıç ayından bugüne)
  applyRecurring(now = new Date()) {
    let added = 0;
    for (const r of state.sabitler) {
      if (!r.aktif) continue;
      let [y, m] = r.baslangic.split("-").map(Number); m -= 1;
      while (y < now.getFullYear() || (y === now.getFullYear() && m <= now.getMonth())) {
        const day = Math.min(r.gun, daysIn(y, m));
        const date = new Date(y, m, day);
        const ym = `${y}-${pad(m + 1)}`;
        if (date <= now && !state.islemler.some(t => t.sabitId === r.id && t.tarih.startsWith(ym))) {
          state.islemler.push({ id: uid(), eklenme: new Date().toISOString(), tip: r.tip, baslik: r.baslik, tutar: r.tutar,
            kat: r.tip === "gelir" ? "gelir" : r.kat, tarih: `${ym}-${pad(day)}`, sabitId: r.id });
          added++;
        }
        m++; if (m > 11) { m = 0; y++; }
      }
    }
    if (added) persist();
    return added;
  },
  // Bu ay günü henüz gelmemiş sabitler
  upcoming(now = new Date()) {
    const y = now.getFullYear(), m = now.getMonth(), ym = ymOf(now);
    return state.sabitler.filter(r => r.aktif)
      .map(r => ({ ...r, gunNet: Math.min(r.gun, daysIn(y, m)) }))
      .filter(r => r.gunNet > now.getDate() && !state.islemler.some(t => t.sabitId === r.id && t.tarih.startsWith(ym)))
      .sort((a, b) => a.gunNet - b.gunNet);
  },

  exportJSON() { return JSON.stringify(state, null, 2); },
  importJSON(text) {
    const s = JSON.parse(text);
    if (!s || !Array.isArray(s.islemler)) throw new Error("Geçersiz yedek dosyası");
    state = { ...empty(), ...s };
    persist();
  },
  exportCSV() {
    const head = "tarih;tur;aciklama;kategori;tutar;fis";
    const rows = [...state.islemler].sort((a, b) => a.tarih.localeCompare(b.tarih)).map(t =>
      [t.tarih, t.tip, `"${String(t.baslik).replace(/"/g, '""')}"`, t.kat, String(t.tutar).replace(".", ","), t.fis ? "evet" : ""].join(";"));
    return "﻿" + [head, ...rows].join("\n");
  },
  reset() { state = { ...empty(), tanitimGoruldu: true, ad: state.ad }; persist(); },
};
