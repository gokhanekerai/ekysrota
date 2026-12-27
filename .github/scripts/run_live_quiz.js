const fs = require('fs');
const path = require('path');
const {
  addWatermark,
  saveLiveSession,
  getLiveSession,
  setActiveLiveChat,
  saveLivePollMeta,
  buildLiveLeaderboardMessage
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
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/<[^>]+>/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function pickRandomIndices(indices, n) {
  const arr = indices.slice();
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr.slice(0, Math.min(n, arr.length));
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

  const chatId = String(process.env.CHAT_ID || '1127831335').trim();
  const catKey = String(process.env.QUIZ_CAT || 'karma').toLowerCase();
  const count = Math.max(3, Math.min(40, parseInt(process.env.QUIZ_COUNT || '10', 10) || 10));
  const secPerQ = Math.max(15, Math.min(45, parseInt(process.env.SEC_PER_Q || '35', 10) || 35));
  const deleteAfterSec = Math.max(15, Math.min(180, parseInt(process.env.DELETE_AFTER_SEC || '60', 10) || 60));

  const poolPath = path.join(process.cwd(), 'api', 'quiz-hap-pool.json');
  const { quizzes } = JSON.parse(fs.readFileSync(poolPath, 'utf8'));

  const cat = LIVE_CATS[catKey] || LIVE_CATS.karma;
  const matched = [];
  for (let i = 0; i < quizzes.length; i++) {
    const tags = Array.isArray(quizzes[i].t) ? quizzes[i].t : [];
    if (cat.match(tags)) matched.push(i);
  }
  const source = matched.length >= count ? matched : quizzes.map((_, i) => i);
  const picked = pickRandomIndices(source, count);

  const sid = `gh_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
  console.log(`Starting live quiz sid=${sid} chat=${chatId} cat=${catKey} count=${picked.length} sec=${secPerQ}`);

  const msgIds = [];
  const introRes = await tgCall(token, 'sendMessage', {
    chat_id: chatId,
    text:
      `🏁 <b>CANLI SÜRELİ YARIŞMA BAŞLIYOR!</b>\n\n` +
      `📚 <b>Kategori:</b> ${cat.label}\n` +
      `📝 <b>Soru Sayısı:</b> ${picked.length} Soru\n` +
      `⏱️ <b>Soru Başı Süre:</b> ${secPerQ} saniye\n\n` +
      `⚡ <i>En çok doğru + en hızlı cevap zirveye çıkar! Sorular sessiz gelir, sonuçlar bitince anında açıklanır ve 1 dk sonra sorular temizlenir.</i>\n\n` +
      `⏳ <b>10 saniye içinde 1. soru geliyor, hazır olun!</b>`,
    parse_mode: 'HTML'
  });
  if (introRes && introRes.result && introRes.result.message_id) {
    msgIds.push(introRes.result.message_id);
  }

  const session = {
    sid,
    chatId,
    catKey,
    catLabel: cat.label,
    total: picked.length,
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

  for (let i = 0; i < picked.length; i++) {
    const cur = await getLiveSession(sid);
    if (cur && cur.active === false) {
      console.log(`Stopped early by /canli dur at i=${i}`);
      stoppedEarly = true;
      break;
    }

    const item = quizzes[picked[i]];
    const num = i + 1;
    let qText;

    if (item.img) {
      const pRes = await tgCall(token, 'sendPhoto', {
        chat_id: chatId,
        photo: `https://ekysrota.web.app/q_cards/${item.img}`,
        disable_notification: true,
        protect_content: true
      });
      if (pRes && pRes.result && pRes.result.message_id) msgIds.push(pRes.result.message_id);
      qText = `📌 [${num}/${picked.length}] Yukarıdaki sorunun doğru cevabı hangisidir?`;
    } else {
      if (item.mapImg) {
        const mRes = await tgCall(token, 'sendPhoto', {
          chat_id: chatId,
          photo: `https://ekysrota.web.app/${String(item.mapImg).replace(/^\/+/, '')}`,
          disable_notification: true,
          protect_content: true
        });
        if (mRes && mRes.result && mRes.result.message_id) msgIds.push(mRes.result.message_id);
      }
      const cleanQ = cleanQuestionText(item.q);
      const prefix = `[${num}/${picked.length}] `;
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
      await saveLivePollMeta(pollId, sid, item.a, sentAt, secPerQ);
    }
    askedCount += 1;
    console.log(`Sent Q ${num}/${picked.length} (pollId=${pollId || 'none'})`);

    // Soru süresi + 3 sn geçiş bekle
    await sleep((secPerQ + 3) * 1000);
  }

  session.active = false;
  session.finished = true;
  await Promise.all([
    saveLiveSession(sid, session),
    setActiveLiveChat(chatId, '')
  ]);

  if (!stoppedEarly || askedCount > 0) {
    const lbText = await buildLiveLeaderboardMessage(sid, cat.label, askedCount || picked.length);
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
