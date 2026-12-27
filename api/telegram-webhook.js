const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const {
  recordPollAnswer,
  buildLeaderboardMessage,
  todayTrtKey,
  addWatermark,
  saveDmQuizSession,
  getDmQuizSession,
  saveDmPollMeta,
  getDmPollMeta,
  getActiveLiveChat,
  getLiveSession,
  saveLiveSession,
  setActiveLiveChat,
  recordLivePollAnswer
} = require('./_tg-leaderboard');

function makeProCode(token, rawId) {
  const norm = String(rawId || '').trim().toLowerCase();
  const hex = crypto
    .createHmac('sha256', `ekysrota-pro|${token}`)
    .update(norm)
    .digest('hex')
    .slice(0, 8)
    .toUpperCase();
  return `EKYS-${hex.slice(0, 4)}-${hex.slice(4, 8)}`;
}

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
  return res.json();
}

async function askGemini(apiKey, userQuestion) {
  const systemInstruction = [
    'Sen EKYSrota 2027 platformunun MEB EKYS (Eğitim Kurumlarına Yönetici Seçme Sınavı) uzman yapay zekâ asistanısın.',
    'Türkçe, net, pedagojik ve sınava yönelik yanıt ver (en fazla 6-8 cümle).',
    'Önemli güncel mevzuat kuralları: 657 sayılı DMK m.104/A (2026 güncel 7578 sayılı Kanun) analık izni doğum öncesi 8 + doğum sonrası 16 = 24 haftadır (çoğul +2 hafta); babalık izni 10 gün, evlilik/ölüm izni 7 gündür. 1982 Anayasasında 2017 değişiklikleri geçerlidir (Jandarma Genel Komutanı MGK üyesi değildir, Cumhurbaşkanı kararnamesi vardır).',
    'Sadece ilgili kanun maddesini/eğitim kuramını/tarih bilgisini açıkla ve sınav tuzağı varsa 1 cümleyle belirt.',
    'EKYS dışı alakasız konularda nazikçe yalnızca EKYS 2027 ders ve mevzuat sorularında yardımcı olabileceğini söyle.'
  ].join(' ');

  const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent?key=${apiKey}`;
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: systemInstruction }] },
      contents: [{ parts: [{ text: userQuestion }] }],
      generationConfig: { temperature: 0.3, maxOutputTokens: 550 }
    }),
  });
  if (!res.ok) {
    throw new Error(`Gemini HTTP ${res.status}`);
  }
  const data = await res.json();
  const ans = data && data.candidates && data.candidates[0] && data.candidates[0].content && data.candidates[0].content.parts && data.candidates[0].content.parts[0] && data.candidates[0].content.parts[0].text;
  if (!ans) throw new Error('Empty Gemini response');
  return ans.replace(/\*\*(.*?)\*\*/g, '$1').trim();
}

function menuKeyboard() {
  return {
    inline_keyboard: [
      [
        { text: '🎯 10 Soruluk Kişisel Quiz Başlat', callback_data: 'dmq_menu' }
      ],
      [
        { text: '🌐 EKYSrota (3.897+ Soru)', url: 'https://ekysrota.web.app' },
        { text: '📢 Soru Kanalı', url: 'https://t.me/ekysrota' }
      ],
      [
        { text: '⚡ Hızlı 1 Soru', callback_data: 'quiz_1' },
        { text: '💊 Günün Hap Bilgisi', callback_data: 'hap_1' }
      ]
    ]
  };
}

function dmQuizCategoryKeyboard() {
  return {
    inline_keyboard: [
      [
        { text: '⚖️ Mevzuat (10 Soru)', callback_data: 'dmq_start_mevzuat' },
        { text: '🌟 Maarif Modeli (10 Soru)', callback_data: 'dmq_start_maarif' }
      ],
      [
        { text: '📚 Eğitim Bilimleri (10 Soru)', callback_data: 'dmq_start_egitim' },
        { text: '🇹🇷 İnkılap & Tarih (10 Soru)', callback_data: 'dmq_start_inkilap' }
      ],
      [
        { text: '🗺️ Coğrafya & GK (10 Soru)', callback_data: 'dmq_start_cografya' },
        { text: '🎲 Karma Deneme (10 Soru)', callback_data: 'dmq_start_all' }
      ]
    ]
  };
}

const DM_QUIZ_CATS = {
  mevzuat: { label: '⚖️ Mevzuat', match: (t) => t.includes('mevzuat') },
  maarif: { label: '🌟 Maarif Modeli', match: (t) => t.includes('maarif') },
  egitim: { label: '📚 Eğitim Bilimleri', match: (t) => t.includes('egitim_only') || t.includes('egitim') },
  inkilap: { label: '🇹🇷 İnkılap & Tarih', match: (t) => t.includes('inkilap') || t.includes('gk_tarih') },
  cografya: { label: '🗺️ Coğrafya & GK', match: (t) => t.includes('gk_cografya') || t.includes('gk_yurttaslik') || t.includes('gk') },
  all: { label: '🎲 Karma Deneme', match: () => true }
};

function cleanDmQuestion(q) {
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

async function sendDmQuizMenu(token, chatId) {
  await tgCall(token, 'sendMessage', {
    chat_id: chatId,
    text:
      '🎯 <b>EKYSrota 2027 Kişisel Quiz Botu</b>\n\n' +
      'Seçtiğiniz dersten <b>10 soruluk özel mini deneme</b> anında başlar!\n' +
      '• Her soruyu işaretlediğinizde <b>anında açıklama</b> ve <b>sonraki soru</b> otomatik gelir.\n' +
      '• 10. soruda <b>kişisel başarı karneniz</b> hesaplanır.\n\n' +
      '👇 Aşağıdan bir kategori seçin:',
    parse_mode: 'HTML',
    reply_markup: dmQuizCategoryKeyboard()
  });
}

async function sendDmQuizQuestion(token, chatId, userId, session) {
  const { quizzes } = getPool();
  const qIdx = session.indices[session.idx];
  const item = quizzes[qIdx];
  if (!item) return;

  const num = session.idx + 1;
  const total = session.total;
  let qText;

  if (item.img) {
    await tgCall(token, 'sendPhoto', {
      chat_id: chatId,
      photo: `https://ekysrota.web.app/q_cards/${item.img}`,
      protect_content: true
    });
    qText = `📌 [${num}/${total}] Yukarıdaki sorunun doğru cevabı hangisidir?`;
  } else {
    if (item.mapImg) {
      await tgCall(token, 'sendPhoto', {
        chat_id: chatId,
        photo: `https://ekysrota.web.app/${String(item.mapImg).replace(/^\/+/, '')}`,
        protect_content: true
      });
    }
    const cleanQ = cleanDmQuestion(item.q);
    const prefix = `[${num}/${total}] `;
    qText = (prefix + cleanQ).length <= 300 ? prefix + cleanQ : cleanQ.slice(0, 300);
  }

  const pollRes = await tgCall(token, 'sendPoll', {
    chat_id: chatId,
    question: qText,
    options: item.o.map((t) => ({ text: t })),
    is_anonymous: false,
    type: 'quiz',
    correct_option_id: item.a,
    explanation: addWatermark(item.e),
    protect_content: true
  });
  const pollId = pollRes && pollRes.result && pollRes.result.poll && pollRes.result.poll.id;
  if (pollId) {
    await saveDmPollMeta(pollId, userId, item.a);
  }
}

async function startDmQuiz(token, chatId, userId, catKey) {
  const cat = DM_QUIZ_CATS[catKey] || DM_QUIZ_CATS.all;
  const { quizzes } = getPool();
  const matched = [];
  for (let i = 0; i < quizzes.length; i++) {
    const tags = Array.isArray(quizzes[i].t) ? quizzes[i].t : [];
    if (cat.match(tags)) matched.push(i);
  }
  const source = matched.length >= 10 ? matched : quizzes.map((_, i) => i);
  const picked = pickRandomIndices(source, 10);
  const session = {
    cat: catKey,
    catLabel: cat.label,
    indices: picked,
    idx: 0,
    correct: 0,
    total: picked.length,
    lastPollId: '',
    startedAt: Date.now()
  };
  await saveDmQuizSession(userId, session);
  await tgCall(token, 'sendMessage', {
    chat_id: chatId,
    text: `🚀 <b>${cat.label} — ${picked.length} Soruluk Kişisel Quiz Başladı!</b>\n<i>Soruyu işaretlediğinizde bir sonraki soru otomatik gelir. Başarılar hocam!</i>`,
    parse_mode: 'HTML'
  });
  await sendDmQuizQuestion(token, chatId, userId, session);
}

async function handleDmPollAnswer(token, pollAnswer) {
  const pollId = String(pollAnswer.poll_id || '');
  if (!pollId) return false;
  const dmMeta = await getDmPollMeta(pollId);
  if (!dmMeta) return false;

  const optionIds = Array.isArray(pollAnswer.option_ids) ? pollAnswer.option_ids : [];
  if (!optionIds.length) return true;

  const userId = dmMeta.userId;
  const session = await getDmQuizSession(userId);
  if (!session || session.lastPollId === pollId || session.idx >= session.total) {
    return true;
  }

  const isCorrect = optionIds[0] === dmMeta.correctOptionId;
  session.idx += 1;
  if (isCorrect) session.correct += 1;
  session.lastPollId = pollId;
  await saveDmQuizSession(userId, session);

  if (session.idx < session.total) {
    await sendDmQuizQuestion(token, userId, userId, session);
  } else {
    const pct = Math.round((session.correct / Math.max(session.total, 1)) * 100);
    const badge = pct >= 90 ? '🏆 Şampiyon Performans!' : pct >= 70 ? '🔥 Çok İyi Gidiyorsunuz!' : pct >= 50 ? '💪 Güzel Başlangıç, Devam!' : '📚 Tekrarla Hızla Yükselir!';
    await tgCall(token, 'sendMessage', {
      chat_id: userId,
      text:
        `🎯 <b>KİŞİSEL QUİZ KARNESİ — ${session.catLabel}</b>\n\n` +
        `✅ <b>Doğru:</b> ${session.correct} / ${session.total}\n` +
        `❌ <b>Yanlış:</b> ${session.total - session.correct}\n` +
        `📊 <b>Başarı Oranı:</b> %${pct}\n\n` +
        `${badge}\n\n` +
        `🌐 Tüm <b>3.897+</b> sorunun 4 parçalı çözümlü soru bankası için uygulamamızı deneyin!`,
      parse_mode: 'HTML',
      disable_web_page_preview: true,
      reply_markup: {
        inline_keyboard: [
          [{ text: '🔄 Yeni 10 Soruluk Quiz Başlat', callback_data: 'dmq_menu' }],
          [
            { text: '🌐 3.897+ Soru Bankası', url: 'https://ekysrota.web.app' },
            { text: '💬 Canlı Grup (20:00)', url: 'https://t.me/ekysrota_sohbet' }
          ]
        ]
      }
    });
  }
  return true;
}

function pickRandom(arr) {
  return arr[Math.floor(Math.random() * arr.length)];
}

async function sendQuiz(token, chatId) {
  const { quizzes } = getPool();
  const item = pickRandom(quizzes);
  await tgCall(token, 'sendPoll', {
    chat_id: chatId,
    question: cleanDmQuestion(item.q).slice(0, 300),
    options: item.o.map((t) => ({ text: t })),
    is_anonymous: true,
    type: 'quiz',
    correct_option_id: item.a,
    explanation: addWatermark(item.e),
    protect_content: true,
  });
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function handlePaketCommand(token, ownerId, msg, chatId, text) {
  const adminChatId = String(ownerId || '1127831335');
  const senderId = String((msg.from && msg.from.id) || '');
  if (senderId !== adminChatId) {
    await tgCall(token, 'sendMessage', {
      chat_id: chatId,
      text: '🔒 Bu komut sadece yönetici içindir. Kişisel 10 soruluk quiz için /quiz yazabilirsiniz!'
    });
    return;
  }

  const args = text.replace(/^\/paket(@\w+)?\s*/i, '').trim().split(/\s+/).filter(Boolean);
  let catKey = 'all';
  let count = 20;
  for (const a of args) {
    if (/^\d+$/.test(a)) {
      const n = parseInt(a, 10);
      if (n >= 5 && n <= 30) count = n;
    } else {
      const low = a.toLowerCase();
      if (low === 'karma' || low === 'all') catKey = 'all';
      else if (DM_QUIZ_CATS[low]) catKey = low;
    }
  }

  const cat = DM_QUIZ_CATS[catKey] || DM_QUIZ_CATS.all;
  const { quizzes } = getPool();
  // @QuizBot'a doğrudan iletilebilmesi için görselsiz ve 300 karakter sınırına uyan temiz soruları seç
  const eligible = [];
  for (let i = 0; i < quizzes.length; i++) {
    const q = quizzes[i];
    if (q.img || q.mapImg) continue;
    const cleanQ = cleanDmQuestion(q.q);
    if (!cleanQ || cleanQ.length > 295) continue;
    const tags = Array.isArray(q.t) ? q.t : [];
    if (cat.match(tags)) eligible.push(i);
  }

  const picked = pickRandomIndices(eligible, count);
  if (!picked.length) {
    await tgCall(token, 'sendMessage', { chat_id: chatId, text: '⚠️ Bu kategoride uygun soru bulunamadı.' });
    return;
  }

  await tgCall(token, 'sendMessage', {
    chat_id: chatId,
    text: `📦 <b>@QuizBot Aktarım Paketi Hazırlanıyor...</b>\n📚 ${cat.label} • <b>${picked.length} Soru</b> (iletilebilir, @ekysrota filigranlı)`,
    parse_mode: 'HTML'
  });

  const letters = ['A', 'B', 'C', 'D', 'E'];
  const keyParts = [];
  let sent = 0;
  for (let i = 0; i < picked.length; i++) {
    const item = quizzes[picked[i]];
    if (i > 0) await sleep(280);
    const r = await tgCall(token, 'sendPoll', {
      chat_id: chatId,
      question: cleanDmQuestion(item.q).slice(0, 300),
      options: item.o.map((t) => ({ text: String(t).slice(0, 100) })),
      is_anonymous: true,
      type: 'quiz',
      correct_option_id: item.a,
      explanation: addWatermark(item.e),
      protect_content: false,
      disable_notification: true
    });
    if (r && r.ok) {
      sent += 1;
      keyParts.push(`${sent})${letters[item.a] || (item.a + 1)}`);
    }
  }

  await tgCall(token, 'sendMessage', {
    chat_id: chatId,
    text:
      `✅ <b>${sent}/${picked.length} soru hazır!</b>\n\n` +
      `🔑 <b>Hızlı Cevap Anahtarı:</b>\n<code>${keyParts.join(' • ')}</code>\n\n` +
      `👉 <b>@QuizBot'a aktarmak için:</b>\n` +
      `1) @QuizBot'ta <code>/newquiz</code> yazıp başlık/açıklama gir\n` +
      `2) Yukarıdaki <b>${sent} anketi toplu seç → İlet (Forward) → @QuizBot</b>\n` +
      `3) Yukarıdaki cevap anahtarına bakarak doğru şıkları hızlıca işaretle → <code>/done</code>! 🚀`,
    parse_mode: 'HTML'
  });
}

async function handleCanliCommand(token, ownerId, msg, chatId, text) {
  const adminChatId = String(ownerId || '1127831335');
  const senderId = String((msg.from && msg.from.id) || '');
  if (senderId !== adminChatId) {
    await tgCall(token, 'sendMessage', {
      chat_id: chatId,
      text: '🔒 Canlı süreli yarışma sadece yönetici tarafından başlatılabilir. Kendi başınıza çözmek için /quiz yazabilirsiniz!'
    });
    return;
  }

  const args = text.replace(/^\/canli(@\w+)?\s*/i, '').trim().split(/\s+/).filter(Boolean);
  if (args[0] && /^(dur|stop|iptal|bitir)$/i.test(args[0])) {
    const activeSid = await getActiveLiveChat(chatId);
    if (activeSid) {
      const sess = await getLiveSession(activeSid);
      if (sess) {
        sess.active = false;
        await saveLiveSession(activeSid, sess);
      }
      await setActiveLiveChat(chatId, '');
      await tgCall(token, 'sendMessage', {
        chat_id: chatId,
        text: '🛑 Aktif canlı yarışma durduruldu (mevcut soru süresi bitince yeni soru gelmeyecektir).'
      });
    } else {
      await tgCall(token, 'sendMessage', {
        chat_id: chatId,
        text: 'ℹ️ Bu sohbette şu an aktif canlı yarışma bulunmuyor.'
      });
    }
    return;
  }

  let cat = 'karma';
  let count = 10;
  let sec = 35;
  for (const a of args) {
    if (/^\d+$/.test(a)) {
      const n = parseInt(a, 10);
      if (n >= 3 && n <= 40) count = n;
    } else if (/^(\d+)s$/i.test(a)) {
      const s = parseInt(a, 10);
      if (s >= 15 && s <= 45) sec = s;
    } else {
      const low = a.toLowerCase();
      if (['mevzuat', 'maarif', 'egitim', 'inkilap', 'cografya', 'karma', 'all'].includes(low)) {
        cat = low;
      }
    }
  }

  const key = process.env.CRON_SECRET || token.slice(0, 16);
  const qs = new URLSearchParams({
    action: 'start',
    chatId: String(chatId),
    cat,
    count: String(count),
    sec: String(sec),
    key
  }).toString();
  const url = `https://ekysrota.vercel.app/api/live-quiz?${qs}`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 3000);
  try {
    await fetch(url, { method: 'GET', signal: controller.signal });
  } catch (_) {
    // 3s handoff; live-quiz function continues running asynchronously
  } finally {
    clearTimeout(timer);
  }
}

async function sendWelcomeAndNotify(token, ownerId, chatId, user) {
  if (!user || user.is_bot) return;
  const firstName = String(user.first_name || 'Hocam').replace(/[<>&]/g, '');
  const fullName = [user.first_name, user.last_name].filter(Boolean).join(' ').trim() || firstName;
  const uname = user.username ? ` (@${user.username})` : '';

  await tgCall(token, 'sendMessage', {
    chat_id: chatId,
    text:
      `👋 Hoş geldiniz <b>${firstName}</b>!\n\n` +
      `<b>EKYSrota 2027 Canlı Yarışma Grubuna Katıldınız (3 maddede):</b>\n` +
      `• ☀️ <b>Gündüz 10:30 &amp; 15:30:</b> 2×20 soruluk canlı süreli test (40 sn)\n` +
      `• 🔥 <b>Akşam 19:30 &amp; 20:00:</b> 2×40 = 80 soruluk gerçek EKYS canlı denemesi &amp; 20:28 genel sıralama\n` +
      `• 🎯 <b>7/24 Kişisel Quiz Botu:</b> @ekysrota_yayin_bot sohbetine <code>/quiz</code> yazıp istediğiniz an 10 soru çözebilirsiniz\n\n` +
      `👇 Hemen başlamak için <b>ücretsiz 657 DMK Renkli Özet PDF</b> ve <b>20 soruluk deneme</b>:`,
    parse_mode: 'HTML',
    disable_web_page_preview: true,
    reply_markup: {
      inline_keyboard: [
        [{ text: '📘 Ücretsiz 657 DMK Renkli Özet PDF', url: 'https://ekysrota.web.app/pdfs/EKYSrota_2027_01_657_DMK_Ozet.pdf' }],
        [
          { text: '🎯 7/24 Kişisel Quiz (/quiz)', url: 'https://t.me/ekysrota_yayin_bot' },
          { text: '🎁 20 Soru Ücretsiz Deneme', url: 'https://ekysrota.web.app' }
        ]
      ]
    }
  });

  // Yöneticinin özel sohbetine anlık yeni üye bildirimi
  try {
    const adminId = String(ownerId || '1127831335');
    const cntRes = await tgCall(token, 'getChatMemberCount', { chat_id: chatId });
    const cnt = (cntRes && cntRes.result) ? cntRes.result : '?';
    await tgCall(token, 'sendMessage', {
      chat_id: adminId,
      text: `👋 <b>Gruba Yeni Üye Katıldı!</b>\n👤 ${fullName.replace(/[<>&]/g, '')}${uname}\n👥 Grup: <b>${cnt}/50</b>`,
      parse_mode: 'HTML'
    });
  } catch (_) {}
}

async function sendHap(token, chatId) {
  const { haps } = getPool();
  const item = pickRandom(haps);
  await tgCall(token, 'sendMessage', {
    chat_id: chatId,
    text: `💊 <b>EKYS 2027 HAP BİLGİ — ${item.l}</b>\n\n${item.b}\n\n📲 @ekysrota | 🌐 https://ekysrota.web.app`,
    parse_mode: 'HTML',
    disable_web_page_preview: true,
  });
}

module.exports = async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(200).json({ ok: true, service: 'EKYSrota Telegram Bot Webhook (Gemini Ready)' });
  }

  const token = process.env.TELEGRAM_BOT_TOKEN;
  const geminiKey = process.env.GEMINI_API_KEY || '';
  const ownerId = process.env.OWNER_CHAT_ID || '';
  if (!token) {
    return res.status(500).json({ ok: false, error: 'Missing TELEGRAM_BOT_TOKEN' });
  }

  try {
    const update = req.body || {};

    // Anket yanıtlarını (poll_answer) sırayla canlı süreli yarışma -> kişisel DM quiz -> grup liderlik tablosu olarak işle
    if (update.poll_answer) {
      const handledLive = await recordLivePollAnswer(update.poll_answer).catch((e) => {
        console.error('live poll_answer err:', e);
        return false;
      });
      if (!handledLive) {
        const handledDm = await handleDmPollAnswer(token, update.poll_answer).catch((e) => {
          console.error('dm poll_answer err:', e);
          return false;
        });
        if (!handledDm) {
          await recordPollAnswer(update.poll_answer).catch((e) => console.error('poll_answer err:', e));
        }
      }
      return res.status(200).json({ ok: true });
    }

    if (update.callback_query) {
      const cq = update.callback_query;
      const chatId = cq.message && cq.message.chat && cq.message.chat.id;
      const userId = cq.from && cq.from.id ? String(cq.from.id) : String(chatId || '');
      const data = cq.data || '';
      await tgCall(token, 'answerCallbackQuery', { callback_query_id: cq.id });
      if (chatId) {
        if (data === 'dmq_menu') await sendDmQuizMenu(token, chatId);
        else if (data.startsWith('dmq_start_')) await startDmQuiz(token, chatId, userId, data.replace('dmq_start_', ''));
        else if (data === 'quiz_1') await sendQuiz(token, chatId);
        else if (data === 'hap_1') await sendHap(token, chatId);
      }
      return res.status(200).json({ ok: true });
    }

    // Gruba yeni üye katıldığında (sessiz/kanal üzerinden katılanlar dahil) chat_member olayıyla karşıla ve yöneticiye bildir
    if (update.chat_member && update.chat_member.chat) {
      const cm = update.chat_member;
      const cType = cm.chat.type;
      if (cType === 'group' || cType === 'supergroup') {
        const oldStatus = cm.old_chat_member && cm.old_chat_member.status;
        const newStatus = cm.new_chat_member && cm.new_chat_member.status;
        const user = cm.new_chat_member && cm.new_chat_member.user;
        if ((oldStatus === 'left' || oldStatus === 'kicked') && newStatus === 'member' && user && !user.is_bot) {
          await sendWelcomeAndNotify(token, ownerId, cm.chat.id, user).catch((e) => console.error('welcome err:', e));
        }
      }
      return res.status(200).json({ ok: true });
    }

    const msg = update.message;
    if (!msg || !msg.chat) {
      return res.status(200).json({ ok: true });
    }

    // Bağlı kanaldan tartışma grubuna otomatik iletilen gönderilerin Telegram tarafından sabitlenmesini kaldır
    if (msg.is_automatic_forward && msg.message_id) {
      try {
        await tgCall(token, 'unpinChatMessage', { chat_id: msg.chat.id, message_id: msg.message_id });
      } catch (unpinErr) {
        console.error('Auto-unpin error:', unpinErr);
      }
      return res.status(200).json({ ok: true, unpinned: msg.message_id });
    }

    // new_chat_members olayı artık yukarıdaki chat_member olayından tek seferlik (çift mesaj olmadan) karşılanıyor
    if ((msg.chat.type === 'group' || msg.chat.type === 'supergroup') && Array.isArray(msg.new_chat_members) && msg.new_chat_members.length) {
      return res.status(200).json({ ok: true });
    }

    if (!msg.text) {
      return res.status(200).json({ ok: true });
    }

    const chatId = msg.chat.id;
    const chatType = msg.chat.type;
    const text = msg.text.trim();
    const fromName = [msg.from && msg.from.first_name, msg.from && msg.from.last_name].filter(Boolean).join(' ') || 'Öğretmen';

    if (chatType === 'private') {
      if (text === '/id') {
        await tgCall(token, 'sendMessage', { chat_id: chatId, text: `Telegram Chat ID'niz: <code>${chatId}</code>`, parse_mode: 'HTML' });
        return res.status(200).json({ ok: true });
      }
      if (/^\/pro(\s+|$)/i.test(text)) {
        const adminChatId = String(ownerId || '1127831335');
        if (String(chatId) !== adminChatId) {
          await tgCall(token, 'sendMessage', {
            chat_id: chatId,
            text: '🔑 EKYSrota Pro üyelik ve aktivasyon kodu almak için yöneticimize yazabilirsiniz: @ekysrotadestek'
          });
          return res.status(200).json({ ok: true });
        }
        const target = text.replace(/^\/pro\s*/i, '').trim().toLowerCase();
        if (!target || target.length < 3) {
          await tgCall(token, 'sendMessage', {
            chat_id: chatId,
            text: 'Kullanım: <code>/pro ornek@mail.com</code> veya <code>/pro kullaniciadi</code>',
            parse_mode: 'HTML'
          });
          return res.status(200).json({ ok: true });
        }
        const code = makeProCode(token, target);
        await tgCall(token, 'sendMessage', {
          chat_id: chatId,
          text:
            `👑 <b>EKYSrota Pro Aktivasyon Kodu Hazır!</b>\n\n` +
            `👤 <b>Kullanıcı / E-posta:</b> <code>${target}</code>\n` +
            `🔑 <b>Aktivasyon Kodu:</b> <code>${code}</code>\n\n` +
            `<i>Üyeye iletebileceğiniz hazır mesaj:</i>\n` +
            `EKYSrota 2027 Pro aktivasyon bilgileriniz:\n` +
            `• E-posta / Ad: ${target}\n` +
            `• Aktivasyon Kodu: ${code}\n` +
            `• Giriş: https://ekysrota.web.app (Ücretsiz Tanıtım → Pro'ya Geç → Aktivasyon Kodu Gir)`,
          parse_mode: 'HTML',
          disable_web_page_preview: true
        });
        return res.status(200).json({ ok: true });
      }
      if (/^\/paket(@\w+)?(\s+|$)/i.test(text)) {
        await handlePaketCommand(token, ownerId, msg, chatId, text);
        return res.status(200).json({ ok: true });
      }
      if (/^\/canli(@\w+)?(\s+|$)/i.test(text)) {
        await handleCanliCommand(token, ownerId, msg, chatId, text);
        return res.status(200).json({ ok: true });
      }
      if (/^\/quiz(@\w+)?$/i.test(text)) {
        await sendDmQuizMenu(token, chatId);
        return res.status(200).json({ ok: true });
      }
      if (text === '/hap') {
        await sendHap(token, chatId);
        return res.status(200).json({ ok: true });
      }
      if (/^\/siralama(@\w+)?$/i.test(text)) {
        const lbMsg = await buildLeaderboardMessage(todayTrtKey(), 'ANLIK CANLI TEST SIRALAMASI');
        await tgCall(token, 'sendMessage', {
          chat_id: chatId,
          text: lbMsg || '📊 Bugün henüz canlı test puanı kaydedilmedi. 20:00 / 20:20 / 20:40 / 21:00 turlarında sorular cevaplandıkça sıralama burada güncellenir!',
          parse_mode: 'HTML',
          disable_web_page_preview: true
        });
        return res.status(200).json({ ok: true });
      }

      const isGreeting = /^(\/start|\/menu|merhaba|selam|slm|mrb|hey|iyi akşamlar|günaydın)/i.test(text);
      if (isGreeting) {
        await tgCall(token, 'sendMessage', {
          chat_id: chatId,
          text: `👋 Hoş geldiniz <b>${fromName}</b>!\n\n<b>EKYSrota 2027</b> yapay zekâ destekli asistanına ulaştınız.\n💬 657 DMK, Anayasa, Maarif Modeli, Eğitim Bilimleri veya Tarih ile ilgili <b>istediğiniz soruyu doğrudan buraya yazabilirsiniz</b> veya aşağıdaki butonları kullanabilirsiniz:`,
          parse_mode: 'HTML',
          reply_markup: menuKeyboard(),
        });
        return res.status(200).json({ ok: true });
      }

      if (geminiKey) {
        try {
          await tgCall(token, 'sendChatAction', { chat_id: chatId, action: 'typing' });
          const aiReply = await askGemini(geminiKey, text);
          await tgCall(token, 'sendMessage', {
            chat_id: chatId,
            text: `🤖 <b>EKYSrota AI Asistan:</b>\n\n${aiReply}`,
            parse_mode: 'HTML',
            reply_markup: menuKeyboard(),
          });
          return res.status(200).json({ ok: true });
        } catch (aiErr) {
          console.error('Gemini error:', aiErr);
        }
      }

      if (ownerId && String(chatId) !== String(ownerId)) {
        await tgCall(token, 'sendMessage', {
          chat_id: ownerId,
          text: `📩 <b>Bot Mesajı</b> (${fromName}):\n${text}`,
          parse_mode: 'HTML',
        });
      }
      await tgCall(token, 'sendMessage', {
        chat_id: chatId,
        text: '✅ Mesajınız alındı. Aşağıdan anında soru veya hap bilgi çözebilirsiniz:',
        reply_markup: menuKeyboard(),
      });
    } else if (chatType === 'group' || chatType === 'supergroup') {
      if (/^\/canli(@\w+)?(\s+|$)/i.test(text)) {
        await handleCanliCommand(token, ownerId, msg, chatId, text);
        return res.status(200).json({ ok: true });
      }
      if (/^\/siralama(@ekysrota_yayin_bot)?$/i.test(text)) {
        const lbMsg = await buildLeaderboardMessage(todayTrtKey(), 'ANLIK CANLI TEST SIRALAMASI');
        await tgCall(token, 'sendMessage', {
          chat_id: chatId,
          text: lbMsg || '📊 Bu turdan itibaren cevaplanan tüm sorular otomatik puanlanacak! İlk sonuçlar birazdan burada olacak 🏆',
          parse_mode: 'HTML',
          disable_web_page_preview: true
        });
        return res.status(200).json({ ok: true });
      }
      const mentioned = /@ekysrota_yayin_bot\b/i.test(text);
      const replyToBot = msg.reply_to_message && msg.reply_to_message.from && msg.reply_to_message.from.is_bot;
      if (mentioned || replyToBot) {
        const cleanQ = text.replace(/@ekysrota_yayin_bot\b/gi, '').trim();
        if (geminiKey && cleanQ.length >= 4) {
          try {
            const aiReply = await askGemini(geminiKey, cleanQ);
            await tgCall(token, 'sendMessage', {
              chat_id: chatId,
              reply_to_message_id: msg.message_id,
              text: `🤖 <b>EKYSrota AI Asistan:</b>\n\n${aiReply}`,
              parse_mode: 'HTML',
              reply_markup: menuKeyboard(),
            });
            return res.status(200).json({ ok: true });
          } catch (aiErr) {
            console.error('Group Gemini error:', aiErr);
          }
        }
        await tgCall(token, 'sendMessage', {
          chat_id: chatId,
          reply_to_message_id: msg.message_id,
          text: '📚 <b>EKYSrota 2027</b> asistanına özelden de istediğiniz tüm EKYS sorularını sorabilirsiniz:',
          parse_mode: 'HTML',
          reply_markup: menuKeyboard(),
        });
      }
    }

    return res.status(200).json({ ok: true });
  } catch (err) {
    console.error('Webhook error:', err);
    return res.status(200).json({ ok: true });
  }
};
