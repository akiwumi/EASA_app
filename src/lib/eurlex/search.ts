import {
  buildEurLexTitleSearchQuery,
  decodeEntities,
  EURLEX_SPARQL_ENDPOINT,
  eurLexDocumentUrl,
  parseEurLexSparqlResults,
  USER_AGENT,
} from "../../../supabase/functions/_shared/source-connectors";

export const EURLEX_WEBSERVICE_URL = "https://eur-lex.europa.eu/EURLexWebService";

export type EurLexSearchResult = {
  celex: string;
  title: string;
  date: string | null;
  inForce: boolean | null;
  href: string;
};

export type EurLexSearchOutcome = {
  results: EurLexSearchResult[];
  provider: "eurlex-webservice" | "eurlex-sparql";
  warning?: string;
};

function xmlEscape(value: string) {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

/**
 * EUR-Lex expert query: legislation whose text matches the user's words and
 * mentions aviation. Quotes are stripped so user input cannot break out of
 * the phrase.
 */
export function buildExpertQuery(query: string) {
  const phrase = query.replace(/["\\]/g, " ").replace(/\s+/g, " ").trim();
  return `TE ~ "${phrase}" AND TE ~ "aviation" AND DTS_SUBDOM = LEGISLATION`;
}

export function buildSoapEnvelope(input: {
  username: string;
  password: string;
  query: string;
  pageSize: number;
}) {
  return `<soap:Envelope xmlns:soap="http://www.w3.org/2003/05/soap-envelope" xmlns:sear="http://eur-lex.europa.eu/search">
  <soap:Header>
    <wsse:Security soap:mustUnderstand="true" xmlns:wsse="http://docs.oasis-open.org/wss/2004/01/oasis-200401-wss-wssecurity-secext-1.0.xsd">
      <wsse:UsernameToken>
        <wsse:Username>${xmlEscape(input.username)}</wsse:Username>
        <wsse:Password Type="http://docs.oasis-open.org/wss/2004/01/oasis-200401-wss-username-token-profile-1.0#PasswordText">${xmlEscape(input.password)}</wsse:Password>
      </wsse:UsernameToken>
    </wsse:Security>
  </soap:Header>
  <soap:Body>
    <sear:searchRequest>
      <sear:expertQuery><![CDATA[${buildExpertQuery(input.query).replace(/]]>/g, "")}]]></sear:expertQuery>
      <sear:page>1</sear:page>
      <sear:pageSize>${input.pageSize}</sear:pageSize>
      <sear:searchLanguage>en</sear:searchLanguage>
    </sear:searchRequest>
  </soap:Body>
</soap:Envelope>`;
}

/** Pull CELEX numbers, titles and dates out of a doQuery SOAP response. */
export function parseSoapSearchResponse(xml: string): EurLexSearchResult[] {
  const results: EurLexSearchResult[] = [];
  const seen = new Set<string>();
  const resultRe = /<(?:\w+:)?result>([\s\S]*?)<\/(?:\w+:)?result>/gi;
  let match: RegExpExecArray | null;

  while ((match = resultRe.exec(xml)) !== null) {
    const block = match[1];
    const celex =
      block.match(/<(?:\w+:)?ID_CELEX>[\s\S]*?<(?:\w+:)?VALUE>([^<]+)<\/(?:\w+:)?VALUE>/i)?.[1]?.trim() ??
      block.match(/<(?:\w+:)?reference>[^<]*?CELEX:?([0-9A-Z()_-]+)/i)?.[1]?.trim();
    if (!celex || seen.has(celex)) continue;
    seen.add(celex);
    const title =
      block.match(/<(?:\w+:)?EXPRESSION_TITLE>[\s\S]*?<(?:\w+:)?VALUE>([\s\S]*?)<\/(?:\w+:)?VALUE>/i)?.[1] ?? celex;
    const date =
      block.match(/<(?:\w+:)?WORK_DATE_DOCUMENT>[\s\S]*?<(?:\w+:)?VALUE>([^<]+)<\/(?:\w+:)?VALUE>/i)?.[1]?.trim() ?? null;
    results.push({
      celex,
      title: decodeEntities(title.replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim(),
      date,
      inForce: null,
      href: decodeEntities(block.match(/<(?:\w+:)?document_link[^>]*>([^<]+)</i)?.[1]?.trim() ?? eurLexDocumentUrl(celex)),
    });
  }

  return results;
}

async function searchViaWebService(query: string, limit: number, username: string, password: string) {
  const response = await fetch(EURLEX_WEBSERVICE_URL, {
    method: "POST",
    headers: {
      "Content-Type": 'application/soap+xml; charset=utf-8; action="https://eur-lex.europa.eu/ws/doQuery"',
      "User-Agent": USER_AGENT,
    },
    body: buildSoapEnvelope({ username, password, query, pageSize: limit }),
    signal: AbortSignal.timeout(15000),
  });
  const text = await response.text();
  if (!response.ok || /<(?:\w+:)?Fault>/i.test(text)) {
    const reason = text.match(/<(?:\w+:)?Text[^>]*>([^<]+)</i)?.[1] ?? `HTTP ${response.status}`;
    throw new Error(reason);
  }
  return parseSoapSearchResponse(text).slice(0, limit);
}

async function searchViaSparql(query: string, limit: number) {
  const url = new URL(EURLEX_SPARQL_ENDPOINT);
  url.searchParams.set("query", buildEurLexTitleSearchQuery(query, limit));
  const response = await fetch(url, {
    headers: { Accept: "application/sparql-results+json", "User-Agent": USER_AGENT },
    signal: AbortSignal.timeout(20000),
  });
  if (!response.ok) throw new Error(`EUR-Lex SPARQL returned HTTP ${response.status}`);
  return parseEurLexSparqlResults(await response.json()).map((act) => ({
    celex: act.celex,
    title: act.title,
    date: act.date,
    inForce: act.inForce,
    href: act.url,
  }));
}

/**
 * Search EU aviation law on EUR-Lex. Uses the registered SOAP web service when
 * EURLEX_WS_USERNAME / EURLEX_WS_PASSWORD are set, otherwise the public Cellar
 * SPARQL endpoint (titles of acts adopted under the EASA Basic Regulation).
 */
export async function searchEurLex(query: string, limit = 8): Promise<EurLexSearchOutcome> {
  const trimmed = query.trim();
  if (trimmed.length < 2) return { results: [], provider: "eurlex-sparql" };

  const username = process.env.EURLEX_WS_USERNAME;
  const password = process.env.EURLEX_WS_PASSWORD;
  let warning: string | undefined;

  if (username && password) {
    try {
      return { results: await searchViaWebService(trimmed, limit, username, password), provider: "eurlex-webservice" };
    } catch (error) {
      warning = `EUR-Lex web service failed (${error instanceof Error ? error.message : "unknown error"}); showing title matches instead.`;
    }
  }

  try {
    return { results: await searchViaSparql(trimmed, limit), provider: "eurlex-sparql", warning };
  } catch (error) {
    return {
      results: [],
      provider: "eurlex-sparql",
      warning: `EUR-Lex search is unavailable right now (${error instanceof Error ? error.message : "unknown error"}).`,
    };
  }
}
