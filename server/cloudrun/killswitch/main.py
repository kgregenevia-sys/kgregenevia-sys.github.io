"""ALTER — wyłącznik awaryjny kosztów (Cloud Run functions, wyzwalany wiadomością budżetu z Pub/Sub).

Budżet Google sam niczego nie zatrzymuje — tylko wysyła powiadomienia. Ta funkcja zamienia powiadomienie w działanie:
  • koszt ≥ STOP_FRACTION × budżet  → serwer głosu wyłączony (skalowanie ręczne, 0 instancji) — nie przyjmie żadnego żądania;
  • rozliczeń projektu NIE odłączamy (decyzja Stwórcy 11.12.2026) — zatrzymywany jest wyłącznie serwer głosu.
Idempotencja: Pub/Sub dostarcza wiadomości budżetu wielokrotnie — gdy serwer jest już zatrzymany, funkcja nic nie zmienia.
Opóźnienia danych rozliczeniowych: twardy limit 8 USD działa w samym serwerze na bieżąco; budżet 10 USD to zapas 2 USD na opóźnienie.
Ponowne włączenie serwera: tylko świadomie — z panelu „Infrastruktura” w ALTER (PIN) albo poleceniem z instrukcji.
Funkcja działa na prawach osobnego konta usługi z uprawnieniem wyłącznie do tej jednej usługi Cloud Run.
"""
import base64, json, os

PROJECT = os.environ.get("ALTER_PROJECT", "")
REGION = os.environ.get("ALTER_REGION", "europe-central2")
SERVICE = os.environ.get("ALTER_SERVICE", "alter-voice")
STOP_FRACTION = float(os.environ.get("STOP_FRACTION", "1.0"))


def decide(msg: dict) -> list[str]:
    """Czyste reguły (testowalne bez Google): co zrobić dla danej wiadomości budżetu."""
    cost = float(msg.get("costAmount", 0) or 0)
    budget = float(msg.get("budgetAmount", 0) or 0)
    if budget <= 0: return []
    acts = []
    if cost >= STOP_FRACTION * budget: acts.append("stop_service")
    return acts


def _session():
    import google.auth
    from google.auth.transport.requests import AuthorizedSession
    creds, _ = google.auth.default(scopes=["https://www.googleapis.com/auth/cloud-platform"])
    return AuthorizedSession(creds)


SVC = lambda: f"https://run.googleapis.com/v2/projects/{PROJECT}/locations/{REGION}/services/{SERVICE}"


def already_stopped(s) -> bool:
    try:
        r = s.get(SVC(), timeout=30); d = r.json() if r.status_code == 200 else {}
        sc = d.get("scaling") or {}
        return (sc.get("scalingMode") == "MANUAL" and int(sc.get("manualInstanceCount") or 0) == 0) or d.get("ingress") == "INGRESS_TRAFFIC_INTERNAL_ONLY"
    except Exception:
        return False


def stop_service(s) -> dict:
    if already_stopped(s): return {"action": "stop_service", "status": "już zatrzymany", "body": ""}
    # 1) skalowanie ręczne = 0 instancji (usługa wyłączona); 2) gdyby API odmówiło — ruch tylko wewnętrzny (z internetu nic nie dojdzie)
    r = s.patch(SVC() + "?update_mask=launchStage,scaling.scalingMode,scaling.manualInstanceCount",
                json={"launchStage": "BETA", "scaling": {"scalingMode": "MANUAL", "manualInstanceCount": 0}}, timeout=30)
    out = {"action": "stop_service", "status": r.status_code, "body": r.text[:300]}
    if r.status_code >= 400:
        r2 = s.patch(SVC() + "?update_mask=ingress", json={"ingress": "INGRESS_TRAFFIC_INTERNAL_ONLY"}, timeout=30)
        out["fallback_ingress_internal"] = r2.status_code
    return out


def handle(msg: dict, session=None) -> list[dict]:
    acts = decide(msg)
    if not acts: return []
    s = session or _session()
    out = []
    for a in acts:
        out.append(stop_service(s))
    print(json.dumps({"alter_killswitch": out, "cost": msg.get("costAmount"), "budget": msg.get("budgetAmount"), "currency": msg.get("currencyCode")}))
    return out


try:
    import functions_framework

    @functions_framework.cloud_event
    def on_budget(cloud_event):
        data = cloud_event.data["message"]["data"]
        handle(json.loads(base64.b64decode(data).decode("utf-8")))
except ImportError:   # testy lokalne bez functions_framework
    pass
