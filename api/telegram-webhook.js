const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { recordPollAnswer, buildLeaderboardMessage, todayTrtKey } = require('./_tg-leaderboard');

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
        { text: '🌐 EKYSrota Uygulaması', url: 'https://ekysrota.web.app' },
        { text: '📢 Soru Kanalı', url: 'https://t.me/ekysrota' }
      ],
      [
        { text: '🎯 Hemen 1 Quiz Gönder', callback_data: 'quiz_1' },
        { text: '💊 Günün Hap Bilgisi', callback_data: 'hap_1' }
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
    protect_content: true,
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

    // Canlı test anket yanıtlarını (poll_answer) otomatik puanla ve Firestore'a kaydet
    if (update.poll_answer) {
      await recordPollAnswer(update.poll_answer).catch((e) => console.error('poll_answer err:', e));
      return res.status(200).json({ ok: true });
    }

    if (update.callback_query) {
      const cq = update.callback_query;
      const chatId = cq.message && cq.message.chat && cq.message.chat.id;
      const data = cq.data || '';
      await tgCall(token, 'answerCallbackQuery', { callback_query_id: cq.id });
      if (chatId) {
        if (data === 'quiz_1') await sendQuiz(token, chatId);
        else if (data === 'hap_1') await sendHap(token, chatId);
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

    // Gruba yeni üye katıldığında otomatik sıcak karşılama
    if ((msg.chat.type === 'group' || msg.chat.type === 'supergroup') && Array.isArray(msg.new_chat_members) && msg.new_chat_members.length) {
      const humans = msg.new_chat_members.filter((m) => m && !m.is_bot);
      if (humans.length) {
        const names = humans.map((m) => m.first_name || 'Hocam').join(', ');
        await tgCall(token, 'sendMessage', {
          chat_id: msg.chat.id,
          text:
            `👋 Hoş geldiniz <b>${names}</b>!\n\n` +
            `<b>Bu grup ne işe yarar? (3 maddede)</b>\n` +
            `• 📚 <b>Gündüz:</b> Hap bilgi kartları, infografikler ve Pzt/Çar/Cum 6 slaytlık özetler\n` +
            `• 🏆 <b>Her Akşam 20:00–21:20:</b> 40 soruluk canlı EKYS 2027 denemesi ve sıralama\n` +
            `• 🎁 <b>Her Pazar:</b> Ücretsiz tek sayfa A4 özet PDF hediyesi\n\n` +
            `💬 Takıldığınız soruyu veya çalıştığınız konuyu çekinmeden yazabilirsiniz!\n` +
            `👇 Hemen başlamak için <b>ücretsiz 657 DMK özet PDF</b> ve <b>20 soruluk deneme</b>:`,
          parse_mode: 'HTML',
          disable_web_page_preview: true,
          reply_markup: {
            inline_keyboard: [
              [{ text: '📘 Ücretsiz 657 DMK Özet PDF', url: 'https://ekysrota.web.app/pdfs/01_657_DMK_Ozet.pdf' }],
              [
                { text: '🎁 20 Soru Ücretsiz Deneme', url: 'https://ekysrota.web.app' },
                { text: '🤖 7/24 AI Asistan', url: 'https://t.me/ekysrota_yayin_bot' }
              ]
            ]
          }
        });
      }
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
      if (text === '/quiz') {
        await sendQuiz(token, chatId);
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
