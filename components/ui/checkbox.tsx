import * as React from "react";
import { cn } from "@/lib/utils";

/** Native checkbox (submits with forms without extra wiring). */
function Checkbox({ className, ...props }: React.ComponentProps<"input">) {
  return <input type="checkbox" className={cn("size-5 rounded border-input accent-primary", className)} {...props} />;
}

export { Checkbox };
