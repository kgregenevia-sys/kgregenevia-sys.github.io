# Test reguł wyłącznika kosztów (bez Google). Uruchom: python3 server/cloudrun/tests/test_killswitch.py
import os, sys, importlib
sys.path.insert(0, os.path.join(os.path.dirname(__file__), "..", "killswitch"))
os.environ.update(ALTER_PROJECT="alter-test-project", ALTER_REGION="europe-central2", ALTER_SERVICE="alter-voice", STOP_FRACTION="1.0")
import main as K  # noqa: E402

ok = 0
def check(name, cond):
    global ok
    assert cond, name; ok += 1; print("  ✓", name)


check("K1 poniżej budżetu: nic", K.decide({"costAmount": 9.99, "budgetAmount": 10}) == [])
check("K2 budżet osiągnięty: wyłączenie serwera głosu", K.decide({"costAmount": 10.0, "budgetAmount": 10}) == ["stop_service"])
check("K3 rozliczenia projektu nigdy nie są odłączane (nawet przy 500%)", K.decide({"costAmount": 50, "budgetAmount": 10}) == ["stop_service"] and not hasattr(K, "disable_billing"))
check("K4 budżet 0 / brak danych: nic (bez fałszywych alarmów)", K.decide({"costAmount": 5}) == [])


class FakeResp:
    def __init__(self, code, text=""): self.status_code, self.text = code, text


class FakeSession:
    stopped = False
    def __init__(self): self.calls = []
    def get(self, url, timeout=None):
        class G:
            status_code = 200
            def json(s2): return {"scaling": {"scalingMode": "MANUAL", "manualInstanceCount": 0}} if self.stopped else {"scaling": {"scalingMode": "AUTOMATIC"}}
        return G()
    def patch(self, url, json=None, timeout=None): self.calls.append(("PATCH", url, json)); return FakeResp(200, "{}")
    def put(self, url, json=None, timeout=None): self.calls.append(("PUT", url, json)); return FakeResp(200, "{}")


s = FakeSession(); out = K.handle({"costAmount": 11, "budgetAmount": 10, "currencyCode": "USD"}, session=s)
m, url, body = s.calls[0]
check("K5 wywołanie Cloud Run Admin API v2: PATCH skalowania na 0 instancji tej jednej usługi",
      m == "PATCH" and "/v2/projects/alter-test-project/locations/europe-central2/services/alter-voice?update_mask=launchStage,scaling.scalingMode,scaling.manualInstanceCount" in url
      and body["scaling"] == {"scalingMode": "MANUAL", "manualInstanceCount": 0} and out[0]["status"] == 200)


class Refuse(FakeSession):
    def patch(self, url, json=None, timeout=None):
        self.calls.append(("PATCH", url, json)); return FakeResp(400 if "scaling" in url else 200, "")


s = Refuse(); out = K.handle({"costAmount": 10, "budgetAmount": 10}, session=s)
check("K7 gdy API odmówi skalowania: ruch z internetu odcięty (ingress tylko wewnętrzny)", s.calls[1][2] == {"ingress": "INGRESS_TRAFFIC_INTERNAL_ONLY"} and out[0]["fallback_ingress_internal"] == 200)
s = FakeSession(); s.stopped = True; out = K.handle({"costAmount": 12, "budgetAmount": 10}, session=s)
check("K6 powtórzona wiadomość budżetu (Pub/Sub): serwer już zatrzymany — zero zmian", s.calls == [] and out[0]["status"] == "już zatrzymany")
print(f"test_killswitch: {ok}/7 PASS")
