#!/usr/bin/env bash
# Sets up the TEST builder in your own Google Cloud project. Run it in Google Cloud Shell; the steps are in
# cloud/README.md. Safe to run again: it updates what is already there.
# It never touches the live forms, sheets, scripts or pages.
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."

REGION=us-central1
FRONT=study-hub-front # takes the requests and shows the finished pages
JOB=study-hub-build   # builds one page per request
PROJECT=$(gcloud config get-value project 2>/dev/null || true)
BUCKET="$PROJECT-study-hubs" # private storage for the requests and pages

step() { printf '\n\033[1m%s\033[0m\n' "$*"; }
stop() { printf '\n%s\n' "$*" >&2; exit 1; }
account() { echo "$1@$PROJECT.iam.gserviceaccount.com"; }

# Runs one command quietly. New accounts and permissions usually take 2 minutes to reach all of Google Cloud and can
# take 7 or more, so it keeps trying for 10 before giving up.
settle() {
  local output waiting="" end=$((SECONDS + 600))
  while true; do
    output=$("$@" 2>&1) && return 0
    if [ $SECONDS -ge $end ]; then stop "This step failed: $*"$'\n'"$output"; fi
    if [ -z "$waiting" ]; then echo "  Waiting for Google Cloud to catch up. This can take a few minutes..."; fi
    waiting=yes
    sleep "${SETTLE_WAIT:-10}"
  done
}

has_secret() { gcloud secrets versions access latest --secret "$1" >/dev/null 2>&1; }
save_secret() {
  gcloud secrets describe "$1" >/dev/null 2>&1 || settle gcloud secrets create "$1" --replication-policy automatic
  printf %s "$2" | gcloud secrets versions add "$1" --data-file=- >/dev/null 2>&1 || stop "Could not save $1 in Secret Manager."
}

# Asks for a key without showing it, tries it with a free call, and saves it. A key saved earlier can stay.
ask_key() {
  local name=$1 label=$2 header=$3 address=$4 key code
  local question="Paste your $label key and press Enter (it stays hidden): "
  if has_secret "$name"; then question="Your $label key is already saved. Press Enter to keep it, or paste a new one: "; fi
  while true; do
    read -rsp "$question" key
    echo
    key=$(tr -d '[:space:]' <<<"$key")
    if [ -z "$key" ]; then
      if has_secret "$name"; then return; fi
      continue
    fi
    code=$(curl -s -o /dev/null -w '%{http_code}' -H 'anthropic-version: 2023-06-01' -H @- "$address" <<<"$header: $key" || true)
    if [ "$code" = 200 ]; then break; fi
    echo "That key didn't work (code $code). Check that you copied all of it and try again."
  done
  save_secret "$name" "$key"
}

if [ -z "$PROJECT" ] || [ "$PROJECT" = "(unset)" ]; then
  stop "No project is selected. Pick yours at the top of the Google Cloud page, open Cloud Shell from there, and run this again."
fi
step "This sets up the test builder in the Google Cloud project \"$PROJECT\"."
read -rp "Press Enter to go on, or Ctrl+C to stop. "

step "1/6 Turning on the Google services it uses"
gcloud services enable run.googleapis.com artifactregistry.googleapis.com secretmanager.googleapis.com \
  iam.googleapis.com storage.googleapis.com \
  || stop "If the message above mentions billing: open https://console.cloud.google.com/billing/linkedaccount?project=$PROJECT , link a billing account, and run this again."

step "2/6 Your AI keys"
ask_key gemini-api-key Gemini x-goog-api-key https://generativelanguage.googleapis.com/v1beta/models/gemini-4-neon
ask_key claude-api-key Claude x-api-key https://api.anthropic.com/v1/models/claude-haiku-5-5
has_secret study-hub-builder-key || save_secret study-hub-builder-key "$(openssl rand -hex 24)"

step "3/6 Private storage and permissions"
gcloud storage buckets describe "gs://$BUCKET" >/dev/null 2>&1 \
  || settle gcloud storage buckets create "gs://$BUCKET" --location "$REGION" --uniform-bucket-level-access --public-access-prevention
# Requests of failed builds are kept for 7 days, then deleted. Pages stay.
rules=$(mktemp)
echo '{"rule": [{"action": {"type": "Delete"}, "condition": {"age": 7, "matchesPrefix": ["jobs/"]}}]}' >"$rules"
settle gcloud storage buckets update "gs://$BUCKET" --lifecycle-file "$rules"
for name in "$FRONT" "$JOB"; do
  gcloud iam service-accounts describe "$(account "$name")" >/dev/null 2>&1 || settle gcloud iam service-accounts create "$name"
  settle gcloud storage buckets add-iam-policy-binding "gs://$BUCKET" --member "serviceAccount:$(account "$name")" --role roles/storage.objectUser
done
# The front door is open to the web, so it never gets the AI keys.
may_read() { settle gcloud secrets add-iam-policy-binding "$1" --member "serviceAccount:$(account "$2")" --role roles/secretmanager.secretAccessor; }
may_read gemini-api-key "$JOB"
may_read claude-api-key "$JOB"
may_read study-hub-builder-key "$FRONT"

step "4/6 Packing the builder (this takes a few minutes)"
gcloud artifacts repositories describe study-hubs --location "$REGION" >/dev/null 2>&1 \
  || settle gcloud artifacts repositories create study-hubs --location "$REGION" --repository-format docker
gcloud auth configure-docker "$REGION-docker.pkg.dev" --quiet 2>/dev/null
IMAGE="$REGION-docker.pkg.dev/$PROJECT/study-hubs/builder:$(git rev-parse --short HEAD)"
docker build --quiet -f cloud/Dockerfile -t "$IMAGE" .
docker push --quiet "$IMAGE"

step "5/6 Starting it"
# Anyone with a link may open a page, as today. Starting a build needs the builder key.
settle gcloud run deploy "$FRONT" --image "$IMAGE" --region "$REGION" --service-account "$(account "$FRONT")" \
  --no-invoker-iam-check --memory 512Mi --max-instances 3 \
  --set-env-vars "PROJECT=$PROJECT,REGION=$REGION,JOB=$JOB,BUCKET=$BUCKET" \
  --set-secrets BUILD_KEY=study-hub-builder-key:latest --quiet
URL=$(gcloud run services describe "$FRONT" --region "$REGION" --format 'value(status.url)')
# No automatic retries: a build that failed halfway has already used AI credits, so running it again is your choice.
settle gcloud run jobs deploy "$JOB" --image "$IMAGE" --region "$REGION" --service-account "$(account "$JOB")" \
  --command node --args cloud/run-job.mjs --cpu 1 --memory 2Gi --max-retries 0 --task-timeout 60m \
  --update-env-vars "BUCKET=$BUCKET,FRONT_URL=$URL" \
  --set-secrets GEMINI_API_KEY=gemini-api-key:latest,ANTHROPIC_API_KEY=claude-api-key:latest --quiet
settle gcloud run jobs add-iam-policy-binding "$JOB" --region "$REGION" \
  --member "serviceAccount:$(account "$FRONT")" --role roles/run.jobsExecutorWithOverrides

step "6/6 Making a test page through the whole chain (no AI)"
KEY=$(gcloud secrets versions access latest --secret study-hub-builder-key)
number=$RANDOM$RANDOM
request="{\"event_type\": \"check\", \"client_payload\": {\"job\": {\"slug\": \"setup-check\", \"number\": $number}}}"
ask_for_page() {
  local answer
  answer=$(curl -s -w ' (code %{http_code})' --data "$request" -H @- "$URL/repos/setup/check/dispatches" <<<"Authorization: Bearer $KEY")
  echo "The front door answered: $answer"
  [[ $answer == *"(code 204)" ]]
}
settle ask_for_page
for _ in $(seq 60); do
  if [[ $(curl -s "$URL/hw/setup-check/") == *"Check $number"* ]]; then works=yes; break; fi
  sleep 3
done
if [ -z "${works:-}" ]; then
  gcloud logging read "resource.labels.job_name=\"$JOB\" OR resource.labels.service_name=\"$FRONT\"" --freshness 10m --limit 20 --format 'value(textPayload)' || true
  stop "The test page didn't appear. The lines above say why; send them to Claude."
fi

step "Done. The test builder works."
cat <<TEXT

Each TEST script needs these two values (step 2 in cloud/README.md):

  Builder address   $URL
  Builder key       $KEY

To see them again, run this script again and press Enter at each question.
TEXT
