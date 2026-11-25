// Typed access to environment configuration with safe defaults.
function bool(v: string | undefined, def = false) {
  if (v === undefined || v === "") return def;
  return ["1", "true", "yes", "on"].includes(v.toLowerCase());
}
function int(v: string | undefined, def: number) {
  const n = Number(v);
  return Number.isFinite(n) && v !== "" && v !== undefined ? n : def;
}

export const env = {
  get appUrl() {
    return process.env.APP_URL || process.env.AUTH_URL || "http://localhost:3000";
  },
  get dbProvider() {
    return (process.env.DB_PROVIDER || "postgresql").toLowerCase() === "sqlite" ? "sqlite" : "postgresql";
  },
  get sessionMaxAgeHours() {
    return int(process.env.SESSION_MAX_AGE_HOURS, 12);
  },
  get loginMaxAttempts() {
    return int(process.env.LOGIN_MAX_ATTEMPTS, 5);
  },
  get loginWindowMinutes() {
    return int(process.env.LOGIN_WINDOW_MINUTES, 15);
  },
  get uploadDir() {
    return process.env.UPLOAD_DIR || "./data/uploads";
  },
  get maxUploadBytes() {
    return int(process.env.MAX_UPLOAD_MB, 10) * 1024 * 1024;
  },
  get defaultCurrency() {
    return process.env.DEFAULT_CURRENCY || "GHS";
  },
  get defaultTimezone() {
    return process.env.DEFAULT_TIMEZONE || "Africa/Accra";
  },
  get defaultDateFormat() {
    return process.env.DEFAULT_DATE_FORMAT || "dd/MM/yyyy";
  },
  get tenantPortalEnabled() {
    return bool(process.env.TENANT_PORTAL_ENABLED, false);
  },
  smtp: {
    get host() {
      return process.env.SMTP_HOST || "";
    },
    get port() {
      return int(process.env.SMTP_PORT, 587);
    },
    get secure() {
      return bool(process.env.SMTP_SECURE, false);
    },
    get user() {
      return process.env.SMTP_USER || "";
    },
    get password() {
      return process.env.SMTP_PASSWORD || "";
    },
    get from() {
      return process.env.SMTP_FROM || "PropertyDesk <no-reply@example.com>";
    },
  },
  get smsProvider() {
    return process.env.SMS_PROVIDER || "none";
  },
  get whatsappProvider() {
    return process.env.WHATSAPP_PROVIDER || "none";
  },
  backup: {
    get schedule() {
      return (process.env.BACKUP_SCHEDULE || "daily").toLowerCase();
    },
    get time() {
      return process.env.BACKUP_TIME || "0 2 * * *";
    },
    get localDir() {
      return process.env.BACKUP_LOCAL_DIR || "./backups";
    },
    get retentionCount() {
      return int(process.env.BACKUP_RETENTION_COUNT, 14);
    },
    s3: {
      get bucket() {
        return process.env.BACKUP_S3_BUCKET || "";
      },
      get region() {
        return process.env.BACKUP_S3_REGION || "us-east-1";
      },
      get endpoint() {
        return process.env.BACKUP_S3_ENDPOINT || "";
      },
      get accessKeyId() {
        return process.env.BACKUP_S3_ACCESS_KEY_ID || "";
      },
      get secretAccessKey() {
        return process.env.BACKUP_S3_SECRET_ACCESS_KEY || "";
      },
      get prefix() {
        return process.env.BACKUP_S3_PREFIX ?? "propertydesk/";
      },
      get forcePathStyle() {
        return bool(process.env.BACKUP_S3_FORCE_PATH_STYLE, true);
      },
    },
  },
  get jobsTimezone() {
    return process.env.JOBS_TIMEZONE || "Africa/Accra";
  },
  get reminderCron() {
    return process.env.REMINDER_CRON || "0 7 * * *";
  },
};
