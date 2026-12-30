/**
 * EKYSrota 2027 — Türkiye Geneli Deneme #1 Sonuç Yayın Scripti
 * Kullanım:
 *   node scripts/publish_deneme_results.js --preview   (Sadece gerçek sonuçları önizle)
 *   node scripts/publish_deneme_results.js --publish   (Story JPG + 15 sn Reels MP4 üret, Hosting'e yükle, Telegram + IG Story + IG Reels + FB Video yayınla)
 */
const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

const FS_BASE = 'https://firestore.googleapis.com/v1/projects/ekysrota/databases/(default)/documents';
const GRAPH_BASE = 'https://graph.facebook.com/v25.0';
const EXAM_ID = 'tg_deneme_1';
const TOTAL_Q = 80;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function formatPublicName(raw) {
  const parts = String(raw || '').trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return 'Aday';
  const cap = (w) => w.charAt(0).toLocaleUpperCase('tr-TR') + w.slice(1).toLocaleLowerCase('tr-TR');
  if (parts.length === 1) return cap(parts[0]);
  return `${cap(parts[0])} ${parts[parts.length - 1].charAt(0).toLocaleUpperCase('tr-TR')}.`;
}

function fmtSec(s) {
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
}

function escapeHtml(s) {
  return String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

async function fetchResults() {
  const res = await fetch(`${FS_BASE}:runQuery`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      structuredQuery: {
        from: [{ collectionId: 'tg_scores' }],
        where: {
          fieldFilter: {
            field: { fieldPath: 'kind' },
            op: 'EQUAL',
            value: { stringValue: EXAM_ID }
          }
        }
      }
    })
  });
  const data = await res.json();
  return (Array.isArray(data) ? data : [])
    .map((x) => x.document)
    .filter(Boolean)
    .map((d) => {
      const f = d.fields || {};
      return {
        id: d.name.split('/').pop(),
        name: (f.name && f.name.stringValue) || 'Aday',
        city: (f.city && f.city.stringValue) || '-',
        correct: parseInt((f.correct && f.correct.integerValue) || '0', 10),
        score: Number((f.score && (f.score.doubleValue !== undefined ? f.score.doubleValue : f.score.integerValue)) || 0),
        durationSec: parseInt((f.durationSec && f.durationSec.integerValue) || '0', 10)
      };
    })
    .sort((a, b) => (b.correct - a.correct) || (a.durationSec - b.durationSec));
}

function renderStoryHtml(rows, avgScore) {
  const top3 = rows.slice(0, 3);
  const medals = ['🥇 1. SIRA', '🥈 2. SIRA', '🥉 3. SIRA'];
  const colors = ['#fef3c7;border-color:#f59e0b', '#f1f5f9;border-color:#94a3b8', '#ffedd5;border-color:#f97316'];
  const cards = top3.map((r, i) => `
    <div style="background:${colors[i].split(';')[0]};border:3px solid ${colors[i].split(':')[1]};border-radius:28px;padding:30px 36px;margin-bottom:24px;display:flex;justify-content:space-between;align-items:center;">
      <div>
        <div style="font-size:26px;font-weight:900;color:#1e293b;margin-bottom:6px;">${medals[i]}</div>
        <div style="font-size:42px;font-weight:900;color:#0f172a;">${escapeHtml(formatPublicName(r.name))}</div>
        <div style="font-size:26px;font-weight:700;color:#475569;margin-top:4px;">📍 ${escapeHtml(r.city)} • ⏱️ ${fmtSec(r.durationSec)}</div>
      </div>
      <div style="text-align:right;">
        <div style="font-size:54px;font-weight:900;color:#1d4ed8;">${r.score.toFixed(1)}</div>
        <div style="font-size:24px;font-weight:800;color:#334155;">${r.correct}/${TOTAL_Q} Doğru</div>
      </div>
    </div>
  `).join('');

  return `<!DOCTYPE html><html lang="tr"><head><meta charset="UTF-8"><style>
    *{box-sizing:border-box;margin:0;padding:0}
    body{width:1080px;height:1920px;background:#ffffff;font-family:'Segoe UI',sans-serif;color:#0f172a;padding:86px 64px;display:flex;flex-direction:column;justify-content:space-between}
  </style></head><body>
    <div style="display:flex;justify-content:space-between;align-items:center;border-bottom:3px solid #e2e8f0;padding-bottom:24px;">
      <div style="font-size:36px;font-weight:900;color:#1d4ed8;">🎯 EKYSrota 2027</div>
      <div style="background:#dcfce7;color:#15803d;font-size:24px;font-weight:800;padding:10px 24px;border-radius:999px;">RESMÎ SONUÇ İLANI</div>
    </div>
    <div style="text-align:center;">
      <div style="display:inline-block;background:#eff6ff;color:#1d4ed8;font-size:26px;font-weight:800;padding:12px 28px;border-radius:999px;margin-bottom:20px;">TÜRKİYE GENELİ ONLİNE DENEME #1</div>
      <h1 style="font-size:68px;font-weight:900;line-height:1.12;margin-bottom:16px;">ŞAMPİYONLAR<br><span style="color:#2563eb;">KÜRSÜSÜ 🏆</span></h1>
      <div style="font-size:30px;font-weight:700;color:#475569;">📊 Sınav Ortalaması: <b style="color:#0f172a;">${avgScore} Puan</b> • 🎯 Hedef: 85+</div>
    </div>
    <div>${cards || '<div style="text-align:center;font-size:34px;color:#475569;">Sonuçlar ekysrota.web.app/deneme.html adresinde!</div>'}</div>
    <div style="background:linear-gradient(135deg,#1d4ed8,#0284c7);color:#fff;border-radius:30px;padding:36px;text-align:center;">
      <div style="font-size:34px;font-weight:900;margin-bottom:12px;">👇 SEN KAÇINCI OLDUN? ÇÖZÜMLER AÇILDI!</div>
      <div style="display:inline-block;background:#fff;color:#1d4ed8;font-size:32px;font-weight:900;padding:12px 34px;border-radius:18px;">ekysrota.web.app/deneme.html</div>
    </div>
    <div style="display:flex;justify-content:space-between;font-size:25px;font-weight:800;color:#475569;border-top:2px solid #e2e8f0;padding-top:18px;">
      <div>📢 Telegram: @ekysrota_sohbet</div>
      <div>📸 @ekysrota</div>
      <div>Gökhan Eker • EKYSrota 2027</div>
    </div>
  </body></html>`;
}

async function graphPost(endpoint, params) {
  const res = await fetch(`${GRAPH_BASE}${endpoint}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(params).toString()
  });
  const data = await res.json();
  if (!res.ok || data.error) throw new Error(`Graph POST ${endpoint}: ${JSON.stringify(data)}`);
  return data;
}

async function graphGet(endpoint, params) {
  const res = await fetch(`${GRAPH_BASE}${endpoint}?${new URLSearchParams(params).toString()}`);
  const data = await res.json();
  if (!res.ok || data.error) throw new Error(`Graph GET ${endpoint}: ${JSON.stringify(data)}`);
  return data;
}

async function waitContainer(id, token, max = 24) {
  for (let i = 0; i < max; i++) {
    await sleep(2000);
    const st = await graphGet(`/${id}`, { fields: 'status_code', access_token: token });
    if (st.status_code === 'FINISHED') return true;
    if (st.status_code === 'ERROR' || st.status_code === 'EXPIRED') throw new Error(JSON.stringify(st));
  }
  return false;
}

async function main() {
  const doPublish = process.argv.includes('--publish');
  const rows = await fetchResults();
  const avgScore = rows.length
    ? (rows.reduce((s, r) => s + r.score, 0) / rows.length).toFixed(1)
    : '0.0';

  console.log(`=== EKYSrota Deneme #1 Sonuç Önizleme (${rows.length} Gerçek Katılımcı | Ort: ${avgScore}) ===`);
  rows.slice(0, 20).forEach((r, i) => {
    console.log(`${i + 1}. ${r.name} -> [${formatPublicName(r.name)}] (${r.city}) — ${r.correct}/${TOTAL_Q} (${r.score.toFixed(1)}) • ${fmtSec(r.durationSec)}`);
  });

  if (!doPublish) {
    console.log('\n[ÖNİZLEME MODU] Yayınlamak için: node scripts/publish_deneme_results.js --publish');
    return;
  }

  if (!rows.length) throw new Error('Henüz hiç katılımcı yok, yayın iptal edildi.');

  const outDir = path.join(process.cwd(), 'social_cards');
  fs.mkdirSync(outDir, { recursive: true });
  const tmpHtml = path.join(outDir, '_tmp_sonuc_story.html');
  const storyPng = path.join(outDir, '_tmp_sonuc_story.png');
  const storyJpg = path.join(outDir, 'deneme_01_sonuc_story.jpg');
  const reelMp4 = path.join(outDir, 'deneme_01_sonuc_reel.mp4');

  fs.writeFileSync(tmpHtml, renderStoryHtml(rows, avgScore), 'utf8');
  const edge = ['C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe', 'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe']
    .find((p) => fs.existsSync(p));
  if (!edge) throw new Error('Edge bulunamadı');

  execSync(`"${edge}" --headless=new --disable-gpu --hide-scrollbars --window-size=1080,1920 --screenshot="${storyPng}" "file:///${tmpHtml.replace(/\\/g, '/')}"`, { stdio: 'inherit' });
  execSync(`python -c "from PIL import Image; Image.open(r'${storyPng}').convert('RGB').save(r'${storyJpg}','JPEG',quality=93)"`, { stdio: 'inherit' });

  // 15 sn'lik dikey Reels/FB videosu (sabit görsel + hafif zoom efekti + sessiz ses kanalı / ffmpeg)
  execSync(`ffmpeg -y -loop 1 -i "${storyJpg}" -f lavfi -i anullsrc=channel_layout=stereo:sample_rate=44100 -t 14 -vf "scale=1080:1920,format=yuv420p" -c:v libx264 -preset fast -crf 22 -c:a aac -shortest "${reelMp4}"`, { stdio: 'inherit' });
  fs.unlinkSync(tmpHtml);
  fs.unlinkSync(storyPng);

  // Firebase Hosting'e yükle
  execSync('npx -y firebase-tools deploy --only hosting', { stdio: 'inherit' });

  const tgSec = JSON.parse(fs.readFileSync('C:\\Users\\basin\\.gemini\\ekysrota_tg_secret.json', 'utf8'));
  const tgToken = tgSec.bot_token || tgSec.token;
  const igSec = JSON.parse(fs.readFileSync('C:\\Users\\basin\\.gemini\\ekysrota_ig_secret.json', 'utf8'));
  const igUserId = igSec.ig_user_id || igSec.IG_USER_ID;
  const igToken = igSec.access_token || igSec.IG_ACCESS_TOKEN;
  const fbPageId = igSec.fb_page_id || igSec.FB_PAGE_ID || '1576201545574156';

  const storyUrl = 'https://ekysrota.web.app/social_cards/deneme_01_sonuc_story.jpg';
  const reelUrl = 'https://ekysrota.web.app/social_cards/deneme_01_sonuc_reel.mp4';

  // 1. Telegram (@ekysrota kanalı — bağlı @ekysrota_sohbet grubuna otomatik yansır, çift düşmez)
  const isSmall = rows.length < 10;
  const medals = ['🥇', '🥈', '🥉'];
  const tgLines = [
    isSmall
      ? '🏆 <b>EKYS 2027 TÜRKİYE GENELİ DENEME #1 — ŞAMPİYONLAR KÜRSÜSÜ</b> 🏆'
      : '🏆 <b>EKYS 2027 TÜRKİYE GENELİ DENEME #1 — DERECE TABLOSU (İLK 20)</b> 🏆',
    `📊 <i>Sınav Ortalaması: ${avgScore} Puan • 🎯 Hedef Bandı: 85+ Puan</i>\n`
  ];
  rows.slice(0, isSmall ? 3 : 20).forEach((r, i) => {
    tgLines.push(`${medals[i] || `${i + 1}.`} <b>${escapeHtml(formatPublicName(r.name))}</b> (${escapeHtml(r.city)}) — <b>${r.correct}/${TOTAL_Q}</b> • <b>${r.score.toFixed(1)} Puan</b>`);
  });
  tgLines.push('\n📖 <b>80 Sorunun Açıklamalı Çözümleri ve Kendi Sıranız Açıldı!</b> 👇');
  const tgKb = {
    inline_keyboard: [
      [{ text: '🏆 Sıralamanı & 80 Çözümü Gör', url: 'https://ekysrota.web.app/deneme.html' }],
      [{ text: '🌐 EKYSrota 2027 (3.897+ Soru)', url: 'https://ekysrota.web.app' }]
    ]
  };
  for (const chatId of ['@ekysrota']) {
    await fetch(`https://api.telegram.org/bot${tgToken}/sendPhoto`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_id: chatId, photo: storyUrl, caption: tgLines.join('\n'), parse_mode: 'HTML', reply_markup: tgKb })
    });
  }

  // 2. Instagram Story
  const stCreate = await graphPost(`/${igUserId}/media`, { media_type: 'STORIES', image_url: storyUrl, access_token: igToken });
  await waitContainer(stCreate.id, igToken, 10);
  const stPub = await graphPost(`/${igUserId}/media_publish`, { creation_id: stCreate.id, access_token: igToken });

  // 3. Instagram Reels + Facebook Video
  const reelCaption =
    `🏆 EKYS 2027 TÜRKİYE GENELİ DENEME #1 SONUÇLARI AÇIKLANDI!\n\n` +
    `📊 Sınav Ortalaması: ${avgScore} Puan • 🎯 Hedef: 85+\n` +
    `📖 Kendi sıranı ve 80 sorunun açıklamalı çözümlerini hemen gör:\n` +
    `👉 ekysrota.web.app/deneme.html\n` +
    `📢 Yeni ücretsiz denemeler & 5'li Renkli Özet PDF: Telegram @ekysrota_sohbet\n\n` +
    `#ekys2027 #mebekys #ekysdeneme #turkiyegenelideneme #ekysrota`;

  const rlCreate = await graphPost(`/${igUserId}/media`, { media_type: 'REELS', video_url: reelUrl, caption: reelCaption, share_to_feed: 'true', access_token: igToken });
  await waitContainer(rlCreate.id, igToken, 24);
  const rlPub = await graphPost(`/${igUserId}/media_publish`, { creation_id: rlCreate.id, access_token: igToken });

  let fbId = null;
  try {
    const pInfo = await graphGet(`/${fbPageId}`, { fields: 'access_token', access_token: igToken });
    const fbRes = await graphPost(`/${fbPageId}/videos`, { file_url: reelUrl, description: reelCaption, access_token: pInfo.access_token });
    fbId = fbRes.id;
  } catch (e) { console.error('FB video err:', e.message); }

  console.log(JSON.stringify({ ok: true, igStoryId: stPub.id, igReelId: rlPub.id, fbVideoId: fbId }));
}

main().catch((e) => { console.error(e.message); process.exit(1); });
