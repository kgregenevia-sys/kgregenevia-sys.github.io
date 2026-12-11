"""ALTER Voice Server — klon głosu właściciela (XTTS-v2, 17 języków), bez płatnych usług.

Uruchomienie: własny komputer z GPU/CPU (autostart: systemd / Docker / Harmonogram zadań Windows) albo PRYWATNY Space.
Bezpieczeństwo: każde żądanie wymaga tokenu (ALTER_TOKEN). Próbki głosu leżą tylko na tym serwerze (VOICE_DIR).
Licencja modelu XTTS-v2: Coqui Public Model License — użytek NIEKOMERCYJNY. Do komercjalizacji: zamiana silnika
na licencję komercyjną (np. OpenVoice V2 — MIT) bez zmian w aplikacji (ten sam interfejs /tts).

rc.3: manifest próbek (po restarcie serwer wie, ilu próbek się spodziewa, i zgłasza brakujące), diagnostyka /diag,
usuwanie próbek na żądanie (DELETE /voice), metryki jakości nagrania w nagłówkach, tryby głosu (tempo, intonacja,
stanowczość), statystyki czasu generowania per język, ostatni błąd.
"""
import io, os, re, glob, json, shutil, subprocess, tempfile, time, threading, hashlib, datetime, hmac
os.environ.setdefault("COQUI_TOS_AGREED", "1")
import numpy as np, soundfile as sf, torch
from fastapi import FastAPI, Header, HTTPException, UploadFile, File
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import Response
from pydantic import BaseModel

VERSION = "rc6"
TOKEN = os.environ.get("ALTER_TOKEN", "")
VOICE_DIR = os.environ.get("VOICE_DIR", "/data/voice")
MODEL_DIR = os.environ.get("XTTS_DIR", "")
# silnik i licencja (app_chatterbox.py podmienia te wartości)
ENGINE = {"name": "xtts-v2", "license": "CPML (niekomercyjna)", "commercial_use": False, "license_note": "XTTS-v2: Coqui Public Model License — wyłącznie użycie niekomercyjne; działalność przynosząca przychód jest wykluczona"}
LANGS = ["pl", "en", "de", "fr", "es", "it", "pt", "nl", "cs", "tr", "ru", "ar", "zh-cn", "ja", "ko", "hu", "hi"]
STYLES = {  # tryby głosu: tempo, zmienność intonacji (temperature), powtórzenia
    "naturalny": {"speed": 1.0, "temperature": 0.65},
    "spokojny": {"speed": 0.92, "temperature": 0.5},
    "dynamiczny": {"speed": 1.08, "temperature": 0.8},
    "stanowczy": {"speed": 0.98, "temperature": 0.45},
}
torch.set_num_threads(max(1, os.cpu_count() or 1))
MANIFEST = lambda: os.path.join(VOICE_DIR, "manifest.json")
now = lambda: datetime.datetime.now(datetime.timezone.utc).isoformat()

app = FastAPI(title="ALTER Voice Server")
app.add_middleware(CORSMiddleware, allow_origins=["*"], allow_methods=["*"], allow_headers=["*"], expose_headers=["X-Synth-Ms", "X-Audio-Seconds", "X-Audio-Rms", "X-Audio-Peak", "X-Audio-Clipping", "X-Voice-Style"])
_lock = threading.Lock()
state = {"model": None, "model_error": None, "latents": None, "samples": 0, "seconds": 0.0, "missing": [], "started_at": now(), "last_error": None, "stats": {}}


MAX_QUEUE = int(os.environ.get("ALTER_MAX_QUEUE", "3"))   # ile syntez może czekać naraz (reszta: 429 + Retry-After)
MAX_UPLOAD = 25 * 1024 * 1024                              # największe nagranie do /enroll
_waiting = 0; _wlock = threading.Lock()
# rc.6: tryb chmurowy. LAZY — model ładowany dopiero przy pierwszej pracy (odrzucone żądanie nie uruchamia modelu).
# HOOKS — miejsca, w które tryb chmurowy (app_cloud.py) wpina twardy limit wydatków i licznik zużycia.
LAZY = os.environ.get("ALTER_LAZY_MODEL") == "1"
HOOKS = {"before": lambda kind: None, "after": lambda kind, seconds: None, "info": lambda: None}
_mlock = threading.Lock()
# rc.6: ochrona przed wielokrotnym wykonaniem tego samego zadania (ponowienie po zerwanym połączeniu, podwójne kliknięcie).
# Klucz = nagłówek Idempotency-Key + skrót treści żądania. Wynik trzymany WYŁĄCZNIE w RAM (maks. 24 pozycje, 30 min).
from collections import OrderedDict
IDEM = OrderedDict(); IDEM_TTL = int(os.environ.get("ALTER_IDEM_TTL_S", "1800")); _ilock = threading.Lock(); _inflight = {}


def idem_get_or_wait(key):
    """Zwraca (wynik|None, czy_ja_licze). Gdy to samo zadanie już się liczy — czeka na jego wynik zamiast liczyć drugi raz."""
    with _ilock:
        for k in [k for k, v in IDEM.items() if time.time() - v[0] > IDEM_TTL]: IDEM.pop(k, None)
        if key in IDEM: return IDEM[key][1], False
        ev = _inflight.get(key)
        if ev is None: _inflight[key] = threading.Event(); return None, True
    ev.wait(900)
    with _ilock: return (IDEM[key][1] if key in IDEM else None), False


def idem_done(key, result):
    with _ilock:
        if result is not None:
            IDEM[key] = (time.time(), result)
            while len(IDEM) > 24: IDEM.popitem(last=False)
        ev = _inflight.pop(key, None)
    if ev: ev.set()


def ensure_model():
    """Ładuje model, jeśli jeszcze nie jest załadowany (tryb leniwy). Zwraca True, gdy model jest gotowy."""
    if state["model"] is not None: return True
    with _mlock:
        if state["model"] is None:
            try: state["model"] = load_model(); state["model_error"] = None
            except Exception as e: state["model_error"] = f"{type(e).__name__}: {e}"[:300]; return False
    refresh_latents()
    return True

def auth(authorization: str | None, alter_token: str | None = None):
    # Authorization: Bearer <token> albo X-Alter-Token (prywatny HF Space zużywa nagłówek Authorization na swój token).
    # Bez tokenu serwer odmawia (wyjątek: ALTER_ALLOW_NO_TOKEN=1 do testów lokalnych). Porównanie w stałym czasie.
    if not TOKEN:
        if os.environ.get("ALTER_ALLOW_NO_TOKEN") == "1": return
        raise HTTPException(503, "Serwer głosu nie ma ustawionego tokenu dostępu (ALTER_TOKEN) — odmawiam pracy")
    ok = bool(authorization) and hmac.compare_digest(authorization.encode(), f"Bearer {TOKEN}".encode())
    ok = ok or (bool(alter_token) and hmac.compare_digest(alter_token.encode(), TOKEN.encode()))
    if not ok: raise HTTPException(401, "Brak autoryzacji")

def cleanup_temp(max_age_s: int = 3600) -> int:
    """Usuwa pozostawione pliki tymczasowe serwera (np. po przerwanym /enroll)."""
    n = 0
    for f in glob.glob(os.path.join(tempfile.gettempdir(), "alter-voice-*")):
        try:
            if time.time() - os.path.getmtime(f) > max_age_s: os.unlink(f); n += 1
        except OSError: pass
    return n


def clean_audio(src: str, dst: str):
    """Oczyszczanie: filtr pasmowy, redukcja szumu, cisza, głośność."""
    # rc.6: dwa przebiegi zamiast jednego łańcucha — ffmpeg 6.1 potrafi zawiesić się na silenceremove→loudnorm
    # w jednym grafie (sprawdzone). Po wycięciu ciszy sprawdzamy, czy w nagraniu w ogóle jest mowa.
    mid = dst + ".mid.wav"
    try:
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", src, "-af",
                        "highpass=f=70,lowpass=f=9000,afftdn=nf=-25,"
                        "silenceremove=start_periods=1:start_silence=0.2:start_threshold=-45dB:stop_periods=-1:stop_duration=0.6:stop_threshold=-45dB",
                        "-ac", "1", "-ar", "24000", mid], check=True, stdin=subprocess.DEVNULL, timeout=180)
        if sf.info(mid).duration < 1.0:
            raise HTTPException(422, "Nagranie nie zawiera wystarczająco dużo mowy (po usunięciu ciszy < 1 s)")
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", mid, "-af", "loudnorm=I=-18:TP=-2:LRA=9", "-ac", "1", "-ar", "24000", dst],
                       check=True, stdin=subprocess.DEVNULL, timeout=180)
    finally:
        if os.path.exists(mid): os.unlink(mid)


def load_model():
    from TTS.tts.configs.xtts_config import XttsConfig
    from TTS.tts.models.xtts import Xtts
    d = MODEL_DIR
    if not d:
        from TTS.utils.manage import ModelManager
        d = ModelManager().download_model("tts_models/multilingual/multi-dataset/xtts_v2")[0]
    cfg = XttsConfig(); cfg.load_json(os.path.join(d, "config.json"))
    m = Xtts.init_from_config(cfg); m.load_checkpoint(cfg, checkpoint_dir=d, use_deepspeed=False); m.eval()
    return m


def read_manifest():
    try:
        with open(MANIFEST()) as f: return json.load(f)
    except Exception: return {"samples": []}


def write_manifest(m):
    tmp = MANIFEST() + ".tmp"
    with open(tmp, "w") as f: json.dump(m, f, ensure_ascii=False, indent=1)
    os.replace(tmp, MANIFEST())


def refresh_latents():
    wavs = sorted(glob.glob(os.path.join(VOICE_DIR, "clean_*.wav")))
    man = read_manifest(); present = {os.path.basename(w) for w in wavs}
    # manifest = lista próbek, które MUSZĄ być na dysku; brak pliku po restarcie jest zgłaszany, a nie ukrywany
    state["missing"] = [s["file"] for s in man.get("samples", []) if s["file"] not in present]
    known = {s["file"] for s in man.get("samples", [])}
    for w in wavs:  # próbki sprzed rc.3 (bez manifestu) — dopisujemy
        if os.path.basename(w) not in known:
            man.setdefault("samples", []).append({"file": os.path.basename(w), "seconds": round(sf.info(w).duration, 1), "added_at": now(), "sha256": hashlib.sha256(open(w, "rb").read()).hexdigest()})
    if os.access(VOICE_DIR, os.W_OK): write_manifest(man)
    if not wavs or state["model"] is None:
        state.update(latents=None, samples=len(wavs), seconds=round(sum(sf.info(w).duration for w in wavs), 1)); return
    with _lock:
        gpt, spk = state["model"].get_conditioning_latents(audio_path=wavs, max_ref_length=60, sound_norm_refs=True)
        state["latents"] = (gpt, spk)
    state["samples"] = len(wavs)
    state["seconds"] = round(sum(sf.info(w).duration for w in wavs), 1)


@app.on_event("startup")
def startup():
    os.makedirs(VOICE_DIR, exist_ok=True)
    state["temp_cleaned"] = cleanup_temp()
    if not LAZY:
        try: state["model"] = load_model()
        except Exception as e: state["model_error"] = f"{type(e).__name__}: {e}"[:300]
    refresh_latents()


def warnings():
    w = []
    if state["model"] is None: w.append(f"Model głosu nie jest załadowany: {state['model_error'] or 'nieznany błąd'}")
    if state["missing"]: w.append(f"Po restarcie brakuje {len(state['missing'])} próbek głosu z manifestu ({', '.join(state['missing'][:3])}) — sprawdź katalog VOICE_DIR / wolumen danych.")
    if not state["samples"]: w.append("Brak próbek głosu — klon nie zadziała, dopóki nie wyślesz nagrania (za zgodą).")
    elif state["seconds"] < 10: w.append(f"Mało materiału głosowego ({state['seconds']} s) — jakość klonu będzie słaba; zalecane 30–120 s.")
    if not os.access(VOICE_DIR, os.W_OK): w.append(f"Katalog próbek {VOICE_DIR} jest tylko do odczytu.")
    return w


@app.get("/health")
def health(authorization: str | None = Header(None), x_alter_token: str | None = Header(None)):
    auth(authorization, x_alter_token)
    return {"ok": state["latents"] is not None, "version": VERSION, "engine": ENGINE["name"], "license": ENGINE["license"], "languages": LANGS, "styles": list(STYLES),
            "model_loaded": state["model"] is not None, "model_error": state["model_error"], "samples": state["samples"], "seconds": state["seconds"],
            "missing_samples": state["missing"], "warnings": warnings(), "last_error": state["last_error"], "stats": state["stats"], "started_at": state["started_at"],
            "queue": _waiting, "max_queue": MAX_QUEUE, "commercial_use": ENGINE["commercial_use"], "license_note": ENGINE["license_note"],
            "lazy_model": LAZY, "weights": ENGINE.get("weights"), "cloud": HOOKS["info"]()}


@app.get("/diag")
def diag(authorization: str | None = Header(None), x_alter_token: str | None = Header(None)):
    auth(authorization, x_alter_token)
    du = shutil.disk_usage(VOICE_DIR)
    return {"voice_dir": VOICE_DIR, "voice_dir_writable": os.access(VOICE_DIR, os.W_OK), "disk_free_gb": round(du.free / 1e9, 1),
            "model_dir": MODEL_DIR or "pobierany automatycznie", "model_dir_exists": bool(MODEL_DIR) and os.path.isdir(MODEL_DIR),
            "device": "cuda" if torch.cuda.is_available() else "cpu", "threads": torch.get_num_threads(), "manifest": read_manifest().get("samples", []), "warnings": warnings()}


class TTSReq(BaseModel):
    text: str
    language: str = "pl"
    speed: float | None = None
    style: str = "naturalny"


# Limity znaków XTTS-v2 na jedno wywołanie (tokenizer.char_limits) — z zapasem. Dłuższy tekst dzielimy sami,
# bez spaCy (wbudowane dzielenie XTTS wymaga spaCy, którego nie instalujemy — ciężka zależność).
CHAR_LIMIT = {"en": 240, "de": 240, "fr": 260, "es": 230, "it": 200, "pt": 195, "pl": 210, "ar": 155, "zh-cn": 75, "ja": 65,
              "hu": 210, "ko": 90, "cs": 175, "ru": 170, "nl": 240, "tr": 215, "hi": 140}
_SENT = re.compile(r"(?<=[.!?…。！？])\s+|(?<=[。！？])|\n+")
_SOFT = re.compile(r"(?<=[,;:—–])\s+|(?<=[、，；])")

def split_text(text: str, lang: str) -> list[str]:
    """Zdania ≤ limitu języka; za długie zdanie → po przecinkach → po słowach (lub znakach dla zh/ja)."""
    lim = CHAR_LIMIT.get(lang, 200); out: list[str] = []; sp = "" if lang in ("zh-cn", "ja") else " "
    def push(part: str):
        part = part.strip()
        if not part: return
        if len(part) <= lim: out.append(part); return
        pieces = [x for x in _SOFT.split(part) if x.strip()]
        if len(pieces) > 1:
            cur = ""
            for x in pieces:
                if cur and len(cur) + 1 + len(x) > lim: push(cur); cur = x
                else: cur = f"{cur}{sp}{x}".strip() if cur else x
            push(cur) if len(cur) <= lim else hard(cur); return
        hard(part)
    def hard(part: str):
        if " " in part.strip():
            cur = ""
            for w in part.split():
                if cur and len(cur) + 1 + len(w) > lim: out.append(cur); cur = w
                else: cur = f"{cur} {w}" if cur else w
            if cur: out.append(cur[:lim])
        else:
            out.extend(part[i:i + lim] for i in range(0, len(part), lim))
    for sent in _SENT.split(text):
        push(sent)
    # łączenie krótkich zdań (mniej wywołań = szybciej i płynniej)
    merged: list[str] = []
    for x in out:
        if merged and len(merged[-1]) + 1 + len(x) <= lim: merged[-1] = f"{merged[-1]}{sp}{x}"
        else: merged.append(x)
    return merged


@app.post("/tts")
def tts(req: TTSReq, authorization: str | None = Header(None), x_alter_token: str | None = Header(None), idempotency_key: str | None = Header(None)):
    auth(authorization, x_alter_token)
    key = None
    if idempotency_key:
        key = idempotency_key[:120] + ":" + hashlib.sha256(json.dumps([req.text, req.language, req.style, req.speed], ensure_ascii=False).encode()).hexdigest()[:24]
        hit, mine = idem_get_or_wait(key)
        if hit is not None:   # to samo zadanie już wykonane — oddajemy wynik bez ponownego liczenia (i bez kosztu syntezy)
            body, hdrs = hit; return Response(body, media_type="audio/wav", headers={**hdrs, "X-Idempotent-Replay": "1"})
        if not mine: key = None   # poprzednie wykonanie się nie udało — liczymy normalnie
    t_hook = time.time(); result = None
    try:
        HOOKS["before"]("tts")
        r = _tts(req)
        if key: result = (r.body, {k: v for k, v in r.headers.items() if k.lower().startswith("x-")})
        return r
    finally:
        if key: idem_done(key, result)
        HOOKS["after"]("tts", time.time() - t_hook)


def _tts(req: TTSReq):
    if LAZY and state["model"] is None:
        # tanie odmowy PRZED załadowaniem modelu: brak próbek (aplikacja dośle je sama) albo nieobsługiwany język
        if not glob.glob(os.path.join(VOICE_DIR, "clean_*.wav")): raise HTTPException(409, "Brak próbek głosu — wyślij nagrania na /enroll")
        if {"zh": "zh-cn"}.get(req.language, req.language) not in LANGS: raise HTTPException(400, f"Nieobsługiwany język: {req.language}")
        ensure_model()
    if state["model"] is None:
        state["last_error"] = {"at": now(), "error": f"Model głosu nie jest załadowany: {state['model_error']}"}; raise HTTPException(503, state["last_error"]["error"])
    if state["latents"] is None:
        msg = "Brak próbek głosu — wyślij nagrania na /enroll" if not state["missing"] else f"Brak próbek po restarcie ({len(state['missing'])} brakujących plików)"
        state["last_error"] = {"at": now(), "error": msg}; raise HTTPException(409, msg)
    lang = {"zh": "zh-cn"}.get(req.language, req.language)
    if lang not in LANGS: raise HTTPException(400, f"Nieobsługiwany język: {req.language}")
    st = STYLES.get(req.style, STYLES["naturalny"]); speed = max(0.7, min(1.4, req.speed or st["speed"]))
    global _waiting
    with _wlock:
        if _waiting >= MAX_QUEUE:
            raise HTTPException(429, f"Serwer głosu zajęty ({_waiting} w kolejce) — spróbuj za chwilę", headers={"Retry-After": "20"})
        _waiting += 1
    try:
        return _synth(req, lang, st, speed)
    finally:
        with _wlock: _waiting -= 1


def _synth(req, lang, st, speed):
    text = req.text.strip()[:1200]
    t0 = time.time()
    try:
        with _lock:
            gpt, spk = state["latents"]
            parts = split_text(text, lang); pause = np.zeros(int(24000 * 0.14), dtype=np.float32); chunks = []
            for i, part in enumerate(parts):
                o = state["model"].inference(part, lang, gpt, spk, temperature=st["temperature"], speed=speed, enable_text_splitting=False)
                w = np.asarray(o["wav"], dtype=np.float32)
                f = min(240, len(w) // 4)
                if f: w[:f] *= np.linspace(0, 1, f, dtype=np.float32); w[-f:] *= np.linspace(1, 0, f, dtype=np.float32)
                chunks.append(w)
                if i < len(parts) - 1: chunks.append(pause)
    except Exception as e:
        state["last_error"] = {"at": now(), "error": f"{type(e).__name__}: {e}"[:300], "language": lang}; raise HTTPException(500, state["last_error"]["error"])
    wav = np.concatenate(chunks) if chunks else np.zeros(1, dtype=np.float32); ms = int((time.time() - t0) * 1000)
    secs = len(wav) / 24000; rms = float(np.sqrt(np.mean(wav ** 2))) if len(wav) else 0.0; peak = float(np.max(np.abs(wav))) if len(wav) else 0.0
    clip = float(np.mean(np.abs(wav) > 0.99)) if len(wav) else 0.0
    s = state["stats"].setdefault(lang, {"count": 0, "avg_ms": 0, "last_ms": 0, "last_ok_at": None})
    s["avg_ms"] = int((s["avg_ms"] * s["count"] + ms) / (s["count"] + 1)); s["count"] += 1; s["last_ms"] = ms; s["last_ok_at"] = now()
    buf = io.BytesIO(); sf.write(buf, wav, 24000, format="WAV")
    return Response(buf.getvalue(), media_type="audio/wav", headers={"X-Synth-Ms": str(ms), "X-Audio-Seconds": f"{secs:.2f}", "X-Audio-Rms": f"{rms:.4f}", "X-Audio-Peak": f"{peak:.3f}", "X-Audio-Clipping": f"{clip:.4f}", "X-Voice-Style": req.style, "X-Text-Parts": str(len(parts))})


class AacReq(BaseModel):
    wav_b64: str
    bitrate_k: int = 96


@app.post("/encode/aac")
def encode_aac(req: AacReq, authorization: str | None = Header(None), x_alter_token: str | None = Header(None)):
    """rc.6: WAV → AAC-LC (ADTS, 48 kHz, mono) — dla filmów MP4 H.264 + AAC odtwarzanych wszędzie (iPhone, Outlook).
    Telefon bez sprzętowego kodera AAC wysyła tu gotowy dźwięk; serwer niczego nie zapisuje (potok w pamięci)."""
    auth(authorization, x_alter_token)
    import base64
    try: wav = base64.b64decode(req.wav_b64, validate=True)
    except Exception: raise HTTPException(400, "Nieprawidłowe dane audio (base64)")
    if len(wav) > MAX_UPLOAD: raise HTTPException(413, "Nagranie za duże (maks. 25 MB)")
    br = max(48, min(192, req.bitrate_k))
    r = subprocess.run(["ffmpeg", "-v", "error", "-i", "pipe:0", "-vn", "-ac", "1", "-ar", "48000", "-c:a", "aac", "-b:a", f"{br}k", "-f", "adts", "pipe:1"],
                       input=wav, capture_output=True, timeout=180)
    if r.returncode != 0 or not r.stdout: raise HTTPException(422, "Nie udało się zakodować dźwięku do AAC")
    return Response(r.stdout, media_type="audio/aac", headers={"X-Aac-Bitrate": f"{br}k"})


@app.post("/enroll")
async def enroll(file: UploadFile = File(...), consent: str = "", authorization: str | None = Header(None), x_alter_token: str | None = Header(None)):
    auth(authorization, x_alter_token)
    if consent != "tak": raise HTTPException(400, "Brak zgody właściciela na użycie nagrania do klonu głosu (consent=tak)")
    HOOKS["before"]("enroll")
    t_hook = time.time()
    try:
        return await _enroll(file)
    finally:
        HOOKS["after"]("enroll", time.time() - t_hook)


async def _enroll(file: UploadFile):
    data = await file.read(MAX_UPLOAD + 1)
    if len(data) > MAX_UPLOAD: raise HTTPException(413, "Nagranie za duże (maks. 25 MB)")
    with tempfile.NamedTemporaryFile(prefix="alter-voice-", suffix=os.path.splitext(file.filename or "a.wav")[1] or ".bin", delete=False) as tmp:
        tmp.write(data); src = tmp.name
    names = sorted(glob.glob(os.path.join(VOICE_DIR, "clean_*.wav")))
    n = (int(os.path.basename(names[-1])[6:10]) + 1) if names else 0
    dst = os.path.join(VOICE_DIR, f"clean_{n:04d}.wav")
    try: clean_audio(src, dst)
    finally: os.unlink(src)
    dur = sf.info(dst).duration
    man = read_manifest(); man.setdefault("samples", []).append({"file": os.path.basename(dst), "seconds": round(dur, 1), "added_at": now(), "sha256": hashlib.sha256(open(dst, "rb").read()).hexdigest()}); write_manifest(man)
    if LAZY and state["model"] is None: ensure_model()   # wczytuje model i od razu liczy wzorzec głosu z nowej próbki
    else: refresh_latents()
    return {"ok": True, "added_seconds": round(dur, 1), "samples": state["samples"], "seconds": state["seconds"]}


@app.delete("/voice")
def delete_all(confirm: str = "", authorization: str | None = Header(None), x_alter_token: str | None = Header(None)):
    """Usunięcie WSZYSTKICH próbek głosu na żądanie właściciela (confirm=USUN). Nieodwracalne."""
    auth(authorization, x_alter_token)
    if confirm != "USUN": raise HTTPException(400, "Potwierdź usunięcie: confirm=USUN")
    n = 0
    for w in glob.glob(os.path.join(VOICE_DIR, "clean_*.wav")): os.unlink(w); n += 1
    write_manifest({"samples": [], "deleted_at": now(), "deleted": n})
    state.update(latents=None, samples=0, seconds=0.0, missing=[])
    return {"ok": True, "deleted": n}


@app.delete("/voice/{name}")
def delete_one(name: str, authorization: str | None = Header(None), x_alter_token: str | None = Header(None)):
    auth(authorization, x_alter_token)
    if not (name.startswith("clean_") and name.endswith(".wav") and "/" not in name): raise HTTPException(400, "Nieprawidłowa nazwa próbki")
    p = os.path.join(VOICE_DIR, name)
    if os.path.exists(p): os.unlink(p)
    man = read_manifest(); man["samples"] = [s for s in man.get("samples", []) if s["file"] != name]; write_manifest(man)
    refresh_latents()
    return {"ok": True, "samples": state["samples"]}
