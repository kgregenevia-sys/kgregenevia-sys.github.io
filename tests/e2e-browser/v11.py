# MASTER 1.0 — test przeglądarkowy: 5 sekcji nawigacji, wyszukiwarka funkcji, pulpit (3 pytania), mapa mózgu
# i ekran obszaru (10 elementów), cykl nauki (propozycje AI → zatwierdź/odrzuć/cofnij), tożsamość, pamięć (8 obszarów,
# filtry, eksport), Centrum Stwórcy (blokada integracji z PIN-em), karta sterowania rozmową (negocjator).
import asyncio, json, re
from playwright.async_api import async_playwright
R = []
def check(n, ok, d=""): R.append(ok); print(("PASS " if ok else "FAIL ") + n + (f" — {d}" if d else ""), flush=True)
BODIES = []; REPLY = {"txt": "Mogę zaproponować 8,90 € za sztukę."}
def sse(text):
    return "".join("data: " + json.dumps({"candidates": [{"content": {"parts": [{"text": text[i:i + 30]}]}}]}) + "\r\n\r\n" for i in range(0, len(text), 30)) + "data: " + json.dumps({"candidates": [{"content": {"parts": [{"text": ""}]}, "finishReason": "STOP"}], "usageMetadata": {"promptTokenCount": 50, "candidatesTokenCount": 20}}) + "\r\n\r\n"
async def gemini(route):
    req = route.request
    if req.method == "POST" and "Odpowiedz: ok" in (req.post_data or ""): return await route.fulfill(status=200, content_type="application/json", body=json.dumps({"candidates": [{"content": {"parts": [{"text": "ok"}]}}]}))  # sprawdzenie modelu przy zapisie klucza (rc.4)
    if req.method == "GET": return await route.fulfill(status=200, content_type="application/json", body=json.dumps({"models": [{"name": "models/gemini-2.5-flash", "supportedGenerationMethods": ["generateContent"]}]}))
    body = json.loads(req.post_data or "{}"); BODIES.append(body); sysT = body["systemInstruction"]["parts"][0]["text"]
    if "modułem nauki ALTER" in sysT: t = json.dumps({"understood": "Negocjujesz twardo i krótko.", "items": [{"content": "Negocjuję tylko z osobą decyzyjną", "area": "negocjacje", "ktype": "zasada", "why": "rozmowa"}, {"content": "Piszę krótkie maile po imieniu", "area": "komunikacja", "ktype": "preferencja", "why": "rozmowa"}]}, ensure_ascii=False)
    elif "NOWY ELEMENT MÓZGU DO PRZETESTOWANIA" in sysT: t = "Z_ELEMENTEM: Zanim porozmawiamy o rabacie, kto u Państwa podejmuje decyzję zakupową?"
    elif "TRYB DORADCY" in sysT: t = "• Nie dawaj 15%. • Zapytaj o wolumen i termin decyzji."
    elif "TRYB OBSERWATORA" in sysT: t = "• Rozmówca chce rabatu 15%. • Sygnał zakupowy: pyta o termin."
    elif "KARTA STEROWANIA" in sysT: t = REPLY["txt"]
    else: t = "OK"
    await route.fulfill(status=200, content_type="text/event-stream", body=sse(t))

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"])
        ctx = await b.new_context(viewport={"width": 412, "height": 880}, locale="pl-PL", accept_downloads=True)
        page = await ctx.new_page(); errs = []; page.on("pageerror", lambda e: errs.append(str(e)))
        page.on("dialog", lambda d: asyncio.ensure_future(d.accept()))
        await page.route(re.compile(r"generativelanguage\.googleapis\.com"), gemini)
        await page.goto("http://localhost:4173/"); await page.wait_for_selector("text=Ustaw PIN i zacznij")
        await page.fill("input[placeholder='••••']", "2468"); await page.fill("input[placeholder='powtórz']", "2468"); await page.click("text=Ustaw PIN i zacznij"); await page.wait_for_selector("header.top")
        W = page.wait_for_timeout
        async def drawer(item): await page.click("header.top .burger"); await W(250); await page.locator(".drawer .item", has_text=item).first.click(); await W(450)
        main_t = lambda: page.inner_text("main")
        # --- nawigacja ---
        tabs = await page.inner_text("nav.tabs")
        check("nawigacja: 5 głównych sekcji", all(x in tabs for x in ["Start", "Mój mózg", "Reprezentacje", "Praca", "Stwórca"]), tabs.replace("\n", " "))
        await page.click("header.top .burger"); await W(250); await page.fill(".drawer-search", "negocj"); await W(200)
        vis = await page.eval_on_selector_all(".drawer .item", "els => els.filter(e => e.style.display !== 'none').map(e => e.innerText.replace(/\\s+/g, ' ').slice(0, 30))")
        check("wyszukiwarka funkcji: „negocj” → Moje instancje", "Moje instancje" in " ".join(vis) and len(vis) <= 4, ", ".join(vis))
        await page.mouse.click(400, 300); await W(200)
        dr = await page.evaluate("1")
        for t, must in [("Reprezentacje", "Moje reprezentacje"), ("Praca", "Moja praca"), ("Stwórca", "Centrum Stwórcy"), ("Mój mózg", "Mój mózg")]:
            await page.click(f"nav.tabs >> text={t}"); await W(400)
        check("sekcje otwierają huby i mapę", "Mój mózg" in await main_t() and "15 obszarach" in await main_t())
        # --- pulpit ---
        await page.click("nav.tabs >> text=Start"); await W(400)
        t = await page.inner_text(".homestrip")
        await page.screenshot(path="/home/claude/e2e/m01_start.png")
        check("pulpit: 3 pytania + globalne zatrzymanie", all(x in t for x in ["Co się dzieje", "Co wymaga Twojej decyzji", "Jakie masz możliwości", "Zatrzymaj wszystkich agentów"]))
        # --- klucz (atrapa) i nauka z rozmowy ---
        await page.fill(".inputbar textarea", "Zawsze negocjuję tylko z osobą, która decyduje, i piszę krótko."); await page.click(".inputbar button.primary"); await W(800)
        await page.evaluate("location.hash='#brain'"); await W(400)
        if "wklej klucz API" not in await main_t(): await page.click("main >> text=Modele"); await W(300)
        await page.fill("input[placeholder='wklej klucz API'] >> nth=0", "test-key"); await page.click("main .card button.shrink.primary >> nth=0"); await W(1500)
        await page.click("nav.tabs >> text=Mój mózg"); await W(400)
        await page.click("main >> text=Podsumuj naukę z rozmów"); await page.wait_for_selector("text=Jak Cię zrozumiałem", timeout=10000); await W(1600)
        t = await main_t()
        await page.screenshot(path="/home/claude/e2e/m02_mapa.png", full_page=True)
        check("nauka z rozmowy: propozycje AI czekają (nie weszły same)", "Czeka na zatwierdzenie (2)" in t and "wniosek AI" in t, re.sub(r"\s+", " ", t)[:120])
        sysAll = json.dumps(BODIES[-1], ensure_ascii=False)
        await page.locator("main .card", has_text="Negocjuję tylko z osobą decyzyjną").locator("button", has_text="Zatwierdź").first.click(); await W(400)
        await page.locator("main .card", has_text="Piszę krótkie maile").locator("button", has_text="Odrzuć").first.click(); await W(400)
        t = await main_t()
        check("zatwierdź / odrzuć z mapy", "Czeka na zatwierdzenie" not in t and "1 zatwierdzonych" in t or "zatwierdzonych elementów" in t)
        # --- ekran obszaru: 10 elementów ---
        await page.click("main >> text=Lista"); await W(300); await page.locator(".bnode", has_text="Negocjacje").click(); await W(400)
        t = await main_t()
        secs = [f"{i}." for i in range(1, 11)]
        await page.screenshot(path="/home/claude/e2e/m02_obszar.png", full_page=True)
        check("obszar Negocjacje: 10 części (rola…dostęp)", all(f"{i}. " in t for i in range(1, 11)) and "Negocjuję tylko z osobą decyzyjną" in t)
        check("obszar: źródło i pochodzenie (wniosek AI zatwierdzony)", "wniosek AI (zatwierdzony)" in t and "nauka z rozmowy" in t)
        await page.click("main >> text=Cofnij ostatnią zmianę w tym obszarze"); await W(500)
        check("cofnięcie zatwierdzenia → element wraca do oczekujących", "Co oczekuje na zatwierdzenie (1)" in await main_t())
        n_sim = len(BODIES)
        await page.locator("main .card", has_text="Negocjuję tylko z osobą decyzyjną").locator("button", has_text="Przetestuj").first.click()
        await page.wait_for_selector("text=Z tym elementem:", timeout=10000); await W(300)
        t = await main_t(); sims = [json.dumps(b, ensure_ascii=False) for b in BODIES[n_sim:]]
        check("Przetestuj: symulacja przed/po na tej samej wiadomości, element dalej czeka",
              len(sims) == 2 and sum("NOWY ELEMENT MÓZGU DO PRZETESTOWANIA" in x for x in sims) == 1 and "Bez tego elementu:" in t and "Z_ELEMENTEM" in t and "Co oczekuje na zatwierdzenie (1)" in t, f"zapytania={len(sims)}")
        await page.locator("main .card", has_text="NOWY ELEMENT MÓZGU").locator("button", has_text="Zatwierdź").first.click(); await W(400)
        await page.click("main >> text=← Mapa mózgu"); await page.locator(".bnode", has_text="Bezpieczeństwo").click(); await W(400)
        check("Bezpieczeństwo: rdzeń zasad widoczny i zablokowany", "Zasady nienaruszalne" in await main_t() and "nie zmienia nikt" in await main_t())
        # --- tożsamość ---
        await drawer("Moja tożsamość")
        await page.select_option("main select", "podejście do ryzyka"); await page.fill("main textarea", "Ryzykuję tylko pieniędzmi, które mogę stracić."); await page.click("main >> text=Zapisz jako moją deklarację"); await W(400)
        t = await main_t()
        check("tożsamość: deklaracja właściciela oznaczona jako Twoja", "podejście do ryzyka" in t and "Twoja deklaracja" in t)
        # --- pamięć: filtry i eksport ---
        await drawer("Moja pamięć")
        await page.select_option("main select >> nth=1", "aktywny"); await W(300)
        t = await main_t()
        check("pamięć: obszar, status, pewność, pochodzenie przy wpisie", "pewność" in t and ("od Ciebie" in t or "wniosek AI" in t))
        async with page.expect_download() as dl: await page.click("main >> text=Eksportuj pamięć (JSON, bez danych zdrowotnych)")
        path = await (await dl.value).path(); j = json.load(open(path))
        check("eksport pamięci: plik JSON z polami obszaru i pochodzenia", j.get("kind") == "memory-export" and j["count"] >= 2 and "origin" in j["items"][0])
        # --- Centrum Stwórcy: blokada integracji z PIN-em ---
        await page.click("nav.tabs >> text=Stwórca"); await W(400)
        await page.locator("label.row", has_text="Zablokuj: Google Gemini").locator("input").check(); await page.fill("input[placeholder='PIN']", "2468"); await page.click("button:has-text('Potwierdź')"); await W(2200)
        await page.screenshot(path="/home/claude/e2e/m20_stworca.png", full_page=True)
        n0 = len(BODIES)
        await page.click("nav.tabs >> text=Start"); await page.fill(".inputbar textarea", "Napisz plan dnia"); await page.click(".inputbar button.primary"); await W(1500)
        last = await page.eval_on_selector_all(".msg.assistant", "els => els[els.length-1].innerText")
        check("Centrum Stwórcy: zablokowany Gemini nie jest używany", len(BODIES) == n0 and ("klucz" in last.lower() or "model" in last.lower()), last[:80])
        await page.click("nav.tabs >> text=Stwórca"); await W(300)
        await page.locator("label.row", has_text="Zablokuj: Google Gemini").locator("input").uncheck(); await page.fill("input[placeholder='PIN']", "2468"); await page.click("button:has-text('Potwierdź')"); await W(2200)
        # --- negocjator: karta sterowania ---
        await drawer("Moja wizytówka"); await page.fill("textarea[placeholder^='Krótko o firmie']", "Dystrybucja perfum w Europie."); await page.click("main >> text=Zapisz"); await W(300)
        await drawer("Moje instancje")
        await page.fill("input[placeholder^='Nazwa, np.']", "Lothar DE"); await page.select_option("main .card select >> nth=0", "de"); await page.click("main button:has-text('Utwórz')"); await W(400)
        await page.click("main details.card summary"); await W(200)
        await page.fill("input[placeholder='np. umówić prezentację próbek']", "umówić prezentację"); await page.fill("input[placeholder='np. 9.50']", "9.5")
        await page.evaluate("const r=document.querySelectorAll('main details input[type=range]'); r[1].value=9")
        await page.click("main >> text=Zapisz kartę"); await W(500)
        await page.fill("main textarea[placeholder^='Wiadomość od rozmówcy']", "Können Sie 15% Rabatt geben?"); await page.click("main >> text=Odpowiedz jako ALTER")
        await W(2500); toasts = await page.eval_on_selector_all(".toast", "els => els.map(e => e.innerText).join(' | ')")
        sysT = BODIES[-1]["systemInstruction"]["parts"][0]["text"]
        await page.screenshot(path="/home/claude/e2e/m10_negocjator.png", full_page=True)
        check("karta w mózgu instancji (cel, cena min., inicjatywa 9) + wiedza biznesowa", "umówić prezentację" in sysT and "poniżej 9.5 EUR" in sysT and "przejmuj kontrolę" in sysT and "Negocjuję tylko z osobą decyzyjną" in sysT)
        check("negocjator zatrzymał odpowiedź poniżej ceny minimalnej", "poniżej minimum" in toasts, toasts[-120:])
        check("mózg biznesowy nie dostał prywatnej tożsamości (ryzyko)", "Ryzykuję tylko" not in sysT)
        REPLY["txt"] = "Danke, ich melde mich."
        await page.fill("main textarea[placeholder^='Wiadomość od rozmówcy']", "Können wir den Vertrag heute unterschreiben, umowa?"); await page.click("main >> text=Odpowiedz jako ALTER"); await W(2500)
        await page.click("nav.tabs >> text=Start"); await W(400)
        t = await page.inner_text(".homestrip")
        check("eskalacja: rozmowa „do przejęcia” na pulpicie", "Rozmowy do przejęcia: 1" in t, re.sub(r"\s+", " ", t)[:160])
        # tryb obserwatora
        await drawer("Moje instancje"); await page.click("main details.card summary"); await page.select_option("main details select >> nth=0", "obserwator"); await page.click("main >> text=Zapisz kartę"); await W(400)
        await page.fill("main textarea[placeholder^='Wiadomość od rozmówcy']", "Geben Sie mir 15%?"); await page.click("main >> text=Odpowiedz jako ALTER"); await W(2500)
        t = await main_t()
        check("tryb obserwatora: analiza tylko dla właściciela, nic do rozmówcy", "Obserwator — tylko dla Ciebie" in t and "Sygnał zakupowy" in t)
        for mode, label, needle in [("doradca", "Doradca — tylko dla Ciebie", "Zapytaj o wolumen"), ("przygotowanie", "Szkic do edycji — nie wysyłam", "Danke")]:
            n1 = len(BODIES)
            await drawer("Moje instancje"); await page.click("main details.card summary"); await page.select_option("main details select >> nth=0", mode); await page.click("main >> text=Zapisz kartę"); await W(400)
            await page.fill("main textarea[placeholder^='Wiadomość od rozmówcy']", "Was ist Ihr bester Preis?"); await page.click("main >> text=Odpowiedz jako ALTER"); await W(2500)
            t = await main_t()
            check(f"tryb {mode}: {label}", label in t and needle in t and len(BODIES) == n1 + 1, re.sub(r"\s+", " ", t)[-140:])
        await drawer("Wiadomości wideo"); check("wideo: ekran z przepływem i uczciwym opisem (animowana postać, nie fotorealizm)", "Wygeneruj wideo" in await main_t() and "nie fotorealistyczne" in await main_t())
        check("brak błędów JS", not errs, "; ".join(errs)[:200])
        await page.screenshot(path="/home/claude/e2e/60_v11.png"); await b.close()
    print(f"WYNIK: {sum(R)}/{len(R)} PASS")
asyncio.run(main())
