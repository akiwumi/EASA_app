import { Suspense } from "react";
import SettingsClient from "@/components/admin/SettingsClient";
import { getOrgAdminContext, getSupabaseAdminClient } from "@/lib/supabase/access";

export default async function SettingsPage() {
  const ctx = await getOrgAdminContext();
  let schoolName = "";
  if (ctx?.orgId) {
    const { data } = await getSupabaseAdminClient()
      .from("organizations")
      .select("name")
      .eq("id", ctx.orgId)
      .maybeSingle();
    schoolName = (data?.name as string | undefined) ?? "";
  }

  return (
    <Suspense>
      <SettingsClient schoolName={schoolName} />
    </Suspense>
  );
}
