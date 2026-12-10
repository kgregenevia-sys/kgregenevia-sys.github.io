# T06/T44 — prawdziwa aktualizacja 0.4.0 → 1.0 i powrót: ta sama przeglądarka (ten sam profil, ta sama
# baza IndexedDB), najpierw serwowana zbudowana wersja 0.4.0, potem 1.0, potem znowu 0.4.0 po przywróceniu danych.
# Uruchamia: run_upgrade.sh (podmienia serwer pod tym samym adresem).
import asyncio, sys, json
from playwright.async_api import async_playwright
STEP = sys.argv[1]; URL = "http://localhost:4180/"; PROFILE = "/tmp/alter-upgrade-profile"
R = []
def check(n, ok, d=""): R.append(ok); print(("PASS " if ok else "FAIL ") + n + (f" — {d}" if d else ""), flush=True)

async def main():
    async with async_playwright() as p:
        ctx = await p.chromium.launch_persistent_context(PROFILE, executable_path="/usr/bin/google-chrome", args=["--no-sandbox"], viewport={"width": 412, "height": 880}, locale="pl-PL")
        page = ctx.pages[0] if ctx.pages else await ctx.new_page()
        errs = []; page.on("pageerror", lambda e: errs.append(str(e)))
        page.on("dialog", lambda d: asyncio.ensure_future(d.accept("2468") if d.type == "prompt" else d.accept()))
        await page.goto(URL); await page.wait_for_timeout(1500)
        if STEP == "old-after-rollback":
            # Android: starszej wersji nie da się zainstalować na nowszą → odinstalowanie (nowy profil) + przywrócenie z pliku
            async with page.expect_file_chooser() as fc:
                await page.click("text=Mam kopię z innego urządzenia")
            await (await fc.value).set_files("/tmp/alter-pre-migration.json")
            await page.wait_for_selector("header.top", timeout=30000); await page.wait_for_timeout(800)
        async def say(t):
            await page.click("nav.tabs >> text=Start" if STEP == "new-check" else "nav.tabs >> text=Rozmowa"); await page.fill(".inputbar textarea", t); await page.click(".inputbar button.primary"); await page.wait_for_timeout(1200)
            return await page.eval_on_selector_all(".msg.assistant", "els => els[els.length-1].innerText")
        if STEP == "old-create":
            await page.fill("input[placeholder='••••']", "2468"); await page.fill("input[placeholder='powtórz']", "2468")
            await page.click("text=Ustaw PIN i zacznij"); await page.wait_for_selector("header.top", timeout=30000)
            check("0.4.0: zapis pamięci", "Zapisane" in await say("zapamiętaj że test aktualizacji ABC123 musi przetrwać"))
            check("0.4.0: zadanie", "Dodane zadanie" in await say("dodaj zadanie sprawdzić aktualizację XYZ789"))
            await page.click("header.top .burger"); await page.click(".drawer >> text=Agent — działania"); await page.wait_for_timeout(400)
            await page.locator("label.row", has_text="WhatsApp").locator("input").uncheck()
            await page.click("text=Zapisz uprawnienia (PIN)"); await page.fill("input[placeholder='PIN']", "2468"); await page.click("button:has-text('Potwierdź')"); await page.wait_for_timeout(2000)
            check("0.4.0: WhatsApp wyłączony w uprawnieniach", not await page.locator("label.row", has_text="WhatsApp").locator("input").is_checked())
        elif STEP != "old-after-rollback":
            await page.fill("input[type=password]", "2468"); await page.click("text=Odblokuj"); await page.wait_for_selector("header.top", timeout=30000); await page.wait_for_timeout(800)
            async def drawer(item):
                await page.click("header.top .burger"); await page.wait_for_timeout(250); await page.locator(".drawer .item", has_text=item).first.click(); await page.wait_for_timeout(500)
            if STEP == "new-check":
                await drawer("Moja pamięć"); t = await page.inner_text("main")
                check("1.0: pamięć z 0.4.0 zachowana", "ABC123" in t)
                await page.evaluate("location.hash='#tasks'"); await page.wait_for_timeout(400); check("1.0: zadanie z 0.4.0 zachowane", "XYZ789" in await page.inner_text("main"))
                await drawer("Aktualizacje"); t = await page.inner_text("main")
                check("1.0: migracja schematu 1 → 2 zapisana, migawka dostępna", "schemat danych 2" in t and "1 → 2" in t and "Kopia sprzed aktualizacji" in t, t[:160].replace("\n", " "))
                await drawer("Mój agent"); t = await page.inner_text("main")
                wa = await page.locator("label.row", has_text="WhatsApp").locator("input").is_checked()
                note = await page.locator("label.row", has_text="Notatka w pamięci").locator("input").is_checked()
                check("1.0: aktualizacja NIE rozszerzyła uprawnień (WhatsApp wył., nowe akcje wył., autonomia 2)", not wa and not note and "Poziom 2" in t)
                await drawer("Aktualizacje")
                await page.click("text=Przywróć dane sprzed aktualizacji"); await page.fill("input[placeholder='PIN']", "2468"); await page.click("button:has-text('Potwierdź')"); await page.wait_for_timeout(2500)
                check("1.0: przywrócenie danych sprzed aktualizacji", "schemat danych 1" in await page.inner_text("main"))
                async with page.expect_download() as dl:
                    await page.click("text=Zapisz kopię sprzed aktualizacji do pliku")
                await (await dl.value).save_as("/tmp/alter-pre-migration.json")
                check("1.0: plik kopii sprzed aktualizacji zapisany", json.load(open("/tmp/alter-pre-migration.json")).get("app") == "ALTER AI")
        if STEP == "old-after-rollback":
            if True:
                await page.click("nav.tabs >> text=Pamięć"); await page.wait_for_timeout(400)
                check("0.4.0 po rollbacku: dane czytelne", "ABC123" in await page.inner_text("main"))
                check("0.4.0 po rollbacku: aplikacja działa", "Zapisane" in await say("zapamiętaj że rollback działa"))
        check(f"{STEP}: brak błędów JS", not errs, "; ".join(errs)[:200])
        await ctx.close()
    print(f"WYNIK {STEP}: {sum(R)}/{len(R)}")
asyncio.run(main())
