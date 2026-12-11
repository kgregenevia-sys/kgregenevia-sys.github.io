"""ALTER Voice Server — tryb chmurowy (Google Cloud Run albo dowolny kontener bez trwałego dysku).

Zasady (rc.6):
1. Próbki głosu i wzorzec głosu wyłącznie w pamięci instancji (katalog w /tmp, który na Cloud Run jest w RAM).
   Nigdy w obrazie kontenera, nigdy w buckecie, nigdy w logach. Usuwane: na żądanie (POST /cloud/purge),
   po bezczynności (ALTER_PURGE_IDLE_S) i przy zamykaniu instancji (SIGTERM). Aplikacja dosyła je sama, gdy trzeba.
2. Model ładowany leniwie (ALTER_LAZY_MODEL=1): odrzucone żądanie (zły token, limit, brak próbek) nie zużywa mocy.
3. Twardy limit wydatków liczony na bieżąco: każda sekunda pracy instancji (start + żądania) jest doliczana do
   miesięcznego licznika w Cloud Storage (zapis warunkowy — dwie instancje nie nadpiszą sobie wyniku).
   Po przekroczeniu ALTER_LIMIT_USD serwer odpowiada 402 ZANIM uruchomi model. To nie jest powiadomienie — to blokada.
4. Stawki liczone ostrożnie (region Tier 2, bez odliczania darmowego limitu Google) — licznik zawyża, nie zaniża.
"""
import os, time, json, glob, shutil, signal, datetime, threading

EPHEMERAL = os.environ.get("ALTER_EPHEMERAL", "1") == "1"
if EPHEMERAL:
    os.environ["VOICE_DIR"] = os.environ.get("ALTER_TMP_VOICE_DIR", "/tmp/alter-voice")
os.environ.setdefault("ALTER_LAZY_MODEL", "1")

from fastapi import Header, HTTPException  # noqa: E402
import app_chatterbox as cbx  # noqa: E402  (podmienia silnik na Chatterbox, licencja MIT)

base = cbx.base
app = base.app
T_PROCESS = time.time()

# ---- stawki (USD) — Cloud Run, rozliczanie za czas obsługi żądań; Tier 2 (Warszawa) liczone z zapasem ----
VCPU = float(os.environ.get("ALTER_VCPU", "4"))
MEM_GIB = float(os.environ.get("ALTER_MEM_GIB", "8"))
CPU_RATE = float(os.environ.get("ALTER_CPU_USD_S", "0.0000336"))
MEM_RATE = float(os.environ.get("ALTER_MEM_USD_S", "0.0000035"))
RATE = VCPU * CPU_RATE + MEM_GIB * MEM_RATE                     # USD za sekundę pracy instancji
LIMIT_USD = float(os.environ.get("ALTER_LIMIT_USD", "8"))      # limit mocy obliczeniowej / miesiąc (reszta budżetu: koszty stałe)
PURGE_IDLE_S = int(os.environ.get("ALTER_PURGE_IDLE_S", "900"))
BUCKET = os.environ.get("ALTER_METER_BUCKET", "")
REGION = os.environ.get("ALTER_REGION", "")


def month_key(t: float | None = None) -> str:
    d = datetime.datetime.fromtimestamp(t or time.time(), datetime.timezone.utc)
    return f"meter/{d:%Y-%m}.json"


class GcsStore:
    """Licznik w Cloud Storage: odczyt z numerem generacji, zapis tylko gdy nikt go w międzyczasie nie zmienił."""
    durable = True

    def __init__(self, bucket: str):
        from google.cloud import storage
        self.b = storage.Client().bucket(bucket)

    def get(self, key):
        blob = self.b.get_blob(key)
        if blob is None: return {}, 0
        return json.loads(blob.download_as_text()), blob.generation

    def put(self, key, data, generation):
        from google.api_core.exceptions import PreconditionFailed
        try:
            self.b.blob(key).upload_from_string(json.dumps(data), content_type="application/json", if_generation_match=generation)
            return True
        except PreconditionFailed:
            return False


class MemStore:
    """Licznik w pamięci — TYLKO do testów i serwera lokalnego. Nie jest twardym limitem (ginie przy restarcie)."""
    durable = False

    def __init__(self):
        self.d = {}; self.l = threading.Lock()

    def get(self, key):
        with self.l:
            v = self.d.get(key); return (dict(v[0]), v[1]) if v else ({}, 0)

    def put(self, key, data, generation):
        with self.l:
            cur = self.d.get(key, (None, 0))[1]
            if cur != generation: return False
            self.d[key] = (dict(data), cur + 1); return True


class Meter:
    def __init__(self, store, rate: float, limit_usd: float):
        self.s, self.rate, self.limit = store, rate, limit_usd
        self.last_error = None

    def read(self):
        data, _ = self.s.get(month_key()); return data

    def usd(self, data=None):
        data = self.read() if data is None else data
        return round(data.get("seconds", 0.0) * self.rate, 4)

    def add(self, seconds: float, kind: str, rejected: bool = False):
        key = month_key()
        for _ in range(8):
            data, gen = self.s.get(key)
            data["seconds"] = round(data.get("seconds", 0.0) + max(0.0, seconds), 2)
            data["requests"] = data.get("requests", 0) + (0 if rejected else 1)
            data["rejected"] = data.get("rejected", 0) + (1 if rejected else 0)
            data.setdefault("by_kind", {})[kind] = round(data.get("by_kind", {}).get(kind, 0.0) + max(0.0, seconds), 2)
            data.update(rate_usd_s=self.rate, limit_usd=self.limit, usd_est=round(data["seconds"] * self.rate, 4), updated_at=datetime.datetime.now(datetime.timezone.utc).isoformat())
            if self.s.put(key, data, gen): return data
            time.sleep(0.05)
        raise RuntimeError("Licznik zużycia: nie udało się zapisać po 8 próbach")

    def check(self):
        """Rzuca 402, gdy miesięczny limit jest wyczerpany. Gdy licznika nie da się odczytać — odmowa (bezpieczniej)."""
        try: data = self.read()
        except Exception as e:
            self.last_error = f"{type(e).__name__}: {e}"[:200]
            raise HTTPException(503, "Licznik wydatków niedostępny — odmawiam pracy, żeby nie przekroczyć limitu")
        if self.usd(data) >= self.limit:
            raise HTTPException(402, f"Miesięczny limit wydatków serwera głosu ({self.limit:.2f} USD) został osiągnięty — serwer wstrzymał pracę do początku następnego miesiąca albo do zmiany limitu przez właściciela")
        return data


def make_store():
    if BUCKET:
        return GcsStore(BUCKET)
    return MemStore()


meter = Meter(make_store(), RATE, LIMIT_USD)
cloud = {"first_request_done": False, "last_activity": time.time(), "purged": 0, "last_purge": None, "startup_s": None}


def purge(reason: str) -> int:
    """Usuwa WSZYSTKIE próbki i wzorzec głosu z pamięci instancji."""
    n = 0
    for f in glob.glob(os.path.join(base.VOICE_DIR, "*")):
        try:
            if os.path.isdir(f): shutil.rmtree(f)
            else: os.unlink(f)
            n += 1
        except FileNotFoundError: pass
    for f in glob.glob(os.path.join("/tmp", "alter-voice-*")):
        try: os.unlink(f)
        except (FileNotFoundError, IsADirectoryError): pass
    base.state.update(latents=None, samples=0, seconds=0.0, missing=[])
    with base._ilock: base.IDEM.clear()   # gotowe nagrania z pamięci podręcznej też znikają
    m = base.state.get("model")
    if m is not None and hasattr(m, "ref"): m.ref = None
    if m is not None and hasattr(m, "m"): m.m.conds = None   # wzorzec głosu (Chatterbox) również z pamięci
    cloud.update(purged=cloud["purged"] + n, last_purge={"at": datetime.datetime.now(datetime.timezone.utc).isoformat(), "reason": reason, "files": n})
    return n


def before(kind: str):
    if EPHEMERAL and time.time() - cloud["last_activity"] > PURGE_IDLE_S and base.state["samples"]:
        purge("bezczynność")
    try:
        meter.check()
    except HTTPException:
        try: meter.add(0.0, kind, rejected=True)
        except Exception: pass
        raise


def account(kind: str, seconds: float):
    """Dolicza czas pracy instancji do licznika. Każde żądanie (także /health) — Google rozlicza każdą sekundę obsługi."""
    extra = 0.0
    if not cloud["first_request_done"]:
        # pierwsze żądanie w instancji: doliczamy też czas startu kontenera (Google go rozlicza)
        cloud["first_request_done"] = True; cloud["startup_s"] = round(max(0.0, time.time() - seconds - T_PROCESS), 1); extra = cloud["startup_s"]
    cloud["last_activity"] = time.time()
    try: meter.add(seconds + extra, kind)
    except Exception as e: meter.last_error = f"{type(e).__name__}: {e}"[:200]


@app.middleware("http")
async def _meter_mw(request, call_next):
    t0 = time.time()
    try:
        return await call_next(request)
    finally:
        account(request.url.path.strip("/").split("/")[0] or "root", time.time() - t0)


def info():
    try: data = meter.read(); usd = meter.usd(data); err = None
    except Exception as e: data, usd, err = {}, None, f"{type(e).__name__}: {e}"[:200]
    return {"mode": "chmura", "ephemeral_samples": EPHEMERAL, "voice_dir_in_memory": EPHEMERAL, "purge_idle_s": PURGE_IDLE_S,
            "meter": {"durable": getattr(meter.s, "durable", False), "month": month_key()[6:13], "seconds": data.get("seconds", 0.0), "usd_est": usd,
                      "limit_usd": LIMIT_USD, "requests": data.get("requests", 0), "rejected": data.get("rejected", 0), "rate_usd_s": RATE, "error": err or meter.last_error},
            "instance": {"uptime_s": round(time.time() - T_PROCESS), "startup_s": cloud["startup_s"], "vcpu": VCPU, "mem_gib": MEM_GIB, "region": REGION},
            "purged_files": cloud["purged"], "last_purge": cloud["last_purge"]}


base.HOOKS.update(before=before, info=info)


@app.post("/cloud/purge")
def cloud_purge(authorization: str | None = Header(None), x_alter_token: str | None = Header(None)):
    """Natychmiastowe usunięcie próbek i wzorca głosu z pamięci serwera (np. przed STOP)."""
    base.auth(authorization, x_alter_token)
    return {"ok": True, "deleted": purge("na żądanie właściciela")}


@app.get("/cloud")
def cloud_status(authorization: str | None = Header(None), x_alter_token: str | None = Header(None)):
    base.auth(authorization, x_alter_token)
    return info()


@app.on_event("shutdown")
def _shutdown():
    if EPHEMERAL: purge("zamknięcie instancji")


def _sigterm(signum, frame):  # Cloud Run: SIGTERM ~10 s przed wyłączeniem
    if EPHEMERAL: purge("SIGTERM")
    raise SystemExit(0)


try: signal.signal(signal.SIGTERM, _sigterm)
except ValueError: pass   # nie w głównym wątku (np. testy)
