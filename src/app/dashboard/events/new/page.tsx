"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { ArrowLeft, Loader2, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, Textarea } from "@/components/ui/input";
import { Switch } from "@/components/ui/badge";

export default function NewEventPage() {
  const router = useRouter();
  const [title, setTitle] = useState("");
  const [brideName, setBrideName] = useState("");
  const [groomName, setGroomName] = useState("");
  const [eventDate, setEventDate] = useState("");
  const [venue, setVenue] = useState("");
  const [description, setDescription] = useState("");
  const [pin, setPin] = useState("");
  const [expiresAt, setExpiresAt] = useState("");
  const [visibility, setVisibility] = useState<"private" | "link_only" | "public">(
    "link_only"
  );
  const [guestAccessEnabled, setGuestAccessEnabled] = useState(true);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);

    try {
      const res = await fetch("/api/events", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title,
          bride_name: brideName,
          groom_name: groomName,
          event_date: eventDate || null,
          venue: venue || null,
          description: description || null,
          visibility,
          guest_access_enabled: guestAccessEnabled,
          expires_at: expiresAt
            ? new Date(`${expiresAt}T23:59:59.999Z`).toISOString()
            : null,
          pin: pin.trim(),
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Unable to create event.");
      }

      router.push(`/dashboard/events/${data.event.id}/photos`);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create event.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div className="flex items-center gap-3">
        <Button variant="ghost" size="sm" asChild>
          <Link href="/dashboard/events">
            <ArrowLeft className="h-4 w-4" />
            Back to Events
          </Link>
        </Button>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-3xl">Create Wedding / Event Gallery</CardTitle>
          <CardDescription>
            A unique cryptographic QR code and gallery link will be generated automatically.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit} className="space-y-5">
            <div>
              <label className="mb-1.5 block text-xs font-medium uppercase tracking-wider text-stone-300">
                Event Name *
              </label>
              <Input
                placeholder="e.g. Royal Udaipur Wedding"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                required
              />
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1.5 block text-xs font-medium uppercase tracking-wider text-stone-300">
                  Bride Name *
                </label>
                <Input
                  placeholder="Aaradhya"
                  value={brideName}
                  onChange={(e) => setBrideName(e.target.value)}
                  required
                />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-medium uppercase tracking-wider text-stone-300">
                  Groom Name *
                </label>
                <Input
                  placeholder="Vikram"
                  value={groomName}
                  onChange={(e) => setGroomName(e.target.value)}
                  required
                />
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1.5 block text-xs font-medium uppercase tracking-wider text-stone-300">
                  Event Date
                </label>
                <Input
                  type="date"
                  value={eventDate}
                  onChange={(e) => setEventDate(e.target.value)}
                />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-medium uppercase tracking-wider text-stone-300">
                  Venue
                </label>
                <Input
                  placeholder="Taj Lake Palace, Udaipur"
                  value={venue}
                  onChange={(e) => setVenue(e.target.value)}
                />
              </div>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-medium uppercase tracking-wider text-stone-300">
                Welcome Message / Description
              </label>
              <Textarea
                placeholder="Thank you for celebrating our special day with us..."
                value={description}
                onChange={(e) => setDescription(e.target.value)}
              />
            </div>

            <div className="grid gap-4 rounded-xl border border-luxury-gold/20 bg-luxury-black/40 p-4 sm:grid-cols-2">
              <div>
                <label className="mb-1.5 block text-xs font-medium uppercase tracking-wider text-stone-300">
                  Optional Guest PIN (4–16 chars)
                </label>
                <Input
                  placeholder="Leave blank for open QR access"
                  value={pin}
                  onChange={(e) => setPin(e.target.value)}
                />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-medium uppercase tracking-wider text-stone-300">
                  Gallery Expiry Date (Optional)
                </label>
                <Input
                  type="date"
                  value={expiresAt}
                  onChange={(e) => setExpiresAt(e.target.value)}
                />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-medium uppercase tracking-wider text-stone-300">
                  Visibility
                </label>
                <select
                  value={visibility}
                  onChange={(e) =>
                    setVisibility(
                      e.target.value as "private" | "link_only" | "public"
                    )
                  }
                  className="flex h-10 w-full rounded-md border border-white/15 bg-luxury-black/60 px-3 py-2 text-sm text-luxury-ivory focus:border-luxury-gold focus:outline-none"
                >
                  <option value="link_only">QR &amp; Private Link Only</option>
                  <option value="public">Public Link</option>
                  <option value="private">Private (Studio Only)</option>
                </select>
              </div>
              <div className="flex items-center justify-between pt-5">
                <div>
                  <p className="text-sm font-medium text-luxury-ivory">
                    Enable Guest Access
                  </p>
                  <p className="text-xs text-stone-400">
                    Allow QR code viewing immediately
                  </p>
                </div>
                <Switch
                  checked={guestAccessEnabled}
                  onCheckedChange={setGuestAccessEnabled}
                />
              </div>
            </div>

            {error && (
              <div
                role="alert"
                className="rounded-md border border-red-500/40 bg-red-500/10 px-3 py-2 text-sm text-red-200"
              >
                {error}
              </div>
            )}

            <div className="flex justify-end gap-3">
              <Button variant="ghost" asChild>
                <Link href="/dashboard/events">Cancel</Link>
              </Button>
              <Button type="submit" disabled={loading}>
                {loading ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Creating Event...
                  </>
                ) : (
                  <>
                    <Sparkles className="h-4 w-4" />
                    Create Event &amp; Upload Photos
                  </>
                )}
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
