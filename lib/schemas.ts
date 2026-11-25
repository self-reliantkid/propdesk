// Validation schemas shared by forms, importers and the API.
import { z } from "zod";
import { optEmail, optPhone, optText, phone, text } from "./validation";
import { ID_TYPES } from "./constants";

export const tenantSchema = z.object({
  fullName: text("Full name", 150),
  phone: phone(),
  altPhone: optPhone("Other phone"),
  email: optEmail(),
  idType: z.preprocess((v) => (v ? v : null), z.enum(ID_TYPES.values as [string, ...string[]]).nullable()),
  idNumber: optText(60),
  occupation: optText(100),
  employer: optText(150),
  emergencyName: optText(150),
  emergencyPhone: optPhone("Emergency contact phone"),
  emergencyRelation: optText(60),
  notes: optText(5000),
});

import { date, id, money, oneOf, optDate, optInt, optMoney } from "./validation";
import { RENT_FREQUENCIES } from "./constants";

export const leaseSchema = z
  .object({
    unitId: id("Unit"),
    tenantId: id("Tenant"),
    startDate: date("Start date"),
    endDate: optDate("End date"),
    rentAmount: money("Rent amount", { allowZero: false }),
    frequency: oneOf(RENT_FREQUENCIES.values, "How often rent is paid"),
    depositAmount: optMoney("Deposit"),
    advanceMonths: optInt("Months paid in advance", 0, 120),
    notes: optText(5000),
  })
  .refine((d) => !d.endDate || d.endDate > d.startDate, { error: "The end date must be after the start date.", path: ["endDate"] });

export type LeaseInput = z.infer<typeof leaseSchema>;
