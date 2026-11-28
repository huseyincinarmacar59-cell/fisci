# 🧾 Fişçi

**Fişi tarat, harcamanı otomatik ekle.** Market, yemek, kıyafet fişlerini telefonla çek; Fişçi tutarı, tarihi, mağazayı ve kategoriyi okuyup aylık gelir-gider tablona ekler.

- 📷 **Fiş tarama** — Türkçe OCR tamamen telefonda; tutar, tarih, mağaza, kategori ve **ürünler** okunur
- 📈 **Kişisel enflasyon** — fişlerdeki ürünlerin fiyatını hatırlar: "Süt %12 zamlandı", senin aylık/yıllık enflasyonun
- 🏷️ **Nereden alsam daha ucuz?** — aynı ürünün mağazalara göre son fiyatı (Migros / A101 / BİM / ŞOK…)
- 💸 **Bugün harcayabileceğin** — ayın kalanına göre günlük limit
- 🔁 **Sabit ödemeler** — kira, fatura, Netflix, maaş her ay kendiliğinden yazılır; yaklaşanlar ana ekranda
- 🛡️ **Fiş kasası + garanti** — fiş fotoğrafları cihazda saklanır, garanti bitmeden uyarır
- 🧠 **Tespitler** — en çok gittiğin yer, artan kategori, hafta sonu harcaması, tasarruf fırsatı
- 🎯 **Bütçe limitleri**, 📋 arama/filtre, 💾 CSV ve JSON yedek, 📱 PWA (Ana Ekrana Ekle)

API anahtarı yok, sunucu yok, ücret yok. Veriler cihazdaki tarayıcıda (localStorage) tutulur.

## Yayına alma (GitHub Pages)

1. Bu dosyaları depoya yükle
2. **Settings → Pages → Source: Deploy from a branch → `main` / root**
3. Birkaç dakika sonra `https://KULLANICI.github.io/DEPO/` adresinde açılır
4. iPhone'da Safari ile aç → Paylaş → **Ana Ekrana Ekle**

> Kamera ve service worker için site **HTTPS** olmalı — GitHub Pages zaten HTTPS.

## Yerelde çalıştırma

```bash
python3 -m http.server 8000
# http://localhost:8000
```

## Testler

```bash
node tests/parser.test.mjs
node tests/insights.test.mjs
```

## Dosya yapısı

```
index.html            arayüz
style.css             tasarım
js/app.js             ekranlar, formlar, tarama akışı
js/parser.js          fiş metninden mağaza/tarih/toplam/kategori/ürün çıkarma
js/ocr.js             görüntü iyileştirme + Tesseract (Türkçe)
js/store.js           veri katmanı, CSV/JSON yedek
vendor/tesseract/     OCR motoru + Türkçe dil verisi (internet/CDN gerekmez)
sw.js                 çevrimdışı önbellek
manifest.webmanifest  PWA ayarları
```

## Yol haritası

- [ ] Hesap + bulut senkron (birden fazla cihaz / aile)
- [ ] AI ile daha isabetli fiş okuma (buruşuk/soluk fişler)
- [ ] Tekrarlayan gelir/gider (maaş, kira, abonelik)
- [ ] Aylık rapor ve grafik geçmişi
