"""ALTER — wyłącznik awaryjny kosztów (Cloud Run functions, wyzwalany wiadomością budżetu z Pub/Sub).

Budżet Google sam niczego nie zatrzymuje — tylko wysyła powiadomienia. Ta funkcja zamienia powiadomienie w działanie:
  • koszt ≥ STOP_FRACTION × budżet  → serwer głosu wyłączony (skalowanie ręczne, 0 instancji) — nie przyjmie żadnego żądania;
  • koszt ≥ BILLING_OFF_FRACTION × budżet (domyślnie WYŁĄCZONE, decyzja właściciela) → odłączenie rozliczeń całego projektu.
Ponowne włączenie serwera: tylko świadomie — z panelu „Infrastruktura” w ALTER (PIN) albo poleceniem z instrukcji.
Funkcja działa na prawach osobnego konta usługi z uprawnieniem wyłącznie do tej jednej usługi Cloud Run.
"""
import base64, json, os

PROJECT = os.environ.get("ALTER_PROJECT", "")
REGION = os.environ.get("ALTER_REGION", "europe-central2")
SERVICE = os.environ.get("ALTER_SERVICE", "alter-voice")
STOP_FRACTION = float(os.environ.get("STOP_FRACTION", "1.0"))
BILLING_OFF_FRACTION = float(os.environ.get("BILLING_OFF_FRACTION", "0"))   # 0 = nie odłączaj rozliczeń


def decide(msg: dict) -> list[str]:
    """Czyste reguły (testowalne bez Google): co zrobić dla danej wiadomości budżetu."""
    cost = float(msg.get("costAmount", 0) or 0)
    budget = float(msg.get("budgetAmount", 0) or 0)
    if budget <= 0: return []
    acts = []
    if cost >= STOP_FRACTION * budget: acts.append("stop_service")
    if BILLING_OFF_FRACTION > 0 and cost >= BILLING_OFF_FRACTION * budget: acts.append("disable_billing")
    return acts


def _session():
    import google.auth
    from google.auth.transport.requests import AuthorizedSession
    creds, _ = google.auth.default(scopes=["https://www.googleapis.com/auth/cloud-platform"])
    return AuthorizedSession(creds)


SVC = lambda: f"https://run.googleapis.com/v2/projects/{PROJECT}/locations/{REGION}/services/{SERVICE}"


def stop_service(s) -> dict:
    # 1) skalowanie ręczne = 0 instancji (usługa wyłączona); 2) gdyby API odmówiło — ruch tylko wewnętrzny (z internetu nic nie dojdzie)
    r = s.patch(SVC() + "?update_mask=launchStage,scaling.scalingMode,scaling.manualInstanceCount",
                json={"launchStage": "BETA", "scaling": {"scalingMode": "MANUAL", "manualInstanceCount": 0}}, timeout=30)
    out = {"action": "stop_service", "status": r.status_code, "body": r.text[:300]}
    if r.status_code >= 400:
        r2 = s.patch(SVC() + "?update_mask=ingress", json={"ingress": "INGRESS_TRAFFIC_INTERNAL_ONLY"}, timeout=30)
        out["fallback_ingress_internal"] = r2.status_code
    return out


def disable_billing(s) -> dict:
    r = s.put(f"https://cloudbilling.googleapis.com/v1/projects/{PROJECT}/billingInfo", json={"billingAccountName": ""}, timeout=30)
    return {"action": "disable_billing", "status": r.status_code, "body": r.text[:300]}


def handle(msg: dict, session=None) -> list[dict]:
    acts = decide(msg)
    if not acts: return []
    s = session or _session()
    out = []
    for a in acts:
        out.append(stop_service(s) if a == "stop_service" else disable_billing(s))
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
