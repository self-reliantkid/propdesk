import { Badge } from "@/components/ui/badge";
import {
  CONDITION_RATINGS,
  INSPECTION_STATUS,
  JOB_STATUS,
  LEASE_STATUS,
  UNIT_STATUS,
  URGENCY,
  labelOf,
} from "@/lib/constants";

type Variant = "default" | "secondary" | "destructive" | "warning" | "success" | "info" | "outline";

const TONES: Record<string, Variant> = {
  // unit
  VACANT: "warning",
  OCCUPIED: "success",
  MAINTENANCE: "info",
  // lease
  UPCOMING: "info",
  ACTIVE: "success",
  ENDED: "secondary",
  TERMINATED: "destructive",
  RENEWED: "secondary",
  // urgency
  EMERGENCY: "destructive",
  HIGH: "warning",
  MEDIUM: "info",
  LOW: "secondary",
  // jobs
  REPORTED: "warning",
  ASSESSED: "info",
  QUOTED: "info",
  APPROVED: "info",
  IN_PROGRESS: "default",
  COMPLETED: "success",
  CLOSED: "secondary",
  CANCELLED: "secondary",
  // condition
  GOOD: "success",
  FAIR: "info",
  POOR: "warning",
  CRITICAL: "destructive",
  NA: "secondary",
  // inspection
  SCHEDULED: "info",
  DRAFT: "warning",
};

const MAPS = { unit: UNIT_STATUS, lease: LEASE_STATUS, urgency: URGENCY, job: JOB_STATUS, condition: CONDITION_RATINGS, inspection: INSPECTION_STATUS };

export function StatusBadge({ kind, value }: { kind: keyof typeof MAPS; value: string | null | undefined }) {
  if (!value) return null;
  return <Badge variant={TONES[value] ?? "secondary"}>{labelOf(MAPS[kind], value)}</Badge>;
}
