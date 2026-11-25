"use client";
import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { ActionState } from "@/lib/actions";

/** Runs a server action on click (no confirmation) and refreshes the page. */
export function ActionButton({
  action,
  label,
  icon,
  children,
  variant = "ghost",
  size = "icon",
  successMessage,
}: {
  action: () => Promise<ActionState>;
  label: string;
  icon?: React.ReactNode;
  children?: React.ReactNode;
  variant?: React.ComponentProps<typeof Button>["variant"];
  size?: React.ComponentProps<typeof Button>["size"];
  successMessage?: string;
}) {
  const [pending, start] = useTransition();
  const router = useRouter();
  return (
    <Button
      variant={variant}
      size={size}
      aria-label={label}
      title={label}
      disabled={pending}
      onClick={() =>
        start(async () => {
          const r = await action();
          if (r.ok) {
            if (successMessage || r.message) toast.success(r.message ?? successMessage);
            if (r.redirectTo) router.push(r.redirectTo);
            else router.refresh();
          } else toast.error(r.error ?? "Something went wrong.");
        })
      }
    >
      {pending ? <Loader2 className="size-4 animate-spin" /> : icon}
      {children}
    </Button>
  );
}
