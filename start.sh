#!/bin/sh
# One-command start for PropertyDesk with Docker.
#   ./start.sh            build and start (the first run creates .env and loads demo data)
#   ./start.sh --no-demo  first run without demo data (set INITIAL_* in .env or use org:create)
set -e
cd "$(dirname "$0")"
command -v docker >/dev/null 2>&1 || { echo "Docker is required: https://docs.docker.com/get-docker/"; exit 1; }

if [ ! -f .env ]; then
  echo "Creating .env from .env.example"
  secret=$(openssl rand -base64 32 2>/dev/null || head -c 32 /dev/urandom | base64)
  dbpass=$(openssl rand -hex 16 2>/dev/null || head -c 16 /dev/urandom | od -An -tx1 | tr -d ' \n')
  demo=true
  [ "$1" = "--no-demo" ] && demo=false
  sed -e "s|^AUTH_SECRET=.*|AUTH_SECRET=\"$secret\"|" \
      -e "s|^POSTGRES_PASSWORD=.*|POSTGRES_PASSWORD=$dbpass|" \
      -e "s|^SEED_DEMO=.*|SEED_DEMO=$demo|" \
      .env.example > .env
  echo "Edit .env later to set APP_URL, email (SMTP) and backups. See ADMIN_GUIDE.md."
fi

docker compose up -d --build
port=$(grep -E '^APP_PORT=' .env | cut -d= -f2)
port=${port:-3000}
echo ""
echo "PropertyDesk is starting at http://localhost:$port (the first start takes a minute)."
echo "Logs: docker compose logs -f app worker"
if grep -q '^SEED_DEMO=true' .env; then echo "Demo sign-in: owner@demo.local / Demo12345!"; fi
