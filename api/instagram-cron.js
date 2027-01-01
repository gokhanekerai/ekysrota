const fs = require('fs');
const path = require('path');

const GRAPH_BASE = 'https://graph.facebook.com/v21.0';
const PUBLIC_REEL_BASE = 'https://ekysrota.web.app/reels';
const PUBLIC_INFO_BASE = 'https://ekysrota.web.app/infographics';
const PUBLIC_HAP_BASE = 'https://ekysrota.web.app/hap_cards';
const PUBLIC_STORY_BASE = 'https://ekysrota.web.app/stories';
const PUBLIC_CAROUSEL_BASE = 'https://ekysrota.web.app/carousels';
const DEFAULT_FB_PAGE_ID = '1576201545574156';

function buildHapCards() {
  const cats = [
    {
      key: 'mevzuat',
      caption: (n) =>
        `⚖️ EKYS 2027 Mevzuat Hap Bilgi Kartı #${n} — Günün 3 Altın Sınav Tuzağı!\n\nMEB Müdür ve Müdür Yardımcılığı sınavında (657 DMK, 5018, Anayasa, 4688) en çok karıştırılan 3 bilgi tek kartta.\n👇 Hangi mevzuatın tek sayfalık ücretsiz PDF özetini istersin? Yoruma "657", "4688" veya "5018" yaz!\n📌 Sınav öncesi tekrar için KAYDET • her gün yeni özet için @ekysrota takip et!\n🌐 3.897+ çözümlü soru biyografide: ekysrota.web.app\n\n#ekys2027 #ekys #mevzuat #mebekys #ekysrota`
    },
    {
      key: 'egitim',
      caption: (n) =>
        `📚 EKYS 2027 Eğitim Bilimleri & Maarif Modeli Hap Kartı #${n} — Günün 3 Altın Notu!\n\n2027 MEB EKYS müfredatında %45 ağırlığa sahip Türkiye Yüzyılı Maarif Modeli ve Eğitim Yönetimi notları.\n👇 Bu 3 maddeden hangisinde zorlanıyorsun? Yorumlara yaz, detaylı açıklayalım!\n📌 Son tekrar için KAYDET + meslektaşına gönder • takip et: @ekysrota\n🎁 20 soruluk ücretsiz deneme biyografide: ekysrota.web.app\n\n#ekys2027 #maarifmodeli #egitimbilimleri #mebekys #ekysrota`
    },
    {
      key: 'gk',
      caption: (n) =>
        `🌍 EKYS 2027 Tarih, İnkılap & Coğrafya Hap Kartı #${n} — Günün 3 Altın Kodlaması!\n\nMEB EKYS Genel Kültür ve İnkılap Tarihi bölümünde net kazandıran pratik sınav şifreleri.\n👇 Tek sayfalık ücretsiz özet PDF için takip et + yoruma "ÖZET" yaz!\n📌 Sınav öncesi tekrar için KAYDET + arkadaşına DM'den gönder!\n🌐 3.897+ çözümlü soru biyografide: ekysrota.web.app\n\n#ekys2027 #genelkultur #inkilaptarihi #mebekys #ekysrota`
    }
  ];
  const list = [];
  for (let i = 1; i <= 10; i++) {
    const num = String(i).padStart(2, '0');
    for (const c of cats) {
      list.push({
        file: `hap_${c.key}_${num}.jpg`,
        url: `${PUBLIC_HAP_BASE}/hap_${c.key}_${num}.jpg`,
        caption: c.caption(num)
      });
    }
  }
  return list;
}
const HAP_CARDS = buildHapCards();

const REEL_CAPTIONS = [
  '🎯 2027 MEB EKYS 14 Saniyelik Hızlı Soru!\n\n👇 Cevabı kaç saniyede buldun? Şıkkı yoruma yaz (ilk doğru bileni sabitleyeceğim)!\n📌 Sınava hazırlanan 1 meslektaşına DM\'den gönder + her gün yeni soru için @ekysrota takip et!\n📚 3.897+ çözümlü EKYS 2027 sorusu ve her akşam 20:00 ücretsiz canlı quiz biyografide: ekysrota.web.app\n\n#ekys2027 #ekys #mebekys #muduryardimciligi #ekysrota',
  '⚖️ Öğretmenlerin Çoğunun Düştüğü EKYS 2027 Sınav Sorusu!\n\n👇 Sen hangi şıkkı işaretledin? Doğru yaptıysan yoruma "✅" bırak!\n📌 Son tekrar için KAYDET + sınava hazırlanan arkadaşına gönder • takip et: @ekysrota\n🎁 20 soruluk ücretsiz deneme biyografide: ekysrota.web.app\n\n#ekys2027 #mebekys #egitimyonetimi #mevzuat #ekysrota',
  '🔥 EKYS 2027 Hazırlıkta Bugünün 14 Saniyelik Video Sorusu!\n\n👇 Doğru cevabı yoruma yaz + hangi dersten soru gelsin belirt!\n📌 Meslektaşına DM\'den at • her gün ücretsiz soru & özet için @ekysrota takip et!\n🌐 3.897+ çözümlü güncel soru bankası biyografide: ekysrota.web.app\n\n#ekys2027 #maarifmodeli #egitimbilimleri #mebekys #ekysrota'
];

const INFOGRAPHICS = [
  {
    file: '01_657_disiplin_tablosu.jpg',
    caption: '⚖️ 657 DMK Disiplin Cezaları & İtiraz Süreleri — EKYS 2027 Tek Bakışta Özet Tablo!\n\n👇 657 DMK tek sayfalık renkli özet PDF için takip et + yoruma "657" yaz!\n📌 Son tekrar için mutlaka KAYDET + 1 meslektaşına gönder • @ekysrota\n🌐 3.897+ çözümlü EKYS 2027 sorusu biyografide: ekysrota.web.app\n\n#ekys2027 #657dmk #mevzuat #mebekys #ekysrota'
  },
  {
    file: '02_657_derece_kademe.jpg',
    caption: '📊 657 DMK Derece & Kademe Giriş Tablosu — EKYS 2027 Tek Bakışta Özet!\n\n👇 Ücretsiz özet arşivi için takip et + yoruma "ÖZET" yaz!\n📌 KAYDET + arkadaşına gönder • Her akşam 20:00 canlı 40 soruluk deneme: ekysrota.web.app\n\n#ekys2027 #657dmk #mevzuat #mebekys #ekysrota'
  },
  {
    file: '03_4688_sendikalar_ozet.jpg',
    caption: '🤝 4688 Sayılı Kamu Görevlileri Sendikaları Kanunu — EKYS 2027 Tek Bakışta Özet!\n\n👇 4688 tek sayfalık özet PDF için takip et + yoruma "4688" yaz!\n📌 Meslektaşına DM\'den gönder + KAYDET • 🎁 Ücretsiz deneme biyografide: ekysrota.web.app\n\n#ekys2027 #4688 #mevzuat #mebekys #ekysrota'
  },
  {
    file: '04_anayasa_yargi_ozet.jpg',
    caption: '🏛️ 1982 Anayasası Yargı Organları — EKYS 2027 Tek Bakışta Özet Tablo!\n\n👇 Yüksek mahkemeler & üye sayıları tek kartta — hangi konunun özeti gelsin yoruma yaz!\n📌 Meslektaşına gönder + KAYDET • takip et: @ekysrota\n🌐 ekysrota.web.app\n\n#ekys2027 #anayasa #mevzuat #mebekys #ekysrota'
  },
  {
    file: '05_anayasa_idare_ozet.jpg',
    caption: '📜 1982 Anayasası İdare & Temel İlkeler — EKYS 2027 Tek Bakışta Özet!\n\n👇 Ücretsiz EKYS 2027 özetleri için takip et + yoruma "ÖZET" yaz!\n📌 Arkadaşına DM\'den gönder + KAYDET • 🌐 3.897+ çözümlü soru: ekysrota.web.app\n\n#ekys2027 #anayasa #mevzuat #mebekys #ekysrota'
  },
  {
    file: '06_yonetim_kuramlari_ozet.jpg',
    caption: '🧠 Eğitim Yönetimi Kuramları — EKYS 2027 Tek Bakışta Karşılaştırma!\n\n👇 Klasik, Neo-Klasik ve Çağdaş yaklaşımlar tek tabloda — en çok karıştırdığın kuramı yoruma yaz!\n📌 Arkadaşına gönder + KAYDET • takip et: @ekysrota\n🌐 ekysrota.web.app\n\n#ekys2027 #egitimbilimleri #egitimyonetimi #mebekys #ekysrota'
  },
  {
    file: '07_5018_cetveller_ozet.jpg',
    caption: '💰 5018 Sayılı Kanun I–IV Sayılı Cetveller & Bütçe Özeti — EKYS 2027!\n\n👇 5018 tek sayfalık renkli özet PDF için takip et + yoruma "5018" yaz!\n📌 Her yıl banko soru gelen tabloyu KAYDET + meslektaşına gönder • @ekysrota\n🌐 3.897+ çözümlü soru biyografide: ekysrota.web.app\n\n#ekys2027 #5018 #mevzuat #mebekys #ekysrota'
  },
  {
    file: '08_yeterlilik_alanlari_ozet.jpg',
    caption: '🎯 Eğitim Yöneticilerinin Yeterlilik Alanları — Liderlik, Johari & Güç Kaynakları Özeti!\n\n👇 Tek bakışta net kazandıran özetler için takip et + yoruma "ÖZET" yaz!\n📌 Meslektaşına DM\'den gönder + KAYDET • 🌐 ekysrota.web.app\n\n#ekys2027 #egitimbilimleri #egitimyonetimi #mebekys #ekysrota'
  },
  {
    file: '09_insan_kaynaklari_ozet.jpg',
    caption: '👥 Eğitimde İnsan Kaynakları Yönetimi — İKY, Çatışma, İş Tasarımı & Bütçe Özeti!\n\n👇 Ücretsiz özet & deneme linki için takip et + yoruma "İKY" yaz!\n📌 Sınav öncesi altın özet kartı KAYDET + arkadaşına gönder • @ekysrota\n🎁 20 soruluk ücretsiz deneme biyografide: ekysrota.web.app\n\n#ekys2027 #egitimbilimleri #iky #mebekys #ekysrota'
  },
  {
    file: '10_anayasa_temel_haklar_ozet.jpg',
    caption: '⚖️ 1982 Anayasası Temel Hak ve Ödevler — EKYS 2027 Tek Bakışta Özet!\n\n👇 Çekirdek haklar & ÇEVO kodlaması tek kartta — hangi konunun kartı gelsin yoruma yaz!\n📌 Meslektaşına gönder + KAYDET • takip et: @ekysrota\n🌐 3.897+ çözümlü soru biyografide: ekysrota.web.app\n\n#ekys2027 #anayasa #mevzuat #mebekys #ekysrota'
  },
  {
    file: '11_ataturk_okudugu_okullar.jpg',
    caption: '🇹🇷 Mustafa Kemal Atatürk\'ün Okuduğu Okullar — Kronolojik 7 Okul & EKYS 2027 Sınav Tuzakları!\n\n💡 "Kemal" adı = Selanik Askerî Rüştiyesi • 1897 Dömeke = Manastır Askerî İdadisi • İlk görev = Şam 5. Ordu!\n👇 İnkılap Tarihi tek sayfalık renkli özet PDF için takip et + yoruma "İNKILAP" yaz!\n📌 Meslektaşına DM\'den gönder + son tekrar için KAYDET • @ekysrota\n🌐 3.897+ çözümlü soru biyografide: ekysrota.web.app\n\n#ekys2027 #inkilaptarihi #ataturk #mebekys #ekysrota'
  },
  {
    file: '12_balkan_ww1_6_altin_kodlama.jpg',
    caption: '🔥 Balkan Savaşları & I. Dünya Savaşı — EKYS 2027 6 Altın Kodlama Tek Kartta!\n\n💡 KASABAYA • BADEM • SAKARYA • YGS • GRAM • ÇIKIŞ şifreleriyle soru kaçırma!\n👇 İnkılap Tarihi 2. Bölüm tek sayfalık renkli özet PDF için takip et + yoruma "ÖZET" yaz!\n📌 Sınav öncesi son tekrar için KAYDET + 1 arkadaşına gönder • @ekysrota\n🌐 3.897+ çözümlü soru biyografide: ekysrota.web.app\n\n#ekys2027 #inkilaptarihi #balkansavaslari #mebekys #ekysrota'
  },
  {
    file: 'promo_67_gun_kamp.jpg',
    caption: '🗓️ 67 Günde Sıfırdan EKYS 2027 Çalışma Kampı Programı!\n\n2027 MEB EKYS müfredat ağırlıklarına (%30 Maarif, %20 Mevzuat, %20 GK, %15 Eğitim, %15 İnkılap) göre gün gün plan.\n👇 67 Günlük Kamp PDF programını almak için takip et + yoruma "KAMP" yaz!\n📌 Birlikte hazırlandığın arkadaşına DM\'den gönder + KAYDET • @ekysrota\n🌐 3.897+ çözümlü soru biyografide: ekysrota.web.app\n\n#ekys2027 #ekys #mebekys #muduryardimciligi #ekysrota'
  }
];

const CAROUSELS = [
  {
    id: 'c01',
    caption: '🔥 657 DMK Disiplin: Sınavda En Çok Çıkan 2 Tuzak! (Sağa Kaydır →)\n\n👇 2 soruda kendini test et, kaç doğru yaptığını yoruma yaz! (2/2 yapanları sabitleyeceğim)\n📌 Sınava hazırlanan 1 meslektaşına DM\'den gönder + KAYDET • takip et: @ekysrota\n🌐 3.897+ çözümlü soru biyografide: ekysrota.web.app\n\n#ekys2027 #657dmk #mevzuat #mebekys #ekysrota'
  },
  {
    id: 'c02',
    caption: '🤝 4688 Sendikalar Kanunu: Unutulan 2 Kritik Sayı! (Sağa Kaydır →)\n\n👇 2\'de kaç yaptın? Skorunu yoruma yaz + özet PDF için "4688" ekle!\n📌 Meslektaşına DM\'den gönder + KAYDET • takip et: @ekysrota\n🌐 ekysrota.web.app\n\n#ekys2027 #4688 #mevzuat #mebekys #ekysrota'
  },
  {
    id: 'c03',
    caption: '📚 657 DMK: Adaylık ve İlave Derece Tuzakları! (Sağa Kaydır →)\n\n👇 2 soruda kendini sına, skorunu yoruma bırak!\n📌 Birlikte hazırlandığın arkadaşına DM\'den gönder + KAYDET • @ekysrota\n🌐 3.897+ çözümlü soru: ekysrota.web.app\n\n#ekys2027 #657dmk #mevzuat #mebekys #ekysrota'
  },
  {
    id: 'c04',
    caption: '🏛️ 1982 Anayasası: AYM & HSK\'da 2 Banko Tuzak! (Sağa Kaydır →)\n\n👇 2\'de 2 yaptın mı? Skorunu yoruma yaz!\n📌 Meslektaşına DM\'den gönder + KAYDET • her gün yeni soru için @ekysrota takip et!\n🌐 ekysrota.web.app\n\n#ekys2027 #anayasa #mevzuat #mebekys #ekysrota'
  },
  {
    id: 'c05',
    caption: '⚖️ Temel Haklar: Savaşta Bile Dokunulamayan Haklar & ÇEVO! (Sağa Kaydır →)\n\n👇 2 soruyu kaydırarak çöz, sonucunu yoruma yaz!\n📌 Arkadaşına DM\'den gönder + KAYDET • takip et: @ekysrota\n🌐 3.897+ çözümlü soru biyografide: ekysrota.web.app\n\n#ekys2027 #anayasa #mevzuat #mebekys #ekysrota'
  },
  {
    id: 'c06',
    caption: '💰 5018 Sayılı Kanun: Cetvel ve Bütçe 2 Altın Soru! (Sağa Kaydır →)\n\n👇 2\'de kaç yaptın? Yoruma yaz + 5018 PDF özeti için "5018" ekle!\n📌 Meslektaşına DM\'den gönder + KAYDET • @ekysrota\n🌐 ekysrota.web.app\n\n#ekys2027 #5018 #mevzuat #mebekys #ekysrota'
  },
  {
    id: 'c07',
    caption: '⚖️ 1 Sayılı CBK: 2025 Güncel 2 Sınav Tuzağı! (Sağa Kaydır →)\n\n👇 2\'de kaç yaptın? Skorunu yoruma yaz! (2/2 yapanları sabitleyeceğim)\n📌 Sınav öncesi tekrar için KAYDET + meslektaşına gönder • @ekysrota\n🌐 3.897+ çözümlü soru biyografide: ekysrota.web.app\n\n#ekys2027 #mevzuat #mebekys #ekysrota'
  },
  {
    id: 'c08',
    caption: '🏛️ 1 Sayılı CBK: Birim Ayrım Tuzakları (Memleket vs. Hükümet)! (Sağa Kaydır →)\n\n👇 2 soruda kendini test et, skorunu yoruma yaz!\n📌 KAYDET + 1 arkadaşına gönder • her gün yeni soru için @ekysrota takip et!\n🌐 ekysrota.web.app\n\n#ekys2027 #mevzuat #mebekys #ekysrota'
  },
  {
    id: 'c09',
    caption: '📚 Türkiye Yüzyılı Maarif Modeli: Programın 4 Öğesi! (Sağa Kaydır →)\n\n👇 2\'de 2 yaptın mı? Skorunu yoruma yaz!\n📌 %30 ağırlıklı Maarif Modeli için KAYDET + @ekysrota takip et!\n🌐 3.897+ çözümlü soru: ekysrota.web.app\n\n#ekys2027 #maarifmodeli #egitimbilimleri #mebekys #ekysrota'
  },
  {
    id: 'c10',
    caption: '🎯 Posner\'ın 5 Program Türü: Ekstra vs. Örtük Program! (Sağa Kaydır →)\n\n👇 2 soruda kaç doğru yaptın? Yoruma yaz!\n📌 Meslektaşına DM\'den gönder + KAYDET • @ekysrota\n🌐 ekysrota.web.app\n\n#ekys2027 #egitimbilimleri #programokuryazarligi #mebekys #ekysrota'
  },
  {
    id: 'c11',
    caption: '📐 İçerik Düzenleme Yaklaşımları: Piramitsel vs. Çekirdek! (Sağa Kaydır →)\n\n👇 Her yıl çıkan bu konudan 2\'de kaç yaptın? Yoruma yaz!\n📌 KAYDET + arkadaşına gönder • takip et: @ekysrota\n🌐 3.897+ çözümlü soru: ekysrota.web.app\n\n#ekys2027 #egitimbilimleri #mebekys #ekysrota'
  },
  {
    id: 'c12',
    caption: '🧠 Eğitim Türleri & İhtiyaç Belirleme: Delphi vs. Progel! (Sağa Kaydır →)\n\n👇 2 soruyu kaydırarak çöz, sonucunu yoruma yaz!\n📌 KAYDET + meslektaşına gönder • @ekysrota\n🌐 ekysrota.web.app\n\n#ekys2027 #egitimbilimleri #mebekys #ekysrota'
  },
  {
    id: 'c13',
    caption: '🇹🇷 Atatürk\'ün 7 Okulu: 1897 Dömeke & İlk Görev Tuzağı! (Sağa Kaydır →)\n\n👇 2\'de kaç yaptın? İnkılap özet PDF için yoruma "İNKILAP" yaz!\n📌 KAYDET + arkadaşına gönder • @ekysrota\n🌐 3.897+ çözümlü soru: ekysrota.web.app\n\n#ekys2027 #inkilaptarihi #ataturk #mebekys #ekysrota'
  },
  {
    id: 'c14',
    caption: '🔥 Balkan Savaşları: Arnavutluk & YGS (Atina Antlaşması) Tuzakları! (Sağa Kaydır →)\n\n👇 2 soruda kendini sına, skorunu yoruma yaz!\n📌 Son tekrar için KAYDET + meslektaşına gönder • @ekysrota\n🌐 ekysrota.web.app\n\n#ekys2027 #inkilaptarihi #balkansavaslari #mebekys #ekysrota'
  },
  {
    id: 'c15',
    caption: '⚔️ I. Dünya Savaşı: Cepheler & ÇIKIŞ Kodlaması! (Sağa Kaydır →)\n\n👇 2\'de 2 yaptın mı? Yoruma yaz + özet PDF için "ÖZET" ekle!\n📌 KAYDET + arkadaşına gönder • @ekysrota\n🌐 3.897+ çözümlü soru: ekysrota.web.app\n\n#ekys2027 #inkilaptarihi #mebekys #ekysrota'
  },
  {
    id: 'c16',
    caption: '🗺️ Türkiye Coğrafi Konumu: Enlem & Boylam 2 Altın Tuzak! (Sağa Kaydır →)\n\n👇 2 soruda kaç doğru yaptın? Yoruma yaz!\n📌 Meslektaşına gönder + KAYDET • her gün yeni soru için @ekysrota takip et!\n🌐 ekysrota.web.app\n\n#ekys2027 #cografya #genelkultur #mebekys #ekysrota'
  },
  {
    id: 'c17',
    caption: '🚂 Türkiye Sınır Kapıları: Demir Yolu Olanlar (ÇIN Şifresi)! (Sağa Kaydır →)\n\n👇 EKYS\'de 2 kez sorulan sınır kapılarından 2\'de kaç yaptın? Yoruma yaz!\n📌 KAYDET + arkadaşına gönder • @ekysrota\n🌐 3.897+ çözümlü soru: ekysrota.web.app\n\n#ekys2027 #cografya #sinirkapilari #mebekys #ekysrota'
  },
  {
    id: 'c18',
    caption: '🌊 Akarsular & Göller: Aras-Kura & Menderes Tuzağı! (Sağa Kaydır →)\n\n👇 2 soruyu kaydırarak çöz, skorunu yoruma yaz!\n📌 Son tekrar için KAYDET + meslektaşına gönder • @ekysrota\n🌐 ekysrota.web.app\n\n#ekys2027 #cografya #genelkultur #mebekys #ekysrota'
  }
];

function withGrowthHook(cap) {
  const s = String(cap || '');
  if (s.includes('deneme.html') || s.includes('@ekysrota_sohbet')) return s;
  const hook = '🏆 Ücretsiz Türkiye Geneli Online Deneme: ekysrota.web.app/deneme.html\n📘 5\'li Renkli Özet PDF & Canlı Testler: Telegram @ekysrota_sohbet';
  const hashIdx = s.indexOf('\n\n#');
  if (hashIdx >= 0) {
    return s.slice(0, hashIdx) + '\n' + hook + s.slice(hashIdx);
  }
  return s + '\n\n' + hook;
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

async function graphPost(endpoint, params) {
  const body = new URLSearchParams(params);
  const res = await fetch(`${GRAPH_BASE}${endpoint}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: body.toString()
  });
  const data = await res.json();
  if (!res.ok || data.error) {
    throw new Error(`Graph POST ${endpoint} failed: ${JSON.stringify(data)}`);
  }
  return data;
}

async function graphGet(endpoint, params) {
  const qs = new URLSearchParams(params).toString();
  const res = await fetch(`${GRAPH_BASE}${endpoint}?${qs}`);
  const data = await res.json();
  if (!res.ok || data.error) {
    throw new Error(`Graph GET ${endpoint} failed: ${JSON.stringify(data)}`);
  }
  return data;
}

async function waitForContainer(creationId, igToken, maxAttempts = 12) {
  let statusCode = 'IN_PROGRESS';
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    await sleep(2000);
    const st = await graphGet(`/${creationId}`, {
      fields: 'status_code,status',
      access_token: igToken
    });
    statusCode = st.status_code || 'IN_PROGRESS';
    if (statusCode === 'FINISHED') return statusCode;
    if (statusCode === 'ERROR' || statusCode === 'EXPIRED') {
      throw new Error(`Container processing failed: ${JSON.stringify(st)}`);
    }
  }
  return statusCode;
}

async function publishToFacebookPage(pageId, sysToken, kind, mediaUrl, caption) {
  if (!pageId || !sysToken) return { ok: false, skipped: 'missing_config' };
  try {
    const pageInfo = await graphGet(`/${pageId}`, {
      fields: 'access_token',
      access_token: sysToken
    });
    const pageToken = pageInfo && pageInfo.access_token;
    if (!pageToken) return { ok: false, error: 'missing_page_token' };

    if (kind === 'video') {
      const fbRes = await graphPost(`/${pageId}/videos`, {
        file_url: mediaUrl,
        description: caption,
        access_token: pageToken
      });
      return { ok: true, id: fbRes.id };
    }
    const fbRes = await graphPost(`/${pageId}/photos`, {
      url: mediaUrl,
      caption,
      access_token: pageToken
    });
    return { ok: true, id: fbRes.post_id || fbRes.id };
  } catch (err) {
    console.error('Facebook cross-post error:', err.message);
    return { ok: false, error: err.message };
  }
}

async function notifyOwnerTelegram(text, replyMarkup = null) {
  try {
    const tgToken = process.env.TELEGRAM_BOT_TOKEN;
    const ownerId = process.env.OWNER_CHAT_ID || '1127831335';
    if (!tgToken || !ownerId) return;
    const body = {
      chat_id: ownerId,
      text: String(text || '').slice(0, 3800)
    };
    if (replyMarkup) body.reply_markup = replyMarkup;
    await fetch(`https://api.telegram.org/bot${tgToken}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    });
  } catch (e) {
    console.error('Telegram alert failed:', e.message);
  }
}

function buildPendingPublishMarkup(cronKey, creationId, file) {
  const url = `https://ekysrota.vercel.app/api/instagram-cron?key=${encodeURIComponent(cronKey)}&action=publish_pending&creationId=${encodeURIComponent(creationId)}&file=${encodeURIComponent(file || '')}`;
  return {
    inline_keyboard: [[{ text: '🚀 Bekleyen Gönderiyi Şimdi Yayınla', url }]]
  };
}

function vercelWaitUntil(promise) {
  try {
    const store = globalThis[Symbol.for('@vercel/request-context')];
    const ctx = store && typeof store.get === 'function' ? store.get() : null;
    if (ctx && typeof ctx.waitUntil === 'function') {
      ctx.waitUntil(promise);
      return true;
    }
  } catch (_) {}
  return false;
}

module.exports = async function handler(req, res) {
  const cronKey = process.env.CRON_SECRET || 'ekysrota_2027_cron';
  const providedKey = (req.query && req.query.key) || (req.headers && req.headers['x-cron-key']);
  if (providedKey !== cronKey) {
    return res.status(401).json({ ok: false, error: 'Unauthorized' });
  }

  const igUserId = process.env.IG_USER_ID;
  const igToken = process.env.IG_ACCESS_TOKEN;
  const fbPageId = process.env.FB_PAGE_ID || DEFAULT_FB_PAGE_ID;
  if (!igUserId || !igToken) {
    return res.status(500).json({
      ok: false,
      error: 'Missing IG_USER_ID or IG_ACCESS_TOKEN in Vercel Environment Variables'
    });
  }

  // 0. PENDING KURTARMA MODU (?action=publish_pending&creationId=...)
  if ((req.query && req.query.action) === 'publish_pending') {
    const cid = String((req.query && req.query.creationId) || '').trim();
    const pFile = String((req.query && req.query.file) || '-');
    if (!cid) return res.status(400).json({ ok: false, error: 'Missing creationId' });
    try {
      const statusCode = await waitForContainer(cid, igToken, 15);
      if (statusCode !== 'FINISHED') {
        return res.status(202).json({ ok: false, pending: true, creationId: cid, file: pFile, statusCode });
      }
      const published = await graphPost(`/${igUserId}/media_publish`, { creation_id: cid, access_token: igToken });
      await notifyOwnerTelegram(`✅ Bekleyen EKYSrota IG gönderisi yayınlandı!\nDosya: ${pFile}\nMedia ID: ${published.id}`);
      return res.status(200).json({ ok: true, recovered: true, file: pFile, creationId: cid, mediaId: published.id });
    } catch (recErr) {
      return res.status(500).json({ ok: false, creationId: cid, error: recErr.message });
    }
  }

  const type = String((req.query && req.query.type) || 'reel').toLowerCase();
  const skipFb = String((req.query && req.query.skipFb) || '') === '1';
  const dayIdx = Math.floor(Date.now() / 86400000);
  let currentFile = '';
  let publishedMediaId = null;

  try {
    // 1A. STORY KART MODU (Her sabah 10:30 — 30 Günlük 1080×1920 9:16 Dikey Sınav Şifresi Hikaye Kartı)
    if (type === 'story_card') {
      const cardCount = 30;
      const manualIdx = parseInt((req.query && req.query.idx) || '0', 10);
      const cardNum = String((manualIdx >= 1 && manualIdx <= cardCount ? manualIdx : (dayIdx % cardCount) + 1)).padStart(2, '0');
      currentFile = `card_${cardNum}.jpg`;
      const imageUrl = `${PUBLIC_STORY_BASE}/${currentFile}`;
      const created = await graphPost(`/${igUserId}/media`, {
        media_type: 'STORIES',
        image_url: imageUrl,
        access_token: igToken
      });
      const statusCode = await waitForContainer(created.id, igToken, 8);
      if (statusCode !== 'FINISHED') {
        await notifyOwnerTelegram(`⚠️ EKYSrota IG Story Kart pending\nDosya: ${currentFile}\nDurum: ${statusCode}`);
        return res.status(202).json({ ok: false, pending: true, type, file: currentFile, creationId: created.id, statusCode });
      }
      const published = await graphPost(`/${igUserId}/media_publish`, {
        creation_id: created.id,
        access_token: igToken
      });
      publishedMediaId = published.id;
      return res.status(200).json({ ok: true, type, file: currentFile, imageUrl, mediaId: published.id });
    }

    // 1B. STORY VİDEO MODU (Her akşam 20:00 — 30 Günlük Tek Soru / Tek Cevap Animasyonlu + Sesli Video Hikaye)
    if (type === 'story') {
      const storyCount = 30;
      const manualIdx = parseInt((req.query && req.query.idx) || '0', 10);
      const storyNum = String((manualIdx >= 1 && manualIdx <= storyCount ? manualIdx : (dayIdx % storyCount) + 1)).padStart(2, '0');
      currentFile = `story_${storyNum}.mp4`;
      const videoUrl = `${PUBLIC_STORY_BASE}/${currentFile}`;
      const created = await graphPost(`/${igUserId}/media`, {
        media_type: 'STORIES',
        video_url: videoUrl,
        access_token: igToken
      });
      const finishStory = async () => {
        try {
          const statusCode = await waitForContainer(created.id, igToken, 25);
          if (statusCode !== 'FINISHED') {
            await notifyOwnerTelegram(
              `⚠️ EKYSrota IG (${type}) zaman aşımı / pending\nDosya: ${currentFile}\nDurum: ${statusCode}\nCreation ID: ${created.id}\n\n👇 1 dk sonra tek tıkla yayınlayabilirsin:`,
              buildPendingPublishMarkup(cronKey, created.id, currentFile)
            );
            return { ok: false, pending: true, statusCode };
          }
          const published = await graphPost(`/${igUserId}/media_publish`, {
            creation_id: created.id,
            access_token: igToken
          });
          publishedMediaId = published.id;
          return { ok: true, mediaId: published.id };
        } catch (bgErr) {
          console.error('IG story background error:', bgErr);
          await notifyOwnerTelegram(`⚠️ EKYSrota IG Story Hatası\nDosya: ${currentFile}\nHata: ${String(bgErr.message || bgErr).slice(0, 500)}`);
          return { ok: false, error: bgErr.message };
        }
      };
      // cron-job.org 30 sn sınırına takılmaması için Vercel waitUntil ile arka planda yayınla ve hemen 200 OK dön
      const forceSync = String((req.query && req.query.sync) || '') === '1';
      if (!forceSync && vercelWaitUntil(finishStory())) {
        return res.status(200).json({ ok: true, background: true, type, file: currentFile, videoUrl, creationId: created.id });
      }
      const result = await finishStory();
      if (!result.ok) {
        return res.status(result.pending ? 202 : 500).json({ ...result, type, file: currentFile, creationId: created.id });
      }
      return res.status(200).json({ ok: true, type, file: currentFile, videoUrl, mediaId: result.mediaId });
    }

    // 2A. HAP BİLGİ KARTI MODU (1080×1350 — 30 Günlük Mevzuat/Eğitim/GK Hap Kartı)
    if (type === 'hap') {
      const manualIdx = parseInt((req.query && req.query.idx) || '0', 10);
      const item = manualIdx >= 1 && manualIdx <= HAP_CARDS.length
        ? HAP_CARDS[manualIdx - 1]
        : HAP_CARDS[dayIdx % HAP_CARDS.length];
      currentFile = item.file;
      const cap = withGrowthHook(item.caption);
      const fbPromise = publishToFacebookPage(fbPageId, igToken, 'photo', item.url, cap);
      const created = await graphPost(`/${igUserId}/media`, {
        image_url: item.url,
        caption: cap,
        access_token: igToken
      });
      const statusCode = await waitForContainer(created.id, igToken, 8);
      if (statusCode !== 'FINISHED') {
        const fb = await fbPromise;
        await notifyOwnerTelegram(`⚠️ EKYSrota IG (${type}) pending\nDosya: ${currentFile}\nDurum: ${statusCode}\nFB: ${fb && fb.ok ? 'OK' : (fb && fb.error) || 'ERR'}`);
        return res.status(202).json({ ok: false, pending: true, type, creationId: created.id, statusCode, facebook: fb });
      }
      const [published, fb] = await Promise.all([
        graphPost(`/${igUserId}/media_publish`, { creation_id: created.id, access_token: igToken }),
        fbPromise
      ]);
      publishedMediaId = published.id;
      return res.status(200).json({ ok: true, type, file: item.file, imageUrl: item.url, mediaId: published.id, facebook: fb });
    }

    // 2B. INFOGRAPHIC & CAROUSEL MODU (18:30 — Pzt/Çar/Cum: 6 Slaytlık Carousel, Diğer Günler: İnfografik & Hap Kartı)
    const nowTrt = new Date(Date.now() + 3 * 3600 * 1000);
    const trtDay = nowTrt.getUTCDay(); // 0=Paz, 1=Pzt, 3=Çar, 5=Cum
    const forceCarousel = type === 'carousel';
    const isAutoCarousel = type === 'infographic' && (trtDay === 1 || trtDay === 3 || trtDay === 5) && !req.query.idx;
    if (forceCarousel || isAutoCarousel) {
      const manualIdx = parseInt((req.query && req.query.idx) || '0', 10);
      const car = manualIdx >= 1 && manualIdx <= CAROUSELS.length
        ? CAROUSELS[manualIdx - 1]
        : CAROUSELS[dayIdx % CAROUSELS.length];
      currentFile = `carousel_${car.id}`;
      const slideUrls = [1, 2, 3, 4, 5, 6].map((n) => `${PUBLIC_CAROUSEL_BASE}/${car.id}/s${n}.jpg`);
      const carCap = withGrowthHook(car.caption);
      const fbPromise = skipFb
        ? Promise.resolve({ ok: true, skipped: 'skipFb' })
        : publishToFacebookPage(fbPageId, igToken, 'photo', slideUrls[0], carCap);
      const childCreated = await Promise.all(
        slideUrls.map((image_url) => graphPost(`/${igUserId}/media`, {
          image_url,
          is_carousel_item: 'true',
          access_token: igToken
        }))
      );
      const childIds = childCreated.map((c) => c.id);
      await Promise.all(childIds.map((id) => waitForContainer(id, igToken, 5)));
      const parent = await graphPost(`/${igUserId}/media`, {
        media_type: 'CAROUSEL',
        children: childIds.join(','),
        caption: carCap,
        access_token: igToken
      });
      const statusCode = await waitForContainer(parent.id, igToken, 8);
      if (statusCode !== 'FINISHED') {
        const fb = await fbPromise;
        await notifyOwnerTelegram(`⚠️ EKYSrota IG (carousel) pending\nDosya: ${currentFile}\nDurum: ${statusCode}\nFB: ${fb && fb.ok ? 'OK' : (fb && fb.error) || 'ERR'}`);
        return res.status(202).json({ ok: false, pending: true, type: 'carousel', file: currentFile, creationId: parent.id, statusCode, facebook: fb });
      }
      const [published, fb] = await Promise.all([
        graphPost(`/${igUserId}/media_publish`, { creation_id: parent.id, access_token: igToken }),
        fbPromise
      ]);
      publishedMediaId = published.id;
      return res.status(200).json({ ok: true, type: 'carousel', id: car.id, slides: slideUrls.length, mediaId: published.id, facebook: fb });
    }

    // 2C. INFOGRAPHIC MODU (Sal/Per/Cmt/Paz 18:30 — 11 Büyük İnfografik + 30 Hap Bilgi Kartı = 41 Günlük Seri)
    if (type === 'infographic') {
      const combined = [];
      for (let i = 0; i < INFOGRAPHICS.length; i++) {
        combined.push({
          file: INFOGRAPHICS[i].file,
          url: `${PUBLIC_INFO_BASE}/${INFOGRAPHICS[i].file}`,
          caption: INFOGRAPHICS[i].caption
        });
        for (let k = 0; k < 3; k++) {
          const h = HAP_CARDS[i * 3 + k];
          if (h) combined.push(h);
        }
      }
      const manualIdx = parseInt((req.query && req.query.idx) || '0', 10);
      const item = manualIdx >= 1 && manualIdx <= combined.length
        ? combined[manualIdx - 1]
        : combined[dayIdx % combined.length];
      currentFile = item.file;
      const cap = withGrowthHook(item.caption);
      const fbPromise = publishToFacebookPage(fbPageId, igToken, 'photo', item.url, cap);
      const created = await graphPost(`/${igUserId}/media`, {
        image_url: item.url,
        caption: cap,
        access_token: igToken
      });
      const statusCode = await waitForContainer(created.id, igToken, 8);
      if (statusCode !== 'FINISHED') {
        const fb = await fbPromise;
        await notifyOwnerTelegram(`⚠️ EKYSrota IG (${type}) pending\nDosya: ${currentFile}\nDurum: ${statusCode}\nFB: ${fb && fb.ok ? 'OK' : (fb && fb.error) || 'ERR'}`);
        return res.status(202).json({ ok: false, pending: true, type, creationId: created.id, statusCode, facebook: fb });
      }
      const [published, fb] = await Promise.all([
        graphPost(`/${igUserId}/media_publish`, { creation_id: created.id, access_token: igToken }),
        fbPromise
      ]);
      publishedMediaId = published.id;
      return res.status(200).json({ ok: true, type, file: item.file, imageUrl: item.url, mediaId: published.id, facebook: fb });
    }

    // 3. REEL MODU (Varsayılan — Her gün 12:00 Müzikli EKYS 2027 Video Sorusu)
    const reelDir = path.join(process.cwd(), 'api', 'reels');
    const files = fs.existsSync(reelDir)
      ? fs.readdirSync(reelDir).filter((f) => f.endsWith('.mp4')).sort()
      : ['reel_01.mp4', 'reel_02.mp4', 'reel_03.mp4', 'reel_04.mp4', 'reel_05.mp4', 'reel_06.mp4', 'reel_07.mp4'];

    const manualIdx = parseInt((req.query && req.query.reel) || '0', 10);
    const chosenFile = manualIdx >= 1 && manualIdx <= files.length
      ? files[manualIdx - 1]
      : files[dayIdx % files.length];
    currentFile = chosenFile;

    const videoUrl = `${PUBLIC_REEL_BASE}/${chosenFile}`;
    const caption = withGrowthHook(REEL_CAPTIONS[dayIdx % REEL_CAPTIONS.length]);

    // Instagram Reels işlenirken Facebook video yüklemesini paralel başlat (Reels bekleme: 24x2s = 48s, Vercel maxDuration 60s)
    const fbPromise = skipFb
      ? Promise.resolve({ ok: true, skipped: 'skipFb' })
      : publishToFacebookPage(fbPageId, igToken, 'video', videoUrl, caption);
    const created = await graphPost(`/${igUserId}/media`, {
      media_type: 'REELS',
      video_url: videoUrl,
      caption,
      share_to_feed: 'true',
      access_token: igToken
    });
    const finishReel = async () => {
      try {
        const statusCode = await waitForContainer(created.id, igToken, 25);
        if (statusCode !== 'FINISHED') {
          const fb = await fbPromise;
          await notifyOwnerTelegram(
            `⚠️ EKYSrota IG (${type}) pending (50s doldu)\nDosya: ${currentFile}\nDurum: ${statusCode}\nCreation ID: ${created.id}\nFB: ${fb && fb.ok ? 'OK' : (fb && fb.error) || 'ERR'}\n\n👇 1 dk sonra tek tıkla yayınlayabilirsin:`,
            buildPendingPublishMarkup(cronKey, created.id, currentFile)
          );
          return { ok: false, pending: true, statusCode, facebook: fb };
        }
        const [published, fb] = await Promise.all([
          graphPost(`/${igUserId}/media_publish`, { creation_id: created.id, access_token: igToken }),
          fbPromise
        ]);
        publishedMediaId = published.id;
        return { ok: true, mediaId: published.id, facebook: fb };
      } catch (bgErr) {
        console.error('IG reel background error:', bgErr);
        await notifyOwnerTelegram(`⚠️ EKYSrota IG Reels Hatası\nDosya: ${currentFile}\nHata: ${String(bgErr.message || bgErr).slice(0, 500)}`);
        return { ok: false, error: bgErr.message };
      }
    };
    // cron-job.org 30 sn sınırına takılmaması için Vercel waitUntil ile arka planda yayınla ve hemen 200 OK dön
    const forceSync = String((req.query && req.query.sync) || '') === '1';
    if (!forceSync && vercelWaitUntil(finishReel())) {
      return res.status(200).json({ ok: true, background: true, type: 'reel', file: chosenFile, videoUrl, creationId: created.id });
    }
    const result = await finishReel();
    if (!result.ok) {
      return res.status(result.pending ? 202 : 500).json({ ...result, type: 'reel', file: chosenFile, creationId: created.id, videoUrl });
    }

    return res.status(200).json({
      ok: true,
      type: 'reel',
      file: chosenFile,
      videoUrl,
      creationId: created.id,
      mediaId: result.mediaId,
      facebook: result.facebook
    });
  } catch (err) {
    console.error('instagram-cron error:', err);
    const pubNote = publishedMediaId
      ? `IG Yayın Durumu: YAYINLANDI ✅ (mediaId: ${publishedMediaId})`
      : 'IG Yayın Durumu: Yayınlanmadan önce hata ❌';
    await notifyOwnerTelegram(
      `⚠️ EKYSrota IG Cron Hatası (${type})\n` +
      `Dosya: ${currentFile || '-'}\n` +
      `${pubNote}\n` +
      `Hata: ${String(err.message || err).slice(0, 600)}`
    );
    return res.status(500).json({ ok: false, type, file: currentFile, publishedMediaId, error: err.message });
  }
};
