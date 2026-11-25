// Zod helpers that turn raw form strings into typed values with friendly messages.
import { z } from "zod";
import { parseMoney } from "./money";
import { parseDateOnly } from "./dates";

const empty = (v: unknown) => v === undefined || v === null || (typeof v === "string" && v.trim() === "");

export const text = (label: string, max = 200) =>
  z
    .string({ error: `${label} is required.` })
    .trim()
    .min(1, { error: `Please enter ${label.toLowerCase()}.` })
    .max(max, { error: `${label} is too long (max ${max} characters).` });

export const optText = (max = 2000) =>
  z.preprocess((v) => (empty(v) ? null : String(v).trim()), z.string().max(max, { error: `Too long (max ${max} characters).` }).nullable());

export const optEmail = () =>
  z.preprocess(
    (v) => (empty(v) ? null : String(v).trim().toLowerCase()),
    z.email({ error: "That email address doesn't look right." }).nullable(),
  );

export const email = () =>
  z.preprocess((v) => (empty(v) ? undefined : String(v).trim().toLowerCase()), z.email({ error: "Please enter a valid email address." }));

export const phone = (label = "Phone number") =>
  z
    .string({ error: `${label} is required.` })
    .trim()
    .min(1, { error: `Please enter the ${label.toLowerCase()}.` })
    .regex(/^[+\d][\d\s()-]{6,19}$/, { error: `${label} should contain only digits, spaces or +, e.g. 024 123 4567.` });

export const optPhone = (label = "Phone number") =>
  z.preprocess(
    (v) => (empty(v) ? null : String(v).trim()),
    z.string().regex(/^[+\d][\d\s()-]{6,19}$/, { error: `${label} should contain only digits, spaces or +.` }).nullable(),
  );

export const money = (label: string, { allowZero = true } = {}) =>
  z.preprocess(
    (v) => (empty(v) ? undefined : parseMoney(String(v))),
    z
      .number({ error: `Please enter ${label.toLowerCase()} as a number, e.g. 1500 or 1500.50.` })
      .int()
      .min(allowZero ? 0 : 1, { error: `${label} must be ${allowZero ? "zero or more" : "more than zero"}.` })
      .max(100_000_000_000, { error: `${label} is too large.` }),
  );

export const optMoney = (label: string) =>
  z.preprocess(
    (v) => (empty(v) ? null : parseMoney(String(v))),
    z.number({ error: `Please enter ${label.toLowerCase()} as a number, e.g. 1500 or 1500.50.` }).int().min(0, { error: `${label} cannot be negative.` }).nullable(),
  );

export const date = (label: string) =>
  z.preprocess((v) => (empty(v) ? undefined : parseDateOnly(String(v)) ?? "invalid"), z.date({ error: `Please choose a valid ${label.toLowerCase()}.` }));

export const optDate = (label: string) =>
  z.preprocess((v) => (empty(v) ? null : parseDateOnly(String(v)) ?? "invalid"), z.date({ error: `Please choose a valid ${label.toLowerCase()}.` }).nullable());

export const int = (label: string, min = 0, max = 100000) =>
  z.preprocess(
    (v) => (empty(v) ? undefined : Number(v)),
    z
      .number({ error: `Please enter ${label.toLowerCase()} as a whole number.` })
      .int({ error: `${label} must be a whole number.` })
      .min(min, { error: `${label} must be at least ${min}.` })
      .max(max, { error: `${label} must be at most ${max}.` }),
  );

export const optInt = (label: string, min = 0, max = 100000) =>
  z.preprocess(
    (v) => (empty(v) ? null : Number(v)),
    z
      .number({ error: `Please enter ${label.toLowerCase()} as a whole number.` })
      .int({ error: `${label} must be a whole number.` })
      .min(min, { error: `${label} must be at least ${min}.` })
      .max(max, { error: `${label} must be at most ${max}.` })
      .nullable(),
  );

export const optFloat = (label: string) =>
  z.preprocess((v) => (empty(v) ? null : Number(String(v).replace(/,/g, ""))), z.number({ error: `Please enter ${label.toLowerCase()} as a number.` }).min(0).nullable());

export const oneOf = <T extends string>(values: readonly T[], label: string) =>
  z.enum(values as [T, ...T[]], { error: `Please choose a ${label.toLowerCase()}.` });

export const optId = () => z.preprocess((v) => (empty(v) ? null : String(v)), z.string().max(64).nullable());
export const id = (label: string) => z.string({ error: `Please choose a ${label.toLowerCase()}.` }).min(1, { error: `Please choose a ${label.toLowerCase()}.` }).max(64);

export const checkbox = () => z.preprocess((v) => v === "on" || v === "true" || v === true || v === "1", z.boolean());
