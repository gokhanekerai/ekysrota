import datetime
import json
import os
import random
import re
import sys
import time
import urllib.error
import urllib.request

CHANNEL = os.environ.get("TELEGRAM_CHANNEL", "@ekysrota")
ROOT = os.path.dirname(os.path.dirname(os.path.dirname(__file__)))
DB_PATH = os.path.join(ROOT, "data", "questions-db.js")
SENT_PATH = os.path.join(ROOT, "data", "tg-sent-ids.json")


def tg_call(token, method, payload):
    url = f"https://api.telegram.org/bot{token}/{method}"
    data = json.dumps(payload, ensure_ascii=False).encode("utf-8")
    last_err = None
    for attempt in range(4):
        req = urllib.request.Request(url, data=data, headers={"Content-Type": "application/json"})
        try:
            with urllib.request.urlopen(req, timeout=25) as resp:
                res = json.loads(resp.read().decode("utf-8"))
            if not res.get("ok"):
                raise RuntimeError(f"Telegram API error: {res}")
            return res["result"]
        except (urllib.error.HTTPError, urllib.error.URLError, TimeoutError) as e:
            last_err = e
            if attempt < 3:
                time.sleep(2 * (attempt + 1))
                continue
            raise last_err


def clean_html(s):
    s = re.sub(r"<br\s*/?>", " ", s)
    s = re.sub(r"<[^>]+>", "", s)
    return re.sub(r"\s+", " ", s).strip()


def build_explanation(q):
    ans_key = q.get("correctAnswer", "")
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
    return note + suffix


def prepare_quiz_question(q):
    """
    Returns either:
      ("native", qtext, opts, ans_idx, explanation)  when qtext <= 290 and all opts <= 100
      ("split",  full_msg, short_prompt, ["A","B","C","D","E"], ans_idx, explanation) for longer questions
    """
    raw_q = re.sub(r"\n{3,}", "\n\n", q.get("questionText", "").strip())
    flat_q = re.sub(r"\s+", " ", raw_q.replace("\n", " ")).strip()
    if not flat_q:
        return None
    opts = []
    for o in q.get("options", []):
        t = re.sub(r"\s+", " ", o.get("text", "")).strip()
        if not t:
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

    exp = build_explanation(q)
    if len(flat_q) <= 290 and all(len(o) <= 100 for o in opts):
        return ("native", flat_q, opts, ans_idx, exp)

    # Long question: send full clean stem + A-E options as message, then A-E quiz poll below
    keys = ["A", "B", "C", "D", "E"][: len(opts)]
    opt_lines = "\n".join(f"{k}) {o}" for k, o in zip(keys, opts))
    full_msg = f"{raw_q}\n\n{opt_lines}"
    if len(full_msg) > 3900:
        full_msg = full_msg[:3895] + "…"
    return ("split", full_msg, keys, ans_idx, exp)


def matches_topic(q, topic):
    t = (topic or "").strip().lower()
    tid = str(q.get("testId", "")).lower()
    top = str(q.get("topicId", "")).lower()
    cat = str(q.get("category", "")).lower()

    if not t or t == "all" or t.startswith("karma:"):
        return True

    if t == "genel kultur: tum konular":
        return ("tarih" in top or "tarih" in tid or "cogr" in top or "cogr" in tid or "yurttaslik" in top or "guncel" in top or "genelkultur" in top) and "inkilap" not in top
    if t == "genel kultur: genel tarih" or t == "tarih":
        return ("tarih" in top or "tarih" in tid) and "inkilap" not in top
    if t == "genel kultur: cografya" or t == "cografya":
        return "cogr" in top or "cogr" in tid
    if t == "genel kultur: yurttaslik & guncel":
        return "yurttaslik" in top or "guncel" in top or "genelkultur" in top

    if t.startswith("ataturk ilkeleri"):
        return "inkilap" in top or "inkilap" in cat
    if t.startswith("degerler egitimi"):
        return "degerler" in top or "etik" in top or "degerler" in cat or "etik" in cat

    if t == "egitim: tum konular" or t == "egitim":
        return "egitim" in top or "egitim" in tid or "maarif" in top or "yonetim" in top or "yonetim" in cat
    if "maarif" in t:
        return "tymm" in tid or "maarif" in top or "maarif" in cat
    if "kuramlar" in t:
        return "egitim_yonetimi_kuram" in tid or ("yonetim" in top and "guvenli" not in cat)
    if "guvenli okul" in t:
        return "guvenli_okul" in tid or "guvenli okul" in cat
    if "oyt" in t or "ogretim yontem" in t:
        return "egitim_oyt" in tid or "egitim_oyt" in top or "egitim_video_test" in tid
    if "olcme" in t:
        return "olcme" in tid or "olcme" in top
    if "program gelistirme" in t:
        return "program_okuryazarligi" in tid or "program_okuryazarligi" in top

    if t == "mevzuat: tum kanunlar" or t == "mevzuat":
        return "mevzuat" in top or "mevzuat" in cat or "anayasa" in tid or "mevzuat_" in tid
    if "anayasa" in t:
        return "anayasa" in tid or "anayasa" in top
    if "657" in t and "disiplin" in t:
        return tid in ("mevzuat_657_t7", "mevzuat_657_t8")
    if "657" in t:
        return "657" in tid or "657" in top
    if "1 sayili cbk" in t:
        return "1cbk" in tid or "1cbk" in top
    if "4688" in t:
        return "4688" in tid or "4688" in top
    if "1739" in t or "222" in t or "5018" in t:
        return any(code in tid or code in top for code in ("1739", "222", "5018", "4483", "5442", "3071"))

    if t.startswith("cikmis ekys"):
        return (tid.startswith("ekys") and tid.endswith("_tam")) or "_mevzuat_" in tid or "_tarih" in tid or "_cogr" in tid

    return t in tid or t in top


def auto_topic_for_trt_schedule():
    """Pick topic automatically based on current TRT hour (UTC+3) for the 4 daily runs."""
    trt_now = datetime.datetime.now(datetime.timezone.utc) + datetime.timedelta(hours=3)
    h = trt_now.hour
    if h < 12:
        return "Mevzuat: Tum Kanunlar"        # 10:00 turu
    if h < 16:
        return "Egitim: Tum Konular"          # 14:30 turu
    if h < 20:
        return "Genel Kultur: Tum Konular"    # 18:30 turu
    return "Cikmis EKYS Sorulari (2019-2026)"  # 21:00 turu


def main():
    dry = "--dry-run" in sys.argv
    raw_topic = os.environ.get("QUIZ_TOPIC", "auto").strip()
    topic = auto_topic_for_trt_schedule() if raw_topic.lower() in ("", "auto") else raw_topic
    count = int(os.environ.get("QUIZ_COUNT", "10"))
    token = os.environ.get("TELEGRAM_BOT_TOKEN", "").strip()
    if not dry and not token:
        raise SystemExit("TELEGRAM_BOT_TOKEN is missing!")

    raw = open(DB_PATH, encoding="utf-8").read().strip()
    json_part = raw[len("window.EKYS_EXTRACTED_QUESTIONS = "):]
    if json_part.endswith(";"):
        json_part = json_part[:-1]
    db = json.loads(json_part)

    sent = set(json.load(open(SENT_PATH, encoding="utf-8"))) if os.path.exists(SENT_PATH) else set()

    def collect_candidates(used_set):
        native, split = [], []
        for q in db:
            if q["id"] in used_set or q.get("hasImage"):
                continue
            if not matches_topic(q, topic):
                continue
            prep = prepare_quiz_question(q)
            if not prep:
                continue
            if prep[0] == "native":
                native.append((q, prep))
            else:
                split.append((q, prep))
        return native, split

    native, split = collect_candidates(sent)
    if len(native) + len(split) < count:
        # Topic exhausted: reset sent IDs for this topic so questions (including Cikmis!) can repeat
        sent = {sid for sid in sent if not any(q["id"] == sid and matches_topic(q, topic) for q in db)}
        native, split = collect_candidates(sent)

    random.shuffle(native)
    random.shuffle(split)
    # Prefer native 1-bubble polls first, then fill with split long questions so all 3000+ text Qs are usable
    chosen = (native + split)[:count]
    assert chosen, f"No eligible questions found for topic={topic!r}!"

    title_str = "Günün Karma EKYS 2027 Quiz Turu" if topic.lower().startswith("karma:") or topic.lower() == "all" else topic
    header = f"🎯 {title_str} ({len(chosen)} Soru)\n💡 Cevabı seçince kısa açıklamayı görebilirsiniz."

    if dry:
        n_cnt = sum(1 for _, p in chosen if p[0] == "native")
        s_cnt = sum(1 for _, p in chosen if p[0] == "split")
        print(f"DRY_RUN OK | topic={topic} | pool={len(native)+len(split)} (native={len(native)}, split={len(split)}) | chosen={len(chosen)} ({n_cnt} native, {s_cnt} split)")
        return

    tg_call(token, "sendMessage", {"chat_id": CHANNEL, "text": header})
    time.sleep(0.5)

    for idx, (q, prep) in enumerate(chosen, 1):
        if prep[0] == "native":
            _, qtext, opts, ans_idx, exp = prep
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
        else:
            _, full_msg, keys, ans_idx, exp = prep
            tg_call(token, "sendMessage", {
                "chat_id": CHANNEL,
                "text": f"📌 Soru {idx}/{len(chosen)}\n\n{full_msg}"
            })
            time.sleep(0.35)
            tg_call(token, "sendPoll", {
                "chat_id": CHANNEL,
                "question": f"Soru {idx}/{len(chosen)} — Doğru cevap hangisidir?",
                "options": [{"text": f"{k} şıkkı"} for k in keys],
                "is_anonymous": True,
                "type": "quiz",
                "correct_option_id": ans_idx,
                "explanation": exp,
            })
        sent.add(q["id"])
        print(f"SENT {idx}/{len(chosen)}: {q['id']} ({prep[0]})")
        time.sleep(0.5)

    tg_call(token, "sendMessage", {
        "chat_id": CHANNEL,
        "text": "📚 Tüm soruların 4 parçalı çözümleri ve 3.235+ soruluk ücretsiz soru bankası aşağıda; ayrıca bottan istediğiniz an tek tıkla ekstra soru ve hap bilgi alabilirsiniz 👇",
        "reply_markup": {
            "inline_keyboard": [
                [
                    {"text": "🌐 EKYSrota Uygulaması", "url": "https://ekysrota.web.app"},
                    {"text": "🤖 Anında Quiz / Asistan Botu", "url": "https://t.me/ekysrota_yayin_bot"}
                ]
            ]
        }
    })

    with open(SENT_PATH, "w", encoding="utf-8") as f:
        json.dump(sorted(sent), f, ensure_ascii=False, indent=2)


if __name__ == "__main__":
    main()
