// Small helpers for list pages (search, sorting, pagination) that work on Postgres and SQLite.
import { env } from "./env";

/** Case-insensitive "contains" filter. SQLite LIKE is already case-insensitive for ASCII. */
export function ci(q: string) {
  return env.dbProvider === "postgresql" ? { contains: q, mode: "insensitive" as const } : { contains: q };
}

export type SearchParams = Promise<Record<string, string | string[] | undefined>>;

export function sp(params: Record<string, string | string[] | undefined>, key: string): string {
  const v = params[key];
  return (Array.isArray(v) ? v[0] : v) ?? "";
}

export const PAGE_SIZE = 50;

export function pageOf(params: Record<string, string | string[] | undefined>) {
  const n = Number(sp(params, "page")) || 1;
  return { page: Math.max(1, n), skip: (Math.max(1, n) - 1) * PAGE_SIZE, take: PAGE_SIZE };
}
