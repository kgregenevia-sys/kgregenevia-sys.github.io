# Aktualizacja rc.4 → rc.5 na tym samym adresie (jak instalacja nowego APK na stary): dane z rc.4 → otwarcie rc.5 → PIN →
# migracja 3→4 (kopia przed migracją), pamięć i wizytówka zachowane, wizytówka trafia do listy wizytówek (prywatna).
import asyncio, subprocess, time, os, re
from playwright.async_api import async_playwright
R = []
def check(n, ok, d=""): R.append(bool(ok)); print(("PASS " if ok else "FAIL ") + n + (f" — {d}" if d else ""), flush=True)
def serve(d): return subprocess.Popen(["python3", "-m", "http.server", "4180", "--bind", "127.0.0.1", "--directory", d], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
INTRO = os.environ.get("INTRO", "")
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"])
        ctx = await b.new_context(viewport={"width": 412, "height": 880}, locale="pl-PL"); page = await ctx.new_page(); errs = []
        page.on("pageerror", lambda e: errs.append(str(e)))
        W = page.wait_for_timeout
        srv = serve("/tmp/dist-rc4"); time.sleep(1)
        try:
            await page.goto("http://127.0.0.1:4180/"); await page.wait_for_selector("text=Ustaw PIN i zacznij", timeout=30000)
            await page.fill("input[placeholder='••••']", "2468"); await page.fill("input[placeholder='powtórz']", "2468"); await page.click("text=Ustaw PIN i zacznij"); await page.wait_for_selector("header.top", timeout=30000)
            v4 = await page.evaluate("document.body.innerText.match(/1\\.0\\.0-rc\\.\\d/)?.[0] || ''")
            await page.evaluate("location.hash='#talk'"); await W(500)
            await page.fill("textarea, input[placeholder*='Napisz']", "zapamiętaj że dostawa EYFEL do Netto ruszy w marcu"); await page.keyboard.press("Enter"); await W(1500)
            await page.evaluate("location.hash='#card'"); await W(800)
            await page.fill(f"textarea[placeholder='{INTRO}']", "Handel maszynami przemysłowymi — wersja z rc.4"); await page.click("main button.primary:has-text('Zapisz')"); await W(800)
            check("rc.4: dane utworzone (PIN, pamięć, wizytówka)", True, v4 or "rc.4")
        finally: srv.terminate(); srv.wait()
        srv = serve("/home/claude/alter-ai/dist"); time.sleep(1)
        try:
            await page.goto("http://127.0.0.1:4180/"); await page.wait_for_selector("text=Odblokuj", timeout=30000)
            await page.fill("input[placeholder='••••']", "2468"); await page.click("text=Odblokuj"); await page.wait_for_selector("header.top", timeout=30000); await W(1200)
            await page.evaluate("location.hash='#updates'"); await W(900); t = await page.inner_text("main")
            check("rc.5 uruchomione na danych rc.4: wersja i migracja 3→4 w dzienniku", "1.0.0-rc.5" in t and re.search(r"3\s*→\s*4|rc\.4 → rc\.5", t) is not None, re.sub(r"\s+", " ", t)[:220])
            await page.evaluate("location.hash='#memory'"); await W(900); t = await page.inner_text("main")
            check("pamięć z rc.4 zachowana", "EYFEL" in t and "Netto" in t)
            await page.evaluate("location.hash='#card'"); await W(900); t = await page.inner_text("main")
            chips = await page.inner_text("[data-cards]") if await page.locator("[data-cards]").count() else ""
            check("wizytówka z rc.4 przeniesiona do listy wizytówek, prywatna", "🔒" in chips and "Handel maszynami przemysłowymi — wersja z rc.4" in (await page.content()), chips.replace("\n", " | "))
            await page.evaluate("location.hash='#mail'"); await W(700); check("nowe moduły rc.5 dostępne po aktualizacji (poczta)", "Centrum korespondencji" in await page.inner_text("main"))
            check("brak błędów JS", not errs, "; ".join(errs)[:300])
        finally: srv.terminate(); srv.wait()
        await b.close()
    print(f"WYNIK v23: {sum(R)}/{len(R)}")
asyncio.run(main())
