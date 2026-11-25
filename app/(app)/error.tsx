"use client";
import { AlertTriangle, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";

export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <div className="mx-auto max-w-lg py-16 text-center">
      <AlertTriangle className="text-destructive mx-auto mb-3 size-12" />
      <h1 className="text-2xl font-bold">Sorry, this page could not be loaded</h1>
      <p className="text-muted-foreground mt-2">
        Something went wrong while loading this screen. Your data is safe. Please try again. If it keeps happening, tell your support team
        {error.digest ? ` and quote reference ${error.digest}` : ""}.
      </p>
      <Button size="lg" className="mt-6" onClick={reset}>
        <RotateCcw /> Try again
      </Button>
    </div>
  );
}
