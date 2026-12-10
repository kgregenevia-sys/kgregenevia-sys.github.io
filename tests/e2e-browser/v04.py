# ALTER v0.4.0 — test przeglądarkowy: API Hub + prawdziwy serwer głosu, fallback, Agent (uprawnienia z PIN-em,
# karty akcji), znaczniki emocji/akcji ze strumienia modelu, Learning Engine (propozycja -> akceptacja -> prompt),
# wizytówka (blokada danych poufnych, eksport, separacja mózgów, QR).
# Model Gemini jest atrapą (przechwycenie sieci); serwer głosu jest PRAWDZIWY (XTTS-v2 lokalnie, port 7860).
import asyncio, json, re, sys
from playwright.async_api import async_playwright

R = []
def check(n, ok, d=""): R.append(ok); print(("PASS " if ok else "FAIL ") + n + (f" — {d}" if d else ""), flush=True)

VOICE = sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:7860"
TOKEN = sys.argv[2] if len(sys.argv) > 2 else "testtoken123"
BODIES = []

def sse(text, parts=4):
    n = max(1, len(text) // parts)
    chunks = [text[i:i + n] for i in range(0, len(text), n)]
    out = ""
    for c in chunks:
        out += "data: " + json.dumps({"candidates": [{"content": {"parts": [{"text": c}]}}]}) + "\r\n\r\n"
    out += "data: " + json.dumps({"candidates": [{"content": {"parts": [{"text": ""}]}, "finishReason": "STOP"}], "usageMetadata": {"promptTokenCount": 100, "candidatesTokenCount": 40}}) + "\r\n\r\n"
    return out

CHAT = '[[emocja:radość]]Jasne, przygotowałem maila do Lothara i wiadomość na WhatsAppie. [[akcja:{"type":"email","to":"lothar@example.de","subject":"Termin dostawy","body":"Hi Lothar, termin potwierdzimy jutro."}]] [[akcja:{"type":"whatsapp","phone":"+49 151 2345678","body":"Hi Lothar!"}]]'
STYLE = json.dumps({"profile": {"komunikacja": ["Mówię krótko i konkretnie"], "negocjacje": ["Najpierw pytam o wolumen"], "decyzje": ["Decyduję szybko po liczbach"], "myslenie": ["Myślę od celu do kroku"]}, "evidence": "krótkie polecenia", "gaps": "brak danych o ryzyku"}, ensure_ascii=False)
CARD = 'Guten Tag! Ich bin der digitale KI-Vertreter von Michał Gajda. Die Linie ist verfügbar — darf ich nach Ihrem Unternehmen fragen?'

async def gemini(route):
    req = route.request
    if req.method == "GET":
        return await route.fulfill(status=200, content_type="application/json", body=json.dumps({"models": [
            {"name": "models/gemini-2.5-flash", "supportedGenerationMethods": ["generateContent"]},
            {"name": "models/gemini-2.5-pro", "supportedGenerationMethods": ["generateContent"]}]}))
    body = json.loads(req.post_data or "{}"); BODIES.append(body)
    sysT = body.get("systemInstruction", {}).get("parts", [{}])[0].get("text", "")
    text = STYLE if "analitykiem stylu" in sysT else CARD if "autoryzowanym cyfrowym przedstawicielem" in sysT else CHAT
    await route.fulfill(status=200, content_type="text/event-stream", body=sse(text))

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox", "--autoplay-policy=no-user-gesture-required"])
        ctx = await b.new_context(viewport={"width": 412, "height": 880}, locale="pl-PL", timezone_id="Europe/Warsaw")
        page = await ctx.new_page()
        errs = []; page.on("pageerror", lambda e: errs.append(str(e)))
        dialogs = []; page.on("dialog", lambda d: (dialogs.append(d.message), asyncio.ensure_future(d.accept())))
        await page.route(re.compile(r"generativelanguage\.googleapis\.com"), gemini)
        await page.goto("http://localhost:4173/")
        await page.fill("input[placeholder='••••']", "2468"); await page.fill("input[placeholder='powtórz']", "2468")
        await page.click("text=Ustaw PIN i zacznij"); await page.wait_for_selector("header.top", timeout=30000)

        await page.click("header.top .burger"); await page.wait_for_timeout(300)
        t = await page.inner_text(".drawer")
        check("panel: nowe dodatki 0.4 (styl, głos, agent, wizytówka, API Hub)", all(x in t for x in ["Mój głos", "Mój agent", "Moja wizytówka", "Integracje", "Uczmy się razem"]))
        await page.click(".drawer .item >> text=Silniki i serwer głosu"); await page.wait_for_timeout(300)

        # --- API Hub + PRAWDZIWY serwer głosu ---
        await page.select_option("main select >> nth=0", "alter-voice")
        await page.fill("input[placeholder^='https://…  (adres']", VOICE)
        await page.fill("input[placeholder='token dostępu serwera']", TOKEN)
        await page.click("text=Sprawdź serwer"); await page.wait_for_function("document.querySelector('main').innerText.includes('Serwer działa') || document.querySelector('main').innerText.includes('✗')", timeout=20000)
        t = await page.inner_text("main")
        check("API Hub: serwer głosu odpowiada (zdrowie, licencja, próbki)", "✓ Serwer działa" in t and "xtts-v2" in t, re.sub(r"\s+", " ", t.split("Sprawdź serwer")[-1])[:120])
        await page.screenshot(path="/home/claude/e2e/40_apihub.png", full_page=True)
        await page.select_option("main .row select", "de")
        async with page.expect_response(lambda r: r.url.endswith("/tts"), timeout=90000) as resp:
            await page.click("text=▶ Powiedz próbkę")
        r = await resp.value
        wav = await r.body()
        check("Mój głos: aplikacja → serwer → WAV (niemiecki, klon)", r.status == 200 and wav[:4] == b"RIFF" and len(wav) > 20000, f"HTTP {r.status}, {len(wav)} B, synteza {r.headers.get('x-synth-ms')} ms")
        await page.wait_for_timeout(1500)
        toasts = await page.eval_on_selector_all(".toast", "els => els.map(e => e.innerText).join(' | ')")
        check("brak przełączenia awaryjnego przy działającym serwerze", "niedostępny" not in toasts, toasts[:100])
        # fallback
        await page.fill("input[placeholder^='https://…  (adres']", "http://127.0.0.1:7999")
        await page.click("text=▶ Powiedz próbkę")
        await page.wait_for_function("[...document.querySelectorAll('.toast')].some(e => e.innerText.includes('niedostępny'))", timeout=15000)
        check("serwer głosu nie odpowiada → automatycznie głos systemu (bez utraty zdania)", True)
        await page.fill("input[placeholder^='https://…  (adres']", VOICE); await page.click("main >> text=Zapisz")
        await page.select_option("main select >> nth=0", "system-tts"); await page.click("main >> text=Zapisz")

        # --- klucz (atrapa) ---
        await page.evaluate("location.hash='#brain'"); await page.wait_for_timeout(400); await page.wait_for_timeout(300)
        mt = await page.inner_text("main")
        if "Modele" in mt and "wklej klucz API" not in mt:
            await page.click("main >> text=Modele"); await page.wait_for_timeout(300)
        await page.fill("input[placeholder='wklej klucz API'] >> nth=0", "test-key-not-real")
        await page.click("main .card button.shrink.primary >> nth=0")
        await page.wait_for_function("document.querySelector('main').innerText.includes('Ekonomiczny')", timeout=15000)

        # --- Agent: uprawnienia z PIN-em ---
        await page.click("header.top .burger"); await page.click(".drawer .item >> text=Mój agent"); await page.wait_for_timeout(300)
        await page.locator("label.row", has_text="WhatsApp").locator("input").uncheck()
        await page.click("text=Zapisz uprawnienia (PIN)"); await page.fill("input[placeholder='PIN']", "0000"); await page.click("button:has-text('Potwierdź')")
        await page.wait_for_timeout(2000)
        toasts = await page.eval_on_selector_all(".toast", "els => els.map(e => e.innerText).join(' | ')")
        check("zmiana uprawnień złym PIN-em odrzucona", "Nieprawidłowy PIN" in toasts, toasts[-80:])
        await page.locator("label.row", has_text="WhatsApp").locator("input").uncheck()
        await page.click("text=Zapisz uprawnienia (PIN)"); await page.fill("input[placeholder='PIN']", "2468"); await page.click("button:has-text('Potwierdź')")
        await page.wait_for_timeout(2000)
        wa = await page.locator("label.row", has_text="WhatsApp").locator("input").is_checked()
        check("zmiana uprawnień poprawnym PIN-em (WhatsApp wyłączony)", wa is False)

        # --- rozmowa: znaczniki emocji i akcji ze strumienia ---
        await page.click("nav.tabs >> text=Start"); await page.wait_for_timeout(300)
        await page.fill(".inputbar textarea", "zapamiętaj że marża na linii pakującej wynosi 18 procent"); await page.click(".inputbar button.primary"); await page.wait_for_timeout(800)
        await page.fill(".inputbar textarea", "Napisz do Lothara maila o terminie dostawy i daj mu znać na WhatsAppie"); await page.click(".inputbar button.primary")
        await page.wait_for_selector(".msg.assistant .card", timeout=20000)
        last = await page.eval_on_selector_all(".msg.assistant", "els => els[els.length-1].innerText")
        check("znaczniki [[…]] usunięte z treści na ekranie", "[[" not in last and "Jasne, przygotowałem" in last, last[:80].replace("\n", " "))
        check("karta akcji e-mail: adresat, temat, treść do zatwierdzenia", "Do: lothar@example.de" in last and "Temat: Termin dostawy" in last and "Zatwierdź i wykonaj" in last)
        check("akcja bez uprawnienia (WhatsApp) zablokowana na karcie", "Brak uprawnienia" in last)
        sysT = BODIES[-1]["systemInstruction"]["parts"][0]["text"]
        check("prompt: dozwolone akcje bez WhatsAppa + zasada mimiki", "Dozwolone typy: email, sms" in sysT and "whatsapp" not in sysT.split("Dozwolone typy:")[1].split(".")[0] and "[[emocja:NAZWA]]" in sysT)
        await page.evaluate("window.__opened = []; window.open = (u) => { window.__opened.push(String(u) + \" @ \" + new Error().stack.split(String.fromCharCode(10)).slice(1,4).join(\" | \")); return null; }; 0")
        await page.locator(".msg.assistant .card button", has_text="Zatwierdź i wykonaj").last.click(); await page.wait_for_timeout(600)
        opened = await page.evaluate("window.__opened.map(String)"); print("OPENED", opened)
        last = await page.eval_on_selector_all(".msg.assistant", "els => els[els.length-1].innerText")
        check("zatwierdzenie otwiera wiadomość w aplikacji pocztowej (mailto), nic nie wysyła samo", bool(opened) and len(opened) == 1 and opened[0].startswith("mailto:lothar@example.de?subject=Termin%20dostawy") and "Otworzone w aplikacji" in last, (opened or ["—"])[0][:70])
        await page.screenshot(path="/home/claude/e2e/41_akcje.png", full_page=True)

        # --- Learning Engine ---
        await page.click("header.top .burger"); await page.click(".drawer .item >> text=Uczmy się razem"); await page.wait_for_timeout(300); await page.click("main .hubitem >> text=Mój styl myślenia"); await page.wait_for_timeout(300)
        t = await page.inner_text("main")
        check("styl: obserwacje liczone z moich wiadomości", "Wiadomości: 2" in t, re.sub(r"\s+", " ", t.split("Obserwacje")[-1])[:110])
        await page.click("text=Zaproponuj mój profil stylu"); await page.wait_for_selector("text=Propozycja do akceptacji", timeout=15000)
        await page.click("text=Zatwierdzam"); await page.wait_for_selector("text=Zatwierdzony styl v1", timeout=5000)
        check("styl: propozycja → moja akceptacja → wersja v1", True)
        await page.click("nav.tabs >> text=Start"); await page.fill(".inputbar textarea", "Co dalej z Lotharem?"); await page.click(".inputbar button.primary"); await page.wait_for_timeout(1500)
        sysT = BODIES[-1]["systemInstruction"]["parts"][0]["text"]
        check("zatwierdzony styl trafia do mózgu prywatnego", "ZATWIERDZONY STYL" in sysT and "Najpierw pytam o wolumen" in sysT)

        # --- Wizytówka (moduł 15) ---
        await page.click("header.top .burger"); await page.click(".drawer .item >> text=Moja wizytówka"); await page.wait_for_timeout(300)
        await page.fill("textarea[placeholder^='Krótko o firmie']", "Pośrednictwo w handlu maszynami przemysłowymi w Europie.")
        await page.click("text=+ Dodaj ofertę")
        await page.fill("input[placeholder='nazwa oferty']", "Linia do pakowania 2019")
        await page.fill("textarea[placeholder^='opis dla klienta']", "Sprawna linia, nasza marża 20%")
        await page.locator("label", has_text="zatwierdzone do wizytówki").first.locator("input").check()
        await page.click("text=Sprawdź i eksportuj pakiet"); await page.wait_for_timeout(500)
        t = await page.inner_text("main")
        check("eksport zablokowany: wykryta marża w ofercie", "Eksport zablokowany" in t and "marża" in t)
        await page.fill("textarea[placeholder^='opis dla klienta']", "Sprawna linia pakująca, rok 2019, do obejrzenia w Polsce.")
        await page.click("text=Sprawdź i eksportuj pakiet"); await page.wait_for_timeout(500)
        t = await page.inner_text("main")
        check("eksport pakietu publicznego po poprawce", "Pakiet publiczny gotowy" in t and "Oferty: 1" in t)
        await page.fill("input[placeholder^='Napisz jak klient']", "Guten Tag, ist die Verpackungslinie noch verfügbar?")
        await page.click("main .card >> text=➤"); await page.wait_for_timeout(1500)
        t = await page.inner_text("main")
        req = BODIES[-1]; sysT = req["systemInstruction"]["parts"][0]["text"]; allreq = json.dumps(req, ensure_ascii=False)
        check("podgląd: przedstawiciel odpowiada po niemiecku i ujawnia AI", "KI-Vertreter" in t)
        check("SEPARACJA: mózg biznesowy nie widzi pamięci prywatnej (marża 18%), stylu ani zadań", "18 procent" not in allreq and "ZATWIERDZONY STYL" not in allreq and "PAMIĘĆ" not in sysT and "Linia do pakowania 2019" in sysT)
        await page.fill("input[placeholder^='adres wdrożonej']", "https://script.google.com/macros/s/TEST/exec")
        await page.click("text=Pokaż kod QR"); await page.wait_for_selector("main img[src^='data:image/png']", timeout=5000)
        check("kod QR wizytówki wygenerowany lokalnie", True)
        await page.screenshot(path="/home/claude/e2e/42_wizytowka.png", full_page=True)

        # --- regresja: zapisy w dzienniku i brak błędów ---
        check("brak błędów JS", not errs, "; ".join(errs)[:200])
        await b.close()
    print(f"WYNIK: {sum(R)}/{len(R)} PASS")

asyncio.run(main())
