"""ALTER Voice Server — silnik Chatterbox Multilingual (Resemble AI, licencja MIT: użycie komercyjne dozwolone).
Ten sam interfejs co app.py (/health, /diag, /tts, /enroll, DELETE /voice), te same zabezpieczenia (token, kolejka, limity),
to samo dzielenie tekstu i ten sam katalog próbek. Podmieniany jest wyłącznie silnik syntezy.
Uruchomienie: uvicorn app_chatterbox:app --host 0.0.0.0 --port 7860   (osobne środowisko: venv-chatterbox, torch 2.6)
Chmura (Cloud Run itp.): uvicorn app_cloud:app — próbki tylko w pamięci, leniwy model, twardy limit wydatków.
Uwaga: każde nagranie Chatterbox zawiera niesłyszalny znak wodny PerTh — zgodne z zasadą oznaczania treści AI."""
import os, glob
import numpy as np, soundfile as sf
import app as base

CBX_LANGS = ["pl", "en", "de", "fr", "es", "it", "pt", "nl", "tr", "ru", "ar", "zh-cn", "ja", "ko", "hi", "da", "el", "fi", "he", "ms", "no", "sv", "sw"]
REF_SECONDS = 12.0


class ChatterboxAdapter:
    """Udaje interfejs XTTS używany przez app.py: get_conditioning_latents(...) i inference(...)."""
    def __init__(self):
        from chatterbox.mtl_tts import ChatterboxMultilingualTTS as M
        # rc.6: wybór wag T3 — "v3" (Chatterbox Multilingual V3, zalecany przez Resemble AI) albo "v2" (poprzedni).
        # ALTER_CBX_DIR = katalog z wagami wbudowanymi w obraz (chmura: bez pobierania przy starcie).
        t3 = os.environ.get("ALTER_CBX_T3", "v3"); d = os.environ.get("ALTER_CBX_DIR", "")
        try:
            self.m = M.from_local(d, "cpu", t3_model=t3) if d else M.from_pretrained(device="cpu", t3_model=t3)
        except TypeError:   # starsza biblioteka (pip 0.1.7) zna tylko V2
            if t3 != "v2": raise RuntimeError("Zainstalowana biblioteka chatterbox nie obsługuje wag V3 — zainstaluj wersję z repozytorium (commit z requirements-cloud.txt) albo ustaw ALTER_CBX_T3=v2")
            self.m = M.from_local(d, "cpu") if d else M.from_pretrained(device="cpu")
        base.ENGINE["weights"] = f"t3_mtl23ls_{t3}"
        self.sr = self.m.sr
        self.ref = None

    def get_conditioning_latents(self, audio_path, **_):
        # referencja: najdłuższe próbki sklejone do ~12 s (Chatterbox używa krótkiego wzorca głosu)
        parts, total = [], 0.0
        for w in sorted(audio_path, key=lambda p: -sf.info(p).duration):
            x, sr = sf.read(w, dtype="float32", always_2d=False)
            if x.ndim > 1: x = x.mean(axis=1)
            if sr != self.sr:
                import librosa; x = librosa.resample(x, orig_sr=sr, target_sr=self.sr)
            take = x[: int((REF_SECONDS - total) * self.sr)]; parts.append(take); total += len(take) / self.sr
            if total >= REF_SECONDS - 0.1: break
        ref = os.path.join(base.VOICE_DIR, "_ref_chatterbox.wav")
        sf.write(ref, np.concatenate(parts), self.sr)
        self.m.prepare_conditionals(ref, exaggeration=0.5); self.ref = ref
        return ("chatterbox", None)

    def inference(self, text, lang, gpt=None, spk=None, temperature=0.65, speed=1.0, enable_text_splitting=False, **_):
        lid = {"zh-cn": "zh"}.get(lang, lang)
        exag = float(min(0.7, max(0.3, temperature - 0.15)))   # styl: spokojny ↔ dynamiczny
        self.m.conds.t3.emotion_adv = exag * __import__("torch").ones(1, 1, 1)
        wav = self.m.generate(text, language_id=lid, exaggeration=exag, cfg_weight=0.5, temperature=0.8).squeeze(0).numpy().astype(np.float32)
        if self.sr != 24000:
            import librosa; wav = librosa.resample(wav, orig_sr=self.sr, target_sr=24000)
        if abs(speed - 1.0) > 0.02:
            import librosa; wav = librosa.effects.time_stretch(wav, rate=float(speed))
        return {"wav": wav}


base.ENGINE.update(name="chatterbox-multilingual", license="MIT", commercial_use=True,
                   license_note="Chatterbox Multilingual (Resemble AI): licencja MIT — użycie komercyjne dozwolone. Każde nagranie zawiera niesłyszalny znak wodny PerTh.")
base.LANGS[:] = CBX_LANGS
base.load_model = lambda: ChatterboxAdapter()
app = base.app
