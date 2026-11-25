import Link from "next/link";
import { SearchX } from "lucide-react";
import { Button } from "@/components/ui/button";

export default function NotFound() {
  return (
    <div className="mx-auto max-w-lg py-16 text-center">
      <SearchX className="text-muted-foreground mx-auto mb-3 size-12" />
      <h1 className="text-2xl font-bold">We couldn&apos;t find that</h1>
      <p className="text-muted-foreground mt-2">The record may have been deleted, or the link is wrong.</p>
      <Button asChild size="lg" className="mt-6">
        <Link href="/dashboard">Back to the dashboard</Link>
      </Button>
    </div>
  );
}
