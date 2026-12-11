# Test dzielenia tekstu na fragmenty ≤ limitu XTTS (bez spaCy). Uruchom: python server/voice/tests/test_split.py
import os, re
src = open(os.path.join(os.path.dirname(__file__), "..", "app.py"), encoding="utf-8").read()
ns = {}; exec("import re\n" + src[src.index("CHAR_LIMIT = "):src.index('@app.post("/tts")')], ns); st = ns["split_text"]
de = "Hallo Klaus, ich komme heute gerne auf deine Anfrage zur 2-MW-Turbine zurück. Wir haben die Details für dich geprüft und können dir ein Angebot machen: Der Preis liegt bei 1,2 Millionen Euro, die Lieferung erfolgt innerhalb von 16 Wochen ab Auftragseingang, inklusive Transport, Montage, Inbetriebnahme und Schulung deines Teams vor Ort. Lass uns nächste Woche telefonieren. Viele Grüße"
p = st(de, "de"); assert all(len(x) <= 240 for x in p) and " ".join(p).split() == de.split() and "1,2" in " ".join(p)
zh = "你好克劳斯，这是我们的报价。" * 12; p = st(zh, "zh-cn"); assert "".join(p) == zh and max(map(len, p)) <= 75
long = " ".join(["Wort"] * 200); p = st(long, "de"); assert all(len(x) <= 240 for x in p) and " ".join(p) == long
assert st("Cześć Marcin. Krótko.", "pl") == ["Cześć Marcin. Krótko."] and st("", "pl") == []
print("test_split: 5/5 PASS")
