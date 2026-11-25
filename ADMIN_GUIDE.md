# PropertyDesk administrator guide

For the person who installs PropertyDesk, adds client organisations, connects email and SMS, and
looks after backups and security. For everyday use of the app see [USER_GUIDE.md](USER_GUIDE.md).

## 1. What runs where

| Part | What it does | How it runs |
|---|---|---|
| Web app | Everything people see and do | `npm start` or the `app` container, port 3000 |
| Worker | Daily jobs: lease status, rent charges, preventive maintenance, reminders; scheduled backups | `npm run worker` or the `worker` container |
| Database | PostgreSQL 14+ (recommended) or SQLite | `db` container, or your own server |
| Files | Uploaded photos and documents (`UPLOAD_DIR`) and backups (`BACKUP_LOCAL_DIR`) | Docker volumes `uploads` and `backups` |

The worker must be running for reminders, rent charges and scheduled backups. If it was down, it
catches up on start: when today's daily run has not happened yet, it runs straight away.

## 2. Installing

### With Docker (recommended)

```sh
git clone <repository> propertydesk && cd propertydesk
./start.sh --no-demo
```

`start.sh` creates `.env` with a random `AUTH_SECRET` and database password on the first run, then
runs `docker compose up -d --build`. Edit `.env` (section 4) and run `docker compose up -d` again to
apply changes.

### Without Docker

1. Install Node.js 20+ and PostgreSQL. Create a database and user.
2. `cp .env.example .env`, set `DATABASE_URL`, `AUTH_SECRET` (`openssl rand -base64 32`) and `APP_URL`.
3. `npm ci && npm run db:push && npm run build`
4. Run `npm start` and `npm run worker` as services (systemd or pm2) so they restart on reboot.

### HTTPS

Always put the app behind HTTPS in production, for example with Caddy:

```
propertydesk.example.com {
    reverse_proxy localhost:3000
}
```

Set `APP_URL` and `AUTH_URL` to the public `https://` address. Links in emails and the CSRF origin
check use them.

## 3. Client organisations and users

Each client is an **organisation** with its own properties, tenants, money, users and settings.
Clients never see each other's data (see README, "Multi-client isolation").

* **New client:** `npm run org:create -- --name "Mensah Properties" --owner-name "Kofi Mensah" --email kofi@example.com --password "TempPass123"`
  (with Docker, prefix with `docker compose exec app`). The owner must change the password at first sign-in.
* **More users:** the client's Owner adds Managers and Caretakers in **Settings → Users**, and
  assigns caretakers to properties.
* **Locked out user or lost two-step device:** another Owner of the same client can use
  **Settings → Users → Reset password**. If nobody can sign in, reset it on the server:
  `npm run user:reset-password -- --email kofi@example.com --password "TempPass123" --disable-2fa`
  (with Docker, prefix with `docker compose exec app`). The user must choose a new password at
  next sign-in; the reset is written to the audit log.
* **First start without demo data:** set `INITIAL_ORG_NAME`, `INITIAL_OWNER_NAME`,
  `INITIAL_OWNER_EMAIL` and `INITIAL_OWNER_PASSWORD` in `.env` before the first start, or use
  `org:create` afterwards.

## 4. Configuration (.env)

Every setting is described in `.env.example`. The important ones:

| Setting | Purpose |
|---|---|
| `DATABASE_URL`, `DB_PROVIDER` | Database connection; `postgresql` or `sqlite` |
| `AUTH_SECRET` | Signs sign-in sessions. Changing it signs everybody out. Keep it secret. |
| `APP_URL`, `AUTH_URL` | Public address of the app |
| `SESSION_MAX_AGE_HOURS` | How long a sign-in lasts (default 12) |
| `LOGIN_MAX_ATTEMPTS`, `LOGIN_WINDOW_MINUTES` | Failed sign-ins allowed per email and IP before a temporary block |
| `UPLOAD_DIR`, `MAX_UPLOAD_MB` | Where uploads are stored and the size limit |
| `DEFAULT_CURRENCY`, `DEFAULT_TIMEZONE`, `DEFAULT_DATE_FORMAT` | Defaults for new organisations |
| `JOBS_TIMEZONE`, `REMINDER_CRON` | When the daily jobs run (default 07:00 Accra time) |
| `TENANT_PORTAL_ENABLED` | Switches the tenant portal on for the whole installation |

### Email (SMTP)

```env
SMTP_HOST=smtp.example.com
SMTP_PORT=587
SMTP_SECURE=false          # true for port 465
SMTP_USER=...
SMTP_PASSWORD=...
SMTP_FROM="PropertyDesk <no-reply@example.com>"
```

Any SMTP service works (Google Workspace, Microsoft 365, Zoho, Mailgun, Brevo, Amazon SES).
`SMTP_HOST=console` prints emails to the log instead of sending them, for testing. With
`SMTP_HOST` empty, email is off: in-app notifications still work and every skipped email is logged.
Owners can send a test email from **Settings → Notifications**.

### SMS and WhatsApp

```env
SMS_PROVIDER=webhook        # none | console | webhook
WHATSAPP_PROVIDER=webhook
TEXT_WEBHOOK_URL=https://your-bridge.example.com/send
TEXT_WEBHOOK_TOKEN=a-long-random-token
```

With `webhook`, PropertyDesk sends each message as

```http
POST TEXT_WEBHOOK_URL
Authorization: Bearer TEXT_WEBHOOK_TOKEN
Content-Type: application/json

{"channel": "SMS", "to": "+233244123456", "text": "Hello Akosua, ..."}
```

and treats any 2xx reply as sent. Point it at a small bridge (for example an n8n, Make or Zapier
flow, or a few lines of code) that calls your gateway: Hubtel, Arkesel, mNotify, Twilio, or the
WhatsApp Business API. To add a provider directly, implement `TextProvider` in
`lib/notify/channels.ts` and register it. `console` prints messages to the log for testing.

Messages to tenants are only sent when the client switches on **Settings → Organisation →
Send reminders to tenants**. Every attempt, sent or not, is listed in **Settings → Notifications**
with its status and the reason for any failure.

## 5. Backups

A backup is one ZIP file containing every table (all clients) and all uploaded files. It works the
same for PostgreSQL and SQLite and can be restored into either.

| Setting | Purpose |
|---|---|
| `BACKUP_SCHEDULE` | `daily`, `weekly` or `off` |
| `BACKUP_TIME` | Cron time (default `0 2 * * *`, 02:00) |
| `BACKUP_LOCAL_DIR` | Folder for backup files |
| `BACKUP_RETENTION_COUNT` | How many backups to keep (older ones are deleted locally and in S3) |
| `BACKUP_ENCRYPTION_KEY` | Optional passphrase; files are encrypted with AES-256-GCM. **Without the key a backup cannot be restored. Store it in a password manager, not only on the server.** |
| `BACKUP_S3_*` | Optional off-site copy to any S3-compatible storage (AWS S3, Backblaze B2, Wasabi, Cloudflare R2, MinIO) |
| `PLATFORM_ADMIN_EMAILS` | Comma-separated Owner emails allowed to download backups in the app |

Backups hold every client's data, so in the app they can only be downloaded by the accounts in
`PLATFORM_ADMIN_EMAILS` (or by Owners when the installation has a single organisation). Other
Owners can export their own organisation's data from **Import & export**.

Make a backup now with `npm run backup` (Docker: `docker compose exec app npm run backup`), or from
**Settings → Backups**. Keep at least one copy off the server: configure S3, or copy the backups
volume elsewhere regularly. For PostgreSQL you can also run `pg_dump` as an extra safety net.

### Restoring a backup

Restoring **replaces all data and uploaded files** with the backup's contents.

1. Stop the app and the worker: `docker compose stop app worker` (or stop both services).
2. List backups: `npm run restore -- --list`
3. Restore:
   * from a local file: `npm run restore -- ./backups/propertydesk-backup-20260101-020000-abc123.zip`
   * from S3: `npm run restore -- --from-s3 propertydesk-backup-20260101-020000-abc123.zip`

   You will be asked to type `RESTORE`. A safety backup of the current data is made first unless
   you pass `--no-safety-backup`. Use `--yes` to skip the question in scripts.
4. Start again: `docker compose start app worker`.

With Docker, run the restore in a one-off container that shares the volumes:

```sh
docker compose stop app worker
docker compose run --rm app npm run restore -- /app/backups/<file>.zip
docker compose start app worker
```

To copy a backup file from another machine into the volume:
`docker compose cp ./file.zip app:/app/backups/` (with the app container running, before step 1).

Test a restore on a spare machine from time to time. A backup you have never restored is a hope,
not a backup.

## 6. Upgrading

1. Make a backup.
2. Get the new code (`git pull`) and run `docker compose up -d --build` (without Docker:
   `npm ci && npm run db:push && npm run build`, then restart both services).

On start the app applies schema changes with `prisma db push`. It adds new tables and columns but
refuses changes that would delete data; the app then stops with a message in the log. In that case
read the release notes, back up, and apply the change deliberately with
`npx prisma db push --accept-data-loss` only if you are sure.

## 7. Security

Built in:

* Passwords hashed with bcrypt; minimum length and common-password checks; temporary passwords must
  be changed at first sign-in.
* Sign-in rate limiting per email and IP; optional two-step verification (authenticator app).
* Sessions end immediately when a user is disabled, removed or changes their password.
* Role permissions and caretaker property assignments enforced on the server for every action and
  download; one organisation can never reach another's records.
* Uploads: type checked by content (not just file name), size-limited, stored outside the public
  folder with random names, served only to signed-in users of the same organisation (tenants only
  see photos of their own repair requests).
* Rate limits on password changes, imports, exports, reports, test emails and backup downloads.
* CSRF protection on all forms and API calls; security headers (Content-Security-Policy, HSTS,
  X-Frame-Options, Referrer-Policy).
* CSV and Excel exports are protected against formula injection.
* Audit log of sign-ins, changes to money, leases, users and settings, exports and backups
  (**Settings → Audit log**).

Your responsibilities: HTTPS in front of the app; a strong `AUTH_SECRET` and database password;
firewall so only ports 80/443 are reachable; operating system updates; off-site backups; keeping
`BACKUP_ENCRYPTION_KEY` safe.

The in-memory rate limits (not the sign-in limit, which is stored in the database) are per app
process. If you run several app instances behind a load balancer, each has its own counters.

### Known dependency advisories

`npm audit` reports a few advisories that do not affect PropertyDesk at run time (checked at the
time of writing):

* **Prisma CLI** dependencies (`deepmerge-ts`, `effect`): used only by the `prisma` command during
  setup and schema changes, never with user input.
* **postcss** inside Next.js: used only while building the CSS, with our own stylesheets.
* **uuid** inside exceljs: the advisory concerns a function exceljs does not use.

nodemailer is pinned to a patched version via `overrides` in `package.json`. Run `npm audit` after
upgrading dependencies.

## 8. Health and troubleshooting

* `GET /api/health` returns `{"status":"ok"}` when the app can reach the database (used by the
  Docker health check).
* Logs: `docker compose logs -f app worker`. The worker logs one line per organisation per day with
  the number of charges created, reminders sent and any errors.
* Reminders not arriving: check the worker is running, then **Settings → Notifications** for the
  logged status and reason (for example "SMTP not configured").
* Run today's daily jobs by hand: `npm run worker -- --once`.
