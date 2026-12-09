import asyncio
from playwright.async_api import async_playwright
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"])
        page = await (await b.new_context(viewport={"width":412,"height":880})).new_page()
        errs=[]; page.on("pageerror", lambda e: errs.append(str(e))); toasts=[]; page.on("console", lambda m: errs.append(m.type+": "+m.text[:160]) if m.type in ("error","warning") else None)
        await page.goto("http://localhost:4173/")
        await page.fill("input[placeholder='••••']", "2468"); await page.fill("input[placeholder='powtórz']", "2468")
        await page.click("text=Ustaw PIN i zacznij"); await page.wait_for_selector("nav.tabs", state="attached", timeout=30000)
        await page.click("nav.tabs >> text=Ja"); await page.wait_for_timeout(500)
        await page.set_input_files("input[type=file][accept='image/*']", "noface.png")
        for i in range(40):
            await page.wait_for_timeout(250)
            for el in await page.locator(".toast").all_inner_texts(): 
                if el not in toasts: toasts.append(el)
        print("toasts:", toasts)
        print("img title:", await page.locator(".photo-grid img").first.get_attribute("title"))
        t = await page.inner_text("body")
        print("photo stored:", await page.locator(".photo-grid img").count())
        print("mediapipe ran:", "nie wykryto twarzy" in t or "twarz wykryta" in t or "Analiza twarzy nieudana" in t)
        print([l for l in t.split("\n") if "twarz" in l.lower()][:4])
        await page.screenshot(path="07_ja.png", full_page=True)
        print("errors:", errs)
        await b.close()
asyncio.run(main())
