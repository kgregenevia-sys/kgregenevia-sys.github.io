import asyncio, time
from playwright.async_api import async_playwright
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox","--use-gl=angle","--use-angle=swiftshader","--enable-unsafe-swiftshader",
            "--use-fake-ui-for-media-stream","--use-fake-device-for-media-stream","--use-file-for-fake-video-capture=FAKECAM_Y4M_PATH"])
        ctx = await b.new_context(viewport={"width":412,"height":880}, permissions=["camera"])
        page = await ctx.new_page(); errs=[]; page.on("pageerror", lambda e: errs.append(str(e)))
        await page.goto("http://localhost:5173/")
        await page.fill("input[placeholder='••••']", "2468"); await page.fill("input[placeholder='powtórz']", "2468")
        await page.click("text=Ustaw PIN i zacznij"); await page.wait_for_selector("header.top", timeout=30000)
        await page.click("header.top .burger"); await page.click(".drawer >> text=Skaner twarzy i mimiki"); await page.wait_for_timeout(400)
        await page.click("text=Rozpocznij skan")
        last=None; since=time.time(); t0=time.time(); seen=[]
        while time.time()-t0 < 240:
            await page.wait_for_timeout(500)
            if await page.locator("text=Profil mimiki gotowy").count(): break
            if await page.locator(".card.err").count(): print("ERR:", await page.inner_text(".card.err")); break
            instr = await page.locator("main .card div").nth(1).inner_text() if await page.locator("main .card").count() else ""
            if instr != last:
                last=instr; since=time.time(); seen.append(instr[:40])
            elif time.time()-since > 3 and "Przeczytaj" not in instr:
                await page.click("text=Pomiń ten krok"); since=time.time()
        print("kroki:", len(seen)); print(" | ".join(seen[:6]))
        res = await page.inner_text("main")
        print("WYNIK:", [l for l in res.split("\n") if "Profil" in l or "siła" in l][:4])
        await page.screenshot(path="/home/claude/alter-private/scan_result.png", full_page=True)
        await page.click("text=Zobacz siebie w 3D"); await page.wait_for_timeout(4000)
        lab = await page.inner_text(".stage .label")
        print("etykieta:", lab)
        await page.screenshot(path="/home/claude/alter-private/talk_3d.png")
        print("errors:", errs[:3])
        await b.close()
asyncio.run(main())
