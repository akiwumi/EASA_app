import { notFound } from "next/navigation";
import DiagnosticsClient from "@/components/admin/DiagnosticsClient";
import { getSupabaseServerClient } from "@/lib/supabase/server";
import { canSeeDiagnostics } from "@/lib/platform-owner";

export default async function DiagnosticsPage() {
  const supabase = await getSupabaseServerClient();
  const user = supabase ? (await supabase.auth.getUser()).data.user : null;
  if (!canSeeDiagnostics(user?.email)) notFound();
  return <DiagnosticsClient />;
}
