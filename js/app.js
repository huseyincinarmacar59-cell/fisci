import { CATEGORIES, parseReceipt } from "./parser.js?v=7";
import { store } from "./store.js?v=7";
import { preprocess, recognize, warmup } from "./ocr.js?v=7";
import { ic, hydrateIcons } from "./icons.js?v=7";
import { priceHistory, personalInflation, dailyAllowance, findInsights, itemKey } from "./insights.js?v=7";
import { vault, compressForVault } from "./vault.js?v=7";

hydrateIcons();

const AYLAR = ["Ocak","Şubat","Mart","Nisan","Mayıs","Haziran","Temmuz","Ağustos","Eylül","Ekim","Kasım","Aralık"];
const GUNLER = ["Pazar","Pazartesi","Salı","Çarşamba","Perşembe","Cuma","Cumartesi"];
const $ = s => document.querySelector(s);
const tl = n => { const v = Number(n || 0); const d = Number.isInteger(Math.round(v * 100) / 100) ? 0 : 2; return "₺" + v.toLocaleString("tr-TR", { minimumFractionDigits: d, maximumFractionDigits: 2 }); };
const tl0 = n => "₺" + Math.round(Number(n || 0)).toLocaleString("tr-TR");
const pct = (x, sign = true) => `${sign && x > 0 ? "+" : x < 0 ? "−" : ""}%${Math.abs(x * 100).toLocaleString("tr-TR", { maximumFractionDigits: Math.abs(x) < 0.1 ? 1 : 0 })}`;
const esc = s => String(s ?? "").replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const pad = n => String(n).padStart(2, "0");
const ds = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const today = () => ds(new Date());
const cat = k => CATEGORIES[k] || CATEGORIES.diger;
// "25.000" → 25000, "1.234,56" → 1234.56, "45,5" → 45.5, "12.5" → 12.5
const parseTL = raw => {
  raw = String(raw || "").trim().replace(/\s|₺|TL/gi, "");
  if (raw.includes(",")) return parseFloat(raw.replace(/\./g, "").replace(",", "."));
  if (/^\d{1,3}(\.\d{3})+$/.test(raw)) return parseFloat(raw.replace(/\./g, ""));
  return parseFloat(raw);
};

const now = new Date();
let Y = now.getFullYear(), M = now.getMonth();
let view = "ana", filterCat = "hepsi", query = "", priceQuery = "";
const isCurrentMonth = () => Y === new Date().getFullYear() && M === new Date().getMonth();

// ---------- YARDIMCI ÇİZİMLER ----------
const catIcon = (k, size = 44, r = 14) => {
  const c = cat(k);
  return `<div class="ic cic" style="width:${size}px;height:${size}px;border-radius:${r}px;background:${c.renk}1c;color:${c.renk}">${ic(c.ikon)}</div>`;
};
const incomeIcon = () => `<div class="ic cic" style="background:rgba(26,127,90,.1);color:var(--gelir)">${ic("cuzdan")}</div>`;

function sums(list) {
  const gelir = list.filter(t => t.tip === "gelir").reduce((s, t) => s + t.tutar, 0);
  const gider = list.filter(t => t.tip === "gider").reduce((s, t) => s + t.tutar, 0);
  const byCat = {};
  list.filter(t => t.tip === "gider").forEach(t => byCat[t.kat] = (byCat[t.kat] || 0) + t.tutar);
  return { gelir, gider, byCat };
}
function greeting() {
  const h = new Date().getHours();
  return h < 6 ? "İyi geceler" : h < 12 ? "Günaydın" : h < 18 ? "Merhaba" : "İyi akşamlar";
}
function relDay(tarih) {
  const y = new Date(); y.setDate(y.getDate() - 1);
  if (tarih === today()) return "Bugün";
  if (tarih === ds(y)) return "Dün";
  const d = new Date(tarih + "T12:00");
  return `${d.getDate()} ${AYLAR[d.getMonth()].slice(0, 3)}`;
}
function addMonths(dateStr, n) { const d = new Date(dateStr + "T12:00"); d.setMonth(d.getMonth() + n); return d; }
function warrantyInfo(t) {
  if (!t.garanti) return null;
  const end = addMonths(t.tarih, t.garanti);
  const left = Math.ceil((end - new Date()) / 86400000);
  const total = (end - new Date(t.tarih + "T12:00")) / 86400000;
  return { end, left, ratio: Math.max(0, Math.min(1, left / total)) };
}
function leftText(days) {
  if (days < 0) return "Garanti bitti";
  if (days < 31) return `${days} gün kaldı`;
  const m = Math.round(days / 30.4);
  return m < 12 ? `${m} ay kaldı` : `${Math.floor(m / 12)} yıl ${m % 12 ? (m % 12) + " ay " : ""}kaldı`;
}

// ---------- ANA ÇİZİM ----------
function render() {
  $("#mLabel").textContent = `${AYLAR[M]} ${Y}`;
  $("#selam").textContent = greeting();
  $("#isim").textContent = store.name || "Fişçi";
  const list = store.month(Y, M);
  const { gelir, gider, byCat } = sums(list);
  const history = priceHistory(store.all);

  // bakiye
  $("#gelir").textContent = tl(gelir);
  $("#gider").textContent = tl(gider);
  const k = $("#kalan");
  k.textContent = tl(gelir - gider);
  k.classList.toggle("eksi", gelir - gider < 0);
  const pY = M === 0 ? Y - 1 : Y, pM = M === 0 ? 11 : M - 1;
  const prevList = store.month(pY, pM);
  const prev = sums(prevList).gider;
  $("#comp").innerHTML = prev && gider
    ? `${AYLAR[pM]} ayına göre gider <b class="${gider > prev ? "up" : "down"}">${gider > prev ? "+" : "−"}%${Math.abs(Math.round((gider - prev) / prev * 100))}</b>`
    : "";

  // bugün harcayabileceğin
  const upcoming = isCurrentMonth() ? store.upcoming() : [];
  const upExp = upcoming.filter(r => r.tip === "gider").reduce((s, r) => s + r.tutar, 0);
  const da = isCurrentMonth() ? dailyAllowance({ gelir, gider, target: store.monthlyTarget, upcomingExpense: upExp }) : null;
  const g = $("#gunluk");
  if (da) {
    const tight = da.gunluk < 1 ? "bitti" : "";
    g.hidden = false;
    g.innerHTML = `<div class="gl-ic ${tight}">${ic(da.gunluk < 1 ? "uyari" : "cuzdan")}</div>
      <div class="gl-mid"><small>Bugün harcayabileceğin</small><b class="num">${da.gunluk < 1 ? "Bütçe doldu" : tl0(da.gunluk)}</b></div>
      <div class="gl-sag"><b>${da.kalanGun}</b><small>gün kaldı</small></div>`;
  } else g.hidden = true;

  // bütçe uyarıları
  const alerts = [];
  for (const [kk, lim] of Object.entries(store.budgets)) {
    const v = byCat[kk] || 0, r = v / lim;
    if (r >= 1) alerts.push(`<div class="alert over">${ic("uyari")}<div><b>${cat(kk).ad}</b> bütçesini aştın: ${tl(v)} / ${tl(lim)}</div></div>`);
    else if (r >= 0.8) alerts.push(`<div class="alert warn">${ic("bilgi")}<div><b>${cat(kk).ad}</b> bütçesinin %${Math.round(r * 100)}'i bitti, ${tl(lim - v)} kaldı</div></div>`);
  }
  // biten garantiler (60 gün içinde)
  store.all.filter(t => t.garanti).forEach(t => {
    const w = warrantyInfo(t);
    if (w && w.left >= 0 && w.left <= 60) alerts.push(`<div class="alert warn tik" data-kasa="${t.id}">${ic("kalkan")}<div><b>${esc(t.baslik)}</b> garantisi ${leftText(w.left).replace(" kaldı", "")} sonra bitiyor</div></div>`);
  });
  $("#alerts").innerHTML = alerts.join("");

  // fiyat kartı (ana ekranda öne çıkan)
  const inf = personalInflation(history);
  const zam = history.filter(e => e.alimlar.length >= 2 && e.degisim > 0.02).sort((a, b) => b.degisim - a.degisim)[0];
  const pc = $("#fiyatKart");
  if (inf || zam) {
    pc.hidden = false;
    pc.innerHTML = `<div class="fk-sol"><small>Senin enflasyonun</small><b>${inf ? pct(inf.aylik) : "—"}</b><span>${inf ? "aylık · " + inf.urunSayisi + " ürüne göre" : "biraz daha fiş lazım"}</span></div>
      <div class="fk-sag">${zam ? `<div class="fk-urun"><span>${esc(zam.ad)}</span><b class="zam">${pct(zam.degisim)}</b></div><small>${tl(zam.ilk.fiyat)} → ${tl(zam.son.fiyat)}</small>` : ""}
      <span class="link">Fiyatlar ${ic("sag")}</span></div>`;
  } else pc.hidden = true;

  // yaklaşan sabit ödemeler
  const up = $("#yaklasan");
  if (upcoming.length) {
    up.hidden = false;
    up.innerHTML = `<div class="baslik">Yaklaşan ödemeler <button class="link" data-go="ayar" data-scroll="sabitCard">Yönet ${ic("sag")}</button></div>
      <div class="yk-sira">${upcoming.slice(0, 6).map(r => {
        const left = r.gunNet - new Date().getDate();
        return `<div class="yk ${r.tip === "gelir" ? "gel" : ""}">${r.tip === "gelir" ? incomeIcon() : catIcon(r.kat, 36, 12)}
          <b>${esc(r.baslik)}</b><span class="num">${r.tip === "gelir" ? "+" : ""}${tl(r.tutar)}</span><small>${left === 1 ? "Yarın" : left + " gün sonra"}</small></div>`;
      }).join("")}</div>`;
  } else up.hidden = true;

  // son hareketler
  $("#recent").innerHTML = list.length ? list.slice(0, 6).map(t => txRow(t, true)).join("")
    : store.all.length ? `<div class="bos">Bu ayda kayıt yok</div>`
    : `<div class="bos"><div class="bos-ik">${ic("fis")}</div><b>Henüz hiç kayıt yok</b>İlk fişini tarat ya da önce örnek kayıtlarla dene.<br><button class="btn ikincil kucuk" id="demoData">${ic("yildiz")}Örnek kayıtlarla dene</button></div>`;
  const dd = $("#demoData"); if (dd) dd.onclick = loadDemo;

  renderReport(list, prevList, byCat, gider, history);
  renderList(list);
  renderPrices(history, inf);
  renderVault();
  renderSettings(byCat);
}

// ---------- RAPOR ----------
function renderReport(list, prevList, byCat, gider, history) {
  const ins = findInsights({ month: list, prevMonth: prevList, history, catName: k => cat(k).ad });
  $("#insights").innerHTML = ins.length ? ins.map(i => `<div class="ins ${i.tip}"><div class="ins-ic">${ic(i.ikon)}</div><p>${i.metin}</p></div>`).join("")
    : `<div class="bos">Harcama ekledikçe burada sana özel tespitler çıkacak.</div>`;

  const entries = Object.entries(byCat).sort((a, b) => b[1] - a[1]);
  $("#donutTotal").textContent = tl(gider);
  $("#catTotal").textContent = entries.length ? `${entries.length} kategori` : "";
  const C = 2 * Math.PI * 48;
  let off = 0;
  $("#donut").innerHTML = `<circle cx="60" cy="60" r="48" fill="none" stroke="rgba(20,40,80,.07)" stroke-width="14"/>` +
    entries.map(([kk, v]) => {
      const len = gider ? v / gider * C : 0;
      const gap = entries.length > 1 ? Math.min(2, len) : 0;
      const s = `<circle cx="60" cy="60" r="48" fill="none" stroke="${cat(kk).renk}" stroke-width="14" stroke-dasharray="${Math.max(0, len - gap)} ${C}" stroke-dashoffset="${-off}"/>`;
      off += len; return s;
    }).join("");
  $("#cats").innerHTML = entries.length ? entries.map(([kk, v]) => {
    const c = cat(kk), lim = store.budgets[kk];
    const w = lim ? Math.min(100, v / lim * 100) : v / entries[0][1] * 100;
    const color = lim && v > lim ? "var(--kirmizi)" : c.renk;
    return `<div class="cat"><div class="top2"><span><span class="dot" style="background:${c.renk}1c;color:${c.renk}">${ic(c.ikon)}</span>${c.ad}</span><span><b class="num">${tl(v)}</b> <small>${lim ? "/ " + tl(lim) : "%" + Math.round(v / gider * 100)}</small></span></div>
      <div class="bar"><i style="width:${w}%;background:${color}"></i></div></div>`;
  }).join("") : `<div class="bos"><div class="bos-ik">${ic("grafik")}</div><b>Bu ay henüz harcama yok</b>Harcama ekledikçe burada dağılımı görürsün.</div>`;
  $(".donut-wrap").hidden = !entries.length;

  const months = [];
  for (let i = 5; i >= 0; i--) {
    let mm = M - i, yy = Y; while (mm < 0) { mm += 12; yy--; }
    months.push({ m: mm, v: sums(store.month(yy, mm)).gider });
  }
  const max = Math.max(1, ...months.map(x => x.v));
  $("#aylar").innerHTML = months.map((x, i) => `<div class="ay ${i === 5 ? "on" : ""}">
    <em>${x.v ? (x.v >= 1000 ? (x.v / 1000).toLocaleString("tr-TR", { maximumFractionDigits: 1 }) + "B" : Math.round(x.v)) : ""}</em>
    <i style="height:${Math.max(4, x.v / max * 100)}%"></i>${AYLAR[x.m].slice(0, 3)}</div>`).join("");
}

// ---------- HAREKETLER ----------
function txRow(t, rel) {
  const isG = t.tip === "gelir", c = cat(t.kat), d = new Date(t.tarih + "T12:00");
  const icEl = t.thumb ? `<div class="ic" style="background-image:url(${t.thumb})"></div>` : isG ? incomeIcon() : catIcon(t.kat);
  const when = rel ? relDay(t.tarih) : `${d.getDate()} ${AYLAR[d.getMonth()]}`;
  const tags = (t.fis ? '<span class="badge">FİŞ</span>' : "") + (t.sabitId ? '<span class="badge gri">SABİT</span>' : "") + (t.garanti ? '<span class="badge yesil">GARANTİ</span>' : "");
  return `<div class="tx" data-id="${t.id}">${icEl}
    <div class="mid"><b>${esc(t.baslik)}</b><small>${when} · ${isG ? "Gelir" : c.ad}${tags}</small></div>
    <div class="amt num ${isG ? "in" : ""}">${isG ? "+" : "−"}${tl(t.tutar)}</div></div>`;
}

function renderList(list) {
  const kats = ["hepsi", "gelir", ...Object.keys(CATEGORIES).filter(k => list.some(t => t.kat === k))];
  $("#filter").innerHTML = kats.map(k => {
    const label = k === "hepsi" ? "Hepsi" : k === "gelir" ? `${ic("cuzdan")}Gelir` : `${ic(cat(k).ikon)}${cat(k).ad}`;
    return `<button class="chip ${filterCat === k ? "on" : ""}" data-f="${k}">${label}</button>`;
  }).join("");
  const q = query.toLocaleLowerCase("tr-TR");
  const f = list.filter(t => (filterCat === "hepsi" || t.kat === filterCat) &&
    (!q || t.baslik.toLocaleLowerCase("tr-TR").includes(q) || cat(t.kat).ad.toLocaleLowerCase("tr-TR").includes(q) ||
      (t.kalemler || []).some(i => i.ad.toLocaleLowerCase("tr-TR").includes(q))));
  if (!f.length) { $("#txs").innerHTML = `<div class="bos">Kayıt bulunamadı</div>`; return; }
  let html = "", last = "";
  for (const t of f) {
    if (t.tarih !== last) {
      const d = new Date(t.tarih + "T12:00");
      const dayTotal = f.filter(x => x.tarih === t.tarih && x.tip === "gider").reduce((s, x) => s + x.tutar, 0);
      html += `<div class="day">${d.getDate()} ${AYLAR[d.getMonth()]} ${GUNLER[d.getDay()]}${dayTotal ? " · " + tl(dayTotal) : ""}</div>`;
      last = t.tarih;
    }
    html += txRow(t);
  }
  $("#txs").innerHTML = html;
}

// ---------- FİYATLAR ----------
function renderPrices(history, inf) {
  const multi = history.filter(e => e.alimlar.length >= 2);
  $("#enfHero").innerHTML = inf
    ? `<small>Senin kişisel enflasyonun</small><div class="enf-big num">${pct(inf.aylik)}<span>/ay</span></div>
       <p>Aldığın ${inf.urunSayisi} ürünün fiyatına göre. Bu hızla yıllık <b>${pct(inf.yillik)}</b> eder.</p>`
    : `<small>Senin kişisel enflasyonun</small><div class="enf-big">—</div>
       <p>Aynı ürünü birkaç kez aldıkça (en az 20 gün arayla) burada <b>senin</b> enflasyonunu hesaplarım. Fiş taramaya devam abi.</p>`;

  const zamlar = multi.filter(e => Math.abs(e.degisim) >= 0.01).sort((a, b) => b.degisim - a.degisim).slice(0, 6);
  $("#zamlar").innerHTML = zamlar.length ? zamlar.map(priceRow).join("") : `<div class="bos">Henüz karşılaştıracak kadar tekrar eden ürün yok.</div>`;

  const firsatlar = history.filter(e => e.enUcuz && e.enPahali && e.enPahali.fiyat - e.enUcuz.fiyat >= 1)
    .sort((a, b) => (b.enPahali.fiyat - b.enUcuz.fiyat) - (a.enPahali.fiyat - a.enUcuz.fiyat)).slice(0, 6);
  $("#firsatCard").hidden = !firsatlar.length;
  $("#firsatlar").innerHTML = firsatlar.map(e => `<div class="pr" data-item="${esc(e.key)}">
    <div class="pr-mid"><b>${esc(e.ad)}</b><small>En ucuz <b class="iyi">${esc(e.enUcuz.magaza)}</b> · ${esc(e.enPahali.magaza)}'da ${tl(e.enPahali.fiyat)}</small></div>
    <div class="pr-sag"><b class="num">${tl(e.enUcuz.fiyat)}</b><span class="tasarruf">${tl(e.enPahali.fiyat - e.enUcuz.fiyat)} ucuz</span></div></div>`).join("");

  const q = itemKey(priceQuery);
  const all = history.filter(e => !q || e.key.includes(q)).slice(0, 60);
  $("#tumUrunler").innerHTML = all.length ? all.map(priceRow).join("") : `<div class="bos">${history.length ? "Ürün bulunamadı" : "Fiş taradıkça aldığın ürünler ve fiyatları burada birikir."}</div>`;
  $("#urunSayi").textContent = history.length ? `${history.length} ürün` : "";
}
function priceRow(e) {
  const d = e.alimlar.length >= 2 ? e.degisim : 0;
  return `<div class="pr" data-item="${esc(e.key)}">
    <div class="pr-mid"><b>${esc(e.ad)}</b><small>${e.alimlar.length} kez alındı · son ${esc(e.son.magaza)}${e.alimlar.length >= 2 && !e.ayniMagaza ? " (farklı mağaza)" : ""}</small></div>
    <div class="pr-sag"><b class="num">${tl(e.son.fiyat)}</b>${e.alimlar.length >= 2 ? `<span class="degisim ${d > 0 ? "zam" : d < 0 ? "ind" : ""}">${d === 0 ? "aynı" : pct(d)}</span>` : ""}</div></div>`;
}
function itemSheet(key) {
  const e = priceHistory(store.all).find(x => x.key === key); if (!e) return;
  const pts = e.alimlar, min = Math.min(...pts.map(p => p.fiyat)), max = Math.max(...pts.map(p => p.fiyat));
  const W = 300, H = 110, px = i => pts.length === 1 ? W / 2 : 14 + i * (W - 28) / (pts.length - 1), py = v => max === min ? H / 2 : H - 16 - (v - min) / (max - min) * (H - 34);
  const path = pts.map((p, i) => `${i ? "L" : "M"}${px(i).toFixed(1)},${py(p.fiyat).toFixed(1)}`).join(" ");
  openSheet(`${head("grafik", e.ad, `${pts.length} alım · ilk ${tl(e.ilk.fiyat)} → son ${tl(e.son.fiyat)}`)}
    <div class="grafik-kutu"><svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none">
      <path d="${path} L${px(pts.length - 1)},${H} L${px(0)},${H} Z" fill="rgba(31,95,184,.10)"/>
      <path d="${path}" fill="none" stroke="#1f5fb8" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round"/>
      ${pts.map((p, i) => `<circle cx="${px(i)}" cy="${py(p.fiyat)}" r="4" fill="#fff" stroke="#1f5fb8" stroke-width="2"/>`).join("")}
    </svg></div>
    ${e.magazalar.length > 1 ? `<span class="lbl">Mağazalara göre son fiyat</span><div class="items">${e.magazalar.map((s, i) => `<div class="it"><span>${i === 0 ? "✓ " : ""}${esc(s.magaza)}</span><b class="${i === 0 ? "iyi" : ""}">${tl(s.fiyat)}</b></div>`).join("")}</div>` : ""}
    <span class="lbl">Alım geçmişi</span>
    <div class="items">${[...pts].reverse().map(p => { const d = new Date(p.tarih + "T12:00"); return `<div class="it"><span>${d.getDate()} ${AYLAR[d.getMonth()]} ${d.getFullYear()} · ${esc(p.magaza)}</span><b>${tl(p.fiyat)}</b></div>`; }).join("")}</div>
    <div class="actions"><button class="btn ikincil" id="cls">Kapat</button></div>`);
  $("#cls").onclick = closeSheet;
}

// ---------- FİŞ KASASI ----------
function renderVault() {
  const withW = store.all.filter(t => t.garanti).map(t => ({ t, w: warrantyInfo(t) })).sort((a, b) => a.w.left - b.w.left);
  $("#garantiler").innerHTML = withW.length ? withW.map(({ t, w }) => `<div class="gr" data-kasa="${t.id}">
      ${t.thumb ? `<div class="ic" style="background-image:url(${t.thumb})"></div>` : catIcon(t.kat)}
      <div class="gr-mid"><b>${esc(t.baslik)}</b><small>${new Date(t.tarih + "T12:00").toLocaleDateString("tr-TR")} · ${t.garanti / 12 >= 1 ? t.garanti / 12 + " yıl" : t.garanti + " ay"} garanti</small>
        <div class="bar"><i style="width:${w.ratio * 100}%;background:${w.left < 0 ? "var(--kirmizi)" : w.left <= 60 ? "#d4a63a" : "var(--gelir)"}"></i></div></div>
      <div class="gr-sag ${w.left < 0 ? "bitti" : w.left <= 60 ? "az" : ""}">${leftText(w.left)}</div></div>`).join("")
    : `<div class="bos">Telefon, kulaklık, beyaz eşya gibi bir şey aldığında fişi kaydederken <b>Garanti</b>'yi seç. Bitmeden haber veririm.</div>`;

  const fisler = store.all.filter(t => t.fis || t.foto).sort((a, b) => b.tarih.localeCompare(a.tarih));
  $("#kasaSayi").textContent = fisler.length ? `${fisler.length} fiş` : "";
  $("#fisGrid").innerHTML = fisler.length ? fisler.map(t => `<button class="fg" data-kasa="${t.id}">
      <div class="fg-img" style="${t.thumb ? `background-image:url(${t.thumb})` : ""}">${t.thumb ? "" : ic("fis")}</div>
      <b>${esc(t.baslik)}</b><small>${relDay(t.tarih)} · ${tl(t.tutar)}</small></button>`).join("")
    : `<div class="bos" style="grid-column:1/-1">Taradığın her fişin fotoğrafı burada saklanır. Kâğıt fiş solsa da kaybolsa da burada durur.</div>`;
}
async function kasaSheet(id) {
  const t = store.all.find(x => x.id === id); if (!t) return;
  const w = warrantyInfo(t);
  openSheet(`${head("fis", esc(t.baslik), `${new Date(t.tarih + "T12:00").toLocaleDateString("tr-TR", { day: "numeric", month: "long", year: "numeric" })} · ${tl(t.tutar)}`)}
    ${w ? `<div class="alert ${w.left < 0 ? "over" : w.left <= 60 ? "warn" : "ok"}">${ic("kalkan")}<div><b>Garanti:</b> ${w.end.toLocaleDateString("tr-TR", { day: "numeric", month: "long", year: "numeric" })} tarihine kadar · ${leftText(w.left)}</div></div>` : ""}
    <div class="kasa-foto" id="kasaFoto">${t.thumb ? `<img src="${t.thumb}" alt="">` : `<div class="bos">${ic("resim")}<br>Bu kaydın fotoğrafı yok</div>`}</div>
    ${t.kalemler?.length ? `<details class="items"><summary>${ic("fis")}Fişteki ürünler (${t.kalemler.length})</summary>${t.kalemler.map(i => `<div class="it"><span>${esc(i.ad)}</span><span>${tl(i.fiyat)}</span></div>`).join("")}</details>` : ""}
    <div class="actions"><button class="btn ikincil" id="kEdit">${ic("kalem")}Düzenle</button><button class="btn ana" id="kCls">Kapat</button></div>`);
  $("#kCls").onclick = closeSheet;
  $("#kEdit").onclick = () => editTx(id);
  const blob = await vault.get(id);
  if (blob && $("#kasaFoto")) $("#kasaFoto").innerHTML = `<img src="${URL.createObjectURL(blob)}" alt="Fiş">`;
}

// ---------- AYARLAR ----------
function renderSettings(byCat) {
  $("#budgets").innerHTML = Object.entries(CATEGORIES).map(([k, c]) => `
    <div class="bud"><div class="l"><span class="dot" style="background:${c.renk}1c;color:${c.renk}">${ic(c.ikon)}</span><div>${c.ad}<small>Bu ay: ${tl(byCat[k] || 0)}</small></div></div>
    <input type="number" inputmode="numeric" min="0" step="100" placeholder="Limit yok" data-b="${k}" value="${store.budgets[k] || ""}"></div>`).join("");
  const rec = store.recurring;
  $("#sabitler").innerHTML = rec.length ? rec.map(r => `<div class="bud sb" data-sabit="${r.id}">
      <div class="l">${r.tip === "gelir" ? `<span class="dot" style="background:rgba(26,127,90,.1);color:var(--gelir)">${ic("cuzdan")}</span>` : `<span class="dot" style="background:${cat(r.kat).renk}1c;color:${cat(r.kat).renk}">${ic(cat(r.kat).ikon)}</span>`}
      <div>${esc(r.baslik)}<small>Ayın ${r.gun}. günü · ${r.aktif ? (r.tip === "gelir" ? "gelir" : "gider") : "durduruldu"}</small></div></div>
      <b class="num ${r.tip === "gelir" ? "in" : ""}">${r.tip === "gelir" ? "+" : "−"}${tl(r.tutar)}</b></div>`).join("")
    : `<div class="bos">Kira, fatura, Netflix, maaş gibi her ay tekrarlayanları ekle; zamanı gelince kendiliğinden yazılsın.</div>`;
}

// ---------- GEZİNME ----------
function go(v, scrollId) {
  view = v;
  document.querySelectorAll(".view").forEach(s => s.hidden = s.id !== "v-" + v);
  const tabFor = { fiyat: "ana", kasa: "ana" }[v] || v;
  document.querySelectorAll(".tab[data-go]").forEach(b => b.classList.toggle("on", b.dataset.go === tabFor));
  if (v === "ayar") { $("#nameIn").value = store.name; $("#hedefIn").value = store.monthlyTarget || ""; }
  if (scrollId) setTimeout(() => document.getElementById(scrollId)?.scrollIntoView({ behavior: "smooth", block: "start" }), 50);
  else window.scrollTo({ top: 0 });
}
document.addEventListener("click", e => {
  const g = e.target.closest("[data-go]"); if (g) { go(g.dataset.go, g.dataset.scroll); return; }
  const fk = e.target.closest("#fiyatKart"); if (fk) { go("fiyat"); return; }
  const kz = e.target.closest("[data-kasa]"); if (kz) { kasaSheet(kz.dataset.kasa); return; }
  const it = e.target.closest("[data-item]"); if (it) { itemSheet(it.dataset.item); return; }
  const sb = e.target.closest("[data-sabit]"); if (sb) { recurringSheet(sb.dataset.sabit); return; }
  const tx = e.target.closest(".tx"); if (tx) { editTx(tx.dataset.id); return; }
  const f = e.target.closest("[data-f]"); if (f) { filterCat = f.dataset.f; render(); }
});
$("#q").addEventListener("input", e => { query = e.target.value; renderList(store.month(Y, M)); });
$("#pq").addEventListener("input", e => { priceQuery = e.target.value; renderPrices(priceHistory(store.all), personalInflation(priceHistory(store.all))); });
$("#prevM").onclick = () => { M--; if (M < 0) { M = 11; Y--; } render(); };
$("#nextM").onclick = () => { M++; if (M > 11) { M = 0; Y++; } render(); };
$("#budgets").addEventListener("change", e => {
  const k = e.target.dataset.b; if (!k) return;
  store.setBudget(k, parseFloat(e.target.value) || 0); render(); toast("Bütçe kaydedildi");
});
$("#nameIn").addEventListener("change", e => { store.setName(e.target.value); render(); toast("Kaydedildi"); });
$("#hedefIn").addEventListener("change", e => { store.setMonthlyTarget(parseTL(e.target.value) || 0); render(); toast("Aylık hedef kaydedildi"); });
$("#addSabit").onclick = () => recurringSheet(null);

// ---------- SHEET / TOAST ----------
const head = (icon, title, sub, red) => `<div class="sheet-bas"><div class="sheet-logo ${red ? "kirmizi" : ""}">${ic(icon)}</div><div><h2>${title}</h2>${sub ? `<p class="sub">${sub}</p>` : ""}</div></div>`;
const bg = $("#sheetBg"), sheet = $("#sheet");
function openSheet(html) { sheet.innerHTML = html; bg.classList.add("show"); sheet.scrollTop = 0; }
function closeSheet() { bg.classList.remove("show"); }
bg.addEventListener("click", e => { if (e.target === bg && !sheet.dataset.lock) closeSheet(); });

let toastT;
function toast(msg, action) {
  const t = $("#toast");
  t.innerHTML = `<span>${esc(msg)}</span>${action ? `<button>${esc(action.label)}</button>` : ""}`;
  if (action) t.querySelector("button").onclick = () => { action.fn(); t.classList.remove("show"); };
  t.classList.add("show");
  clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove("show"), action ? 4000 : 1800);
}
function confirmSheet(title, text, okLabel, fn) {
  openSheet(`${head("cop", title, text, true)}
    <div class="actions"><button class="btn ikincil" id="cN">Vazgeç</button><button class="btn tehlike-dolu" id="cY">${okLabel}</button></div>`);
  $("#cN").onclick = closeSheet;
  $("#cY").onclick = () => { closeSheet(); fn(); };
}

// ---------- KAYIT FORMU ----------
function formSheet(o, { title, sub, editId, icon } = {}) {
  let tip = o.tip || "gider", kat = o.kat && o.kat !== "gelir" ? o.kat : (o.kategori || "market");
  let garanti = o.garanti || 0, tekrar = false;
  let photoBlob = o.photoBlob || null, thumb = o.thumb || null;
  const conf = o.guven != null
    ? (o.guven >= 3 ? `<span class="conf ok">${ic("tik")}Fiş okundu</span>` : `<span class="conf mid">${ic("uyari")}Bazı alanları kontrol et</span>`) : "";
  openSheet(`
    ${head(icon || (editId ? "kalem" : o.fis ? "fis" : "arti"), title, sub)}
    ${conf}
    <div id="prevWrap">${thumb ? `<img class="preview" src="${thumb}" alt="">` : ""}</div>
    <div class="seg"><button data-t="gider" class="${tip === "gider" ? "on" : ""}">Gider</button><button data-t="gelir" class="${tip === "gelir" ? "on" : ""}">Gelir</button></div>
    <div class="field"><label>Tutar (₺)</label><input id="fT" class="big ${o.guven != null && !o.tutar ? "warn" : ""}" type="text" inputmode="decimal" value="${o.tutar ? Number(o.tutar).toFixed(2).replace(".", ",") : ""}" placeholder="0,00"></div>
    <div class="field"><label>Mağaza / Açıklama</label><input id="fB" class="${o.guven != null && !o.baslik ? "warn" : ""}" value="${esc(o.baslik || "")}" placeholder="örn. Migros" autocomplete="off"></div>
    <div class="field"><label>Tarih</label><input id="fD" type="date" value="${o.tarih || today()}"></div>
    <div id="catWrap" ${tip === "gelir" ? "hidden" : ""}>
      <span class="lbl">Kategori</span>
      <div class="chips">${Object.entries(CATEGORIES).map(([k, c]) => `<button class="chip ${k === kat ? "on" : ""}" data-k="${k}">${ic(c.ikon)}${c.ad}</button>`).join("")}</div>
      <span class="lbl">Garanti</span>
      <div class="seg kucuk" id="garSeg">${[[0, "Yok"], [12, "1 yıl"], [24, "2 yıl"], [36, "3 yıl"]].map(([v, l]) => `<button data-g="${v}" class="${garanti === v ? "on" : ""}">${l}</button>`).join("")}</div>
    </div>
    ${!editId && !o.fis ? `<label class="satir"><span>${ic("tekrar")}<span><b>Her ay tekrarla</b><small>Kira, abonelik, maaş gibi</small></span></span><input type="checkbox" id="fR" class="anahtar"></label>` : ""}
    <button class="satir btn-satir" id="fP"><span>${ic("resim")}<span><b>${thumb ? "Fotoğrafı değiştir" : "Fiş fotoğrafı ekle"}</b><small>Fiş kasasında saklanır</small></span></span>${ic("sag")}</button>
    ${o.kalemler?.length ? `<details class="items"><summary>${ic("fis")}Fişteki ürünler (${o.kalemler.length})</summary>${o.kalemler.map(i => `<div class="it"><span>${esc(i.ad)}</span><span>${tl(i.fiyat)}</span></div>`).join("")}</details>` : ""}
    ${o.ham ? `<details class="items"><summary>${ic("ara")}Okunan ham metin</summary><div class="raw">${esc(o.ham)}</div></details>` : ""}
    <div class="actions">
      ${editId ? `<button class="btn tehlike" id="fX">${ic("cop")}Sil</button>` : `<button class="btn ikincil" id="fC">Vazgeç</button>`}
      <button class="btn ana" id="fS">${ic("tik")}${editId ? "Güncelle" : "Kaydet"}</button>
    </div>`);
  sheet.querySelectorAll(".seg:not(.kucuk) button").forEach(b => b.onclick = () => {
    tip = b.dataset.t;
    sheet.querySelectorAll(".seg:not(.kucuk) button").forEach(x => x.classList.toggle("on", x === b));
    $("#catWrap").hidden = tip === "gelir";
  });
  sheet.querySelectorAll("[data-k]").forEach(b => b.onclick = () => {
    kat = b.dataset.k; sheet.querySelectorAll("[data-k]").forEach(x => x.classList.toggle("on", x === b));
    if (kat === "teknoloji" && !garanti) { garanti = 24; sheet.querySelectorAll("[data-g]").forEach(x => x.classList.toggle("on", +x.dataset.g === 24)); }
  });
  sheet.querySelectorAll("[data-g]").forEach(b => b.onclick = () => {
    garanti = +b.dataset.g; sheet.querySelectorAll("[data-g]").forEach(x => x.classList.toggle("on", x === b));
  });
  $("#fR") && ($("#fR").onchange = e => { tekrar = e.target.checked; });
  $("#fP").onclick = () => pickPhoto(async file => {
    const { thumb: th } = await preprocess(file);
    photoBlob = await compressForVault(file); thumb = th;
    $("#prevWrap").innerHTML = `<img class="preview" src="${thumb}" alt="">`;
  });
  $("#fC") && ($("#fC").onclick = closeSheet);
  $("#fX") && ($("#fX").onclick = () => {
    const t = store.remove(editId); closeSheet(); render();
    toast("Silindi", { label: "Geri al", fn: () => { store.restore(t); render(); } });
  });
  $("#fS").onclick = async () => {
    const tutar = parseTL($("#fT").value);
    if (!tutar || tutar <= 0) { toast("Tutarı gir abi"); $("#fT").focus(); return; }
    const rec = {
      tip, tutar: Math.round(tutar * 100) / 100,
      baslik: $("#fB").value.trim() || (tip === "gelir" ? "Gelir" : cat(kat).ad),
      tarih: $("#fD").value || today(),
      kat: tip === "gelir" ? "gelir" : kat,
      garanti: tip === "gider" && garanti ? garanti : 0,
      thumb: thumb || null,
      foto: !!photoBlob || !!o.foto,
    };
    let id = editId;
    if (editId) store.update(editId, rec);
    else if (tekrar) {
      const r = store.addRecurring({ baslik: rec.baslik, tutar: rec.tutar, tip: rec.tip, kat: rec.kat, gun: +rec.tarih.slice(8, 10), baslangic: rec.tarih.slice(0, 7) });
      store.applyRecurring();
      id = store.all.find(t => t.sabitId === r.id && t.tarih === rec.tarih)?.id;
    } else id = store.add({ ...rec, fis: !!o.fis, kalemler: o.kalemler || [] }).id;
    if (photoBlob && id) await vault.put(id, photoBlob);
    const d = new Date(rec.tarih + "T12:00"); Y = d.getFullYear(); M = d.getMonth();
    closeSheet(); render();
    toast(editId ? "Güncellendi" : tekrar ? "Her ay otomatik eklenecek" : tip === "gelir" ? `Gelir eklendi · ${tl(rec.tutar)}` : `${cat(kat).ad} · ${tl(rec.tutar)} eklendi`);
  };
  if (!o.tutar) setTimeout(() => $("#fT")?.focus(), 300);
}
function editTx(id) {
  const t = store.all.find(x => x.id === id); if (!t) return;
  formSheet(t, { title: "Kaydı düzenle", editId: id });
}
const openAdd = () => formSheet({}, { title: "Elle ekle", sub: "Fişi olmayan harcama ya da maaş gibi gelirler" });

// ---------- SABİT ÖDEME FORMU ----------
function recurringSheet(id) {
  const r = id ? store.recurring.find(x => x.id === id) : { tip: "gider", kat: "fatura", gun: new Date().getDate(), aktif: true };
  let tip = r.tip, kat = r.kat || "fatura";
  const presets = [["Kira", "fatura"], ["Netflix", "diger"], ["Spotify", "diger"], ["Elektrik", "fatura"], ["İnternet", "fatura"], ["Telefon", "fatura"]];
  openSheet(`${head("tekrar", id ? "Sabit ödemeyi düzenle" : "Sabit ödeme ekle", "Her ay seçtiğin gün kendiliğinden yazılır.")}
    ${!id ? `<div class="chips">${presets.map(([n, k]) => `<button class="chip" data-pre="${n}|${k}">${n}</button>`).join("")}<button class="chip" data-pre="Maaş|gelir">Maaş</button></div>` : ""}
    <div class="seg"><button data-t="gider" class="${tip === "gider" ? "on" : ""}">Gider</button><button data-t="gelir" class="${tip === "gelir" ? "on" : ""}">Gelir</button></div>
    <div class="field"><label>Adı</label><input id="rB" value="${esc(r.baslik || "")}" placeholder="örn. Kira"></div>
    <div class="grid2">
      <div class="field"><label>Tutar (₺)</label><input id="rT" inputmode="decimal" value="${r.tutar ? String(r.tutar).replace(".", ",") : ""}" placeholder="0"></div>
      <div class="field"><label>Her ayın kaçı?</label><input id="rG" type="number" inputmode="numeric" min="1" max="31" value="${r.gun}"></div>
    </div>
    <div id="rCat" ${tip === "gelir" ? "hidden" : ""}><span class="lbl">Kategori</span>
      <div class="chips">${Object.entries(CATEGORIES).map(([k, c]) => `<button class="chip ${k === kat ? "on" : ""}" data-k="${k}">${ic(c.ikon)}${c.ad}</button>`).join("")}</div></div>
    ${id ? `<label class="satir"><span>${ic("tekrar")}<span><b>Aktif</b><small>Kapatırsan yeni aylara eklenmez</small></span></span><input type="checkbox" id="rA" class="anahtar" ${r.aktif ? "checked" : ""}></label>` : ""}
    <div class="actions">${id ? `<button class="btn tehlike" id="rX">${ic("cop")}Sil</button>` : `<button class="btn ikincil" id="rC">Vazgeç</button>`}<button class="btn ana" id="rS">${ic("tik")}Kaydet</button></div>`);
  const setTip = t => { tip = t; sheet.querySelectorAll("[data-t]").forEach(x => x.classList.toggle("on", x.dataset.t === t)); $("#rCat").hidden = t === "gelir"; };
  sheet.querySelectorAll("[data-t]").forEach(b => b.onclick = () => setTip(b.dataset.t));
  sheet.querySelectorAll("[data-k]").forEach(b => b.onclick = () => { kat = b.dataset.k; sheet.querySelectorAll("[data-k]").forEach(x => x.classList.toggle("on", x === b)); });
  sheet.querySelectorAll("[data-pre]").forEach(b => b.onclick = () => {
    const [n, k] = b.dataset.pre.split("|"); $("#rB").value = n;
    if (k === "gelir") setTip("gelir"); else { setTip("gider"); kat = k; sheet.querySelectorAll("[data-k]").forEach(x => x.classList.toggle("on", x.dataset.k === k)); }
    $("#rT").focus();
  });
  $("#rC") && ($("#rC").onclick = closeSheet);
  $("#rX") && ($("#rX").onclick = () => { store.removeRecurring(id); closeSheet(); render(); toast("Sabit ödeme silindi (geçmiş kayıtlar duruyor)"); });
  $("#rS").onclick = () => {
    const tutar = parseTL($("#rT").value), gun = Math.min(31, Math.max(1, parseInt($("#rG").value) || 1));
    const baslik = $("#rB").value.trim();
    if (!baslik) { toast("Bir ad yaz abi"); return; }
    if (!(tutar > 0)) { toast("Tutarı gir abi"); return; }
    const data = { baslik, tutar, tip, kat: tip === "gelir" ? "gelir" : kat, gun };
    if (id) store.updateRecurring(id, { ...data, aktif: $("#rA").checked });
    else store.addRecurring(data);
    const n = store.applyRecurring();
    closeSheet(); render();
    toast(n ? `Kaydedildi · bu ayınki de eklendi` : "Kaydedildi");
  };
}

// ---------- FİŞ TARAMA ----------
let pickCb = null;
function pickPhoto(cb) { pickCb = cb; $("#gallery").click(); }
$("#qaAdd").onclick = openAdd;
$("#qaScan").onclick = () => $("#scanBtn").click();
$("#scanBtn").onclick = () => {
  openSheet(`${head("kamera", "Fiş tara", "Fotoğrafı çek; tutar, tarih, mağaza, ürünler ve kategori kendiliğinden dolsun.")}
    <ol class="steps"><li><span>1</span>Fişi düz bir zemine koy</li><li><span>2</span>Işık iyi olsun, gölge düşmesin</li><li><span>3</span>Fişin tamamı kadrajda olsun</li></ol>
    <div class="actions col">
      <button class="btn ana" id="pCam">${ic("kamera")}Kamerayla çek</button>
      <button class="btn ikincil" id="pGal">${ic("resim")}Galeriden seç</button>
    </div>`);
  $("#pCam").onclick = () => { pickCb = null; $("#camera").click(); };
  $("#pGal").onclick = () => { pickCb = null; $("#gallery").click(); };
  warmup();
};
["#camera", "#gallery"].forEach(s => $(s).addEventListener("change", e => {
  const f = e.target.files[0]; e.target.value = ""; if (!f) return;
  if (pickCb) { const cb = pickCb; pickCb = null; cb(f); } else scanFile(f);
}));

async function scanFile(file) {
  sheet.dataset.lock = "1";
  openSheet(`<div class="scan"><div class="scanbox noimg" id="sbox">${ic("fis")}</div>
    <h2 id="sTitle">Hazırlanıyor…</h2><div class="prog"><i id="sBar"></i></div>
    <p class="sub" id="sSub">İlk taramada okuma motoru yüklenir, sonraki taramalar daha hızlı.</p></div>`);
  try {
    const [{ canvas, thumb }, photoBlob] = await Promise.all([preprocess(file), compressForVault(file)]);
    const box = $("#sbox"); box.classList.remove("noimg"); box.innerHTML = ""; box.style.backgroundImage = `url(${thumb})`;
    const { text } = await recognize(canvas, (p, label) => {
      const bar = $("#sBar"), ti = $("#sTitle");
      if (bar) bar.style.width = Math.round(p * 100) + "%";
      if (ti) ti.textContent = label + "…";
    });
    const r = parseReceipt(text);
    delete sheet.dataset.lock;
    formSheet({ fis: true, thumb, photoBlob, baslik: r.magaza, tutar: r.tutar, tarih: r.tarih, kategori: r.kategori, kalemler: r.kalemler, guven: r.guven, ham: text },
      { title: r.guven >= 2 ? "Fiş okundu" : "Fişi kontrol et", sub: r.guven >= 3 ? `Doğruysa kaydet abi.${r.kalemler.length ? ` ${r.kalemler.length} ürünün fiyatını da hafızaya alıyorum.` : ""}` : "Okuyamadığım yerleri tamamla." });
  } catch (err) {
    console.error(err);
    delete sheet.dataset.lock;
    toast(err.message || "Okuyamadım");
    formSheet({ fis: true }, { title: "Elle tamamla", sub: "Fişi okuyamadım; bilgileri elle gir. (" + esc(err.message || "hata") + ")" });
  }
}

// ---------- VERİ ----------
function download(name, content, type) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([content], { type }));
  a.download = name; document.body.appendChild(a); a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
}
$("#expCSV").onclick = () => download(`fisci-${today()}.csv`, store.exportCSV(), "text/csv;charset=utf-8");
$("#expJSON").onclick = () => download(`fisci-yedek-${today()}.json`, store.exportJSON(), "application/json");
$("#impJSON").onclick = () => $("#impFile").click();
$("#impFile").addEventListener("change", async e => {
  const f = e.target.files[0]; e.target.value = ""; if (!f) return;
  try { store.importJSON(await f.text()); render(); toast("Yedek yüklendi"); }
  catch (err) { toast(err.message); }
});
$("#reset").onclick = () => confirmSheet("Her şey silinsin mi?", "Tüm kayıtlar, sabit ödemeler, bütçeler ve fiş fotoğrafları bu cihazdan silinir. Geri alınamaz.", "Evet, sil", async () => { store.reset(); await vault.clear(); render(); toast("Silindi"); });

// ---------- ÖRNEK VERİ ----------
function fakeReceipt(store_, date, items, total) {
  const c = document.createElement("canvas"); c.width = 360; c.height = 150 + items.length * 26 + 90;
  const x = c.getContext("2d");
  x.fillStyle = "#fbfaf6"; x.fillRect(0, 0, c.width, c.height);
  x.fillStyle = "#222"; x.font = "bold 22px monospace"; x.textAlign = "center";
  x.fillText(store_.toUpperCase(), 180, 44);
  x.font = "14px monospace"; x.fillText("TARİH: " + date.split("-").reverse().join("."), 180, 72);
  x.textAlign = "left"; x.font = "15px monospace";
  items.forEach((it, i) => { x.fillText(it.ad.toUpperCase().slice(0, 20), 22, 120 + i * 26); x.textAlign = "right"; x.fillText("*" + it.fiyat.toFixed(2).replace(".", ","), 338, 120 + i * 26); x.textAlign = "left"; });
  const y = 120 + items.length * 26 + 14;
  x.fillText("-".repeat(36), 22, y);
  x.font = "bold 18px monospace"; x.fillText("TOPLAM", 22, y + 34); x.textAlign = "right"; x.fillText("*" + total.toFixed(2).replace(".", ","), 338, y + 34);
  const t = document.createElement("canvas"); const s = 260 / c.height; t.width = c.width * s; t.height = 260;
  t.getContext("2d").drawImage(c, 0, 0, t.width, t.height);
  return { thumb: t.toDataURL("image/jpeg", .7), blobP: new Promise(r => c.toBlob(r, "image/jpeg", .85)) };
}
async function loadDemo() {
  const d0 = new Date(); const D = (monthsAgo, dd) => ds(new Date(d0.getFullYear(), d0.getMonth() - monthsAgo, Math.min(dd, 28)));
  const day = n => Math.max(1, Math.min(n, d0.getDate())); // bu ay için bugünden ileri tarih verme
  // ürün fiyatları: 2 ay önce → geçen ay → bu ay (zam), mağazaya göre fark
  const basket = (k, store_) => {
    const z = [1, 1.07, 1.14][2 - k];
    const st = { Migros: 1.06, A101: 0.94, "BİM": 0.92, "ŞOK": 0.97 }[store_] || 1;
    const p = v => Math.round(v * z * st * 2) / 2;
    return [{ ad: "Süt 1 Lt", fiyat: p(34) }, { ad: "Ekmek", fiyat: p(12.5) }, { ad: "Beyaz Peynir", fiyat: p(240) }, { ad: "Yumurta 15li", fiyat: p(95) }, { ad: "Domates Kg", fiyat: p(38) }, { ad: "Deterjan", fiyat: p(310) }];
  };
  const marketTrips = [[2, 6, "Migros"], [2, 19, "BİM"], [1, 4, "A101"], [1, 17, "Migros"], [1, 26, "ŞOK"], [0, day(3), "A101"], [0, day(10), "Migros"], [0, day(14), "BİM"]];
  for (const [k, dd, st] of marketTrips) {
    const items = basket(k, st).filter((_, i) => (dd + i) % 5 !== 0);
    const total = Math.round(items.reduce((s, i) => s + i.fiyat, 0) * 100) / 100;
    const tarih = k === 0 ? `${d0.getFullYear()}-${pad(d0.getMonth() + 1)}-${pad(dd)}` : D(k, dd);
    const f = fakeReceipt(st, tarih, items, total);
    const t = store.add({ tip: "gider", baslik: st, tutar: total, kat: "market", tarih, fis: true, kalemler: items, thumb: f.thumb, foto: true });
    vault.put(t.id, await f.blobP);
  }
  const extra = [[2, 9, "Burger King", 420, "yemek"], [2, 21, "Shell", 1850, "ulasim"], [1, 8, "Kahve Dünyası", 160, "yemek"], [1, 13, "LC Waikiki", 1299.99, "kiyafet"], [1, 22, "Opet", 2000, "ulasim"],
    [0, day(6), "Burger King", 465, "yemek"], [0, day(8), "Shell", 2100, "ulasim"], [0, day(12), "Kahve Dünyası", 185, "yemek"]];
  for (const [k, dd, b, tutar, kat] of extra) store.add({ tip: "gider", baslik: b, tutar, kat, fis: true, tarih: k === 0 ? `${d0.getFullYear()}-${pad(d0.getMonth() + 1)}-${pad(dd)}` : D(k, dd) });
  // garantili ürün: 20 ay önce kulaklık (2 yıl), 3 ay önce telefon (2 yıl)
  for (const [ago, b, tutar, items] of [[20, "Teknosa", 4299, [{ ad: "Kablosuz Kulaklık", fiyat: 4299 }]], [3, "MediaMarkt", 32999, [{ ad: "Akıllı Telefon", fiyat: 32999 }]]]) {
    const tarih = D(ago, 12);
    const f = fakeReceipt(b, tarih, items, tutar);
    const t = store.add({ tip: "gider", baslik: b, tutar, kat: "teknoloji", tarih, fis: true, garanti: 24, kalemler: items, thumb: f.thumb, foto: true });
    vault.put(t.id, await f.blobP);
  }
  // sabit ödemeler (3 ay önceden başlat)
  const start = (() => { const d = new Date(d0.getFullYear(), d0.getMonth() - 2, 1); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`; })();
  [["Maaş", 42000, "gelir", "gelir", 1], ["Kira", 15000, "gider", "fatura", 5], ["Netflix", 229.99, "gider", "diger", d0.getDate() + 3 > 28 ? 28 : d0.getDate() + 3],
   ["Spotify", 99.99, "gider", "diger", d0.getDate() + 6 > 28 ? 28 : d0.getDate() + 6], ["Elektrik", 940, "gider", "fatura", 20]]
    .forEach(([baslik, tutar, tip, kat, gun]) => store.addRecurring({ baslik, tutar, tip, kat, gun, baslangic: start }));
  store.applyRecurring();
  store.setBudget("market", 4000); store.setBudget("yemek", 1500);
  Y = d0.getFullYear(); M = d0.getMonth();
  render(); toast("Örnek kayıtlar eklendi");
}

// ---------- KARŞILAMA ----------
function intro() {
  const slides = [
    ["fis", "Fişi tarat, gerisini unut", "Fotoğrafı çek; tutar, mağaza, tarih ve ürünler saniyeler içinde yazılsın. İnternet bile gerekmez."],
    ["grafik", "Zamları sen değil, Fişçi fark etsin", "Aldığın ürünlerin fiyatını hatırlar: <b>“Süt %12 zamlandı, en ucuz A101'de”</b>. Senin kişisel enflasyonunu hesaplar."],
    ["kalkan", "Garanti fişin asla kaybolmaz", "Fiş fotoğrafların telefonunda saklanır. Garantin bitmeden haber veririm. Kira, abonelik gibi sabit ödemeler kendiliğinden yazılır."],
  ];
  let i = 0;
  const el = document.createElement("div"); el.className = "intro"; document.body.appendChild(el);
  const draw = () => {
    const last = i === slides.length;
    el.innerHTML = last
      ? `<div class="intro-in"><div class="intro-ic">${ic("el")}</div><h1>Sana nasıl hitap edeyim?</h1><p>Ana ekranda seni bu isimle karşılarım.</p>
         <div class="field"><input id="iName" value="${esc(store.name)}" placeholder="örn. Hüseyin Abi" autocomplete="off"></div>
         <button class="btn ana genis" id="iGo">${ic("tik")}Başlayalım</button>
         <button class="btn ikincil genis" id="iDemo">${ic("yildiz")}Önce örnek verilerle göster</button></div>`
      : `<div class="intro-in"><div class="intro-ic">${ic(slides[i][0])}</div><h1>${slides[i][1]}</h1><p>${slides[i][2]}</p>
         <div class="noktalar">${slides.map((_, j) => `<i class="${j === i ? "on" : ""}"></i>`).join("")}</div>
         <button class="btn ana genis" id="iNext">${i === slides.length - 1 ? "Devam" : "İleri"} ${ic("sag")}</button>
         <button class="link" id="iSkip">Geç</button></div>`;
    $("#iNext") && ($("#iNext").onclick = () => { i++; draw(); });
    $("#iSkip") && ($("#iSkip").onclick = () => { i = slides.length; draw(); });
    const finish = demo => { store.setName($("#iName").value || "Hüseyin Abi"); store.setIntroSeen(); el.classList.add("cik"); setTimeout(() => el.remove(), 300); render(); if (demo) loadDemo(); };
    $("#iGo") && ($("#iGo").onclick = () => finish(false));
    $("#iDemo") && ($("#iDemo").onclick = () => finish(true));
  };
  draw();
}

// ---------- BAŞLAT ----------
store.applyRecurring();
render();
if (!store.introSeen && !store.all.length) intro();
if ("serviceWorker" in navigator && location.protocol === "https:") {
  navigator.serviceWorker.register("sw.js").catch(() => {});
  let reloaded = false;
  navigator.serviceWorker.addEventListener("controllerchange", () => { if (!reloaded) { reloaded = true; location.reload(); } });
}
