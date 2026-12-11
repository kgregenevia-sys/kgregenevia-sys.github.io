# rc.6: ☰ → Infrastruktura (chmura) w przeglądarce telefonu (412×880). Google (oauth2, Cloud Run Admin, Storage, Monitoring,
# Secret Manager) zastąpione atrapą — test sprawdza ekran, PIN-y, STOP awaryjny, zgodę biometryczną, koszty. Klucz: syntetyczny.
import asyncio, json, re, sys
from playwright.async_api import async_playwright
R = []
def check(n, ok, d=""): R.append(bool(ok)); print(("PASS " if ok else "FAIL ") + n + (f" — {d}" if d else ""), flush=True)
KEY = sys.argv[1] if len(sys.argv) > 1 else "/tmp/v24/alter-phone-key.json"
SHOT = sys.argv[2] if len(sys.argv) > 2 else "/tmp/v24"
URL0 = "https://alter-voice-abc123-lm.a.run.app"
SVC = "https://run.googleapis.com/v2/projects/alter-test-project/locations/europe-central2/services/alter-voice"
state = {"scaling": {"scalingMode": "AUTOMATIC"}, "ingress": "INGRESS_TRAFFIC_ALL"}; LOG = []
CORS = {"access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "GET,POST,PATCH,PUT,DELETE,OPTIONS"}
async def google(route):
    r = route.request; u = r.url; LOG.append((r.method, u))
    if r.method == "OPTIONS": return await route.fulfill(status=204, headers=CORS)
    J = lambda d, s=200: route.fulfill(status=s, content_type="application/json", headers=CORS, body=json.dumps(d))
    if u.startswith("https://oauth2.googleapis.com/token"): return await J({"access_token": "ACCESS.browser", "expires_in": 3599})
    if u.startswith(SVC) and r.method == "PATCH":
        b = json.loads(r.post_data or "{}")
        if "scaling" in b: state["scaling"] = b["scaling"]
        if "ingress" in b: state["ingress"] = b["ingress"]
        return await J({"name": "operations/1"})
    if u.startswith(SVC + "/revisions"): return await J({"revisions": [{"name": SVC + "/revisions/alter-voice-00002-xyz", "createTime": "2026-12-11T05:00:00Z", "containers": [{"image": "europe-central2-docker.pkg.dev/alter-test-project/alter/voice:rc6-2"}], "conditions": [{"type": "Ready", "state": "CONDITION_SUCCEEDED"}]}, {"name": SVC + "/revisions/alter-voice-00001-abc", "createTime": "2026-12-10T05:00:00Z", "containers": [{"image": "europe-central2-docker.pkg.dev/alter-test-project/alter/voice:rc6-1"}], "conditions": [{"type": "Ready", "state": "CONDITION_SUCCEEDED"}]}]})
    if u.startswith(SVC): return await J({"uri": URL0, **state, "terminalCondition": {"state": "CONDITION_SUCCEEDED"}, "latestReadyRevision": SVC + "/revisions/alter-voice-00002-xyz", "template": {"containers": [{"image": "europe-central2-docker.pkg.dev/alter-test-project/alter/voice:rc6-2", "resources": {"limits": {"cpu": "4", "memory": "8Gi"}}}], "scaling": {"maxInstanceCount": 1}}})
    if "storage.googleapis.com" in u: return await J({"seconds": 1840, "usd_est": 0.2988, "requests": 31, "rejected": 0, "limit_usd": 8})
    if "monitoring.googleapis.com" in u: return await J({"timeSeries": [{"points": [{"value": {"doubleValue": 1900 if "billable" in u else 33}}]}]})
    return await J({"error": "?"}, 404)

async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"])
        ctx = await b.new_context(viewport={"width": 412, "height": 880}, locale="pl-PL", device_scale_factor=2); page = await ctx.new_page(); errs = []
        page.on("pageerror", lambda e: errs.append(str(e)))
        await page.route(re.compile(r"googleapis\.com"), google)
        W = page.wait_for_timeout
        async def pin(code="2468"): await page.fill("input[placeholder='PIN']", code); await page.click("button:has-text('Potwierdź')"); await W(900)
        await page.goto("http://localhost:4173/"); await page.wait_for_selector("text=Ustaw PIN i zacznij")
        await page.fill("input[placeholder='••••']", "2468"); await page.fill("input[placeholder='powtórz']", "2468"); await page.click("text=Ustaw PIN i zacznij"); await W(1500)
        await page.click("header.top .burger"); await W(300)
        check("pozycja „Infrastruktura (chmura)” w menu ☰ (Centrum Stwórcy)", await page.locator(".drawer .item", has_text="Infrastruktura").count() == 1)
        await page.locator(".drawer .item", has_text="Infrastruktura").first.click(); await W(800)
        t = await page.inner_text("main")
        check("ekran bez klucza: jasna instrukcja, brak kosztów", "Brak klucza" in t and "Po zaimportowaniu klucza" in t)
        check("zasady danych biometrycznych widoczne przed zgodą; zgoda NIE udzielona", "Warszawa (europe-central2)" in t and "tylko pamięć RAM" in t and "Zgoda NIE została udzielona" in t)
        await page.set_input_files("main input[type=file][accept*='json']", KEY); await W(1500)
        t = await page.inner_text("main"); check("import klucza alter-phone (zaszyfrowana baza)", "alter-phone@alter-test-project" in t, t[:200])
        await page.click("main button:has-text('Odśwież')"); await W(1200)
        t = await page.inner_text("main"); check("stan usługi z Cloud Run: gotowy + adres", "gotowy" in t and URL0 in t)
        check("koszty: miesiąc, budżet 10 USD, licznik i pomiar Google", "z 10.00 USD" in t and "Licznik serwera: 0.30 USD / limit 8.00 USD" in t and "Pomiar Google: 1900 s" in t, re.search(r"Miesiąc.*", t).group(0) if re.search(r"Miesiąc.*", t) else t[:300])
        await page.screenshot(path=f"{SHOT}/infra-1-stan-i-koszty.png", full_page=False)
        await page.click("main button:has-text('Stop (PIN)')"); await W(300); await pin(); await W(600)
        await page.click("main button:has-text('Odśwież')"); await W(1000)
        check("Stop po PIN-ie: skala 0 → „zatrzymany”", state["scaling"] == {"scalingMode": "MANUAL", "manualInstanceCount": 0} and "zatrzymany" in await page.inner_text("main"))
        await page.click("main button:has-text('Start (PIN)')"); await W(300); await pin("1111"); await W(400)
        check("Start ze złym PIN-em: nic się nie dzieje", state["scaling"]["scalingMode"] == "MANUAL")
        await page.click("main button:has-text('Start (PIN)')"); await W(300); await pin(); await W(700)
        check("Start po PIN-ie: automatyczne skalowanie", state["scaling"]["scalingMode"] == "AUTOMATIC")
        await page.click("main button:has-text('Pokaż')"); await W(1000)
        t = await page.inner_text("main"); check("wersje serwera z możliwością powrotu", "alter-voice-00001-abc" in t and "Przywróć" in t)
        await page.click("main button:has-text('Sprawdź (bez budzenia serwera)')"); await W(1500)
        t = await page.inner_text("main"); check("diagnostyka bez budzenia: klucz, token, usługa, licznik", all(x in t for x in ["✓ Klucz dostępu", "✓ Token Google", "✓ Usługa Cloud Run", "✓ Licznik wydatków"]), t[t.find("✓ Klucz"):][:300])
        await page.click("main button:has-text('Wyrażam zgodę (PIN)')"); await W(300); await pin(); await W(800)
        t = await page.inner_text("main"); check("zgoda biometryczna tylko po PIN-ie (z wersją zasad)", "Zgoda udzielona" in t and "bio-cloud-1" in t)
        n = len([x for x in LOG if x[0] == "PATCH"])
        await page.click("main button:has-text('STOP awaryjny')"); await W(1500)
        t = await page.inner_text("main"); check("STOP awaryjny: bez PIN-u, serwer wyłączony, aplikacja zablokowana", state["scaling"].get("manualInstanceCount") == 0 and len([x for x in LOG if x[0] == "PATCH"]) == n + 1 and "STOP awaryjny jest włączony" in t)
        await page.screenshot(path=f"{SHOT}/infra-2-stop-awaryjny.png", full_page=False)
        await page.evaluate("document.querySelector('main').scrollTop = 1e6; window.scrollTo(0, 1e6)"); await W(400)
        await page.screenshot(path=f"{SHOT}/infra-3-biometria.png", full_page=False)
        check("brak błędów JavaScript", not errs, "; ".join(errs[:3]))
        await b.close()
    print(f"v24_cloud: {sum(R)}/{len(R)} PASS")
asyncio.run(main())
