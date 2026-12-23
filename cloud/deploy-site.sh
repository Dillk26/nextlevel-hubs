#!/usr/bin/env bash
# Gives the TEST pages a Vercel address instead of the long Google one. Run it in Google Cloud Shell after
# cloud/setup.sh. Safe to run again. It never touches the live site.
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")"

REGION=us-central1
stop() { printf '\n%s\n' "$*" >&2; exit 1; }
vercel() { npx --yes vercel@69 "$@"; }

builder=$(gcloud run services describe study-hub-front --region "$REGION" --format 'value(status.url)' 2>/dev/null) \
  || stop "Run cloud/setup.sh first."

# The site is one plain page plus two rules that show the builder's pages under the site's own address.
site=$(mktemp -d)
cp site/index.html "$site/"
sed "s|BUILDER_ADDRESS|$builder|g" site/vercel.json >"$site/vercel.json"
vercel whoami >/dev/null 2>&1 || vercel login
vercel deploy "$site" --prod --yes --project study-hubs-test --create-if-missing

echo
read -rp "Paste the site's production address from the lines above (it ends in .vercel.app): " address
address="https://$(sed -E 's#^https?://##; s#[/[:space:]].*$##' <<<"$address")"
page=$(curl -sL "$address/hw/setup-check/" || true)
[[ $page == *"The builder works"* ]] \
  || stop "$address doesn't show the builder's pages. Make sure it is the production address, without a login page, and run this again."

gcloud run jobs update study-hub-build --region "$REGION" --update-env-vars "SITE_BASE=$address" --quiet >/dev/null 2>&1 \
  || stop "The site works, but the builder couldn't be told its address. Run this again."
printf '\nDone. New test pages now open at %s\n' "$address"
