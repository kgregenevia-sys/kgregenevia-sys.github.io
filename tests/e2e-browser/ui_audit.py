# ORDER 002 / sekcja 16 — przegląd jakości interfejsu: każdy ekran z menu w motywie jasnym i ciemnym.
# Sprawdza: kontrast tekstu (WCAG: 4.5:1, duży tekst 3:1), czcionki < 11 px, przepełnienie poziome, pola formularzy bez
# etykiety/podpowiedzi, nagłówek + krótki opis ekranu, wyszukiwarkę funkcji (każda pozycja znajdowalna), błędy JS.
import asyncio, json, sys
from playwright.async_api import async_playwright
AUDIT_JS = r"""() => {
  const lum = (c) => { const v = c.map((x) => { x /= 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }); return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2]; };
  const parse = (s) => { const m = s.match(/rgba?\(([^)]+)\)/); if (!m) return null; const p = m[1].split(',').map((x) => parseFloat(x)); return [p[0], p[1], p[2], p.length > 3 ? p[3] : 1]; };
  const rootBg = parse(getComputedStyle(document.body).backgroundColor) || [255, 255, 255, 1];
  const grad = (s) => { const cs = [...s.matchAll(/rgba?\(([^)]+)\)/g)].map((m) => m[1].split(',').map(parseFloat)); if (!cs.length) return null; const n = cs.length; return [0, 1, 2].map((i) => cs.reduce((a, c) => a + c[i], 0) / n).concat([1]); };
  const bgOf = (el) => { const layers = []; for (let e = el; e; e = e.parentElement) { const st = getComputedStyle(e); const g = st.backgroundImage.includes('gradient') ? grad(st.backgroundImage) : null; const c = g || parse(st.backgroundColor); if (c && c[3] > 0) { layers.push(c); if (c[3] >= 1) break; } }
    let base = [...(document.documentElement.getAttribute('data-theme') === 'dark' || matchMedia('(prefers-color-scheme: dark)').matches && document.documentElement.getAttribute('data-theme') !== 'light' ? [8, 9, 14] : [243, 244, 248])];
    for (const c of layers.reverse()) base = base.map((b, i) => b * (1 - c[3]) + c[i] * c[3]); return base; };
  const out = { lowContrast: [], tiny: [], unlabeled: 0, overflow: false };
  const main = document.querySelector('main');
  for (const el of main.querySelectorAll('*')) {
    if (!el.offsetParent && el.tagName !== 'BODY') continue;
    const own = [...el.childNodes].filter((n) => n.nodeType === 3 && n.textContent.trim()).map((n) => n.textContent.trim()).join(' ');
    const cs = getComputedStyle(el);
    if (own && cs.visibility !== 'hidden' && parseFloat(cs.opacity) > 0.1) {
      const fg = parse(cs.color); const bg = bgOf(el); const fgc = fg.slice(0, 3).map((x, i) => x * fg[3] + bg[i] * (1 - fg[3]));
      const L1 = lum(fgc), L2 = lum(bg); const ratio = (Math.max(L1, L2) + 0.05) / (Math.min(L1, L2) + 0.05);
      const size = parseFloat(cs.fontSize); const large = size >= 24 || (size >= 18.66 && parseInt(cs.fontWeight) >= 700);
      if (ratio < (large ? 3 : 4.5) && !el.closest('button[disabled]')) out.lowContrast.push(`${own.slice(0, 40)} (${ratio.toFixed(2)})`);
      if (size < 11) out.tiny.push(`${own.slice(0, 30)} (${size}px)`);
    }
  }
  for (const i of main.querySelectorAll('input:not([type=hidden]):not([type=checkbox]):not([type=radio]):not([type=range]):not([type=file]), textarea, select')) {
    if (!i.offsetParent) continue; const lab = i.placeholder || i.getAttribute('aria-label') || i.closest('label') || (i.previousElementSibling && i.previousElementSibling.textContent.trim()) || i.tagName === 'SELECT';
    if (!lab) out.unlabeled++;
  }
  out.overflow = document.documentElement.scrollWidth > innerWidth + 1;
  const h2 = main.querySelector('h2'); out.title = h2 ? h2.textContent.trim() : null; out.intro = !!(h2 && h2.nextElementSibling && h2.nextElementSibling.classList.contains('muted'));
  return out;
}"""

async def main():
    rows = []; total = {"lowContrast": 0, "tiny": 0, "unlabeled": 0, "overflow": 0, "noIntro": 0, "errors": 0}
    async with async_playwright() as p:
        b = await p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"])
        for theme in ["light", "dark"]:
            ctx = await b.new_context(viewport={"width": 412, "height": 880}, locale="pl-PL", color_scheme=theme)
            page = await ctx.new_page(); errs = []; page.on("pageerror", lambda e: errs.append(str(e))); page.on("dialog", lambda d: asyncio.ensure_future(d.dismiss()))
            await page.goto("http://localhost:4173/"); await page.wait_for_selector("text=Ustaw PIN i zacznij")
            await page.fill("input[placeholder='••••']", "2468"); await page.fill("input[placeholder='powtórz']", "2468"); await page.click("text=Ustaw PIN i zacznij"); await page.wait_for_selector("header.top")
            await page.evaluate(f"document.documentElement.setAttribute('data-theme','{theme}')")
            await page.click("header.top .burger"); await page.wait_for_timeout(300)
            items = await page.eval_on_selector_all(".drawer .item", "els => els.map(e => e.querySelector('div[style*=\"font-weight\"]')?.textContent || e.innerText.split('\\n')[0])")
            ids = await page.evaluate("() => [...document.querySelectorAll('.drawer .item')].length")
            # wyszukiwarka: każda pozycja znajdowalna po nazwie
            missing = []
            for t in items:
                await page.fill(".drawer-search", t); vis = await page.eval_on_selector_all(".drawer .item", "els => els.filter(e => e.style.display !== 'none').map(e => e.innerText)")
                if not any(t in v for v in vis): missing.append(t)
            await page.mouse.click(400, 300); await page.wait_for_timeout(200)
            for t in items:
                await page.click("header.top .burger"); await page.wait_for_timeout(150)
                await page.fill(".drawer-search", ""); await page.locator(".drawer .item", has_text=t).first.click(); await page.wait_for_timeout(500)
                await page.evaluate(f"document.documentElement.setAttribute('data-theme','{theme}')")
                r = await page.evaluate(AUDIT_JS)
                rows.append((theme, t, r)); total["lowContrast"] += len(r["lowContrast"]); total["tiny"] += len(r["tiny"]); total["unlabeled"] += r["unlabeled"]; total["overflow"] += int(r["overflow"]); total["noIntro"] += int(not r["intro"] and t not in ("Porozmawiajmy", "Pulpit"))
            total["errors"] += len(errs)
            print(f"[{theme}] pozycji menu: {ids}; wyszukiwarka nie znajduje: {missing or 'brak'}; błędy JS: {len(errs)} {errs[:2]}")
            await ctx.close()
        await b.close()
    for theme, t, r in rows:
        bad = r["lowContrast"] or r["tiny"] or r["unlabeled"] or r["overflow"] or (not r["intro"] and t not in ("Porozmawiajmy", "Pulpit"))
        if bad or "-v" in sys.argv: print(f"  {theme:5} {t:32} kontrast:{len(r['lowContrast']):3} małe:{len(r['tiny']):3} bez etykiety:{r['unlabeled']} przepełnienie:{r['overflow']} opis:{r['intro']}  {r['lowContrast'][:2]} {r['tiny'][:2]}")
    print("SUMA", json.dumps(total, ensure_ascii=False))
    print(f"EKRANY: {len(rows)} (2 motywy)")
asyncio.run(main())
