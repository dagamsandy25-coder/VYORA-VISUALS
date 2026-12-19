import * as React from "react";
import * as SwitchPrimitives from "@radix-ui/react-switch";
import { cn } from "@/lib/utils";

export function Badge({
  className,
  variant = "gold",
  ...props
}: React.HTMLAttributes<HTMLSpanElement> & {
  variant?: "gold" | "neutral" | "success" | "danger";
}) {
  const styles = {
    gold: "bg-luxury-gold/15 text-luxury-gold-light border-luxury-gold/30",
    neutral: "bg-white/5 text-stone-300 border-white/10",
    success: "bg-emerald-500/15 text-emerald-300 border-emerald-500/30",
    danger: "bg-red-500/15 text-red-300 border-red-500/30",
  };
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-medium",
        styles[variant],
        className
      )}
      {...props}
    />
  );
}

export const Switch = React.forwardRef<
  React.ElementRef<typeof SwitchPrimitives.Root>,
  React.ComponentPropsWithoutRef<typeof SwitchPrimitives.Root>
>(({ className, ...props }, ref) => (
  <SwitchPrimitives.Root
    className={cn(
      "peer inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full border border-white/15 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-luxury-gold disabled:cursor-not-allowed disabled:opacity-50 data-[state=checked]:bg-luxury-gold data-[state=unchecked]:bg-luxury-slate",
      className
    )}
    {...props}
    ref={ref}
  >
    <SwitchPrimitives.Thumb
      className={cn(
        "pointer-events-none block h-5 w-5 rounded-full bg-luxury-ivory shadow-lg ring-0 transition-transform data-[state=checked]:translate-x-5 data-[state=unchecked]:translate-x-0.5 data-[state=checked]:bg-luxury-black"
      )}
    />
  </SwitchPrimitives.Root>
));
Switch.displayName = SwitchPrimitives.Root.displayName;
