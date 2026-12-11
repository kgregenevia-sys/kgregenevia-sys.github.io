# Test skanera: hasło, nagranie → ocena jakości → zapis zaszyfrowany → przeładowanie (wznowienie) → pakiet ZIP → odszyfrowanie w Pythonie = plik oryginalny
import asyncio, base64, io, json, zipfile, hashlib, struct
from playwright.async_api import async_playwright
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
R = []
def check(n, ok, d=""): R.append(bool(ok)); print(("PASS " if ok else "FAIL ") + n + (f" — {d}" if d else ""), flush=True)
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"])
        ctx = await b.new_context(viewport={"width": 400, "height": 860}, locale="pl-PL", device_scale_factor=2); pg = await ctx.new_page(); errs = []
        pg.on("pageerror", lambda e: errs.append(str(e)))
        await pg.goto("http://127.0.0.1:8765/index.html"); await pg.wait_for_timeout(500)
        await pg.screenshot(path="/tmp/scan/s0.png")
        await pg.fill("#pw", "TestoweHaslo1"); await pg.fill("#pw2", "TestoweHaslo2"); await pg.click("#unlockBtn"); await pg.wait_for_timeout(300)
        check("różne hasła odrzucone", "różnią" in await pg.inner_text("#lockmsg"))
        await pg.fill("#pw2", "TestoweHaslo1"); await pg.click("#unlockBtn"); await pg.wait_for_selector("#stage:not(.hidden)", timeout=20000)
        t = await pg.inner_text("#stage"); check("etap 1: instrukcja po polsku, aparat, czas", "Twarz na wprost" in t and "przedni aparat" in t and "Patrz w obiektyw" in t)
        check("przycisk nagrania otwiera aparat (capture=user)", await pg.get_attribute("#file", "capture") == "user")
        await pg.set_input_files("#file", "/tmp/scan/twarz.mp4"); await pg.wait_for_selector("#qbox:not(.hidden)", timeout=60000)
        sc = int(await pg.inner_text("#qnum")); ql = await pg.inner_text("#qlist")
        check("ocena jakości z listą uwag (długość, rozdzielczość, światło, ostrość, ruch)", 0 <= sc <= 100 and "Rozdzielczość 1280×720" in ql and "Długość 13 s" in ql, f"{sc}/100 | {ql.replace(chr(10), ' | ')}")
        check("podgląd nagrania w skanerze", await pg.eval_on_selector("#vid", "v => v.readyState >= 1 && v.videoWidth === 1280"))
        await pg.screenshot(path="/tmp/scan/s1.png", full_page=True)
        await pg.click("#saveBtn"); await pg.wait_for_function("document.querySelector('#smsg').innerText.includes('zapisany')", timeout=30000); await pg.wait_for_timeout(1500)
        t = await pg.inner_text("header"); check("pasek postępu: 1 z 10", "Etapy: 1 z 10" in t, t.replace(chr(10), ' '))
        check("przejście do etapu 2", "Twarz pod różnymi kątami" in await pg.inner_text("#stitle"))
        # przerwanie i wznowienie
        await pg.reload(); await pg.wait_for_timeout(600)
        check("po ponownym otwarciu: prośba o hasło (bez powtórzenia)", "Zapisane etapy czekają" in await pg.inner_text("#lockinfo") and await pg.is_hidden("#pw2"))
        await pg.fill("#pw", "ZleHaslo000"); await pg.click("#unlockBtn"); await pg.wait_for_timeout(1500)
        check("złe hasło nie odblokowuje", "Nieprawidłowe hasło" in await pg.inner_text("#lockmsg"))
        await pg.fill("#pw", "TestoweHaslo1"); await pg.click("#unlockBtn"); await pg.wait_for_selector("#stage:not(.hidden)", timeout=20000)
        lst = await pg.inner_text("#list"); check("wznowienie bez utraty: etap 1 zapisany, bieżący etap 2", "jakość 100/100" in lst and lst.index("Bieżący") > lst.index("Twarz pod różnymi"), lst[:160].replace(chr(10), ' | '))
        check("bieżący etap po wznowieniu = pierwszy niezapisany", "Twarz pod różnymi kątami" in await pg.inner_text("#stitle"))
        # pakiet
        b64z = await pg.evaluate("async () => { const z = await window.__alterScan.stagePackage('twarz-przod'); const u = new Uint8Array(await z.arrayBuffer()); let s=''; for (let i=0;i<u.length;i+=32768) s+=String.fromCharCode(...u.subarray(i,i+32768)); return btoa(s); }")
        zb = base64.b64decode(b64z); zf = zipfile.ZipFile(io.BytesIO(zb)); check("pakiet = poprawny ZIP (CRC zgodne)", zf.testzip() is None and sorted(zf.namelist()) == ["manifest.json", "nagranie.enc"])
        man = json.loads(zf.read("manifest.json")); enc = zf.read("nagranie.enc")
        key = hashlib.pbkdf2_hmac("sha256", b"TestoweHaslo1", base64.b64decode(man["kdf"]["salt"]), man["kdf"]["iterations"], 32); a = AESGCM(key); out = b""; i = 0
        while i < len(enc): n = struct.unpack("<I", enc[i:i+4])[0]; ch = enc[i+4:i+4+n]; out += a.decrypt(ch[:12], ch[12:], None); i += 4 + n
        orig = open("/tmp/scan/twarz.mp4", "rb").read()
        check("odszyfrowanie poza skanerem (Python, AES-256-GCM + PBKDF2) = oryginalne nagranie bit w bit", hashlib.sha256(out).digest() == hashlib.sha256(orig).digest(), f"{len(out)} B")
        check("w pakiecie nie ma jawnego nagrania", orig[:4096] not in zb and b"ftyp" not in enc[:64])
        check("manifest: etap, jakość, parametry szyfrowania", man["format"] == "alter-scan-1" and man["stage"]["stage"] == "twarz-przod" and man["stage"]["score"] == sc and man["cipher"] == "AES-256-GCM")
        open("/tmp/scan/pakiet-test.zip", "wb").write(zb)
        check("brak błędów JavaScript", not errs, "; ".join(errs[:2]))
        await b.close()
    print(f"skaner: {sum(R)}/{len(R)} PASS")
asyncio.run(main())
