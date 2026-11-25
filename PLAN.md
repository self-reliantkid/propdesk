# PropertyDesk – Build Plan & Architecture

PropertyDesk is a property management system for small and mid-size property owners,
sold as a managed service by a team of two construction engineers and one IT specialist.
This document records the architecture, data model, folder structure, build order and the
key decisions taken while building it.

## 1. Architecture

```
 Browser / PWA (phone, tablet, desktop)
        │  HTTPS
        ▼
 ┌──────────────────────────── Next.js 15 (App Router, TypeScript) ────────────────────────────┐
 │ middleware.ts      → session gate, CSRF origin check on API mutations, security headers       │
 │ app/(app)/...      → server components (read)   + server actions (write, zod-validated)      │
 │ app/portal/...     → tenant portal (feature flag TENANT_PORTAL_ENABLED)                       │
 │ app/api/...        → file download/upload, PDF, CSV/Excel/ZIP export, Auth.js handlers        │
 │ lib/auth           → Auth.js v5 (credentials, bcrypt, JWT session, TOTP 2FA, rate limiting)  │
 │ lib/permissions    → role → permission matrix, requirePermission(), property-assignment scope │
 │ lib/db             → Prisma client + organisation-scoped client extension (multi-client)      │
 │ lib/domain         → pure business logic: rent schedule, balances, overdue, profit, imports   │
 │ lib/notify         → notification layer (in-app + email; SMS/WhatsApp provider interface)    │
 │ lib/storage        → secure uploads (magic-byte type check, size limits, private storage)    │
 └───────────────────────────────────────────────────────────────────────────────────────────────┘
        │ Prisma ORM                                   ▲
        ▼                                              │ same lib/ code
 PostgreSQL (default)  or  SQLite (DB_PROVIDER=sqlite) │
                                                       │
 worker (node-cron, `npm run worker`) ─────────────────┘
   • generate rent charges     • rent-due / overdue reminders   • lease expiry / insurance / inspection reminders
   • preventive maintenance task generation                     • scheduled backups (local path or S3) + retention
```

* **Rendering model:** server components query the database directly through the
  organisation-scoped client; mutations go through server actions. Every action calls
  `requirePermission()` first, so permissions are enforced on the server, never only in the UI.
* **Worker:** a separate long-running Node process (also a service in `docker-compose.yml`) runs
  cron jobs. It is idempotent: every job can be re-run safely (charges and notifications are
  de-duplicated with unique keys), so a missed or doubled run never loses or duplicates data.

## 2. Key decisions

| Topic | Decision | Why |
|---|---|---|
| Multi-client | **Shared database, `organizationId` on every business row**, enforced by a Prisma client extension (`scopedDb(orgId)`) that injects the organisation filter into every query and the organisation id into every create. Per-deployment isolation is still possible (one org per deployment). | One deployment serves many clients cheaply (important for a 3-person service team), while the extension makes it impossible to forget the filter in application code. Integration tests prove one org cannot read another's data. |
| SQLite option | `DB_PROVIDER=sqlite` switches `prisma/schema.prisma` provider via `scripts/prisma-provider.mjs`. Schema avoids provider-specific features (no native enums, no Json columns). | Lets a single owner run it on one small machine without Postgres. |
| Money | Integer **minor units** (pesewas/cents) everywhere. | No floating point errors in balances. |
| Dates | Lease/charge dates stored as UTC midnight of the local calendar date; "today" computed in the org timezone (default Africa/Accra). | Due dates never shift by a day because of timezones. |
| Enums | Stored as strings, validated with zod + TypeScript unions. | Portable across Postgres and SQLite. |
| Balances | Computed from charges − payments, allocated FIFO to the oldest charge (pure function, unit-tested). Advance payments become credit. | Simple, auditable, no stored running totals to drift. |
| Auth | Auth.js v5 credentials provider, bcrypt (cost 12), JWT session cookie (httpOnly, sameSite=lax, secure in prod), `sessionVersion` on user so disabling a user or changing a password kills existing sessions. Login rate limiting via a `LoginAttempt` table. Optional TOTP 2FA (any authenticator app) for Owners. | Works without external services; DB-backed rate limit works across processes. |
| CSRF | Server actions: Next.js built-in Origin/Host check. Auth.js: its own CSRF token. API routes: middleware rejects non-GET requests whose `Origin` doesn't match the host. | Defence in depth without custom tokens on every form. |
| Uploads | Stored outside `public/` under `UPLOAD_DIR` with random names; type checked by magic bytes (PDF, JPEG, PNG, WEBP, HEIC), size limit `MAX_UPLOAD_MB`; served only through an authenticated route that checks the organisation and the caretaker's property assignment. | Prevents type spoofing, path traversal and cross-client access. |
| Backups | App-level **logical backups**: every table exported as JSON + all uploaded files in one ZIP, written to a local path and/or S3-compatible storage, with retention. `scripts/restore.ts` restores a ZIP into an empty or existing database (wipe + insert in dependency order). | Same format for Postgres and SQLite, can restore across them, and it is testable (a test performs backup → wipe → restore → compare). `pg_dump` is documented as an extra for Postgres. |
| PDF | `pdfkit` on the server (receipts, monthly/yearly reports, survey report). | Pure JS, no headless browser needed. |
| Spreadsheets | `exceljs` (xlsx read/write), `papaparse` (CSV). | Maintained, no known vulnerabilities (unlike the npm `xlsx` package). |
| Notifications | `Notifier` with pluggable `Channel`s: `inApp`, `email` (nodemailer/SMTP), `sms` and `whatsapp` stubs with a provider interface. Every attempt is written to `Notification` with status SENT / FAILED / SKIPPED and a reason — nothing is silently dropped. | Meets "log every notification", easy to add Twilio/Hubtel/etc later. |
| UI | Tailwind CSS v4 + shadcn/ui components (copied into `components/ui`), native `<select>` for mobile friendliness, recharts for charts, plain-language labels. | Accessible, simple for non-technical owners. |
| PWA | `app/manifest.ts`, icons, and a small service worker providing an offline fallback page. | Installable on phones. |
| Lease renewals | Renewing early keeps the current lease ACTIVE until its end date; the daily job marks it RENEWED once the new lease takes over. | The tenant keeps a current lease for reminders, rent charges and the portal until the renewal starts. |
| Deployment | One Docker image (`node:22-alpine`, which already has OpenSSL for Prisma) runs the app or the worker; `prisma db push` on start (refuses data loss); `scripts/first-run.ts` seeds demo data or the first organisation on an empty database. | One command to start, no system packages to download, safe repeated starts. |
| Tenant portal | Separate route group `/portal`, role `TENANT`, behind `TENANT_PORTAL_ENABLED=false` by default. Tenants only see their own leases, balance, receipts and repair requests. | Optional extra as in the proposal. |

## 3. Roles & permissions

| Permission | Owner | Manager | Caretaker | Tenant (portal) |
|---|:-:|:-:|:-:|:-:|
| View properties / units | all | all | assigned only | – |
| Edit properties / units | ✓ | ✓ | – | – |
| Tenants & leases | ✓ | ✓ | – | own only |
| Rent: record payments, receipts | ✓ | ✓ | – | own receipts |
| Maintenance: log + update | ✓ | ✓ | assigned properties | submit own |
| Maintenance costs / quotes | ✓ | ✓ | – | – |
| Contractors | ✓ | ✓ | view | – |
| Inspections & preventive schedules | ✓ | ✓ | carry out on assigned | – |
| Expenses | ✓ | ✓ | – | – |
| Sensitive financial reports (profit, income vs expense) | ✓ | – | – | – |
| Operational reports (rent collection, occupancy, maintenance) | ✓ | ✓ | – | – |
| Import / export / backups | ✓ | – | – | – |
| Users & settings | ✓ | – | – | – |
| Audit log | ✓ | – | – | – |

## 4. Data model (summary)

`Organization` (currency, date format, timezone, reminder lead times) ─┬─ `User` (role, active, 2FA, sessionVersion) ── `PropertyAssignment`
                                                                       ├─ `Property` ─┬─ `UtilityAccount`
                                                                       │              ├─ `Unit` ── `Lease` ─┬─ `Charge`
                                                                       │              │                     └─ `Payment`
                                                                       │              ├─ `MaintenanceJob` ── `MaintenanceUpdate`
                                                                       │              ├─ `Inspection` ── `InspectionItem`
                                                                       │              ├─ `PreventiveSchedule`
                                                                       │              └─ `Expense` (optionally linked 1:1 to a MaintenanceJob)
                                                                       ├─ `Tenant` ── `Lease` (history kept; renewal links `previousLeaseId`)
                                                                       ├─ `Contractor` (performance computed from jobs)
                                                                       ├─ `DefectCategory`, `InspectionTemplate` ── `InspectionTemplateItem`
                                                                       ├─ `Document` (polymorphic attachments: photos, signed leases, quotes, receipts)
                                                                       ├─ `Notification` (every in-app/email/SMS attempt + status)
                                                                       └─ `AuditLog`
Deployment level: `LoginAttempt`, `BackupRecord`.

## 5. Folder structure

```
app/
  (auth)/login                       sign-in (password, then two-step code when enabled)
  (app)/dashboard                    dashboard
  (app)/properties[/id][/units/id]   property register
  (app)/tenants, (app)/leases        tenants & leases
  (app)/rent                         rent ledger, payments, overdue list
  (app)/maintenance, contractors, inspections, schedules
  (app)/expenses, (app)/finances     expenses and profit
  (app)/notifications                notification centre
  (app)/reports                      monthly / yearly reports
  (app)/data                         import wizard + export
  (app)/settings                     org settings, users, categories, templates, backups, audit log, 2FA
  portal/                            tenant portal (feature flag)
  api/                               auth, files, pdf, exports
components/ (ui/ = shadcn, plus app components)
lib/ (auth, db, permissions, domain/, notify/, storage, backup, import, pdf, audit, format, validation)
prisma/ (schema.prisma, seed.ts)
scripts/ (worker.ts, backup.ts, restore.ts, create-org.ts, reset-password.ts, first-run.ts, prisma-provider.mjs)
docker/ (entrypoint.sh)
tests/ (unit + integration, vitest)
```

## 6. Build order (as requested)

1. Project setup, auth, roles, base layout
2. Property register and units
3. Tenants and leases
4. Rent tracking and receipts
5. Maintenance, contractors, inspections and preventive schedules
6. Expenses and finances
7. Reminders and notifications
8. Dashboard and reports
9. Import/export
10. Backups, security hardening, audit log
11. Tenant portal (feature-flagged)
12. Tests, seed data, documentation, final polish

After each phase: type-check, lint, run tests, build, start the app and smoke-test, then commit.

**Status:** all 12 phases complete. See [FEATURES.md](FEATURES.md) for the feature-by-feature map
and what still needs configuration.
