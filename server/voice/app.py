"""ALTER Voice Server — klon głosu właściciela (XTTS-v2, 17 języków), bez płatnych usług.

Uruchomienie: własny serwer/VPS albo PRYWATNY Hugging Face Space (CPU, darmowy).
Bezpieczeństwo: każde żądanie wymaga tokenu (ALTER_TOKEN). Próbki głosu leżą tylko na tym serwerze (VOICE_DIR).
Licencja modelu XTTS-v2: Coqui Public Model License — użytek NIEKOMERCYJNY. Do komercjalizacji: zamiana silnika
na licencję komercyjną (np. OpenVoice V2 — MIT) bez zmian w aplikacji (ten sam interfejs /tts).
"""
import io, os, glob, json, subprocess, tempfile, time, threading
os.environ.setdefault("COQUI_TOS_AGREED", "1")
import numpy as np, soundfile as sf, torch
from fastapi import FastAPI, Header, HTTPException, UploadFile, File
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import Response
from pydantic import BaseModel

TOKEN = os.environ.get("ALTER_TOKEN", "")
VOICE_DIR = os.environ.get("VOICE_DIR", "/data/voice")
MODEL_DIR = os.environ.get("XTTS_DIR", "")
LANGS = ["pl", "en", "de", "fr", "es", "it", "pt", "nl", "cs", "tr", "ru", "ar", "zh-cn", "ja", "ko", "hu", "hi"]
torch.set_num_threads(max(1, os.cpu_count() or 1))

app = FastAPI(title="ALTER Voice Server")
app.add_middleware(CORSMiddleware, allow_origins=["*"], allow_methods=["*"], allow_headers=["*"])
_lock = threading.Lock()
state = {"model": None, "latents": None, "samples": 0, "seconds": 0.0}


def auth(authorization: str | None, alter_token: str | None = None):
    # Authorization: Bearer <token> albo X-Alter-Token (prywatny HF Space zużywa nagłówek Authorization na swój token)
    if TOKEN and authorization != f"Bearer {TOKEN}" and alter_token != TOKEN:
        raise HTTPException(401, "Brak autoryzacji")


def clean_audio(src: str, dst: str):
    """Oczyszczanie: filtr pasmowy, redukcja szumu, cisza, głośność."""
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", src, "-af",
                    "highpass=f=70,lowpass=f=9000,afftdn=nf=-25,"
                    "silenceremove=start_periods=1:start_silence=0.2:start_threshold=-45dB:stop_periods=-1:stop_duration=0.6:stop_threshold=-45dB,"
                    "loudnorm=I=-18:TP=-2:LRA=9", "-ac", "1", "-ar", "24000", dst], check=True)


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


def refresh_latents():
    wavs = sorted(glob.glob(os.path.join(VOICE_DIR, "clean_*.wav")))
    if not wavs:
        state.update(latents=None, samples=0, seconds=0.0); return
    with _lock:
        gpt, spk = state["model"].get_conditioning_latents(audio_path=wavs, max_ref_length=60, sound_norm_refs=True)
        state["latents"] = (gpt, spk)
    state["samples"] = len(wavs)
    state["seconds"] = round(sum(sf.info(w).duration for w in wavs), 1)


@app.on_event("startup")
def startup():
    os.makedirs(VOICE_DIR, exist_ok=True)
    state["model"] = load_model()
    refresh_latents()


@app.get("/health")
def health(authorization: str | None = Header(None), x_alter_token: str | None = Header(None)):
    auth(authorization, x_alter_token)
    return {"ok": state["latents"] is not None, "engine": "xtts-v2", "license": "CPML (niekomercyjna)", "languages": LANGS,
            "samples": state["samples"], "seconds": state["seconds"]}


class TTSReq(BaseModel):
    text: str
    language: str = "pl"
    speed: float = 1.0


@app.post("/tts")
def tts(req: TTSReq, authorization: str | None = Header(None), x_alter_token: str | None = Header(None)):
    auth(authorization, x_alter_token)
    if state["latents"] is None: raise HTTPException(409, "Brak próbek głosu — wyślij nagrania na /enroll")
    lang = {"zh": "zh-cn"}.get(req.language, req.language)
    if lang not in LANGS: raise HTTPException(400, f"Nieobsługiwany język: {req.language}")
    text = req.text.strip()[:1200]
    t0 = time.time()
    with _lock:
        gpt, spk = state["latents"]
        out = state["model"].inference(text, lang, gpt, spk, temperature=0.65, speed=req.speed, enable_text_splitting=True)
    wav = np.asarray(out["wav"], dtype=np.float32)
    buf = io.BytesIO(); sf.write(buf, wav, 24000, format="WAV")
    return Response(buf.getvalue(), media_type="audio/wav", headers={"X-Synth-Ms": str(int((time.time() - t0) * 1000))})


@app.post("/enroll")
async def enroll(file: UploadFile = File(...), consent: str = "", authorization: str | None = Header(None), x_alter_token: str | None = Header(None)):
    """Dodaje nagranie do profilu głosu — tylko z wyraźną zgodą właściciela (consent=tak)."""
    auth(authorization, x_alter_token)
    if consent != "tak": raise HTTPException(400, "Wymagana zgoda właściciela (consent=tak)")
    with tempfile.NamedTemporaryFile(suffix=os.path.splitext(file.filename or "a.wav")[1] or ".bin", delete=False) as tmp:
        tmp.write(await file.read()); raw = tmp.name
    n = len(glob.glob(os.path.join(VOICE_DIR, "clean_*.wav")))
    dst = os.path.join(VOICE_DIR, f"clean_{n:04d}.wav")
    clean_audio(raw, dst); os.unlink(raw)
    dur = sf.info(dst).duration
    if dur < 2.0:
        os.unlink(dst); raise HTTPException(422, "Nagranie po oczyszczeniu krótsze niż 2 s")
    refresh_latents()
    return {"ok": True, "added_seconds": round(dur, 1), "samples": state["samples"], "seconds": state["seconds"]}
