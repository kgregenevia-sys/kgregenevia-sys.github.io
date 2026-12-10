# ORDER 002 / pakiety 9–11 w przeglądarce: Połączenia (Gmail: błąd → połączone dopiero po odpowiedzi usługi, odczyt,
# szkic, zatwierdzenie PIN-em = szkic w Gmailu bez wysyłki, odłączenie), Cykl sprzedaży (etapy, wynagrodzenie,
# dopasowanie, izolacja firm), pulpit (szybkie przyciski, stan usług), pomoc kontekstowa, wprowadzenie, wstecz.
# API Google = atrapa sieciowa (logika, nie prawdziwe konto).
import asyncio, json, re
from playwright.async_api import async_playwright
R = []
def check(n, ok, d=""): R.append(ok); print(("PASS " if ok else "FAIL ") + n + (f" — {d}" if d else ""), flush=True)
G = []; TOKEN_OK = {"v": False}
async def google(route):
    u = route.request.url; G.append((route.request.method, u))
    if not TOKEN_OK["v"]: return await route.fulfill(status=401, body="{}")
    if u.endswith("/profile"): return await route.fulfill(status=200, content_type="application/json", body=json.dumps({"emailAddress": "michal@example.com"}))
    if "/messages?" in u: return await route.fulfill(status=200, content_type="application/json", body=json.dumps({"messages": [{"id": "m1"}]}))
    if "/messages/m1" in u: return await route.fulfill(status=200, content_type="application/json", body=json.dumps({"snippet": "Hallo", "payload": {"headers": [{"name": "From", "value": "Lothar <l@netto.de>"}, {"name": "Subject", "value": "Angebot EYFEL"}]}}))
    if u.endswith("/drafts"): return await route.fulfill(status=200, content_type="application/json", body=json.dumps({"id": "d1"}))
    await route.fulfill(status=404, body="{}")

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"])
        ctx = await b.new_context(viewport={"width": 412, "height": 880}, locale="pl-PL")
        page = await ctx.new_page(); errs = []; page.on("pageerror", lambda e: errs.append(str(e))); page.on("dialog", lambda d: asyncio.ensure_future(d.accept()))
        await page.route(re.compile(r"googleapis\.com/gmail"), google)
        await page.goto("http://localhost:4173/"); await page.wait_for_selector("text=Ustaw PIN i zacznij")
        await page.fill("input[placeholder='••••']", "2468"); await page.fill("input[placeholder='powtórz']", "2468"); await page.click("text=Ustaw PIN i zacznij"); await page.wait_for_selector("header.top")
        W = page.wait_for_timeout; main_t = lambda: page.inner_text("main")
        async def drawer(item): await page.click("header.top .burger"); await W(250); await page.locator(".drawer .item", has_text=item).first.click(); await W(450)
        async def pin(): await page.fill("input[placeholder='PIN']", "2468"); await page.click("text=Potwierdź"); await W(500)
        # --- pulpit, wprowadzenie, pomoc ---
        t = await page.inner_text(".homestrip")
        check("pulpit: szybkie przyciski, stan usług, propozycja wprowadzenia", all(x in t for x in ["Rozmowy", "Mózg", "Nauka", "Wideo", "Sprzedaż", "Stan usług", "Pierwszy raz w ALTER?"]))
        await page.click("text=Zobacz wprowadzenie (1 min)"); await W(200)
        steps = 0
        while await page.locator(".help-box").count() and steps < 6:
            steps += 1; await page.locator(".help-box button.primary").click(); await W(200)
        check("wprowadzenie: 4 kroki, potem znika z pulpitu", steps == 4 and "Pierwszy raz w ALTER?" not in await page.inner_text(".homestrip"))
        await drawer("Cykl sprzedaży"); await page.click("header.top .help-btn"); await W(200)
        t = await page.inner_text(".help-box"); check("pomoc kontekstowa: opis bieżącego ekranu", "Pomoc: Cykl sprzedaży" in t and "Lead → płatność" in t)
        await page.screenshot(path="/home/claude/e2e/r3_52_pomoc.png")
        await page.keyboard.press("Escape"); await W(200)
        # --- Połączenia ---
        await drawer("Połączenia"); g = page.locator("[data-connector=gmail]")
        await g.locator("summary", has_text="Podaj dane dostępowe").click(); await g.locator("input[type=password]").fill("ya29.TEST")
        await g.locator("button", has_text="Zapisz i sprawdź połączenie").click(); await W(800)
        check("zła autoryzacja → status „błąd”, nie „połączone”", "błąd" in await page.locator("[data-connector=gmail] .badge").inner_text())
        TOKEN_OK["v"] = True; g = page.locator("[data-connector=gmail]")
        await g.locator("summary", has_text="Zmień dane dostępowe").click(); await g.locator("input[type=password]").fill("ya29.TEST")
        await g.locator("button", has_text="Zapisz i sprawdź połączenie").click(); await W(800)
        t = await page.locator("[data-connector=gmail]").inner_text()
        check("połączone dopiero po odpowiedzi usługi; minimalne uprawnienia (bez wysyłania)", "połączone" in t and "michal@example.com" in t and "wysyłanie ✗" in t)
        await page.locator("[data-connector=gmail] button", has_text="Odczytaj").click(); await W(800)
        await page.locator("[data-connector=gmail] summary", has_text="Pobrane dane").click()
        check("odczyt skrzynki: wiadomość z nadawcą i tematem", "Angebot EYFEL — Lothar" in await page.locator("[data-connector=gmail]").inner_text())
        g = page.locator("[data-connector=gmail]"); await g.locator("summary", has_text="Przygotuj wiadomość").click()
        await g.locator("input[placeholder^='Do']").fill("l@netto.de"); await g.locator("input[placeholder='Temat']").fill("Oferta EYFEL"); await g.locator("textarea").fill("Cześć Lothar, w załączeniu oferta.")
        n0 = len(G); await g.locator("button", has_text="Przygotuj szkic").click(); await W(500)
        check("szkic lokalny: nic nie wychodzi do Gmaila", len(G) == n0)
        await page.locator("[data-connector=gmail] summary", has_text="Szkice do zatwierdzenia").click(); await page.locator("[data-connector=gmail] button", has_text="Zatwierdź (PIN)").click(); await pin()
        posts = [u for m_, u in G[n0:] if m_ == "POST"]
        check("zatwierdzenie PIN-em: SZKIC w Gmailu, bez wysyłki", len(posts) == 1 and posts[0].endswith("/drafts"), str(posts))
        await page.locator("[data-connector=gmail] button", has_text="Odłącz").click(); await W(500)
        check("odłączenie: status odłączone, dane usunięte", "odłączone" in await page.locator("[data-connector=gmail] .badge").inner_text() and "Pobrane dane" not in await page.locator("[data-connector=gmail]").inner_text())
        await page.screenshot(path="/home/claude/e2e/r3_50_polaczenia.png", full_page=True)
        # --- Cykl sprzedaży ---
        for name in ["EYFEL", "AUREU"]:
            await drawer("Mój biznes"); await page.fill("main input[placeholder^='Nazwa']", name); await page.locator("main button", has_text="Utwórz").first.click(); await W(400)
        await drawer("Cykl sprzedaży"); await page.select_option("main select >> nth=0", label="EYFEL"); await W(300)
        await page.fill("main input[placeholder^='Transakcja']", "EYFEL — 2 palety Netto"); await page.fill("main input[placeholder='Klient']", "Netto"); await page.fill("main input[placeholder='Wartość']", "10680"); await page.fill("main input[placeholder^='Prowizja']", "5%")
        await page.locator("main button", has_text="Dodaj").first.click(); await W(400)
        for _ in range(6): await page.locator("main [data-deal] button.primary").first.click(); await W(250)
        t = await main_t(); check("lejek: transakcja przeszła do „Umowa”, wynagrodzenie uzgodnione, prowizja 534", "Umowa (1)" in t and "wynagrodzenie: uzgodnione" in t and "prowizja 534.00" in t and "uzgodnione: 534.00" in t)
        await page.click("main >> text=Produkty i aktywa"); await page.fill("main input[placeholder='Produkt / aktywo']", "EYFEL Oud 50 ml"); await page.fill("main input[placeholder='Stan (szt.)']", "1200"); await page.fill("main input[placeholder='Cena sprzedaży']", "8.9"); await page.locator("main button", has_text="Dodaj").click(); await W(300)
        await page.click("main >> text=Zapotrzebowania"); await page.fill("main input[placeholder='Kupujący']", "Rossmann"); await page.fill("main input[placeholder='Czego szuka']", "perfumy EYFEL Oud"); await page.fill("main input[placeholder='Ilość']", "600"); await page.fill("main input[placeholder='Budżet']", "6000"); await page.locator("main button", has_text="Dodaj").click(); await W(300)
        await page.click("main >> text=Dopasowania"); t = await main_t()
        check("dopasowanie handlowe w przestrzeni EYFEL", "Rossmann ↔ EYFEL Oud 50 ml" in t and "zgodność 80% · 2/3 słów nazwy" in t)
        await page.screenshot(path="/home/claude/e2e/r3_51_sprzedaz.png", full_page=True)
        await page.select_option("main select >> nth=0", label="AUREU"); await W(300); t = await main_t()
        check("izolacja firm: AUREU nie widzi transakcji ani dopasowań EYFEL", "Rossmann" not in t and "Brak dopasowań" in t)
        await page.click("main >> text=Lejek"); t = await main_t(); check("izolacja firm: lejek AUREU pusty", "EYFEL — 2 palety" not in t)
        await page.click("nav.tabs >> text=Start"); await W(600); await page.screenshot(path="/home/claude/e2e/r3_00_pulpit.png", full_page=True)
        # --- wstecz ---
        await drawer("Moja pamięć"); await drawer("Laboratorium mózgu"); await page.keyboard.press("Escape"); await W(400)
        check("wstecz wraca do poprzedniego ekranu (nie na Start)", (await page.inner_text("main h2")).strip() == "Pamięć")
        check("brak błędów JavaScript", not errs, "; ".join(errs)[:200])
        await b.close()
    print(f"WYNIK: {sum(R)}/{len(R)} PASS")
asyncio.run(main())
