const fs = require('fs');
const path = require('path');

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

function menuKeyboard() {
  return {
    inline_keyboard: [
      [
        { text: '🌐 EKYSrota Uygulaması', url: 'https://ekysrota.web.app' },
        { text: '📢 Soru Kanalı', url: 'https://t.me/ekysrota' }
      ],
      [
        { text: '🎯 Hemen 1 Quiz Gönder', callback_data: 'quiz_1' },
        { text: '💊 Günün Hap Bilgisi', callback_data: 'hap_1' }
      ],
      [
        { text: '📩 Gökhan Hoca\'ya Mesaj İlet', callback_data: 'contact_owner' }
      ]
    ]
  };
}

function pickRandom(arr) {
  return arr[Math.floor(Math.random() * arr.length)];
}

async function sendQuiz(token, chatId) {
  const { quizzes } = getPool();
  const item = pickRandom(quizzes);
  await tgCall(token, 'sendPoll', {
    chat_id: chatId,
    question: item.q,
    options: item.o.map((t) => ({ text: t })),
    is_anonymous: true,
    type: 'quiz',
    correct_option_id: item.a,
    explanation: item.e,
  });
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
    return res.status(200).json({ ok: true, service: 'EKYSrota Telegram Bot Webhook' });
  }

  const token = process.env.TELEGRAM_BOT_TOKEN;
  const ownerId = process.env.OWNER_CHAT_ID || '';
  if (!token) {
    return res.status(500).json({ ok: false, error: 'Missing TELEGRAM_BOT_TOKEN' });
  }

  try {
    const update = req.body || {};

    // 1. Button callbacks
    if (update.callback_query) {
      const cq = update.callback_query;
      const chatId = cq.message && cq.message.chat && cq.message.chat.id;
      const data = cq.data || '';
      await tgCall(token, 'answerCallbackQuery', { callback_query_id: cq.id });
      if (chatId) {
        if (data === 'quiz_1') {
          await sendQuiz(token, chatId);
        } else if (data === 'hap_1') {
          await sendHap(token, chatId);
        } else if (data === 'contact_owner') {
          await tgCall(token, 'sendMessage', {
            chat_id: chatId,
            text: '✍️ Sorunuzu veya önerinizi doğrudan buraya yazıp gönderebilirsiniz; Gökhan Hoca\'ya iletilecektir.',
          });
        }
      }
      return res.status(200).json({ ok: true });
    }

    // 2. Incoming text messages
    const msg = update.message;
    if (!msg || !msg.chat || !msg.text) {
      return res.status(200).json({ ok: true });
    }

    const chatId = msg.chat.id;
    const chatType = msg.chat.type;
    const text = msg.text.trim();
    const fromName = [msg.from && msg.from.first_name, msg.from && msg.from.last_name].filter(Boolean).join(' ') || 'Öğretmen';
    const username = msg.from && msg.from.username ? `@${msg.from.username}` : `id:${msg.from && msg.from.id}`;

    if (chatType === 'private') {
      if (text === '/id') {
        await tgCall(token, 'sendMessage', { chat_id: chatId, text: `Telegram Chat ID'niz: <code>${chatId}</code>`, parse_mode: 'HTML' });
        return res.status(200).json({ ok: true });
      }
      if (text === '/quiz') {
        await sendQuiz(token, chatId);
        return res.status(200).json({ ok: true });
      }
      if (text === '/hap') {
        await sendHap(token, chatId);
        return res.status(200).json({ ok: true });
      }

      const isGreeting = /^(\/start|\/menu|merhaba|selam|slm|mrb|hey|iyi akşamlar|günaydın)/i.test(text);
      if (isGreeting) {
        await tgCall(token, 'sendMessage', {
          chat_id: chatId,
          text: `👋 Hoş geldiniz <b>${fromName}</b>!\n\n<b>EKYSrota 2027</b> asistanına ulaştınız. Aşağıdaki butonlardan ücretsiz soru bankasına geçebilir, anında quiz veya hap bilgi çözebilirsiniz:`,
          parse_mode: 'HTML',
          reply_markup: menuKeyboard(),
        });
      } else {
        if (ownerId && String(chatId) !== String(ownerId)) {
          await tgCall(token, 'sendMessage', {
            chat_id: ownerId,
            text: `📩 <b>Bot Mesajı</b>\n👤 ${fromName} (${username})\n💬 ${text}`,
            parse_mode: 'HTML',
          });
        }
        await tgCall(token, 'sendMessage', {
          chat_id: chatId,
          text: '✅ Mesajınız Gökhan Hoca\'ya iletildi; en kısa sürede dönüş yapılacaktır.\n\nBu arada aşağıdan anında soru veya hap bilgi çözebilirsiniz:',
          reply_markup: menuKeyboard(),
        });
      }
    } else if (chatType === 'group' || chatType === 'supergroup') {
      // In discussion groups, reply only when mentioned or explicitly asking about app/link/quiz
      if (/@ekysrota_yayin_bot\b/i.test(text) || /\b(ekysrota|uygulama linki|program linki)\b/i.test(text)) {
        await tgCall(token, 'sendMessage', {
          chat_id: chatId,
          reply_to_message_id: msg.message_id,
          text: '📚 <b>EKYSrota 2027</b> ücretsiz soru bankası ve kanal bağlantıları aşağıdadır:',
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
