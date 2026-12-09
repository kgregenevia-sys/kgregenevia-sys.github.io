import asyncio
from playwright.async_api import async_playwright
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"])
        page = await (await b.new_context(viewport={"width":412,"height":880})).new_page()
        logs=[]
        page.on("console", lambda m: logs.append(f"{m.type}: {m.text}"))
        page.on("pageerror", lambda e: logs.append(f"pageerror: {e}"))
        page.on("dialog", lambda d: (logs.append("dialog: "+d.message[:80]), asyncio.ensure_future(d.accept())))
        await page.goto("http://localhost:4173/")
        await page.fill("input[placeholder='••••']", "2468"); await page.fill("input[placeholder='powtórz']", "2468")
        await page.click("text=Ustaw PIN i zacznij"); await page.wait_for_timeout(4000); print(await page.inner_text("#app")); print("\n".join(logs))
        await page.click("nav.tabs >> text=Mózg"); await page.wait_for_timeout(300)
        await page.fill("textarea[placeholder^='Wklej cały gotowy mózg']", "# Wiedza\nMATANGEL: siarka, turbiny, EYFEL w sieciach handlowych.")
        n_before = await page.evaluate("""() => new Promise(res => { const r = indexedDB.open('alter-ai'); r.onsuccess = () => { const t = r.result.transaction('brains').objectStore('brains').count(); t.onsuccess = () => res(t.result); }; })""")
        btn = page.locator("button", has_text="Importuj jako propozycję")
        print("buttons:", await btn.count(), await btn.inner_text())
        await btn.click(); await page.wait_for_timeout(1500)
        n_after = await page.evaluate("""() => new Promise(res => { const r = indexedDB.open('alter-ai'); r.onsuccess = () => { const t = r.result.transaction('brains').objectStore('brains').count(); t.onsuccess = () => res(t.result); }; })""")
        print("brains before/after:", n_before, n_after)
        await page.screenshot(path="dbg.png", full_page=True)
        t = await page.inner_text("main")
        print("v2 in page:", "v2" in t)
        print("\n".join(logs[-10:]))
        await b.close()
asyncio.run(main())
