const crypto = require('crypto');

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

module.exports = async function handler(req, res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  if (req.method === 'OPTIONS') return res.status(200).end();

  const token = process.env.TELEGRAM_BOT_TOKEN;
  if (!token) return res.status(500).json({ ok: false, error: 'Missing token' });

  const body = req.method === 'POST' ? (req.body || {}) : (req.query || {});
  const rawEmail = String(body.email || body.user || '').trim().toLowerCase();
  const rawCode = String(body.code || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '');

  if (!rawEmail || rawEmail.length < 3 || !rawCode) {
    return res.status(200).json({ ok: true, valid: false, error: 'Lütfen e-posta/kullanıcı adı ve aktivasyon kodunu eksiksiz giriniz.' });
  }

  const expectedFull = makeProCode(token, rawEmail);
  const expectedClean = expectedFull.replace(/[^A-Z0-9]/g, '');
  const expectedShort = expectedClean.replace(/^EKYS/, '');

  const valid = rawCode === expectedClean || rawCode === expectedShort;
  return res.status(200).json({
    ok: true,
    valid,
    email: rawEmail,
    ...(valid ? { plan: 'pro' } : { error: 'Aktivasyon kodu veya e-posta hatalı.' })
  });
};
