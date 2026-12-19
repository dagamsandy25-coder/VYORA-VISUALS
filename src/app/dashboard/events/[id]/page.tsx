"use client";

import { use, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Archive,
  ArrowLeft,
  ImagePlus,
  Loader2,
  QrCode,
  RefreshCw,
  RotateCcw,
  Save,
  ShieldAlert,
  Trash2,
  UploadCloud,
  UserPlus,
  Users,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge, Switch } from "@/components/ui/badge";
import { Input, Textarea } from "@/components/ui/input";
import type { EventMemberRole, EventRecord, GallerySettings } from "@/types/database";

interface MemberView {
  id: string;
  user_id: string;
  role: EventMemberRole;
  profiles?: {
    email?: string;
    full_name?: string | null;
    studio_name?: string | null;
  } | null;
}

export default function ManageEventPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = use(params);
  const router = useRouter();

  const [event, setEvent] = useState<Omit<EventRecord, "pin_hash"> | null>(null);
  const [settings, setSettings] = useState<GallerySettings | null>(null);
  const [role, setRole] = useState<EventMemberRole>("viewer");
  const [coverUrl, setCoverUrl] = useState<string | null>(null);
  const [members, setMembers] = useState<MemberView[]>([]);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [newPin, setNewPin] = useState("");
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteRole, setInviteRole] = useState<"editor" | "viewer">("editor");
  const [deleteConfirm, setDeleteConfirm] = useState("");
  const [uploadingCover, setUploadingCover] = useState(false);

  async function loadEvent() {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/events/${id}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Unable to load event.");
      setEvent(data.event);
      setSettings(data.settings);
      setRole(data.role);
      setCoverUrl(data.coverUrl);
      setMembers(data.members ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load event.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadEvent();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (!event || !settings) return;
    setSaving(true);
    setError(null);
    setMessage(null);

    try {
      const res = await fetch(`/api/events/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: event.title,
          bride_name: event.bride_name,
          groom_name: event.groom_name,
          event_date: event.event_date || null,
          venue: event.venue || null,
          description: event.description || null,
          visibility: event.visibility,
          guest_access_enabled: event.guest_access_enabled,
          expires_at: event.expires_at || null,
          status: event.status,
          pin: newPin.trim() || undefined,
          gallery_settings: {
            allow_original_download: settings.allow_original_download,
            allow_preview_download: settings.allow_preview_download,
            allow_batch_download: settings.allow_batch_download,
            allow_whatsapp_share: settings.allow_whatsapp_share,
            show_cover_banner: settings.show_cover_banner,
            sort_order: settings.sort_order,
          },
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Unable to save changes.");
      setEvent(data.event);
      setSettings(data.settings);
      setNewPin("");
      setMessage("Event and gallery settings saved.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Save failed.");
    } finally {
      setSaving(false);
    }
  }

  async function handleClearPin() {
    setSaving(true);
    try {
      const res = await fetch(`/api/events/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ clear_pin: true }),
      });
      const data = await res.json();
      if (res.ok) {
        setEvent(data.event);
        setMessage("PIN protection removed.");
      }
    } finally {
      setSaving(false);
    }
  }

  async function handleCoverUpload(file: File | undefined) {
    if (!file) return;
    setUploadingCover(true);
    setError(null);
    try {
      const form = new FormData();
      form.append("file", file);
      const res = await fetch(`/api/events/${id}/cover`, {
        method: "POST",
        body: form,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Cover upload failed.");
      setCoverUrl(data.coverUrl);
      setMessage("Event cover photograph updated.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Cover upload failed.");
    } finally {
      setUploadingCover(false);
    }
  }

  async function handleRegenerateToken() {
    if (
      !window.confirm(
        "Regenerating the gallery token will immediately invalidate the existing QR code and sign out all active guests. Continue?"
      )
    ) {
      return;
    }
    const res = await fetch(`/api/events/${id}/regenerate-token`, {
      method: "POST",
    });
    const data = await res.json();
    if (res.ok) {
      setEvent(data.event);
      setMessage("Gallery token regenerated. Old QR posters are now revoked.");
    } else {
      setError(data.error || "Unable to regenerate token.");
    }
  }

  async function handleInviteMember(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const res = await fetch(`/api/events/${id}/members`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email: inviteEmail, role: inviteRole }),
    });
    const data = await res.json();
    if (!res.ok) {
      setError(data.error || "Unable to add team member.");
      return;
    }
    setMembers((prev) => [
      ...prev.filter((m) => m.user_id !== data.member.user_id),
      data.member,
    ]);
    setInviteEmail("");
    setMessage("Collaborator added to event.");
  }

  async function handleRemoveMember(memberId: string) {
    const res = await fetch(`/api/events/${id}/members?memberId=${memberId}`, {
      method: "DELETE",
    });
    if (res.ok) {
      setMembers((prev) => prev.filter((m) => m.id !== memberId));
    }
  }

  async function handleDeleteEvent() {
    if (!event || deleteConfirm !== event.title) return;
    const res = await fetch(`/api/events/${id}`, { method: "DELETE" });
    if (res.ok) {
      router.push("/dashboard/events");
      router.refresh();
    } else {
      const data = await res.json();
      setError(data.error || "Unable to delete event.");
    }
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20 text-stone-400">
        <Loader2 className="mr-2 h-5 w-5 animate-spin text-luxury-gold" />
        Loading event workspace...
      </div>
    );
  }

  if (!event || !settings) {
    return (
      <Card>
        <CardContent className="p-8 text-center text-red-300">
          {error || "Event not found."}
        </CardContent>
      </Card>
    );
  }

  const canEdit = role === "owner" || role === "editor";

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div className="space-y-1">
          <Button variant="ghost" size="sm" asChild className="-ml-2">
            <Link href="/dashboard/events">
              <ArrowLeft className="h-4 w-4" />
              All Events
            </Link>
          </Button>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="font-serif text-3xl font-semibold text-luxury-ivory">
              {event.title}
            </h1>
            <Badge variant={event.status === "active" ? "success" : "neutral"}>
              {event.status}
            </Badge>
            {event.is_pin_enabled && <Badge>PIN Protected</Badge>}
          </div>
          <p className="text-sm text-luxury-gold-light">
            {event.bride_name} &amp; {event.groom_name}
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <Button asChild>
            <Link href={`/dashboard/events/${id}/photos`}>
              <UploadCloud className="h-4 w-4" />
              Manage &amp; Upload Photos
            </Link>
          </Button>
          <Button variant="outline" asChild>
            <Link href={`/dashboard/events/${id}/qr`}>
              <QrCode className="h-4 w-4" />
              QR Code &amp; Poster
            </Link>
          </Button>
        </div>
      </div>

      {message && (
        <div className="rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-200">
          {message}
        </div>
      )}
      {error && (
        <div
          role="alert"
          className="rounded-lg border border-red-500/40 bg-red-500/10 px-4 py-3 text-sm text-red-200"
        >
          {error}
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Main Event Form */}
        <form onSubmit={handleSave} className="space-y-6 lg:col-span-8">
          <Card>
            <CardHeader>
              <CardTitle>Event Details</CardTitle>
              <CardDescription>
                Displayed on the guest gallery banner and printable QR poster.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div>
                <label className="mb-1.5 block text-xs font-medium uppercase tracking-wider text-stone-300">
                  Event Name
                </label>
                <Input
                  value={event.title}
                  onChange={(e) => setEvent({ ...event, title: e.target.value })}
                  disabled={!canEdit}
                />
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1.5 block text-xs font-medium uppercase tracking-wider text-stone-300">
                    Bride Name
                  </label>
                  <Input
                    value={event.bride_name}
                    onChange={(e) =>
                      setEvent({ ...event, bride_name: e.target.value })
                    }
                    disabled={!canEdit}
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-medium uppercase tracking-wider text-stone-300">
                    Groom Name
                  </label>
                  <Input
                    value={event.groom_name}
                    onChange={(e) =>
                      setEvent({ ...event, groom_name: e.target.value })
                    }
                    disabled={!canEdit}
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
                    value={event.event_date ? event.event_date.slice(0, 10) : ""}
                    onChange={(e) =>
                      setEvent({ ...event, event_date: e.target.value || null })
                    }
                    disabled={!canEdit}
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-medium uppercase tracking-wider text-stone-300">
                    Venue
                  </label>
                  <Input
                    value={event.venue || ""}
                    onChange={(e) =>
                      setEvent({ ...event, venue: e.target.value })
                    }
                    disabled={!canEdit}
                  />
                </div>
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-medium uppercase tracking-wider text-stone-300">
                  Description
                </label>
                <Textarea
                  value={event.description || ""}
                  onChange={(e) =>
                    setEvent({ ...event, description: e.target.value })
                  }
                  disabled={!canEdit}
                />
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Privacy, PIN &amp; Download Controls</CardTitle>
              <CardDescription>
                Manage guest access, PIN protection, gallery expiry, and download permissions.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-5">
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1.5 block text-xs font-medium uppercase tracking-wider text-stone-300">
                    Set / Replace Guest PIN
                  </label>
                  <Input
                    placeholder={
                      event.is_pin_enabled
                        ? "PIN active (enter new to change)"
                        : "Enter 4–16 character PIN"
                    }
                    value={newPin}
                    onChange={(e) => setNewPin(e.target.value)}
                    disabled={!canEdit}
                  />
                  {event.is_pin_enabled && canEdit && (
                    <button
                      type="button"
                      onClick={handleClearPin}
                      className="mt-1.5 text-xs text-red-300 hover:underline"
                    >
                      Remove PIN protection
                    </button>
                  )}
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-medium uppercase tracking-wider text-stone-300">
                    Expiry Date
                  </label>
                  <Input
                    type="date"
                    value={event.expires_at ? event.expires_at.slice(0, 10) : ""}
                    onChange={(e) =>
                      setEvent({
                        ...event,
                        expires_at: e.target.value
                          ? new Date(`${e.target.value}T23:59:59.999Z`).toISOString()
                          : null,
                      })
                    }
                    disabled={!canEdit}
                  />
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1.5 block text-xs font-medium uppercase tracking-wider text-stone-300">
                    Gallery Status
                  </label>
                  <select
                    value={event.status}
                    onChange={(e) =>
                      setEvent({
                        ...event,
                        status: e.target.value as EventRecord["status"],
                      })
                    }
                    disabled={!canEdit}
                    className="flex h-10 w-full rounded-md border border-white/15 bg-luxury-black/60 px-3 py-2 text-sm text-luxury-ivory"
                  >
                    <option value="active">Active</option>
                    <option value="draft">Draft</option>
                    <option value="archived">Archived</option>
                  </select>
                </div>

                <div>
                  <label className="mb-1.5 block text-xs font-medium uppercase tracking-wider text-stone-300">
                    Photo Sort Order
                  </label>
                  <select
                    value={settings.sort_order}
                    onChange={(e) =>
                      setSettings({
                        ...settings,
                        sort_order: e.target
                          .value as GallerySettings["sort_order"],
                      })
                    }
                    disabled={!canEdit}
                    className="flex h-10 w-full rounded-md border border-white/15 bg-luxury-black/60 px-3 py-2 text-sm text-luxury-ivory"
                  >
                    <option value="uploaded_desc">Newest Uploaded First</option>
                    <option value="uploaded_asc">Oldest Uploaded First</option>
                    <option value="taken_desc">Newest Taken First</option>
                    <option value="taken_asc">Chronological (Taken)</option>
                  </select>
                </div>
              </div>

              <div className="space-y-3 border-t border-white/10 pt-4">
                {[
                  {
                    label: "Guest QR Access Enabled",
                    desc: "Disable temporarily to pause all guest viewing.",
                    checked: event.guest_access_enabled,
                    onChange: (v: boolean) =>
                      setEvent({ ...event, guest_access_enabled: v }),
                  },
                  {
                    label: "Allow Original-Resolution Downloads",
                    desc: "Guests can download full-quality studio originals.",
                    checked: settings.allow_original_download,
                    onChange: (v: boolean) =>
                      setSettings({ ...settings, allow_original_download: v }),
                  },
                  {
                    label: "Allow Optimized WebP Preview Downloads",
                    desc: "Lightweight downloads ideal for mobile sharing.",
                    checked: settings.allow_preview_download,
                    onChange: (v: boolean) =>
                      setSettings({ ...settings, allow_preview_download: v }),
                  },
                  {
                    label: "Allow Multi-Select Batch ZIP Downloads",
                    desc: "Guests can select multiple photos and download a ZIP.",
                    checked: settings.allow_batch_download,
                    onChange: (v: boolean) =>
                      setSettings({ ...settings, allow_batch_download: v }),
                  },
                  {
                    label: "Allow WhatsApp & Native Sharing",
                    desc: "Show quick-share controls in the guest gallery.",
                    checked: settings.allow_whatsapp_share,
                    onChange: (v: boolean) =>
                      setSettings({ ...settings, allow_whatsapp_share: v }),
                  },
                ].map((toggle) => (
                  <div
                    key={toggle.label}
                    className="flex items-center justify-between gap-4 rounded-lg border border-white/5 bg-luxury-black/30 px-4 py-3"
                  >
                    <div>
                      <p className="text-sm font-medium text-luxury-ivory">
                        {toggle.label}
                      </p>
                      <p className="text-xs text-stone-400">{toggle.desc}</p>
                    </div>
                    <Switch
                      checked={toggle.checked}
                      onCheckedChange={toggle.onChange}
                      disabled={!canEdit}
                    />
                  </div>
                ))}
              </div>

              {canEdit && (
                <div className="flex justify-end pt-2">
                  <Button type="submit" disabled={saving}>
                    {saving ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" />
                        Saving Changes...
                      </>
                    ) : (
                      <>
                        <Save className="h-4 w-4" />
                        Save Event &amp; Privacy Settings
                      </>
                    )}
                  </Button>
                </div>
              )}
            </CardContent>
          </Card>
        </form>

        {/* Right Sidebar: Cover Image, QR Security, Collaborators, Danger Zone */}
        <div className="space-y-6 lg:col-span-4">
          <Card>
            <CardHeader>
              <CardTitle>Wedding Cover Photograph</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              {coverUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={coverUrl}
                  alt={event.title}
                  className="aspect-[16/10] w-full rounded-lg border border-luxury-gold/25 object-cover"
                />
              ) : (
                <div className="flex aspect-[16/10] items-center justify-center rounded-lg border border-dashed border-luxury-gold/25 bg-luxury-black/40 text-xs text-stone-400">
                  No cover image uploaded
                </div>
              )}
              {canEdit && (
                <label className="inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-md border border-luxury-gold/40 px-4 py-2 text-sm font-medium text-luxury-gold-light hover:bg-luxury-gold/10">
                  {uploadingCover ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <ImagePlus className="h-4 w-4" />
                  )}
                  {uploadingCover ? "Uploading Cover..." : "Upload Cover Photo"}
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    className="hidden"
                    onChange={(e) => handleCoverUpload(e.target.files?.[0])}
                  />
                </label>
              )}
            </CardContent>
          </Card>

          {role === "owner" && (
            <>
              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2">
                    <RefreshCw className="h-4 w-4 text-luxury-gold" />
                    QR Access Revocation
                  </CardTitle>
                  <CardDescription>
                    Adding photos keeps your QR code identical. Regenerate only to revoke old printed QRs.
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <Button
                    variant="outline"
                    className="w-full"
                    onClick={handleRegenerateToken}
                  >
                    <RefreshCw className="h-4 w-4" />
                    Regenerate Share Token
                  </Button>
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2">
                    <Users className="h-4 w-4 text-luxury-gold" />
                    Team Collaborators
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-4">
                  <form onSubmit={handleInviteMember} className="space-y-2">
                    <Input
                      type="email"
                      placeholder="Co-photographer email"
                      value={inviteEmail}
                      onChange={(e) => setInviteEmail(e.target.value)}
                      required
                    />
                    <div className="flex gap-2">
                      <select
                        value={inviteRole}
                        onChange={(e) =>
                          setInviteRole(e.target.value as "editor" | "viewer")
                        }
                        className="flex h-9 flex-1 rounded-md border border-white/15 bg-luxury-black/60 px-2.5 text-xs text-luxury-ivory"
                      >
                        <option value="editor">Editor (Upload &amp; Edit)</option>
                        <option value="viewer">Viewer (Read Only)</option>
                      </select>
                      <Button type="submit" size="sm">
                        <UserPlus className="h-3.5 w-3.5" />
                        Add
                      </Button>
                    </div>
                  </form>

                  {members.length > 0 && (
                    <ul className="space-y-2 text-xs">
                      {members.map((m) => (
                        <li
                          key={m.id}
                          className="flex items-center justify-between rounded-md border border-white/10 px-3 py-2"
                        >
                          <div>
                            <p className="font-medium text-luxury-ivory">
                              {m.profiles?.full_name || m.profiles?.email}
                            </p>
                            <p className="text-stone-400">{m.role}</p>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleRemoveMember(m.id)}
                            className="text-red-300 hover:underline"
                          >
                            Remove
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </CardContent>
              </Card>

              <Card className="border-red-500/30">
                <CardHeader>
                  <CardTitle className="flex items-center gap-2 text-red-300">
                    <ShieldAlert className="h-4 w-4" />
                    Archive or Delete Event
                  </CardTitle>
                </CardHeader>
                <CardContent className="space-y-3">
                  <Button
                    variant="secondary"
                    className="w-full"
                    onClick={async () => {
                      const next =
                        event.status === "archived" ? "active" : "archived";
                      const res = await fetch(`/api/events/${id}`, {
                        method: "PATCH",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({ status: next }),
                      });
                      if (res.ok) {
                        const data = await res.json();
                        setEvent(data.event);
                      }
                    }}
                  >
                    {event.status === "archived" ? (
                      <>
                        <RotateCcw className="h-4 w-4" />
                        Restore Event
                      </>
                    ) : (
                      <>
                        <Archive className="h-4 w-4" />
                        Archive Event
                      </>
                    )}
                  </Button>

                  <div className="border-t border-white/10 pt-3">
                    <p className="mb-2 text-xs text-stone-400">
                      Type <strong className="text-luxury-ivory">{event.title}</strong> to permanently delete all photos and this event:
                    </p>
                    <Input
                      placeholder="Confirm event title"
                      value={deleteConfirm}
                      onChange={(e) => setDeleteConfirm(e.target.value)}
                    />
                    <Button
                      variant="destructive"
                      className="mt-2 w-full"
                      disabled={deleteConfirm !== event.title}
                      onClick={handleDeleteEvent}
                    >
                      <Trash2 className="h-4 w-4" />
                      Permanently Delete Event
                    </Button>
                  </div>
                </CardContent>
              </Card>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
