# ORDER 002 / pakiet 1 — Mózg 2.0 w prawdziwej przeglądarce: mapa funkcjonalna (przybliżanie, wybór obszaru, panel),
# widok listy, „Rozwijaj mój mózg” (7 informacji przed zapisem, zatwierdzenie), powiązania i odbiorcy wiedzy w obszarze,
# Laboratorium (symulacja regułowa vs rzeczywiste wywołanie — atrapa Gemini po sieci), „Co ALTER o mnie rozumie”,
# zrzuty w jasnym i ciemnym motywie. Model Gemini = atrapa sieciowa (sprawdza logikę, nie jakość odpowiedzi).
import asyncio, json, os, re, sys
from playwright.async_api import async_playwright
R = []
def check(n, ok, d=""): R.append(ok); print(("PASS " if ok else "FAIL ") + n + (f" — {d}" if d else ""), flush=True)
BODIES = []
SHOTS = sys.argv[1] if len(sys.argv) > 1 else "/home/claude/e2e"
def sse(text):
    return "".join("data: " + json.dumps({"candidates": [{"content": {"parts": [{"text": text[i:i + 30]}]}}]}) + "\r\n\r\n" for i in range(0, len(text), 30)) + "data: " + json.dumps({"candidates": [{"content": {"parts": [{"text": ""}]}, "finishReason": "STOP"}], "usageMetadata": {"promptTokenCount": 50, "candidatesTokenCount": 20}}) + "\r\n\r\n"
async def gemini(route):
    req = route.request
    if req.method == "POST" and "Odpowiedz: ok" in (req.post_data or ""): return await route.fulfill(status=200, content_type="application/json", body=json.dumps({"candidates": [{"content": {"parts": [{"text": "ok"}]}}]}))  # sprawdzenie modelu przy zapisie klucza (rc.4)
    if req.method == "GET": return await route.fulfill(status=200, content_type="application/json", body=json.dumps({"models": [{"name": "models/gemini-2.5-flash", "supportedGenerationMethods": ["generateContent"]}]}))
    body = json.loads(req.post_data or "{}"); BODIES.append(body); sysT = body["systemInstruction"]["parts"][0]["text"]
    if "TRYB LABORATORIUM" in sysT: t = "TWARDO: 15% nie. Mogę dać 3% przy przedpłacie." if "Stanowczość 8/10" in sysT else "ELASTYCZNIE: porozmawiajmy o 5% przy większym wolumenie."
    else: t = "OK"
    await route.fulfill(status=200, content_type="text/event-stream", body=sse(t))

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"], slow_mo=int(os.environ.get("SLOWMO", "0")))
        rec = os.environ.get("REC")  # REC=<katalog> → nagranie wideo działania mózgu
        ctx = await b.new_context(viewport={"width": 412, "height": 880}, locale="pl-PL", **({"record_video_dir": rec, "record_video_size": {"width": 412, "height": 880}} if rec else {}))
        page = await ctx.new_page(); errs = []; page.on("pageerror", lambda e: errs.append(str(e)))
        page.on("dialog", lambda d: asyncio.ensure_future(d.accept()))
        await page.route(re.compile(r"generativelanguage\.googleapis\.com"), gemini)
        await page.goto("http://localhost:4173/"); await page.wait_for_selector("text=Ustaw PIN i zacznij")
        await page.fill("input[placeholder='••••']", "2468"); await page.fill("input[placeholder='powtórz']", "2468"); await page.click("text=Ustaw PIN i zacznij"); await page.wait_for_selector("header.top")
        W = page.wait_for_timeout
        main_t = lambda: page.inner_text("main")
        async def drawer(item): await page.click("header.top .burger"); await W(250); await page.locator(".drawer .item", has_text=item).first.click(); await W(450)
        # --- mapa ---
        await page.click("nav.tabs >> text=Mój mózg"); await W(500)
        n = await page.locator(".bm-node").count(); vb0 = await page.get_attribute(".bm-svg", "viewBox")
        check("mapa funkcjonalna: 15 obszarów jako węzły z ikoną i liczbą", n == 15 and "0 elem." in await main_t(), f"węzły={n}")
        await page.click(".bm-tools >> text=+"); await W(200); vb1 = await page.get_attribute(".bm-svg", "viewBox")
        check("przybliżanie zmienia widok mapy", float(vb1.split()[2]) < float(vb0.split()[2]), f"{vb0} → {vb1}")
        await page.click(".bm-tools >> text=Cały mózg"); await W(200)
        await page.dispatch_event(".bm-node[data-area=negocjacje]", "click"); await W(300)
        t = await page.inner_text(".bm-panel")
        check("wybór obszaru: panel z opisem, kategorią, licznikami, datą, powiązaniami i odbiorcami", all(x in t for x in ["Negocjacje", "Jak działam z ludźmi", "zatwierdzonych", "oczekuje", "Powiązania", "Otwórz obszar", "Rozwijaj", "Testuj w laboratorium"]), t.replace("\n", " ")[:160])
        await page.screenshot(path=f"{SHOTS}/r3_01_mapa.png", full_page=True)
        # --- Rozwijaj mój mózg (z panelu: strategia dla Negocjacji) ---
        await page.click(".bm-panel >> text=Rozwijaj"); await W(400)
        check("Rozwijaj z obszaru: od razu kreator „Strategia negocjacyjna”", "Strategia negocjacyjna → obszar „Negocjacje”" in await main_t())
        await page.fill("textarea[data-q='0']", "Rabat daję tylko za większy wolumen zamówienia"); await page.fill("textarea[data-q='2']", "Kończę rozmowę, gdy klient żąda zapłaty po 120 dniach")
        await page.click("main >> text=Pokaż, co zrozumiałeś"); await W(300)
        t = await main_t()
        check("podgląd przed zapisem: 7 informacji dla każdej odpowiedzi", all(x in t for x in ["Czego się nauczę", "Gdzie trafi", "Na jakiej podstawie", "Co się zmieni", "Gdzie będzie używane", "Kto dostanie dostęp", "Sprzeczności"]) and t.count("Gdzie trafi") == 2)
        await page.screenshot(path=f"{SHOTS}/r3_02_rozwijaj.png", full_page=True)
        await page.click("main >> text=Zapisz jako propozycje do zatwierdzenia"); await W(400)
        t = await main_t()
        check("zapis = propozycje czekające na Stwórcę (nic nie wchodzi samo)", "czekają na Twoje zatwierdzenie" in t and t.count("NOWY ELEMENT MÓZGU") == 2)
        await page.click("main >> text=Zatwierdź wszystkie"); await W(400)
        await page.click("main >> text=Ucz dalej"); await W(300)
        await page.locator(".teach-pick", has_text="Nowa wiedza").click(); await W(200)
        await page.fill("textarea[data-q='0']", "Przy wolumenie powyżej 500 sztuk rabat 3% jest u nas standardem"); await page.click("main >> text=Pokaż, co zrozumiałeś"); await W(200)
        await page.click("main >> text=Zapisz jako propozycje do zatwierdzenia"); await W(300); await page.click("main >> text=Zatwierdź wszystkie"); await W(300)
        await page.click("nav.tabs >> text=Mój mózg"); await W(500)
        links = await page.locator(".bm-link").count(); t = await main_t()
        check("mapa po nauce: liczby z danych i rzeczywista linia powiązania (wspólne pojęcia)", links >= 1 and "2 elem." in t and "1 elem." in t, f"linie={links}")
        # --- obszar: nagłówek, 11. powiązania, 12. odbiorcy ---
        await page.dispatch_event(".bm-node[data-area=negocjacje]", "click"); await W(200); await page.click(".bm-panel >> text=Otwórz obszar"); await W(400)
        t = await main_t()
        check("obszar: ikona, kategoria, statystyki, 11. Powiązania (Wiedza), 12. Kto korzysta (Prywatny ALTER)", all(x in t for x in ["🤝 Negocjacje", "ostatnia zmiana", "11. Powiązania z innymi obszarami (1)", "Wiedza", "wspólne pojęcia", "12. Kto korzysta z tej wiedzy", "Prywatny ALTER"]), t[:120].replace("\n", " "))
        await page.screenshot(path=f"{SHOTS}/r3_03_obszar.png", full_page=True)
        # --- lista ---
        await page.click("main >> text=← Mapa mózgu"); await W(300); await page.click("main >> text=Lista"); await W(300)
        n = await page.locator(".bnode").count(); t = await main_t()
        check("widok listy: 15 obszarów w 5 kategoriach z licznikami i opisem", n == 15 and all(x in t.upper() for x in ["KIM JESTEM", "JAK DZIAŁAM Z LUDŹMI", "CO WIEM", "JAK MYŚLĘ I DECYDUJĘ", "OCHRONA I UPRAWNIENIA"]), f"pozycje={n}")
        await page.screenshot(path=f"{SHOTS}/r3_04_lista.png", full_page=True)
        # --- laboratorium: symulacja regułowa ---
        await drawer("Laboratorium mózgu")
        n0 = len(BODIES)
        await page.locator("main button", has_text="Symulacja regułowa").click(); await W(500)
        t = await main_t(); kinds = await page.locator(".lab-kind").all_inner_texts()
        check("laboratorium: symulacja regułowa obok siebie, bez wywołania modelu, z użytą wiedzą i zasadami", len(kinds) == 2 and all("SYMULACJA REGUŁOWA" in k for k in kinds) and len(BODIES) == n0 and "Rabat daję tylko za większy wolumen" in t and "Zastosowane zasady" in t and "Stanowczość 8/10" in t)
        check("bez klucza: rzeczywiste wywołanie zablokowane z wyjaśnieniem", await page.locator("main button", has_text="Rzeczywiste wywołanie modelu").is_disabled() and "wymaga klucza modelu" in t)
        # klucz (atrapa) → rzeczywiste wywołanie
        await page.evaluate("location.hash='#brain'"); await W(400)
        if "wklej klucz API" not in await main_t(): await page.click("main >> text=Modele"); await W(300)
        await page.fill("input[placeholder='wklej klucz API'] >> nth=0", "test-key"); await page.click("main .card button.shrink.primary >> nth=0"); await W(1500)
        await drawer("Laboratorium mózgu"); n0 = len(BODIES)
        await page.click("main >> text=Rzeczywiste wywołanie modelu"); await W(2500)
        kinds = await page.locator(".lab-kind").all_inner_texts(); txts = await page.locator(".lab-text").all_inner_texts()
        sys_ = [b["systemInstruction"]["parts"][0]["text"] for b in BODIES[n0:]]; users = [b["contents"][-1]["parts"][0]["text"] for b in BODIES[n0:]]
        check("rzeczywiste wywołanie: 2 zapytania, ten sam scenariusz, oznaczenie dostawcy i czasu", len(sys_) == 2 and users[0] == users[1] and all("RZECZYWISTE WYWOŁANIE: gemini" in k for k in kinds), " | ".join(kinds))
        check("różne konfiguracje → różne odpowiedzi obok siebie (stanowczość 5 vs 8)", len(txts) == 2 and "ELASTYCZNIE" in txts[0] and "TWARDO" in txts[1])
        check("do modelu trafia tylko zatwierdzona wiedza z testu (ta sama w obu)", all("Rabat daję tylko za większy wolumen" in s for s in sys_) and all("TRYB LABORATORIUM" in s for s in sys_))
        await page.screenshot(path=f"{SHOTS}/r3_05_laboratorium.png", full_page=True)
        # --- co ALTER o mnie rozumie ---
        await drawer("Co ALTER o mnie rozumie")
        t = await main_t()
        check("„Co ALTER o mnie rozumie”: zatwierdzona wiedza w sekcjach, hipotezy osobno, bez diagnozy", all(x in t for x in ["Jak prowadzisz rozmowy (2)", "Hipotezy do potwierdzenia", "nie jest to diagnoza", "Jak zmienia się Twój zatwierdzony profil"]), t[:200].replace("\n", " "))
        await page.screenshot(path=f"{SHOTS}/r3_06_rozumie.png", full_page=True)
        # --- ciemny motyw: mapa czytelna ---
        await page.evaluate("document.documentElement.setAttribute('data-theme','dark')"); await page.click("nav.tabs >> text=Mój mózg"); await W(400)
        await page.click("main >> text=Mapa"); await W(300)
        await page.screenshot(path=f"{SHOTS}/r3_07_mapa_ciemny.png", full_page=True)
        check("brak błędów JavaScript", not errs, "; ".join(errs)[:200])
        await ctx.close(); await b.close()
    print(f"WYNIK: {sum(R)}/{len(R)} PASS")
asyncio.run(main())
