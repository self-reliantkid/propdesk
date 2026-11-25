// Preventive maintenance: recurring checks that create repair tasks or inspections when due.
import type { ScopedDb } from "../db";
import { addDays, addMonths } from "../dates";
import { createJob } from "./maintenance";

export type GeneratedItem = { scheduleId: string; title: string; kind: string; id: string; dueDate: Date; propertyId: string };

/**
 * For each active schedule whose next due date is within its lead time, create the task (or
 * inspection) once, then move the next due date forward by the interval. Safe to run repeatedly.
 */
export async function generatePreventiveTasks(db: ScopedDb, orgId: string, today: Date): Promise<GeneratedItem[]> {
  const schedules = await db.preventiveSchedule.findMany({ where: { active: true, property: { archived: false } }, include: { template: { include: { items: true } } } });
  const out: GeneratedItem[] = [];
  for (const s of schedules) {
    // catch up at most 12 cycles to avoid runaway loops for very old dates
    for (let guard = 0; guard < 12; guard++) {
      if (addDays(s.nextDueDate, -s.leadDays) > today) break;
      if (s.lastGeneratedFor && s.lastGeneratedFor.getTime() === s.nextDueDate.getTime()) break;
      let createdId: string;
      if (s.kind === "INSPECTION") {
        const ins = await db.inspection.create({
          data: {
            organizationId: orgId,
            propertyId: s.propertyId,
            templateId: s.templateId,
            title: s.title,
            scheduledFor: s.nextDueDate,
            status: "SCHEDULED",
            inspectorId: s.assignedUserId,
            scheduleId: s.id,
          },
        });
        if (s.template?.items.length) {
          await db.inspectionItem.createMany({
            data: s.template.items.map((i, idx) => ({ organizationId: orgId, inspectionId: ins.id, section: i.section, label: i.label, categoryId: i.categoryId, sortOrder: idx })),
          });
        }
        createdId = ins.id;
      } else {
        const job = await createJob(db, orgId, {
          propertyId: s.propertyId,
          categoryId: s.categoryId,
          title: s.title,
          description: s.description ?? `Scheduled preventive maintenance (every ${s.intervalMonths} months).`,
          urgency: "LOW",
          source: "PREVENTIVE",
          reportedByName: "Preventive schedule",
          reportedAt: today,
          assignedUserId: s.assignedUserId,
          dueDate: s.nextDueDate,
          scheduleId: s.id,
        });
        createdId = job.id;
      }
      out.push({ scheduleId: s.id, title: s.title, kind: s.kind, id: createdId, dueDate: s.nextDueDate, propertyId: s.propertyId });
      const next = addMonths(s.nextDueDate, s.intervalMonths);
      await db.preventiveSchedule.update({ where: { id: s.id }, data: { lastGeneratedFor: s.nextDueDate, nextDueDate: next } });
      s.lastGeneratedFor = s.nextDueDate;
      s.nextDueDate = next;
    }
  }
  return out;
}
