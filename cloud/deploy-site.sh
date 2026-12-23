#!/usr/bin/env bash
# Gives one company's TEST pages their own web address on Vercel instead of the long Google one. Run it in Google Cloud
# Shell with the company's short name: bash cloud/deploy-site.sh bright-path
# Safe to run again. It never touches the live site.
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")"

company=${1:-}
stop() { printf '\n%s\n' "$*" >&2; exit 1; }
vercel() { npx --yes vercel@69 "$@"; }

[[ $company =~ ^[a-z0-9-]+$ ]] || stop "Add the company's short name, for example: bash cloud/deploy-site.sh next-level"
builder=$(gcloud run services describe study-hub-front --region us-central1 --format 'value(status.url)' 2>/dev/null) \
  || stop "Run cloud/setup.sh first."
curl -sf -o /dev/null "$builder/$company/hw/sample/" \
  || stop "There is no company \"$company\" yet. Add it first: node cloud/company.mjs $company"

# The site is one plain page plus two rules that show the company's pages under the site's own address.
site=$(mktemp -d)
cp site/index.html "$site/"
sed "s|PAGES_ADDRESS|$builder/$company|g" site/vercel.json >"$site/vercel.json"
vercel whoami >/dev/null 2>&1 || vercel login
vercel deploy "$site" --prod --yes --project "study-hubs-$company" --create-if-missing

echo
read -rp "Paste the site's production address from the lines above (it ends in .vercel.app): " address
node company.mjs "$company" --address "$address"
