# PropertyDesk

Property management for small and mid-size property owners: properties and units, tenants and
leases, rent tracking with receipts, maintenance and inspections, expenses and profit, reminders,
reports, import/export, backups and an optional tenant portal. Built to be run as a managed service
for several client organisations from one installation.

* **Stack:** Next.js 15 (App Router, TypeScript), Tailwind CSS + shadcn/ui, Prisma with PostgreSQL
  (or SQLite), Auth.js, node-cron worker, pdfkit, exceljs.
* **Defaults:** Ghana cedi (GHS), Africa/Accra timezone, dd/MM/yyyy dates. Each client
  organisation can change these.
* **Guides:** [USER_GUIDE.md](USER_GUIDE.md) for owners, managers and caretakers.
  [ADMIN_GUIDE.md](ADMIN_GUIDE.md) for whoever installs and runs it.
  [PLAN.md](PLAN.md) for the architecture. [FEATURES.md](FEATURES.md) maps every feature to code.

---

## Quick start with Docker (one command)

Needs Docker with Compose v2.

```sh
./start.sh
```

On the first run this creates `.env` from `.env.example` with a random `AUTH_SECRET` and database
password, builds the image, starts PostgreSQL, the web app and the background worker, and loads the
demo data. Open <http://localhost:3000>.

| Demo account | Role | Password |
|---|---|---|
| owner@demo.local | Owner (Ama Asante) | `Demo12345!` |
| manager@demo.local | Manager (Kwame Boateng) | `Demo12345!` |
| caretaker@demo.local | Caretaker (Yaw Mensah, assigned to two properties) | `Demo12345!` |

For a real client install without demo data use `./start.sh --no-demo` and either fill in the
`INITIAL_*` settings in `.env` before starting, or create the client afterwards:

```sh
docker compose exec app npm run org:create -- --name "Mensah Properties" \
  --owner-name "Kofi Mensah" --email kofi@example.com --password "TempPass123"
```

Day-to-day commands:

```sh
docker compose logs -f app worker     # logs
docker compose exec app npm run backup  # backup now
docker compose up -d --build         # rebuild after updating the code
docker compose down                   # stop (data stays in the Docker volumes)
```

## Running without Docker (development)

Needs Node.js 20 or later and PostgreSQL 14+ (or use SQLite, below).

```sh
cp .env.example .env          # then set DATABASE_URL and AUTH_SECRET
npm install
npm run setup                 # creates tables and loads demo data
npm run dev                   # http://localhost:3000
npm run worker                # in a second terminal: reminders, rent charges, backups
```

Production without Docker: `npm run build`, then `npm start` and `npm run worker` under a process
manager (systemd, pm2). See ADMIN_GUIDE.md.

### Using SQLite instead of PostgreSQL

For a single owner on one small machine:

```env
DB_PROVIDER=sqlite
DATABASE_URL="file:./data/pms.db"
```

then `npm run setup`. `DB_PROVIDER` rewrites the provider line in `prisma/schema.prisma`
(`scripts/prisma-provider.mjs`, run automatically by `npm install` and the `db:*` scripts). The
schema avoids database-specific features so both work the same. For Docker, build with
`--build-arg DB_PROVIDER=sqlite` and mount a volume for `/app/data`. PostgreSQL is recommended
whenever more than one client or more than a few staff use the system.

## Scripts

| Command | What it does |
|---|---|
| `npm run dev` / `build` / `start` | Next.js development server, production build, production server |
| `npm run worker` | Background jobs (add `-- --once` to run today's jobs once and exit) |
| `npm run setup` | Generate the Prisma client, create tables, load demo data |
| `npm run db:seed` | Replace the demo organisation's data (other organisations are untouched) |
| `npm run db:push` | Apply schema changes to the database |
| `npm run org:create -- ...` | Create a client organisation and its first Owner |
| `npm run user:reset-password -- ...` | Set a temporary password for a locked-out user |
| `npm run backup` | Make a backup now (local folder and S3 if configured) |
| `npm run restore -- <file>` | Restore a backup (see ADMIN_GUIDE.md, "Restoring a backup") |
| `npm test` | Unit and integration tests (needs a test database, below) |
| `npm run typecheck` / `lint` | TypeScript and ESLint |

## Tests

Tests run against a real database so that permissions, isolation and money calculations are tested
end to end. Point `TEST_DATABASE_URL` at an empty PostgreSQL database (default
`postgresql://pms:pms@localhost:5432/pms_test`); the test setup creates the tables.

```sh
npm test
```

| File | Covers |
|---|---|
| `rent.test.ts` | Rent schedules for every frequency, pro-rating, balances, overdue, advance payments |
| `permissions.test.ts` | The role permission matrix |
| `action-permissions.test.ts` | Real server actions called as each role (caretaker, manager, owner, signed out, disabled) |
| `isolation.test.ts` | One client organisation can never read or change another's data |
| `maintenance.test.ts` | Job workflow, repair costs flowing into expenses, preventive schedules |
| `finance.test.ts` | Income, expenses and profit per property and per month |
| `reminders.test.ts` | Reminder rules, who is notified, de-duplication, SMS/email logging |
| `reports.test.ts` | Report figures and PDF/Excel/CSV output |
| `import.test.ts` | Column mapping, validation and import of properties, tenants, leases and payments |
| `backup.test.ts` | Backup, wipe and restore with identical data and files; encryption |
| `portal.test.ts`, `renewal.test.ts` | Tenant portal access and early lease renewals |
| `totp.test.ts` | Two-step sign-in codes |

## Project layout

```
app/(auth)        sign-in and two-step verification
app/(app)         the staff app: dashboard, properties, tenants, leases, rent, expenses,
                  finances, repairs, inspections, preventive plan, contractors, reports,
                  import & export, notifications, settings (users, backups, audit log ...)
app/portal        tenant portal (only when TENANT_PORTAL_ENABLED=true)
app/api           file downloads, receipts, statements, reports, exports, backups, health
lib/              business logic: db (organisation-scoped Prisma), permissions, session,
                  domain/ (rent maths), services/, jobs/ (worker), notify/, reports/,
                  import/, export/, backup, storage, pdf, audit
prisma/           schema.prisma and seed.ts (demo data)
scripts/          worker, backup, restore, org:create, first-run (Docker), prisma-provider
docker/           container entrypoint
tests/            vitest suites
```

## Decisions

The main decisions are listed with their reasons in [PLAN.md](PLAN.md#2-key-decisions). The ones
that matter most when operating the system:

* **Multi-client isolation.** All clients share one database. Every business table has an
  `organizationId`, and application code only reaches the database through `scopedDb(orgId)`
  (`lib/db.ts`), a Prisma extension that adds the organisation filter to every read, update and
  delete and sets it on every create. The organisation comes from the signed-in user's database
  record, never from the browser. `tests/isolation.test.ts` and
  `tests/action-permissions.test.ts` check that another client's records cannot be read or
  changed. A client that needs physical separation can be given its own deployment.
* **Permissions are enforced on the server.** Every server action and API route calls
  `requirePermission()`; caretakers are further limited to the properties assigned to them.
  Hiding buttons in the interface is only a convenience.
* **Money** is stored as whole pesewas (integers), so balances never suffer rounding errors.
* **Dates** for leases and rent are calendar dates; "today" is worked out in the client's timezone.
* **Balances** are always computed from charges minus payments (oldest charge paid first), never
  stored, so they cannot drift.
* **Early renewals.** Renewing a lease before it ends keeps the current lease active until its
  end date; it is marked "Renewed" by the daily job once the new lease takes over.
* **Backups** are database-independent ZIP files (every table plus uploaded files), optionally
  encrypted, kept locally and/or on S3-compatible storage. They contain every client's data, so
  only platform administrators can download them in the app.
* **Notifications** never fail silently: every in-app, email, SMS and WhatsApp attempt is logged
  with its result. Email uses SMTP; SMS/WhatsApp go through a provider interface with a generic
  webhook provider so any Ghanaian or international gateway can be connected without code changes.
* **Tenant portal** is off by default (`TENANT_PORTAL_ENABLED=false`).
* **Docker image** is based on `node:22-alpine` (it already includes OpenSSL for Prisma) and runs
  both the web app and the worker. The database schema is applied with `prisma db push` on start,
  which refuses changes that would lose data.

## Security notes

Passwords are hashed with bcrypt; sign-in is rate limited and accounts lock after repeated
failures; Owners can turn on two-step verification; sessions end when a user is disabled or their
password changes; uploads are type-checked and served only to signed-in users of the same client;
CSV exports are protected against spreadsheet formula injection; security headers (CSP, HSTS,
X-Frame-Options) are set; sensitive actions are written to the audit log. Details and the remaining
`npm audit` advisories are in ADMIN_GUIDE.md, "Security".
