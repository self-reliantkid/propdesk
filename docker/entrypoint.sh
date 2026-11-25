#!/bin/sh
# Container entrypoint. "app" prepares the database and starts the web app; "worker" starts the
# background jobs; anything else is run as a command (e.g. "npm run backup").
set -e
cd /app

case "${1:-app}" in
  app)
    if [ -z "$AUTH_SECRET" ] || [ "$AUTH_SECRET" = "change-me-to-a-long-random-string" ]; then
      echo "[entrypoint] AUTH_SECRET is not set. Generate one with: openssl rand -base64 32" >&2
      exit 1
    fi
    echo "[entrypoint] Applying database schema"
    # Adds new tables and columns. Refuses changes that would lose data, so the app stops
    # instead of silently dropping anything (see ADMIN_GUIDE.md, "Upgrading").
    npx prisma db push --skip-generate
    npx tsx scripts/first-run.ts
    exec npx next start -H 0.0.0.0 -p "${PORT:-3000}"
    ;;
  worker)
    # Wait until the app has applied the schema.
    for i in $(seq 1 60); do
      npx tsx -e "import('@/lib/db').then(async ({prisma}) => { await prisma.organization.count(); process.exit(0) }).catch(() => process.exit(1))" >/dev/null 2>&1 && break
      echo "[entrypoint] waiting for database schema ($i)"
      sleep 5
    done
    exec npx tsx scripts/worker.ts
    ;;
  *)
    exec "$@"
    ;;
esac
