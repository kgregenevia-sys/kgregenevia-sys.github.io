# Testy trybu chmurowego (app_cloud.py) z atrapą modelu — bez pobierania wag.
# Uruchom: <python z torch+fastapi+httpx> server/voice/tests/test_cloud.py
import os, sys, io, time, tempfile, threading, faulthandler
faulthandler.dump_traceback_later(int(os.environ.get("TEST_TIMEOUT", "240")), exit=True)
import numpy as np, soundfile as sf

TMP = tempfile.mkdtemp(prefix="cloudtest-")
os.environ.update(ALTER_TOKEN="SYNTHETIC-TOKEN-123", ALTER_TMP_VOICE_DIR=os.path.join(TMP, "voice"), ALTER_LIMIT_USD="0.05",
                  ALTER_VCPU="4", ALTER_MEM_GIB="8", ALTER_PURGE_IDLE_S="900", ALTER_METER_BUCKET="")
sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
import app_cloud as C  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

calls = {"load": 0, "infer": 0, "latents": 0}


class Fake:
    sr = 24000
    def __init__(self): calls["load"] += 1; self.ref = None
    def get_conditioning_latents(self, audio_path, **_): calls["latents"] += 1; return ("g", "s")
    def inference(self, text, lang, *a, **k): calls["infer"] += 1; return {"wav": np.sin(np.linspace(0, 900, 24000)).astype(np.float32) * 0.3}


C.base.load_model = lambda: Fake()
H = {"x-alter-token": "SYNTHETIC-TOKEN-123"}
ok = 0
def check(name, cond):
    global ok
    assert cond, name; ok += 1; print("  ✓", name)


def wav_bytes(sec=3.0):
    # syntetyczny sygnał „mowopodobny” (szum z obwiednią sylab) — bez prawdziwego głosu w testach
    rng = np.random.default_rng(7); n = int(16000 * sec); t = np.arange(n) / 16000
    x = rng.standard_normal(n) * (0.5 + 0.5 * np.sin(2 * np.pi * 4 * t)) * 0.2
    b = io.BytesIO(); sf.write(b, x.astype(np.float32), 16000, format="WAV"); return b.getvalue()


with TestClient(C.app) as c:
    r = c.post("/tts", json={"text": "Test", "language": "pl"})
    check("C1 bez tokenu: 401 i model NIE został załadowany", r.status_code == 401 and calls["load"] == 0)
    r = c.post("/tts", headers=H, json={"text": "Test", "language": "pl"})
    check("C2 brak próbek: 409 bez ładowania modelu (tania odmowa)", r.status_code == 409 and calls["load"] == 0)
    check("C3 katalog próbek w pamięci tymczasowej (nie /data)", C.base.VOICE_DIR.startswith(TMP) and C.EPHEMERAL)
    r = c.post("/enroll?consent=tak", headers=H, files={"file": ("a.wav", wav_bytes(), "audio/wav")})
    check("C4 próbka przyjęta, model załadowany leniwie raz, wzorzec policzony raz", r.status_code == 200 and calls["load"] == 1 and calls["latents"] == 1)
    r = c.post("/tts", headers=H, json={"text": "Dzień dobry, to jest test.", "language": "pl"})
    m = C.meter.read()
    check("C5 synteza działa, licznik nalicza czas i koszt", r.status_code == 200 and r.headers["content-type"] == "audio/wav" and m["seconds"] > 0 and m["usd_est"] >= 0)
    h = c.get("/health", headers=H).json()
    check("C6 /health: tryb chmury, próbki w RAM, licznik", h["lazy_model"] and h["cloud"]["ephemeral_samples"] and h["cloud"]["meter"]["limit_usd"] == 0.05)
    r = c.post("/cloud/purge", headers=H)
    left = [f for f in os.listdir(C.base.VOICE_DIR)]
    check("C7 purge: pliki usunięte, wzorzec wyczyszczony", r.status_code == 200 and r.json()["deleted"] >= 1 and not left and C.base.state["latents"] is None)
    r = c.post("/tts", headers=H, json={"text": "Test", "language": "pl"})
    check("C8 po purge synteza wymaga ponownego dosłania próbek (409)", r.status_code == 409)
    sil = io.BytesIO(); sf.write(sil, np.zeros(48000, dtype=np.float32), 16000, format="WAV")
    t0 = time.time(); r = c.post("/enroll?consent=tak", headers=H, files={"file": ("cisza.wav", sil.getvalue(), "audio/wav")})
    check("C14 sama cisza: odrzucona (422) w kilka sekund, serwer się nie zawiesza", r.status_code == 422 and time.time() - t0 < 30)
    c.post("/enroll?consent=tak", headers=H, files={"file": ("a.wav", wav_bytes(), "audio/wav")})
    C.cloud["last_activity"] = time.time() - 10_000
    r = c.post("/tts", headers=H, json={"text": "Test", "language": "pl"})
    check("C9 bezczynność > limit: próbki usunięte automatycznie przed pracą", r.status_code == 409 and C.cloud["last_purge"]["reason"] == "bezczynność")
    # limit wydatków: licznik ustawiony powyżej limitu → 402 ZANIM model coś zrobi
    data, gen = C.meter.s.get(C.month_key()); data["seconds"] = 10_000.0; C.meter.s.put(C.month_key(), data, gen)
    c.post("/enroll?consent=tak", headers=H, files={"file": ("a.wav", wav_bytes(), "audio/wav")})
    n_inf = calls["infer"]
    r = c.post("/tts", headers=H, json={"text": "Test", "language": "pl"})
    check("C10 limit osiągnięty: 402, zero syntezy, odmowa policzona", r.status_code == 402 and calls["infer"] == n_inf and C.meter.read()["rejected"] >= 1)
    r = c.post("/enroll?consent=tak", headers=H, files={"file": ("a.wav", wav_bytes(), "audio/wav")})
    check("C11 limit blokuje też dosyłanie próbek (praca modelu)", r.status_code == 402)
    # licznik niedostępny → odmowa (fail closed), nie praca „na kredyt”
    orig = C.meter.s.get
    C.meter.s.get = lambda k: (_ for _ in ()).throw(OSError("brak sieci"))
    r = c.post("/tts", headers=H, json={"text": "Test", "language": "pl"})
    C.meter.s.get = orig
    check("C12 licznik niedostępny: 503, bez syntezy", r.status_code == 503 and calls["infer"] == n_inf)

# zapis współbieżny: 2 instancje × 50 dopisań po 1 s → dokładnie 100 s
st = C.MemStore(); mt = C.Meter(st, 0.0001624, 8.0)
th = [threading.Thread(target=lambda: [mt.add(1.0, "tts") for _ in range(50)]) for _ in range(2)]
[t.start() for t in th]; [t.join() for t in th]
check("C13 zapis warunkowy: brak zgubionych sekund przy dwóch równoległych instancjach", st.get(C.month_key())[0]["seconds"] == 100.0)
print(f"test_cloud: {ok}/14 PASS")

# ---- rc.6: AAC, idempotencja, brak danych w logach ----
import contextlib, subprocess as sp
OK2 = 0
def check2(name, cond):
    global OK2
    assert cond, name; OK2 += 1; print("  ✓", name)
C.meter.s = C.MemStore(); C.cloud["last_activity"] = time.time()
logbuf = io.StringIO()
with contextlib.redirect_stdout(logbuf), contextlib.redirect_stderr(logbuf), TestClient(C.app) as c:
    import base64 as b64
    r = c.post("/encode/aac", headers=H, json={"wav_b64": b64.b64encode(wav_bytes(2.0)).decode()})
    open(os.path.join(TMP, "a.aac"), "wb").write(r.content)
    pr = sp.run(["ffprobe", "-v", "error", "-show_entries", "stream=codec_name,sample_rate,channels", "-of", "csv=p=0", os.path.join(TMP, "a.aac")], capture_output=True, text=True).stdout.strip()
    aac_ok = r.status_code == 200 and r.content[:2] == b"\xff\xf1" and pr.startswith("aac,48000,1")
    r = c.post("/encode/aac", json={"wav_b64": "AAAA"})
    aac_auth = r.status_code == 401
    c.post("/enroll?consent=tak", headers=H, files={"file": ("a.wav", wav_bytes(), "audio/wav")})
    n0 = calls["infer"]; SECRET_TEXT = "Tajna cena 1 234 567 EUR dla klienta X"
    h2 = {**H, "idempotency-key": "zad-1"}
    r1 = c.post("/tts", headers=h2, json={"text": SECRET_TEXT, "language": "pl"})
    r2 = c.post("/tts", headers=h2, json={"text": SECRET_TEXT, "language": "pl"})
    r3 = c.post("/tts", headers={**H, "idempotency-key": "zad-1"}, json={"text": "Inna treść", "language": "pl"})
    idem_ok = r1.status_code == r2.status_code == 200 and r1.content == r2.content and r2.headers.get("x-idempotent-replay") == "1" and calls["infer"] - n0 == 2
    c.post("/cloud/purge", headers=H)
    purged_cache = len(C.base.IDEM) == 0
logs = logbuf.getvalue()
check2("C15 WAV → AAC-LC 48 kHz mono (ADTS), w pamięci; bez tokenu 401", aac_ok and aac_auth)
check2("C16 ten sam klucz zadania: wynik z pamięci, bez drugiej syntezy; inna treść = nowe zadanie", idem_ok)
check2("C17 purge czyści też gotowe nagrania z pamięci podręcznej", purged_cache)
check2("C18 logi serwera nie zawierają treści wypowiedzi ani danych próbek", SECRET_TEXT not in logs and "RIFF" not in logs and "clean_0" not in logs)
print(f"test_cloud rc.6: {OK2}/4 PASS")
