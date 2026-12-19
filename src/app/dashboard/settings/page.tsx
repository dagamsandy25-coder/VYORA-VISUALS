"use client";

import { useEffect, useState } from "react";
import { Loader2, Save } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";

export default function StudioSettingsPage() {
  const [fullName, setFullName] = useState("");
  const [studioName, setStudioName] = useState("");
  const [phone, setPhone] = useState("");
  const [defaultExpiryDays, setDefaultExpiryDays] = useState(90);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/profile")
      .then((res) => res.json())
      .then((data) => {
        if (data.profile) {
          setFullName(data.profile.full_name || "");
          setStudioName(data.profile.studio_name || "");
          setPhone(data.profile.phone || "");
          setDefaultExpiryDays(data.profile.default_expiry_days || 90);
        }
      })
      .finally(() => setLoading(false));
  }, []);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setMessage(null);
    setError(null);

    try {
      const res = await fetch("/api/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          full_name: fullName,
          studio_name: studioName,
          phone: phone || null,
          default_expiry_days: Number(defaultExpiryDays),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Unable to save settings.");
      setMessage("Studio settings updated successfully.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save settings.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <div>
        <p className="text-xs uppercase tracking-[0.22em] text-luxury-gold">
          Studio Profile
        </p>
        <h1 className="mt-1 font-serif text-3xl font-semibold text-luxury-ivory">
          Photographer Settings
        </h1>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Brand &amp; Delivery Defaults</CardTitle>
          <CardDescription>
            Keep your studio information and default gallery lifecycle preferences up to date.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {loading ? (
            <div className="flex items-center py-8 text-stone-400">
              <Loader2 className="mr-2 h-4 w-4 animate-spin text-luxury-gold" />
              Loading studio profile...
            </div>
          ) : (
            <form onSubmit={handleSave} className="space-y-4">
              <div>
                <label className="mb-1.5 block text-xs font-medium uppercase tracking-wider text-stone-300">
                  Full Name
                </label>
                <Input
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  required
                />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-medium uppercase tracking-wider text-stone-300">
                  Studio Name
                </label>
                <Input
                  value={studioName}
                  onChange={(e) => setStudioName(e.target.value)}
                  required
                />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-medium uppercase tracking-wider text-stone-300">
                  Contact Phone (Optional)
                </label>
                <Input
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="+1 (555) 010-2026"
                />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-medium uppercase tracking-wider text-stone-300">
                  Default Gallery Expiry (Days)
                </label>
                <Input
                  type="number"
                  min={1}
                  max={3650}
                  value={defaultExpiryDays}
                  onChange={(e) => setDefaultExpiryDays(Number(e.target.value))}
                />
              </div>

              {message && (
                <div className="rounded-md border border-emerald-500/40 bg-emerald-500/10 px-3 py-2 text-sm text-emerald-200">
                  {message}
                </div>
              )}
              {error && (
                <div className="rounded-md border border-red-500/40 bg-red-500/10 px-3 py-2 text-sm text-red-200">
                  {error}
                </div>
              )}

              <Button type="submit" disabled={saving}>
                {saving ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Saving...
                  </>
                ) : (
                  <>
                    <Save className="h-4 w-4" />
                    Save Settings
                  </>
                )}
              </Button>
            </form>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
