#!/usr/bin/env bash
# Gives each vendor's own Vercel project (and only that project) its sealed floors, counter
# policy and token key as the VENDOR_SEALED_SECRETS environment variable. The value is piped
# from .vendor-secrets.json straight into the Vercel CLI and is never printed.
set -euo pipefail
ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"
[ -f .vendor-secrets.json ] || { echo "Missing .vendor-secrets.json; run npm run build first." >&2; exit 1; }

for entry in "accordmesh-venue:sites/accordmesh-venue:harborhall" "accordmesh-catering:sites/accordmesh-catering:hearthtable" "accordmesh-av:sites/accordmesh-av:pulsestage"; do
  IFS=: read -r PROJECT SITE_DIR VENDOR_ID <<< "$entry"
  echo "==> ${PROJECT}: setting VENDOR_SEALED_SECRETS (production)"
  (
    cd "$SITE_DIR"
    vercel link --project "$PROJECT" --yes >/dev/null
    vercel env rm VENDOR_SEALED_SECRETS production --yes >/dev/null 2>&1 || true
    node "$ROOT_DIR/scripts/seal-vendor-terms.mjs" --env-json "$VENDOR_ID" | vercel env add VENDOR_SEALED_SECRETS production >/dev/null
  )
done
echo "==> Done. Redeploy the three vendor projects for the new value to take effect."
