import datetime
import html
import json
import os
import random
import re
import shutil
import subprocess
import sys
import tempfile
import urllib.request
import uuid

CHANNEL = os.environ.get("TELEGRAM_CHANNEL", "@ekysrota")
ROOT = os.path.dirname(os.path.dirname(os.path.dirname(__file__)))
DB_PATH = os.path.join(ROOT, "data", "questions-db.js")
SENT_PATH = os.path.join(ROOT, "data", "tg-sent-infographic-ids.json")


def find_browser():
    candidates = [
        shutil.which("google-chrome"),
        shutil.which("chromium"),
        shutil.which("chromium-browser"),
        r"C:\Program Files\Google\Chrome\Application\chrome.exe",
        r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe",
    ]
    for c in candidates:
        if c and os.path.exists(c):
            return c
    raise RuntimeError("No headless Chrome/Chromium found!")


def clean_text(s):
    s = re.sub(r"<br\s*/?>", " ", s)
    s = re.sub(r"<[^>]+>", "", s)
    s = html.unescape(s)
    return re.sub(r"\s+", " ", s).strip()


def extract_hap(q):
    exp = q.get("explanation", "")
    m_coord = re.search(r"📐\s*<strong>(.*?)</strong>(?:<br>|\s)*(.*?)(?:<br><br>|🔍)", exp, re.S)
    m_tip = re.search(r"💡\s*<strong>.*?</strong>(?:<br>|\s)*(.*?)$", exp, re.S)
    coord = clean_text(m_coord.group(2)) if m_coord else ""
    tip = clean_text(m_tip.group(1)) if m_tip else ""
    body = tip if len(tip) >= 50 else coord
    if len(body) < 40:
        return None
    if re.search(r"\b([A-E]\s+şıkkı|[A-E]\s+seçeneği|soruda|yukarıdaki|aşağıdaki|bu soruda|doğru cevap)\b", body, re.I):
        if len(coord) >= 45 and not re.search(r"\b([A-E]\s+şıkkı|[A-E]\s+seçeneği|soruda|yukarıdaki|aşağıdaki)\b", coord, re.I):
            body = coord
        else:
            return None
    if len(body) > 285:
        body = body[:281].rsplit(" ", 1)[0] + "…"
    label = q.get("topicName") or q.get("category") or "EKYS 2027"
    label = re.sub(r"\s*\(.*?\)", "", label).strip()
    if len(label) > 36:
        label = label[:34].rsplit(" ", 1)[0]
    return label, body


THEMES = [
    ("Mevzuat & Kanunlar", "⚖️", "#38bdf8", "#0284c7", lambda q: "mevzuat" in str(q.get("topicId", "")).lower() or "anayasa" in str(q.get("testId", "")).lower()),
    ("Eğitim & Maarif Modeli", "🌟", "#34d399", "#059669", lambda q: "egitim" in str(q.get("topicId", "")).lower() or "maarif" in str(q.get("topicId", "")).lower() or "tymm" in str(q.get("testId", "")).lower()),
    ("Tarih & İnkılap", "🏛️", "#fbbf24", "#d97706", lambda q: "tarih" in str(q.get("topicId", "")).lower() or "inkilap" in str(q.get("topicId", "")).lower()),
    ("Coğrafya & Genel Kültür", "🗺️", "#c084fc", "#9333ea", lambda q: "cogr" in str(q.get("topicId", "")).lower() or "yurttaslik" in str(q.get("topicId", "")).lower()),
]

ACCENTS = ["#38bdf8", "#34d399", "#fbbf24", "#c084fc", "#fb7185"]


def build_html(theme_title, icon, c1, c2, items, date_str):
    cards_html = []
    for idx, (_, lbl, body) in enumerate(items):
        ac = ACCENTS[idx % len(ACCENTS)]
        cards_html.append(f"""
        <div class="item" style="border-left-color:{ac};">
          <div class="num" style="background:{ac}22;color:{ac};border-color:{ac}55;">0{idx+1}</div>
          <div class="content">
            <div class="lbl" style="color:{ac};">{html.escape(lbl)}</div>
            <div class="body">{html.escape(body)}</div>
          </div>
        </div>""")

    return f"""<!DOCTYPE html>
<html lang="tr">
<head>
<meta charset="UTF-8">
<style>
  * {{ box-sizing: border-box; margin: 0; padding: 0; }}
  html, body {{
    width: 1080px;
    background: #0b1120;
    font-family: 'Segoe UI', -apple-system, BlinkMacSystemFont, sans-serif;
    color: #e2e8f0;
  }}
  .canvas {{
    width: 1080px;
    padding: 36px 38px 32px;
    background: radial-gradient(circle at top right, #1e1b4b 0%, #0b1120 55%, #070b14 100%);
    display: flex;
    flex-direction: column;
    gap: 20px;
  }}
  .header {{
    background: linear-gradient(135deg, {c1}24, {c2}18, rgba(30,41,59,0.85));
    border: 2px solid {c1}66;
    border-radius: 22px;
    padding: 24px 28px;
    display: flex;
    justify-content: space-between;
    align-items: center;
  }}
  .h-left h1 {{
    font-size: 28px;
    font-weight: 800;
    color: #f8fafc;
    letter-spacing: -0.02em;
  }}
  .h-left p {{
    font-size: 18px;
    color: #cbd5e1;
    margin-top: 6px;
    font-weight: 600;
  }}
  .h-badge {{
    background: {c1}28;
    color: {c1};
    border: 1.5px solid {c1}77;
    padding: 10px 18px;
    border-radius: 999px;
    font-size: 17px;
    font-weight: 800;
    white-space: nowrap;
  }}
  .list {{
    display: flex;
    flex-direction: column;
    gap: 15px;
  }}
  .item {{
    background: #111827;
    border: 1px solid #24324a;
    border-left-width: 7px;
    border-radius: 18px;
    padding: 18px 22px;
    display: flex;
    gap: 18px;
    align-items: flex-start;
  }}
  .num {{
    min-width: 48px;
    height: 48px;
    border-radius: 13px;
    border: 1.5px solid;
    display: flex;
    align-items: center;
    justify-content: center;
    font-size: 20px;
    font-weight: 800;
    margin-top: 2px;
  }}
  .lbl {{
    font-size: 17px;
    font-weight: 800;
    text-transform: uppercase;
    letter-spacing: 0.03em;
    margin-bottom: 5px;
  }}
  .body {{
    font-size: 20.5px;
    line-height: 1.42;
    color: #f1f5f9;
    font-weight: 500;
  }}
  .footer {{
    background: #0f172a;
    border: 1.5px solid #26354d;
    border-radius: 16px;
    padding: 15px 24px;
    display: flex;
    justify-content: space-between;
    align-items: center;
    font-size: 18px;
    font-weight: 700;
    color: #94a3b8;
  }}
  .footer strong {{ color: #38bdf8; }}
</style>
</head>
<body>
  <div class="canvas">
    <div class="header">
      <div class="h-left">
        <h1>{icon} Tek Bakışta EKYS 2027 — {html.escape(theme_title)}</h1>
        <p>Günün 5 Altın Sınav Bilgisi • Kaydet &amp; Paylaş • {html.escape(date_str)}</p>
      </div>
      <span class="h-badge">@ekysrota</span>
    </div>
    <div class="list">
      {"".join(cards_html)}
    </div>
    <div class="footer">
      <span>📲 Telegram Kanalı: <strong>t.me/ekysrota</strong></span>
      <span>🌐 3.235+ Soruluk Ücretsiz Banka: <strong>ekysrota.web.app</strong></span>
    </div>
  </div>
</body>
</html>"""


def send_photo(token, chat_id, img_path, caption, reply_markup):
    boundary = uuid.uuid4().hex
    parts = []
    fields = {
        "chat_id": str(chat_id),
        "caption": caption,
        "parse_mode": "HTML",
        "reply_markup": json.dumps(reply_markup, ensure_ascii=False),
    }
    for k, v in fields.items():
        parts.append(f"--{boundary}\r\nContent-Disposition: form-data; name=\"{k}\"\r\n\r\n{v}\r\n".encode("utf-8"))
    with open(img_path, "rb") as f:
        img_bytes = f.read()
    parts.append(
        f"--{boundary}\r\nContent-Disposition: form-data; name=\"photo\"; filename=\"ekys_ozet.png\"\r\nContent-Type: image/png\r\n\r\n".encode("utf-8")
        + img_bytes
        + f"\r\n--{boundary}--\r\n".encode("utf-8")
    )
    body = b"".join(parts)
    req = urllib.request.Request(
        f"https://api.telegram.org/bot{token}/sendPhoto",
        data=body,
        headers={"Content-Type": f"multipart/form-data; boundary={boundary}"},
    )
    with urllib.request.urlopen(req, timeout=30) as resp:
        res = json.loads(resp.read().decode("utf-8"))
    if not res.get("ok"):
        raise RuntimeError(f"Telegram sendPhoto error: {res}")
    return res["result"]


SPECIAL_CAPTIONS = {
    "01_657_disiplin_tablosu.png": "⚖️ <b>Tek Bakışta 657 DMK — Disiplin Cezaları Dev İnfografik Tablosu</b>\n📌 Uyarma'dan Memurluktan Çıkarma'ya tüm fiilleri tek görselde kaydedin!",
    "02_657_derece_kademe.png": "🪜 <b>Tek Bakışta 657 DMK — Derece &amp; Kademe Merdiveni (m.36/A)</b>\n📌 İki Merdiven Tekniği + 1-2-3 İlave Kuralı ile 10 saniyede ezber!",
    "03_4688_sendikalar_ozet.png": "🤝 <b>Tek Bakışta 4688 Sayılı Kamu Görevlileri Sendikaları Kanunu</b>\n📌 Üye olamayacaklar, kurullar, koruma ve süreler tek sayfada!",
    "04_anayasa_yargi_ozet.png": "⚖️ <b>Tek Bakışta 1982 Anayasası — Yargı Özeti</b>\n📌 AYM (15 üye), HSK (13 üye), Yüksek Mahkemeler ve bireysel başvuru!",
    "05_anayasa_idare_ozet.png": "🏛️ <b>Tek Bakışta Türk İdare Sistemi &amp; Mahallî İdareler</b>\n📌 Merkezden/yerinden yönetim, idari vesayet, Belediye &amp; Büyükşehir!",
    "06_yonetim_kuramlari_ozet.png": "🏫 <b>Tek Bakışta Eğitim Yönetimi Kuramları</b>\n📌 Klasik, Neo-Klasik, Sistem, Durumsallık ve Liderlik Yaklaşımları!",
}


def main():
    dry = "--dry-run" in sys.argv
    token = os.environ.get("TELEGRAM_BOT_TOKEN", "").strip()
    mode = os.environ.get("INFO_MODE", "auto").strip().lower()
    if not dry and not token:
        raise SystemExit("TELEGRAM_BOT_TOKEN is missing!")

    sent = set(json.load(open(SENT_PATH, encoding="utf-8"))) if os.path.exists(SENT_PATH) else set()
    trt_now = datetime.datetime.now(datetime.timezone.utc) + datetime.timedelta(hours=3)
    spec_dir = os.path.join(ROOT, ".github", "infographics")
    special_files = sorted(f for f in os.listdir(spec_dir) if f.endswith(".png")) if os.path.isdir(spec_dir) else []
    unsent_special = [f for f in special_files if f"special:{f}" not in sent]

    use_special = (mode == "special_table" and special_files) or (mode == "auto" and trt_now.weekday() in (1, 4) and unsent_special)
    if use_special:
        fname = unsent_special[0] if unsent_special else random.choice(special_files)
        img_path = os.path.join(spec_dir, fname)
        cap_head = SPECIAL_CAPTIONS.get(fname, "📌 <b>Tek Bakışta EKYS 2027 Özel İnfografik</b>")
        caption = f"{cap_head}\n\n📲 @ekysrota | 🌐 https://ekysrota.web.app"
        if dry:
            print(f"DRY_RUN SPECIAL OK | file={fname} ({os.path.getsize(img_path)//1024} KB)")
            return
        reply_markup = {
            "inline_keyboard": [[
                {"text": "🤖 AI Asistan'a Sor", "url": "https://t.me/ekysrota_yayin_bot"},
                {"text": "🌐 EKYSrota Web", "url": "https://ekysrota.web.app"},
            ]]
        }
        send_photo(token, CHANNEL, img_path, caption, reply_markup)
        sent.add(f"special:{fname}")
        with open(SENT_PATH, "w", encoding="utf-8") as f:
            json.dump(sorted(sent), f, ensure_ascii=False, indent=2)
        print(f"SPECIAL_INFOGRAPHIC_SENT | file={fname}")
        return

    raw = open(DB_PATH, encoding="utf-8").read().strip()
    json_part = raw[len("window.EKYS_EXTRACTED_QUESTIONS = "):]
    if json_part.endswith(";"):
        json_part = json_part[:-1]
    db = json.loads(json_part)

    day_idx = trt_now.timetuple().tm_yday
    theme_idx = int(os.environ.get("THEME_INDEX", str(day_idx % len(THEMES)))) % len(THEMES)
    theme_title, icon, c1, c2, matcher = THEMES[theme_idx]

    def collect(used):
        out = []
        for q in db:
            if q["id"] in used or not matcher(q):
                continue
            hap = extract_hap(q)
            if hap:
                out.append((q["id"], hap[0], hap[1]))
        return out

    pool = collect(sent)
    if len(pool) < 5:
        sent = {sid for sid in sent if not any(q["id"] == sid and matcher(q) for q in db)}
        pool = collect(sent)

    random.shuffle(pool)
    chosen = pool[:5]
    assert len(chosen) == 5, f"Not enough items for {theme_title}"

    months = ["", "Ocak", "Şubat", "Mart", "Nisan", "Mayıs", "Haziran", "Temmuz", "Ağustos", "Eylül", "Ekim", "Kasım", "Aralık"]
    date_str = f"{trt_now.day} {months[trt_now.month]} {trt_now.year}"
    html_str = build_html(theme_title, icon, c1, c2, chosen, date_str)

    out_png = os.environ.get("OUT_PNG", os.path.join(tempfile.gettempdir(), "ekys_daily_infographic.png"))
    with tempfile.NamedTemporaryFile("w", suffix=".html", encoding="utf-8", delete=False) as tf:
        tf.write(html_str)
        html_path = tf.name

    try:
        browser = find_browser()
        subprocess.run([
            browser,
            "--headless",
            "--disable-gpu",
            "--no-sandbox",
            f"--screenshot={out_png}",
            "--window-size=1080,1280",
            "--default-background-color=0b1120",
            html_path,
        ], check=True)
    finally:
        try:
            os.remove(html_path)
        except OSError:
            pass

    if dry:
        print(f"DRY_RUN OK | theme={theme_title} | png={out_png} ({os.path.getsize(out_png)//1024} KB)")
        return

    caption = (
        f"{icon} <b>Tek Bakışta EKYS 2027 — {theme_title}</b>\n"
        f"📌 Günün 5 altın sınav bilgisini kaydedip arkadaşlarınızla paylaşabilirsiniz!\n"
        f"📲 @ekysrota | 🌐 https://ekysrota.web.app"
    )
    reply_markup = {
        "inline_keyboard": [
            [
                {"text": "🤖 AI Asistan'a Sor", "url": "https://t.me/ekysrota_yayin_bot"},
                {"text": "🌐 EKYSrota Web", "url": "https://ekysrota.web.app"},
            ]
        ]
    }
    send_photo(token, CHANNEL, out_png, caption, reply_markup)
    for qid, _, _ in chosen:
        sent.add(qid)
    with open(SENT_PATH, "w", encoding="utf-8") as f:
        json.dump(sorted(sent), f, ensure_ascii=False, indent=2)
    print(f"INFOGRAPHIC_SENT | theme={theme_title} | ids={[c[0] for c in chosen]}")


if __name__ == "__main__":
    main()
