#!/usr/bin/env bash
# RAPTOR ERP on-prem backup / PITR runbook (pgBackRest). Supabase cloud uses its own managed PITR.
set -euo pipefail
: "${PGBACKREST_REPO1_CIPHER_PASS:?export PGBACKREST_REPO1_CIPHER_PASS first}"
STANZA=raptor
case "${1:-}" in
  init)    pgbackrest --stanza=$STANZA stanza-create ;;
  full)    pgbackrest --stanza=$STANZA --type=full backup ;;
  diff)    pgbackrest --stanza=$STANZA --type=diff backup ;;
  check)   pgbackrest --stanza=$STANZA check; pgbackrest --stanza=$STANZA info ;;
  restore) # usage: restore "2026-12-27 12:00:00+03"  (stop PostgreSQL first)
    pgbackrest --stanza=$STANZA --delta --type=time --target="${2:?target timestamp}" --target-action=promote restore ;;
  *) echo "usage: $0 {init|full|diff|check|restore <timestamp>}"; exit 1 ;;
esac
