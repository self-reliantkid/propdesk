# Feature checklist

Every requested feature and where it is implemented. Paths are relative to the repository root.
"Staff app" pages are under `app/(app)/`. Status: **Done**, **Config** (works once a setting is
filled in), **Partial** (see notes).

## Platform

| Feature | Status | Where |
|---|---|---|
| Next.js App Router, TypeScript, Tailwind, shadcn/ui | Done | `app/`, `components/ui/` |
| PostgreSQL + Prisma, docker-compose | Done | `prisma/schema.prisma`, `docker-compose.yml` |
| SQLite via env flag | Done | `DB_PROVIDER=sqlite`, `scripts/prisma-provider.mjs` |
| Email/password sign-in (Auth.js) | Done | `auth.ts`, `auth.config.ts`, `app/(auth)/login/` |
| Two-step sign-in (TOTP) | Done | `lib/totp.ts`, `app/(app)/account/`, `app/(auth)/login/login-form.tsx` |
| PWA (installable, offline page) | Done | `app/manifest.ts`, `public/sw.js`, `app/offline/` |
| Background jobs (node-cron) | Done | `scripts/worker.ts`, `lib/jobs/` |
| PDF output | Done | `lib/pdf.ts`, `lib/reports/{receipt,render,survey}.ts` |
| CSV/Excel import and export | Done | `lib/import/`, `lib/export/`, `app/(app)/data/` |
| SMTP email | Config | `lib/notify/channels.ts` (`SMTP_*`) |
| SMS/WhatsApp, pluggable | Config | `lib/notify/channels.ts` (`SMS_PROVIDER`, `WHATSAPP_PROVIDER`, webhook provider) |
| GHS currency, Africa/Accra timezone defaults | Done | `lib/env.ts`, `lib/money.ts`, `lib/dates.ts`; per-organisation in Settings |
| Responsive / mobile layout | Done | `components/app-shell.tsx`; checked at 390 px on every page |

## Roles, permissions and audit

| Feature | Status | Where |
|---|---|---|
| Owner, Manager, Caretaker roles | Done | `lib/permissions.ts` (matrix), `lib/constants.ts` |
| Server-side enforcement on every action and API route | Done | `requirePermission()` in `lib/session.ts`; `tests/action-permissions.test.ts` |
| Caretakers limited to assigned properties | Done | `PropertyAssignment`, `assertPropertyAccess` in `lib/session.ts` |
| User management (add, disable, reset, assign) | Done | `app/(app)/settings/users/` |
| Audit log of changes, sign-ins, exports, backups | Done | `lib/audit.ts`, `app/(app)/settings/audit/` |

## Module 1: Property register

| Feature | Status | Where |
|---|---|---|
| Properties with address, GPS, type, size, year, purchase, insurance | Done | `app/(app)/properties/` |
| Units with size, rooms, rent, status | Done | `app/(app)/properties/[id]/units/[unitId]/`, `saveUnit` in `properties/actions.ts` |
| Utility accounts (ECG, water, rates) | Done | `addUtilityAccount` in `properties/actions.ts` |
| Documents and photos per property/unit | Done | `components/documents.tsx`, `lib/storage.ts`, `app/api/files/[id]/` |
| Archive and delete with safety checks | Done | `setPropertyArchived`, `deleteProperty` |

## Module 2: Tenants and leases

| Feature | Status | Where |
|---|---|---|
| Tenant records with ID, employer, emergency contact, documents | Done | `app/(app)/tenants/` |
| Leases with dates, rent, frequency (weekly to yearly), deposit | Done | `app/(app)/leases/`, `lib/services/leases.ts` |
| Renewal (history linked), early termination with pro-rating, deposit outcome | Done | `renewLease`, `terminateLease` in `leases/actions.ts`; `tests/renewal.test.ts` |
| Lease status kept current automatically | Done | `refreshLeaseStatus` in `lib/services/leases.ts`, daily job |
| Tenant history and statement PDF | Done | `components/lease-history.tsx`, `app/api/statements/[tenantId]/` |

## Module 3: Rent tracking

| Feature | Status | Where |
|---|---|---|
| Automatic rent charges per period | Done | `lib/domain/rent.ts` (`rentPeriods`), `syncLeaseCharges` |
| Payments: full, part, advance; methods incl. mobile money | Done | `app/(app)/rent/pay/`, `lib/services/payments.ts` |
| Balances (oldest charge first), credit, overdue days | Done | `summarizeBalance` in `lib/domain/rent.ts`; `tests/rent.test.ts` |
| Numbered receipts (PDF), email/SMS receipt | Done/Config | `lib/reports/receipt.ts`, `app/api/receipts/[id]/`, `notifyPaymentReceived` |
| Late payer list, all balances, payments list | Done | `app/(app)/rent/` |
| Cancel (void) a payment with reason; extra charges | Done | `voidPayment`, `addCharge` in `rent/actions.ts` |

## Module 4: Maintenance

| Feature | Status | Where |
|---|---|---|
| Repair jobs with category, defect type, location, urgency | Done | `app/(app)/maintenance/`, `lib/services/maintenance.ts` |
| Workflow reported → assessed → quoted → approved → in progress → completed → closed, with history | Done | `changeJobStatus` in `maintenance/actions.ts`, `lib/domain/maintenance.ts` |
| Contractors, quotes, costs, ratings and performance | Done | `app/(app)/contractors/` |
| Before/after photos, quotes, invoices | Done | `components/documents.tsx` |
| Completed job cost becomes an expense automatically | Done | `syncJobExpense`; `tests/maintenance.test.ts` |
| Emergency jobs highlighted and notified | Done | `notifyJobChanged` in `lib/notify/events.ts` |

## Module 5: Inspections and preventive maintenance

| Feature | Status | Where |
|---|---|---|
| Checklist templates (condition survey, move-in/out, roof, electrical) | Done | `lib/defaults.ts`, `app/(app)/settings/templates/` |
| Inspections with ratings, notes, photos, repair-needed and estimates | Done | `app/(app)/inspections/` |
| Turn findings into repair jobs | Done | `inspections/actions.ts` |
| Inspection PDF report | Done | `lib/reports/survey.ts`, `app/api/reports/survey/` |
| Preventive schedules creating jobs/inspections ahead of time | Done | `app/(app)/schedules/`, `lib/services/preventive.ts` |
| Editable defect categories | Done | `app/(app)/settings/categories/` |

## Module 6: Expenses and profit

| Feature | Status | Where |
|---|---|---|
| Expenses by property/unit and category, with receipts | Done | `app/(app)/expenses/` |
| Profit per property and month, charts | Done | `app/(app)/finances/`, `lib/services/finance.ts`, `components/charts.tsx`; `tests/finance.test.ts` |

## Module 7: Reminders and notifications

| Feature | Status | Where |
|---|---|---|
| Rent due, overdue, lease expiry, insurance, inspection and job-due reminders | Done | `lib/jobs/reminders.ts`; `tests/reminders.test.ts` |
| In-app notification centre | Done | `app/(app)/notifications/` |
| Email to staff (opt-out per user) | Config | `lib/notify/index.ts`, `app/(app)/account/` |
| Tenant reminders by SMS/WhatsApp/email (opt-in per organisation) | Config | `remindTenants` in Settings → Organisation |
| Every attempt logged with status and reason; no duplicates | Done | `Notification` model, `deliver()` in `lib/notify/index.ts`, `app/(app)/settings/notifications/` |

## Module 8: Dashboard and reports

| Feature | Status | Where |
|---|---|---|
| Role-aware dashboard (rent, overdue, occupancy, repairs, leases ending, upcoming, payments) | Done | `app/(app)/dashboard/page.tsx` |
| Monthly/yearly reports: rent, occupancy, maintenance, expenses, profit | Done | `lib/reports/data.ts`, `app/(app)/reports/`; `tests/reports.test.ts` |
| PDF, Excel and CSV output | Done | `lib/reports/render.ts`, `app/api/reports/` |

## Module 9: Import and export

| Feature | Status | Where |
|---|---|---|
| Import wizard: properties, units, tenants, leases, payments; column mapping, preview, validation | Done | `app/(app)/data/import-wizard.tsx`, `lib/import/`; `tests/import.test.ts` |
| Templates | Done | `app/api/import/template/` |
| Export any table (Excel/CSV) or everything (ZIP); formula-injection safe | Done | `lib/export/tables.ts`, `app/api/export/` |

## Module 10: Security and backups

| Feature | Status | Where |
|---|---|---|
| Password hashing, sign-in rate limit, session revocation | Done | `lib/login.ts`, `auth.ts` |
| Rate limits on sensitive actions | Done | `lib/rate-limit.ts` |
| CSRF, security headers (CSP, HSTS) | Done | `middleware.ts`, `next.config.ts` |
| Safe uploads (content type check, size limit, private storage) | Done | `lib/storage.ts` |
| Scheduled backups (all tables + files), retention | Done | `lib/backup.ts`, `lib/jobs/backup-hook.ts`; `tests/backup.test.ts` |
| Backup encryption | Config | `BACKUP_ENCRYPTION_KEY` |
| Off-site backups to S3-compatible storage | Config | `BACKUP_S3_*` |
| Restore (CLI, with safety backup) | Done | `scripts/restore.ts`; ADMIN_GUIDE.md §5 |
| Backups page, platform-admin-only download | Done | `app/(app)/settings/backups/`, `app/api/backups/[name]/` |

## Module 11: Tenant portal (off by default)

| Feature | Status | Where |
|---|---|---|
| Feature flag | Done | `TENANT_PORTAL_ENABLED` |
| Owner creates/resets/disables tenant logins | Done | `app/(app)/tenants/[id]/portal-access.tsx`, `managePortalAccount` |
| Tenant sees own lease, balance, receipts | Done | `app/portal/page.tsx`, `lib/portal.ts` |
| Tenant reports repairs with photos and follows status | Done | `app/portal/repairs/`; `tests/portal.test.ts` |

## Module 12: Multi-client isolation

| Feature | Status | Where |
|---|---|---|
| One installation, many client organisations | Done | `Organization` model, `scripts/create-org.ts` |
| Organisation filter enforced on every query | Done | `scopedDb()` in `lib/db.ts`; `tests/isolation.test.ts` |
| Per-organisation currency, timezone, date format, receipt numbering, reminders | Done | `app/(app)/settings/organization/` |

## Delivery

| Item | Status | Where |
|---|---|---|
| PLAN.md, README.md, USER_GUIDE.md, ADMIN_GUIDE.md | Done | repository root |
| Demo data (3 properties, 12 units, 10 tenants, leases, a year of payments, repairs, inspections, expenses, contractors, preventive plan) | Done | `prisma/seed.ts` |
| Tests | Done | `tests/` (unit and integration, real database) |
| `.env.example` | Done | repository root |
| Docker image, compose file, one-command start | Done | `Dockerfile`, `docker-compose.yml`, `start.sh`, `docker/entrypoint.sh`, `scripts/first-run.ts` |
| Admin tools: create organisation, reset password, backup, restore | Done | `scripts/` |

## Partial, or needs configuration before going live

* **Email** sends nothing until `SMTP_*` is set. Until then emails are logged as skipped.
* **SMS and WhatsApp** need a gateway. PropertyDesk posts each message to `TEXT_WEBHOOK_URL`; you
  connect that to Hubtel, Arkesel, mNotify, Twilio or the WhatsApp Business API (a small bridge
  or an n8n/Make flow). No gateway is built in, and delivery receipts are not tracked.
* **Off-site backups** need S3 credentials; **encryption** needs `BACKUP_ENCRYPTION_KEY`.
* **HTTPS** must be provided by a reverse proxy (Caddy or nginx) in front of the app.
* **Tenant portal** is off until `TENANT_PORTAL_ENABLED=true`.
* **Offline use** is limited to an offline notice page; data entry needs a connection.
* **Schema changes** are applied with `prisma db push` (safe: it refuses data loss) rather than
  versioned migration files. Switch to `prisma migrate` if you need reviewed migration history.
* **Rate limits** other than sign-in are kept in memory per app process.
* **Online rent collection** (tenants paying through the app) is not included; payments are recorded
  by staff.
