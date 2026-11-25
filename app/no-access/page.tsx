import Link from "next/link";
import { ShieldAlert } from "lucide-react";
import { Button } from "@/components/ui/button";

export default function NoAccess() {
  return (
    <div className="grid min-h-dvh place-items-center px-4">
      <div className="max-w-md text-center">
        <ShieldAlert className="text-warning-foreground mx-auto mb-3 size-12" />
        <h1 className="text-2xl font-bold">You don&apos;t have access to this page</h1>
        <p className="text-muted-foreground mt-2">Your account type doesn&apos;t include this section. If you think you need it, please ask the account owner.</p>
        <Button asChild size="lg" className="mt-6">
          <Link href="/dashboard">Go to the dashboard</Link>
        </Button>
      </div>
    </div>
  );
}
