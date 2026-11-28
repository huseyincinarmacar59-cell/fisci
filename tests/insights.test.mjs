// Çalıştır: node tests/insights.test.mjs
import assert from "node:assert/strict";
import { priceHistory, personalInflation, dailyAllowance, itemKey, findInsights } from "../js/insights.js";

assert.equal(itemKey("SÜT 1 LT"), itemKey("Süt 1Lt"));
const txs = [
  { tip: "gider", tarih: "2026-09-05", baslik: "Migros", kalemler: [{ ad: "Süt 1 Lt", fiyat: 34 }, { ad: "Peynir", fiyat: 240 }] },
  { tip: "gider", tarih: "2026-10-05", baslik: "A101", kalemler: [{ ad: "SUT 1LT", fiyat: 33 }, { ad: "Peynir", fiyat: 230 }] },
  { tip: "gider", tarih: "2026-11-05", baslik: "Migros", kalemler: [{ ad: "Süt 1 Lt", fiyat: 38 }, { ad: "PEYNİR", fiyat: 270 }] },
];
const h = priceHistory(txs);
const sut = h.find(e => e.key === itemKey("süt 1 lt"));
assert.equal(sut.alimlar.length, 3);
assert.ok(Math.abs(sut.degisim - (38 - 34) / 34) < 1e-9);
assert.equal(sut.enUcuz.magaza, "A101");
const inf = personalInflation(h);
assert.ok(inf && inf.aylik > 0.04 && inf.aylik < 0.08, "aylık " + inf?.aylik);
const da = dailyAllowance({ gelir: 30000, gider: 10000, target: 0, upcomingExpense: 5000, now: new Date(2026, 10, 21) });
assert.equal(da.kalanGun, 10); assert.equal(da.gunluk, 1500);
const ins = findInsights({ month: txs.slice(2).map(t => ({ ...t, tutar: 308, kat: "market" })), prevMonth: [], history: h, catName: k => k });
assert.ok(ins.some(i => /zam|çıktı/.test(i.metin)));
console.log("✅ insights testleri geçti", inf);
