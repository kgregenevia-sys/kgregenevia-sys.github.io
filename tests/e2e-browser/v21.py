# rc.5: Skanery i profil w przeglądarce z ATRAPAMI URZĄDZEŃ Chrome: mikrofon = prawdziwa próbka głosu właściciela (WAV),
# kamera = prawdziwe nagranie twarzy w ruchu (y4m). Analiza działa naprawdę (MediaRecorder → dekodowanie → pomiar; MediaPipe).
# To NIE jest test na telefonie (sprzęt telefonu niesprawdzony). Zrzuty z twarzą → tylko katalog prywatny.
import asyncio, json, re, os
from playwright.async_api import async_playwright
R = []
def check(n, ok, d=""): R.append(bool(ok)); print(("PASS " if ok else "FAIL ") + n + (f" — {d}" if d else ""), flush=True)
WAV = os.environ.get("WAV", "/home/claude/voicelab/srvdata/voice/clean_0000.wav"); CAM = os.environ.get("CAM", "/home/claude/alter-private/motioncam.y4m")
PRIV = "/home/claude/alter-private/rc5"
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox", "--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream", f"--use-file-for-fake-audio-capture={WAV}", f"--use-file-for-fake-video-capture={CAM}", "--autoplay-policy=no-user-gesture-required"])
        ctx = await b.new_context(viewport={"width": 412, "height": 880}, locale="pl-PL", permissions=["camera", "microphone"])
        page = await ctx.new_page(); errs = []; page.on("pageerror", lambda e: errs.append(str(e)))
        W = page.wait_for_timeout; main_t = lambda: page.inner_text("main")
        async def drawer(item): await page.click("header.top .burger"); await W(250); await page.locator(".drawer .item", has_text=item).first.click(); await W(600)
        await page.goto("http://localhost:4173/"); await page.wait_for_selector("text=Ustaw PIN i zacznij")
        await page.fill("input[placeholder='••••']", "2468"); await page.fill("input[placeholder='powtórz']", "2468"); await page.click("text=Ustaw PIN i zacznij"); await page.wait_for_selector("header.top", timeout=30000)
        await drawer("Skanery i profil")
        t = await main_t(); check("ekran: pierwsze uruchomienie z krokami liczonymi z danych", "Pierwsze uruchomienie — 1/" in t and "Kontynuuj:" in t, t[:120].replace("\n", " "))
        # --- głos ---
        await page.click("[data-start=glos]"); await W(300); await page.click("[data-go]")
        await page.wait_for_selector("[data-result] [data-profile=glos]", timeout=120000); await W(500)
        r = await page.inner_text("[data-result]"); check("pomiar głosu z mikrofonu: wysokość, intonacja, tempo, pauzy", re.search(r"średnio \d+ Hz", r) and "sylab/s" in r and "pauz/min" in r, r[:220].replace("\n", " "))
        hz = int(re.search(r"średnio (\d+) Hz", r).group(1)) if re.search(r"średnio (\d+) Hz", r) else 0
        check("wysokość zgodna z próbką (126 Hz ±10%)", 113 <= hz <= 139, f"{hz} Hz")
        ok = "Pomiar poprawny" in r
        check("kontrola jakości: wynik i decyzja (zatwierdź albo powtórz)", ok or "powtórz" in r, "poprawny" if ok else r[-160:])
        if ok:
            await page.click("[data-result] [data-approve=glos]"); await W(600)
        await page.click("button:has-text('Zakończ')"); await W(400)
        t = await main_t(); check("profil głosu zatwierdzony → krok wykonany", "✓ Pomiar głosu" in t.replace("✓  ", "✓ ") or "zatwierdzony" in await page.inner_text("[data-profile=glos]"))
        # --- ruch głowy ---
        await page.click("[data-start=ruch]"); await W(300); await page.click("[data-go]")
        await W(8000); await page.screenshot(path=f"{PRIV}/r5_skan_ruch.png")
        await page.wait_for_selector("[data-result] [data-profile=ruch]", timeout=180000); await W(500)
        r = await page.inner_text("[data-result]"); check("pomiar ruchu z kamery: kiwnięcia, obroty, spojrzenie, mrugnięcia", "kiwnięcia" in r and "spojrzenie w kamerę" in r and "mrugnięcia" in r, r[:300].replace("\n", " "))
        check("spojrzenie zmierzone z tęczówek (478 punktów)", re.search(r"spojrzenie w kamerę \d+%", r) is not None)
        if "Pomiar poprawny" in r: await page.click("[data-result] [data-approve=ruch]"); await W(600)
        await page.click("button:has-text('Zakończ')"); await W(400)
        # --- gesty: nagranie bez dłoni → pomiar odrzucony przez kontrolę jakości ---
        await page.click("[data-start=gesty]"); await W(300); await page.click("[data-go]")
        await page.wait_for_selector("[data-result] [data-profile=gesty]", timeout=180000); await W(500)
        r = await page.inner_text("[data-result]"); check("gesty: model dłoni działa; brak dłoni w nagraniu → „powtórz”, zatwierdzenie zablokowane", "Dłonie rzadko w kadrze" in r and await page.is_disabled("[data-result] [data-approve=gesty]"), r[:200].replace("\n", " "))
        await page.click("button:has-text('Zakończ')"); await W(400)
        t = await main_t(); prog = re.search(r"Pierwsze uruchomienie — (\d+)/\d+", t); n_after = int(prog.group(1))
        check("postęp pierwszego uruchomienia rośnie po zatwierdzeniach", n_after >= 2, prog.group(0))
        await page.reload(); await page.wait_for_selector("text=Odblokuj", timeout=20000)
        await page.fill("input[placeholder='••••']", "2468"); await page.click("text=Odblokuj"); await page.wait_for_selector("header.top", timeout=20000); await W(800)
        await drawer("Skanery i profil")
        t = await main_t(); check("wznowienie po ponownym uruchomieniu: postęp zachowany", f"Pierwsze uruchomienie — {n_after}/" in t)
        check("brak błędów JS", not errs, "; ".join(errs)[:300])
        await b.close()
    print(f"WYNIK v21: {sum(R)}/{len(R)}")
asyncio.run(main())
