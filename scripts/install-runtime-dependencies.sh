#!/usr/bin/env bash
set -euo pipefail

log=$(mktemp)
trap 'rm -f "$log"' EXIT
status=0
bash scripts/run-with-budget-warning.sh 60 'Dependency install' npm ci > "$log" 2>&1 || status=$?
cat "$log"
if (( status == 0 )); then
  exit 0
fi

# The published codec metadata requires Node 26, although its readable codec
# runs on the older LTS lines. Keep stricter installs gated on the default branch.
if ! grep -Fxq 'npm error code EBADENGINE' "$log" ||
  ! grep -Fxq 'npm error engine Not compatible with your version of node/npm: lino-objects-codec@1.2.0' "$log"; then
  exit "$status"
fi

report='https://github.com/link-foundation/lino-objects-codec/issues/97'
if [[ ${ALLOW_CODEC_INSTALL_FALLBACK:-false} != true ]]; then
  echo "::error title=Codec engine requirement::Update to a published codec with a Node 22/24 consumer engine floor before merging. Track the release at $report."
  exit "$status"
fi
echo "::warning title=Codec engine requirement::The strict install on this LTS line failed. CI will install with the reviewed Node version and run tests on this LTS line. Track the required consumer engine release at $report."
echo 'install_with_reviewed_node=true' >> "${GITHUB_OUTPUT:?GITHUB_OUTPUT is required}"
