import * as React from "react";
import { cn } from "@/lib/utils";

export const Input = React.forwardRef<
  HTMLInputElement,
  React.InputHTMLAttributes<HTMLInputElement>
>(({ className, type, ...props }, ref) => {
  return (
    <input
      type={type}
      className={cn(
        "flex h-10 w-full rounded-md border border-white/15 bg-luxury-black/60 px-3 py-2 text-sm text-luxury-ivory placeholder:text-stone-500 transition-colors focus-visible:outline-none focus-visible:border-luxury-gold focus-visible:ring-1 focus-visible:ring-luxury-gold disabled:cursor-not-allowed disabled:opacity-50",
        className
      )}
      ref={ref}
      {...props}
    />
  );
});
Input.displayName = "Input";

export const Textarea = React.forwardRef<
  HTMLTextAreaElement,
  React.TextareaHTMLAttributes<HTMLTextAreaElement>
>(({ className, ...props }, ref) => {
  return (
    <textarea
      className={cn(
        "flex min-h-[96px] w-full rounded-md border border-white/15 bg-luxury-black/60 px-3 py-2 text-sm text-luxury-ivory placeholder:text-stone-500 transition-colors focus-visible:outline-none focus-visible:border-luxury-gold focus-visible:ring-1 focus-visible:ring-luxury-gold disabled:cursor-not-allowed disabled:opacity-50",
        className
      )}
      ref={ref}
      {...props}
    />
  );
});
Textarea.displayName = "Textarea";
