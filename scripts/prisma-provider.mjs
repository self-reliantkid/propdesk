// Switches the Prisma datasource provider between postgresql and sqlite based on DB_PROVIDER.
// Prisma needs the provider written literally in schema.prisma, so we rewrite that one line.
import fs from "node:fs";
import path from "node:path";

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
// Load .env if present (very small parser, no dependency needed)
for (const f of [".env", ".env.local"]) {
  const p = path.join(root, f);
  if (!fs.existsSync(p)) continue;
  for (const line of fs.readFileSync(p, "utf8").split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*"?([^"]*)"?\s*$/);
    if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2];
  }
}
const provider = (process.env.DB_PROVIDER || "postgresql").toLowerCase() === "sqlite" ? "sqlite" : "postgresql";
const schemaPath = path.join(root, "prisma", "schema.prisma");
if (!fs.existsSync(schemaPath)) process.exit(0);
const schema = fs.readFileSync(schemaPath, "utf8");
const next = schema.replace(/(datasource db \{[^}]*provider\s*=\s*)"(postgresql|sqlite)"/, `$1"${provider}"`);
if (next !== schema) {
  fs.writeFileSync(schemaPath, next);
  console.log(`[prisma-provider] datasource provider set to ${provider}`);
}
