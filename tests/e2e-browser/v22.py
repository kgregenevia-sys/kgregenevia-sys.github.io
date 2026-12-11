# rc.5: wiele wizytówek (prywatne, publikacja tylko PIN + „publikuję”), Akademia (kurs z modelu-atrapy, quiz, wynik),
# podsumowanie tygodnia (liczby + opis z modelu), tłumacz na żywo (ekran; rozpoznawanie mowy wymaga telefonu), pomiary rozmowy.
import asyncio, json, re
from playwright.async_api import async_playwright
R = []
def check(n, ok, d=""): R.append(bool(ok)); print(("PASS " if ok else "FAIL ") + n + (f" — {d}" if d else ""), flush=True)
COURSE = {"title": "Niemiecki w negocjacjach", "lessons": [{"title": "Otwarcie", "content": "Guten Tag — formalne powitanie.", "quiz": [{"q": "„Preis” to?", "options": ["cena", "dom", "pociąg", "stół"], "correct": 0, "why": "Preis = cena"}, {"q": "„Lieferung” to?", "options": ["płatność", "dostawa", "umowa", "rabat"], "correct": 1, "why": "dostawa"}]}]}
SYSS = []
def sse(t): return "data: " + json.dumps({"candidates": [{"content": {"parts": [{"text": t}]}, "finishReason": "STOP"}], "usageMetadata": {"promptTokenCount": 40, "candidatesTokenCount": 20}}) + "\r\n\r\n"
async def gemini(route):
    req = route.request
    if req.method == "GET": return await route.fulfill(status=200, content_type="application/json", body=json.dumps({"models": [{"name": "models/gemini-3.5-flash", "supportedGenerationMethods": ["generateContent"]}]}))
    if "Odpowiedz: ok" in (req.post_data or ""): return await route.fulfill(status=200, content_type="application/json", body=json.dumps({"candidates": [{"content": {"parts": [{"text": "ok"}]}}]}))
    b = json.loads(req.post_data or "{}"); s = b.get("systemInstruction", {}).get("parts", [{}])[0].get("text", ""); u = json.dumps(b.get("contents", []), ensure_ascii=False); SYSS.append((s, u))
    t = json.dumps(COURSE, ensure_ascii=False) if "nauczycielem ALTER" in s else "Tydzień spokojny: 1 rozmowa. Następny krok: odpowiedz na zaległą pocztę." if "podsumowanie tygodnia" in s else "Dobrze, rozumiem."
    await route.fulfill(status=200, content_type="text/event-stream", body=sse(t))
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"])
        ctx = await b.new_context(viewport={"width": 412, "height": 880}, locale="pl-PL"); page = await ctx.new_page(); errs = []
        page.on("pageerror", lambda e: errs.append(str(e)))
        answers = iter(["EYFEL — Niemcy", "publikuję"])
        page.on("dialog", lambda d: asyncio.ensure_future(d.accept(next(answers, ""))))
        await page.route(re.compile(r"generativelanguage\.googleapis\.com"), gemini)
        W = page.wait_for_timeout; main_t = lambda: page.inner_text("main")
        async def drawer(item): await page.click("header.top .burger"); await W(250); await page.locator(".drawer .item", has_text=item).first.click(); await W(600)
        async def pin(): await page.fill("input[placeholder='PIN']", "2468"); await page.click("button:has-text('Potwierdź')"); await W(700)
        await page.goto("http://localhost:4173/"); await page.wait_for_selector("text=Ustaw PIN i zacznij")
        await page.fill("input[placeholder='••••']", "2468"); await page.fill("input[placeholder='powtórz']", "2468"); await page.click("text=Ustaw PIN i zacznij"); await page.wait_for_selector("header.top", timeout=30000)
        await page.evaluate("location.hash='#brain'"); await W(500)
        await page.fill("input[placeholder='wklej klucz API'] >> nth=0", "AQ.SYNTHETIC-browser-test-key-00000000000000000"); await page.click("main .card button.shrink.primary >> nth=0"); await W(2000)
        # rozmowa → pomiar
        await page.evaluate("location.hash='#talk'"); await W(500); await page.fill("textarea, input[placeholder*='Napisz']", "Dzień dobry, co dziś robimy?"); await page.keyboard.press("Enter"); await W(2500)
        # wizytówki
        await page.evaluate("location.hash='#card'"); await W(700)
        if not await page.locator("[data-cards]").count(): await drawer("Wizytówka")
        await page.click("main button:has-text('Zapisz')") if await page.locator("main button:has-text('Zapisz wizytówkę')").count() else None
        await page.click("[data-card-new]"); await W(800)
        t = await page.inner_text("[data-cards]"); check("nowa wizytówka obok głównej, obie prywatne (🔒)", "EYFEL — Niemcy · 🔒" in t and "Wizytówka główna · 🔒" in t, t.replace(chr(10), " | "))
        await page.click("[data-card-dup]"); await W(800)
        t = await page.inner_text("[data-cards]"); check("duplikat wizytówki", "(kopia)" in t, t)
        await page.click("[data-card-publish]"); await W(300); await pin(); await W(500)
        t = await page.inner_text("main"); check("publikacja dopiero po wpisaniu zgody i PIN-ie", "🌐" in await page.inner_text("[data-cards]") and "Opublikowana" in t)
        await page.click("[data-card-pub] button:has-text('Wycofaj publikację')"); await W(700)
        check("wycofanie publikacji", "🌐" not in await page.inner_text("[data-cards]"))
        # akademia
        await drawer("Kursy i quizy"); await page.fill("[data-topic]", "Niemiecki w negocjacjach"); await page.click("[data-create-course]")
        await page.wait_for_selector("[data-lesson]", timeout=30000)
        check("kurs utworzony z modelu (lekcja + quiz)", "Guten Tag" in await page.inner_text("[data-lesson]"))
        await page.check("[data-q='0'] input[value='0']"); await page.check("[data-q='1'] input[value='3']"); await page.click("[data-check]"); await W(600)
        sc = await page.get_attribute("[data-score]", "data-score"); check("quiz oceniony: 50% → powtórz", sc == "50" and "powtórz lekcję" in await main_t(), sc)
        # tydzień
        await drawer("Podsumowanie tygodnia"); t = await page.inner_text("[data-weekly]"); check("tydzień z liczb (rozmowy, poczta, koszt)", "Rozmowy:" in t and "Poczta:" in t and "Koszt AI" in t)
        await page.click("[data-weekly-ai]"); await W(2000); t = await main_t(); check("opis tygodnia z modelu (dostał tylko liczby)", "Następny krok" in t and not any("Dzień dobry, co dziś" in u for s, u in SYSS if "podsumowanie tygodnia" in s))
        # tłumacz + pomiary
        await drawer("Tłumacz na żywo"); t = await main_t(); check("ekran tłumacza: wybór języka, kto mówi", "Mówię ja (PL)" in t and "Mówi rozmówca" in t)
        await drawer("Silniki i serwer głosu") if False else None
        await page.evaluate("location.hash='#voicepanel'"); await W(800)
        t = await page.inner_text("[data-latency]"); check("pomiary rozmowy: tabela z czasem i lista potwierdzonych języków", "Polski" in t and ("ms" in t or " s" in t) and "nie sprawdzono" in t, t[:200].replace("\n", " "))
        check("brak błędów JS", not errs, "; ".join(errs)[:300])
        await b.close()
    print(f"WYNIK v22: {sum(R)}/{len(R)}")
asyncio.run(main())
