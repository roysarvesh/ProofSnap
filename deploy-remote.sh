#!/usr/bin/env bash
set -euo pipefail

if [[ $# -lt 1 ]]; then
  echo "Usage: $0 <user@remote-host> [--force]"
  exit 1
fi

REMOTE_HOST="$1"
FORCE_FLAG="${2:-}"
SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REMOTE_TMP="~/six-seat-team-setup"

echo "Syncing setup to ${REMOTE_HOST}:${REMOTE_TMP}..."
ssh "${REMOTE_HOST}" "mkdir -p ${REMOTE_TMP}"
scp -r "${SCRIPT_DIR}/plugins" "${SCRIPT_DIR}/workspace-template" "${SCRIPT_DIR}/install.sh" "${REMOTE_HOST}:${REMOTE_TMP}/"

echo "Running install.sh on ${REMOTE_HOST}..."
ssh "${REMOTE_HOST}" "chmod +x ${REMOTE_TMP}/install.sh && ${REMOTE_TMP}/install.sh ${FORCE_FLAG}"

echo "Remote deployment complete on ${REMOTE_HOST}."
