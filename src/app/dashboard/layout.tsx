import { requirePageUser } from "@/lib/auth/guards";
import { DashboardNav } from "@/components/dashboard-nav";

export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const { user, profile } = await requirePageUser();

  return (
    <div className="min-h-screen bg-luxury-black text-luxury-ivory">
      <DashboardNav
        studioName={profile?.studio_name || profile?.full_name || "Photographer Studio"}
        email={profile?.email || user.email || ""}
      />
      <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
        {children}
      </main>
    </div>
  );
}
