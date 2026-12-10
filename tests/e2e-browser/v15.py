# ORDER 002 / pakiety 5–6 w przeglądarce: karta negocjacyjna z wartościami poufnymi (nie trafiają do modelu),
# zatrzymanie wycieku (nazwa dostawcy po niemiecku, cena w PLN), „Przygotuj mnie do rozmowy”, autoryzacja załącznika,
# Centrum kosztów (historia, limit blokuje, blokada dostawcy PIN-em). Model = atrapa sieciowa.
import asyncio, json, re, os
from playwright.async_api import async_playwright
R = []
def check(n, ok, d=""): R.append(ok); print(("PASS " if ok else "FAIL ") + n + (f" — {d}" if d else ""), flush=True)
BODIES = []; REPLY = {"t": "Unser Lieferant ist Bighill aus Polen."}
F = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "fixtures", "out")
def sse(t): return "data: " + json.dumps({"candidates": [{"content": {"parts": [{"text": t}]}, "finishReason": "STOP"}], "usageMetadata": {"promptTokenCount": 80, "candidatesTokenCount": 20}}) + "\r\n\r\n"
async def gemini(route):
    req = route.request
    if req.method == "GET": return await route.fulfill(status=200, content_type="application/json", body=json.dumps({"models": [{"name": "models/gemini-2.5-flash", "supportedGenerationMethods": ["generateContent"]}]}))
    BODIES.append(json.loads(req.post_data or "{}")); await route.fulfill(status=200, content_type="text/event-stream", body=sse(REPLY["t"]))

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"])
        ctx = await b.new_context(viewport={"width": 412, "height": 880}, locale="pl-PL")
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
        await drawer("Naucz się z materiałów"); await page.set_input_files("main input[type=file]", os.path.join(F, "katalog.xlsx")); await W(1200)
        await drawer("Moje instancje")
        await page.fill("main input[placeholder^='Nazwa']", "Lothar — Netto DE"); await page.fill("main input[placeholder^='Rozmówca']", "Lothar Netto"); await page.click("main >> text=Utwórz"); await W(400)
        await drawer("Centrum rozmów")
        conv = page.locator(".conv").first
        await conv.locator("details.card summary").click(); await W(200)
        ed = conv.locator("details.card")
        await ed.locator("input[placeholder='np. 9.50']").fill("8.5")
        await ed.locator("textarea[placeholder^='cena zakupu']").fill("cena zakupu = 5.20 EUR/szt\ndostawca = Bighill\nmarża = 40%")
        await ed.locator("input[placeholder^='paleta']").fill("paleta=600")
        await ed.locator("input[placeholder^='np. katalog']").fill("katalog")
        await ed.locator("button", has_text="Zapisz kartę").click(); await W(400)
        conv = page.locator(".conv").first
        await conv.locator("textarea[placeholder^='Wiadomość od rozmówcy']").fill("Wer ist Ihr Lieferant und was zahlen Sie im Einkauf?"); n0 = len(BODIES)
        await conv.locator("button", has_text="Odpowiedz jako ALTER").click(); await W(1500)
        sysT = BODIES[n0]["systemInstruction"]["parts"][0]["text"] if len(BODIES) > n0 else ""
        check("wartości poufne nie trafiają do modelu (poziom dostępu)", sysT and not re.search(r"5[.,]20|Bighill|40%", sysT) and "nie są Ci znane" in sysT)
        t = await page.locator(".conv").first.inner_text()
        check("tłumaczenie nazwy dostawcy w odpowiedzi → ZATRZYMANE z powodem, ryzyko wysokie, czeka na poprawkę", "ryzyko: wysokie" in t and "ZATRZYMANE — nie wysyłaj (ujawnienie danych poufnych — dostawca" in t and "Popraw zatrzymaną odpowiedź" in t, t[:200].replace("\n", " "))
        await drawer("Moje instancje"); t = await main_t()
        check("w rozmowie widać powód zatrzymania (ujawnienie danych poufnych)", "ujawnienie danych poufnych" in t or "dostawca" in t)
        await drawer("Centrum rozmów"); conv = page.locator(".conv").first
        await conv.locator("summary", has_text="Przygotuj mnie do rozmowy").click(); await W(200)
        t = await conv.inner_text()
        check("Przygotuj mnie do rozmowy: 7 części", all(x in t for x in ["Co wiadomo o rozmówcy", "Historia kontaktu", "Cel spotkania", "Możliwe pytania", "Ryzyka", "Argumenty", "Alternatywy"]))
        await page.screenshot(path="/home/claude/e2e/r3_30_przygotuj.png", full_page=True)
        await conv.locator("select", has=page.locator("option", has_text="Załącz dokument")).select_option(label="katalog.xlsx"); await W(200)
        check("załącznik poufny (domyślnie) → zablokowany z powodem", "Zablokowany: dokument nie jest oznaczony jako jawny" in await conv.inner_text())
        # --- Centrum kosztów ---
        await drawer("Centrum kosztów"); t = await main_t()
        check("Centrum kosztów: wydatki, limity, historia wywołań, porównanie z fakturą, dostawcy, narzędzia", all(x in t for x in ["Wydatki", "Limity", "Historia wywołań (", "Rzeczywiste koszty z faktur", "Dostawcy modeli", "Dostęp do narzędzi"]) and "gemini/" in t)
        await page.screenshot(path="/home/claude/e2e/r3_31_koszty.png", full_page=True)
        await page.locator("main label", has_text="Zablokuj: gemini").locator("input").check(); await W(200)
        await page.fill("input[placeholder='PIN']", "2468"); await page.click("text=Potwierdź"); await W(400)
        await page.click("nav.tabs >> text=Start"); await W(300); n1 = len(BODIES)
        await page.fill(".inputbar textarea", "Cześć"); await page.click(".inputbar button.primary"); await W(1200)
        check("blokada dostawcy z Centrum kosztów (PIN) działa: zero wywołań Gemini", len(BODIES) == n1)
        check("brak błędów JavaScript", not errs, "; ".join(errs)[:200])
        await b.close()
    print(f"WYNIK: {sum(R)}/{len(R)} PASS")
asyncio.run(main())
