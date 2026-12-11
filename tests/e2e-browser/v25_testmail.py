# rc.6: PRZYGOTOWANIE (bez wysyłki) testowej wiadomości wideo z domeny do Stwórcy — prawdziwy tor aplikacji:
# zdjęcie Stwórcy → portret 2.5D, głos z prawdziwego serwera Chatterbox V3 (MIT), film H.264, podgląd u odbiorcy, kontrola przed wysłaniem.
# Resend = ATRAPA: „wysyłka” w aplikacji jest przechwytywana tutaj i zapisywana do akceptacji Stwórcy. Nic nie wychodzi do internetu.
import asyncio, json, re, os, sys, base64, subprocess
from playwright.async_api import async_playwright
R = []
def check(n, ok, d=""): R.append(bool(ok)); print(("PASS " if ok else "FAIL ") + n + (f" — {d}" if d else ""), flush=True)
OUT = sys.argv[1]; PHOTO = sys.argv[2]; VTOKEN = open("/tmp/v25tok").read().strip(); VURL = "http://127.0.0.1:7860"
FROM = os.environ["FROM_ADDR"]; TO = os.environ["TO_ADDR"]
SUBJECT = "ALTER AI — testowa wiadomość wideo z domeny (głos: Chatterbox V3)"
TEXT = ("Cześć Michał,\n\nto jest testowa wiadomość wideo z ALTER AI, wysłana z Twojego konta w domenie firmowej. "
        "Sprawdzamy cały tor: treść → Twój głos (Chatterbox Multilingual V3, licencja MIT) → film → poczta z domeny.\n\n"
        "Oceń proszę trzy rzeczy: czy głos brzmi jak Ty, czy ruch ust pasuje do słów i czy film otwiera się na telefonie.")
SCRIPT = ("Cześć Michał. Mówi Twój cyfrowy przedstawiciel ALTER — to nagranie przygotowała sztuczna inteligencja Twoim głosem. "
          "To jest test wysyłki wideo z Twojej domeny firmowej. Sprawdź proszę, czy brzmię jak Ty i czy film dobrze się odtwarza na telefonie.")
POSTS = []
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox", "--autoplay-policy=no-user-gesture-required"])
        ctx = await b.new_context(viewport={"width": 412, "height": 880}, locale="pl-PL", device_scale_factor=2)
        page = await ctx.new_page(); errs = []; page.on("pageerror", lambda e: errs.append(str(e)))
        async def resend(route):
            req = route.request; url = req.url
            if url.endswith("/domains"): return await route.fulfill(status=200, content_type="application/json", body=json.dumps({"data": [{"name": FROM.split("@")[1], "status": "verified"}]}))
            if "/emails/receiving" in url: return await route.fulfill(status=200, content_type="application/json", body=json.dumps({"object": "list", "data": []}))
            if url.endswith("/emails") and req.method == "POST":
                POSTS.append({"headers": dict(req.headers), "body": json.loads(req.post_data)}); return await route.fulfill(status=200, content_type="application/json", body=json.dumps({"id": "PRZECHWYCONE-NIE-WYSLANE"}))
            if re.search(r"/emails/[^/?]+$", url): return await route.fulfill(status=200, content_type="application/json", body=json.dumps({"object": "email", "last_event": "queued"}))
            await route.fulfill(status=404, body="{}")
        await page.route(re.compile(r"api\.resend\.com"), resend)
        await page.route(re.compile(r"generativelanguage\.googleapis\.com"), lambda r: r.fulfill(status=403, body="{}"))
        W = page.wait_for_timeout
        async def drawer(item): await page.click("header.top .burger"); await W(250); await page.locator(".drawer .item", has_text=item).first.click(); await W(700)
        async def pin(): await page.fill("input[placeholder='PIN']", "2468"); await page.click("button:has-text('Potwierdź')"); await W(800)
        await page.goto("http://localhost:4173/"); await page.wait_for_selector("text=Ustaw PIN i zacznij")
        await page.fill("input[placeholder='••••']", "2468"); await page.fill("input[placeholder='powtórz']", "2468"); await page.click("text=Ustaw PIN i zacznij"); await page.wait_for_selector("header.top", timeout=30000); await W(800)
        # zdjęcie Stwórcy (portret 2.5D w filmie)
        await page.evaluate("location.hash='#me'"); await W(1200); await page.set_input_files("input[type=file][accept='image/*']", PHOTO); await W(8000)
        check("zdjęcie Stwórcy w aplikacji (portret do filmu)", await page.locator('.photo-grid img, .photo-grid div').count() > 0)
        # serwer głosu: prawdziwy Chatterbox V3
        await drawer("Silniki i serwer głosu")
        await page.select_option("main select >> nth=0", "alter-voice"); await page.fill("input[placeholder^='https://…  (adres']", VURL); await page.fill("input[placeholder='token dostępu serwera']", VTOKEN)
        await page.click("text=Sprawdź serwer"); await W(6000)
        t = await page.inner_text("main"); check("serwer głosu: Chatterbox, licencja MIT", "chatterbox" in t.lower() and "MIT" in t, re.search(r"✓ Serwer działa[^\n]*", t).group(0) if "✓ Serwer działa" in t else t[:200])
        # konto domenowe
        await drawer("Centrum korespondencji")
        await page.fill("[data-f=address]", FROM); await page.fill("[data-f=name]", "Michał Gajda"); await page.fill("[data-f=signature]", "Michał Gajda · MATANGEL sp. z o.o.")
        await page.click("[data-save-account]"); await W(600); await page.fill("[data-f=apikey]", "re_ATRAPA_tylko_do_przechwycenia_0000"); await page.click("[data-save-key]"); await W(1500)
        check("konto domenowe w aplikacji", "połączone" in await page.inner_text("[data-accounts]"))
        await page.click("[data-new]"); await page.wait_for_selector("[data-editor]", timeout=20000); await W(500)
        await page.fill("[data-d=to]", TO); await page.dispatch_event("[data-d=to]", "change"); await W(300)
        await page.fill("[data-d=subject]", SUBJECT); await page.dispatch_event("[data-d=subject]", "change"); await W(300)
        if await page.locator("select[data-d=lang]").count(): await page.select_option("select[data-d=lang]", "pl"); await page.dispatch_event("select[data-d=lang]", "change"); await W(500)
        await page.fill("[data-d=text]", TEXT); await page.dispatch_event("[data-d=text]", "change"); await W(500)
        await page.fill("[data-d=script]", SCRIPT); await page.dispatch_event("[data-d=script]", "change"); await W(800)
        await page.click("[data-render]")
        await page.wait_for_function("document.querySelector('[data-player] video') !== null || (document.querySelector('[data-busy]')?.textContent || '').includes('Nie udało')", timeout=1500000); await W(1500)
        info = await page.inner_text("[data-player]"); check("film MP4 = H.264 + AAC (odtwarzany wszędzie)", "MP4 · H264 + AAC" in info, info)
        pf = await page.inner_text("[data-preflight]"); check("kontrola przed wysłaniem: bez błędów (licencja głosu OK)", "⛔" not in pf, pf.replace(chr(10), " | "))
        await page.click("[data-preview]"); await page.wait_for_selector("[data-preview-frame]", timeout=20000); await W(800)
        html = await page.evaluate("document.querySelector('[data-preview-frame]').srcdoc"); open(f"{OUT}/podglad-u-odbiorcy.html", "w").write(html)
        await page.screenshot(path=f"{OUT}/edytor-i-podglad.png", full_page=True)
        await page.click("[data-send]"); await pin(); await page.wait_for_function("document.querySelector('main').innerText.includes('Wysłano z')", timeout=120000)
        check("aplikacja przygotowała dokładnie 1 wiadomość (przechwyconą, NIE wysłaną)", len(POSTS) == 1)
        body = POSTS[-1]["body"]; atts = body.get("attachments", [])
        for a in atts:
            raw = base64.b64decode(a["content"]); fn = a["filename"]; open(f"{OUT}/{fn}", "wb").write(raw); a["content"] = f"<{len(raw)} bajtów — plik {fn}>"
        json.dump({"headers": {k: v for k, v in POSTS[-1]["headers"].items() if k.lower() in ("idempotency-key", "content-type")}, "body": body}, open(f"{OUT}/wiadomosc.json", "w"), ensure_ascii=False, indent=1)
        check("adresat i nadawca zgodne z poleceniem", body.get("to") == [TO] and FROM in body.get("from", ""), f"{body.get('from')} → {body.get('to')}")
        check("informacja o AI w treści", re.search(r"(?i)AI|sztuczn", body.get("text", "")) is not None)
        check("brak błędów JavaScript", not errs, "; ".join(errs[:3]))
        await b.close()
    print(f"v25_testmail: {sum(R)}/{len(R)} PASS")
asyncio.run(main())
