import asyncio, time
from playwright.async_api import async_playwright
async def run(p, i):
    b = await p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"])
    page = await (await b.new_context(viewport={"width":412,"height":880})).new_page()
    logs=[]; page.on("pageerror", lambda e: logs.append("PE "+str(e))); page.on("console", lambda m: logs.append(m.type+": "+m.text[:200]) if m.type in ("error","warning","log") else None)
    await page.goto("http://localhost:4173/")
    await page.fill("input[placeholder='••••']", "2468"); await page.fill("input[placeholder='powtórz']", "2468")
    t0=time.time(); await page.click("text=Ustaw PIN i zacznij")
    try:
        await page.wait_for_selector("nav.tabs", state="attached", timeout=12000); print(i, "OK", round(time.time()-t0,2), "s")
    except Exception:
        print(i, "HANG; app text:", (await page.inner_text("#app"))[:200].replace("\n"," / "), "| logs:", [l for l in logs if "Password" not in l][:6])
    await b.close()
async def main():
    async with async_playwright() as p:
        for i in range(5): await run(p, i)
asyncio.run(main())
