import datetime
import html
import json
import os
import random
import re
import sys
import urllib.request

CHANNEL = os.environ.get("TELEGRAM_CHANNEL", "@ekysrota")
ROOT = os.path.dirname(os.path.dirname(os.path.dirname(__file__)))
DB_PATH = os.path.join(ROOT, "data", "questions-db.js")
SENT_HAP_PATH = os.path.join(ROOT, "data", "tg-sent-hap-ids.json")


def tg_call(token, method, payload):
    url = f"https://api.telegram.org/bot{token}/{method}"
    data = json.dumps(payload, ensure_ascii=False).encode("utf-8")
    req = urllib.request.Request(url, data=data, headers={"Content-Type": "application/json"})
    with urllib.request.urlopen(req, timeout=25) as resp:
        res = json.loads(resp.read().decode("utf-8"))
    if not res.get("ok"):
        raise RuntimeError(f"Telegram API error: {res}")
    return res["result"]


def clean_text(s):
    s = re.sub(r"<br\s*/?>", " ", s)
    s = re.sub(r"<[^>]+>", "", s)
    s = html.unescape(s)
    return re.sub(r"\s+", " ", s).strip()


def extract_hap(q):
    """Extract a standalone, high-yield Hap Bilgi (title + concise tip/rule) from 📐 & 💡."""
    exp = q.get("explanation", "")
    m_coord = re.search(r"📐\s*<strong>(.*?)</strong>(?:<br>|\s)*(.*?)(?:<br><br>|🔍)", exp, re.S)
    m_tip = re.search(r"💡\s*<strong>.*?</strong>(?:<br>|\s)*(.*?)$", exp, re.S)
    coord = clean_text(m_coord.group(2)) if m_coord else ""
    tip = clean_text(m_tip.group(1)) if m_tip else ""

    # Prefer tip if substantial & standalone, combine with short coord if needed
    body = tip if len(tip) >= 55 else coord
    if len(body) < 45:
        return None
    # Skip context-dependent phrases that only make sense inside a question
    if re.search(r"\b([A-E]\s+şıkkı|[A-E]\s+seçeneği|soruda|yukarıdaki|aşağıdaki|bu soruda|doğru cevap)\b", body, re.I):
        if len(coord) >= 50 and not re.search(r"\b([A-E]\s+şıkkı|[A-E]\s+seçeneği|soruda|yukarıdaki|aşağıdaki)\b", coord, re.I):
            body = coord
        else:
            return None
    if len(body) > 320:
        body = body[:316].rsplit(" ", 1)[0] + "…"

    label = q.get("topicName") or q.get("category") or "EKYS 2027"
    label = re.sub(r"\s*\(.*?\)", "", label).strip()
    if len(label) > 42:
        label = label[:40].rsplit(" ", 1)[0]
    return label, body


def matches_topic(q, topic):
    t = (topic or "").strip().lower()
    tid = str(q.get("testId", "")).lower()
    top = str(q.get("topicId", "")).lower()
    cat = str(q.get("category", "")).lower()

    if not t or t in ("all", "karma", "karma: tum dersler"):
        return True
    if "mevzuat" in t:
        return "mevzuat" in top or "mevzuat" in cat or "anayasa" in tid or "mevzuat_" in tid
    if "egitim" in t or "maarif" in t:
        return "egitim" in top or "egitim" in tid or "maarif" in top or "yonetim" in top or "yonetim" in cat
    if "genel kultur" in t or "tarih" in t or "cografya" in t:
        return "tarih" in top or "tarih" in tid or "cogr" in top or "cogr" in tid or "yurttaslik" in top
    return True


def auto_topic_for_trt():
    trt_now = datetime.datetime.now(datetime.timezone.utc) + datetime.timedelta(hours=3)
    h = trt_now.hour
    if h < 12:
        return "Mevzuat Hap Bilgileri"
    if h < 16:
        return "Egitim & Maarif Hap Bilgileri"
    if h < 19:
        return "Tarih & Cografya Hap Bilgileri"
    return "Altin Sinav Tuzaklari (Karma)"


def main():
    dry = "--dry-run" in sys.argv
    raw_topic = os.environ.get("HAP_TOPIC", "auto").strip()
    topic = auto_topic_for_trt() if raw_topic.lower() in ("", "auto") else raw_topic
    count = int(os.environ.get("HAP_COUNT", "3"))
    token = os.environ.get("TELEGRAM_BOT_TOKEN", "").strip()
    if not dry and not token:
        raise SystemExit("TELEGRAM_BOT_TOKEN is missing!")

    raw = open(DB_PATH, encoding="utf-8").read().strip()
    json_part = raw[len("window.EKYS_EXTRACTED_QUESTIONS = "):]
    if json_part.endswith(";"):
        json_part = json_part[:-1]
    db = json.loads(json_part)

    sent = set(json.load(open(SENT_HAP_PATH, encoding="utf-8"))) if os.path.exists(SENT_HAP_PATH) else set()

    def collect(used):
        out = []
        for q in db:
            if q["id"] in used or not matches_topic(q, topic):
                continue
            hap = extract_hap(q)
            if hap:
                out.append((q["id"], hap[0], hap[1]))
        return out

    pool = collect(sent)
    if len(pool) < count:
        sent = {sid for sid in sent if not any(q["id"] == sid and matches_topic(q, topic) for q in db)}
        pool = collect(sent)

    random.shuffle(pool)
    chosen = pool[:count]
    assert chosen, f"No hap bilgi found for topic={topic!r}!"

    nums = ["1️⃣", "2️⃣", "3️⃣", "4️⃣", "5️⃣"]
    lines = [f"💊 <b>EKYS 2027 HAP BİLGİLER — {html.escape(topic)}</b>\n"]
    for i, (_, lbl, body) in enumerate(chosen):
        icon = nums[i] if i < len(nums) else f"{i+1})"
        lines.append(f"{icon} <b>{html.escape(lbl)}:</b> {html.escape(body)}\n")
    lines.append("📲 Paylaş &amp; Kaydet: @ekysrota  |  🌐 https://ekysrota.web.app")
    msg = "\n".join(lines)

    if dry:
        print(f"DRY_RUN OK | topic={topic} | pool={len(pool)} | chosen={len(chosen)}")
        print(msg)
        return

    tg_call(token, "sendMessage", {
        "chat_id": CHANNEL,
        "text": msg,
        "parse_mode": "HTML",
        "disable_web_page_preview": True,
        "reply_markup": {
            "inline_keyboard": [
                [
                    {"text": "🌐 EKYSrota Uygulaması", "url": "https://ekysrota.web.app"},
                    {"text": "🤖 Anında Quiz / Asistan Botu", "url": "https://t.me/ekysrota_yayin_bot"}
                ]
            ]
        }
    })
    for qid, _, _ in chosen:
        sent.add(qid)
    with open(SENT_HAP_PATH, "w", encoding="utf-8") as f:
        json.dump(sorted(sent), f, ensure_ascii=False, indent=2)
    print(f"HAP_SENT | topic={topic} | ids={[c[0] for c in chosen]}")


if __name__ == "__main__":
    main()
