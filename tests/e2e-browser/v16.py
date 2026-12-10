# ORDER 002 / pakiety 7–8 z PRAWDZIWYM serwerem głosu (XTTS-v2): panel głosu (stan, model, próbki, diagnostyka),
# test języka z odsłuchem i akceptacją, tryb głosu, wiadomość wideo z klonem głosu (rzeczywisty plik WebM: obraz + dźwięk,
# odtworzenie w przeglądarce, sprawdzenie ffprobe), wersja bez głosu (napisy), udostępnienie tylko za PIN-em,
# usunięcie próbek na żądanie. Wymaga: serwer głosu na 127.0.0.1:7860 z kopią próbek (VOICE_DIR testowy).
import asyncio, json, re, os, subprocess, sys
from playwright.async_api import async_playwright
R = []
def check(n, ok, d=""): R.append(ok); print(("PASS " if ok else "FAIL ") + n + (f" — {d}" if d else ""), flush=True)
VOICE = "http://127.0.0.1:7860"; TOKEN = os.environ.get("VOICE_TOKEN", "testtoken123")
OUT = os.environ.get("VIDEO_OUT", "/tmp/alter-video-test"); os.makedirs(OUT, exist_ok=True)
def probe(path):
    j = json.loads(subprocess.run(["ffprobe", "-v", "error", "-show_streams", "-of", "json", path], capture_output=True, text=True).stdout or "{}")
    dur = subprocess.run(["ffmpeg", "-v", "error", "-i", path, "-f", "null", "-", "-stats"], capture_output=True, text=True).stderr
    t = re.findall(r"time=(\d+):(\d+):([\d.]+)", dur); secs = (int(t[-1][0]) * 3600 + int(t[-1][1]) * 60 + float(t[-1][2])) if t else 0
    return {s["codec_type"]: s["codec_name"] for s in j.get("streams", [])}, secs

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox", "--autoplay-policy=no-user-gesture-required"])
        ctx = await b.new_context(viewport={"width": 412, "height": 880}, locale="pl-PL", accept_downloads=True)
        page = await ctx.new_page(); errs = []; page.on("pageerror", lambda e: errs.append(str(e)))
        page.on("dialog", lambda d: asyncio.ensure_future(d.accept("Lothar")))
        await page.goto("http://localhost:4173/"); await page.wait_for_selector("text=Ustaw PIN i zacznij")
        await page.fill("input[placeholder='••••']", "2468"); await page.fill("input[placeholder='powtórz']", "2468"); await page.click("text=Ustaw PIN i zacznij"); await page.wait_for_selector("header.top")
        W = page.wait_for_timeout; main_t = lambda: page.inner_text("main")
        async def drawer(item): await page.click("header.top .burger"); await W(250); await page.locator(".drawer .item", has_text=item).first.click(); await W(450)
        await drawer("Silniki i serwer głosu")
        await page.select_option("main select >> nth=0", "alter-voice"); await page.fill("input[placeholder^='https://…  (adres']", VOICE); await page.fill("input[placeholder='token dostępu serwera']", TOKEN)
        await page.click("text=Sprawdź serwer"); await page.wait_for_function("document.querySelector('main').innerText.includes('Serwer działa') || document.querySelector('main').innerText.includes('✗')", timeout=30000)
        # --- panel głosu ---
        await drawer("Mój głos"); await page.wait_for_selector("main >> text=Diagnostyka serwera", timeout=30000)
        t = await main_t()
        check("panel: serwer, model, próbki, klon gotowy, diagnostyka, infrastruktura, głos zastępczy", all(x in t for x in ["dostępny", "załadowany", "22.9 s", "Klon gotowy", "tak", "Katalog próbek", "(zapis OK)", "OSOBNYM komputerze", "Głos zastępczy"]), t[:200].replace("\n", " "))
        check("języki: wszystkie nieprzetestowane przed testem (nic nie deklarujemy z góry)", re.search(r"zaakceptowane: 0 · do odsłuchu: 0 · nieprzetestowane: \d+", t) is not None)
        de = page.locator(".voice-lang", has_text="Deutsch"); await de.locator("button", has_text="Testuj").click()
        await page.wait_for_function("document.querySelector('main').innerText.match(/Deutsch\\s*wygenerowano/)", timeout=120000); await W(300)
        t = await main_t()
        check("test języka: rzeczywiste wygenerowanie, czas i jakość sygnału, czeka na odsłuch", re.search(r"Deutsch\s*wygenerowano .* · \d+ ms · [\d.]+ s · sygnał poprawny", t) is not None and "do odsłuchu: 1" in t)
        await page.locator(".voice-lang", has_text="Deutsch").locator("button", has_text="Brzmi dobrze").click(); await W(1500)
        t = await main_t(); check("akceptacja po odsłuchu → język zaakceptowany", "ZAAKCEPTOWANY przez Ciebie" in t and "zaakceptowane: 1" in t)
        check("czas generowania per język z serwera", re.search(r"Deutsch\s*śr\. \d+ ms", t) is not None)
        await page.screenshot(path="/home/claude/e2e/r3_40_glos.png", full_page=True)
        # --- wideo z klonem głosu ---
        await drawer("Wiadomości wideo")
        await page.fill("main textarea", "Hallo Lothar, hier ist eine kurze Zusammenfassung unseres Angebots für EYFEL.")
        await page.select_option("main select >> nth=0", "de"); await page.select_option("main select >> nth=2", "firma"); await page.select_option("main select >> nth=4", "kwadrat")
        await page.click("main >> text=Wygeneruj wideo"); await page.wait_for_function("document.querySelector('main').innerText.includes('Gotowe:') || document.querySelector('main').innerText.includes('Nie udało się')", timeout=180000); await W(800)
        t = await main_t()
        check("wideo wygenerowane: Twój klon głosu, animowana postać (nie fotorealizm), 720×720", "Gotowe:" in t and "Twój klon głosu" in t and "720×720" in t and "nie fotorealistyczne" in t, re.findall(r"(Gotowe:[^\n]*|Nie udało się[^\n]*)", t))
        async with page.expect_download() as dl: await page.click("main a.btn >> text=Zapisz plik")
        f1 = os.path.join(OUT, "alter-wideo-glos.webm"); await (await dl.value).save_as(f1)
        st, secs = probe(f1)
        check("plik: rzeczywisty WebM z obrazem i dźwiękiem (ffprobe), czas trwania > 2 s", "video" in st and "audio" in st and secs > 2, f"{st}, {secs:.1f} s, {os.path.getsize(f1)} B")
        play = await page.evaluate("""async () => { const v = document.querySelector('main video.vid-player'); v.muted = true; await v.play(); await new Promise(r => setTimeout(r, 1500)); return { t: v.currentTime, w: v.videoWidth, h: v.videoHeight }; }""")
        check("odtworzenie w przeglądarce: obraz i postęp odtwarzania", play["t"] > 0.5 and play["w"] == 720 and play["h"] == 720, str(play))
        frame = os.path.join(OUT, "kadr.png"); subprocess.run(["ffmpeg", "-v", "error", "-y", "-ss", "1.5", "-i", f1, "-frames:v", "1", frame])
        await page.screenshot(path="/home/claude/e2e/r3_41_wideo.png", full_page=True)
        # --- udostępnienie tylko za PIN-em ---
        await page.click("main >> text=Udostępnij (PIN)"); await W(300)
        check("udostępnienie osobie trzeciej wymaga PIN-u", await page.locator("input[placeholder='PIN']").count() == 1)
        await page.click("text=Anuluj"); await W(300)
        t = await main_t(); check("bez PIN-u nic nie zostało udostępnione (historia)", "udostępniono" not in t and "historia: wygenerowano" in t)
        # --- wersja bez głosu ---
        await page.select_option("main select >> nth=1", "napisy"); await page.click("main >> text=Wygeneruj wideo")
        await page.wait_for_function("document.querySelectorAll('main .list-item').length >= 2", timeout=120000); await W(600)
        async with page.expect_download() as dl: await page.click("main a.btn >> text=Zapisz plik")
        f2 = os.path.join(OUT, "alter-wideo-napisy.webm"); await (await dl.value).save_as(f2); st2, secs2 = probe(f2)
        check("wersja bez głosu: uczciwie bez ścieżki dźwięku, z napisami", "video" in st2 and "audio" not in st2 and "bez głosu (napisy)" in await main_t(), f"{st2}, {secs2:.1f} s")
        check("biblioteka nagrań: 2 pozycje z historią", (await main_t()).count("historia: wygenerowano") == 2)
        # --- usunięcie próbek ---
        await drawer("Mój głos"); await page.wait_for_selector("main >> text=Usuwanie próbek", timeout=30000)
        await page.click("main >> text=Usuń wszystkie próbki głosu (PIN)"); await page.fill("input[placeholder='PIN']", "2468"); await page.click("text=Potwierdź")
        await page.wait_for_function("document.querySelector('main').innerText.includes('Brak próbek głosu')", timeout=30000)
        t = await main_t(); check("usunięcie próbek na żądanie: 0 próbek, ostrzeżenie, klon niegotowy", "0 (0 s)" in t and "Brak próbek głosu" in t and "nie" in t)
        check("brak błędów JavaScript", not errs, "; ".join(errs)[:200])
        await b.close()
    print(f"WYNIK: {sum(R)}/{len(R)} PASS")
asyncio.run(main())
