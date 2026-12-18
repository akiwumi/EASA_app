import InboxQueue, { type InboxTab } from "@/components/inbox/InboxQueue";
import { fetchAiScrapedUpdates, type EasaUpdate } from "@/lib/ai-scraper";
import { getOrgAccessContext } from "@/lib/supabase/access";
import { isApproverRole } from "@/lib/roles";

export default async function InboxPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string; group?: string }>;
}) {
  const { tab, group } = await searchParams;
  const ctx = await getOrgAccessContext();
  const canManage = isApproverRole(ctx?.role);

  let unmatched: EasaUpdate[] = [];
  if (canManage && ctx?.orgId) {
    try {
      unmatched = (await fetchAiScrapedUpdates(ctx.orgId)).items.slice(0, 50);
    } catch {
      unmatched = [];
    }
  }

  const initialTab: InboxTab = tab === "drafting" || tab === "done" ? tab : "review";

  return (
    <InboxQueue
      canManage={canManage}
      initialTab={initialTab}
      initialGroupByPart={group === "part"}
      unmatched={unmatched}
    />
  );
}
