// Source connectors shared by the rss-ingest Edge Function (Deno) and unit
// tests (Node). Keep this file free of runtime-specific imports: it only uses
// the global fetch, URL and AbortSignal APIs that both runtimes provide.
//
// Every connector turns one row of the `sources` table into rows for
// `rss_items`, so the downstream ai-analyze step treats them all alike.

export type SourceType = "rss" | "html" | "eurlex" | "ear_xml" | "easa_ad" | "easa_e2";

/** Source types the rss-ingest function fetches. `html` belongs to regulation-ingest. */
export const INGESTIBLE_SOURCE_TYPES: SourceType[] = ["rss", "eurlex", "ear_xml", "easa_ad", "easa_e2"];

export type IngestItem = {
  external_id: string;
  title: string;
  summary: string;
  link: string;
  category: string;
  published_at: string | null;
  raw_xml: string;
};

export type ConnectorSource = { id: string; url: string; type: string };

export type ConnectorEnv = {
  /** Bearer token for the EASA E2 (ECCAIRS 2) API, issued during E2 onboarding. */
  e2ApiToken?: string | null;
  /** Only items published on or after this date are kept (connectors with long histories). */
  since?: Date;
  fetchImpl?: typeof fetch;
};

export const USER_AGENT = "EASA-Compliance-Bot/1.0";
export const EURLEX_SPARQL_ENDPOINT = "https://publications.europa.eu/webapi/rdf/sparql";
export const EAR_PUBLICATION_HISTORY_URL = "https://www.easa.europa.eu/gcs/files/publication-history.xml";
export const EASA_AD_LIST_URL = "https://ad.easa.europa.eu/";

/** CELEX numbers of the EASA Basic Regulations. Acts adopted under them are aviation law. */
export const EASA_BASIC_REGULATION_CELEX = ["32018R1139", "32008R0216"];

const DEFAULT_LOOKBACK_DAYS = 180;

function defaultSince() {
  return new Date(Date.now() - DEFAULT_LOOKBACK_DAYS * 24 * 60 * 60 * 1000);
}

function toIso(value: string | null | undefined): string | null {
  if (!value) return null;
  const date = new Date(value.trim());
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

export function decodeEntities(text: string) {
  return text
    .replace(/&nbsp;/g, " ")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;|&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, code) => String.fromCharCode(Number(code)))
    .replace(/&amp;/g, "&");
}

function stripTags(html: string) {
  return decodeEntities(html.replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim();
}

/** Extract content of an XML tag, stripping CDATA wrappers. */
export function extractTag(xml: string, tag: string): string {
  const re = new RegExp(
    `<${tag}[^>]*>(?:<!\\[CDATA\\[)?([\\s\\S]*?)(?:\\]\\]>)?<\\/${tag}>`,
    "i",
  );
  const m = xml.match(re);
  return m ? m[1].trim() : "";
}

// ---------------------------------------------------------------------------
// RSS 2.0 (EASA document library feeds)
// ---------------------------------------------------------------------------

export function parseRssItems(xmlText: string): IngestItem[] {
  const items: IngestItem[] = [];
  const itemRe = /<item[\s>]([\s\S]*?)<\/item>/gi;
  let m: RegExpExecArray | null;

  while ((m = itemRe.exec(xmlText)) !== null) {
    const block = m[1];
    const title = extractTag(block, "title") || "Untitled";
    const link = extractTag(block, "link");
    const guid = extractTag(block, "guid") || link || crypto.randomUUID();
    const summary = extractTag(block, "description") || extractTag(block, "summary");
    const category = extractTag(block, "category") || "General";
    const pubDate = extractTag(block, "pubDate") || extractTag(block, "dc:date") || extractTag(block, "published");

    if (title && (link || guid)) {
      items.push({
        external_id: guid,
        title,
        summary,
        link,
        category,
        published_at: toIso(pubDate),
        raw_xml: m[0].slice(0, 2000),
      });
    }
  }

  return items;
}

// ---------------------------------------------------------------------------
// EUR-Lex (Publications Office Cellar SPARQL endpoint, no key required)
// ---------------------------------------------------------------------------

const XSD = "http://www.w3.org/2001/XMLSchema#";

function sparqlString(value: string) {
  return `"${value.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;
}

/**
 * New EU acts adopted under the EASA Basic Regulations (implementing and
 * delegated regulations that amend Part-FCL, Part-ORA, Air OPS and so on).
 */
export function buildEurLexRecentActsQuery(since: Date, limit = 50) {
  const day = since.toISOString().slice(0, 10);
  const bases = EASA_BASIC_REGULATION_CELEX.map((celex) => `${sparqlString(celex)}^^<${XSD}string>`).join(" ");
  return `PREFIX cdm: <http://publications.europa.eu/ontology/cdm#>
SELECT DISTINCT ?celex ?date ?title WHERE {
  VALUES ?baseCelex { ${bases} }
  ?base cdm:resource_legal_id_celex ?baseCelex .
  ?work cdm:resource_legal_based_on_resource_legal ?base ;
        cdm:resource_legal_id_celex ?celex ;
        cdm:work_date_document ?date .
  ?expr cdm:expression_belongs_to_work ?work ;
        cdm:expression_title ?title ;
        cdm:expression_uses_language <http://publications.europa.eu/resource/authority/language/ENG> .
  FILTER(?date >= "${day}"^^<${XSD}date>)
}
ORDER BY DESC(?date)
LIMIT ${Math.max(1, Math.min(200, Math.floor(limit)))}`;
}

/** Title search across aviation acts, used by the in-app search when no SOAP credentials are set. */
export function buildEurLexTitleSearchQuery(query: string, limit = 10) {
  const terms = query
    .toLowerCase()
    .replace(/[^a-z0-9\u00c0-\u024f\s/-]/g, " ")
    .split(/\s+/)
    .filter((term) => term.length > 1)
    .slice(0, 6);
  const filters = terms.map((term) => `CONTAINS(LCASE(STR(?title)), ${sparqlString(term)})`).join(" && ");
  const bases = EASA_BASIC_REGULATION_CELEX.map((celex) => `${sparqlString(celex)}^^<${XSD}string>`).join(" ");
  return `PREFIX cdm: <http://publications.europa.eu/ontology/cdm#>
SELECT DISTINCT ?celex ?date ?title ?inForce WHERE {
  {
    VALUES ?baseCelex { ${bases} }
    ?base cdm:resource_legal_id_celex ?baseCelex .
    ?work cdm:resource_legal_based_on_resource_legal ?base .
  } UNION {
    VALUES ?celexValue { ${bases} }
    ?work cdm:resource_legal_id_celex ?celexValue .
  }
  ?work cdm:resource_legal_id_celex ?celex ;
        cdm:work_date_document ?date .
  OPTIONAL { ?work cdm:resource_legal_in-force ?inForce }
  ?expr cdm:expression_belongs_to_work ?work ;
        cdm:expression_title ?title ;
        cdm:expression_uses_language <http://publications.europa.eu/resource/authority/language/ENG> .
  ${filters ? `FILTER(${filters})` : ""}
}
ORDER BY DESC(?date)
LIMIT ${Math.max(1, Math.min(50, Math.floor(limit)))}`;
}

export function eurLexDocumentUrl(celex: string) {
  return `https://eur-lex.europa.eu/legal-content/EN/TXT/?uri=CELEX:${encodeURIComponent(celex)}`;
}

type SparqlBinding = Record<string, { value: string } | undefined>;

export type EurLexAct = {
  celex: string;
  date: string | null;
  title: string;
  inForce: boolean | null;
  url: string;
};

export function parseEurLexSparqlResults(json: unknown): EurLexAct[] {
  const bindings = (json as { results?: { bindings?: SparqlBinding[] } })?.results?.bindings ?? [];
  const seen = new Set<string>();
  const acts: EurLexAct[] = [];
  for (const row of bindings) {
    const celex = row.celex?.value?.trim();
    const title = row.title?.value?.replace(/\s+/g, " ").trim();
    if (!celex || !title || seen.has(celex)) continue;
    seen.add(celex);
    const inForceRaw = row.inForce?.value;
    acts.push({
      celex,
      date: row.date?.value ?? null,
      title,
      inForce: inForceRaw === undefined ? null : inForceRaw === "1" || inForceRaw === "true",
      url: eurLexDocumentUrl(celex),
    });
  }
  return acts;
}

export function eurLexActsToItems(acts: EurLexAct[]): IngestItem[] {
  return acts.map((act) => ({
    external_id: `celex:${act.celex}`,
    title: act.title,
    summary: `EU act ${act.celex} adopted under the EASA Basic Regulation. Official text on EUR-Lex.`,
    link: act.url,
    category: "EU Regulation (EUR-Lex)",
    published_at: toIso(act.date),
    raw_xml: JSON.stringify(act).slice(0, 2000),
  }));
}

// ---------------------------------------------------------------------------
// Easy Access Rules publication history XML
// ---------------------------------------------------------------------------

export type EarPublication = {
  domain: string;
  fileName: string;
  earName: string;
  date: string | null;
  notes: string;
  links: { type: string; md5: string | null; url: string }[];
};

export function parseEarPublicationHistory(xml: string, baseUrl = "https://www.easa.europa.eu"): EarPublication[] {
  const publications: EarPublication[] = [];
  const domainRe = /<Domain>([\s\S]*?)<\/Domain>/gi;
  let domainMatch: RegExpExecArray | null;

  while ((domainMatch = domainRe.exec(xml)) !== null) {
    const domainBlock = domainMatch[1];
    const domain = decodeEntities(extractTag(domainBlock.replace(/<file>[\s\S]*<\/file>/i, ""), "Name")) || "General";
    const fileRe = /<file>([\s\S]*?)<\/file>/gi;
    let fileMatch: RegExpExecArray | null;

    while ((fileMatch = fileRe.exec(domainBlock)) !== null) {
      const block = fileMatch[1];
      const fileName = decodeEntities(extractTag(block, "fileName"));
      if (!fileName) continue;

      const links: EarPublication["links"] = [];
      const linkRe = /<link\b([^>]*)>([\s\S]*?)<\/link>/gi;
      let linkMatch: RegExpExecArray | null;
      while ((linkMatch = linkRe.exec(block)) !== null) {
        const attrs = linkMatch[1];
        const type = attrs.match(/type="([^"]*)"/i)?.[1] ?? "file";
        const md5 = attrs.match(/md5="([^"]*)"/i)?.[1] ?? null;
        const href = decodeEntities(linkMatch[2].trim());
        if (!href) continue;
        links.push({ type, md5, url: new URL(href, baseUrl).toString() });
      }

      publications.push({
        domain,
        fileName,
        earName: decodeEntities(extractTag(block, "earName")) || fileName,
        date: toIso(extractTag(block, "date")),
        notes: decodeEntities(extractTag(block, "notes")),
        links,
      });
    }
  }

  return publications;
}

export function earPublicationsToItems(publications: EarPublication[], since: Date): IngestItem[] {
  return publications
    .filter((publication) => publication.date && new Date(publication.date) >= since)
    .map((publication) => {
      const pdf = publication.links.find((link) => link.type === "pdf");
      const xml = publication.links.find((link) => link.type.startsWith("xml"));
      const primary = pdf ?? xml ?? publication.links[0];
      const formats = publication.links.map((link) => link.type.toUpperCase()).join(", ");
      return {
        external_id: `ear:${publication.fileName}`,
        title: `${publication.earName}${publication.notes ? ` (${publication.notes})` : ""}`,
        summary: [
          `New Easy Access Rules publication in ${publication.domain}.`,
          publication.notes,
          formats ? `Formats: ${formats}.` : "",
        ].filter(Boolean).join(" "),
        link: primary?.url ?? EAR_PUBLICATION_HISTORY_URL,
        category: `Easy Access Rules · ${publication.domain}`,
        published_at: publication.date,
        raw_xml: JSON.stringify(publication).slice(0, 2000),
      };
    });
}

// ---------------------------------------------------------------------------
// EASA Airworthiness Directives (Safety Publications Tool, HTML list)
// ---------------------------------------------------------------------------

export type AirworthinessDirective = {
  number: string;
  url: string;
  issueDate: string | null;
  effectiveDate: string | null;
  subject: string;
  kind: string;
  approvalHolder: string;
  /** Issuing authority, e.g. "EU" for EASA or "CA" for Transport Canada. */
  issuedBy: string;
};

export function parseAdList(html: string): AirworthinessDirective[] {
  const tableStart = html.indexOf('class="ad-list"');
  if (tableStart < 0) return [];
  const tableEnd = html.indexOf("</table>", tableStart);
  const table = html.slice(tableStart, tableEnd > 0 ? tableEnd : undefined);

  const directives: AirworthinessDirective[] = [];
  const rowRe = /<tr\b[^>]*>([\s\S]*?)<\/tr>/gi;
  let rowMatch: RegExpExecArray | null;

  while ((rowMatch = rowRe.exec(table)) !== null) {
    const row = rowMatch[1];
    const cells = Array.from(row.matchAll(/<td\b[^>]*>([\s\S]*?)<\/td>/gi)).map((cell) => cell[1]);
    if (cells.length < 6) continue;

    const anchor = cells[0].match(/<a\s[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/i);
    if (!anchor) continue;

    const subjectCell = cells[3];
    const kind = subjectCell.match(/<img[^>]*title="([^"]+)"/i)?.[1] ?? "Airworthiness Directive";
    // Drop the "send comment" link that follows the subject on proposed ADs.
    const subject = stripTags(subjectCell.replace(/<br\s*\/?>[\s\S]*$/i, ""));

    const holderParts = Array.from(cells[4].matchAll(/<li\b[^>]*class="(?:tc_holder|type)"[^>]*>\s*([^<]+)/gi))
      .map((match) => decodeEntities(match[1]).trim())
      .filter(Boolean);

    directives.push({
      number: stripTags(anchor[2]),
      url: decodeEntities(anchor[1]),
      issueDate: toIso(stripTags(cells[2])),
      effectiveDate: toIso(stripTags(cells[5])),
      subject: subject || "Airworthiness Directive",
      kind,
      approvalHolder: holderParts.join(" · "),
      issuedBy: cells[1].match(/<img[^>]*(?:title|alt)="([^"]+)"/i)?.[1] ?? "EU",
    });
  }

  return directives;
}

export function airworthinessDirectivesToItems(directives: AirworthinessDirective[]): IngestItem[] {
  return directives.map((ad) => ({
    external_id: `ad:${ad.number}`,
    title: `${ad.kind === "Proposed AD" ? "Proposed AD" : "AD"} ${ad.number}: ${ad.subject}`,
    summary: [
      ad.issuedBy && ad.issuedBy !== "EU" ? `Issued by ${ad.issuedBy} (State of Design).` : "Issued by EASA.",
      ad.approvalHolder ? `Applies to ${ad.approvalHolder}.` : "",
      ad.effectiveDate ? `Effective ${ad.effectiveDate.slice(0, 10)}.` : "",
      ad.kind,
    ].filter(Boolean).join(" "),
    link: ad.url,
    category: "Airworthiness Directive",
    published_at: ad.issueDate,
    raw_xml: JSON.stringify(ad).slice(0, 2000),
  }));
}

// ---------------------------------------------------------------------------
// EASA E2 (ECCAIRS 2) API. EASA issues the endpoint and credentials during E2
// onboarding, and the calling IP must be allow-listed, so the source URL is
// whatever endpoint EASA gave the organisation. The response is mapped
// defensively because the payload shape depends on the endpoint used.
// ---------------------------------------------------------------------------

function pickString(record: Record<string, unknown>, keys: string[]) {
  for (const key of keys) {
    const value = record[key];
    if (typeof value === "string" && value.trim()) return value.trim();
    if (typeof value === "number") return String(value);
  }
  return "";
}

export function normalizeE2Items(json: unknown, endpoint: string): IngestItem[] {
  const container = json as Record<string, unknown> | unknown[] | null;
  const list: unknown[] = Array.isArray(container)
    ? container
    : (["items", "data", "results", "occurrences", "content", "value"]
        .map((key) => (container as Record<string, unknown> | null)?.[key])
        .find(Array.isArray) as unknown[] | undefined) ?? [];

  return list
    .filter((entry): entry is Record<string, unknown> => Boolean(entry) && typeof entry === "object")
    .map((record) => {
      const id = pickString(record, ["id", "occurrenceId", "reportId", "uuid", "reference", "fileNumber"]);
      const title = pickString(record, ["title", "headline", "name", "subject", "eventType", "occurrenceCategory"]);
      const summary = pickString(record, ["summary", "narrative", "description", "text"]);
      const date = pickString(record, ["publishedAt", "date", "occurrenceDate", "createdAt", "lastModified", "updatedAt"]);
      const link = pickString(record, ["url", "link", "href"]);
      return {
        external_id: `e2:${id || title}`,
        title: title || (id ? `E2 record ${id}` : "E2 record"),
        summary,
        link: link || endpoint,
        category: "EASA E2",
        published_at: toIso(date),
        raw_xml: JSON.stringify(record).slice(0, 2000),
      };
    })
    .filter((item) => item.external_id !== "e2:");
}

// ---------------------------------------------------------------------------
// Dispatcher
// ---------------------------------------------------------------------------

export class ConnectorError extends Error {}

async function fetchText(fetchImpl: typeof fetch, url: string, init?: RequestInit, timeoutMs = 20000) {
  const response = await fetchImpl(url, {
    ...init,
    headers: { "User-Agent": USER_AGENT, ...(init?.headers ?? {}) },
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!response.ok) throw new ConnectorError(`HTTP ${response.status}`);
  return response.text();
}

export async function fetchSourceItems(source: ConnectorSource, env: ConnectorEnv = {}): Promise<IngestItem[]> {
  const fetchImpl = env.fetchImpl ?? fetch;
  const since = env.since ?? defaultSince();

  try {
    new URL(source.url);
  } catch {
    throw new ConnectorError("Invalid source URL — check Sources settings.");
  }

  switch (source.type) {
    case "rss": {
      const items = parseRssItems(await fetchText(fetchImpl, source.url, undefined, 15000));
      if (!items.length) throw new ConnectorError("No <item> elements found in feed");
      return items;
    }
    case "eurlex": {
      const endpoint = new URL(source.url);
      endpoint.hash = "";
      endpoint.searchParams.set("query", buildEurLexRecentActsQuery(since));
      const text = await fetchText(fetchImpl, endpoint.toString(), {
        headers: { Accept: "application/sparql-results+json" },
      }, 45000);
      return eurLexActsToItems(parseEurLexSparqlResults(JSON.parse(text)));
    }
    case "ear_xml": {
      const xml = await fetchText(fetchImpl, source.url, undefined, 30000);
      const publications = parseEarPublicationHistory(xml, new URL(source.url).origin);
      if (!publications.length) throw new ConnectorError("No <file> entries found in the publication history XML");
      return earPublicationsToItems(publications, since);
    }
    case "easa_ad": {
      const html = await fetchText(fetchImpl, source.url, { headers: { Accept: "text/html" } }, 20000);
      const directives = parseAdList(html);
      if (!directives.length) throw new ConnectorError("No directives found — the AD list page layout may have changed");
      return airworthinessDirectivesToItems(directives);
    }
    case "easa_e2": {
      if (!env.e2ApiToken) {
        throw new ConnectorError(
          "EASA E2 is not configured. Set the E2_API_TOKEN secret on the Edge Function after EASA onboarding.",
        );
      }
      const text = await fetchText(fetchImpl, source.url, {
        headers: { Accept: "application/json", Authorization: `Bearer ${env.e2ApiToken}` },
      }, 20000);
      return normalizeE2Items(JSON.parse(text), source.url);
    }
    default:
      throw new ConnectorError(`Unsupported source type "${source.type}"`);
  }
}
