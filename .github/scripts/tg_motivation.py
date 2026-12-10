import datetime
import json
import os
import sys
import urllib.request

CHANNEL = os.environ.get("TELEGRAM_CHANNEL", "@ekysrota")
TARGET_SUBS = int(os.environ.get("TARGET_SUBS", "25"))


def tg_call(token, method, payload):
    url = f"https://api.telegram.org/bot{token}/{method}"
    data = json.dumps(payload, ensure_ascii=False).encode("utf-8")
    req = urllib.request.Request(url, data=data, headers={"Content-Type": "application/json"})
    with urllib.request.urlopen(req, timeout=25) as resp:
        res = json.loads(resp.read().decode("utf-8"))
    if not res.get("ok"):
        raise RuntimeError(f"Telegram API error: {res}")
    return res["result"]


def detect_slot_trt():
    """Map current TRT hour (UTC+3) to one of: morning, noon, evening, support, night."""
    trt_now = datetime.datetime.now(datetime.timezone.utc) + datetime.timedelta(hours=3)
    h = trt_now.hour
    if 6 <= h < 12:
        return "morning", trt_now
    if 12 <= h < 16:
        return "noon", trt_now
    if 16 <= h < 19:
        return "evening", trt_now
    if 19 <= h < 21:
        return "support", trt_now
    return "night", trt_now


MESSAGES = {
    "morning": [
        "☀️ Günaydın değerli öğretmen arkadaşlarım!\n\nYeni bir gün, hedefinize bir adım daha yaklaşmak için yeni bir fırsat. Bugün çözeceğiniz 10 nitelikli soru bile sınav gününde büyük fark yaratır. Zihniniz açık, dersleriniz bereketli olsun! 🌱📚\n\n🌐 https://ekysrota.web.app",
        "🌤️ Günaydın EKYS yolcuları!\n\nBüyük başarılar her sabah gösterilen küçük ama istikrarlı adımlarla gelir. Güne enerjik başlayın, öğle ve akşam mini quizlerimizi kaçırmayın. Hepinize kolaylıklar diliyorum! 💪✨\n\n🌐 https://ekysrota.web.app",
        "☕ Günaydın kıymetli hocalarım!\n\nOkul telaşının arasında kendi hedefinizi de ihmal etmeyin; günde 15 dakika düzenli tekrar sizi rakiplerinizin önüne taşır. Güzel ve verimli bir gün dilerim! 🎯📖\n\n🌐 https://ekysrota.web.app",
    ],
    "noon": [
        "🏆 Öğle Arası Başarı Hatırlatması:\n\nEKYS'yi kazananlar her şeyi bir günde bitirenler değil, vazgeçmeden her gün bir tuğla koyanlardır. Kendinize güvenin; yöneticilik koltuğu planlı çalışanındır! 🚀\n\n📲 Kanal: @ekysrota | 🌐 https://ekysrota.web.app",
        "🎯 Başarı Notu:\n\nZorlandığınız her mevzuat maddesi, sınavda başkalarının yapamayacağı +1 net demektir. Bugün zayıf olduğunuz tek bir konudan 1 mini test çözerek farkı açın! 💡🔥\n\n📲 Kanal: @ekysrota | 🌐 https://ekysrota.web.app",
        "🌟 Günün Hedef Sözü:\n\n\"İyi bir okul yöneticisi önce kendi sürecini yönetendir.\" Sınav hazırlığınızda disiplini elden bırakmayın; emeğinizin karşılığını mutlaka alacaksınız! 👏📘\n\n📲 Kanal: @ekysrota | 🌐 https://ekysrota.web.app",
    ],
    "evening": [
        "📚 Akşam Çalışma Vakti!\n\nOkul ve günün yorgunluğu bitmiş olabilir; şimdi 20–30 dakikalık odaklı bir tekrar zamanı. Kısa bir kahve eşliğinde 1 mini deneme çözmeye ne dersiniz? 💪☕\n\n🌐 https://ekysrota.web.app",
        "🧠 Akşam Etüdü Başlasın!\n\nBilgi ancak soruyla pekişir. Bugün öğrendiklerinizi tazelemek için EKYSrota'dan 15 soruluk bir konu testi açın ve yanlışlarınızın 4 parçalı analizini mutlaka okuyun! 🎯✨\n\n🌐 https://ekysrota.web.app",
        "⏱️ Çalışma Motivasyonu:\n\n\"Bugün 15 dakika çalışsam ne olur ki?\" demeyin; haftada 7 gün 15 dakika, ayda yüzlerce soru demektir. Haydi masaya, akşam quizimiz de 21:00'de burada! 🔥📖\n\n🌐 https://ekysrota.web.app",
    ],
    "support": [
        "🤝 Öğretmen Dayanışmasıyla Büyüyoruz! ({count}/{target})\n\nBüyük gruplarda paylaşım yapmamıza izin verilmese de sizlerin desteğiyle büyüyoruz. Şu an {count} kişiyiz; 25 aboneye sadece {rem} kişi kaldı!\n\n🔥 25 kişi olduğumuz gün ÖDÜLLÜ CANLI EKYS YARIŞMALARINA başlıyoruz!\nMemnun kaldıysanız kanalımızı 1–2 meslektaşınızla paylaşarak canlı testleri erkene çekebilirsiniz. 🙏❤️\n\n📲 @ekysrota | 🌐 https://ekysrota.web.app",
        "📣 Canlı Yarışmalara Son {rem} Kişi! ({count}/{target})\n\nReklamla değil, gerçekten faydalanan öğretmenlerimizin tavsiyesiyle ilerliyoruz. EKYSrota programımızı ve kanalımızı okul grubunuzda veya sınava hazırlanan arkadaşlarınızla paylaşırsanız 25 kişiyi tamamlayıp hemen canlı testlere geçiyoruz! 🚀🎯\n\n📲 https://t.me/ekysrota | 🌐 https://ekysrota.web.app",
    ],
    "night": [
        "🌙 Bugün gerçekten güzel iş çıkardık!\n\nGün boyu çözdüğünüz her soru, okuduğunuz her madde hedefinize atılmış sağlam bir adımdı. Şimdi zihni dinlendirme vakti. Yarın daha zinde devam etmek üzere herkese iyi geceler! ✨😴",
        "✨ Günü Kapatırken:\n\nBugün elinizden gelenin en iyisini yaptınız. Öğrenme uyurken pekişir; telefonları bırakıp güzelce dinlenin. Yarın sabah yeni enerji ve yeni sorularla görüşmek üzere, iyi geceler değerli hocalarım! 🌙📘",
        "🌟 Harika Bir Gündü!\n\nİstikrarla devam eden kazanır. Bugünkü emeğiniz için kendinizi tebrik edin; yarın yine buradayız. Huzurlu ve dinlendirici bir gece dilerim, iyi geceler! 🙏🌙",
    ],
}


def main():
    dry = "--dry-run" in sys.argv
    token = os.environ.get("TELEGRAM_BOT_TOKEN", "").strip()
    slot_arg = os.environ.get("MOTIVATION_SLOT", "auto").strip().lower()
    auto_slot, trt_now = detect_slot_trt()
    slot = auto_slot if slot_arg in ("", "auto") else slot_arg
    if slot not in MESSAGES:
        raise SystemExit(f"Unknown slot: {slot}")

    if dry:
        count = 13
    else:
        if not token:
            raise SystemExit("TELEGRAM_BOT_TOKEN is missing!")
        count = tg_call(token, "getChatMemberCount", {"chat_id": CHANNEL})

    if count >= TARGET_SUBS:
        print(f"TARGET_REACHED ({count} >= {TARGET_SUBS}). Stopping motivation auto-posts cleanly.")
        return

    day_idx = trt_now.timetuple().tm_yday
    variants = MESSAGES[slot]
    template = variants[day_idx % len(variants)]
    rem = max(1, TARGET_SUBS - count)
    text = template.format(count=count, target=TARGET_SUBS, rem=rem)

    if dry:
        print(f"DRY_RUN OK | slot={slot} | subs={count}/{TARGET_SUBS}")
        print(text)
        return

    tg_call(token, "sendMessage", {
        "chat_id": CHANNEL,
        "text": text,
        "disable_web_page_preview": True,
    })
    print(f"MOTIVATION_SENT | slot={slot} | subs={count}/{TARGET_SUBS}")


if __name__ == "__main__":
    main()
