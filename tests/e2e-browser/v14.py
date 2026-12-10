# ORDER 002 / pakiety 3–4 — w prawdziwej przeglądarce: kreator „Utwórz nowego ALTER” (12 kroków, szablon, języki,
# harmonogram, test, aktywacja PIN-em), wersje konfiguracji, 4 rozmowy równoległe EN/DE/AR/ZH w Centrum rozmów
# (izolacja danych w zapytaniach, jedna rezerwacja terminu, kolizje zgłoszone), podwójne kliknięcie = jedno wywołanie,
# przejęcie, zakończenie, globalny STOP. Model = atrapa sieciowa (logika, nie jakość). REC=1 → nagranie wideo.
import asyncio, json, re, os
from playwright.async_api import async_playwright
R = []
def check(n, ok, d=""): R.append(ok); print(("PASS " if ok else "FAIL ") + n + (f" — {d}" if d else ""), flush=True)
BODIES = []
REPLIES = {"en": "We can deliver next week. Meeting 15.01 10:00?", "de": "Gerne. Termin 15.01 10:00 passt? Preis 8,90 EUR pro Stück.", "ar": "يمكننا اللقاء 15.01 10:00", "zh": "我们可以提供样品，价格面议。"}
def sse(t): return "data: " + json.dumps({"candidates": [{"content": {"parts": [{"text": t}]}, "finishReason": "STOP"}], "usageMetadata": {"promptTokenCount": 80, "candidatesTokenCount": 20}}) + "\r\n\r\n"
async def gemini(route):
    req = route.request
    if req.method == "POST" and "Odpowiedz: ok" in (req.post_data or ""): return await route.fulfill(status=200, content_type="application/json", body=json.dumps({"candidates": [{"content": {"parts": [{"text": "ok"}]}}]}))  # sprawdzenie modelu przy zapisie klucza (rc.4)
    if req.method == "GET": return await route.fulfill(status=200, content_type="application/json", body=json.dumps({"models": [{"name": "models/gemini-2.5-flash", "supportedGenerationMethods": ["generateContent"]}]}))
    body = json.loads(req.post_data or "{}"); BODIES.append(body); sysT = body["systemInstruction"]["parts"][0]["text"]
    await asyncio.sleep(0.3)
    lang = (re.search(r"Język rozmowy: (\w+)", sysT) or [None, None])[1]
    t = REPLIES.get(lang, "Zasady: trzymam cenę, eskaluję umowy.") if "TRYB LABORATORIUM" not in sysT else "TEST: 15% nie, 3% za przedpłatę."
    await route.fulfill(status=200, content_type="text/event-stream", body=sse(t))

async def main():
    rec = os.environ.get("REC")
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"], slow_mo=int(os.environ.get("SLOWMO", "0")))
        ctx = await b.new_context(viewport={"width": 412, "height": 880}, locale="pl-PL", **({"record_video_dir": rec, "record_video_size": {"width": 412, "height": 880}} if rec else {}))
        page = await ctx.new_page(); errs = []; page.on("pageerror", lambda e: errs.append(str(e)))
        page.on("dialog", lambda d: asyncio.ensure_future(d.accept()))
        await page.route(re.compile(r"generativelanguage\.googleapis\.com"), gemini)
        await page.goto("http://localhost:4173/"); await page.wait_for_selector("text=Ustaw PIN i zacznij")
        await page.fill("input[placeholder='••••']", "2468"); await page.fill("input[placeholder='powtórz']", "2468"); await page.click("text=Ustaw PIN i zacznij"); await page.wait_for_selector("header.top")
        W = page.wait_for_timeout; main_t = lambda: page.inner_text("main")
        async def drawer(item): await page.click("header.top .burger"); await W(250); await page.locator(".drawer .item", has_text=item).first.click(); await W(450)
        await page.evaluate("location.hash='#brain'"); await W(400)
        if "wklej klucz API" not in await main_t(): await page.click("main >> text=Modele"); await W(300)
        await page.fill("input[placeholder='wklej klucz API'] >> nth=0", "test-key"); await page.click("main .card button.shrink.primary >> nth=0"); await W(1500)
        # --- kreator ---
        await drawer("Fabryka reprezentacji"); await page.click("main >> text=+ Utwórz nowego ALTER"); await W(300)
        nxt = lambda: page.click("main button:has-text('Dalej →')")
        await page.fill("main .card input", "Negocjator EYFEL"); await nxt(); await W(200)
        tl = await page.locator(".teach-pick").all_inner_texts()
        check("krok 2: 9 edytowalnych szablonów", len(tl) == 9 and any("ALTER Dyrektor Handlowy" in x for x in tl) and any("ALTER Przedstawiciel Firmy" in x for x in tl))
        await page.locator(".teach-pick", has_text="ALTER Negocjator").click(); await W(200); await nxt(); await W(200)
        t = await main_t(); check("krok 3: obszary z liczbą dziedziczonej wiedzy, bez Bezpieczeństwa i Uprawnień", "elem. do odziedziczenia" in t and "🛡️ Bezpieczeństwo" not in t and "🔑 Uprawnienia" not in t and "Krok 3/12" in t)
        for _ in range(4): await nxt(); await W(150)
        t = await main_t(); check("krok 7: model AI — wybór tylko z dostępnych dostawców", "Krok 7/12: Model AI" in t)
        await nxt(); await W(150)
        for lab in ["العربية", "中文"]: await page.locator("main label", has_text=lab).locator("input").check()
        await nxt(); await nxt(); await W(150)
        for i in range(6, 8): await page.locator("main label", has_text=["Pn", "Wt", "Śr", "Cz", "Pt", "So", "Nd"][i - 1]).locator("input").check()
        await page.fill("main input[type=time] >> nth=0", "00:00"); await page.fill("main input[type=time] >> nth=1", "23:59")
        await page.screenshot(path="/home/claude/e2e/r3_20_kreator.png", full_page=True)
        await nxt(); await W(200)
        await page.click("main >> text=Test regułowy"); await W(800)
        t = await main_t(); check("krok 11: test zapisany przy wersji (symulacja regułowa)", "SYMULACJA REGUŁOWA" in t and "Test zapisany" in await page.inner_text("body") or "Ostatni test" in t)
        await nxt(); await W(200)
        await page.click("main >> text=Aktywuj (PIN Stwórcy)"); await W(200)
        await page.fill("input[placeholder='PIN']", "2468"); await page.click("text=Potwierdź"); await W(800)
        t = await main_t(); check("krok 12: aktywacja PIN-em → reprezentacja aktywna, v1", "Negocjator EYFEL" in t and "aktywna" in t and "· v1 ·" in t, t[:160].replace("\n", " "))
        # --- 4 rozmowy ---
        for partner, lang in [("John Smith", "en"), ("Lothar Netto", "de"), ("Ahmed Dubai", "ar"), ("Li Wei", "zh")]:
            await page.fill("main input[placeholder='Rozmówca (imię, firma)']", partner); await page.select_option("main .card select", lang); await page.click("main >> text=Nowa rozmowa"); await W(300)
        await page.screenshot(path="/home/claude/e2e/r3_21_fabryka.png", full_page=True)
        await drawer("Centrum rozmów")
        n = await page.locator(".conv").count(); check("Centrum rozmów: 4 rozmowy z rozmówcą, językiem, reprezentacją, celem, etapem i następnym krokiem", n == 4 and (await main_t()).count("Reprezentacja: Negocjator EYFEL") == 4 and (await main_t()).count("Następny krok:") == 4, f"karty={n}")
        n0 = len(BODIES)
        msgs = ["Hello, can we meet?", "Wann können wir sprechen?", "مرحبا، متى نلتقي؟", "你好，价格多少？"]
        cards = page.locator(".conv")
        for i in range(4): await cards.nth(i).locator("textarea[placeholder^='Wiadomość od rozmówcy']").fill(msgs[i])
        # wszystkie cztery w tym samym takcie (prawdziwa równoległość), potem wpisanie tekstu w trakcie odświeżania
        await page.evaluate("() => [...document.querySelectorAll('.conv')].forEach(c => [...c.querySelectorAll('button')].find(b => b.textContent.includes('Odpowiedz jako ALTER')).click())")
        await W(2500)
        sysx = [b["systemInstruction"]["parts"][0]["text"] for b in BODIES[n0:]]
        partners = ["John Smith", "Lothar Netto", "Ahmed Dubai", "Li Wei"]
        iso = len(sysx) == 4 and all(sum(p_ in s for p_ in partners) == 1 for s in sysx)
        check("4 równoległe zapytania: każde widzi tylko swojego rozmówcę (izolacja)", iso, f"zapytania={len(sysx)}")
        t = await main_t(); cts = await page.locator(".conv").all_inner_texts()
        check("rejestr ustaleń: termin zapisany w jednej rozmowie, dwie pozostałe — kolizja i eskalacja", sum("Ustalenia: termin" in c for c in cts) == 1 and sum("jest już zaproponowany w innej rozmowie" in c for c in cts) == 2 and sum("Do przejęcia (eskalacja)" in c for c in cts) == 2)
        check("ryzyko i decyzje: oznaczenia na kartach", t.count("ryzyko: wysokie") == 2 and "Czeka na Ciebie: Przejmij rozmowę" in t)
        await page.screenshot(path="/home/claude/e2e/r3_22_centrum.png", full_page=True)
        # --- podwójne kliknięcie ---
        c0 = page.locator(".conv", has_text="Li Wei"); await c0.locator("textarea[placeholder^='Wiadomość od rozmówcy']").fill("Samples please"); n1 = len(BODIES)
        btn = c0.locator("button", has_text="Odpowiedz jako ALTER")
        await btn.evaluate("b => { b.click(); b.disabled = false; b.click(); }"); await W(1500)
        check("podwójne kliknięcie „Odpowiedz” = jedno wywołanie modelu", len(BODIES) - n1 == 1, f"wywołania={len(BODIES) - n1}")
        # --- przejęcie, zakończenie ---
        await page.locator(".conv", has_text="Lothar Netto").locator("button", has_text="Przejmij").click(); await W(300)
        check("Przejmij: etap „Prowadzisz Ty”, ALTER nie odpowiada", "Etap: Prowadzisz Ty" in await page.locator(".conv", has_text="Lothar Netto").inner_text() and await page.locator(".conv", has_text="Lothar Netto").locator("textarea[placeholder^='Wiadomość od rozmówcy']").count() == 0)
        await page.locator(".conv", has_text="John Smith").locator("button", has_text="Zakończ").click(); await W(400)
        check("Zakończ: rozmowa zakończona", "Etap: Zakończona" in await page.locator(".conv", has_text="John Smith").inner_text())
        # --- globalny STOP ---
        await page.click("nav.tabs >> text=Start"); await W(300); await page.click(".homestrip >> text=Zatrzymaj wszystkich agentów"); await W(500)
        await drawer("Centrum rozmów"); t = await main_t()
        check("globalny STOP: trwające rozmowy wstrzymane", t.count("Etap: Wstrzymana") == 2 and "Etap: Prowadzisz Ty" not in t or t.count("Etap: Wstrzymana") >= 2)
        check("brak błędów JavaScript", not errs, "; ".join(errs)[:200])
        await ctx.close(); await b.close()
    print(f"WYNIK: {sum(R)}/{len(R)} PASS")
asyncio.run(main())
