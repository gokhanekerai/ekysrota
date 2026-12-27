const fs = require('fs');
const path = require('path');
const {
  todayTrtKey,
  addWatermark,
  saveLiveSession,
  getLiveSession,
  setActiveLiveChat,
  saveLivePollMeta,
  buildLiveLeaderboardMessage,
  buildDailyLiveGeneralLeaderboard,
  hashQuestion,
  loadAskedSet,
  saveAskedSet
} = require('../../api/_tg-leaderboard');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const LIVE_CATS = {
  mevzuat: { label: '⚖️ Mevzuat', match: (t) => t.includes('mevzuat') },
  maarif: { label: '🌟 Maarif Modeli', match: (t) => t.includes('maarif') },
  egitim: { label: '📚 Eğitim Bilimleri', match: (t) => t.includes('egitim_only') || t.includes('egitim') },
  inkilap: { label: '🇹🇷 İnkılap & Tarih', match: (t) => t.includes('inkilap') || t.includes('gk_tarih') },
  cografya: { label: '🗺️ Coğrafya & GK', match: (t) => t.includes('gk_cografya') || t.includes('gk_yurttaslik') || t.includes('gk') },
  karma: { label: '🎲 Karma Deneme', match: () => true },
  all: { label: '🎲 Karma Deneme', match: () => true }
};

function cleanQuestionText(q) {
  return String(q || '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

// Siyah zeminli PNG kartları (item.img) ile grafik/tablo/şekil soruları tamamen elenir; sadece temiz metin + harita kalır
function isCleanLiveQuestion(item) {
  if (!item || !item.q || !Array.isArray(item.o) || item.o.length < 2) return false;
  if (item.img) return false;
  const txt = cleanQuestionText(item.q);
  if (!txt) return false;
  if (/grafik|tablo|şekil|diyagram|pasta|sütun|histogram|piramit/i.test(txt)) return false;
  if (item.mapImg && /grafik|tablo|chart|table|sekil/i.test(String(item.mapImg))) return false;
  if (item.o.some((o) => !o || String(o).trim().length > 100)) return false;
  // Uzun öncülsüz sorular Telegram'ın 300 karakter sınırında kesilmesin diye elenir
  const hasPremise = /(^|\s|\n)I\.\s/.test(txt) && /(^|\s|\n)II\.\s/.test(txt);
  if (!hasPremise && txt.length > 290) return false;
  return true;
}

function splitPremiseQuestion(rawText) {
  const txt = cleanQuestionText(rawText);
  const hasPremise = /(^|\s|\n)I\.\s/.test(txt) && /(^|\s|\n)II\.\s/.test(txt);
  if (!hasPremise) return null;

  // Satır içi " • II. " veya " II. " öncüllerini her biri ayrı satıra gelecek şekilde düzenle
  const formatted = txt
    .replace(/\s*[•·|]\s*(?=(?:I|II|III|IV|V)\.\s)/g, '\n')
    .replace(/(?<!\n)\s+(?=(?:II|III|IV|V)\.\s)/g, '\n')
    .replace(/(?<!^|\n)\s+(?=I\.\s)/, '\n');

  const lines = formatted.split('\n').map((l) => l.trim()).filter(Boolean);
  // Son satırın içinde son öncül ile soru kökü yapışık olabilir (ör. "IV. 3. maddesindeki hükümler 1982 Anayasası'nın...")
  const lastLine = lines[lines.length - 1] || '';
  const stemSplitRegex = /^((?:I|II|III|IV|V)\.\s+.+?)\s+((?:Yukarıda|Buna göre|Bu bilgilere|Verilenlerden|Verilen|Hangileri|Aşağıdakilerden|1982 Anayasası|657 sayılı|5018 sayılı|4688 sayılı|1739 sayılı|222 sayılı|4483 sayılı|3071 sayılı|1 Sayılı|Milli Eğitim|Türkiye)[\s\S]*\?)$/i;
  const mLast = lastLine.match(stemSplitRegex);
  if (mLast && mLast[2].trim().length <= 285) {
    lines[lines.length - 1] = mLast[1].trim();
    const stem = mLast[2].trim();
    const body = lines.join('\n');
    if (body.length > 5) return { body, stem };
  }

  if (lines.length >= 2 && !/^(?:I|II|III|IV|V)\.\s/.test(lastLine) && lastLine.length <= 285) {
    return { body: lines.slice(0, -1).join('\n'), stem: lastLine };
  }

  // Fallback: soru cümlesini son nokta/soru işareti kalıbından ayır
  const mGen = formatted.match(/([\s\S]+?)\s+((?:Yukarıda|Buna göre|Bu |Verilen|Hangileri|Aşağıdakilerden)[\s\S]{10,280})$/i);
  if (mGen && mGen[2].trim().length <= 285) {
    return { body: mGen[1].trim(), stem: mGen[2].trim() };
  }
  return null;
}

function escapeHtml(s) {
  return String(s || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function sampleUnique(arr, n) {
  const copy = arr.slice();
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy.slice(0, Math.min(n, copy.length));
}

function pickWithoutRepeat(candidates, n, askedSet, usedSet) {
  const poolSub = candidates.filter((q) => !usedSet.has(q.q));
  const fresh = poolSub.filter((q) => !askedSet.has(hashQuestion(q.q)));
  if (fresh.length >= n) return sampleUnique(fresh, n);
  const out = sampleUnique(fresh, fresh.length);
  const outSet = new Set(out.map((x) => x.q));
  poolSub.forEach((q) => askedSet.delete(hashQuestion(q.q)));
  const refill = sampleUnique(poolSub.filter((q) => !outSet.has(q.q)), Math.max(0, n - out.length));
  return out.concat(refill);
}

function getCampDayConfig(dateKey) {
  if (dateKey >= '2026-12-16' && dateKey <= '2027-01-02') {
    return { label: '⚖️ 67 Günlük Kamp — Mevzuat', tags: ['mevzuat'] };
  }
  if (dateKey >= '2027-01-03' && dateKey <= '2027-01-19') {
    return { label: '📚 67 Günlük Kamp — Eğitim Bilimleri', tags: ['egitim_only'] };
  }
  if (dateKey >= '2027-01-20' && dateKey <= '2027-01-27') {
    return { label: '🌟 67 Günlük Kamp — Maarif Modeli', tags: ['maarif'] };
  }
  if (dateKey >= '2027-01-28' && dateKey <= '2027-02-05') {
    return { label: '🇹🇷 67 Günlük Kamp — İnkılap & Tarih', tags: ['inkilap', 'gk_tarih'] };
  }
  if (dateKey >= '2027-02-06' && dateKey <= '2027-02-12') {
    return { label: '🗺️ 67 Günlük Kamp — Coğrafya & GK', tags: ['gk_cografya', 'gk_yurttaslik'] };
  }
  return { label: '🎲 EKYS 2027 Karma Deneme', tags: null };
}

async function tgCall(token, method, body) {
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const res = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body)
      });
      const data = await res.json();
      if (data && data.ok) return data;
      if (data && data.parameters && data.parameters.retry_after) {
        await sleep((Number(data.parameters.retry_after) + 1) * 1000);
        continue;
      }
      console.error(`tgCall ${method} err:`, JSON.stringify(data));
      return data;
    } catch (e) {
      console.error(`tgCall ${method} attempt ${attempt} failed:`, e.message);
      if (attempt < 3) await sleep(1500);
    }
  }
  return null;
}

async function main() {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  if (!token) throw new Error('Missing TELEGRAM_BOT_TOKEN');

  const mode = String(process.env.LIVE_MODE || 'custom').toLowerCase();
  const chatId = String(process.env.CHAT_ID || (mode === 'custom' ? '1127831335' : '@ekysrota_sohbet')).trim();
  const isGroup = chatId === '@ekysrota_sohbet' || chatId.startsWith('-100');
  const dateKey = todayTrtKey();

  const poolPath = path.join(process.cwd(), 'api', 'quiz-hap-pool.json');
  const rawPool = JSON.parse(fs.readFileSync(poolPath, 'utf8')).quizzes || [];
  const cleanPool = rawPool.filter(isCleanLiveQuestion);
  console.log(`Loaded pool=${rawPool.length}, cleanTextAndMap=${cleanPool.length}, mode=${mode}, chat=${chatId}`);

  const askedSet = await loadAskedSet();
  const usedSet = new Set();

  let chosen = [];
  let titleLabel = '';
  let secPerQ = Math.max(15, Math.min(45, parseInt(process.env.SEC_PER_Q || '40', 10) || 40));
  const deleteAfterSec = Math.max(15, Math.min(180, parseInt(process.env.DELETE_AFTER_SEC || '60', 10) || 60));

  if (mode === 'day1' || mode === 'day2') {
    const camp = getCampDayConfig(dateKey);
    titleLabel = `${mode === 'day1' ? '☀️ Sabah 10:30' : '☀️ Öğleden Sonra 15:30'} • ${camp.label}`;
    const cands = camp.tags
      ? cleanPool.filter((q) => Array.isArray(q.t) && camp.tags.some((t) => q.t.includes(t)))
      : cleanPool;
    chosen = pickWithoutRepeat(cands.length >= 20 ? cands : cleanPool, 20, askedSet, usedSet);
  } else if (mode === 'eve1') {
    // 19:30 Akşam 1. Yarı (40 Soru): GK (16) + İnkılap (12) + Maarif (12)
    titleLabel = '🔥 Akşam 1. Yarı (40 Soru) — GK + İnkılap + Maarif';
    const mix = [['gk_tarih', 6], ['gk_cografya', 6], ['gk_yurttaslik', 4], ['inkilap', 12], ['maarif', 12]];
    for (const [tag, n] of mix) {
      const sub = cleanPool.filter((q) => Array.isArray(q.t) && q.t.includes(tag) && !usedSet.has(q.q));
      const picked = pickWithoutRepeat(sub.length >= n ? sub : cleanPool, n, askedSet, usedSet);
      picked.forEach((p) => { usedSet.add(p.q); chosen.push(p); });
    }
  } else if (mode === 'eve2') {
    // 20:00 Akşam 2. Yarı (40 Soru): Maarif (12) + Eğitim (12) + Mevzuat (16) -> Toplam 80 Soru Tam EKYS!
    titleLabel = '🔥 Akşam 2. Yarı Final (40 Soru) — Maarif + Eğitim + Mevzuat';
    const mix = [['maarif', 12], ['egitim_only', 12], ['mevzuat', 16]];
    for (const [tag, n] of mix) {
      const sub = cleanPool.filter((q) => Array.isArray(q.t) && q.t.includes(tag) && !usedSet.has(q.q));
      const picked = pickWithoutRepeat(sub.length >= n ? sub : cleanPool, n, askedSet, usedSet);
      picked.forEach((p) => { usedSet.add(p.q); chosen.push(p); });
    }
  } else {
    const catKey = String(process.env.QUIZ_CAT || 'karma').toLowerCase();
    const count = Math.max(3, Math.min(40, parseInt(process.env.QUIZ_COUNT || '10', 10) || 10));
    const cat = LIVE_CATS[catKey] || LIVE_CATS.karma;
    titleLabel = cat.label;
    const sub = cleanPool.filter((q) => cat.match(Array.isArray(q.t) ? q.t : []));
    chosen = pickWithoutRepeat(sub.length >= count ? sub : cleanPool, count, askedSet, usedSet);
  }

  const sid = `gh_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
  const msgIds = [];

  const introRes = await tgCall(token, 'sendMessage', {
    chat_id: chatId,
    text:
      `🏁 <b>CANLI SÜRELİ YARIŞMA BAŞLIYOR!</b>\n\n` +
      `📚 <b>${escapeHtml(titleLabel)}</b>\n` +
      `📝 <b>Soru Sayısı:</b> ${chosen.length} Soru • ⏱️ <b>Süre:</b> ${secPerQ} sn/soru\n\n` +
      `⚡ <i>En çok doğru + en hızlı cevap zirveye çıkar! Sorular sessiz gelir, sonuçlar bitince anında açıklanır ve 1 dk sonra sorular otomatik temizlenir.</i>\n\n` +
      `⏳ <b>10 saniye içinde 1. soru geliyor, hazır olun!</b>`,
    parse_mode: 'HTML'
  });
  if (introRes && introRes.result && introRes.result.message_id) {
    msgIds.push(introRes.result.message_id);
  }

  // Grup yarışmasıysa kanala tek tık katılım anonsu at
  if (isGroup) {
    await tgCall(token, 'sendMessage', {
      chat_id: '@ekysrota',
      text: `🏁 <b>${escapeHtml(titleLabel)} (${chosen.length} Soru • ${secPerQ} sn) Canlı Yarışması Başladı!</b>\n\n👇 Hemen gruba katılıp süre dolmadan yarış:`,
      parse_mode: 'HTML',
      disable_web_page_preview: true,
      reply_markup: {
        inline_keyboard: [
          [{ text: `🏆 Canlı Yarışmaya Katıl (${chosen.length} Soru)`, url: 'https://t.me/ekysrota_sohbet' }],
          [{ text: '🎯 Kişisel Quiz Botu (/quiz)', url: 'https://t.me/ekysrota_yayin_bot' }]
        ]
      }
    });
  }

  const session = {
    sid,
    chatId,
    mode,
    catLabel: titleLabel,
    total: chosen.length,
    secPerQ,
    active: true,
    finished: false,
    startedAt: Date.now()
  };
  await saveLiveSession(sid, session);
  await setActiveLiveChat(chatId, sid);

  await sleep(10000);

  let stoppedEarly = false;
  let askedCount = 0;

  for (let i = 0; i < chosen.length; i++) {
    const cur = await getLiveSession(sid);
    if (cur && cur.active === false) {
      console.log(`Stopped early by /canli dur at i=${i}`);
      stoppedEarly = true;
      break;
    }

    const item = chosen[i];
    const num = i + 1;
    const cleanQ = cleanQuestionText(item.q);

    // Sadece Coğrafya haritası varsa gönder (siyah PNG ve grafik/tablo zaten filtrelendi)
    if (item.mapImg) {
      const mRes = await tgCall(token, 'sendPhoto', {
        chat_id: chatId,
        photo: `https://ekysrota.web.app/${String(item.mapImg).replace(/^\/+/, '')}`,
        disable_notification: true,
        protect_content: true
      });
      if (mRes && mRes.result && mRes.result.message_id) msgIds.push(mRes.result.message_id);
      await sleep(300);
    }

    let qText;
    const split = splitPremiseQuestion(cleanQ);
    if (split) {
      const preRes = await tgCall(token, 'sendMessage', {
        chat_id: chatId,
        text: `📌 <b>Soru ${num}/${chosen.length}</b>\n\n${escapeHtml(split.body)}`,
        parse_mode: 'HTML',
        disable_notification: true,
        protect_content: true
      });
      if (preRes && preRes.result && preRes.result.message_id) msgIds.push(preRes.result.message_id);
      await sleep(250);
      const prefix = `[${num}/${chosen.length}] `;
      qText = (prefix + split.stem).length <= 300 ? prefix + split.stem : split.stem.slice(0, 300);
    } else {
      const prefix = `[${num}/${chosen.length}] `;
      qText = (prefix + cleanQ).length <= 300 ? prefix + cleanQ : cleanQ.slice(0, 300);
    }

    const sentAt = Date.now();
    const pollRes = await tgCall(token, 'sendPoll', {
      chat_id: chatId,
      question: qText,
      options: item.o.map((t) => ({ text: String(t).slice(0, 100) })),
      is_anonymous: false,
      type: 'quiz',
      correct_option_id: item.a,
      explanation: addWatermark(item.e),
      open_period: secPerQ,
      disable_notification: true,
      protect_content: true
    });

    if (pollRes && pollRes.result && pollRes.result.message_id) {
      msgIds.push(pollRes.result.message_id);
    }
    const pollId = pollRes && pollRes.result && pollRes.result.poll && pollRes.result.poll.id;
    if (pollId) {
      await saveLivePollMeta(pollId, sid, item.a, sentAt, secPerQ, isGroup ? dateKey : '');
    }
    askedSet.add(hashQuestion(item.q));
    askedCount += 1;
    console.log(`Sent Q ${num}/${chosen.length} (pollId=${pollId || 'none'})`);

    // 40 sn geri sayım + 2 sn geçiş (eve1/eve2 tam 28 dk içinde biter!)
    await sleep((secPerQ + 2) * 1000);
  }

  session.active = false;
  session.finished = true;
  await Promise.all([
    saveLiveSession(sid, session),
    setActiveLiveChat(chatId, ''),
    saveAskedSet(askedSet)
  ]);

  if (!stoppedEarly || askedCount > 0) {
    const lbText = await buildLiveLeaderboardMessage(sid, titleLabel, askedCount || chosen.length);
    await tgCall(token, 'sendMessage', {
      chat_id: chatId,
      text: lbText,
      parse_mode: 'HTML',
      disable_web_page_preview: true,
      reply_markup: {
        inline_keyboard: [
          [{ text: '🎯 Kaçırdın mı? Özel Botta 10 Soru Çöz', url: 'https://t.me/ekysrota_yayin_bot' }],
          [{ text: '🌐 EKYSrota 2027 (3.897+ Soru)', url: 'https://ekysrota.web.app' }]
        ]
      }
    });

    // Akşam 2. Yarı (20:00 -> 20:28) bitiminde Günün 120 Soruluk Genel Liderlik Tablosunu da hemen yayınla!
    if (mode === 'eve2' && isGroup) {
      await sleep(2500);
      const dailyLb = await buildDailyLiveGeneralLeaderboard(dateKey);
      if (dailyLb) {
        await tgCall(token, 'sendMessage', {
          chat_id: chatId,
          text: dailyLb,
          parse_mode: 'HTML',
          disable_web_page_preview: true,
          reply_markup: {
            inline_keyboard: [
              [{ text: '🎯 Özel Botta Ekstra /quiz Çöz', url: 'https://t.me/ekysrota_yayin_bot' }],
              [{ text: '🌐 EKYSrota 2027 (3.897+ Soru)', url: 'https://ekysrota.web.app' }]
            ]
          }
        });
      }
    }
  }

  console.log(`Waiting ${deleteAfterSec}s before deleting ${msgIds.length} quiz messages...`);
  await sleep(deleteAfterSec * 1000);

  let deleted = 0;
  for (let i = 0; i < msgIds.length; i += 8) {
    const batch = msgIds.slice(i, i + 8);
    const results = await Promise.allSettled(
      batch.map((mid) => tgCall(token, 'deleteMessage', { chat_id: chatId, message_id: mid }))
    );
    deleted += results.filter((r) => r.status === 'fulfilled').length;
    if (i + 8 < msgIds.length) await sleep(150);
  }
  console.log(`Done! Deleted ${deleted}/${msgIds.length} messages.`);
}

main().catch((err) => {
  console.error('run_live_quiz fatal:', err);
  process.exit(1);
});
