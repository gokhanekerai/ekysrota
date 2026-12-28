const fs = require('fs');
const path = require('path');
const { savePollMeta, buildLeaderboardMessage, buildRoundAndOverallMessage, buildWeeklyLeaderboardMessage, checkAndMarkMilestone, addWatermark, appendQuizMsgIds, popQuizMsgIds, todayTrtKey, hashQuestion, loadAskedSet, saveAskedSet } = require('./_tg-leaderboard');

const MILESTONE_50_PDFS = [
  { url: 'https://ekysrota.web.app/pdfs/EKYSrota_2027_01_657_DMK_Ozet.pdf', caption: '📘 <b>1/5 — 657 Sayılı Devlet Memurları Kanunu</b> (Tek Bakışta Renkli Özet)' },
  { url: 'https://ekysrota.web.app/pdfs/EKYSrota_2027_02_4688_Sendikalar_Ozet.pdf', caption: '🤝 <b>2/5 — 4688 Sayılı Sendikalar Kanunu</b> (Tek Bakışta Renkli Özet)' },
  { url: 'https://ekysrota.web.app/pdfs/EKYSrota_2027_03_Ataturkun_Hayati_Trablusgarp_Ozet.pdf', caption: '🇹🇷 <b>3/5 — Atatürk\'ün Hayatı, Trablusgarp ve Balkan Savaşları</b> (Tek Bakışta Renkli Özet)' },
  { url: 'https://ekysrota.web.app/pdfs/EKYSrota_2027_04_Balkan_Dunya_Savasi_Mondros_Ozet.pdf', caption: '⚔️ <b>4/5 — Balkan Savaşları, I. Dünya Savaşı ve Mondros</b> (Tek Bakışta Renkli Özet)' },
  { url: 'https://ekysrota.web.app/pdfs/EKYSrota_2027_05_Cografi_Konum_Sinir_Kapilari_Yer_Sekilleri_Ozet.pdf', caption: '🗺️ <b>5/5 — Coğrafi Konum, Sınır Kapıları ve Yer Şekilleri</b> (Tek Bakışta Renkli Özet)' }
];

async function checkGroup50Milestone(token) {
  try {
    const group = '@ekysrota_sohbet';
    const cntRes = await tgCall(token, 'getChatMemberCount', { chat_id: group });
    const members = Number(cntRes && cntRes.result) || 0;
    if (members < 50) return { triggered: false, members };
    const shouldSend = await checkAndMarkMilestone('group_50_pdfs');
    if (!shouldSend) return { triggered: false, members, alreadySent: true };

    await tgCall(token, 'sendMessage', {
      chat_id: group,
      text: `🎉 <b>TEBRİKLER! GRUBUMUZ ${members} ÜYEYE ULAŞTI!</b> 🎉\n\nSöz verdiğimiz <b>5'li EKYS 2027 Tek Bakışta Renkli Özet PDF Paketi</b> hemen aşağıda tüm hocalarımıza ücretsiz olarak paylaşılıyor! 👇\n\n📌 İndirip çıktı alabilir, sınava hazırlanan meslektaşlarınızla paylaşabilirsiniz.\n🌐 3.897+ çözümlü soru: https://ekysrota.web.app | 📸 Instagram: <b>@ekysrota</b>`,
      parse_mode: 'HTML',
      disable_web_page_preview: true
    });
    for (const item of MILESTONE_50_PDFS) {
      await sleep(500);
      await tgCall(token, 'sendDocument', {
        chat_id: group,
        document: item.url,
        caption: item.caption,
        parse_mode: 'HTML'
      });
    }
    const ownerId = process.env.OWNER_CHAT_ID || '1127831335';
    await tgCall(token, 'sendMessage', {
      chat_id: ownerId,
      text: `🎉 <b>50 ÜYE ÖDÜLÜ OTOMATİK PAYLAŞILDI!</b>\n@ekysrota_sohbet <b>${members}</b> üyeye ulaştı; 5'li Renkli Özet PDF Paketi gruba otomatik gönderildi.`,
      parse_mode: 'HTML'
    });
    return { triggered: true, members };
  } catch (e) {
    console.error('checkGroup50Milestone err:', e);
    return { triggered: false, error: e.message };
  }
}

let POOL = null;
function getPool() {
  if (!POOL) {
    const p = path.join(process.cwd(), 'api', 'quiz-hap-pool.json');
    POOL = JSON.parse(fs.readFileSync(p, 'utf8'));
  }
  return POOL;
}

async function tgCall(token, method, body, maxRetries = 3) {
  let lastErr;
  for (let attempt = 1; attempt <= maxRetries; attempt++) {
    try {
      const res = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const data = await res.json().catch(() => ({ ok: false, error_code: res.status, description: `HTTP ${res.status}` }));
      if (data.ok) return data.result;
      const retryAfter = data.parameters && Number(data.parameters.retry_after);
      const isRetryable = res.status >= 500 || data.error_code === 429 || data.error_code >= 500;
      lastErr = new Error(`TG ${method} failed: ${JSON.stringify(data)}`);
      if (!isRetryable || attempt === maxRetries) throw lastErr;
      const waitMs = retryAfter ? Math.min(retryAfter * 1000 + 250, 8000) : attempt * 700;
      await sleep(waitMs);
    } catch (err) {
      lastErr = err;
      const isTgPermanent = String(err.message || '').startsWith('TG ') && !String(err.message).includes('429') && !String(err.message).includes('50');
      if (isTgPermanent || attempt === maxRetries) throw err;
      await sleep(attempt * 700);
    }
  }
  throw lastErr;
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

function buttons() {
  return {
    inline_keyboard: [[
      { text: '🌐 EKYSrota Uygulaması', url: 'https://ekysrota.web.app' },
      { text: '🤖 Anında Quiz / AI Asistan', url: 'https://t.me/ekysrota_yayin_bot' }
    ]]
  };
}

function shareButtons() {
  const shareUrl = 'https://t.me/share/url?url=' +
    encodeURIComponent('https://t.me/ekysrota') +
    '&text=' +
    encodeURIComponent('EKYS 2027 günlük çıkmış sorular, hap bilgiler, infografikler ve 7/24 AI asistan kanalı: @ekysrota');
  return {
    inline_keyboard: [
      [{ text: '📤 Meslektaşına Gönder (Tek Tık)', url: shareUrl }],
      [
        { text: '🔑 Uygulama Üyeliği İste', url: 'https://t.me/ekysrotadestek' },
        { text: '🌐 EKYSrota Web', url: 'https://ekysrota.web.app' }
      ]
    ]
  };
}

function sampleUnique(arr, n) {
  const copy = arr.slice();
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy.slice(0, n);
}

function escapeHtml(s) {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function cleanPollHtml(s) {
  return String(s || '')
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/<\/?(?:strong|b|em|i|u)>/gi, '')
    .replace(/\s+/g, ' ')
    .trim();
}

const STEM_START_RE = /\s+(?=(?:Yukarıda(?:ki|kilerden)?|Buna\s+göre|Bu\s+(?:bilgi|durum|özellik|ifade|gelişme|uygulama|kurum|metin|örnek|verilen|doğrultuda|kapsamda|çerçevede|amaçlar?)|Verilen(?:ler|lerden)?|verilen(?:ler|lerden)?|gibi\s+(?:özellik|durum|nitelik|unsur|faktör|konu|husus|uygulama|etken|kavram|faaliyet|işlem|ilke)|Aşağıdaki(?:ler|lerden)?|aşağıdaki(?:ler|lerden)?|Hangisi|Hangileri|hangisi|hangileri|Kaç\s+tanesi|kaç\s+tanesi|uygulamalarında|657\s+[Ss]ayılı|5018\s+[Ss]ayılı|4688\s+[Ss]ayılı|1739\s+[Ss]ayılı|222\s+[Ss]ayılı|4483\s+[Ss]ayılı|3071\s+[Ss]ayılı|5442\s+[Ss]ayılı|1982\s+Anayasa|1\s+[Ss]ayılı|Türkiye\s+ile\s+ilgili|Türkiye'de|Türkiye’de|Osmanlı\s+Devleti|Mill[îi]\s+Eğitim|MEB|Öğretmenlik\s+Mesleği|Devlet\s+Memurları|Söz\s+konusu|İfade\s+edilen))/;

function splitLastPremiseAndStem(tail) {
  const m = tail.match(STEM_START_RE);
  if (m && m.index > 2) {
    const prem = tail.slice(0, m.index).trim().replace(/[•·]+$/, '').trim();
    const stem = tail.slice(m.index).trim();
    if (prem.length >= 2 && stem.length >= 15) return { prem, stem };
  }
  const dotMatches = [...tail.matchAll(/\.\s+(?=[A-ZÇĞİÖŞÜ0-9])/g)];
  if (dotMatches.length > 0) {
    const lastDot = dotMatches[dotMatches.length - 1];
    const prem = tail.slice(0, lastDot.index + 1).trim();
    const stem = tail.slice(lastDot.index + lastDot[0].length).trim();
    if (prem.length >= 4 && stem.length >= 15 && stem.includes('?')) return { prem, stem };
  }
  return null;
}

function splitOnculluQuestion(rawQ) {
  const q = cleanPollHtml(rawQ);
  if (!q) return null;

  const hasI = /(?:^|[\s:;•-])I\.\s+/.test(q);
  const hasII = /(?:^|[\s:;•-])II\.\s+/.test(q);
  if (hasI && hasII) {
    const romanTokenRe = /(?:^|(?<=[\s:;•]))(I|II|III|IV|V)\.\s+/g;
    const matches = [...q.matchAll(romanTokenRe)].filter((m) => {
      const after = q.slice(m.index + m[0].length);
      return !/^(?:Dünya|TBMM|Meşrutiyet|İnönü|Mahmut|Abdülhamit|Murat|Mehmet|Selim|Bayezid|Balkan|Viyana|Jeolojik|Beş\s+Yıllık|Büyük\s+Millet)/i.test(after);
    });
    const idxI = matches.findIndex((m) => m[1] === 'I');
    if (idxI !== -1) {
      const seq = [matches[idxI]];
      const order = ['I', 'II', 'III', 'IV', 'V'];
      for (let k = idxI + 1; k < matches.length; k++) {
        if (matches[k][1] === order[seq.length]) seq.push(matches[k]);
      }
      if (seq.length >= 2) {
        const intro = q.slice(0, seq[0].index).trim().replace(/[•·]+$/, '').trim();
        const items = [];
        for (let i = 0; i < seq.length - 1; i++) {
          const start = seq[i].index + seq[i][0].length;
          const end = seq[i + 1].index;
          items.push({ label: `${seq[i][1]}.`, text: q.slice(start, end).trim().replace(/[•·]+$/, '').trim() });
        }
        const last = seq[seq.length - 1];
        const split = splitLastPremiseAndStem(q.slice(last.index + last[0].length).trim());
        if (split) {
          items.push({ label: `${last[1]}.`, text: split.prem });
          let stem = split.stem;
          if (/^[a-zçğıöşü]/.test(stem)) stem = stem.charAt(0).toLocaleUpperCase('tr-TR') + stem.slice(1);
          return { intro, items, stem };
        }
      }
    }
  }

  const bulletCount = (q.match(/•/g) || []).length;
  if (bulletCount >= 2) {
    const parts = q.split(/\s*•\s*/);
    const intro = parts[0].trim();
    const bulletBodies = parts.slice(1).map((s) => s.trim()).filter(Boolean);
    if (bulletBodies.length >= 2) {
      const split = splitLastPremiseAndStem(bulletBodies[bulletBodies.length - 1]);
      if (split) {
        const items = bulletBodies.slice(0, -1).map((b) => ({ label: '•', text: b }));
        items.push({ label: '•', text: split.prem });
        let stem = split.stem;
        if (/^[a-zçğıöşü]/.test(stem)) stem = stem.charAt(0).toLocaleUpperCase('tr-TR') + stem.slice(1);
        return { intro, items, stem };
      }
    }
  }
  return null;
}

function buildPremiseMessageHtml(idx, total, parsed) {
  const lines = [`📌 <b>Soru ${idx}/${total}</b>`];
  if (parsed.intro) {
    lines.push(escapeHtml(parsed.intro));
  }
  lines.push('');
  for (const it of parsed.items) {
    lines.push(`<b>${escapeHtml(it.label)}</b> ${escapeHtml(it.text)}`);
  }
  return lines.join('\n');
}

const MOTIVATIONS = {
  morning: [
    '☀️ Günaydın değerli öğretmen arkadaşlarım!\n\nYeni bir gün, hedefinize bir adım daha yaklaşmak için yeni bir fırsat. Bugün çözeceğiniz 10 nitelikli soru bile sınav gününde büyük fark yaratır. Zihniniz açık, dersleriniz bereketli olsun! 🌱📚\n\n🌐 https://ekysrota.web.app',
    '☕ Günaydın kıymetli hocalarım!\n\nOkul telaşının arasında kendi hedefinizi de ihmal etmeyin; günde 15 dakika düzenli tekrar sizi rakiplerinizin önüne taşır. Güzel ve verimli bir gün dilerim! 🎯📖\n\n🌐 https://ekysrota.web.app'
  ],
  noon: [
    '🏆 Öğle Arası Başarı Hatırlatması:\n\nEKYS\'yi kazananlar her şeyi bir günde bitirenler değil, vazgeçmeden her gün bir tuğla koyanlardır. Kendinize güvenin; yöneticilik koltuğu planlı çalışanındır! 🚀\n\n📲 @ekysrota | 🌐 https://ekysrota.web.app',
    '🎯 Başarı Notu:\n\nZorlandığınız her mevzuat maddesi, sınavda başkalarının yapamayacağı +1 net demektir. Bugün zayıf olduğunuz tek bir konudan 1 mini test çözerek farkı açın! 💡🔥\n\n📲 @ekysrota | 🌐 https://ekysrota.web.app'
  ],
  evening: [
    '📚 Akşam Çalışma Vakti!\n\nOkul ve günün yorgunluğu bitmiş olabilir; şimdi 20–30 dakikalık odaklı bir tekrar zamanı. Kısa bir kahve eşliğinde 1 mini deneme çözmeye ne dersiniz? 💪☕\n\n🌐 https://ekysrota.web.app',
    '⏱️ Çalışma Motivasyonu:\n\n"Bugün 15 dakika çalışsam ne olur ki?" demeyin; haftada 7 gün 15 dakika, ayda yüzlerce soru demektir. Haydi masaya, akşam turlarımız da burada! 🔥📖\n\n🌐 https://ekysrota.web.app'
  ],
  support: [
    '🔥 20:00\'de Akşam Canlı Test Maratonumuz Başlıyor! ({count}/50)\n\nEKYS 2027 günlük çıkmış sorular, hap bilgiler, infografikler ve 7/24 AI asistan kanalı — 50 kişide ücretsiz Tek Sayfalık 5018 Sayılı Kanun Özet PDF hediye! (Sadece {rem} kişi kaldı 🎁)\n\n👇 20:00 • 20:20 • 20:40 • 21:00 canlı turlarından önce 1 meslektaşınıza tek tıkla gönderip gruba katılabilirsiniz:\n🏆 https://t.me/ekysrota_sohbet | 📲 @ekysrota'
  ],
  night: [
    '🌙 Bugün gerçekten güzel iş çıkardık!\n\nGün boyu çözdüğünüz her soru, okuduğunuz her madde 21 Şubat 2027 hedefinize atılmış sağlam bir adımdı. Şimdi zihni dinlendirme vakti. Yarın yeni turlarda görüşmek üzere herkese iyi geceler değerli hocalarım! ✨😴\n\n🎁 20 Soruluk Ücretsiz Deneme: https://ekysrota.web.app',
    '✨ Günü Kapatırken:\n\nBugün elinizden gelenin en iyisini yaptınız. Öğrenme uyurken pekişir; telefonları bırakıp güzelce dinlenin. Yarın sabah yeni enerji ve yeni sorularla görüşmek üzere, iyi geceler! 🌙📘\n\n🎁 20 Soruluk Ücretsiz Deneme: https://ekysrota.web.app',
    '📘 Harika bir akşam maratonunu geride bıraktık!\n\nBugün kaç doğru yaptığınızdan daha önemlisi, masaya oturup istikrarı korumanız. Yarın kaldığımız yerden devam! Huzurlu ve dinlendirici bir gece dilerim. 🌙⭐\n\n🌐 https://ekysrota.web.app',
    '🌿 Günün emeğine sağlık kıymetli hocalarım!\n\nKüçük ama düzenli tekrarlar sınav gününde büyük fark yaratır. Bugünkü yanlışlarınıza yarın kısa bir göz atıp dinlenmeye geçebilirsiniz. İyi geceler! 😴✨\n\n🌐 https://ekysrota.web.app',
    '🎯 Bir günü daha hedefe bir adım daha yaklaşarak tamamladık!\n\nOkul ve hayat koşturmacası içinde kendi kariyerinize ayırdığınız bu zaman çok kıymetli. Yarın yeni sorularla buradayız, iyi geceler! 🌙📚\n\n🌐 https://ekysrota.web.app',
    '💫 İstikrar, başarının en sessiz ama en güçlü anahtarıdır.\n\nBugün çözdüğünüz her soru zihninizde kalıcı bir iz bıraktı. Güzel bir uykuyla bilgileri pekiştirin, yarın görüşmek üzere iyi geceler! 🌙✨\n\n🌐 https://ekysrota.web.app',
    '☕ Ekranları kapatıp dinlenme vakti!\n\nSınav maratonu kısa bir koşu değil; tempoyu koruyan ve dinlenmesini bilen kazanır. Yarın taze zihinle yeni sorularda buluşalım. İyi geceler hocalarım! 🌙⭐\n\n🌐 https://ekysrota.web.app',
    '🏆 Bugünün kazananı, vazgeçmeden çalışan herkestir!\n\nLiderlik tablosunda adınız olsa da olmasa da bugün öğrendiğiniz her yeni bilgi size sınavda +1 net olarak dönecek. İyi geceler, tatlı rüyalar! 😴📘\n\n🌐 https://ekysrota.web.app',
    '🌟 Güzel bir çalışma gününün sonuna geldik!\n\nBazen 10 soru, bazen 40 soru... Önemli olan zinciri kırmamak. Bugün zincir kırılmadı! Yarın yine buradayız, huzurlu geceler dilerim. 🌙✨\n\n🌐 https://ekysrota.web.app',
    '📖 İyi geceler değerli öğretmen arkadaşlarım!\n\n21 Şubat 2027\'ye giden bu yolda her akşam birlikte ilerlemek büyük güç. Şimdi dinlenme ve enerji toplama zamanı; yarın yeni içeriklerle görüşürüz! 🌙🚀\n\n🌐 https://ekysrota.web.app'
  ]
};

const INFOGRAPHIC_CAPTIONS = {
  '01_657_disiplin_tablosu.png': '⚖️ <b>657 DMK Disiplin Cezaları & İtiraz Süreleri (Tek Bakışta Tablo)</b>',
  '02_657_derece_kademe.png': '📊 <b>657 DMK Derece & Kademe Giriş Tablosu (Tek Bakışta Özet)</b>',
  '03_4688_sendikalar_ozet.png': '🤝 <b>4688 Sayılı Kamu Görevlileri Sendikaları Kanunu Özeti</b>',
  '04_anayasa_yargi_ozet.png': '🏛️ <b>1982 Anayasası — Yargı Organları Özet Tablosu</b>',
  '05_anayasa_idare_ozet.png': '📜 <b>1982 Anayasası — İdare & Temel İlkeler Özeti</b>',
  '06_yonetim_kuramlari_ozet.png': '🧠 <b>Eğitim Yönetimi Kuramları — Tek Bakışta Karşılaştırma</b>',
  '07_5018_cetveller_ozet.png': '💰 <b>5018 Sayılı Kanun — I–IV Sayılı Cetveller, Bütçe &amp; Mali Aktörler Özeti</b>',
  '08_yeterlilik_alanlari_ozet.png': '🎯 <b>Eğitim Yöneticilerinin Yeterlilik Alanları — Johari, Liderlik &amp; Güç Kaynakları Özeti</b>',
  '09_insan_kaynaklari_ozet.png': '👥 <b>Eğitimde İnsan Kaynakları Yönetimi — İKY, Çatışma, İş Tasarımı, Bütçe &amp; OAB Özeti</b>',
  '10_anayasa_temel_haklar_ozet.png': '⚖️ <b>1982 Anayasası — Temel Hak ve Ödevler (Çekirdek Haklar &amp; ÇEVO) Özeti</b>',
  '11_ataturk_okudugu_okullar.png': '🇹🇷 <b>Mustafa Kemal Atatürk\'ün Okuduğu Okullar — Sırasıyla 7 Okul &amp; Sınav Tuzakları</b>',
  '12_balkan_ww1_6_altin_kodlama.png': '🔥 <b>Balkan Savaşları &amp; I. Dünya Savaşı — 6 Altın Kodlama (KASABAYA • BADEM • SAKARYA • YGS • GRAM • ÇIKIŞ)</b>',
};

const TG_CAROUSELS = [
  { id: 'c01', title: '🔥 <b>657 DMK Disiplin: Sınavda En Çok Çıkan 2 Tuzak!</b> (Sağa Kaydır →)' },
  { id: 'c02', title: '🤝 <b>4688 Sendikalar Kanunu: Unutulan 2 Kritik Sayı!</b> (Sağa Kaydır →)' },
  { id: 'c03', title: '📚 <b>657 DMK: Adaylık ve İlave Derece Tuzakları!</b> (Sağa Kaydır →)' },
  { id: 'c04', title: '🏛️ <b>1982 Anayasası: AYM &amp; HSK\'da 2 Banko Tuzak!</b> (Sağa Kaydır →)' },
  { id: 'c05', title: '⚖️ <b>Temel Haklar: Savaşta Bile Dokunulamayan Haklar &amp; ÇEVO!</b> (Sağa Kaydır →)' },
  { id: 'c06', title: '💰 <b>5018 Sayılı Kanun: Cetvel ve Bütçe 2 Altın Soru!</b> (Sağa Kaydır →)' },
  { id: 'c07', title: '⚖️ <b>1 Sayılı CBK: 2025 Güncel 2 Sınav Tuzağı!</b> (Sağa Kaydır →)' },
  { id: 'c08', title: '🏛️ <b>1 Sayılı CBK: Birim Ayrım Tuzakları (Memleket vs. Hükümet)!</b> (Sağa Kaydır →)' },
  { id: 'c09', title: '📚 <b>Türkiye Yüzyılı Maarif Modeli: Programın 4 Öğesi!</b> (Sağa Kaydır →)' },
  { id: 'c10', title: '🎯 <b>Posner\'ın 5 Program Türü: Ekstra vs. Örtük Program!</b> (Sağa Kaydır →)' },
  { id: 'c11', title: '📐 <b>İçerik Düzenleme: Piramitsel vs. Çekirdek!</b> (Sağa Kaydır →)' },
  { id: 'c12', title: '🧠 <b>Eğitim Türleri &amp; İhtiyaç Belirleme: Delphi vs. Progel!</b> (Sağa Kaydır →)' },
  { id: 'c13', title: '🇹🇷 <b>Atatürk\'ün 7 Okulu: 1897 Dömeke &amp; İlk Görev Tuzağı!</b> (Sağa Kaydır →)' },
  { id: 'c14', title: '🔥 <b>Balkan Savaşları: Arnavutluk &amp; YGS (Atina Antlaşması)!</b> (Sağa Kaydır →)' },
  { id: 'c15', title: '⚔️ <b>I. Dünya Savaşı: Cepheler &amp; ÇIKIŞ Kodlaması!</b> (Sağa Kaydır →)' },
  { id: 'c16', title: '🗺️ <b>Türkiye Coğrafi Konumu: Enlem &amp; Boylam 2 Altın Tuzak!</b> (Sağa Kaydır →)' },
  { id: 'c17', title: '🚂 <b>Türkiye Sınır Kapıları: Demir Yolu Olanlar (ÇIN Şifresi)!</b> (Sağa Kaydır →)' },
  { id: 'c18', title: '🌊 <b>Akarsular &amp; Göller: Aras-Kura &amp; Menderes Tuzağı!</b> (Sağa Kaydır →)' }
];

const TG_PDF_SUMMARIES = [
  { file: '01_657_DMK_Ozet.pdf', title: '📘 <b>657 Sayılı Devlet Memurları Kanunu — Tek Bakışta Renkli Özet PDF</b>' },
  { file: '02_4688_Sendikalar_Ozet.pdf', title: '🤝 <b>4688 Sayılı Kamu Görevlileri Sendikaları Kanunu — Renkli Özet PDF</b>' },
  { file: '03_5018_Mali_Yonetim_Ozet.pdf', title: '💰 <b>5018 Sayılı Kamu Mali Yönetimi Kanunu — Renkli Özet PDF</b>' },
  { file: '04_Anayasa_Yargi_Ozet.pdf', title: '🏛️ <b>1982 Anayasası: Yargı Organları — Renkli Özet PDF</b>' },
  { file: '05_Anayasa_Idare_Ozet.pdf', title: '📜 <b>1982 Anayasası: Türk İdare Sistemi — Renkli Özet PDF</b>' },
  { file: '06_Yonetim_Kuramlari_Ozet.pdf', title: '🧠 <b>Eğitim Yönetimi Kuramları — Renkli Özet PDF</b>' },
  { file: '07_Yeterlilik_Alanlari_Ozet.pdf', title: '🎯 <b>Eğitim Yöneticilerinin Yeterlilik Alanları — Renkli Özet PDF</b>' },
  { file: '08_Insan_Kaynaklari_Ozet.pdf', title: '👥 <b>Eğitimde İnsan Kaynakları Yönetimi — Renkli Özet PDF</b>' }
];

module.exports = async function handler(req, res) {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  const cronKey = process.env.CRON_SECRET || 'ekysrota_2027_cron';
  const providedKey = (req.query && req.query.key) || (req.headers && req.headers['x-cron-key']);

  if (!token) return res.status(500).json({ ok: false, error: 'Missing TELEGRAM_BOT_TOKEN' });
  if (providedKey !== cronKey) return res.status(401).json({ ok: false, error: 'Unauthorized' });

  // Sert Türkiye Saati (UTC+3) kuralı: sadece 10:00 - 22:35 arası paylaşım
  const nowTrt = new Date(Date.now() + 3 * 3600 * 1000);
  const trtMinutes = nowTrt.getUTCHours() * 60 + nowTrt.getUTCMinutes();
  const force = String((req.query && req.query.force) || '') === '1';
  if (!force && (trtMinutes < 10 * 60 || trtMinutes > 22 * 60 + 35)) {
    return res.status(200).json({
      ok: true,
      skipped: 'quiet_hours',
      trtTime: `${String(nowTrt.getUTCHours()).padStart(2, '0')}:${String(nowTrt.getUTCMinutes()).padStart(2, '0')}`
    });
  }

  const channel = '@ekysrota';
  const type = String((req.query && req.query.type) || 'quiz').toLowerCase();
  const topic = String((req.query && req.query.topic) || 'all').toLowerCase();
  const roundNum = parseInt((req.query && req.query.round) || '0', 10);
  const maxCount = type === 'hap' ? 5 : 16;
  const count = Math.min(maxCount, Math.max(1, parseInt((req.query && req.query.count) || (type === 'hap' ? '3' : (roundNum ? '10' : '5')), 10)));

  try {
    if (type === 'promo') {
      const item = String((req.query && req.query.item) || 'kamp67').toLowerCase();
      // Tam minimalist akış: gündüz/akşamüstü ayrı promo afişleri kapalı (kamp67 yalnızca 22:25 final sonuçlarından sonra gönderilir; force=1 manuel test hariç)
      if (!force) {
        return res.status(200).json({ ok: true, type, item, skipped: 'minimalist_promo_moved_to_2225_night' });
      }
      const PROMOS = {
        takvim: {
          file: 'promo_gunluk_takvim.png',
          caption:
            '📅 <b>EKYSrota 2027 — GÜNLÜK YAYIN &amp; CANLI TEST TAKVİMİMİZ</b> 🚀\n\n' +
            'Her gün <b>10:00 – 21:20</b> arası tam otomatik işleyen programımız:\n' +
            '• ☀️ <b>Gündüz:</b> Hap bilgiler, tek bakışta infografikler, 14 sn video sorular ve 10:30 / 15:00 mini testleri\n' +
            '• 🔥 <b>Akşam (20:00 – 21:00):</b> %100 2027 MEB EKYS müfredat oranlı <b>4 Tur × 10 Soru = 40 Soruluk Gerçek Deneme</b>\n' +
            '• 🏆 <b>21:20:</b> Otomatik Liderlik Tablosu &amp; Günün Şampiyonları!',
          kb: {
            inline_keyboard: [
              [{ text: '🏆 Canlı Test Grubuna Katıl (20:00 Başlıyor)', url: 'https://t.me/ekysrota_sohbet' }],
              [
                { text: '🎁 20 Soru Ücretsiz Deneme', url: 'https://ekysrota.web.app' },
                { text: '📢 Soru & PDF Kanalı', url: 'https://t.me/ekysrota' }
              ]
            ]
          }
        },
        kamp67: {
          file: 'promo_67_gun_kamp.png',
          caption:
            '🗓️ <b>67 GÜNDE SIFIRDAN EKYS 2027 ÇALIŞMA KAMPI PROGRAMI!</b> (16 Aralık – 21 Şubat) 🚀\n\n' +
            'Hiç geç kalmadınız! 2027 MEB EKYS müfredat ağırlıklarına göre hazırlanan 20 adımlık gün gün çalışma takvimimiz:\n' +
            '• ⚖️ <b>16 Ara – 2 Oca:</b> Tüm Mevzuat Kanunları\n' +
            '• 📚 <b>3 – 19 Oca:</b> Eğitim Yönetimi, Yeterlilik, İKY, Güvenli Okul &amp; Ölçme\n' +
            '• 🌟 <b>20 – 27 Oca:</b> Türkiye Yüzyılı Maarif Modeli (%30!)\n' +
            '• 🌍 <b>28 Oca – 12 Şub:</b> Tarih, İnkılap, Coğrafya &amp; Yurttaşlık\n' +
            '• 🏆 <b>13 – 20 Şub:</b> 2019–2026 Çıkmış Sınavlar &amp; 80 Soruluk Tam Deneme Kampı',
          kb: {
            inline_keyboard: [
              [{ text: '🏆 Canlı Test Grubuna Katıl (Her Akşam 20:00)', url: 'https://t.me/ekysrota_sohbet' }],
              [{ text: '🎁 3.413+ Soruluk EKYSrota Web', url: 'https://ekysrota.web.app' }]
            ]
          }
        },
        pro299: {
          file: 'promo_299_pro.png',
          caption:
            '👑 <b>EKYSrota 2027 PRO — İLK 30 KURUCU ÜYE FIRSATI!</b> 🔥\n\n' +
            'Aramıza ilk katılan öğretmenlerimize özel:\n' +
            '• <b>İlk 30 Üye:</b> <s>599 TL</s> yerine sadece <b>299 TL</b> <i>(aylık değil, 21 Şubat 2027 sınavına kadar tek seferlik!)</i>\n' +
            '• <b>30. üyeden sonra:</b> Standart <b>599 TL</b> tarifesine geçilecektir.\n\n' +
            '✅ 3.373+ güncel EKYS sorusu + 2019–2026 çıkmış sınavlar + 4 parçalı detaylı çözümler\n' +
            '🎁 Önce aşağıdan <b>20 soruluk ücretsiz denemeyi</b> çözün, beğenirseniz ilk 30 kontenjanından yerinizi ayırtın 👇',
          kb: {
            inline_keyboard: [
              [{ text: '🎁 20 Soru Ücretsiz Deneme', url: 'https://ekysrota.web.app' }],
              [{ text: '👑 İlk 30 Kontenjan (299 TL) İçin Yaz', url: 'https://t.me/ekysrotadestek' }],
              [{ text: '🏆 Akşam Canlı Test Grubuna Katıl', url: 'https://t.me/ekysrota_sohbet' }]
            ]
          }
        }
      };
      const cfg = PROMOS[item] || PROMOS.takvim;
      const imgPath = path.join(process.cwd(), '.github', 'infographics', cfg.file);
      if (!fs.existsSync(imgPath)) return res.status(404).json({ ok: false, error: `Missing ${cfg.file}` });
      const buf = fs.readFileSync(imgPath);
      const targets = [channel, '@ekysrota_sohbet'];
      const results = [];
      for (const targetChat of targets) {
        const form = new FormData();
        form.append('chat_id', targetChat);
        form.append('photo', new Blob([buf], { type: 'image/png' }), cfg.file);
        form.append('caption', cfg.caption);
        form.append('parse_mode', 'HTML');
        form.append('disable_notification', 'true');
        form.append('reply_markup', JSON.stringify(cfg.kb));
        const tgRes = await fetch(`https://api.telegram.org/bot${token}/sendPhoto`, { method: 'POST', body: form });
        const tgData = await tgRes.json();
        results.push({ chat: targetChat, ok: tgData.ok, mid: tgData.result && tgData.result.message_id });
        await sleep(300);
      }
      return res.status(200).json({ ok: true, type, item, results });
    }

    if (type === 'carousel' || (type === 'infographic' && !req.query.idx && [1, 3, 5].includes(new Date(Date.now() + 3 * 3600 * 1000).getUTCDay()))) {
      const dayIdx = Math.floor(Date.now() / 86400000);
      const manualIdx = parseInt((req.query && req.query.idx) || '0', 10);
      const car = manualIdx >= 1 && manualIdx <= TG_CAROUSELS.length
        ? TG_CAROUSELS[manualIdx - 1]
        : TG_CAROUSELS[dayIdx % TG_CAROUSELS.length];
      const media = [1, 2, 3, 4, 5, 6].map((n) => {
        const entry = {
          type: 'photo',
          media: `https://ekysrota.web.app/carousels/${car.id}/s${n}.jpg`
        };
        if (n === 1) {
          entry.caption = `${car.title}\n\n2 soruda kendini test et, kaç doğru yaptığını gruba yaz!\n💾 Kaydedip öğretmen arkadaşlarınla paylaşabilirsin.\n📲 @ekysrota | 🌐 https://ekysrota.web.app`;
          entry.parse_mode = 'HTML';
        }
        return entry;
      });
      const tgData = await tgCall(token, 'sendMediaGroup', { chat_id: channel, media });
      return res.status(200).json({ ok: true, type: 'carousel', id: car.id, count: Array.isArray(tgData) ? tgData.length : 6 });
    }

    if (type === 'pdf' || (type === 'infographic' && !req.query.idx && new Date(Date.now() + 3 * 3600 * 1000).getUTCDay() === 0)) {
      const weekIdx = Math.floor(Date.now() / (7 * 86400000));
      const manualIdx = parseInt((req.query && req.query.idx) || '0', 10);
      const pdf = manualIdx >= 1 && manualIdx <= TG_PDF_SUMMARIES.length
        ? TG_PDF_SUMMARIES[manualIdx - 1]
        : TG_PDF_SUMMARIES[weekIdx % TG_PDF_SUMMARIES.length];
      const pdfUrl = `https://ekysrota.web.app/pdfs/${pdf.file}`;
      const caption = `${pdf.title}\n\n🎁 Haftanın ücretsiz A4 yazdırılabilir özet PDF hediyesi! Sınava hazırlanan öğretmen arkadaşlarına iletebilirsin.\n📲 @ekysrota | 🌐 https://ekysrota.web.app`;
      const tgRes = await fetch(`https://api.telegram.org/bot${token}/sendDocument`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chat_id: channel,
          document: pdfUrl,
          caption,
          parse_mode: 'HTML',
          reply_markup: buttons()
        })
      });
      const tgData = await tgRes.json();
      if (!tgData.ok) throw new Error(`TG sendDocument failed: ${JSON.stringify(tgData)}`);
      return res.status(200).json({ ok: true, type: 'pdf', file: pdf.file });
    }

    if (type === 'infographic') {
      const infoDir = path.join(process.cwd(), '.github', 'infographics');
      const files = fs.readdirSync(infoDir).filter((f) => f.endsWith('.png') && /^\d{2}_/.test(f)).sort();
      if (!files.length) return res.status(404).json({ ok: false, error: 'No infographic PNGs found' });
      const dayIdx = Math.floor(Date.now() / 86400000);
      const chosenFile = files[dayIdx % files.length];
      const buf = fs.readFileSync(path.join(infoDir, chosenFile));
      const title = INFOGRAPHIC_CAPTIONS[chosenFile] || '📌 <b>Tek Bakışta EKYS 2027 İnfografik</b>';
      const caption = `${title}\n\n💾 Kaydedip öğretmen arkadaşlarınızla paylaşabilirsiniz!\n📲 @ekysrota | 🌐 https://ekysrota.web.app`;
      const form = new FormData();
      form.append('chat_id', channel);
      form.append('photo', new Blob([buf], { type: 'image/png' }), chosenFile);
      form.append('caption', caption);
      form.append('parse_mode', 'HTML');
      form.append('reply_markup', JSON.stringify(buttons()));
      const tgRes = await fetch(`https://api.telegram.org/bot${token}/sendPhoto`, { method: 'POST', body: form });
      const tgData = await tgRes.json();
      if (!tgData.ok) throw new Error(`TG sendPhoto failed: ${JSON.stringify(tgData)}`);
      return res.status(200).json({ ok: true, type, file: chosenFile });
    }

    if (type === 'reel') {
      const reelDir = path.join(process.cwd(), 'api', 'reels');
      const files = fs.readdirSync(reelDir).filter((f) => f.endsWith('.mp4')).sort();
      if (!files.length) return res.status(404).json({ ok: false, error: 'No reel MP4s found' });
      const dayIdx = Math.floor(Date.now() / 86400000);
      const chosenFile = files[dayIdx % files.length];
      const buf = fs.readFileSync(path.join(reelDir, chosenFile));
      const caption = '🎬 <b>Günün Sesli EKYS 2027 Video Sorusu!</b>\n\n⏱️ Süre bitmeden tahminini yap, cevabı videonun sonunda gör!\n📲 @ekysrota | 🌐 https://ekysrota.web.app';
      const form = new FormData();
      form.append('chat_id', channel);
      form.append('video', new Blob([buf], { type: 'video/mp4' }), chosenFile);
      form.append('caption', caption);
      form.append('parse_mode', 'HTML');
      form.append('supports_streaming', 'true');
      form.append('reply_markup', JSON.stringify(buttons()));
      const tgRes = await fetch(`https://api.telegram.org/bot${token}/sendVideo`, { method: 'POST', body: form });
      const tgData = await tgRes.json();
      if (!tgData.ok) throw new Error(`TG sendVideo failed: ${JSON.stringify(tgData)}`);
      return res.status(200).json({ ok: true, type, file: chosenFile });
    }

    if (type === 'leaderboard') {
      const group = '@ekysrota_sohbet';
      const lbMsg = await buildLeaderboardMessage(todayTrtKey(), 'GÜNÜN CANLI TEST LİDERLİK TABLOSU');
      if (!lbMsg) {
        return res.status(200).json({ ok: true, type, skipped: 'no_answers_today' });
      }
      await tgCall(token, 'sendMessage', {
        chat_id: group,
        text: lbMsg,
        parse_mode: 'HTML',
        disable_web_page_preview: true,
        reply_markup: buttons()
      });
      return res.status(200).json({ ok: true, type, sent: true });
    }

    if (type === 'motivation') {
      const slot = String((req.query && req.query.slot) || 'noon').toLowerCase();
      // Tam minimalist akış: 20:15 akşam afişi/duyurusu kapalı (force=1 manuel test hariç)
      if (slot === 'support' && !force) {
        return res.status(200).json({ ok: true, type, slot, skipped: 'minimalist_no_support_poster' });
      }
      const subs = await tgCall(token, 'getChatMemberCount', { chat_id: channel });
      if (slot === 'support') {
        const posterPath = path.join(process.cwd(), '.github', 'infographics', 'aksam_40_soru_deneme.png');
        const rem = Math.max(0, 50 - subs);
        const targetLine = rem > 0
          ? `\n🎁 <b>50 Abone Hedefi ({count}/50 — {rem} kişi kaldı):</b> 5018 Sayılı Kanun Özet PDF hediye!`
          : '';
        const caption = (
          '🎯 <b>HER AKŞAM 20:00\'DE GERÇEK EKYS 2027 ORANLI 40 SORULUK CANLI DENEME!</b> 🔥\n\n' +
          'Rastgele veya tek kanuna sıkışmış testler değil; <b>2027 MEB EKYS müfredat oranlarına %100 birebir sadık</b> 4 tur × 10 soru = <b>40 soruluk tam deneme temposu</b>:\n' +
          '• 🌍 Genel Kültür: <b>8 soru (%20)</b> (Tarih, Coğrafya, Yurttaşlık)\n' +
          '• 🇹🇷 İnkılap Tarihi: <b>6 soru (%15)</b>\n' +
          '• 🌟 Maarif Modeli: <b>12 soru (%30)</b>\n' +
          '• 📚 Eğitim Bilimleri: <b>6 soru (%15)</b>\n' +
          '• ⚖️ Mevzuat: <b>8 soru (%20)</b> (Anayasa, 657, 5018, 4688, ÖMK...)\n\n' +
          '⏱️ <b>Turlar:</b> 20:00 • 20:20 • 20:40 • 21:00 | 🏆 <b>21:20:</b> 40 soru liderlik tablosu!' +
          targetLine.replace(/\{count\}/g, String(subs)).replace(/\{rem\}/g, String(rem))
        );
        const shareUrl = 'https://t.me/share/url?url=' +
          encodeURIComponent('https://t.me/ekysrota_sohbet') +
          '&text=' +
          encodeURIComponent('Her akşam 20:00\'de %100 2027 EKYS müfredat oranlı 40 soruluk canlı deneme ve otomatik liderlik tablosu! Katıl:');
        const kb = {
          inline_keyboard: [
            [{ text: '🏆 Canlı Test Grubuna Katıl (20:00 Başlıyor!)', url: 'https://t.me/ekysrota_sohbet' }],
            [{ text: '📤 Meslektaşına Gönder (Tek Tık)', url: shareUrl }],
            [{ text: '🎁 20 Soru Ücretsiz Deneme', url: 'https://ekysrota.web.app' }]
          ]
        };
        if (fs.existsSync(posterPath)) {
          const buf = fs.readFileSync(posterPath);
          const form = new FormData();
          form.append('chat_id', channel);
          form.append('photo', new Blob([buf], { type: 'image/png' }), 'aksam_40_soru_deneme.png');
          form.append('caption', caption);
          form.append('parse_mode', 'HTML');
          form.append('reply_markup', JSON.stringify(kb));
          const tgRes = await fetch(`https://api.telegram.org/bot${token}/sendPhoto`, { method: 'POST', body: form });
          const tgData = await tgRes.json();
          if (!tgData.ok) throw new Error(`TG sendPhoto support failed: ${JSON.stringify(tgData)}`);
          return res.status(200).json({ ok: true, type, slot, subs, photo: true });
        }
      }
      const variants = MOTIVATIONS[slot] || MOTIVATIONS.noon;
      const dayIdx = Math.floor(Date.now() / 86400000);
      const text = variants[dayIdx % variants.length]
        .replace(/\{count\}/g, String(subs))
        .replace(/\{rem\}/g, String(Math.max(1, 50 - subs)));
      await tgCall(token, 'sendMessage', {
        chat_id: channel,
        text,
        disable_web_page_preview: true,
        ...(slot === 'support' ? { reply_markup: shareButtons() } : (slot === 'night' ? { reply_markup: buttons() } : {}))
      });
      // 22:25 kapanışında (night) önce 4. tur + günün final liderlik tablosu, hemen ardından sessiz 67 Günlük Kamp infografiği
      let leaderboardSent = false;
      let kamp67Sent = false;
      if (slot === 'night') {
        try {
          const lbMsg = await buildRoundAndOverallMessage(todayTrtKey(), 4, 0, 10);
          if (lbMsg) {
            await tgCall(token, 'sendMessage', {
              chat_id: '@ekysrota_sohbet',
              text: lbMsg,
              parse_mode: 'HTML',
              disable_web_page_preview: true,
              reply_markup: buttons()
            });
            leaderboardSent = true;
          }
        } catch (lbErr) {
          console.error('Night leaderboard error:', lbErr);
          try {
            const ownerId = process.env.OWNER_CHAT_ID || '1127831335';
            await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                chat_id: ownerId,
                text: `⚠️ EKYSrota 21:20 Final Liderlik Tablosu Hatası:\n${String(lbErr.message || lbErr).slice(0, 350)}`
              })
            });
          } catch (_) {}
        }
        // Pazar akşamı kapanışında (21:20) otomatik Haftanın Şampiyonları tablosu (27.12.2026 manuel gönderildiği için hariç)
        if (nowTrt.getUTCDay() === 0 && todayTrtKey() !== '2026-12-27') {
          try {
            const weeklyMsg = await buildWeeklyLeaderboardMessage();
            if (weeklyMsg) {
              await sleep(1200);
              await tgCall(token, 'sendMessage', {
                chat_id: '@ekysrota_sohbet',
                text: weeklyMsg,
                parse_mode: 'HTML',
                disable_web_page_preview: true,
                reply_markup: buttons()
              });
            }
          } catch (wErr) {
            console.error('Weekly leaderboard error:', wErr);
          }
        }
        // 50 Üye Hedefi otomatik kontrolü (ulaşıldığı an 5'li PDF paketi tek seferlik otomatik paylaşılır)
        await checkGroup50Milestone(token);
        // 21:20 kapanışında gün boyunca gruba atılan quiz mesajlarını otomatik temizle (liderlik tablosu & duyurular kalır)
        let deletedQuizMsgs = 0;
        try {
          const delIds = await popQuizMsgIds(todayTrtKey());
          for (let i = 0; i < delIds.length; i += 8) {
            const batch = delIds.slice(i, i + 8);
            const results = await Promise.allSettled(
              batch.map((mid) => tgCall(token, 'deleteMessage', { chat_id: '@ekysrota_sohbet', message_id: mid }, 1))
            );
            deletedQuizMsgs += results.filter((r) => r.status === 'fulfilled').length;
            if (i + 8 < delIds.length) await sleep(120);
          }
        } catch (delErr) {
          console.error('Quiz auto-delete error:', delErr);
        }
        // 67 Günlük Kamp afişi artık kanal/grupta sabitli (pin); her gece tekrar gönderilmez.
        return res.status(200).json({ ok: true, type, slot, subs, leaderboardSent, kamp67Sent, deletedQuizMsgs });
      }
      return res.status(200).json({ ok: true, type, slot, subs, leaderboardSent, kamp67Sent });
    }

    const pool = getPool();
    if (type === 'hap') {
      const dayIdx = Math.floor(Date.now() / 86400000);
      const validCats = ['mevzuat', 'egitim', 'gk'];
      const useSifreCard = !validCats.includes(topic) && (dayIdx % 2 === 0);
      let cardFile, cardUrl, caption, catKey;
      if (useSifreCard) {
        const sNum = String((Math.floor(dayIdx / 2) % 30) + 1).padStart(2, '0');
        catKey = 'sifre';
        cardFile = `card_${sNum}.jpg`;
        cardUrl = `https://ekysrota.web.app/stories/${cardFile}`;
        caption = `⚡ <b>EKYS 2027 GÜNÜN SINAV ŞİFRESİ (${sNum}/30)</b>\n\n💾 Kaydedip öğretmen arkadaşlarınızla paylaşabilirsiniz!\n📸 Instagram: @ekysrota | 📲 @ekysrota | 🌐 https://ekysrota.web.app`;
      } else {
        catKey = validCats.includes(topic) ? topic : validCats[dayIdx % validCats.length];
        const cardNum = String((validCats.includes(topic) ? (dayIdx % 10) : (Math.floor(dayIdx / 3) % 10)) + 1).padStart(2, '0');
        cardFile = `hap_${catKey}_${cardNum}.jpg`;
        cardUrl = `https://ekysrota.web.app/hap_cards/${cardFile}`;
        const titles = {
          mevzuat: 'Mevzuat — Günün 3 Altın Sınav Tuzağı',
          egitim: 'Eğitim & Maarif — Günün 3 Altın Hap Notu',
          gk: 'Tarih & Coğrafya — Günün 3 Altın Genel Kültür Notu',
          all: 'Altın Sınav Tuzakları (Karma)'
        };
        caption = `💊 <b>EKYS 2027 HAP BİLGİ KARTI #${cardNum}</b>\n📌 ${titles[catKey] || titles.all}\n\n💾 Kaydedip öğretmen arkadaşlarınızla paylaşabilirsiniz!\n📸 Instagram: @ekysrota | 📲 @ekysrota | 🌐 https://ekysrota.web.app`;
      }
      try {
        await tgCall(token, 'sendPhoto', {
          chat_id: channel,
          photo: cardUrl,
          caption,
          parse_mode: 'HTML',
          reply_markup: buttons()
        });
        return res.status(200).json({ ok: true, type, topic: catKey, card: cardFile, photo: true });
      } catch (photoErr) {
        console.error('Hap card photo fallback:', photoErr);
        const filtered = topic === 'all' ? pool.haps : pool.haps.filter((h) => h.t && h.t.includes(topic));
        const chosen = sampleUnique(filtered.length ? filtered : pool.haps, count);
        const icons = ['1️⃣', '2️⃣', '3️⃣', '4️⃣', '5️⃣'];
        const lines = [`💊 <b>EKYS 2027 HAP BİLGİLER — ${titles[topic] || titles.all}</b>\n`];
        chosen.forEach((it, i) => lines.push(`${icons[i] || `${i + 1})`} <b>${it.l}:</b> ${it.b}\n`));
        await tgCall(token, 'sendMessage', {
          chat_id: channel,
          text: lines.join('\n'),
          parse_mode: 'HTML',
          disable_web_page_preview: true,
          reply_markup: buttons()
        });
        return res.status(200).json({ ok: true, type, topic, sent: chosen.length, fallback: true });
      }
    }

    // Default: quiz -> doğrudan @ekysrota_sohbet canlı test grubuna (is_anonymous: false, isimli!) + kanala "Grupta Cevapla" duyurusu
    // Siyah zeminli PNG (item.img) ve grafik/tablo/şekil soruları hariç; sadece temiz metin + Coğrafya haritaları kullanılır
    const group = '@ekysrota_sohbet';
    const cleanQuizzes = pool.quizzes.filter((q) => {
      if (!q || !q.q || q.img) return false;
      if (/grafik|tablo|şekil|diyagram|pasta|sütun|histogram|piramit/i.test(q.q)) return false;
      if (q.mapImg && /grafik|tablo|chart|table|sekil/i.test(String(q.mapImg))) return false;
      return true;
    });
    const ROUND_PLANS = {
      1: {
        title: '1. Tur (10 Soru): Genel Kültür (8) + İnkılap Tarihi (2)',
        mix: [['gk_tarih', 3], ['gk_cografya', 3], ['gk_yurttaslik', 2], ['inkilap', 2]]
      },
      2: {
        title: '2. Tur (10 Soru): İnkılap Tarihi (4) + Maarif Modeli (6)',
        mix: [['inkilap', 4], ['maarif', 6]]
      },
      3: {
        title: '3. Tur (10 Soru): Maarif Modeli (6) + Eğitim Bilimleri (4)',
        mix: [['maarif', 6], ['egitim_only', 4]]
      },
      4: {
        title: '4. Tur Final (10 Soru): Eğitim Bilimleri (2) + Mevzuat (8)',
        mix: [['egitim_only', 2], ['mevzuat', 8]]
      }
    };

    let chosen = [];
    let qTitle = '';
    const askedSet = await loadAskedSet();
    const pickWithoutRepeat = (candidates, n, usedSet) => {
      const poolSub = candidates.filter((q) => !usedSet.has(q.q));
      const fresh = poolSub.filter((q) => !askedSet.has(hashQuestion(q.q)));
      if (fresh.length >= n) {
        return sampleUnique(fresh, n);
      }
      // Kategori tamamen tükendiyse: kalan taze soruları al, bu kategorinin hafızasını sıfırla ve eksiği tamamla
      const out = sampleUnique(fresh, fresh.length);
      const outSet = new Set(out.map((x) => x.q));
      poolSub.forEach((q) => askedSet.delete(hashQuestion(q.q)));
      const refill = sampleUnique(poolSub.filter((q) => !outSet.has(q.q)), Math.max(0, n - out.length));
      return out.concat(refill);
    };

    if (roundNum >= 1 && roundNum <= 4 && ROUND_PLANS[roundNum]) {
      const plan = ROUND_PLANS[roundNum];
      qTitle = plan.title;
      const usedSet = new Set();
      for (const [tag, n] of plan.mix) {
        const sub = cleanQuizzes.filter((q) => q.t && q.t.includes(tag) && !usedSet.has(q.q));
        const picked = pickWithoutRepeat(sub.length ? sub : cleanQuizzes, n, usedSet);
        picked.forEach((p) => { usedSet.add(p.q); chosen.push(p); });
      }
    } else {
      // 67 Günlük EKYS 2027 Kamp Takvimi (16 Aralık 2026 – 21 Şubat 2027): Gündüz 10:30 ve 15:00 turları 10'ar soru (2×10=20)
      const campDate = todayTrtKey();
      const getCampPhase = (d) => {
        if (d >= '2026-12-16' && d <= '2027-01-02') {
          return { tags: ['mevzuat'], title: '🗓️ 67 Günlük Kamp — Mevzuat Kanunları (10 Soru)' };
        }
        if (d >= '2027-01-03' && d <= '2027-01-19') {
          return { tags: ['egitim_only'], title: '🗓️ 67 Günlük Kamp — Eğitim Bilimleri (10 Soru)' };
        }
        if (d >= '2027-01-20' && d <= '2027-01-27') {
          return { tags: ['maarif'], title: '🗓️ 67 Günlük Kamp — Türkiye Yüzyılı Maarif Modeli (10 Soru)' };
        }
        if (d >= '2027-01-28' && d <= '2027-02-12') {
          return { tags: ['gk', 'inkilap'], title: '🗓️ 67 Günlük Kamp — Genel Kültür & İnkılap Tarihi (10 Soru)' };
        }
        if (d >= '2027-02-13' && d <= '2027-02-21') {
          return { tags: ['cikmis'], title: '🗓️ 67 Günlük Kamp — 2019–2026 Çıkmış Sınavlar (10 Soru)' };
        }
        return null;
      };
      const campPhase = getCampPhase(campDate);
      const dayCount = Math.min(maxCount, Math.max(count, 10));
      if (campPhase) {
        const filtered = cleanQuizzes.filter((q) => q.t && campPhase.tags.some((t) => q.t.includes(t)));
        chosen = pickWithoutRepeat(filtered.length ? filtered : cleanQuizzes, dayCount, new Set());
        qTitle = campPhase.title;
      } else {
        const filtered = topic === 'all' ? cleanQuizzes : cleanQuizzes.filter((q) => q.t && q.t.includes(topic));
        chosen = pickWithoutRepeat(filtered.length ? filtered : cleanQuizzes, dayCount, new Set());
        const qTitles = {
          mevzuat: 'Mevzuat: Tüm Kanunlar',
          egitim: 'Eğitim Bilimleri & Maarif Modeli',
          gk: 'Genel Kültür: Tarih & Coğrafya',
          cikmis: 'Çıkmış EKYS Soruları (2019-2026)',
          all: 'Günün Karma EKYS 2027 Quiz Turu'
        };
        qTitle = qTitles[topic] || qTitles.all;
      }
    }

    // 2., 3. ve 4. tur başlamadan hemen önce önceki turun sonucu + genel toplamı otomatik yayınla
    if (roundNum >= 2 && roundNum <= 4) {
      try {
        const interimMsg = await buildRoundAndOverallMessage(todayTrtKey(), roundNum - 1, roundNum, 10);
        if (interimMsg) {
          await tgCall(token, 'sendMessage', {
            chat_id: group,
            text: interimMsg,
            parse_mode: 'HTML',
            disable_web_page_preview: true
          });
          await sleep(500);
        }
      } catch (e) {
        console.error('Interim leaderboard err:', e);
      }
    }

    const sentMsgIds = [];
    const introMsg = await tgCall(token, 'sendMessage', {
      chat_id: group,
      text: `🎯 ${qTitle}\n💡 Cevabı seçince kısa açıklamayı anında görebilirsiniz. (40 soruluk liderlik tablosu 21:20'de!)`
    });
    if (introMsg && introMsg.message_id) sentMsgIds.push(introMsg.message_id);
    const dateKey = todayTrtKey();
    const delayMs = chosen.length >= 8 ? 350 : 250;
    const metaPromises = [];
    let sentCount = 0;
    for (let i = 0; i < chosen.length; i++) {
      const item = chosen[i];
      const prefix = `${i + 1}/${chosen.length}) `;
      const cleanQ = cleanPollHtml(item.q);
      const parsed = splitOnculluQuestion(cleanQ);
      if (i > 0) await sleep(delayMs);
      try {
        let qText;
        if (item.img) {
          const photoMsg = await tgCall(token, 'sendPhoto', {
            chat_id: group,
            photo: `https://ekysrota.web.app/q_cards/${item.img}`,
            protect_content: true
          });
          if (photoMsg && photoMsg.message_id) sentMsgIds.push(photoMsg.message_id);
          await sleep(300);
          qText = `📌 [${i + 1}/${chosen.length}] Yukarıdaki sorunun doğru cevabı hangisidir?`;
        } else {
          if (item.mapImg) {
            const mapMsg = await tgCall(token, 'sendPhoto', {
              chat_id: group,
              photo: `https://ekysrota.web.app/${String(item.mapImg).replace(/^\/+/, '')}`,
              protect_content: true
            });
            if (mapMsg && mapMsg.message_id) sentMsgIds.push(mapMsg.message_id);
            await sleep(300);
          }
          if (parsed) {
            const premiseMsg = await tgCall(token, 'sendMessage', {
              chat_id: group,
              text: buildPremiseMessageHtml(i + 1, chosen.length, parsed),
              parse_mode: 'HTML',
              disable_web_page_preview: true,
              protect_content: true
            });
            if (premiseMsg && premiseMsg.message_id) sentMsgIds.push(premiseMsg.message_id);
            await sleep(300);
            qText = (prefix + parsed.stem).length <= 300 ? prefix + parsed.stem : parsed.stem.slice(0, 300);
          } else {
            qText = (prefix + cleanQ).length <= 300 ? prefix + cleanQ : cleanQ.slice(0, 300);
          }
        }
        const pollMsg = await tgCall(token, 'sendPoll', {
          chat_id: group,
          question: qText,
          options: item.o.map((t) => ({ text: t })),
          is_anonymous: false,
          type: 'quiz',
          correct_option_id: item.a,
          explanation: addWatermark(item.e),
          protect_content: true
        });
        sentCount += 1;
        if (pollMsg && pollMsg.message_id) sentMsgIds.push(pollMsg.message_id);
        if (pollMsg && pollMsg.poll && pollMsg.poll.id) {
          metaPromises.push(savePollMeta(pollMsg.poll.id, item.a, dateKey, roundNum || 0).catch((e) => console.error('savePollMeta err:', e)));
        }
      } catch (pollErr) {
        console.error(`Poll ${i + 1}/${chosen.length} error:`, pollErr);
      }
    }
    if (sentCount === 0) {
      throw new Error(`No polls could be sent for ${qTitle}`);
    }
    if (sentMsgIds.length) {
      metaPromises.push(appendQuizMsgIds(dateKey, sentMsgIds));
    }
    if (metaPromises.length) {
      await Promise.allSettled(metaPromises);
    }
    // Sorulan soruları sıfır-tekrar hafızasına kaydet
    chosen.forEach((it) => askedSet.add(hashQuestion(it.q)));
    await saveAskedSet(askedSet);
    await sleep(300);
    const isPromoSlot = topic === 'mevzuat' || topic === 'egitim';
    await tgCall(token, 'sendMessage', {
      chat_id: group,
      text: isPromoSlot
        ? '📚 3.350+ soruluk EKYSrota 2027 uygulamamıza kişisel şifreli üyelik/demo için @ekysrotadestek hesabına yazabilirsiniz.\n🤝 Faydalı bulduysanız aşağıdaki butondan 1 meslektaşınıza göndererek büyümemize destek olabilirsiniz 👇'
        : '📚 Tüm soruların 4 parçalı çözümleri ve 3.350+ soruluk soru bankası aşağıda; ayrıca bottan istediğiniz an tek tıkla ekstra soru ve hap bilgi alabilirsiniz 👇',
      reply_markup: isPromoSlot ? shareButtons() : buttons()
    });

    // Kanala tek tıkla "Grupta Cevapla / Testi Çöz" yönlendirme duyurusu
    await sleep(300);
    await tgCall(token, 'sendMessage', {
      chat_id: channel,
      text: `🎯 <b>${qTitle} (${chosen.length} Soru) Canlı Test Grubumuzda Başladı!</b>\n\n👇 Soruları çözmek, diğer adaylarla tartışmak ve sonuçları anında görmek için tek tıkla gruba geçin:`,
      parse_mode: 'HTML',
      disable_web_page_preview: true,
      reply_markup: {
        inline_keyboard: [
          [{ text: `🏆 Grupta Cevapla / Testi Çöz (${chosen.length} Soru)`, url: 'https://t.me/ekysrota_sohbet' }],
          [{ text: '🎁 20 Soru Ücretsiz Deneme (Web)', url: 'https://ekysrota.web.app' }]
        ]
      }
    });

    // Gizli cevap anahtarını sadece kanal sahibinin özel Telegram'ına gönder
    try {
      const ownerId = process.env.OWNER_CHAT_ID || '1127831335';
      const letters = ['A', 'B', 'C', 'D', 'E'];
      const keyLines = [`🔑 Gizli Cevap Anahtarı — ${qTitle}\n`];
      chosen.forEach((item, i) => {
        const l = letters[item.a] || String(item.a + 1);
        const optTxt = (item.o && item.o[item.a]) ? item.o[item.a] : '';
        keyLines.push(`${i + 1}) ${l} — ${optTxt}`);
      });
      await tgCall(token, 'sendMessage', {
        chat_id: ownerId,
        text: keyLines.join('\n'),
        disable_web_page_preview: true
      });
    } catch (_) {}

    return res.status(200).json({ ok: true, type, topic, sent: chosen.length });
  } catch (err) {
    console.error('Cron error:', err);
    try {
      const ownerId = process.env.OWNER_CHAT_ID || '1127831335';
      await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chat_id: ownerId,
          text: `⚠️ EKYSrota Telegram Cron Hatası\n• Tür: ${type}${roundNum ? ` (Tur ${roundNum})` : ''}\n• Hata: ${String(err.message || err).slice(0, 350)}`
        })
      });
    } catch (_) {}
    return res.status(500).json({ ok: false, error: err.message });
  }
};
