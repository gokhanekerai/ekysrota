const FS_BASE = 'https://firestore.googleapis.com/v1/projects/ekysrota/databases/(default)/documents';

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

async function savePollMeta(pollId, correctOptionId, dateKey = todayTrtKey()) {
  if (!pollId) return;
  const url = `${FS_BASE}/tg_polls/${encodeURIComponent(String(pollId))}`;
  const body = {
    fields: {
      correctOptionId: { integerValue: String(correctOptionId) },
      dateKey: { stringValue: String(dateKey) },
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

async function recordPollAnswer(pollAnswer) {
  if (!pollAnswer || !pollAnswer.poll_id || !pollAnswer.user) return null;
  const optionIds = Array.isArray(pollAnswer.option_ids) ? pollAnswer.option_ids : [];
  if (!optionIds.length) return null; // oy geri çekildiyse yoksay

  const pollDoc = await getDoc('tg_polls', pollAnswer.poll_id);
  if (!pollDoc || !pollDoc.fields) return null;

  const correctOptionId = parseInt(pollDoc.fields.correctOptionId && pollDoc.fields.correctOptionId.integerValue, 10);
  const dateKey = (pollDoc.fields.dateKey && pollDoc.fields.dateKey.stringValue) || todayTrtKey();
  const isCorrect = optionIds[0] === correctOptionId;

  const u = pollAnswer.user;
  const userId = String(u.id);
  const fullName = [u.first_name, u.last_name].filter(Boolean).join(' ').trim() || (u.username ? `@${u.username}` : 'Aday');
  const scoreDocId = `${dateKey}_${userId}`;

  const existing = await getDoc('tg_scores', scoreDocId);
  let correct = 0;
  let total = 0;
  let seen = [];
  if (existing && existing.fields) {
    correct = parseInt((existing.fields.correct && existing.fields.correct.integerValue) || '0', 10);
    total = parseInt((existing.fields.total && existing.fields.total.integerValue) || '0', 10);
    const seenStr = (existing.fields.seenPolls && existing.fields.seenPolls.stringValue) || '';
    seen = seenStr ? seenStr.split(',').filter(Boolean) : [];
  }

  if (seen.includes(String(pollAnswer.poll_id))) {
    return { skipped: true };
  }
  seen.push(String(pollAnswer.poll_id));
  if (seen.length > 60) seen = seen.slice(-60);

  total += 1;
  if (isCorrect) correct += 1;

  const patchUrl = `${FS_BASE}/tg_scores/${encodeURIComponent(scoreDocId)}`;
  await fetch(patchUrl, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      fields: {
        dateKey: { stringValue: dateKey },
        userId: { stringValue: userId },
        name: { stringValue: fullName },
        correct: { integerValue: String(correct) },
        total: { integerValue: String(total) },
        seenPolls: { stringValue: seen.join(',') },
        updatedAt: { integerValue: String(Date.now()) }
      }
    })
  });

  return { dateKey, userId, name: fullName, correct, total, isCorrect };
}

async function countPollsForDate(dateKey = todayTrtKey()) {
  const url = `${FS_BASE}/tg_polls?pageSize=200`;
  const res = await fetch(url);
  if (!res.ok) return 0;
  const data = await res.json();
  const docs = Array.isArray(data.documents) ? data.documents : [];
  let count = 0;
  for (const d of docs) {
    const f = d.fields || {};
    if (f.dateKey && f.dateKey.stringValue === dateKey) {
      count += 1;
    }
  }
  return count;
}

async function fetchLeaderboardRows(dateKey = todayTrtKey()) {
  const [scoresRes, askedCountRaw] = await Promise.all([
    fetch(`${FS_BASE}/tg_scores?pageSize=200`),
    countPollsForDate(dateKey)
  ]);
  if (!scoresRes.ok) return { rows: [], totalAsked: askedCountRaw || 0 };
  const data = await scoresRes.json();
  const docs = Array.isArray(data.documents) ? data.documents : [];
  const rows = [];
  let maxAnswered = 0;
  for (const d of docs) {
    const f = d.fields || {};
    const dk = f.dateKey && f.dateKey.stringValue;
    if (dk !== dateKey) continue;
    const correct = parseInt((f.correct && f.correct.integerValue) || '0', 10);
    const total = parseInt((f.total && f.total.integerValue) || '0', 10);
    const name = (f.name && f.name.stringValue) || 'Aday';
    if (total > 0) {
      if (total > maxAnswered) maxAnswered = total;
      rows.push({ name, correct, total });
    }
  }
  const totalAsked = Math.max(askedCountRaw || 0, maxAnswered, 1);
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
  lines.push('🎁 Şifresiz 20 Soruluk Deneme: https://ekysrota.web.app');
  return lines.join('\n');
}

module.exports = {
  todayTrtKey,
  savePollMeta,
  recordPollAnswer,
  fetchLeaderboardRows,
  buildLeaderboardMessage
};
