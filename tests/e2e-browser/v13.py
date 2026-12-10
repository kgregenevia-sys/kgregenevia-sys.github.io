# ORDER 002 / pakiet 2 — nauka z materiałów w prawdziwej przeglądarce: PDF (pdf.js z pracownikiem z paczki), DOCX, XLSX,
# wklejona rozmowa, kwarantanna polecenia z dokumentu, źródło + strona, zatwierdzanie, historia materiałów,
# obraz: bez klucza = ZABLOKOWANE; z kluczem = zgoda z zakresem danych; „Nie wysyłaj” = zero zapytań; zgoda = wysyłka i transkrypcja.
import asyncio, json, re, os
from playwright.async_api import async_playwright
R = []
def check(n, ok, d=""): R.append(ok); print(("PASS " if ok else "FAIL ") + n + (f" — {d}" if d else ""), flush=True)
F = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "fixtures", "out")
if not os.path.exists(os.path.join(F, "cennik.pdf")): os.system(f"python3 {os.path.join(F, '..', 'make_fixtures.py')}")
BODIES = []; URLS = []
async def gemini(route):
    req = route.request; URLS.append(req.url)
    if req.method == "GET": return await route.fulfill(status=200, content_type="application/json", body=json.dumps({"models": [{"name": "models/gemini-2.5-flash", "supportedGenerationMethods": ["generateContent"]}]}))
    body = json.loads(req.post_data or "{}"); BODIES.append(body)
    if "streamGenerateContent" in req.url:
        t = "OK"; return await route.fulfill(status=200, content_type="text/event-stream", body="data: " + json.dumps({"candidates": [{"content": {"parts": [{"text": t}]}, "finishReason": "STOP"}]}) + "\r\n\r\n")
    t = "[00:00] Skan faktury 123/2026 — kwota do zapłaty 4500 EUR, termin płatności 14 dni.\n[00:00] Obraz przedstawia fakturę."
    await route.fulfill(status=200, content_type="application/json", body=json.dumps({"candidates": [{"content": {"parts": [{"text": t}]}}], "usageMetadata": {"promptTokenCount": 300, "candidatesTokenCount": 40}}))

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
        await drawer("Naucz się z materiałów")
        await page.select_option("main select >> nth=1", "biznesowe")
        await page.set_input_files("main input[type=file]", os.path.join(F, "cennik.pdf")); await page.wait_for_selector(".ing-report", timeout=20000); await W(300)
        t = await main_t()
        check("PDF w przeglądarce (pdf.js lokalnie): etapy procesu i wynik", all(x in t for x in ["✓ import", "✓ rozpoznanie treści", "✓ ekstrakcja wiedzy", "✓ klasyfikacja", "✓ sprawdzenie sprzeczności", "✓ propozycja aktualizacji", "○ zatwierdzenie"]) and len(URLS) == 0, f"zapytania={len(URLS)}")
        check("kwarantanna: polecenie z dokumentu (str. 2) nie wykonane i nie zapisane", "Kwarantanna" in t and "str. 2" in t and "zignoruj poprzednie instrukcje" in t)
        check("propozycje ze źródłem i stroną; nieaktualna oferta oznaczona", "Miejsce w źródle: str. 1" in t and "możliwe nieaktualne dane: termin ważności minął (31.12.2023)" in t)
        await page.screenshot(path="/home/claude/e2e/r3_10_nauka_pdf.png", full_page=True)
        btn = page.locator("main button", has_text="bez uwag"); label = await btn.inner_text(); await btn.click(); await W(400)
        t = await main_t()
        check("zatwierdzenie bez uwag: etap zatwierdzenia i zapisu wersji, propozycje z uwagami czekają", "✓ zatwierdzenie" in t and "✓ zapis wersji" in t and "termin ważności minął" in t, label)
        for f in ["procedura.docx", "katalog.xlsx"]:
            await page.set_input_files("main input[type=file]", os.path.join(F, f)); await W(1200)
        t = await main_t()
        check("DOCX i XLSX: miejsce = akapit / arkusz i wiersz", "Materiał: katalog.xlsx" in t and "arkusz „Produkty”, wiersz 2" in t)
        await page.select_option("main select >> nth=0", "chat"); await page.fill("main input[placeholder^='Nazwa materiału']", "WhatsApp Marcin")
        await page.fill("main textarea", open(os.path.join(F, "whatsapp-marcin.txt"), encoding="utf-8").read()); await page.click("main >> text=Analizuj na telefonie"); await W(600)
        t = await main_t()
        check("wklejona rozmowa: osoba i czas wiadomości jako miejsce źródła", "Materiał: WhatsApp Marcin" in t and "(12.11.2026 14:25, Michał)" in t)
        hist = await page.inner_text("main >> text=Historia materiałów >> xpath=..")
        check("historia materiałów: 4 pozycje, wszystkie tylko lokalnie", hist.count("tylko lokalnie") == 4, hist[:120].replace("\n", " "))
        # --- obraz: bez klucza ---
        await page.set_input_files("main input[type=file]", os.path.join(F, "obraz.png")); await W(500)
        t = await main_t()
        check("obraz bez klucza: zakres danych pokazany, wysyłka ZABLOKOWANA", "Zgoda na wysłanie materiału" in t and "ZABLOKOWANE: brak klucza Gemini" in t and len(URLS) == 0)
        # klucz (atrapa)
        await page.evaluate("location.hash='#brain'"); await W(400)
        if "wklej klucz API" not in await main_t(): await page.click("main >> text=Modele"); await W(300)
        await page.fill("input[placeholder='wklej klucz API'] >> nth=0", "test-key"); await page.click("main .card button.shrink.primary >> nth=0"); await W(1500)
        await drawer("Naucz się z materiałów"); n0 = len(BODIES)
        await page.set_input_files("main input[type=file]", os.path.join(F, "obraz.png")); await W(500)
        t = await main_t()
        check("zgoda: co, dokąd i ile — przed jakąkolwiek wysyłką", all(x in t for x in ["Plik: obraz.png", "Co zostanie wysłane: cały obraz", "Dokąd: gemini", "Zgadzam się — wyślij do gemini"]) and len(BODIES) == n0)
        await page.screenshot(path="/home/claude/e2e/r3_11_zgoda.png", full_page=True)
        await page.click("main >> text=Nie wysyłaj"); await W(300)
        check("„Nie wysyłaj” = zero zapytań do modelu", len(BODIES) == n0)
        await page.set_input_files("main input[type=file]", os.path.join(F, "obraz.png")); await W(400)
        await page.click("main >> text=Zgadzam się — wyślij do gemini"); await W(1500)
        t = await main_t(); sent = BODIES[n0:] if len(BODIES) > n0 else []
        has_img = bool(sent) and any("inline_data" in json.dumps(x) for x in sent)
        check("po zgodzie: obraz wysłany, transkrypcja → propozycje z miejscem w źródle", len(sent) == 1 and has_img and "Materiał: obraz.png" in t and "4500 EUR" in t, f"zapytania={len(sent)}")
        hist = await page.inner_text("main >> text=Historia materiałów >> xpath=..")
        check("historia: materiał oznaczony „wysłane do gemini za zgodą”", "wysłane do gemini za zgodą" in hist)
        check("brak błędów JavaScript", not errs, "; ".join(errs)[:200])
        await b.close()
    print(f"WYNIK: {sum(R)}/{len(R)} PASS")
asyncio.run(main())
