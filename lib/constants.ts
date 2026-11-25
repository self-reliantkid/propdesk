// Central list of all "enum" values used in the database (stored as strings for SQLite/Postgres
// portability) together with plain-language labels for the UI.

function options<T extends string>(map: Record<T, string>) {
  const values = Object.keys(map) as T[];
  return { values, labels: map, list: values.map((value) => ({ value, label: map[value] })) };
}

export const ROLES = options({
  OWNER: "Owner",
  MANAGER: "Manager",
  CARETAKER: "Caretaker",
  TENANT: "Tenant (portal)",
});
export type Role = keyof typeof ROLES.labels;
export const STAFF_ROLES = ["OWNER", "MANAGER", "CARETAKER"] as const;

export const PROPERTY_TYPES = options({
  HOUSE: "House",
  APARTMENT_BLOCK: "Apartment block",
  COMMERCIAL: "Commercial (shops/offices)",
  MIXED_USE: "Mixed use",
  WAREHOUSE: "Warehouse",
  LAND: "Land",
  OTHER: "Other",
});

export const UNIT_STATUS = options({
  VACANT: "Vacant",
  OCCUPIED: "Occupied",
  MAINTENANCE: "Under maintenance",
});

export const UTILITIES = options({
  ELECTRICITY: "Electricity",
  WATER: "Water",
  GAS: "Gas",
  INTERNET: "Internet",
  WASTE: "Waste collection",
  PROPERTY_RATE: "Property rate",
  OTHER: "Other",
});

export const ID_TYPES = options({
  GHANA_CARD: "Ghana Card",
  PASSPORT: "Passport",
  VOTER_ID: "Voter ID",
  DRIVERS_LICENSE: "Driver's licence",
  OTHER: "Other",
});

export const RENT_FREQUENCIES = options({
  WEEKLY: "Weekly",
  MONTHLY: "Monthly",
  QUARTERLY: "Every 3 months",
  SEMI_ANNUAL: "Every 6 months",
  ANNUAL: "Yearly",
});
export type RentFrequency = keyof typeof RENT_FREQUENCIES.labels;

export const LEASE_STATUS = options({
  UPCOMING: "Starts soon",
  ACTIVE: "Active",
  ENDED: "Ended",
  TERMINATED: "Terminated early",
  RENEWED: "Renewed",
});

export const DEPOSIT_STATUS = options({
  HELD: "Held",
  REFUNDED: "Refunded",
  PARTLY_REFUNDED: "Partly refunded",
  APPLIED: "Used for rent/repairs",
  NONE: "No deposit",
});

export const CHARGE_TYPES = options({
  RENT: "Rent",
  LATE_FEE: "Late fee",
  UTILITY: "Utility",
  OTHER: "Other",
});

export const PAYMENT_METHODS = options({
  CASH: "Cash",
  MOBILE_MONEY: "Mobile money",
  BANK_TRANSFER: "Bank transfer",
  CHEQUE: "Cheque",
  CARD: "Card",
  OTHER: "Other",
});

export const URGENCY = options({
  EMERGENCY: "Emergency",
  HIGH: "High",
  MEDIUM: "Medium",
  LOW: "Low",
});
export type Urgency = keyof typeof URGENCY.labels;

export const JOB_STATUS = options({
  REPORTED: "Reported",
  ASSESSED: "Assessed",
  QUOTED: "Quoted",
  APPROVED: "Approved",
  IN_PROGRESS: "In progress",
  COMPLETED: "Completed",
  CLOSED: "Closed",
  CANCELLED: "Cancelled",
});
export type JobStatus = keyof typeof JOB_STATUS.labels;
export const OPEN_JOB_STATUSES: JobStatus[] = ["REPORTED", "ASSESSED", "QUOTED", "APPROVED", "IN_PROGRESS"];

export const JOB_SOURCES = options({
  STAFF: "Staff",
  TENANT: "Tenant",
  INSPECTION: "Inspection",
  PREVENTIVE: "Preventive schedule",
});

export const CONDITION_RATINGS = options({
  GOOD: "Good",
  FAIR: "Fair",
  POOR: "Poor",
  CRITICAL: "Critical",
  NA: "Not applicable",
});
export type ConditionRating = keyof typeof CONDITION_RATINGS.labels;

export const INSPECTION_STATUS = options({
  SCHEDULED: "Scheduled",
  DRAFT: "In progress",
  COMPLETED: "Completed",
});

export const SCHEDULE_KINDS = options({
  TASK: "Maintenance task",
  INSPECTION: "Inspection",
});

export const EXPENSE_CATEGORIES = options({
  REPAIR: "Repairs & maintenance",
  TAX: "Taxes & rates",
  INSURANCE: "Insurance",
  UTILITY: "Utilities",
  MANAGEMENT: "Management fees",
  CLEANING: "Cleaning",
  SECURITY: "Security",
  LEGAL: "Legal & professional",
  OTHER: "Other",
});

export const NOTIFICATION_TYPES = options({
  RENT_DUE: "Rent due soon",
  RENT_OVERDUE: "Rent overdue",
  LEASE_EXPIRY: "Lease ending",
  INSURANCE_RENEWAL: "Insurance renewal",
  INSPECTION_DUE: "Inspection due",
  MAINTENANCE_DUE: "Preventive maintenance due",
  MAINTENANCE_UPDATE: "Maintenance update",
  BACKUP: "Backup",
  SYSTEM: "System",
});

export const DOCUMENT_KINDS = options({
  PHOTO: "Photo",
  SIGNED_LEASE: "Signed lease",
  ID_DOCUMENT: "ID document",
  QUOTATION: "Quotation",
  BEFORE_PHOTO: "Before photo",
  AFTER_PHOTO: "After photo",
  RECEIPT: "Receipt",
  INVOICE: "Invoice",
  OTHER: "Other document",
});
export type DocumentKind = keyof typeof DOCUMENT_KINDS.labels;

export const ENTITY_TYPES = [
  "PROPERTY",
  "UNIT",
  "TENANT",
  "LEASE",
  "MAINTENANCE",
  "INSPECTION",
  "INSPECTION_ITEM",
  "EXPENSE",
  "CONTRACTOR",
] as const;
export type EntityType = (typeof ENTITY_TYPES)[number];

export const CURRENCIES = ["GHS", "USD", "EUR", "GBP", "NGN", "KES", "ZAR", "XOF", "CFA"] as const;
export const DATE_FORMATS = ["dd/MM/yyyy", "MM/dd/yyyy", "yyyy-MM-dd", "d MMM yyyy"] as const;

export function labelOf(map: { labels: Record<string, string> }, value: string | null | undefined) {
  if (!value) return "";
  return map.labels[value] ?? value;
}
