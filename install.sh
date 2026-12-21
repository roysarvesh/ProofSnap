#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PLUGIN_SRC="${SCRIPT_DIR}/plugins/six-seat-team"
PLUGIN_DST="${HOME}/.gemini/config/plugins/six-seat-team"
STATE_DIR="${HOME}/.six-seat-team"
FORCE=0

if [[ "${1:-}" == "--force" ]]; then
  FORCE=1
fi

echo "Installing six-seat-team plugin to ${PLUGIN_DST}..."
mkdir -p "${PLUGIN_DST}"
cp -R "${PLUGIN_SRC}/." "${PLUGIN_DST}/"

echo "Initializing ${STATE_DIR}..."
mkdir -p "${STATE_DIR}/routines/state" "${STATE_DIR}/receipts"

if [[ ! -f "${STATE_DIR}/board.md" || "${FORCE}" -eq 1 ]]; then
  cp "${SCRIPT_DIR}/workspace-template/board.md" "${STATE_DIR}/board.md"
fi

if [[ ! -f "${STATE_DIR}/playbook.md" || "${FORCE}" -eq 1 ]]; then
  cp "${SCRIPT_DIR}/workspace-template/playbook.md" "${STATE_DIR}/playbook.md"
fi

echo "Done. six-seat-team is installed at ${PLUGIN_DST} and ${STATE_DIR}."
