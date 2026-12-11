#!/usr/bin/env bash
# ALTER AI — instalacja serwera głosu w Google Cloud Run (Warszawa, europe-central2). Idempotentna: można uruchomić ponownie.
# Uruchamiasz z TELEFONU w Google Cloud Shell (przeglądarka, bez komputera) albo z dowolnego miejsca z gcloud.
#
#   PODGLĄD (nic nie tworzy, nic nie kosztuje):   DRY_RUN=1 bash deploy.sh
#   INSTALACJA (po Twojej akceptacji konfiguracji): ZATWIERDZAM=tak bash deploy.sh
#
# Co powstaje (wszystko w istniejącym projekcie, bez nowych kont i subskrypcji):
#   • Artifact Registry „alter” (obraz serwera; zasada: trzymaj 2 ostatnie wersje)
#   • bucket licznika wydatków (1 mały plik JSON na miesiąc; bez próbek głosu — nigdy)
#   • sekret „alter-voice-token” (token aplikacji; generowany tu, nigdzie nie wyświetlany)
#   • usługa Cloud Run „alter-voice”: 0–1 instancja, 1 żądanie naraz, 4 vCPU / 8 GiB, tylko z uwierzytelnieniem
#   • konto „alter-phone” (telefon: wywołanie usługi, start/stop, odczyt zużycia) + klucz do zaimportowania w ALTER
#   • temat Pub/Sub + funkcja „alter-killswitch” + budżet z progami 50/90/100% (przy 100% serwer jest wyłączany)
set -euo pipefail

PROJECT="${PROJECT:-$(gcloud config get-value project 2>/dev/null)}"
REGION="${REGION:-europe-central2}"
SERVICE="${SERVICE:-alter-voice}"
REPO="${REPO:-alter}"
TAG="${TAG:-rc6-$(date +%Y%m%d-%H%M)}"
CPU="${CPU:-4}"; MEM="${MEM:-8Gi}"; MEM_GIB="${MEM%Gi}"
LIMIT_USD="${LIMIT_USD:-8}"            # twardy limit mocy obliczeniowej w serwerze (USD/mies.)
BUDGET_USD="${BUDGET_USD:-10}"          # budżet całości (USD/mies.) — przy 100% wyłącznik zatrzymuje serwer
BILLING_OFF_FRACTION="${BILLING_OFF_FRACTION:-0}"   # 0 = nie odłączaj rozliczeń projektu (decyzja właściciela)
T3="${T3:-v3}"
SRC_DIR="$(cd "$(dirname "$0")/../voice" && pwd)"
KS_DIR="$(cd "$(dirname "$0")/killswitch" && pwd)"
[ -n "$PROJECT" ] || { echo "Brak projektu: PROJECT=<id lub numer projektu> bash deploy.sh"; exit 2; }
# numer projektu (np. 121783488849) → identyfikator (potrzebny w adresach kont usług)
if [[ "$PROJECT" =~ ^[0-9]+$ ]]; then PROJECT="$(gcloud projects describe "$PROJECT" --format='value(projectId)' 2>/dev/null || echo "$PROJECT")"; fi
BUCKET="${BUCKET:-${PROJECT}-alter-meter}"
IMG="${REGION}-docker.pkg.dev/${PROJECT}/${REPO}/voice:${TAG}"
SA_RUN="alter-voice-run@${PROJECT}.iam.gserviceaccount.com"
SA_PHONE="alter-phone@${PROJECT}.iam.gserviceaccount.com"
SA_KS="alter-killswitch@${PROJECT}.iam.gserviceaccount.com"

run() { echo "+ $*"; [ "${DRY_RUN:-0}" = "1" ] || "$@"; }
exists() { [ "${DRY_RUN:-0}" = "1" ] && return 1; "$@" >/dev/null 2>&1; }

if [ "${DRY_RUN:-0}" != "1" ] && [ "${ZATWIERDZAM:-}" != "tak" ]; then
  echo "Instalacja tworzy płatne zasoby (limit ${BUDGET_USD} USD/mies.). Najpierw: DRY_RUN=1 bash deploy.sh — potem ZATWIERDZAM=tak bash deploy.sh"; exit 3
fi

echo "== ALTER Voice → Cloud Run | projekt ${PROJECT} | region ${REGION} | ${CPU} vCPU / ${MEM} | wagi T3 ${T3} | budżet ${BUDGET_USD} USD =="
BILLING_ACC="$(gcloud billing projects describe "$PROJECT" --format='value(billingAccountName)' 2>/dev/null | sed 's#billingAccounts/##' || true)"
if [ -z "$BILLING_ACC" ] && [ "${DRY_RUN:-0}" != "1" ]; then
  echo "Projekt nie ma włączonych rozliczeń: https://console.cloud.google.com/billing/linkedaccount?project=${PROJECT}"; exit 4
fi
CUR="$( [ -n "$BILLING_ACC" ] && gcloud billing accounts describe "$BILLING_ACC" --format='value(currencyCode)' 2>/dev/null || echo USD)"
case "$CUR" in USD) BUDGET="${BUDGET_USD}USD";; PLN) BUDGET="${BUDGET_PLN:-40}PLN";; EUR) BUDGET="${BUDGET_EUR:-9}EUR";; *) BUDGET="${BUDGET_USD}${CUR}"; echo "UWAGA: waluta konta ${CUR} — sprawdź kwotę budżetu";; esac

# 1) usługi Google potrzebne do działania
run gcloud services enable run.googleapis.com artifactregistry.googleapis.com cloudbuild.googleapis.com secretmanager.googleapis.com \
  pubsub.googleapis.com cloudfunctions.googleapis.com eventarc.googleapis.com billingbudgets.googleapis.com cloudbilling.googleapis.com \
  monitoring.googleapis.com storage.googleapis.com iam.googleapis.com --project "$PROJECT"

# 2) rejestr obrazów + sprzątanie starych wersji (koszt przechowywania)
exists gcloud artifacts repositories describe "$REPO" --location "$REGION" --project "$PROJECT" || \
  run gcloud artifacts repositories create "$REPO" --repository-format=docker --location "$REGION" --project "$PROJECT" --description "ALTER AI (prywatny)"
cat > /tmp/alter-ar-cleanup.json <<'J'
[{"name":"keep-2","action":{"type":"Keep"},"mostRecentVersions":{"keepCount":2}},
 {"name":"delete-old","action":{"type":"Delete"},"condition":{"olderThan":"1d"}}]
J
run gcloud artifacts repositories set-cleanup-policies "$REPO" --location "$REGION" --project "$PROJECT" --policy /tmp/alter-ar-cleanup.json --no-dry-run

# 3) bucket licznika wydatków — prywatny, w Warszawie
exists gcloud storage buckets describe "gs://${BUCKET}" --project "$PROJECT" || \
  run gcloud storage buckets create "gs://${BUCKET}" --project "$PROJECT" --location "$REGION" --uniform-bucket-level-access --public-access-prevention

# 4) konta usług (każde z minimum uprawnień)
for sa in alter-voice-run alter-phone alter-killswitch; do
  exists gcloud iam service-accounts describe "${sa}@${PROJECT}.iam.gserviceaccount.com" --project "$PROJECT" || \
    run gcloud iam service-accounts create "$sa" --project "$PROJECT" --display-name "ALTER ${sa#alter-}"
done
run gcloud storage buckets add-iam-policy-binding "gs://${BUCKET}" --member "serviceAccount:${SA_RUN}" --role roles/storage.objectUser
run gcloud storage buckets add-iam-policy-binding "gs://${BUCKET}" --member "serviceAccount:${SA_PHONE}" --role roles/storage.objectViewer
run gcloud projects add-iam-policy-binding "$PROJECT" --member "serviceAccount:${SA_PHONE}" --role roles/monitoring.viewer --condition=None

# 5) token aplikacji w Secret Manager (generowany tutaj; nie trafia na ekran ani do logów)
if ! exists gcloud secrets describe alter-voice-token --project "$PROJECT"; then
  if [ "${DRY_RUN:-0}" = "1" ]; then echo "+ (openssl rand -hex 32) | gcloud secrets create alter-voice-token --replication-policy=user-managed --locations=${REGION}"
  else openssl rand -hex 32 | tr -d '\n' | gcloud secrets create alter-voice-token --project "$PROJECT" --replication-policy=user-managed --locations="$REGION" --data-file=-; fi
fi
for sa in "$SA_RUN" "$SA_PHONE"; do
  run gcloud secrets add-iam-policy-binding alter-voice-token --project "$PROJECT" --member "serviceAccount:${sa}" --role roles/secretmanager.secretAccessor
done

# 6) budowa obrazu w Cloud Build (w Warszawie) — z kodu w tym katalogu
#    domyślna maszyna (e2-standard-2) = w darmowym limicie Cloud Build
cat > /tmp/alter-cloudbuild.yaml <<Y
steps:
- name: gcr.io/cloud-builders/docker
  args: ["build", "-f", "Dockerfile.cloudrun", "--build-arg", "T3=${T3}", "-t", "${IMG}", "."]
images: ["${IMG}"]
timeout: 3600s
Y
run gcloud builds submit "$SRC_DIR" --project "$PROJECT" --region "$REGION" --config /tmp/alter-cloudbuild.yaml

# 7) usługa Cloud Run — skala do zera, maks. 1 instancja, 1 żądanie naraz, tylko z uwierzytelnieniem
run gcloud run deploy "$SERVICE" --project "$PROJECT" --region "$REGION" --image "$IMG" \
  --service-account "$SA_RUN" --no-allow-unauthenticated --ingress all \
  --cpu "$CPU" --memory "$MEM" --concurrency 1 --min-instances 0 --max-instances 1 --timeout 600 \
  --execution-environment gen2 --cpu-boost --cpu-throttling \
  --set-env-vars "ALTER_EPHEMERAL=1,ALTER_LAZY_MODEL=1,ALTER_METER_BUCKET=${BUCKET},ALTER_LIMIT_USD=${LIMIT_USD},ALTER_VCPU=${CPU},ALTER_MEM_GIB=${MEM_GIB},ALTER_REGION=${REGION},ALTER_PURGE_IDLE_S=900,ALTER_MAX_QUEUE=1" \
  --set-secrets "ALTER_TOKEN=alter-voice-token:latest" \
  --labels app=alter,part=voice
run gcloud run services add-iam-policy-binding "$SERVICE" --project "$PROJECT" --region "$REGION" --member "serviceAccount:${SA_PHONE}" --role roles/run.invoker
run gcloud run services add-iam-policy-binding "$SERVICE" --project "$PROJECT" --region "$REGION" --member "serviceAccount:${SA_PHONE}" --role roles/run.developer
run gcloud run services add-iam-policy-binding "$SERVICE" --project "$PROJECT" --region "$REGION" --member "serviceAccount:${SA_KS}" --role roles/run.developer
run gcloud iam service-accounts add-iam-policy-binding "$SA_RUN" --project "$PROJECT" --member "serviceAccount:${SA_PHONE}" --role roles/iam.serviceAccountUser

# 8) wyłącznik kosztów: budżet → Pub/Sub → funkcja zatrzymująca serwer
exists gcloud pubsub topics describe alter-budget --project "$PROJECT" || run gcloud pubsub topics create alter-budget --project "$PROJECT"
run gcloud functions deploy alter-killswitch --gen2 --project "$PROJECT" --region "$REGION" --runtime python312 \
  --source "$KS_DIR" --entry-point on_budget --trigger-topic alter-budget --service-account "$SA_KS" \
  --max-instances 1 --memory 256Mi --timeout 60s \
  --set-env-vars "ALTER_PROJECT=${PROJECT},ALTER_REGION=${REGION},ALTER_SERVICE=${SERVICE},STOP_FRACTION=1.0,BILLING_OFF_FRACTION=${BILLING_OFF_FRACTION}"
if [ "$BILLING_OFF_FRACTION" != "0" ]; then
  run gcloud projects add-iam-policy-binding "$PROJECT" --member "serviceAccount:${SA_KS}" --role roles/billing.projectManager --condition=None || \
    echo "UWAGA: nie nadano prawa odłączania rozliczeń — wyłącznik zatrzyma tylko serwer"
fi
if [ -n "$BILLING_ACC" ] && ! gcloud billing budgets list --billing-account "$BILLING_ACC" --format='value(displayName)' 2>/dev/null | grep -qx "ALTER AI — limit"; then
  run gcloud billing budgets create --billing-account "$BILLING_ACC" --display-name "ALTER AI — limit" --budget-amount "$BUDGET" \
    --filter-projects "projects/${PROJECT}" --threshold-rule percent=0.5 --threshold-rule percent=0.9 --threshold-rule percent=1.0 \
    --notifications-rule-pubsub-topic "projects/${PROJECT}/topics/alter-budget"
fi

# 9) klucz dla telefonu (jedyny sekret, który przenosisz: plik → ALTER → Infrastruktura → Importuj klucz)
if [ "${DRY_RUN:-0}" != "1" ] && [ ! -f "$HOME/alter-phone-key.json" ]; then
  gcloud iam service-accounts keys create "$HOME/alter-phone-key.json" --iam-account "$SA_PHONE" --project "$PROJECT"
  chmod 600 "$HOME/alter-phone-key.json"
fi
URL="$( [ "${DRY_RUN:-0}" = "1" ] && echo "https://${SERVICE}-<hash>.${REGION}.run.app" || gcloud run services describe "$SERVICE" --project "$PROJECT" --region "$REGION" --format='value(status.url)')"
cat <<T

== GOTOWE ==
Adres usługi: ${URL}
Klucz telefonu: ~/alter-phone-key.json — pobierz (Cloud Shell → ⋮ → Pobierz), zaimportuj w ALTER (☰ → Infrastruktura),
potem USUŃ go z Cloud Shell:  rm ~/alter-phone-key.json
Budżet: ${BUDGET}/mies. (50/90/100%); przy 100% serwer zostaje wyłączony automatycznie. Twardy limit w serwerze: ${LIMIT_USD} USD.
T
