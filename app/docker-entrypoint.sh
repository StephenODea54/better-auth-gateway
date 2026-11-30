#!/bin/sh
set -eu

case "${1:-}" in
  "") ;;
  migrate) exec node .output/migrate.mjs ;;
  seed) exec node .output/seed.mjs ;;
  *) exec "$@" ;;
esac

if [ "${MIGRATE_ON_BOOT:-true}" != "false" ]; then
  node .output/migrate.mjs
fi

if [ -n "${SEED_FILE:-}" ]; then
  node .output/seed.mjs
fi

exec node .output/server/index.mjs
