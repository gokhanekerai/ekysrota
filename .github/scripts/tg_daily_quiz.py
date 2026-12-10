import json
import os
import random
import re
import sys
import time
import urllib.request

CHANNEL = os.environ.get("TELEGRAM_CHANNEL", "@ekysrota")
ROOT = os.path.dirname(os.path.dirname(os.path.dirname(__file__)))
DB_PATH = os.path.join(ROOT, "data", "questions-db.js")
SENT_PATH = os.path.join(ROOT, "data", "tg-sent-ids.json")


def tg_call(token, method, payload):
    url = f"https://api.telegram.org/bot{token}/{method}"
    data = json.dumps(payload, ensure_ascii=False).encode("utf-8")
    req = urllib.request.Request(url, data=data, headers={"Content-Type": "application/json"})
    with urllib.request.urlopen(req, timeout=25) as resp:
        res = json.loads(resp.read().decode("utf-8"))
    if not res.get("ok"):
        raise RuntimeError(f"Telegram API error: {res}")
    return res["result"]


def clean_html(s):
    s = re.sub(r"<br\s*/?>", " ", s)
    s = re.sub(r"<[^>]+>", "", s)
    return re.sub(r"\s+", " ", s).strip()


def fit_quiz_question(q):
    qtext = re.sub(r"\s+", " ", q.get("questionText", "").replace("\n", " ")).strip()
    if not qtext or len(qtext) > 290:
        return None
    opts = []
    for o in q.get("options", []):
        t = re.sub(r"\s+", " ", o.get("text", "")).strip()
        if not t or len(t) > 100:
            return None
        opts.append(t)
    if len(opts) < 2:
        return None
    ans_key = q.get("correctAnswer", "")
    if ans_key not in ("A", "B", "C", "D", "E"):
        return None
    ans_idx = ["A", "B", "C", "D", "E"].index(ans_key)
    if ans_idx >= len(opts):
        return None

    exp = q.get("explanation", "")
    m_coord = re.search(r"📐\s*<strong>.*?</strong><br>(.*?)<br><br>", exp, re.S)
    m_head = re.search(r"✅\s*<strong>Doğru Cevap:\s*[A-E]</strong>\s*\((.*?)\)", exp)
    if m_coord:
        note = clean_html(m_coord.group(1))
    elif m_head:
        note = clean_html(m_head.group(1))
    else:
        note = f"Doğru cevap: {ans_key}"
    suffix = " (@ekysrota)"
    max_note = 200 - len(suffix)
    if len(note) > max_note:
        note = note[: max_note - 1].rsplit(" ", 1)[0] + "…"
    return qtext, opts, ans_idx, note + suffix


def matches_topic(q, topic):
    if not topic or topic == "all":
        return True
    tid = str(q.get("testId", "")).lower()
    top = str(q.get("topicId", "")).lower()
    cat = str(q.get("category", "")).lower()
    if topic == "657":
        return "657" in tid
    if topic == "anayasa":
        return "anayasa" in tid
    if topic == "mevzuat":
        return top == "mevzuat" or "mevzuat" in cat
    if topic == "tarih":
        return top == "tarih" or "tarih" in tid
    if topic == "maarif":
        return "maarif" in tid or "maarif" in top
    if topic == "egitim":
        return "egitim" in top or "egitim" in tid
    if topic == "cografya":
        return "cogr" in tid or "cografya" in top
    return topic in tid or topic in top


def main():
    dry = "--dry-run" in sys.argv
    topic = os.environ.get("QUIZ_TOPIC", "all").strip().lower()
    count = int(os.environ.get("QUIZ_COUNT", "3"))
    token = os.environ.get("TELEGRAM_BOT_TOKEN", "").strip()
    if not dry and not token:
        raise SystemExit("TELEGRAM_BOT_TOKEN is missing!")

    raw = open(DB_PATH, encoding="utf-8").read().strip()
    json_part = raw[len("window.EKYS_EXTRACTED_QUESTIONS = "):]
    if json_part.endswith(";"):
        json_part = json_part[:-1]
    db = json.loads(json_part)

    sent = set(json.load(open(SENT_PATH, encoding="utf-8"))) if os.path.exists(SENT_PATH) else set()

    candidates = []
    for q in db:
        if q["id"] in sent or q.get("hasImage"):
            continue
        if not matches_topic(q, topic):
            continue
        fitted = fit_quiz_question(q)
        if fitted:
            candidates.append((q, fitted))

    if len(candidates) < count:
        sent = {sid for sid in sent if not any(q["id"] == sid and matches_topic(q, topic) for q in db)}
        candidates = []
        for q in db:
            if q["id"] in sent or q.get("hasImage"):
                continue
            if not matches_topic(q, topic):
                continue
            fitted = fit_quiz_question(q)
            if fitted:
                candidates.append((q, fitted))

    random.shuffle(candidates)
    chosen = candidates[:count]
    assert chosen, "No eligible questions found!"

    topic_labels = {
        "all": "Günün Karma EKYS 2027 Quiz Turu",
        "mevzuat": "Mevzuat Mini Quiz Turu",
        "657": "657 Sayılı DMK Mini Quiz Turu",
        "anayasa": "1982 Anayasası Mini Quiz Turu",
        "tarih": "Genel Tarih & İnkılap Mini Quiz Turu",
        "maarif": "Türkiye Yüzyılı Maarif Modeli Mini Quiz Turu",
        "egitim": "Eğitim Bilimleri Mini Quiz Turu",
        "cografya": "Türkiye Coğrafyası Mini Quiz Turu",
    }
    header = f"🎯 {topic_labels.get(topic, 'EKYS 2027 Mini Quiz Turu')} ({len(chosen)} Soru)\n💡 Cevabı seçince kısa açıklamayı görebilirsiniz."

    if dry:
        print(f"DRY_RUN OK | topic={topic} | eligible={len(candidates)} | chosen={len(chosen)}")
        for i, (q, (qt, opts, ai, exp)) in enumerate(chosen, 1):
            print(f"  {i}. {q['id']} | ans={q['correctAnswer']} | {qt[:75]}...")
        return

    tg_call(token, "sendMessage", {"chat_id": CHANNEL, "text": header})
    time.sleep(0.5)

    for idx, (q, (qtext, opts, ans_idx, exp)) in enumerate(chosen, 1):
        q_num = f"{idx}/{len(chosen)}) {qtext}"
        if len(q_num) > 300:
            q_num = qtext
        tg_call(token, "sendPoll", {
            "chat_id": CHANNEL,
            "question": q_num,
            "options": [{"text": o} for o in opts],
            "is_anonymous": True,
            "type": "quiz",
            "correct_option_id": ans_idx,
            "explanation": exp,
        })
        sent.add(q["id"])
        print(f"SENT {idx}/{len(chosen)}: {q['id']}")
        time.sleep(0.5)

    tg_call(token, "sendMessage", {
        "chat_id": CHANNEL,
        "text": "📚 Tüm soruların 4 parçalı çözümleri ve 3.235+ soruluk ücretsiz soru bankası:\n🌐 https://ekysrota.web.app\n📲 https://t.me/ekysrota"
    })

    with open(SENT_PATH, "w", encoding="utf-8") as f:
        json.dump(sorted(sent), f, ensure_ascii=False, indent=2)


if __name__ == "__main__":
    main()
