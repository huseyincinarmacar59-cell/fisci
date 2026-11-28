// Fişçi — fiyat hafızası, kişisel enflasyon, günlük limit ve akıllı tespitler
// Saf fonksiyonlar: işlem listesi alır, sonuç döndürür (Node'da test edilebilir).

const DAY = 86400000;
const toDate = s => new Date(s + "T12:00:00");

// Ürün adını karşılaştırılabilir anahtara çevir: "Süt 1 Lt" / "SUT 1LT" → "sut 1lt"
export function itemKey(name) {
  return String(name || "")
    .toLocaleLowerCase("tr-TR")
    .replace(/[çÇ]/g, "c").replace(/[ğĞ]/g, "g").replace(/[ıİi]/g, "i").replace(/[öÖ]/g, "o").replace(/[şŞ]/g, "s").replace(/[üÜ]/g, "u")
    .replace(/(\d)\s+(lt|l|kg|gr|g|ml|cl|adet)\b/g, "$1$2")
    .replace(/[^a-z0-9 ]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

// Tüm fişlerden ürün → alım geçmişi
export function priceHistory(txs) {
  const map = new Map();
  for (const t of txs) {
    if (t.tip !== "gider" || !Array.isArray(t.kalemler)) continue;
    for (const it of t.kalemler) {
      const k = itemKey(it.ad);
      if (k.length < 2 || !(it.fiyat > 0)) continue;
      if (!map.has(k)) map.set(k, { key: k, ad: it.ad, alimlar: [] });
      const e = map.get(k);
      e.alimlar.push({ tarih: t.tarih, fiyat: it.fiyat, magaza: t.baslik });
      if (String(it.ad).length > String(e.ad).length) e.ad = it.ad; // en okunaklı ad
    }
  }
  const out = [];
  for (const e of map.values()) {
    e.alimlar.sort((a, b) => a.tarih.localeCompare(b.tarih));
    const first = e.alimlar[0], last = e.alimlar[e.alimlar.length - 1];
    // Zam hesabı: mümkünse AYNI mağazadaki ilk ve son alım (mağaza farkı zam sanılmasın)
    const sameStore = e.alimlar.filter(a => a.magaza === last.magaza);
    const base = sameStore.length >= 2 ? sameStore[0] : first;
    e.ilk = base; e.son = last;
    e.ayniMagaza = sameStore.length >= 2;
    e.degisim = base.fiyat ? (last.fiyat - base.fiyat) / base.fiyat : 0;
    e.gun = Math.round((toDate(last.tarih) - toDate(base.tarih)) / DAY);
    // mağaza bazında aylık değişim oranları (enflasyon için)
    const groups = {};
    for (const a of e.alimlar) (groups[a.magaza] = groups[a.magaza] || []).push(a);
    e.oranlar = [];
    for (const g of Object.values(groups)) {
      if (g.length < 2) continue;
      const d = (toDate(g[g.length - 1].tarih) - toDate(g[0].tarih)) / DAY;
      if (d >= 20 && g[0].fiyat > 0) e.oranlar.push({ aylik: Math.pow(g[g.length - 1].fiyat / g[0].fiyat, 30.4 / d) - 1, gun: d });
    }
    // mağaza bazında en düşük son fiyat
    const byStore = {};
    for (const a of e.alimlar) {
      const s = a.magaza || "?";
      if (!byStore[s] || a.tarih >= byStore[s].tarih) byStore[s] = a;
    }
    const stores = Object.entries(byStore).map(([magaza, a]) => ({ magaza, fiyat: a.fiyat, tarih: a.tarih })).sort((a, b) => a.fiyat - b.fiyat);
    e.magazalar = stores;
    e.enUcuz = stores.length > 1 ? stores[0] : null;
    e.enPahali = stores.length > 1 ? stores[stores.length - 1] : null;
    out.push(e);
  }
  return out.sort((a, b) => b.alimlar.length - a.alimlar.length || Math.abs(b.degisim) - Math.abs(a.degisim));
}

// Kişisel enflasyon: en az 2 kez ve en az 20 gün arayla alınan ürünlerin
// fiyat değişimini aylığa çevirip ortalaması
export function personalInflation(history) {
  let sum = 0, w = 0, n = 0;
  for (const e of history) {
    let rates = e.oranlar || [];
    // aynı mağazada tekrar yoksa mağazalar arası ilk→son (daha zayıf ağırlıkla)
    let weight = e.son.fiyat;
    if (!rates.length && e.alimlar.length >= 2 && e.gun >= 20 && e.ilk.fiyat > 0) {
      rates = [{ aylik: Math.pow(e.son.fiyat / e.ilk.fiyat, 30.4 / e.gun) - 1 }]; weight *= 0.4;
    }
    if (!rates.length) continue;
    const r = rates.reduce((s, x) => s + x.aylik, 0) / rates.length;
    sum += r * weight; w += weight; n++;
  }
  if (n < 2) return null;
  const aylik = sum / w;
  return { aylik, yillik: Math.pow(1 + aylik, 12) - 1, urunSayisi: n };
}

// Bugün harcayabileceğin: (hedef − bu ay gider) / kalan gün (bugün dahil)
// hedef: kullanıcı hedefi varsa o, yoksa bu ayın geliri − bekleyen sabit giderler
export function dailyAllowance({ gelir, gider, target, upcomingExpense = 0, now = new Date() }) {
  const daysInMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
  const left = daysInMonth - now.getDate() + 1;
  const budget = target > 0 ? target : gelir - upcomingExpense;
  if (!(budget > 0)) return null;
  const remaining = budget - gider;
  return { gunluk: Math.max(0, remaining / left), kalanGun: left, kalan: remaining, hedef: budget, hedefli: target > 0 };
}

// Akıllı tespitler: kısa, somut cümleler
export function findInsights({ month, prevMonth, history, catName }) {
  const out = [];
  const exp = month.filter(t => t.tip === "gider");
  if (!exp.length) return out;
  const total = exp.reduce((s, t) => s + t.tutar, 0);

  // en çok gidilen yer
  const visits = {};
  exp.forEach(t => { const k = t.baslik; visits[k] = visits[k] || { n: 0, sum: 0 }; visits[k].n++; visits[k].sum += t.tutar; });
  const top = Object.entries(visits).sort((a, b) => b[1].n - a[1].n || b[1].sum - a[1].sum)[0];
  if (top && top[1].n >= 2) out.push({ ikon: "sepet", tip: "bilgi", metin: `Bu ay en çok <b>${top[0]}</b>'a gittin: ${top[1].n} kez, toplam ${tl(top[1].sum)}.` });

  // geçen aya göre en çok artan kategori
  const byCat = arr => arr.filter(t => t.tip === "gider").reduce((m, t) => (m[t.kat] = (m[t.kat] || 0) + t.tutar, m), {});
  const now = byCat(month), prev = byCat(prevMonth);
  let best = null;
  for (const [k, v] of Object.entries(now)) {
    const p = prev[k] || 0;
    if (p > 0 && v > p * 1.15 && v - p > 150 && (!best || v - p > best.fark)) best = { k, v, p, fark: v - p };
  }
  if (best) out.push({ ikon: "yukari", tip: "uyari", metin: `<b>${catName(best.k)}</b> harcaman geçen aya göre <b>%${Math.round((best.v / best.p - 1) * 100)}</b> arttı (+${tl(best.fark)}).` });

  // hafta sonu / hafta içi günlük ortalama
  const days = {}; exp.forEach(t => days[t.tarih] = (days[t.tarih] || 0) + t.tutar);
  let we = [], wd = [];
  for (const [d, v] of Object.entries(days)) { const g = toDate(d).getDay(); (g === 0 || g === 6 ? we : wd).push(v); }
  const avg = a => a.reduce((s, x) => s + x, 0) / a.length;
  if (we.length >= 2 && wd.length >= 2 && avg(we) > avg(wd) * 1.3) out.push({ ikon: "bilgi", tip: "bilgi", metin: `Hafta sonları günde ortalama <b>${tl(avg(we))}</b> harcıyorsun, hafta içi <b>${tl(avg(wd))}</b>.` });

  // en çok zamlanan ürün
  const zam = history.filter(e => e.alimlar.length >= 2 && e.degisim > 0.03).sort((a, b) => b.degisim - a.degisim)[0];
  if (zam) out.push({ ikon: "yukari", tip: "uyari", metin: `<b>${zam.ad}</b> ${tl(zam.ilk.fiyat)}'dan ${tl(zam.son.fiyat)}'a çıktı (<b>+%${Math.round(zam.degisim * 100)}</b>).` });

  // tasarruf fırsatı: aynı ürün başka markette ucuz
  const firsat = history.filter(e => e.enUcuz && e.enPahali && e.enPahali.fiyat - e.enUcuz.fiyat >= 3)
    .sort((a, b) => (b.enPahali.fiyat - b.enUcuz.fiyat) - (a.enPahali.fiyat - a.enUcuz.fiyat))[0];
  if (firsat) out.push({ ikon: "cuzdan", tip: "iyi", metin: `<b>${firsat.ad}</b> ${firsat.enUcuz.magaza}'de ${tl(firsat.enPahali.fiyat - firsat.enUcuz.fiyat)} daha ucuz (${tl(firsat.enUcuz.fiyat)}).` });

  // fiş başına ortalama
  const fisli = exp.filter(t => t.fis);
  if (fisli.length >= 3) out.push({ ikon: "fis", tip: "bilgi", metin: `Bu ay ${fisli.length} fiş taradın, fiş başına ortalama <b>${tl(fisli.reduce((s, t) => s + t.tutar, 0) / fisli.length)}</b>.` });

  return out;
}

function tl(n) {
  const v = Number(n || 0); const d = Number.isInteger(Math.round(v * 100) / 100) ? 0 : 2;
  return "₺" + v.toLocaleString("tr-TR", { minimumFractionDigits: d, maximumFractionDigits: 2 });
}
