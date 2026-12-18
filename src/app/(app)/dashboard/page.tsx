import { redirect } from "next/navigation";
import HomeView from "@/components/home/HomeView";
import { loadOrgContext } from "@/services/dashboard";
import { loadHomeData } from "@/services/home";
import { getSupabaseServerClient } from "@/lib/supabase/server";
import { isApproverRole, landingPathForRole } from "@/lib/roles";

export default async function HomePage() {
  const org = await loadOrgContext();
  if (!org) redirect("/");
  if (!isApproverRole(org.role)) redirect(landingPathForRole(org.role));

  const supabase = await getSupabaseServerClient();
  const user = supabase ? (await supabase.auth.getUser()).data.user : null;
  const rawName =
    (user?.user_metadata?.full_name as string | undefined) ??
    (user?.user_metadata?.name as string | undefined) ??
    "";
  const firstName = rawName.trim().split(/\s+/)[0] ?? "";

  const data = await loadHomeData(org.organizationId);

  return <HomeView data={data} isAdmin={org.role === "admin"} firstName={firstName} />;
}
