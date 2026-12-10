# Etap D w przeglądarce: zapis klucza z rzeczywistym sprawdzeniem modeli (stany jak na prawdziwym koncie 10.12.2026),
# przejście na kolejny model przy dziennym limicie, tłumaczenie treści wideo, zakres zgody z listą nazw,
# polski fragment w obcojęzycznej rozmowie zatrzymany. Model = atrapa sieciowa z prawdziwymi kodami i treściami błędów.
import asyncio, json, re, os
from playwright.async_api import async_playwright
R = []
def check(n, ok, d=""): R.append(ok); print(("PASS " if ok else "FAIL ") + n + (f" — {d}" if d else ""), flush=True)
F = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "fixtures", "out")
MODELS = ["gemini-3.8-flash", "gemini-3.6-flash", "gemini-3.5-flash", "gemini-3.5-flash-lite", "gemini-2.5-flash", "gemini-2.5-pro", "gemini-3.1-pro-preview", "gemini-3.8-flash-tts"]
STATE = {"gemini-2.5-flash": 404, "gemini-2.5-pro": 404, "gemini-3.1-pro-preview": 429, "gemini-3.8-flash": 200, "gemini-3.6-flash": 200, "gemini-3.5-flash": 200, "gemini-3.5-flash-lite": 200}
Q_DAY = json.dumps({"error": {"code": 429, "message": "Quota exceeded for metric: generate_content_free_tier_requests, limit: 20", "details": [{"violations": [{"quotaId": "GenerateRequestsPerDayPerProjectPerModel-FreeTier"}]}]}})
Q_PLAN = json.dumps({"error": {"code": 429, "message": "Quota exceeded for metric: generate_content_free_tier_input_token_count, limit: 0"}})
CALLS = []; REPLY = {"t": "Hallo Lothar, ich sende Ihnen das Angebot: 500 Stück EYFEL zu 10,90 EUR."}
def body(t): return json.dumps({"candidates": [{"content": {"parts": [{"text": t}]}, "finishReason": "STOP"}], "usageMetadata": {"promptTokenCount": 40, "candidatesTokenCount": 20}})
async def gemini(route):
    req = route.request
    if req.method == "GET": return await route.fulfill(status=200, content_type="application/json", body=json.dumps({"models": [{"name": f"models/{m}", "supportedGenerationMethods": ["generateContent"]} for m in MODELS]}))
    m = re.search(r"models/([^:?]+)", req.url).group(1); CALLS.append(m); st = STATE.get(m, 404)
    if st == 404: return await route.fulfill(status=404, content_type="application/json", body=json.dumps({"error": {"code": 404, "message": f"models/{m} is no longer available to new users"}}))
    if st == 429: return await route.fulfill(status=429, content_type="application/json", body=Q_PLAN if "pro" in m else Q_DAY)
    if "stream" in req.url: return await route.fulfill(status=200, content_type="text/event-stream", body="data: " + body(REPLY["t"]) + "\r\n\r\n")
    await route.fulfill(status=200, content_type="application/json", body=body("ok"))

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"])
        ctx = await b.new_context(viewport={"width": 412, "height": 880}, locale="pl-PL")
        page = await ctx.new_page(); errs = []; page.on("pageerror", lambda e: errs.append(str(e)))
        page.on("dialog", lambda d: asyncio.ensure_future(d.accept("2468") if d.type == "prompt" else d.accept()))
        await page.route(re.compile(r"generativelanguage\.googleapis\.com"), gemini)
        await page.goto("http://localhost:4173/"); await page.wait_for_selector("text=Ustaw PIN i zacznij")
        await page.fill("input[placeholder='••••']", "2468"); await page.fill("input[placeholder='powtórz']", "2468"); await page.click("text=Ustaw PIN i zacznij"); await page.wait_for_selector("header.top", timeout=30000)
        W = page.wait_for_timeout; main_t = lambda: page.inner_text("main")
        async def drawer(item): await page.click("header.top .burger"); await W(250); await page.locator(".drawer .item", has_text=item).first.click(); await W(500)
        # 1. zapis klucza w nowym formacie Google
        await page.evaluate("location.hash='#brain'"); await W(400)
        if "wklej klucz API" not in await main_t(): await page.click("main >> text=Modele"); await W(300)
        await page.fill("input[placeholder='wklej klucz API'] >> nth=0", "AQ.SYNTHETIC-browser-test-key-00000000000000000"); await page.click("main .card button.shrink.primary >> nth=0"); await W(2500)
        t = await page.inner_text("[data-probes=gemini]") if await page.locator("[data-probes=gemini]").count() else ""
        check("zapis klucza AQ.…: modele sprawdzone, wynik widoczny", "gemini-2.5-pro ✗ wycofany" in t and "limit 0" in t and "gemini-3.8-flash ✓" in t, t[:300])
        probed = [c for c in CALLS]; check("sprawdzanie bez modeli TTS/obrazowych", not any(re.search("tts|image", c) for c in probed), ",".join(probed))
        # 2. rozmowa: dzienny limit na modelu → kolejny model, bez ponowienia
        STATE["gemini-3.8-flash"] = 429; STATE["gemini-3.6-flash"] = 429; CALLS.clear()
        await page.evaluate("location.hash='#talk'"); await W(400)
        await page.fill(".inputbar textarea", "Jednym zdaniem: co to jest marża?"); await page.click(".inputbar button.primary"); await W(2500)
        last = await page.eval_on_selector_all(".msg.assistant", "els => els[els.length-1].innerText")
        check("dzienny limit → od razu kolejny model, odpowiedź dociera", "Lothar" in last and CALLS.count("gemini-3.8-flash") <= 1 and CALLS.count("gemini-3.6-flash") <= 1, f"wywołania: {CALLS}")
        CALLS.clear(); await page.fill(".inputbar textarea", "A co to jest prowizja?"); await page.click(".inputbar button.primary"); await W(2500)
        check("wyczerpany model pomijany do resetu limitu", "gemini-3.8-flash" not in CALLS and "gemini-3.6-flash" not in CALLS and bool(CALLS), f"wywołania: {CALLS}")
        # 3. zakres zgody pokazuje listę nazw własnych
        await drawer("Naucz się z materiałów"); await page.set_input_files("main input[type=file]", os.path.join(F, "obraz.png")); await W(1200)
        t = await main_t(); check("zgoda: zakres obejmuje listę nazw własnych", "lista nazw własnych" in t and "Zgadzam się" in t)
        # 4. tłumaczenie treści wideo
        await drawer("Wiadomości wideo"); await page.fill("main textarea", "Cześć Lothar, przesyłam ofertę: 500 sztuk EYFEL po 10,90 EUR.")
        await page.locator("main select").first.select_option("de"); await W(300)
        await page.click("[data-translate]"); await W(2500)
        v = await page.input_value("main textarea"); t = await main_t()
        check("wideo: treść przetłumaczona, oryginał widoczny", v.startswith("Hallo Lothar") and "Oryginał: Cześć Lothar" in t, v[:80])
        await page.screenshot(path="/home/claude/e2e/r4_wideo_tlumaczenie.png")
        await drawer("Silnik AI"); await W(400)
        if await page.locator("[data-probes=gemini]").count(): await page.locator("[data-probes=gemini]").scroll_into_view_if_needed(); await page.screenshot(path="/home/claude/e2e/r4_modele.png")
        check("brak błędów JS", not errs, "; ".join(errs)[:200])
        await b.close()
    print(f"WYNIK v18: {sum(R)}/{len(R)}")
asyncio.run(main())
