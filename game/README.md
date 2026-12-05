# Deahteyes

Deahteyes, tarayıcıda çalışan, mobil/masaüstü uyumlu, PWA destekli 3D arcade yarış oyunudur. Three.js ile yerel olarak çalışır (CDN yok).

## Özellikler (v1)
- 3D sürüş: hızlanma, fren/geri, direksiyon, drift (el freni), nitro, çarpışma/bariyer tepkisi.
- Takip kamerası + hızla artan FOV.
- Dokunmatik kontroller (çoklu dokunuş): gaz, fren, sol/sağ, drift, nitro.
- Klavye: `W/A/S/D` veya oklar, `Shift` drift, `Space` nitro, `Esc` duraklat, `R` yeniden başlat.
- 5 parkur: Şehir Merkezi, Dağ Geçidi, Çöl Fırtınası, Sahil Yolu, Gece Bulvarı.
- Keşif modu: serbest sürüş alanı, 3 keşif noktası, ödül + parkur kilidi açma.
- 8 isimli AI rakip, sıralama ve sonuç ekranı.
- 12 araç (farklı gövde/istatistik/fiyat/renk), 3 yükseltme (Motor, Lastik, Nitro).
- Oyun döngüsü: Menü → Keşif/Hızlı Yarış/Kariyer → Araç seç → Yarış → Sonuç/Ödül → Garaj/Market.
- Ekonomi: yarış kazancına göre oyun parası (gerçek para yok).
- Kalıcılık: `localStorage` (para, sahip olunan araçlar, seçili araç, yükseltmeler, keşif, kariyer, ayarlar). Bozuk kayıt güvenli varsayılana döner.
- Ayarlar: ses aç/kapat, müzik aç/kapat, hayalet (ghost) aç/kapat, kalite (düşük/orta/yüksek), kontrol hassasiyeti, kaydı sıfırla.
- Müzik: WebAudio ile prosedürel menü ve yarış müziği; ilk dokunuş/klavye etkileşiminden sonra başlar, ayarlardan kapatılabilir ve kayıtla kalıcıdır. Motor sesiyle birlikte çalar.
- Hayalet (ghost): her parkurda en iyi tur kaydedilir; sonraki yarışta yarı saydam hayalet aracın en iyi turu oynatılır. Sonuç ekranında en iyi tur ve yeni rekor gösterilir; ayarlardan kapatılabilir.
- PWA: manifest + service worker + ikonlar (çevrimdışı açılış için temel önbellek, sürüm `deahteyes-v4`).
- Prosedürel araç/parkur/dekor modelleri (harici 3D model yok).
- WebAudio ile prosedürel motor/kayma/çarpışma sesleri.

## v2
- Ayrıntılı 3D arabalar, şehir manzarası, canlandırılmış insanlar, 3D şehir merkezi garajı, boya, görevler, kariyer yıldızları.

## v3
- Sürüş: yeni direksiyon ve yol tutuş modeli; bariyere değen araba kayarak yola döner, sıkışan araba pistin ortasına alınır; yarış sonunda bitirmemiş rakiplere tahmini süre (~) verilir.
- Keşif modunda bina, direk, ağaç ve insan çarpışması.
- Kontroller: ikonlu joystick, gaz, fren, nitro, drift; çoklu dokunma ve parmak kaydırma.
- Sesler: dosyasız, vitesli prosedürel motor, fren, lastik, yol ve nitro sesleri.
- 8 yeni araç: Pikap, Klasik, Roadster, Limuzin, Minivan, Buggy, Gran Turismo, Formula.
- Seyirci ve yayalar: KayKit karakterleri (CC0, `assets/models/KAYKIT-LICENSE.txt`), silahsız ve farklı renklerde.
- Garaj, market ve araç seçiminde şeffaf paneller.

## v4
- Keşif modu yeni açık dünya: 7x7 sokak ızgarası, ara sokaklar, parklar, meydanlar, rampalar, trafik.
- Kırılabilir vitrin camı, sokak lambası, bank, musluk, çöp kutusu, duba, sandık ve tezgâh; her biri para verir, seri kırmada çarpan.
- Anlık görevler (kurye, yıkım, balon avı, radar, vitrin, atlayış) ve görev menüsünde yeni ödüllü hedefler.
- Yarışlarda ve keşifte nitro balonları.
- Daha geniş pistler; düşük hızda daha dengeli dönüş; duvara dayanan araba duvar boyunca kayar.

## Çalıştırma
Statik dosyalarla çalışır. Klasör içinde bir yerel sunucu başlatın:

```bash
cd /root/workspace/deahteyes
python3 -m http.server 8765
```

Sonra tarayıcıda açın:
- `http://127.0.0.1:8765/index.html`

> Not: Dosyayı `file://` ile açmak yerine yerel sunucu kullanın (ES modülleri ve service worker için gerekli).

## Debug (geliştirici/test)
`?debug=1` ile açınca konsolda `window.__deahteyes` API'si görünür (üretim akışını bozmaz, sadece URL parametresiyle açılır):
- `window.__deahteyes.addMoney(10000)`
- `window.__deahteyes.unlockAll()`
- `window.__deahteyes.finishRace()` (aktif yarışı bitirir)
- `window.__deahteyes.startRace('sehir')`
- `window.__deahteyes.gotoExplore()`

## Kontroller
- **Mobil**: sol altta direksiyon joystick'i (analog), sağ altta gaz/fren, ortada drift/nitro butonları. Çoklu dokunuş desteklenir (gaz + direksiyon aynı anda).
- **Masaüstü**: Yön/ WASD = sürüş, Shift = drift, Space = nitro, Esc = duraklat.
- **Müzik / Hayalet**: Menü → Ayarlar → "Müzik" ve "Hayalet" anahtarları. Ayarlar kayda yazılır ve yenilemeden sonra korunur.

## Otomatik QA (WebGL + Playwright)
Statik sunucuyu ve (gerekirse) Xvfb'yi kendisi başlatan test betiği:

```bash
cd /root/workspace/deahteyes
bash tests/run-qa.sh
```

Test; WebGL2 başlatma, 5 parkur, çoklu dokunuş, drift/nitro/fren, ekonomi/satın alma/yükseltme, kayıt kalıcılığı ve bozuk kayıt, keşif, kariyer, müzik, hayalet, PWA/çevrimdışı, konsol hataları ve FPS ölçümünü kapsar. Ekran görüntüleri ve `summary.json` çıktısı `proof/qa/` altına yazılır.

> Test ortamı yazılım Vulkan (lavapipe) kullanır; FPS değeri gerçek cihaz performansı değildir. Gerçek telefonda donanım GPU'su beklenir.

## Proje yapısı
- `index.html` — giriş/arayüz
- `css/style.css` — stil
- `js/main.js` — başlangıç
- `js/game/` — oyun motoru (Renderer, Car, Track, Physics, AI, Camera, Particles)
- `js/ui/` — HUD ve dokunmatik kontroller
- `js/audio/` — WebAudio sesleri
- `js/data/` — araç/parkur/kayıt verileri
- `js/lib/three.module.js` — yerel Three.js
- `assets/icons/` — PWA ikonları
- `sw.js` — service worker

## Notlar
- Gerçek para, reklam, harici API/CDN yok.
- 3D görüntü için WebGL destekli tarayıcı gerekir.
