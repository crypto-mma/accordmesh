#!/usr/bin/env bash
# Deploy AccordMesh's 5 independent HTTPS origins to Cloudflare Pages.
# Requires Cloudflare Wrangler authentication (`npx wrangler login` or CLOUDFLARE_API_TOKEN).
# NEVER deploy these 5 sites as subpaths of a single domain — each MUST be its own HTTPS origin!

set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

echo "==> Step 1: Verify all 5 production sites pass official build_network.mjs --check and NANDA signature checks"
node scripts/build-all.mjs --check

PROJECTS=(
  "accordmesh:sites/accordmesh"
  "accordmesh-venue:sites/accordmesh-venue"
  "accordmesh-catering:sites/accordmesh-catering"
  "accordmesh-av:sites/accordmesh-av"
  "accordmesh-rogue:sites/accordmesh-rogue"
)

for entry in "${PROJECTS[@]}"; do
  PROJECT_NAME="${entry%%:*}"
  SITE_DIR="${entry##*:}"
  echo "==> Deploying ${SITE_DIR} -> https://${PROJECT_NAME}.pages.dev"
  npx wrangler pages deploy "${SITE_DIR}" \
    --project-name="${PROJECT_NAME}" \
    --branch=main \
    --commit-dirty=true
done

echo "==> Step 2: Verify live cross-origin interoperability with official check_partner.mjs (any caller + AccordMesh origin)"
node tools/agentic-web/scripts/check_partner.mjs https://accordmesh.pages.dev/accord_steward
node tools/agentic-web/scripts/check_partner.mjs https://accordmesh-venue.pages.dev/harborhall_venue
node tools/agentic-web/scripts/check_partner.mjs https://accordmesh-catering.pages.dev/hearthtable_catering
node tools/agentic-web/scripts/check_partner.mjs https://accordmesh-av.pages.dev/pulsestage_av
node tools/agentic-web/scripts/check_partner.mjs https://accordmesh-venue.pages.dev/harborhall_venue --origin https://accordmesh.pages.dev
node tools/agentic-web/scripts/check_partner.mjs https://accordmesh-catering.pages.dev/hearthtable_catering --origin https://accordmesh.pages.dev
node tools/agentic-web/scripts/check_partner.mjs https://accordmesh-av.pages.dev/pulsestage_av --origin https://accordmesh.pages.dev

echo "==> All 5 AccordMesh origins deployed and verified!"
