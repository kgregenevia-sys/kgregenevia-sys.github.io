# ORDER 002 / sekcja 18 — aktualizacja rc.2 → rc.3 na zasobach wyjętych z OBU podpisanych APK.
# Ten sam profil przeglądarki = ta sama baza IndexedDB (jak WebView po instalacji APK na APK).
# Kroki: rc2-create (APK rc.2) → rc3-check (APK rc.3) → rc2-after-rollback (APK rc.2, nowy profil + plik kopii).
import asyncio, sys, json
from playwright.async_api import async_playwright
import os
STEP = sys.argv[1]; URL = "http://localhost:4180/"; PROFILE = os.environ.get("PROFILE", "/tmp/alter-upgrade3-profile")
NEW_VER = os.environ.get("NEW_VER", "1.0.0-rc.3"); NEW_COMMIT = os.environ.get("NEW_COMMIT", "7194028"); MIGRATION = os.environ.get("MIGRATION", "1") == "1"; OLD_VER = os.environ.get("OLD_VER", "rc.2"); NV = NEW_VER.replace("1.0.0-", "")
R = []
def check(n, ok, d=""): R.append(ok); print(("PASS " if ok else "FAIL ") + n + (f" — {d}" if d else ""), flush=True)

async def main():
    async with async_playwright() as p:
        ctx = await p.chromium.launch_persistent_context(PROFILE, executable_path="/usr/bin/google-chrome", args=["--no-sandbox"], viewport={"width": 412, "height": 880}, locale="pl-PL")
        page = ctx.pages[0] if ctx.pages else await ctx.new_page()
        errs = []; page.on("pageerror", lambda e: errs.append(str(e)))
        page.on("dialog", lambda d: asyncio.ensure_future(d.accept("2468") if d.type == "prompt" else d.accept()))
        await page.goto(URL); await page.wait_for_timeout(1500)
        W = page.wait_for_timeout
        async def drawer(item):
            await page.click("header.top .burger"); await W(250); await page.locator(".drawer .item", has_text=item).first.click(); await W(600)
        async def hashgo(t): await page.evaluate(f"location.hash='#{t}'"); await W(700)
        async def say(t):
            await hashgo("talk"); await page.fill(".inputbar textarea", t); await page.click(".inputbar button.primary"); await W(1400)
            return await page.eval_on_selector_all(".msg.assistant", "els => els[els.length-1].innerText")
        if STEP == "rc2-create":
            await page.fill("input[placeholder='••••']", "2468"); await page.fill("input[placeholder='powtórz']", "2468")
            await page.click("text=Ustaw PIN i zacznij"); await page.wait_for_selector("header.top", timeout=30000); await W(800)
            check(f"{OLD_VER}: zapis pamięci", "Zapisane" in await say("zapamiętaj że test aktualizacji RC2ABC musi przetrwać"))
            check(f"{OLD_VER}: zadanie", "Dodane zadanie" in await say("dodaj zadanie sprawdzić aktualizację RC2XYZ"))
            await hashgo("instances")
            await page.fill("input[placeholder^='Nazwa']", "Lothar — Netto DE"); await page.fill("input[placeholder^='Rozmówca']", "Lothar Netto")
            await page.fill("input[placeholder^='Zadanie']", "przedstawić ofertę EYFEL RC2QQQ"); await page.click("button:has-text('Utwórz')"); await W(900)
            check(f"{OLD_VER}: instancja rozmowy utworzona", "Lothar" in await page.inner_text("main"))
            await drawer("Mój agent")
            await page.locator("label.row", has_text="WhatsApp").locator("input").uncheck()
            await page.click("text=Zapisz uprawnienia (PIN)"); await page.fill("input[placeholder='PIN']", "2468"); await page.click("button:has-text('Potwierdź')"); await W(2000)
            check(f"{OLD_VER}: WhatsApp wyłączony w uprawnieniach", not await page.locator("label.row", has_text="WhatsApp").locator("input").is_checked())
        elif STEP == "rc3-check":
            await page.fill("input[type=password]", "2468"); await page.click("text=Odblokuj"); await page.wait_for_selector("header.top", timeout=30000); await W(1200)
            await drawer("Aktualizacje"); t = await page.inner_text("main")
            check(f"{NEW_VER}: wersja i commit kompilacji z APK widoczne", f"ALTER {NEW_VER}" in t and f"commit {NEW_COMMIT}" in t, t[:200].replace("\n", " "))
            if MIGRATION: check(f"{NV}: migracja schematu 2 → 3 zapisana, migawka dostępna", "schemat danych 3" in t and "2 → 3" in t and "Kopia sprzed aktualizacji" in t)
            else: check(f"{NEW_VER}: schemat danych 3 bez nowej migracji", "schemat danych 3" in t)
            await hashgo("memory"); check(f"{NV}: pamięć z {OLD_VER} zachowana", "RC2ABC" in await page.inner_text("main"))
            await hashgo("tasks"); check(f"{NV}: zadanie z {OLD_VER} zachowane", "RC2XYZ" in await page.inner_text("main"))
            await hashgo("conversations"); t = await page.inner_text("main")
            check(f"{NV}: rozmowa z {OLD_VER} w Centrum rozmów", "Lothar" in t, t[:160].replace("\n", " "))
            await drawer("Mój agent")
            wa = await page.locator("label.row", has_text="WhatsApp").locator("input").is_checked()
            check(f"{NV}: aktualizacja NIE rozszerzyła uprawnień (WhatsApp nadal wyłączony)", not wa)
            await hashgo("costs"); t = await page.inner_text("main")
            check(f"{NV}: centrum kosztów działa na danych z {OLD_VER}", "Limit" in t or "limit" in t)
            if not MIGRATION:
                check(f"{NEW_VER}: brak błędów JS", not errs, "; ".join(errs)[:200]); await ctx.close(); print(f"WYNIK {STEP}: {sum(R)}/{len(R)}"); return
            await drawer("Aktualizacje")
            async with page.expect_download() as dl:
                await page.click("text=Zapisz kopię sprzed aktualizacji do pliku")
            await (await dl.value).save_as("/tmp/alter-pre-migration-rc2.json")
            check(f"{NV}: plik kopii sprzed aktualizacji zapisany", json.load(open("/tmp/alter-pre-migration-rc2.json")).get("app") == "ALTER AI")
            await page.click("text=Przywróć dane sprzed aktualizacji"); await page.fill("input[placeholder='PIN']", "2468"); await page.click("button:has-text('Potwierdź')"); await W(2500)
            check(f"{NV}: przywrócenie danych sprzed aktualizacji (schemat 2)", "schemat danych 2" in await page.inner_text("main"))
        elif STEP == "rc2-after-rollback":
            async with page.expect_file_chooser() as fc:
                await page.click("text=Mam kopię z innego urządzenia")
            await (await fc.value).set_files("/tmp/alter-pre-migration-rc2.json")
            await page.wait_for_selector("header.top", timeout=30000); await W(900)
            await hashgo("memory"); check("rc.2 po powrocie: pamięć czytelna", "RC2ABC" in await page.inner_text("main"))
            check("rc.2 po powrocie: aplikacja działa", "Zapisane" in await say("zapamiętaj że powrót do rc2 działa"))
        check(f"{STEP}: brak błędów JS", not errs, "; ".join(errs)[:200])
        await ctx.close()
    print(f"WYNIK {STEP}: {sum(R)}/{len(R)}")
asyncio.run(main())
