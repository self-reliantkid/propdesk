"use server";
import { revalidatePath } from "next/cache";
import { handle, type ActionState } from "@/lib/actions";
import { requirePermission } from "@/lib/session";

export async function markAllRead(): Promise<ActionState> {
  return handle(new FormData(), async () => {
    const ctx = await requirePermission("notification.view");
    const r = await ctx.db.notification.updateMany({ where: { userId: ctx.user.id, channel: "IN_APP", readAt: null }, data: { readAt: new Date() } });
    revalidatePath("/", "layout");
    return { ok: true, message: r.count ? `Marked ${r.count} as read.` : "Nothing unread." };
  });
}

export async function markRead(id: string): Promise<ActionState> {
  return handle(new FormData(), async () => {
    const ctx = await requirePermission("notification.view");
    await ctx.db.notification.updateMany({ where: { id, userId: ctx.user.id, readAt: null }, data: { readAt: new Date() } });
    revalidatePath("/", "layout");
    return { ok: true };
  });
}
