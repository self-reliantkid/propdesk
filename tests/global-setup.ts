// Prepares a clean test database before the test run.
// Uses TEST_DATABASE_URL (default: local Postgres "pms_test"). With DB_PROVIDER=sqlite a temp file is used.
import { execSync } from "node:child_process";

export default function setup() {
  const url = process.env.TEST_DATABASE_URL ?? defaultUrl();
  process.env.DATABASE_URL = url;
  execSync("npx prisma db push --skip-generate", {
    stdio: "pipe",
    env: { ...process.env, DATABASE_URL: url, PRISMA_HIDE_UPDATE_MESSAGE: "1" },
  });
}

function defaultUrl() {
  return (process.env.DB_PROVIDER ?? "postgresql") === "sqlite"
    ? "file:./test.db"
    : "postgresql://pms:pms@localhost:5432/pms_test?schema=public";
}
