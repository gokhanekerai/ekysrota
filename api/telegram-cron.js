const fs = require('fs');
const path = require('path');
const { savePollMeta, buildLeaderboardMessage, buildRoundAndOverallMessage, todayTrtKey } = require('./_tg-leaderboard');

let POOL = null;
function getPool() {
  if (!POOL) {
    const p = path.join(process.cwd(), 'api', 'quiz-hap-pool.json');
    POOL = JSON.parse(fs.readFileSync(p, 'utf8'));
  }
  return POOL;
}

async function tgCall(token, method, body) {
  const res = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const data = await res.json();
  if (!data.ok) throw new Error(`TG ${method} failed: ${JSON.stringify(data)}`);
  return data.result;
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
    '🔥 20:30\'da Akşam Canlı Test Maratonumuz Başlıyor! ({count}/50)\n\nEKYS 2027 günlük çıkmış sorular, hap bilgiler, infografikler ve 7/24 AI asistan kanalı — 50 kişide ücretsiz Tek Sayfalık 5018 Sayılı Kanun Özet PDF hediye! (Sadece {rem} kişi kaldı 🎁)\n\n👇 20:30 • 21:00 • 21:30 • 22:00 canlı turlarından önce 1 meslektaşınıza tek tıkla gönderip gruba katılabilirsiniz:\n🏆 https://t.me/ekysrota_sohbet | 📲 @ekysrota'
  ],
  night: [
    '🌙 Bugün gerçekten güzel iş çıkardık!\n\nGün boyu çözdüğünüz her soru, okuduğunuz her madde 21 Şubat 2027 hedefinize atılmış sağlam bir adımdı. Şimdi zihni dinlendirme vakti. Yarın yeni turlarda görüşmek üzere herkese iyi geceler değerli hocalarım! ✨😴\n\n🎁 Şifresiz 20 Soruluk Deneme: https://ekysrota.web.app',
    '✨ Günü Kapatırken:\n\nBugün elinizden gelenin en iyisini yaptınız. Öğrenme uyurken pekişir; telefonları bırakıp güzelce dinlenin. Yarın sabah yeni enerji ve yeni sorularla görüşmek üzere, iyi geceler! 🌙📘\n\n🎁 Şifresiz 20 Soruluk Deneme: https://ekysrota.web.app'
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
};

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
      const caption = '🎬 <b>Günün 7 Saniyelik EKYS 2027 Video Sorusu!</b>\n\n⏱️ Süre bitmeden tahminini yap, cevabı videonun sonunda gör!\n📲 @ekysrota | 🌐 https://ekysrota.web.app';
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
      const subs = await tgCall(token, 'getChatMemberCount', { chat_id: channel });
      if (slot === 'support') {
        const posterPath = path.join(process.cwd(), '.github', 'infographics', 'aksam_40_soru_deneme.png');
        const rem = Math.max(0, 50 - subs);
        const targetLine = rem > 0
          ? `\n🎁 <b>50 Abone Hedefi ({count}/50 — {rem} kişi kaldı):</b> 5018 Sayılı Kanun Özet PDF hediye!`
          : '';
        const caption = (
          '🎯 <b>HER AKŞAM 20:30\'DA GERÇEK EKYS 2027 ORANLI 40 SORULUK CANLI DENEME!</b> 🔥\n\n' +
          'Rastgele veya tek kanuna sıkışmış testler değil; <b>2027 MEB EKYS müfredat oranlarına %100 birebir sadık</b> 4 tur × 10 soru = <b>40 soruluk tam deneme temposu</b>:\n' +
          '• 🌍 Genel Kültür: <b>8 soru (%20)</b> (Tarih, Coğrafya, Yurttaşlık)\n' +
          '• 🇹🇷 İnkılap Tarihi: <b>6 soru (%15)</b>\n' +
          '• 🌟 Maarif Modeli: <b>12 soru (%30)</b>\n' +
          '• 📚 Eğitim Bilimleri: <b>6 soru (%15)</b>\n' +
          '• ⚖️ Mevzuat: <b>8 soru (%20)</b> (Anayasa, 657, 5018, 4688, ÖMK...)\n\n' +
          '⏱️ <b>Turlar:</b> 20:30 • 21:00 • 21:30 • 22:00 | 🏆 <b>22:25:</b> 40 soru liderlik tablosu!' +
          targetLine.replace(/\{count\}/g, String(subs)).replace(/\{rem\}/g, String(rem))
        );
        const shareUrl = 'https://t.me/share/url?url=' +
          encodeURIComponent('https://t.me/ekysrota_sohbet') +
          '&text=' +
          encodeURIComponent('Her akşam 20:30\'da %100 2027 EKYS müfredat oranlı 40 soruluk canlı deneme ve otomatik liderlik tablosu! Katıl:');
        const kb = {
          inline_keyboard: [
            [{ text: '🏆 Canlı Test Grubuna Katıl (20:30 Başlıyor!)', url: 'https://t.me/ekysrota_sohbet' }],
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
      // 22:25 kapanışında (night) 4. tur + günün final liderlik tablosunu otomatik açıkla
      let leaderboardSent = false;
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
        }
      }
      return res.status(200).json({ ok: true, type, slot, subs, leaderboardSent });
    }

    const pool = getPool();
    if (type === 'hap') {
      const filtered = topic === 'all' ? pool.haps : pool.haps.filter((h) => h.t && h.t.includes(topic));
      const chosen = sampleUnique(filtered.length ? filtered : pool.haps, count);
      const titles = {
        mevzuat: 'Mevzuat Hap Bilgileri',
        egitim: 'Eğitim & Maarif Hap Bilgileri',
        gk: 'Tarih & Coğrafya Hap Bilgileri',
        all: 'Altın Sınav Tuzakları (Karma)'
      };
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
      return res.status(200).json({ ok: true, type, topic, sent: chosen.length });
    }

    // Default: quiz -> doğrudan @ekysrota_sohbet canlı test grubuna (is_anonymous: false, isimli!) + kanala "Grupta Cevapla" duyurusu
    const group = '@ekysrota_sohbet';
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
    if (roundNum >= 1 && roundNum <= 4 && ROUND_PLANS[roundNum]) {
      const plan = ROUND_PLANS[roundNum];
      qTitle = plan.title;
      const usedSet = new Set();
      for (const [tag, n] of plan.mix) {
        const sub = pool.quizzes.filter((q) => q.t && q.t.includes(tag) && !usedSet.has(q.q));
        const picked = sampleUnique(sub.length ? sub : pool.quizzes, n);
        picked.forEach((p) => { usedSet.add(p.q); chosen.push(p); });
      }
    } else {
      const filtered = topic === 'all' ? pool.quizzes : pool.quizzes.filter((q) => q.t && q.t.includes(topic));
      chosen = sampleUnique(filtered.length ? filtered : pool.quizzes, count);
      const qTitles = {
        mevzuat: 'Mevzuat: Tüm Kanunlar',
        egitim: 'Eğitim Bilimleri & Maarif Modeli',
        gk: 'Genel Kültür: Tarih & Coğrafya',
        cikmis: 'Çıkmış EKYS Soruları (2019-2026)',
        all: 'Günün Karma EKYS 2027 Quiz Turu'
      };
      qTitle = qTitles[topic] || qTitles.all;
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

    await tgCall(token, 'sendMessage', {
      chat_id: group,
      text: `🎯 ${qTitle}\n💡 Cevabı seçince kısa açıklamayı anında görebilirsiniz. (40 soruluk liderlik tablosu 22:25'te!)`
    });
    const dateKey = todayTrtKey();
    const delayMs = chosen.length >= 8 ? 350 : 250;
    const metaPromises = [];
    for (let i = 0; i < chosen.length; i++) {
      const item = chosen[i];
      const prefix = `${i + 1}/${chosen.length}) `;
      const qText = (prefix + item.q).length <= 300 ? prefix + item.q : item.q;
      if (i > 0) await sleep(delayMs);
      const pollMsg = await tgCall(token, 'sendPoll', {
        chat_id: group,
        question: qText,
        options: item.o.map((t) => ({ text: t })),
        is_anonymous: false,
        type: 'quiz',
        correct_option_id: item.a,
        explanation: item.e
      });
      if (pollMsg && pollMsg.poll && pollMsg.poll.id) {
        metaPromises.push(savePollMeta(pollMsg.poll.id, item.a, dateKey).catch((e) => console.error('savePollMeta err:', e)));
      }
    }
    if (metaPromises.length) {
      await Promise.allSettled(metaPromises);
    }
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
    return res.status(500).json({ ok: false, error: err.message });
  }
};
