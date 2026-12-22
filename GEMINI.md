# EKYSrota 2027 — Proje Hafızası ve Çalışma Kuralları

## 1. Proje Özeti ve Çalışma Ortamı
- **Uygulama:** EKYSrota 2027 (MEB EKYS 2027 sınavına hazırlık PWA web uygulaması).
- **Depo / Canlı Yayın:**
  - GitHub: `origin` → `https://github.com/gokhanekerai/ekysrota.git` (`main` dalı)
  - Firebase Hosting: `https://ekysrota.web.app` (`npx -y firebase-tools deploy --only hosting`)
- **Harici Ders Materyalleri Klasörü** (repoda tutulmaz, `.gitignore` ile hariçtir):
  - `C:\Users\basin\Documents\gökhan eker ekyss27\EKYS 2027 KONU VE SORULAR\`
- **Sistem & Kabuk Kısıtları:**
  - Windows, **4 GB RAM** (bellek dostu çalış; ağır arka plan işlemleri açma, `git` bakımında `-c pack.threads=1` kullan, `.vscode/settings.json` içindeki `"git.enabled": false` ayarını koru).
  - PowerShell 5.1 kullanılır: komutları `&&` yerine `;` ile birleştir; iç içe tırnak içeren uzun Python komutları yerine geçici `.py` dosyası kullan.

## 2. İletişim ve Karar Akışı
- Yanıtları kısa, net ve **Türkçe** yaz; bahsedilen tüm dosyalara tıklanabilir `file:///` bağlantısı ekle.
- **Önce Öneri Kuralı (Zorunlu):** Kullanıcı bir ekran görüntüsü attığında, bir sorun/eksiklik belirttiğinde veya öneri/analiz istediğinde **asla onay almadan dosya düzenleme veya canlıya alma**. Önce kısa analiz + numaralı seçenekler sun ve onay bekle.
- **Onay Sonrası Uçtan Uca Uygulama:** Kullanıcı bir seçeneği onayladığında ("ok", "1", "yap") tekrar onay sormadan işi uçtan uca tamamla, doğrula ve canlıya al.

## 3. Soru Bankası (`data/questions-db.js`) ve Test Standartları
- **Mini Test Tercihi:** 100 soruluk uzun karma test kartları oluşturma. Testleri **10–20 soruluk (tercihen 15 soruluk)** konu odaklı alt testlere böl ve mevcut serilerle tutarlı isimlendir (ör. `Test 8.1`–`8.7`, `Pekiştirme Testi 4 & 5`).
- **Veri Şeması:** `window.EKYS_EXTRACTED_QUESTIONS = [ ... ];`
  - Zorunlu alanlar: `id`, `testId`, `testTitle`, `topicId`, `topicName`, `category`, `questionNumber`, `questionText`, `hasImage`, `image`, `options` (5 elemanlı dizi: `[{"key":"A","text":"..."}, ...]`), `correctAnswer` (`"A"`..`"E"`), `explanation`.
- **Öncüllü (`I. / II. / III.`) Sorular:**
  - Paragraf içi `(I) / (II) / (III)` ifadeleri dahil tüm öncüller ayrı satırlarda `I. / II. / III.` biçiminde yazılır; son öncül ile soru kökü arasında mutlaka `\n` bulunur (aksi hâlde `app.js` soru kökünü son öncül kutusunun içine yapıştırır).
  - **Açıklama Kuralı (Zorunlu):** Öncüllü sorularda `🔍` bölümünde `A) Yalnız I, B) I ve II...` şeklinde 5 şık tekrarı **yapılmaz**; yalnızca her bir öncül (`• I. Öncül: ... ✔️ / ❌`, `• II. Öncül: ...`) tek tek ve net biçimde açıklanır.
- **4 Parçalı Pedagojik Açıklama Şablonu (Zorunlu):**
  1. `✅ <strong>Doğru Cevap: X</strong> (...)<br><br>`
  2. `📐 <strong>... & Mevzuat Koordinatı:</strong><br>...<br><br>`
  3. `🔍 <strong>Detaylı Hukuki ve Pedagojik Analiz:</strong><br>...<br><br>• <strong>A) ...</strong> ...` (doğru şıkta `(Doğru Cevap ✔️)`, diğer 4 çeldiricide `❌`)
  4. `💡 <strong>EKYS Sınav Tüyosu:</strong><br>...`
- **Arayüz Bağlantısı:** Yeni testler `data/questions-db.js` dosyasına eklendikten sonra `app.js` içindeki menü kartlarına ve `filterKey` kurallarına bağlanmalı.

## 4. PWA Sürüm Güncelleme, Doğrulama ve Yayınlama
- `app.js`, `styles.css` veya `data/questions-db.js` değiştiğinde:
  1. `index.html` içindeki mevcut `?v=XXX.0` değerlerinin **tamamını** (tüm `<link>` ve `<script>` referansları) ve `sw.js` içindeki `CACHE_NAME` değerini aynı yeni sürüme (`+1`) yükselt.
  2. `index.html` veya `sw.js` içinde tekrarlanan/çift satır bırakma.
- **Yayın Öncesi Zorunlu Kontroller:**
  - `node --check app.js`, `node --check sw.js`, `node --check data/questions-db.js`
  - JSON geçerliliği, cevap anahtarı doğrulaması, `correctAnswer`–`explanation` tutarlılığı ve öncüllü sorularda yapışık soru kökü taraması.
- **Git Hijyeni:**
  - **Asla `git add -A` veya `git add .` çalıştırma** (çalışma ağacında geçmişten kalan ilgisiz silinmiş `EKYS SORULAR/...` kayıtları bulunabilir).
  - Sadece değiştirdiğin dosyaları açıkça ekle (ör. `git add app.js sw.js index.html data/questions-db.js`), commit et, `git push origin main` yap ve `npx -y firebase-tools deploy --only hosting` ile canlıya al.

## 5. YouTube Ders Transkriptleri ve Özet Dosyaları
- **Zaman Damgası Temizleme:** `.txt` transkriptlerinden zaman göstergelerini (`H:MM:SS` ve Türkçe erişilebilirlik satırları `X saat Y dakika Z saniye`) kaldırırken konuşma metnini **birebir (verbatim) koru**; metni kısaltma veya yeniden yazma. Kaydettikten sonra dosyayı diskten tekrar okuyarak kalan zaman damgasının `0` olduğunu doğrula.
- **Ders Notu ve Özetler:** Yapılandırılmış Markdown notu (`.md`) veya tek sayfalık yazdırılabilir koyu temalı renkli HTML özet (`*_Tek_Bakista_Renkli_Ozet.html`) üretirken orijinal `.txt` dosyasına dokunma; aynı klasörde yeni dosya oluştur.
- **Kaynak Doğrulama Şartı (Zorunlu):** Tüm 4 parçalı pedagojik cevapları, şık analizlerini, infografikleri (`.png`) ve tek bakışta renkli özetleri (`*_Tek_Bakista_Renkli_Ozet.html`) **ezberden/hafızadan değil**, mutlaka ilgili klasördeki **PDF ders notları, kanun metinleri ve YouTube transkript `.txt` dosyalarından birebir okuyup doğrulayarak** yaz. Özellikle yetkili makamlar, süreler, oranlar ve istisnalar kaynak metinle çapraz kontrol edilmeden kaydedilmez.
- **Marka & İsim Kuralı (Zorunlu):** Üretilen tüm özetlerde (`.html`, `.pdf`), infografiklerde (`.png`), soru açıklamalarında ve test başlıklarında **asla dış eğitmen/hoca ismi kullanma**; imza/hazırlayan olarak her seferinde **`Gökhan Eker` / `EKYSrota 2027`** kullan.
