"use client";
import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { startTotpSetup } from "./actions";

export function StartTotpButton() {
  const [pending, start] = useTransition();
  const router = useRouter();
  return (
    <Button
      size="lg"
      disabled={pending}
      onClick={() =>
        start(async () => {
          const r = await startTotpSetup();
          if (r.ok) router.refresh();
          else toast.error(r.error);
        })
      }
    >
      Set up two-step sign-in
    </Button>
  );
}
