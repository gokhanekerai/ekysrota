const fs = require('fs');
const path = require('path');

const GRAPH_BASE = 'https://graph.facebook.com/v21.0';
const PUBLIC_REEL_BASE = 'https://ekysrota.web.app/reels';

const CAPTIONS = [
  '🎯 2027 MEB EKYS 14 Saniyelik Hızlı Test!\n\n⏱️ Süre bitmeden cevabını yorumlara yaz, bakalım kaç kişi doğru bilecek? 👇\n\n📚 3.423+ çözümlü güncel soru, 2019–2026 çıkmış sınavlar ve her akşam 20:30 canlı denemeler biyografideki linkte (ekysrota.web.app) 🚀\n\n#ekys #ekys2027 #mebekys #muduryardimciligi #okulmuduru #egitimbilimleri #maarifmodeli #mevzuat #ogretmen #ekysrota',
  '⚖️ Sınavda Çıkabilecek Altın EKYS 2027 Sorusu!\n\n💡 Doğru cevabı kaç saniyede buldun? Yorumda paylaş, sınava hazırlanan meslektaşına gönder! 📩\n\n🎁 Şifresiz 20 soruluk ücretsiz deneme biyografide: ekysrota.web.app\n\n#ekys2027 #ekys #meb #yoneticiatama #657dmk #5018 #tymm #egitimyonetimi #ogretmenler #ekysrota',
  '🔥 EKYS 2027 Hazırlıkta Bugünün 14 Saniyelik Sorusu!\n\n✅ Takip et + kaydet, her gün yeni video soru ile bilgilerini taze tut!\n🌐 3.423+ soruluk akıllı soru bankası: ekysrota.web.app\n\n#ekys #ekys2027 #turkiyeyuzyilimaarifmodeli #egitimbilimleri #mevzuat #mudurluksinavi #ogretmen #ekysrota'
];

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

module.exports = async function handler(req, res) {
  const cronKey = process.env.CRON_SECRET || 'ekysrota_2027_cron';
  const providedKey = (req.query && req.query.key) || (req.headers && req.headers['x-cron-key']);
  if (providedKey !== cronKey) {
    return res.status(401).json({ ok: false, error: 'Unauthorized' });
  }

  const igUserId = process.env.IG_USER_ID;
  const igToken = process.env.IG_ACCESS_TOKEN;
  if (!igUserId || !igToken) {
    return res.status(500).json({
      ok: false,
      error: 'Missing IG_USER_ID or IG_ACCESS_TOKEN in Vercel Environment Variables'
    });
  }

  try {
    const reelDir = path.join(process.cwd(), 'api', 'reels');
    const files = fs.existsSync(reelDir)
      ? fs.readdirSync(reelDir).filter((f) => f.endsWith('.mp4')).sort()
      : ['reel_01.mp4', 'reel_02.mp4', 'reel_03.mp4', 'reel_04.mp4', 'reel_05.mp4', 'reel_06.mp4', 'reel_07.mp4'];

    const dayIdx = Math.floor(Date.now() / 86400000);
    const manualIdx = parseInt((req.query && req.query.reel) || '0', 10);
    const chosenFile = manualIdx >= 1 && manualIdx <= files.length
      ? files[manualIdx - 1]
      : files[dayIdx % files.length];

    const videoUrl = `${PUBLIC_REEL_BASE}/${chosenFile}`;
    const caption = CAPTIONS[dayIdx % CAPTIONS.length];

    // 1. Reels container oluştur
    const created = await graphPost(`/${igUserId}/media`, {
      media_type: 'REELS',
      video_url: videoUrl,
      caption,
      share_to_feed: 'true',
      access_token: igToken
    });
    const creationId = created.id;

    // 2. Meta'nın videoyu işlemesini bekle (en fazla ~42 sn)
    let statusCode = 'IN_PROGRESS';
    for (let attempt = 0; attempt < 14; attempt++) {
      await sleep(3000);
      const st = await graphGet(`/${creationId}`, {
        fields: 'status_code,status',
        access_token: igToken
      });
      statusCode = st.status_code || 'IN_PROGRESS';
      if (statusCode === 'FINISHED') break;
      if (statusCode === 'ERROR' || statusCode === 'EXPIRED') {
        throw new Error(`Container processing failed: ${JSON.stringify(st)}`);
      }
    }

    if (statusCode !== 'FINISHED') {
      return res.status(202).json({
        ok: false,
        pending: true,
        creationId,
        statusCode,
        videoUrl
      });
    }

    // 3. Reels'i yayınla
    const published = await graphPost(`/${igUserId}/media_publish`, {
      creation_id: creationId,
      access_token: igToken
    });

    return res.status(200).json({
      ok: true,
      file: chosenFile,
      videoUrl,
      creationId,
      mediaId: published.id
    });
  } catch (err) {
    console.error('instagram-cron error:', err);
    return res.status(500).json({ ok: false, error: err.message });
  }
};
