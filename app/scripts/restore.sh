#!/usr/bin/env sh
set -eu

if [ -z "${DATABASE_URL:-}" ]; then
  echo "DATABASE_URL is required" >&2
  exit 1
fi

if [ "${1:-}" = "" ]; then
  echo "Usage: scripts/restore.sh <backup-file.sql>" >&2
  exit 1
fi

psql "$DATABASE_URL" < "$1"
