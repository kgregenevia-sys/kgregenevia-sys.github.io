# ALTER 1.0 — test przeglądarkowy całej aplikacji (Chrome, telefon 412×880 i 320×568).
# Modele: atrapa sieci Gemini/OpenAI (bez prawdziwych kluczy). Dane: prawdziwa IndexedDB + szyfrowanie.
import asyncio, json, re, sys
from playwright.async_api import async_playwright

R = []; RES = {}
def check(tid, n, ok, d=""):
    R.append(ok); RES.setdefault(tid, []).append(ok)
    print(("PASS " if ok else "FAIL ") + f"[{tid}] {n}" + (f" — {d}" if d else ""), flush=True)

BODIES = []; MODE = {"gemini_fail": False}
def sse_g(text):
    out = "".join("data: " + json.dumps({"candidates": [{"content": {"parts": [{"text": text[i:i + 25]}]}}]}) + "\r\n\r\n" for i in range(0, len(text), 25))
    return out + "data: " + json.dumps({"candidates": [{"content": {"parts": [{"text": ""}]}, "finishReason": "STOP"}], "usageMetadata": {"promptTokenCount": 120, "candidatesTokenCount": 40}}) + "\r\n\r\n"
def sse_o(text):
    out = "".join("data: " + json.dumps({"choices": [{"delta": {"content": text[i:i + 25]}}]}) + "\n\n" for i in range(0, len(text), 25))
    return out + "data: " + json.dumps({"choices": [], "usage": {"prompt_tokens": 2000, "completion_tokens": 900}}) + "\n\ndata: [DONE]\n\n"
REPLY = {"en": "Hello, I am the AI digital representative. EN-OK", "de": "Guten Tag, ich bin der KI-Vertreter. DE-OK", "ar": "مرحبا، أنا الممثل الرقمي بالذكاء الاصطناعي. AR-OK", "zh": "您好，我是AI数字代表。ZH-OK"}
def answer(sysT):
    if "planistą agenta" in sysT:
        return json.dumps({"steps": [{"title": "Przygotuj cennik", "action": {"type": "task", "title": "Przygotuj cennik dla Lothara"}}, {"title": "Mail do Lothara", "action": {"type": "email", "to": "lothar@example.de", "subject": "Spotkanie", "body": "Hi Lothar, proponuję spotkanie."}}]})
    m = re.search(r"Język rozmowy: (\w+)", sysT)
    if m: return REPLY.get(m.group(1), "OK")
    if "Przetłumacz na język polski" in sysT: return "Dzień dobry, jestem przedstawicielem AI."
    return "Rozumiem. MODEL-OK"
async def gemini(route):
    req = route.request
    if req.method == "POST" and "Odpowiedz: ok" in (req.post_data or ""): return await route.fulfill(status=200, content_type="application/json", body=json.dumps({"candidates": [{"content": {"parts": [{"text": "ok"}]}}]}))  # sprawdzenie modelu przy zapisie klucza (rc.4)
    if req.method == "GET":
        return await route.fulfill(status=200, content_type="application/json", body=json.dumps({"models": [{"name": "models/gemini-2.5-flash", "supportedGenerationMethods": ["generateContent"]}]}))
    body = json.loads(req.post_data or "{}"); BODIES.append(("gemini", body))
    if MODE["gemini_fail"]: return await route.fulfill(status=503, body="overloaded")
    await route.fulfill(status=200, content_type="text/event-stream", body=sse_g(answer(body["systemInstruction"]["parts"][0]["text"])))
async def openai(route):
    req = route.request
    if req.method == "GET":
        return await route.fulfill(status=200, content_type="application/json", body=json.dumps({"data": [{"id": "gpt-4o-mini"}, {"id": "gpt-4o"}]}))
    body = json.loads(req.post_data or "{}"); BODIES.append(("openai", body))
    await route.fulfill(status=200, content_type="text/event-stream", body=sse_o(answer(body["messages"][0]["content"]) + " OPENAI-OK"))

DRAWER = ["Porozmawiajmy", "Pulpit", "Mój mózg", "Moja tożsamość", "Moja pamięć", "Uczmy się razem", "Lustro osobowości", "Silnik AI i modele", "Moja postać", "Skaner twarzy", "Lustro na żywo", "Mój głos", "Moje instancje", "Moja wizytówka", "Wiadomości wideo", "Mój biznes", "Moje finanse", "Zadania", "Mój agent", "Dbamy o zdrowie", "Mój świat", "Integracje", "Centrum Stwórcy", "Bezpieczeństwo", "Aktualizacje", "Ustawienia", "Zdjęcia i nagrania"]
INIT = "(() => { const o = EventTarget.prototype.addEventListener; EventTarget.prototype.addEventListener = function (t, f, x) { if (t === 'click' || t === 'pointerup') this.__click = true; return o.call(this, t, f, x); }; })();"

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox", "--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream", "--enable-precise-memory-info"])
        ctx = await b.new_context(viewport={"width": 412, "height": 880}, locale="pl-PL", timezone_id="Europe/Warsaw", permissions=["microphone", "camera"])
        await ctx.add_init_script(INIT)
        page = await ctx.new_page()
        errs = []; page.on("pageerror", lambda e: errs.append(str(e)))
        page.on("dialog", lambda d: asyncio.ensure_future(d.accept()))
        await page.route(re.compile(r"generativelanguage\.googleapis\.com"), gemini)
        await page.route(re.compile(r"api\.openai\.com"), openai)
        await page.goto("http://localhost:4173/")
        await page.wait_for_selector("text=Ustaw PIN i zacznij", timeout=20000)
        check("T02", "pierwsze uruchomienie: ekran ustawienia PIN", await page.locator("text=Ustaw PIN i zacznij").count() == 1)
        await page.fill("input[placeholder='••••']", "2468"); await page.fill("input[placeholder='powtórz']", "2468")
        await page.click("text=Ustaw PIN i zacznij"); await page.wait_for_selector("header.top", timeout=30000)

        async def drawer(item):
            await page.click("header.top .burger"); await page.wait_for_timeout(250)
            await page.locator(".drawer .item", has_text=item).first.click(); await page.wait_for_timeout(450)
        async def main_text(): return await page.inner_text("main")
        async def say(t, wait=1500):
            await page.click("nav.tabs >> text=Start"); await page.fill(".inputbar textarea", t); await page.click(".inputbar button.primary"); await page.wait_for_timeout(wait)
            return await page.eval_on_selector_all(".msg.assistant", "els => els[els.length-1].innerText")

        # ---- T36/T37/T47: panel 20 sekcji, każda otwiera działający ekran, brak martwych przycisków ----
        await page.click("header.top .burger"); await page.wait_for_timeout(300)
        t = await page.inner_text(".drawer")
        missing = [x for x in DRAWER if x not in t]
        check("T36", "panel boczny: 5 sekcji, 27 funkcji w zadanej kolejności", not missing and [t.find(x) for x in DRAWER] == sorted(t.find(x) for x in DRAWER), ",".join(missing))
        await page.mouse.click(400, 400); await page.wait_for_timeout(200)
        dead_all = {}; empty = []
        for item in DRAWER:
            if item in ("Porozmawiajmy",): continue
            await drawer(item)
            txt = await main_text()
            if len(txt.strip()) < 30: empty.append(item)
            dead = await page.evaluate("[...document.querySelectorAll('main button')].filter(b => !b.__click && !b.onclick && !b.disabled).map(b => b.innerText.trim()).filter(Boolean)")
            if dead: dead_all[item] = dead
        check("T36", "każda sekcja otwiera ekran z treścią", not empty, ",".join(empty))
        check("T37", "brak martwych przycisków (każdy ma obsługę kliknięcia)", not dead_all, json.dumps(dead_all, ensure_ascii=False)[:200])
        check("T47", "brak błędów JS po przejściu całej aplikacji", not errs, "; ".join(errs)[:200])

        # ---- T38: małe ekrany ----
        await page.set_viewport_size({"width": 320, "height": 568})
        wide = []
        for item in DRAWER[1:]:
            await drawer(item)
            w = await page.evaluate("document.documentElement.scrollWidth")
            if w > 322: wide.append(f"{item}:{w}")
        check("T38", "320 px: żaden ekran nie wychodzi poza szerokość", not wide, ",".join(wide))
        await page.set_viewport_size({"width": 412, "height": 880})

        # ---- T33: bez Internetu — funkcje lokalne działają ----
        await ctx.set_offline(True)
        r = await say("zapamiętaj że Netto płaci w 30 dni od dostawy")
        check("T33", "offline: zapamiętaj", "Zapisane w pamięci" in r)
        r = await say("dodaj zadanie wysłać próbki EYFEL jutro o 10")
        check("T33", "offline: zadanie", "Dodane zadanie" in r)
        r = await say("co ustaliliśmy w sprawie Netto?")
        check("T33", "offline: odczyt pamięci z datą", "Netto" in r and "2026" in r, r[:80])
        await ctx.set_offline(False)

        # ---- T19/T18: polecenia pamięci ----
        r = await say("zmień moje wcześniejsze polecenie: Netto płaci w 45 dni od dostawy")
        check("T19", "zmień wcześniejsze polecenie (stare → zastąpione)", "Było" in r and "45 dni" in r, r[:90])
        r = await say("usuń informację że Netto płaci w 45 dni"); r = await say("tak, usuń")
        check("T19", "usuń informację (z potwierdzeniem)", "Usunięte z pamięci" in r)
        await say("zapamiętaj że decyzja: współpracujemy z Netto, bo płacą w 30 dni")

        # ---- klucze (atrapy) ----
        await page.evaluate("location.hash='#brain'"); await page.wait_for_timeout(400); await page.wait_for_timeout(300)
        if "wklej klucz API" not in await main_text(): await page.click("main >> text=Modele"); await page.wait_for_timeout(300)
        await page.fill("input[placeholder='wklej klucz API'] >> nth=0", "test-gemini-key")
        await page.click("main .card button.shrink.primary >> nth=0"); await page.wait_for_function("document.querySelector('main').innerText.includes('Google Gemini: działa') || document.querySelector('main').innerText.includes('Ekonomiczny')", timeout=15000)
        await page.fill("input[placeholder='wklej klucz API'] >> nth=0", "test-openai-key")
        await page.click("main .card button.shrink.primary >> nth=1"); await page.wait_for_timeout(1500)

        # ---- T17: awaria Gemini → automatycznie OpenAI ----
        MODE["gemini_fail"] = True
        r = await say("Przygotuj krótką notatkę o współpracy z Netto", 2500)
        check("T17", "fallback: Gemini 503 → OpenAI odpowiada", "OPENAI-OK" in r, r[-60:])
        MODE["gemini_fail"] = False
        # ---- T15/T16: zmiana modelu nie gubi pamięci ani osobowości ----
        g = [x for x in BODIES if x[0] == "gemini"][-1][1]["systemInstruction"]["parts"][0]["text"]
        o = [x for x in BODIES if x[0] == "openai"][-1][1]["messages"][0]["content"]
        check("T15", "ten sam mózg u obu dostawców", "TOŻSAMOŚĆ" in g and "TOŻSAMOŚĆ" in o)
        check("T16", "pamięć dostępna po zmianie modelu", "30 dni" in o, "")
        # ---- T34: błąd API bez awarii aplikacji ----
        MODE["gemini_fail"] = True
        await page.route(re.compile(r"api\.openai\.com"), lambda route: route.fulfill(status=500, body="error"))
        r = await say("Kolejna wiadomość testowa", 2500)
        check("T34", "oba modele zawodzą → czytelny komunikat, aplikacja działa", "Nie udało się" in r, r[:80])
        await page.unroute(re.compile(r"api\.openai\.com")); await page.route(re.compile(r"api\.openai\.com"), openai)
        MODE["gemini_fail"] = False

        # ---- T20/T21: agent — plan, autonomia z PIN-em, zadanie wykonane samo, mail czeka ----
        await drawer("Mój agent")
        await page.evaluate("document.querySelector('main input[type=range]').value = 6; document.querySelector('main input[type=range]').dispatchEvent(new Event('input'))")
        await page.click("main >> text=Zapisz poziom"); await page.fill("input[placeholder='PIN']", "2468"); await page.click("button:has-text('Potwierdź')"); await page.wait_for_timeout(1500)
        await page.fill("main textarea >> nth=0", "Przygotuj spotkanie z Lotharem: cennik i mail")
        await page.click("main >> text=Zaplanuj i uruchom"); await page.wait_for_selector("text=Przygotuj spotkanie z Lotharem: cennik i mail", timeout=15000); await page.wait_for_timeout(800)
        t = await main_text()
        check("T20", "agent wykonał zadanie testowe (zadanie utworzone samodzielnie)", "wykonane" in t, re.sub(r"\s+", " ", t.split("Przygotuj spotkanie")[1])[:120] if "Przygotuj spotkanie" in t else "")
        check("T21", "autonomia 6: mail do człowieka czeka na zatwierdzenie", "czeka na Ciebie" in t)
        await page.evaluate("window.__opened = []; window.open = (u) => { window.__opened.push(u); return null; }; 0")
        await page.locator("main button", has_text="Zatwierdź i wykonaj").first.click(); await page.wait_for_timeout(800)
        op = await page.evaluate("window.__opened")
        check("T20", "zatwierdzenie otwiera mail (mailto), nie wysyła samo", len(op) == 1 and op[0].startswith("mailto:lothar@example.de"), (op or ["—"])[0][:50])
        await page.evaluate("location.hash='#tasks'"); await page.wait_for_timeout(400); await page.wait_for_timeout(300)
        check("T31", "zadanie z planu widoczne w Zadaniach", "Przygotuj cennik dla Lothara" in await main_text())

        # ---- T22: globalny wyłącznik ----
        await drawer("Bezpieczeństwo"); await page.click("main >> text=Wyłącz wszystko"); await page.wait_for_timeout(500)
        r = await say("Napisz coś", 800)
        check("T22", "wyłącznik zatrzymuje agenta", "wyłączony" in r.lower())
        await drawer("Bezpieczeństwo"); await page.click("main button:has-text('Włącz')"); await page.wait_for_timeout(400)

        # ---- T25/T26 + T23/T24: wizytówka i 4 instancje równolegle ----
        await drawer("Moja wizytówka")
        await page.fill("textarea[placeholder^='Krótko o firmie']", "Pośrednictwo w handlu maszynami w Europie.")
        await page.click("main >> text=Zapisz"); await page.wait_for_timeout(400)
        await page.click("main >> text=Sprawdź i eksportuj pakiet"); await page.wait_for_timeout(400)
        check("T26", "pakiet wizytówki bez danych prywatnych", "Pakiet publiczny gotowy" in await main_text())
        await drawer("Moje instancje")
        for nm, lg in [("Klient EN", "en"), ("Klient DE", "de"), ("Klient AR", "ar"), ("Klient ZH", "zh")]:
            await page.fill("input[placeholder^='Nazwa, np.']", nm); await page.select_option("main .card select >> nth=0", lg)
            await page.click("main button:has-text('Utwórz')"); await page.wait_for_timeout(350)
        msgs = {"en": "Hello, is the packaging line available?", "de": "Guten Tag, ist die Linie verfügbar?", "ar": "مرحبا، هل الخط متاح؟", "zh": "您好，包装线还有吗？"}
        n0 = len(BODIES)
        tas = page.locator("main textarea[placeholder^='Wiadomość od rozmówcy']")
        for i, lg in enumerate(["en", "de", "ar", "zh"]): await tas.nth(i).fill(msgs[lg])
        # wszystkie 4 kliknięcia w tej samej chwili (prawdziwa równoległość zapytań)
        await page.evaluate("[...document.querySelectorAll('main button')].filter(b => b.innerText.includes('Odpowiedz jako ALTER')).forEach(b => b.click())")
        await page.wait_for_timeout(3000)
        t = await main_text()
        check("T23", "4 instancje odpowiedziały równolegle (EN/DE/AR/ZH)", all(x in t for x in ["EN-OK", "DE-OK", "AR-OK", "ZH-OK"]))
        reqs = [x[1] for x in BODIES[n0:] if x[0] == "gemini"]
        iso = all(len([c for c in r_["contents"] if c["role"] == "user"]) == 1 for r_ in reqs) and len(reqs) >= 4
        leak = any("30 dni" in json.dumps(r_, ensure_ascii=False) or "TOŻSAMOŚĆ" in json.dumps(r_, ensure_ascii=False) for r_ in reqs)
        check("T24", "izolacja: każda instancja widzi tylko swoją rozmowę, bez pamięci prywatnej", iso and not leak, f"{len(reqs)} zapytań, wyciek={leak}")
        await page.click("main >> text=■ Zatrzymaj wszystkie natychmiast"); await page.wait_for_timeout(500)
        check("T23", "zatrzymanie wszystkich instancji", (await main_text()).count("zatrzymana") >= 4)

        # ---- T27/T28: zdrowie ----
        await drawer("Dbamy o zdrowie")
        for d, v in [("2026-06-01", "190"), ("2026-09-01", "205"), ("2026-12-01", "221")]:
            await page.fill("input[placeholder^='Nazwa wyniku']", "Cholesterol całkowity"); await page.fill("input[placeholder='Wartość']", v); await page.fill("input[placeholder='Jednostka']", "mg/dl"); await page.fill("input[placeholder='Norma do']", "200")
            await page.fill("main input[type=date] >> nth=1", d); await page.click("main >> text=Dodaj wynik"); await page.wait_for_timeout(300)
        t = await main_text()
        check("T27", "wyniki → trend rośnie, poza normą", "rośnie" in t and "poza normą" in t)
        await page.click("main >> text=Dodaj badanie z przypomnieniem"); await page.wait_for_timeout(500)
        await page.fill("input[placeholder^='Sen']", "5.5"); await page.locator("main .list-item", has=page.locator("input[placeholder^='Sen']")).locator("button").click(); await page.wait_for_timeout(300)
        await page.click("main >> text=Przygotuj pytania z moich danych"); await page.wait_for_timeout(300)
        t = await main_text()
        check("T27", "pytania do lekarza z danych (wynik, badanie, sen)", "poza zakresem" in t and "Śpię średnio" in t)
        await page.evaluate("const r=[...document.querySelectorAll('main input[type=range]')].pop(); r.value=8; r.dispatchEvent(new Event('input'))")
        check("T28", "motywowanie 8/10: ton stanowczy, bez poniżania", "stanowczy" in await main_text())

        # ---- T30: biznes i finanse ----
        await drawer("Mój biznes")
        await page.fill("input[placeholder='Nazwa projektu / firmy']", "EYFEL Niemcy"); await page.click("main button:has-text('Utwórz')"); await page.wait_for_timeout(500)
        await page.fill("input[placeholder='Imię i nazwisko']", "Lothar"); await page.fill("input[placeholder='Firma']", "Netto"); await page.click("main >> text=Dodaj klienta"); await page.wait_for_timeout(300)
        await page.fill("input[placeholder='Nazwa projektu / firmy']", "Linie pakujące"); await page.click("main button:has-text('Utwórz')"); await page.wait_for_timeout(500)
        t = await main_text()
        check("T30", "projekty oddzielone (nowy projekt nie widzi klientów innego)", "Klienci (0)" in t)
        await drawer("Moje finanse")
        await page.select_option("main select >> nth=0", label="EYFEL Niemcy"); await page.wait_for_timeout(300)
        await page.fill("input[placeholder='Kwota']", "1200,50"); await page.click("main button:has-text('Dodaj')"); await page.wait_for_timeout(300)
        await page.select_option("main .card select >> nth=1", "koszt"); await page.fill("input[placeholder='Kwota']", "200"); await page.click("main button:has-text('Dodaj')"); await page.wait_for_timeout(300)
        t = await main_text()
        check("T30", "finanse: wynik = przychody − koszty", "Wynik: 1000,5" in t, re.sub(r"\s+", " ", t)[:140])

        # ---- T35: limit kosztów ----
        await page.evaluate("location.hash='#brain'"); await page.wait_for_timeout(400); await page.wait_for_timeout(300)
        if "Koszty i limity" not in await main_text(): await page.click("main >> text=Modele"); await page.wait_for_timeout(300)
        await page.fill("main .card:has-text('Koszty i limity') input >> nth=0", "0.0001"); await page.click("main >> text=Zapisz limity"); await page.wait_for_timeout(300)
        MODE["gemini_fail"] = True
        await say("Zapytanie, które kosztuje (OpenAI)", 2500)
        r = await say("Następne zapytanie po przekroczeniu limitu", 1500)
        check("T35", "limit kosztów blokuje kolejne wywołania", "limit kosztów" in r, r[:90])
        MODE["gemini_fail"] = False

        # ---- T43: moduł wyłączony flagą znika z panelu, dane zostają ----
        await drawer("Aktualizacje")
        await page.locator("main label.row", has_text="Longevity 200").locator("input").uncheck(); await page.wait_for_timeout(300)
        await page.click("header.top .burger"); await page.wait_for_timeout(300)
        hidden = "Dbamy o zdrowie" not in await page.inner_text(".drawer")
        await page.mouse.click(400, 400)
        await page.locator("main label.row", has_text="Longevity 200").locator("input").check(); await page.wait_for_timeout(300)
        await drawer("Dbamy o zdrowie")
        check("T43", "flaga modułu: ukrycie i przywrócenie bez utraty danych", hidden and "Cholesterol całkowity" in await main_text())

        # ---- T39/T40: stabilność i pamięć JS przy wielokrotnym przejściu ----
        h0 = await page.evaluate("performance.memory ? performance.memory.usedJSHeapSize : 0")
        for _ in range(3):
            for item in DRAWER[1:]: await drawer(item)
        await page.evaluate("window.gc && window.gc()")
        h1 = await page.evaluate("performance.memory ? performance.memory.usedJSHeapSize : 0")
        check("T39", "3× pełna nawigacja bez błędów", not errs, "; ".join(errs)[:150])
        check("T40", "pamięć JS po 3× nawigacji rośnie < 40 MB", (h1 - h0) < 40e6, f"{h0/1e6:.1f} → {h1/1e6:.1f} MB")
        await page.screenshot(path="/home/claude/e2e/50_v10.png")
        await b.close()
    print(f"WYNIK: {sum(R)}/{len(R)} PASS")
    json.dump({k: all(v) for k, v in RES.items()}, open("/home/claude/e2e/v10_results.json", "w"))

asyncio.run(main())
