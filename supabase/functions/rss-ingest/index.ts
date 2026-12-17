import { serve } from "https://deno.land/std@0.224.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.4";
import {
  fetchSourceItems,
  INGESTIBLE_SOURCE_TYPES,
} from "../_shared/source-connectors.ts";

// Ingests every feed-like source (EASA RSS, EUR-Lex, Easy Access Rules XML
// history, Airworthiness Directives, EASA E2) into rss_items.

serve(async (request) => {
  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const supabaseKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");

  if (!supabaseUrl || !supabaseKey) {
    return new Response(
      JSON.stringify({ ok: false, error: "Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY." }),
      { status: 400, headers: { "Content-Type": "application/json" } },
    );
  }

  const supabase = createClient(supabaseUrl, supabaseKey);
  const payload = await request.json().catch(() => ({}));
  const organizationId =
    typeof payload?.organizationId === "string" && payload.organizationId
      ? payload.organizationId
      : null;

  // Load all active feed-like sources
  let sourcesQuery = supabase
    .from("sources")
    .select("id, url, type, organization_id")
    .eq("active", true)
    .in("type", INGESTIBLE_SOURCE_TYPES);

  if (organizationId) {
    sourcesQuery = sourcesQuery.or(`organization_id.eq.${organizationId},organization_id.is.null`);
  }

  const { data: sources, error: sourcesError } = await sourcesQuery;

  if (sourcesError) {
    return new Response(
      JSON.stringify({ ok: false, error: sourcesError.message }),
      { status: 500, headers: { "Content-Type": "application/json" } },
    );
  }

  if (!sources || sources.length === 0) {
    return new Response(
      JSON.stringify({ ok: true, count: 0, results: [], note: "No active sources found in database." }),
      { status: 200, headers: { "Content-Type": "application/json" } },
    );
  }

  const e2ApiToken = Deno.env.get("E2_API_TOKEN") ?? null;

  async function ingestSource(source: { id: string; url: string; type: string; organization_id: string | null }): Promise<{ feed: string; type: string; inserted: number; error: string | null }> {
    try {
      const items = await fetchSourceItems(source, { e2ApiToken });

      if (items.length === 0) {
        return { feed: source.url, type: source.type, inserted: 0, error: null };
      }

      const payload = items.map((item) => ({
        ...item,
        source_id: source.id,
        organization_id: source.organization_id ?? organizationId,
      }));

      const { error: insertError } = await supabase
        .from("rss_items")
        .upsert(payload, { onConflict: "source_id,external_id,organization_id" });

      if (insertError) {
        return { feed: source.url, type: source.type, inserted: 0, error: insertError.message };
      }
      return { feed: source.url, type: source.type, inserted: payload.length, error: null };
    } catch (err) {
      return {
        feed: source.url,
        type: source.type,
        inserted: 0,
        error: err instanceof Error ? err.message : "Unknown error",
      };
    }
  }

  // Fetch all feeds in parallel instead of sequentially
  const ingestResults = await Promise.all(sources.map(ingestSource));
  const totalInserted = ingestResults.reduce((sum, r) => sum + r.inserted, 0);

  return new Response(
    JSON.stringify({ ok: true, count: totalInserted, results: ingestResults }),
    { status: 200, headers: { "Content-Type": "application/json" } },
  );
});
