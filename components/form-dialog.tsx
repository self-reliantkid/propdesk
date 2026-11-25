"use client";
// A button that opens a dialog containing a form; closes on success.
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { ActionForm } from "@/components/form";
import type { ActionState } from "@/lib/actions";

export function FormDialog({
  trigger,
  title,
  description,
  action,
  children,
  successMessage,
  variant = "default",
  size = "default",
  wide,
}: {
  trigger: React.ReactNode;
  title: string;
  description?: string;
  action: (s: ActionState, fd: FormData) => Promise<ActionState>;
  children: React.ReactNode;
  successMessage?: string;
  variant?: React.ComponentProps<typeof Button>["variant"];
  size?: React.ComponentProps<typeof Button>["size"];
  wide?: boolean;
}) {
  const [open, setOpen] = useState(false);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant={variant} size={size}>
          {trigger}
        </Button>
      </DialogTrigger>
      <DialogContent className={wide ? "sm:max-w-2xl" : undefined}>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          {description && <DialogDescription>{description}</DialogDescription>}
        </DialogHeader>
        {open && (
          <ActionForm action={action} successMessage={successMessage} onSuccess={() => setOpen(false)}>
            {children}
          </ActionForm>
        )}
      </DialogContent>
    </Dialog>
  );
}
