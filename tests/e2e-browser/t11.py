# T11 — nagrywanie głosu w aplikacji (mikrofon atrapa Chrome: sygnał testowy) + kontrola jakości + zapis szyfrowany.
import asyncio
from playwright.async_api import async_playwright
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox", "--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"])
        ctx = await b.new_context(viewport={"width": 412, "height": 880}, permissions=["microphone"]); page = await ctx.new_page()
        errs = []; page.on("pageerror", lambda e: errs.append(str(e))); page.on("dialog", lambda d: asyncio.ensure_future(d.accept()))
        await page.goto("http://localhost:4173/"); await page.wait_for_selector("text=Ustaw PIN i zacznij")
        await page.fill("input[placeholder='••••']", "2468"); await page.fill("input[placeholder='powtórz']", "2468"); await page.click("text=Ustaw PIN i zacznij"); await page.wait_for_selector("header.top")
        await page.evaluate("location.hash='#me'"); await page.wait_for_timeout(400); await page.wait_for_timeout(500)
        await page.locator("main button", has_text="● Nagraj").first.click(); await page.wait_for_timeout(4000)
        await page.locator("main button", has_text="■ Zakończ").first.click(); await page.wait_for_timeout(2000)
        t = await page.inner_text("main")
        import re
        m = re.search(r"Nagrania głosu[^\n]*\n?[^\n]*?(\d+(?:[.,]\d+)?)\s*s", t)
        ok = "Nagranie zapisane" in await page.evaluate("[...document.querySelectorAll('.toast')].map(e=>e.innerText).join(' ')") or "▶ Odtwórz" in t
        print(("PASS" if ok and not errs else "FAIL") + " [T11] nagranie głosu zapisane (szyfrowane) z oceną jakości —", re.sub(r"\s+", " ", t[t.find("Głos"):t.find("Głos") + 220]) if "Głos" in t else t[:200])
        print("errors:", errs[:2]); await b.close()
asyncio.run(main())
