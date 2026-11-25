// Opening a notification marks it read, then goes to the page it is about.
import { NextResponse, type NextRequest } from "next/server";
import { getCtx } from "@/lib/session";

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const ctx = await getCtx();
  if (!ctx) return NextResponse.redirect(new URL("/login", req.url));
  const { id } = await params;
  const n = await ctx.db.notification.findFirst({ where: { id, userId: ctx.user.id, channel: "IN_APP" } });
  if (!n) return NextResponse.redirect(new URL("/notifications", req.url));
  if (!n.readAt) await ctx.db.notification.update({ where: { id }, data: { readAt: new Date() } });
  const target = n.link && n.link.startsWith("/") && !n.link.startsWith("//") ? n.link : "/notifications";
  return NextResponse.redirect(new URL(target, req.url));
}
