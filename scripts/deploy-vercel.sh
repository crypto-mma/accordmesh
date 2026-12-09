#!/usr/bin/env bash
# Deploy AccordMesh's 5 independent HTTPS origins to Vercel (5 separate projects -> 5 distinct origins).
# Requires `vercel login` (Vercel scope: ssang1105s-projects).

set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

echo "==> Step 1: Sync runtime & verify all 5 production sites pass build_network.mjs --check and NANDA signatures"
node scripts/sync-runtime.mjs --check
node scripts/build-all.mjs --check

echo "==> Step 1b: Give each vendor's own project its sealed floors (env var, never printed)"
bash scripts/push-vendor-secrets.sh

PROJECTS=(
  "accordmesh-hub:sites/accordmesh"
  "accordmesh-venue:sites/accordmesh-venue"
  "accordmesh-catering:sites/accordmesh-catering"
  "accordmesh-av:sites/accordmesh-av"
  "accordmesh-rogue:sites/accordmesh-rogue"
)

for entry in "${PROJECTS[@]}"; do
  PROJECT_NAME="${entry%%:*}"
  SITE_DIR="${entry##*:}"
  echo "==> Linking & deploying ${SITE_DIR} -> https://${PROJECT_NAME}.vercel.app"
  (
    cd "${SITE_DIR}"
    vercel link --project "${PROJECT_NAME}" --yes >/dev/null
    vercel deploy --prod --yes
  )
done

echo "==> Step 1c: Each vendor desk answers, and refuses a bad token without revealing a floor"
for origin in https://accordmesh-venue.vercel.app https://accordmesh-catering.vercel.app https://accordmesh-av.vercel.app; do
  curl -fsS -X POST "$origin/api/negotiate" -H 'Content-Type: application/json' \
    --data '{"op":"award","args":{"itemId":"none","date":"2027-01-21","headcount":40,"agreedPriceUsd":1}}' | grep -q '"ok":false'
  echo "  $origin/api/negotiate refuses a bogus award"
done

echo "==> Step 2: Verify live HTTPS interoperability with official check_partner.mjs (7/7)"
node tools/agentic-web/scripts/check_partner.mjs https://accordmesh-hub.vercel.app/accord_steward
node tools/agentic-web/scripts/check_partner.mjs https://accordmesh-venue.vercel.app/harborhall_venue
node tools/agentic-web/scripts/check_partner.mjs https://accordmesh-catering.vercel.app/hearthtable_catering
node tools/agentic-web/scripts/check_partner.mjs https://accordmesh-av.vercel.app/pulsestage_av
node tools/agentic-web/scripts/check_partner.mjs https://accordmesh-venue.vercel.app/harborhall_venue --origin https://accordmesh-hub.vercel.app
node tools/agentic-web/scripts/check_partner.mjs https://accordmesh-catering.vercel.app/hearthtable_catering --origin https://accordmesh-hub.vercel.app
node tools/agentic-web/scripts/check_partner.mjs https://accordmesh-av.vercel.app/pulsestage_av --origin https://accordmesh-hub.vercel.app

echo "==> Step 3 (optional): Real Chromium 5-origin E2E against the live origins"
echo "    ACCORDMESH_E2E_LIVE=1 python3 scripts/e2e_multi_origin.py"

echo "==> All 5 AccordMesh Vercel HTTPS origins deployed and verified!"
