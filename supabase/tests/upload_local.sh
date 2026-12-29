#!/usr/bin/env bash
# Test the upload and the review page's requests against a local Supabase (`supabase start`).
# Usage: bash supabase/tests/upload_local.sh
set -euo pipefail
cd "$(dirname "$0")/../.."
eval "$(supabase status -o env 2>/dev/null | grep -E '^(API_URL|PUBLISHABLE_KEY|SECRET_KEY)=')"
case "$API_URL" in http://127.0.0.1:*) ;; *) echo "not a local database: $API_URL"; exit 1 ;; esac
python=$([ -x .venv/Scripts/python ] && echo .venv/Scripts/python || echo python)
upload() { SUPABASE_URL="$API_URL" SUPABASE_SECRET_KEY="$SECRET_KEY" "$python" pipeline/scripts/upload.py; }
upload
second=$(upload)
echo "$second"
[ "$second" = "New observations: 0" ] || { echo "FAIL: the rerun added rows"; exit 1; }
API_URL="$API_URL" PUBLISHABLE_KEY="$PUBLISHABLE_KEY" SECRET_KEY="$SECRET_KEY" "$python" supabase/tests/review_local.py
