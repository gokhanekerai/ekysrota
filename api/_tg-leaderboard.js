const FS_BASE = 'https://firestore.googleapis.com/v1/projects/ekysrota/databases/(default)/documents';
const IGNORED_TG_IDS = new Set(['136817688', '1087968824', '777000']);
const DISPLAY_NAME_OVERRIDES = { '1127831335': 'Gökhan Eker' };

function isIgnoredVoter(userId, name, isBot) {
  if (isBot) return true;
  if (IGNORED_TG_IDS.has(String(userId || ''))) return true;
  if (String(name || '').trim().toLowerCase() === 'channel') return true;
  return false;
}

function todayTrtKey() {
  const nowTrt = new Date(Date.now() + 3 * 3600 * 1000);
  const y = nowTrt.getUTCFullYear();
  const m = String(nowTrt.getUTCMonth() + 1).padStart(2, '0');
  const d = String(nowTrt.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function escapeHtml(s) {
  return String(s || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

async function savePollMeta(pollId, correctOptionId, dateKey = todayTrtKey(), roundNum = 0) {
  if (!pollId) return;
  const url = `${FS_BASE}/tg_polls/${encodeURIComponent(String(pollId))}`;
  const body = {
    fields: {
      correctOptionId: { integerValue: String(correctOptionId) },
      dateKey: { stringValue: String(dateKey) },
      roundNum: { integerValue: String(Number.isFinite(Number(roundNum)) ? Number(roundNum) : 0) },
      createdAt: { integerValue: String(Date.now()) }
    }
  };
  await fetch(url, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  });
}

async function getDoc(col, id) {
  const url = `${FS_BASE}/${col}/${encodeURIComponent(String(id))}`;
  const res = await fetch(url);
  if (!res.ok) return null;
  return res.json();
}

async function queryDocsByField(col, fieldPath, stringValue) {
  try {
    const res = await fetch(`${FS_BASE}:runQuery`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        structuredQuery: {
          from: [{ collectionId: col }],
          where: {
            fieldFilter: {
              field: { fieldPath },
              op: 'EQUAL',
              value: { stringValue: String(stringValue) }
            }
          }
        }
      })
    });
    if (!res.ok) return [];
    const arr = await res.json();
    return Array.isArray(arr) ? arr.map((x) => x.document).filter(Boolean) : [];
  } catch (e) {
    console.error(`queryDocsByField ${col}.${fieldPath} err:`, e);
    return [];
  }
}

async function listAllDocs(col) {
  const all = [];
  let pageToken = '';
  for (let i = 0; i < 10; i++) {
    const q = pageToken ? `pageSize=300&pageToken=${encodeURIComponent(pageToken)}` : 'pageSize=300';
    const res = await fetch(`${FS_BASE}/${col}?${q}`);
    if (!res.ok) break;
    const data = await res.json();
    if (Array.isArray(data.documents)) all.push(...data.documents);
    if (!data.nextPageToken) break;
    pageToken = data.nextPageToken;
  }
  return all;
}

// Çakışmasız (race-condition-free) atomik kayıt: her (tarih, kullanıcı, soru) için ayrı benzersiz doküman
async function recordPollAnswer(pollAnswer) {
  if (!pollAnswer || !pollAnswer.poll_id || !pollAnswer.user) return null;
  const optionIds = Array.isArray(pollAnswer.option_ids) ? pollAnswer.option_ids : [];
  if (!optionIds.length) return null;

  const pollId = String(pollAnswer.poll_id);
  const pollDoc = await getDoc('tg_polls', pollId);
  if (!pollDoc || !pollDoc.fields) return null;

  const correctOptionId = parseInt(pollDoc.fields.correctOptionId && pollDoc.fields.correctOptionId.integerValue, 10);
  const dateKey = (pollDoc.fields.dateKey && pollDoc.fields.dateKey.stringValue) || todayTrtKey();
  const isCorrect = optionIds[0] === correctOptionId;

  const u = pollAnswer.user;
  const userId = String(u.id);
  const fullName = DISPLAY_NAME_OVERRIDES[userId] || [u.first_name, u.last_name].filter(Boolean).join(' ').trim() || (u.username ? `@${u.username}` : 'Aday');
  if (isIgnoredVoter(userId, fullName, Boolean(u.is_bot))) return null;

  const ansDocId = `${dateKey}_${userId}_${pollId}`;
  const patchUrl = `${FS_BASE}/tg_scores/${encodeURIComponent(ansDocId)}`;
  await fetch(patchUrl, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      fields: {
        kind: { stringValue: 'ans' },
        dateKey: { stringValue: dateKey },
        userId: { stringValue: userId },
        pollId: { stringValue: pollId },
        name: { stringValue: fullName },
        isCorrect: { booleanValue: isCorrect },
        updatedAt: { integerValue: String(Date.now()) }
      }
    })
  });

  return { dateKey, userId, pollId, name: fullName, isCorrect };
}

async function fetchLeaderboardRows(dateKey = todayTrtKey()) {
  const [scoreDocs, pollDocs] = await Promise.all([
    queryDocsByField('tg_scores', 'dateKey', dateKey),
    queryDocsByField('tg_polls', 'dateKey', dateKey)
  ]);

  let askedCount = 0;
  for (const p of pollDocs) {
    const f = p.fields || {};
    if (f.dateKey && f.dateKey.stringValue === dateKey) askedCount += 1;
  }

  // Kullanıcı bazlı birleştirme (hem yeni atomik 'ans' kayıtları hem eski özet kayıtları destekler)
  const byUser = new Map();
  const ensureUser = (uid, name) => {
    if (!byUser.has(uid)) {
      byUser.set(uid, { name: name || 'Aday', legacyCorrect: 0, legacyTotal: 0, legacySeen: new Set(), ansMap: new Map() });
    } else if (name) {
      byUser.get(uid).name = name;
    }
    return byUser.get(uid);
  };

  for (const d of scoreDocs) {
    const f = d.fields || {};
    if ((f.dateKey && f.dateKey.stringValue) !== dateKey) continue;
    const uid = (f.userId && f.userId.stringValue) || '';
    if (!uid) continue;
    const name = DISPLAY_NAME_OVERRIDES[uid] || (f.name && f.name.stringValue) || 'Aday';
    if (isIgnoredVoter(uid, name, false)) continue;
    const kind = (f.kind && f.kind.stringValue) || '';
    const rec = ensureUser(uid, name);

    if (kind === 'ans') {
      const pid = (f.pollId && f.pollId.stringValue) || '';
      const ok = Boolean(f.isCorrect && f.isCorrect.booleanValue);
      if (pid) rec.ansMap.set(pid, ok);
    } else {
      rec.legacyCorrect = parseInt((f.correct && f.correct.integerValue) || '0', 10);
      rec.legacyTotal = parseInt((f.total && f.total.integerValue) || '0', 10);
      const seenStr = (f.seenPolls && f.seenPolls.stringValue) || '';
      seenStr.split(',').filter(Boolean).forEach((pid) => rec.legacySeen.add(pid));
    }
  }

  const rows = [];
  let maxAnswered = 0;
  for (const rec of byUser.values()) {
    let correct = rec.legacyCorrect;
    let total = rec.legacyTotal;
    for (const [pid, ok] of rec.ansMap.entries()) {
      if (rec.legacySeen.has(pid)) continue;
      total += 1;
      if (ok) correct += 1;
    }
    if (total > 0) {
      if (total > maxAnswered) maxAnswered = total;
      rows.push({ name: rec.name, correct, total });
    }
  }

  const totalAsked = Math.max(askedCount, maxAnswered, 1);
  rows.forEach((r) => {
    r.pct = Math.round((r.correct / totalAsked) * 100);
  });
  rows.sort((a, b) => (b.correct - a.correct) || (b.total - a.total));
  return { rows, totalAsked };
}

async function buildLeaderboardMessage(dateKey = todayTrtKey(), title = 'GÜNÜN CANLI TEST LİDERLİK TABLOSU') {
  const { rows, totalAsked } = await fetchLeaderboardRows(dateKey);
  if (!rows.length) return null;

  const medals = ['🥇', '🥈', '🥉'];
  const lines = [
    `🏆 <b>${escapeHtml(title)}</b>`,
    `📅 <i>${dateKey.split('-').reverse().join('.')} • Toplam ${totalAsked} soru • ${rows.length} katılımcı</i>\n`
  ];
  rows.slice(0, 10).forEach((r, idx) => {
    const badge = medals[idx] || `${idx + 1}.`;
    lines.push(`${badge} <b>${escapeHtml(r.name)}</b> — <b>${r.correct}/${totalAsked}</b> doğru (%${r.pct})`);
  });
  lines.push('\n👏 Katılan tüm hocalarımızı tebrik ederiz! Yeni turlarda görüşmek üzere 🚀');
  lines.push('🎁 20 Soruluk Ücretsiz Deneme: https://ekysrota.web.app');
  return lines.join('\n');
}

async function buildRoundAndOverallMessage(dateKey = todayTrtKey(), prevRoundNum = 3, nextRoundNum = 4, roundSize = 10) {
  const [scoreDocs, pollDocs] = await Promise.all([
    queryDocsByField('tg_scores', 'dateKey', dateKey),
    queryDocsByField('tg_polls', 'dateKey', dateKey)
  ]);

  const todayPolls = [];
  for (const p of pollDocs) {
    const f = p.fields || {};
    if (f.dateKey && f.dateKey.stringValue === dateKey) {
      const pid = p.name.split('/').pop();
      const ts = parseInt((f.createdAt && f.createdAt.integerValue) || '0', 10);
      const rNum = (f.roundNum && f.roundNum.integerValue !== undefined)
        ? parseInt(f.roundNum.integerValue, 10)
        : -1;
      todayPolls.push({ ts, pid, roundNum: rNum });
    }
  }
  todayPolls.sort((a, b) => a.ts - b.ts);
  if (!todayPolls.length) return null;

  const hasRoundTags = todayPolls.some((x) => x.roundNum >= 0);
  let lastSlice;
  if (hasRoundTags && prevRoundNum >= 1) {
    lastSlice = todayPolls.filter((x) => x.roundNum === prevRoundNum);
    // Önceki tur gerçekten hiç yayımlanmadıysa gündüz testlerini sahte "Tur Sonucu" olarak basma
    if (!lastSlice.length && nextRoundNum > 0) return null;
  } else {
    lastSlice = todayPolls.slice(-roundSize);
  }
  const lastPids = new Set(lastSlice.map((x) => x.pid));
  const lastCount = Math.max(lastPids.size, 1);
  const totalAsked = todayPolls.length;

  const rUsers = new Map();
  const byUser = new Map();

  for (const d of scoreDocs) {
    const f = d.fields || {};
    if ((f.dateKey && f.dateKey.stringValue) !== dateKey) continue;
    const uid = (f.userId && f.userId.stringValue) || '';
    if (!uid) continue;
    const name = DISPLAY_NAME_OVERRIDES[uid] || (f.name && f.name.stringValue) || 'Aday';
    if (isIgnoredVoter(uid, name, false)) continue;
    const kind = (f.kind && f.kind.stringValue) || '';

    if (!byUser.has(uid)) {
      byUser.set(uid, { name, legacyCorrect: 0, legacyTotal: 0, legacySeen: new Set(), ansMap: new Map() });
    } else {
      byUser.get(uid).name = name;
    }
    const rec = byUser.get(uid);

    if (kind === 'ans') {
      const pid = (f.pollId && f.pollId.stringValue) || '';
      const ok = Boolean(f.isCorrect && f.isCorrect.booleanValue);
      if (pid) {
        rec.ansMap.set(pid, ok);
        if (lastPids.has(pid)) {
          if (!rUsers.has(uid)) rUsers.set(uid, { name, correct: 0, total: 0 });
          const ru = rUsers.get(uid);
          ru.name = name;
          ru.total += 1;
          if (ok) ru.correct += 1;
        }
      }
    } else {
      rec.legacyCorrect = parseInt((f.correct && f.correct.integerValue) || '0', 10);
      rec.legacyTotal = parseInt((f.total && f.total.integerValue) || '0', 10);
      const seenStr = (f.seenPolls && f.seenPolls.stringValue) || '';
      seenStr.split(',').filter(Boolean).forEach((pid) => rec.legacySeen.add(pid));
    }
  }

  const rRows = Array.from(rUsers.values()).sort((a, b) => (b.correct - a.correct) || (b.total - a.total));
  const ovRows = [];
  for (const rec of byUser.values()) {
    let correct = rec.legacyCorrect;
    let total = rec.legacyTotal;
    for (const [pid, ok] of rec.ansMap.entries()) {
      if (rec.legacySeen.has(pid)) continue;
      total += 1;
      if (ok) correct += 1;
    }
    if (total > 0) ovRows.push({ name: rec.name, correct, total });
  }
  ovRows.sort((a, b) => (b.correct - a.correct) || (b.total - a.total));
  if (!ovRows.length) return null;

  const medals = ['🥇', '🥈', '🥉'];
  const lines = [];

  if (rRows.length) {
    lines.push(`🏆 <b>${prevRoundNum}. TUR SONUÇLARI (${lastCount} Soru)</b>`);
    rRows.slice(0, 10).forEach((r, idx) => {
      const b = medals[idx] || `${idx + 1}.`;
      const pct = Math.round((r.correct / lastCount) * 100);
      lines.push(`${b} <b>${escapeHtml(r.name)}</b> — <b>${r.correct}/${lastCount}</b> doğru (%${pct})`);
    });
    lines.push('');
  }

  const ovHeader = nextRoundNum
    ? `📊 <b>GENEL TOPLAM SIRALAMA (${totalAsked} Soru • ${ovRows.length} Katılımcı)</b>`
    : `🏆 <b>GÜNÜN FİNAL LİDERLİK TABLOSU (${totalAsked} Soru • ${ovRows.length} Katılımcı)</b>`;
  lines.push(ovHeader);
  ovRows.slice(0, 10).forEach((r, idx) => {
    const b = medals[idx] || `${idx + 1}.`;
    const pct = Math.round((r.correct / totalAsked) * 100);
    lines.push(`${b} <b>${escapeHtml(r.name)}</b> — <b>${r.correct}/${totalAsked}</b> doğru (%${pct})`);
  });

  lines.push('');
  if (nextRoundNum) {
    lines.push(`🔥 <b>${nextRoundNum}. Tur şimdi başlıyor, başarılar hocalarım!</b> 🚀`);
  } else {
    lines.push('👏 Katılan tüm hocalarımızı tebrik ederiz! Yarın 20:00\'de yeni turlarda görüşmek üzere 🚀');
    lines.push('🎁 20 Soruluk Ücretsiz Deneme: https://ekysrota.web.app');
  }
  return lines.join('\n');
}

function hashQuestion(text) {
  const s = String(text || '').replace(/\s+/g, ' ').trim().toLowerCase();
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}

async function loadAskedSet() {
  try {
    const doc = await getDoc('tg_polls', '_asked_history');
    const csv = (doc && doc.fields && doc.fields.askedCsv && doc.fields.askedCsv.stringValue) || '';
    return new Set(csv.split(',').filter(Boolean));
  } catch (_) {
    return new Set();
  }
}

async function saveAskedSet(askedSet) {
  if (!askedSet) return;
  try {
    const arr = Array.from(askedSet).slice(-3500);
    const url = `${FS_BASE}/tg_polls/_asked_history`;
    await fetch(url, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fields: {
          kind: { stringValue: 'asked_history' },
          askedCsv: { stringValue: arr.join(',') },
          count: { integerValue: String(arr.length) },
          updatedAt: { integerValue: String(Date.now()) }
        }
      })
    });
  } catch (e) {
    console.error('saveAskedSet err:', e);
  }
}

async function buildWeeklyLeaderboardMessage() {
  const nowTrt = new Date(Date.now() + 3 * 3600 * 1000);
  const days = [];
  for (let i = 0; i < 7; i++) {
    const d = new Date(nowTrt.getTime() - i * 86400000);
    days.push(`${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`);
  }
  const perDay = await Promise.all(
    days.flatMap((dk) => [
      queryDocsByField('tg_scores', 'dateKey', dk),
      queryDocsByField('tg_scores', 'liveDateKey', dk)
    ])
  );
  const seenDocNames = new Set();
  const scoreDocs = [];
  for (const batch of perDay) {
    for (const doc of batch) {
      if (doc && doc.name && !seenDocNames.has(doc.name)) {
        seenDocNames.add(doc.name);
        scoreDocs.push(doc);
      }
    }
  }
  const byUser = new Map();
  let totalAnswers = 0;
  for (const doc of scoreDocs) {
    const f = doc.fields || {};
    const uid = f.userId && f.userId.stringValue;
    if (!uid) continue;
    const name = DISPLAY_NAME_OVERRIDES[uid] || (f.name && f.name.stringValue) || 'Aday';
    if (isIgnoredVoter(uid, name, false)) continue;
    totalAnswers += 1;
    if (uid === '1127831335') continue; // Kurucuyu haftalık kürsüden hariç tut
    const ok = Boolean(f.isCorrect && f.isCorrect.booleanValue);
    const cur = byUser.get(uid) || { name, total: 0, correct: 0 };
    cur.name = name;
    cur.total += 1;
    if (ok) cur.correct += 1;
    byUser.set(uid, cur);
  }
  const rows = Array.from(byUser.values())
    .sort((a, b) => (b.correct - a.correct) || (b.total - a.total))
    .slice(0, 6);
  if (!rows.length) return null;

  const medals = ['🥇', '🥈', '🥉', '4️⃣', '5️⃣', '6️⃣'];
  const lines = [
    '🏆 <b>HAFTANIN EKYS 2027 ŞAMPİYONLARI (SON 7 GÜN)</b> 🏆\n',
    `Bu hafta canlı testlerimizde toplam <b>${totalAnswers} soru</b> yanıtlandı! İstikrarıyla zirvede yer alan kıymetli hocalarımızı yürekten tebrik ediyoruz: 👏\n`
  ];
  rows.forEach((r, idx) => {
    const pct = r.total ? Math.round((100 * r.correct) / r.total) : 0;
    lines.push(`${medals[idx] || `${idx + 1}.`} <b>${escapeHtml(r.name)}</b> — ${r.correct}/${r.total} doğru (%${pct})`);
  });
  lines.push('\n🔥 Yeni haftada da her gün <b>10:30 • 15:00</b> (2×10) ve <b>20:00–21:20</b> (4×10) canlı quizlerde görüşmek üzere!');
  lines.push('📸 Günlük sınav şifreleri: Instagram <b>@ekysrota</b> | 🌐 https://ekysrota.web.app');
  return lines.join('\n');
}

async function checkAndMarkMilestone(milestoneKey) {
  const docId = `_milestone_${milestoneKey}`;
  try {
    const existing = await getDoc('tg_polls', docId);
    if (existing && existing.fields && existing.fields.sent && existing.fields.sent.booleanValue) {
      return false;
    }
    await fetch(`${FS_BASE}/tg_polls/${encodeURIComponent(docId)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fields: {
          kind: { stringValue: 'milestone' },
          sent: { booleanValue: true },
          sentAt: { integerValue: String(Date.now()) }
        }
      })
    });
    return true;
  } catch (e) {
    console.error('checkAndMarkMilestone err:', e);
    return false;
  }
}

function addWatermark(explanation, wm = ' • @ekysrota') {
  const raw = String(explanation || '').trim();
  if (!raw) return wm.trim();
  if (raw.includes('@ekysrota')) return raw.slice(0, 200);
  if (raw.length + wm.length <= 200) return raw + wm;
  return raw.slice(0, 200 - wm.length - 1).trimEnd() + '…' + wm;
}

async function appendQuizMsgIds(dateKey, msgIds) {
  const clean = (Array.isArray(msgIds) ? msgIds : [])
    .map((x) => Number(x))
    .filter((n) => Number.isFinite(n) && n > 0);
  if (!clean.length) return;
  const docId = `_del_${dateKey}`;
  try {
    const existing = await getDoc('tg_polls', docId);
    const prevCsv = (existing && existing.fields && existing.fields.msgIdsCsv && existing.fields.msgIdsCsv.stringValue) || '';
    const merged = new Set(prevCsv.split(',').filter(Boolean).map((s) => Number(s)).filter((n) => Number.isFinite(n) && n > 0));
    clean.forEach((n) => merged.add(n));
    await fetch(`${FS_BASE}/tg_polls/${encodeURIComponent(docId)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fields: {
          kind: { stringValue: 'del_queue' },
          delDateKey: { stringValue: String(dateKey) },
          msgIdsCsv: { stringValue: Array.from(merged).join(',') },
          updatedAt: { integerValue: String(Date.now()) }
        }
      })
    });
  } catch (e) {
    console.error('appendQuizMsgIds err:', e);
  }
}

async function popQuizMsgIds(dateKey) {
  const docId = `_del_${dateKey}`;
  try {
    const existing = await getDoc('tg_polls', docId);
    const csv = (existing && existing.fields && existing.fields.msgIdsCsv && existing.fields.msgIdsCsv.stringValue) || '';
    const ids = csv.split(',').filter(Boolean).map((s) => Number(s)).filter((n) => Number.isFinite(n) && n > 0);
    if (!ids.length) return [];
    await fetch(`${FS_BASE}/tg_polls/${encodeURIComponent(docId)}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fields: {
          kind: { stringValue: 'del_queue' },
          delDateKey: { stringValue: String(dateKey) },
          msgIdsCsv: { stringValue: '' },
          clearedAt: { integerValue: String(Date.now()) }
        }
      })
    });
    return ids;
  } catch (e) {
    console.error('popQuizMsgIds err:', e);
    return [];
  }
}

async function saveDmQuizSession(userId, session) {
  if (!userId || !session) return;
  const docId = `_dmq_${userId}`;
  await fetch(`${FS_BASE}/tg_polls/${encodeURIComponent(docId)}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      fields: {
        kind: { stringValue: 'dm_quiz_session' },
        dataJson: { stringValue: JSON.stringify(session) },
        updatedAt: { integerValue: String(Date.now()) }
      }
    })
  });
}

async function getDmQuizSession(userId) {
  if (!userId) return null;
  try {
    const doc = await getDoc('tg_polls', `_dmq_${userId}`);
    const raw = doc && doc.fields && doc.fields.dataJson && doc.fields.dataJson.stringValue;
    return raw ? JSON.parse(raw) : null;
  } catch (_) {
    return null;
  }
}

async function saveDmPollMeta(pollId, userId, correctOptionId) {
  if (!pollId) return;
  const docId = `_dmp_${pollId}`;
  await fetch(`${FS_BASE}/tg_polls/${encodeURIComponent(docId)}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      fields: {
        kind: { stringValue: 'dm_poll' },
        userId: { stringValue: String(userId) },
        correctOptionId: { integerValue: String(correctOptionId) },
        createdAt: { integerValue: String(Date.now()) }
      }
    })
  });
}

async function getDmPollMeta(pollId) {
  if (!pollId) return null;
  try {
    const doc = await getDoc('tg_polls', `_dmp_${pollId}`);
    if (!doc || !doc.fields) return null;
    const userId = doc.fields.userId && doc.fields.userId.stringValue;
    const correctOptionId = parseInt(doc.fields.correctOptionId && doc.fields.correctOptionId.integerValue, 10);
    if (!userId || Number.isNaN(correctOptionId)) return null;
    return { userId, correctOptionId };
  } catch (_) {
    return null;
  }
}

async function saveLiveSession(sid, session) {
  if (!sid || !session) return;
  await fetch(`${FS_BASE}/tg_polls/${encodeURIComponent(`_live_${sid}`)}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      fields: {
        kind: { stringValue: 'live_session' },
        dataJson: { stringValue: JSON.stringify(session) },
        updatedAt: { integerValue: String(Date.now()) }
      }
    })
  });
}

async function getLiveSession(sid) {
  if (!sid) return null;
  try {
    const doc = await getDoc('tg_polls', `_live_${sid}`);
    const raw = doc && doc.fields && doc.fields.dataJson && doc.fields.dataJson.stringValue;
    return raw ? JSON.parse(raw) : null;
  } catch (_) {
    return null;
  }
}

async function setActiveLiveChat(chatId, sid) {
  await fetch(`${FS_BASE}/tg_polls/${encodeURIComponent(`_livechat_${chatId}`)}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      fields: {
        kind: { stringValue: 'live_chat_ptr' },
        sid: { stringValue: String(sid || '') },
        updatedAt: { integerValue: String(Date.now()) }
      }
    })
  });
}

async function getActiveLiveChat(chatId) {
  try {
    const doc = await getDoc('tg_polls', `_livechat_${chatId}`);
    return (doc && doc.fields && doc.fields.sid && doc.fields.sid.stringValue) || '';
  } catch (_) {
    return '';
  }
}

async function saveLivePollMeta(pollId, sid, correctOptionId, sentAt, secPerQ, liveDateKey = '') {
  if (!pollId) return;
  const fields = {
    kind: { stringValue: 'live_poll' },
    sid: { stringValue: String(sid) },
    correctOptionId: { integerValue: String(correctOptionId) },
    sentAt: { integerValue: String(sentAt || Date.now()) },
    secPerQ: { integerValue: String(secPerQ || 40) }
  };
  if (liveDateKey) {
    fields.liveDateKey = { stringValue: String(liveDateKey) };
  }
  await fetch(`${FS_BASE}/tg_polls/${encodeURIComponent(`_lvp_${pollId}`)}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ fields })
  });
}

async function recordLivePollAnswer(pollAnswer) {
  if (!pollAnswer || !pollAnswer.poll_id || !pollAnswer.user) return false;
  const pollId = String(pollAnswer.poll_id);
  const doc = await getDoc('tg_polls', `_lvp_${pollId}`);
  if (!doc || !doc.fields) return false;

  const optionIds = Array.isArray(pollAnswer.option_ids) ? pollAnswer.option_ids : [];
  if (!optionIds.length) return true;

  const f = doc.fields;
  const sid = (f.sid && f.sid.stringValue) || '';
  const liveDateKey = (f.liveDateKey && f.liveDateKey.stringValue) || '';
  const correctOptionId = parseInt(f.correctOptionId && f.correctOptionId.integerValue, 10);
  const sentAt = parseInt((f.sentAt && f.sentAt.integerValue) || '0', 10);
  const secPerQ = parseInt((f.secPerQ && f.secPerQ.integerValue) || '40', 10);
  const elapsedMs = Math.max(500, Math.min(secPerQ * 1000, Date.now() - sentAt));
  const isCorrect = optionIds[0] === correctOptionId;

  const u = pollAnswer.user;
  const userId = String(u.id);
  const fullName = DISPLAY_NAME_OVERRIDES[userId] || [u.first_name, u.last_name].filter(Boolean).join(' ').trim() || (u.username ? `@${u.username}` : 'Aday');
  if (isIgnoredVoter(userId, fullName, Boolean(u.is_bot))) return true;

  const fields = {
    kind: { stringValue: 'live_ans' },
    sid: { stringValue: sid },
    userId: { stringValue: userId },
    pollId: { stringValue: pollId },
    name: { stringValue: fullName },
    isCorrect: { booleanValue: isCorrect },
    elapsedMs: { integerValue: String(elapsedMs) },
    updatedAt: { integerValue: String(Date.now()) }
  };
  if (liveDateKey) {
    fields.liveDateKey = { stringValue: liveDateKey };
  }

  const ansDocId = `lv_${sid}_${userId}_${pollId}`;
  await fetch(`${FS_BASE}/tg_scores/${encodeURIComponent(ansDocId)}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ fields })
  });
  return true;
}

function formatDurationMs(ms) {
  const totalSec = Math.max(1, Math.round(ms / 1000));
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return m > 0 ? `${m} dk ${s} sn` : `${s} sn`;
}

async function buildLiveLeaderboardMessage(sid, catLabel, totalQuestions) {
  const scoreDocs = await queryDocsByField('tg_scores', 'sid', sid);
  const byUser = new Map();
  for (const d of scoreDocs) {
    const f = d.fields || {};
    if ((f.kind && f.kind.stringValue) !== 'live_ans') continue;
    const uid = (f.userId && f.userId.stringValue) || '';
    if (!uid) continue;
    const name = DISPLAY_NAME_OVERRIDES[uid] || (f.name && f.name.stringValue) || 'Aday';
    const ok = Boolean(f.isCorrect && f.isCorrect.booleanValue);
    const ms = parseInt((f.elapsedMs && f.elapsedMs.integerValue) || '15000', 10);
    const cur = byUser.get(uid) || { name, correct: 0, total: 0, totalMs: 0 };
    cur.name = name;
    cur.total += 1;
    if (ok) cur.correct += 1;
    cur.totalMs += ms;
    byUser.set(uid, cur);
  }
  const rows = Array.from(byUser.values()).sort(
    (a, b) => (b.correct - a.correct) || (a.totalMs - b.totalMs)
  );
  const medals = ['🥇', '🥈', '🥉'];
  const lines = [
    `🏆 <b>CANLI YARIŞMA SONUÇLARI — ${escapeHtml(catLabel)}</b>`,
    `📊 <i>${totalQuestions} Soru • ${rows.length} Katılımcı • Doğru + Hız Sıralaması</i>\n`
  ];
  if (!rows.length) {
    lines.push('Bu turda henüz yanıt kaydedilmedi. Bir sonraki canlı yarışmada görüşmek üzere! 🚀');
  } else {
    rows.slice(0, 15).forEach((r, idx) => {
      const badge = medals[idx] || `${idx + 1}.`;
      const pct = Math.round((r.correct / Math.max(totalQuestions, 1)) * 100);
      lines.push(`${badge} <b>${escapeHtml(r.name)}</b> — <b>${r.correct}/${totalQuestions}</b> (%${pct}) • ⏱️ ${formatDurationMs(r.totalMs)}`);
    });
  }
  lines.push('\n🧹 <i>Bu turun soruları 1 dakika içinde otomatik temizlenecektir.</i>');
  lines.push('🎯 Kaçırdıysan özel botta dilediğin an 10 soruluk quiz çözebilirsin 👇');
  return lines.join('\n');
}

async function buildDailyLiveGeneralLeaderboard(dateKey = todayTrtKey()) {
  const scoreDocs = await queryDocsByField('tg_scores', 'liveDateKey', dateKey);
  const byUser = new Map();
  const seenPolls = new Set();

  for (const d of scoreDocs) {
    const f = d.fields || {};
    if ((f.kind && f.kind.stringValue) !== 'live_ans') continue;
    const uid = (f.userId && f.userId.stringValue) || '';
    const pid = (f.pollId && f.pollId.stringValue) || '';
    if (!uid) continue;
    if (pid) seenPolls.add(pid);
    const name = DISPLAY_NAME_OVERRIDES[uid] || (f.name && f.name.stringValue) || 'Aday';
    const ok = Boolean(f.isCorrect && f.isCorrect.booleanValue);
    const ms = parseInt((f.elapsedMs && f.elapsedMs.integerValue) || '15000', 10);
    const cur = byUser.get(uid) || { name, correct: 0, total: 0, totalMs: 0 };
    cur.name = name;
    cur.total += 1;
    if (ok) cur.correct += 1;
    cur.totalMs += ms;
    byUser.set(uid, cur);
  }

  const rows = Array.from(byUser.values()).sort(
    (a, b) => (b.correct - a.correct) || (a.totalMs - b.totalMs)
  );
  if (!rows.length) return null;

  const totalAsked = Math.max(seenPolls.size, 1);
  const medals = ['🥇', '🥈', '🥉'];
  const lines = [
    `🏆 <b>GÜNÜN GENEL CANLI YARIŞMA LİDERLİK TABLOSU</b> 🏆`,
    `📅 <i>${dateKey.split('-').reverse().join('.')} • Gündüz (2×20) + Akşam (2×40) • ${rows.length} Katılımcı</i>\n`
  ];
  rows.slice(0, 15).forEach((r, idx) => {
    const badge = medals[idx] || `${idx + 1}.`;
    const pct = Math.round((r.correct / Math.max(r.total, 1)) * 100);
    lines.push(`${badge} <b>${escapeHtml(r.name)}</b> — <b>${r.correct}/${r.total}</b> doğru (%${pct}) • ⏱️ ${formatDurationMs(r.totalMs)}`);
  });
  lines.push('\n👏 Tüm hocalarımızı tebrik ederiz! Yarın <b>10:30 • 15:30 • 19:30 • 20:00</b> canlı yarışmalarında görüşmek üzere 🚀');
  lines.push('🌐 3.897+ çözümlü soru bankası: https://ekysrota.web.app');
  return lines.join('\n');
}

module.exports = {
  todayTrtKey,
  savePollMeta,
  recordPollAnswer,
  fetchLeaderboardRows,
  buildLeaderboardMessage,
  buildRoundAndOverallMessage,
  buildWeeklyLeaderboardMessage,
  checkAndMarkMilestone,
  addWatermark,
  appendQuizMsgIds,
  popQuizMsgIds,
  saveDmQuizSession,
  getDmQuizSession,
  saveDmPollMeta,
  getDmPollMeta,
  saveLiveSession,
  getLiveSession,
  setActiveLiveChat,
  getActiveLiveChat,
  saveLivePollMeta,
  recordLivePollAnswer,
  buildLiveLeaderboardMessage,
  buildDailyLiveGeneralLeaderboard,
  hashQuestion,
  loadAskedSet,
  saveAskedSet
};
