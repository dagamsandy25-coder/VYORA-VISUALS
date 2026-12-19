"use client";

import { useEffect } from "react";
import Link from "next/link";
import { AlertTriangle } from "lucide-react";
import { BrandLogo } from "@/components/brand-logo";
import { Button } from "@/components/ui/button";

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("Application error boundary caught:", error.message);
  }, [error]);

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-luxury-black px-4 py-12 text-center text-luxury-ivory">
      <div className="mb-8">
        <BrandLogo compact />
      </div>
      <div className="luxury-card max-w-md space-y-4 rounded-2xl p-8">
        <AlertTriangle className="mx-auto h-10 w-10 text-luxury-gold" />
        <h1 className="font-serif text-2xl font-semibold">
          Something Went Wrong
        </h1>
        <p className="text-sm text-stone-400">
          An unexpected error occurred while loading this page. Please retry or return home.
        </p>
        <div className="flex justify-center gap-3 pt-2">
          <Button onClick={reset}>Try Again</Button>
          <Button variant="outline" asChild>
            <Link href="/">Return Home</Link>
          </Button>
        </div>
      </div>
    </div>
  );
}
