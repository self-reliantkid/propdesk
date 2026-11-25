process.env.DATABASE_URL =
  process.env.TEST_DATABASE_URL ??
  ((process.env.DB_PROVIDER ?? "postgresql") === "sqlite" ? "file:./test.db" : "postgresql://pms:pms@localhost:5432/pms_test?schema=public");
process.env.AUTH_SECRET = process.env.AUTH_SECRET ?? "test-secret-test-secret-test-secret";
process.env.UPLOAD_DIR = "./tests/.tmp/uploads";
process.env.BACKUP_LOCAL_DIR = "./tests/.tmp/backups";
process.env.SMTP_HOST = "";
