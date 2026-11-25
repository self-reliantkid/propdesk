import Link from "next/link";
import { notFound } from "next/navigation";
import { requireTenant } from "@/lib/session";
import { tenantJob } from "@/lib/portal";
import { formatDate, formatDateTime } from "@/lib/dates";
import { JOB_STATUS, labelOf } from "@/lib/constants";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { StatusBadge } from "@/components/status-badge";

export const metadata = { title: "Repair request" };

export default async function PortalRepair({ params }: { params: Promise<{ id: string }> }) {
  const ctx = await requireTenant();
  const { id } = await params;
  const job = await tenantJob(ctx.db, ctx.user.tenantId, id);
  if (!job) notFound();
  return (
    <div className="space-y-4">
      <Link href="/portal" className="text-muted-foreground text-sm hover:underline">
        ← Back
      </Link>
      <Card>
        <CardHeader>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <CardTitle>
              {job.reference} · {job.title}
            </CardTitle>
            <StatusBadge kind="job" value={job.status} />
          </div>
          <CardDescription>
            {job.property.name}
            {job.unit ? `, unit ${job.unit.unitNumber}` : ""}
            {job.location ? ` · ${job.location}` : ""} · reported {formatDate(job.reportedAt, ctx.org.dateFormat)}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <p className="text-sm whitespace-pre-line">{job.description}</p>
          {job.photos.length > 0 && (
            <div className="grid grid-cols-3 gap-2 sm:grid-cols-5">
              {job.photos.map((p) => (
                <a key={p.id} href={`/api/files/${p.id}`} target="_blank" rel="noreferrer">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={`/api/files/${p.id}`} alt={p.fileName} className="aspect-square w-full rounded-md border object-cover" />
                </a>
              ))}
            </div>
          )}
          <div>
            <h2 className="mb-2 text-sm font-medium">Progress</h2>
            <ol className="space-y-2 border-l pl-4 text-sm">
              <li>
                <span className="font-medium">Reported</span> <span className="text-muted-foreground">· {formatDateTime(job.reportedAt, ctx.org.timezone)}</span>
              </li>
              {job.updates.map((u) => (
                <li key={u.id}>
                  <span className="font-medium">{labelOf(JOB_STATUS, u.toStatus!)}</span> <span className="text-muted-foreground">· {formatDateTime(u.createdAt, ctx.org.timezone)}</span>
                </li>
              ))}
            </ol>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
