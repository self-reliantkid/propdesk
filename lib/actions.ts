// Shared result shape and error handling for server actions so every form shows clear,
// friendly messages instead of crashing.
import { z } from "zod";
import { Prisma } from "@prisma/client";
import { PermissionError } from "./permissions";
import { RateLimitError } from "./rate-limit";

export type ActionState = {
  ok?: boolean;
  message?: string;
  error?: string;
  fieldErrors?: Record<string, string>;
  /** echo of submitted values so forms keep what the user typed after an error */
  values?: Record<string, string>;
  redirectTo?: string;
  data?: Record<string, unknown>;
};

export const initialState: ActionState = {};

export class UserError extends Error {
  constructor(message: string, public field?: string) {
    super(message);
    this.name = "UserError";
  }
}

export function formValues(fd: FormData): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of fd.entries()) {
    if (typeof v === "string" && !k.startsWith("$ACTION")) out[k] = v;
  }
  return out;
}

export function parseForm<T extends z.ZodType>(schema: T, fd: FormData | Record<string, unknown>): z.infer<T> {
  const raw = fd instanceof FormData ? formValues(fd) : fd;
  return schema.parse(raw);
}

/** Wraps a server action body: converts known errors into a friendly ActionState. */
export async function handle(fd: FormData | null, fn: () => Promise<ActionState | void>): Promise<ActionState> {
  try {
    const r = await fn();
    return r ?? { ok: true };
  } catch (e) {
    // Let Next.js redirects/notFound propagate.
    if (e && typeof e === "object" && "digest" in e && String((e as { digest: unknown }).digest).startsWith("NEXT_")) throw e;
    const values = fd ? formValues(fd) : undefined;
    if (e instanceof z.ZodError) {
      const fieldErrors: Record<string, string> = {};
      for (const issue of e.issues) {
        const key = issue.path.join(".") || "_";
        if (!fieldErrors[key]) fieldErrors[key] = issue.message;
      }
      return { ok: false, error: "Please check the highlighted fields.", fieldErrors, values };
    }
    if (e instanceof PermissionError || e instanceof RateLimitError) return { ok: false, error: e.message, values };
    if (e instanceof UserError) {
      return { ok: false, error: e.message, fieldErrors: e.field ? { [e.field]: e.message } : undefined, values };
    }
    if (e instanceof Prisma.PrismaClientKnownRequestError) {
      if (e.code === "P2002") return { ok: false, error: "A record with these details already exists.", values };
      if (e.code === "P2003") return { ok: false, error: "This record is linked to other records and cannot be changed this way.", values };
      if (e.code === "P2025") return { ok: false, error: "The record was not found. It may have been deleted.", values };
    }
    console.error("[action] unexpected error", e);
    return { ok: false, error: "Something went wrong on our side. Please try again, or contact support if it keeps happening.", values };
  }
}
