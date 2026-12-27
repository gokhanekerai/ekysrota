const fs = require('fs');
const path = require('path');
const {
  addWatermark,
  saveLiveSession,
  getLiveSession,
  setActiveLiveChat,
  saveLivePollMeta,
  buildLiveLeaderboardMessage
} = require('./_tg-leaderboard');

let POOL = null;
function getPool() {
  if (!POOL) {
    const p = path.join(process.cwd(), 'api', 'quiz-hap-pool.json');
    POOL = JSON.parse(fs.readFileSync(p, 'utf8'));
  }
  return POOL;
}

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
  const res = await fetch(`https://api.telegram.org/bot${token}/${method}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  });
  return res.json();
}

async function fireNextStep(params) {
  const qs = new URLSearchParams(params).toString();
  const url = `https://ekysrota.vercel.app/api/live-quiz?${qs}`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 3000);
  try {
    await fetch(url, { method: 'GET', signal: controller.signal });
  } catch (_) {
    // Expected AbortError after 3s handoff; downstream Vercel invocation continues executing
  } finally {
    clearTimeout(timer);
  }
}

module.exports = async function handler(req, res) {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  if (!token) {
    return res.status(500).json({ ok: false, error: 'Missing TELEGRAM_BOT_TOKEN' });
  }

  const expectedKey = process.env.CRON_SECRET || token.slice(0, 16);
  const key = String((req.query && req.query.key) || '');
  if (!key || key !== expectedKey) {
    return res.status(401).json({ ok: false, error: 'Unauthorized' });
  }

  const action = String((req.query && req.query.action) || 'start').toLowerCase();

  try {
    if (action === 'start') {
      const chatId = String((req.query && req.query.chatId) || '').trim();
      if (!chatId) return res.status(400).json({ ok: false, error: 'Missing chatId' });

      const catKey = String((req.query && req.query.cat) || 'karma').toLowerCase();
      const cat = LIVE_CATS[catKey] || LIVE_CATS.karma;
      const rawCount = parseInt((req.query && req.query.count) || '10', 10);
      const count = Number.isFinite(rawCount) ? Math.max(3, Math.min(40, rawCount)) : 10;
      const rawSec = parseInt((req.query && req.query.sec) || '35', 10);
      const secPerQ = Number.isFinite(rawSec) ? Math.max(15, Math.min(45, rawSec)) : 35;

      const { quizzes } = getPool();
      const matched = [];
      for (let i = 0; i < quizzes.length; i++) {
        const tags = Array.isArray(quizzes[i].t) ? quizzes[i].t : [];
        if (cat.match(tags)) matched.push(i);
      }
      const source = matched.length >= count ? matched : quizzes.map((_, i) => i);
      const picked = pickRandomIndices(source, count);

      const sid = `lv_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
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

      const msgIds = [];
      if (introRes && introRes.result && introRes.result.message_id) {
        msgIds.push(introRes.result.message_id);
      }

      const session = {
        sid,
        chatId,
        catKey,
        catLabel: cat.label,
        indices: picked,
        total: picked.length,
        secPerQ,
        sentIdx: -1,
        msgIds,
        active: true,
        finished: false,
        startedAt: Date.now()
      };
      await saveLiveSession(sid, session);
      await setActiveLiveChat(chatId, sid);

      await sleep(10000);
      await fireNextStep({ action: 'step', sid, idx: '0', key });
      return res.status(200).json({ ok: true, action: 'start', sid, total: picked.length });
    }

    if (action === 'step') {
      const sid = String((req.query && req.query.sid) || '');
      const idx = parseInt((req.query && req.query.idx) || '0', 10);
      const session = await getLiveSession(sid);
      if (!session || !session.active || session.finished) {
        return res.status(200).json({ ok: true, skipped: 'inactive_session' });
      }
      if (session.sentIdx >= idx) {
        return res.status(200).json({ ok: true, skipped: 'already_sent', idx });
      }

      const { quizzes } = getPool();
      const item = quizzes[session.indices[idx]];
      if (!item) {
        await fireNextStep({ action: 'finish', sid, key });
        return res.status(200).json({ ok: true, skipped: 'missing_item' });
      }

      const num = idx + 1;
      const total = session.total;
      let qText;

      if (item.img) {
        const pRes = await tgCall(token, 'sendPhoto', {
          chat_id: session.chatId,
          photo: `https://ekysrota.web.app/q_cards/${item.img}`,
          disable_notification: true,
          protect_content: true
        });
        if (pRes && pRes.result && pRes.result.message_id) {
          session.msgIds.push(pRes.result.message_id);
        }
        qText = `📌 [${num}/${total}] Yukarıdaki sorunun doğru cevabı hangisidir?`;
      } else {
        if (item.mapImg) {
          const mRes = await tgCall(token, 'sendPhoto', {
            chat_id: session.chatId,
            photo: `https://ekysrota.web.app/${String(item.mapImg).replace(/^\/+/, '')}`,
            disable_notification: true,
            protect_content: true
          });
          if (mRes && mRes.result && mRes.result.message_id) {
            session.msgIds.push(mRes.result.message_id);
          }
        }
        const cleanQ = cleanQuestionText(item.q);
        const prefix = `[${num}/${total}] `;
        qText = (prefix + cleanQ).length <= 300 ? prefix + cleanQ : cleanQ.slice(0, 300);
      }

      const sentAt = Date.now();
      const pollRes = await tgCall(token, 'sendPoll', {
        chat_id: session.chatId,
        question: qText,
        options: item.o.map((t) => ({ text: t })),
        is_anonymous: false,
        type: 'quiz',
        correct_option_id: item.a,
        explanation: addWatermark(item.e),
        open_period: session.secPerQ,
        disable_notification: true,
        protect_content: true
      });

      if (pollRes && pollRes.result && pollRes.result.message_id) {
        session.msgIds.push(pollRes.result.message_id);
      }
      const pollId = pollRes && pollRes.result && pollRes.result.poll && pollRes.result.poll.id;
      session.sentIdx = idx;
      await Promise.all([
        saveLiveSession(sid, session),
        pollId ? saveLivePollMeta(pollId, sid, item.a, sentAt, session.secPerQ) : Promise.resolve()
      ]);

      // Telegram open_period + 3 sn geçiş payı kadar bekle
      await sleep((session.secPerQ + 3) * 1000);

      // Süre içinde /canli dur komutu geldiyse devam etme
      const refreshed = await getLiveSession(sid);
      if (!refreshed || !refreshed.active) {
        return res.status(200).json({ ok: true, stopped: true, idx });
      }

      if (idx + 1 < session.total) {
        await fireNextStep({ action: 'step', sid, idx: String(idx + 1), key });
      } else {
        await fireNextStep({ action: 'finish', sid, key });
      }
      return res.status(200).json({ ok: true, action: 'step', sid, idx });
    }

    if (action === 'finish') {
      const sid = String((req.query && req.query.sid) || '');
      const session = await getLiveSession(sid);
      if (!session || session.finished) {
        return res.status(200).json({ ok: true, skipped: 'already_finished' });
      }
      session.finished = true;
      session.active = false;
      await Promise.all([
        saveLiveSession(sid, session),
        setActiveLiveChat(session.chatId, '')
      ]);

      const lbText = await buildLiveLeaderboardMessage(sid, session.catLabel, session.total);
      await tgCall(token, 'sendMessage', {
        chat_id: session.chatId,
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

      // Son sorunun açıklamasını okumak için 50 sn bekle, ardından turun tüm sorularını temizle
      await sleep(50000);
      let deleted = 0;
      const ids = Array.isArray(session.msgIds) ? session.msgIds : [];
      for (let i = 0; i < ids.length; i += 8) {
        const batch = ids.slice(i, i + 8);
        const results = await Promise.allSettled(
          batch.map((mid) => tgCall(token, 'deleteMessage', { chat_id: session.chatId, message_id: mid }))
        );
        deleted += results.filter((r) => r.status === 'fulfilled').length;
        if (i + 8 < ids.length) await sleep(120);
      }
      return res.status(200).json({ ok: true, action: 'finish', sid, deleted });
    }

    return res.status(400).json({ ok: false, error: 'Unknown action' });
  } catch (err) {
    console.error('live-quiz error:', err);
    return res.status(500).json({ ok: false, error: err.message });
  }
};
