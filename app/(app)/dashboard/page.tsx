import { PageHeader } from "@/components/page-header";
import { requireStaff } from "@/lib/session";

export const metadata = { title: "Dashboard" };

export default async function Dashboard() {
  const ctx = await requireStaff();
  return <PageHeader title={`Welcome, ${ctx.user.name.split(" ")[0]}`} description="Your dashboard is being built." />;
}
