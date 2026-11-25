# PropertyDesk container image. One image runs both the web app and the background worker:
#   docker run ... propertydesk app      (default) web app on port 3000
#   docker run ... propertydesk worker   reminders, rent charges and scheduled backups
# Build for SQLite instead of Postgres with:  --build-arg DB_PROVIDER=sqlite
# Alpine already includes OpenSSL 3 (needed by Prisma), so no system packages are installed.
FROM node:22-alpine AS base
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1

FROM base AS build
ARG DB_PROVIDER=postgresql
ENV DB_PROVIDER=${DB_PROVIDER}
# Install dependencies first so they are cached between code changes.
COPY package.json package-lock.json ./
COPY scripts/prisma-provider.mjs scripts/
COPY prisma/schema.prisma prisma/
RUN npm ci --no-audit --no-fund
COPY . .
RUN node scripts/prisma-provider.mjs && npx prisma generate && npm run build \
  && npm prune --omit=dev --no-audit --no-fund \
  && rm -rf .next/cache

FROM base AS runtime
ARG DB_PROVIDER=postgresql
ENV NODE_ENV=production \
    PORT=3000 \
    DB_PROVIDER=${DB_PROVIDER} \
    UPLOAD_DIR=/app/data/uploads \
    BACKUP_LOCAL_DIR=/app/backups
COPY --from=build /app /app
RUN chmod +x /app/docker/entrypoint.sh \
  && mkdir -p /app/data/uploads /app/backups \
  && chown -R node:node /app/data /app/backups
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=60s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||3000)+'/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))" || exit 1
# Run with an init process (docker-compose.yml sets init: true; with docker run use --init).
ENTRYPOINT ["/app/docker/entrypoint.sh"]
CMD ["app"]
