import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import { createJiti } from "jiti";

const jiti = createJiti(import.meta.url);
const connectors = jiti("../supabase/functions/_shared/source-connectors.ts");
const eurlexSearch = jiti("../src/lib/eurlex/search.ts");

const fixture = (name) => fs.readFileSync(`tests/fixtures/source-connectors/${name}`, "utf8");

test("EAR publication history XML is parsed into publications with absolute links", () => {
  const publications = connectors.parseEarPublicationHistory(fixture("ear-publication-history.xml"));
  assert.ok(publications.length >= 3);
  const first = publications[0];
  assert.equal(first.domain, "Basic Regulation");
  assert.match(first.earName, /Basic Regulation/);
  assert.ok(first.date?.startsWith("20"));
  assert.ok(first.links.every((link) => link.url.startsWith("https://www.easa.europa.eu/en/gcs/files/")));
  assert.ok(first.links[0].md5);
});

test("EAR publications are filtered by date and become stable rss_items", () => {
  const publications = connectors.parseEarPublicationHistory(fixture("ear-publication-history.xml"));
  const all = connectors.earPublicationsToItems(publications, new Date("2000-01-01"));
  assert.equal(all.length, publications.length);
  assert.ok(all.every((item) => item.external_id.startsWith("ear:")));
  assert.equal(new Set(all.map((item) => item.external_id)).size, all.length);
  assert.equal(connectors.earPublicationsToItems(publications, new Date("2999-01-01")).length, 0);
});

test("Airworthiness Directive list rows are parsed", () => {
  const directives = connectors.parseAdList(fixture("ad-list.html"));
  assert.ok(directives.length >= 3);
  for (const ad of directives) {
    assert.match(ad.number, /\d+-\d+/);
    assert.ok(ad.issuedBy.length >= 2);
    assert.match(ad.url, /^https:\/\/ad\.easa\.europa\.eu\/ad\//);
    assert.ok(ad.subject.length > 3);
    assert.doesNotMatch(ad.subject, /send comment/i);
    assert.ok(ad.issueDate);
  }
  const items = connectors.airworthinessDirectivesToItems(directives);
  assert.ok(items.every((item) => item.category === "Airworthiness Directive" && item.external_id.startsWith("ad:")));
});

test("EUR-Lex SPARQL results become de-duplicated acts with EUR-Lex links", () => {
  const acts = connectors.parseEurLexSparqlResults(JSON.parse(fixture("eurlex-sparql.json")));
  assert.ok(acts.length >= 1);
  for (const act of acts) {
    assert.match(act.celex, /^3\d{4}[A-Z]\d+/);
    assert.equal(act.url, `https://eur-lex.europa.eu/legal-content/EN/TXT/?uri=CELEX:${act.celex}`);
  }
  const items = connectors.eurLexActsToItems(acts);
  assert.ok(items.every((item) => item.external_id.startsWith("celex:")));
});

test("EUR-Lex queries are scoped to the EASA Basic Regulations and escape input", () => {
  const recent = connectors.buildEurLexRecentActsQuery(new Date("2026-01-01T00:00:00Z"), 1000);
  assert.match(recent, /"32018R1139"/);
  assert.match(recent, /"2026-01-01"\^\^/);
  assert.match(recent, /LIMIT 200/);

  const search = connectors.buildEurLexTitleSearchQuery('flight crew" } DROP', 5);
  assert.doesNotMatch(search, /crew" }/);
  assert.match(search, /CONTAINS\(LCASE\(STR\(\?title\)\), "flight"\)/);

  assert.equal(
    eurlexSearch.buildExpertQuery('drone "operations"'),
    'TE ~ "drone operations" AND TE ~ "aviation" AND DTS_SUBDOM = LEGISLATION',
  );
  const envelope = eurlexSearch.buildSoapEnvelope({ username: "a<b", password: "p&q", query: "x", pageSize: 5 });
  assert.match(envelope, /<wsse:Username>a&lt;b<\/wsse:Username>/);
  assert.match(envelope, /p&amp;q/);
});

test("E2 payloads are normalised from common container shapes", () => {
  const items = connectors.normalizeE2Items(
    { data: [{ id: 42, title: "Runway incursion", narrative: "…", occurrenceDate: "2026-12-01" }, { foo: 1 }] },
    "https://e2.example/api",
  );
  assert.equal(items.length, 1);
  assert.equal(items[0].external_id, "e2:42");
  assert.equal(items[0].link, "https://e2.example/api");
  assert.equal(items[0].published_at, "2026-12-01T00:00:00.000Z");
});

test("dispatcher routes each source type and reports configuration errors", async () => {
  const responses = {
    "https://www.easa.europa.eu/gcs/files/publication-history.xml": fixture("ear-publication-history.xml"),
    "https://ad.easa.europa.eu/": fixture("ad-list.html"),
  };
  const fetchImpl = async (url) => {
    const key = String(url);
    if (key.startsWith("https://publications.europa.eu/")) {
      assert.match(new URL(key).searchParams.get("query"), /resource_legal_based_on_resource_legal/);
      return new Response(fixture("eurlex-sparql.json"), { status: 200 });
    }
    if (responses[key]) return new Response(responses[key], { status: 200 });
    return new Response("nope", { status: 404 });
  };
  const env = { fetchImpl, since: new Date("2000-01-01") };

  const eurlex = await connectors.fetchSourceItems({ id: "1", type: "eurlex", url: "https://publications.europa.eu/webapi/rdf/sparql" }, env);
  assert.ok(eurlex.length >= 1);
  const ear = await connectors.fetchSourceItems({ id: "2", type: "ear_xml", url: "https://www.easa.europa.eu/gcs/files/publication-history.xml" }, env);
  assert.ok(ear.length >= 3);
  const ads = await connectors.fetchSourceItems({ id: "3", type: "easa_ad", url: "https://ad.easa.europa.eu/" }, env);
  assert.ok(ads.length >= 3);

  await assert.rejects(
    connectors.fetchSourceItems({ id: "4", type: "easa_e2", url: "https://e2.example/api" }, env),
    /E2_API_TOKEN/,
  );
  await assert.rejects(
    connectors.fetchSourceItems({ id: "5", type: "rss", url: "https://missing.example/feed.xml" }, env),
    /HTTP 404/,
  );
  await assert.rejects(
    connectors.fetchSourceItems({ id: "6", type: "pigeon", url: "https://x.example" }, env),
    /Unsupported source type/,
  );
});

test("rss-ingest picks up every connector type, not just RSS", () => {
  const ingest = fs.readFileSync("supabase/functions/rss-ingest/index.ts", "utf8");
  assert.match(ingest, /\.in\("type", INGESTIBLE_SOURCE_TYPES\)/);
  assert.match(ingest, /fetchSourceItems\(source, \{ e2ApiToken \}\)/);
  assert.deepEqual(connectors.INGESTIBLE_SOURCE_TYPES, ["rss", "eurlex", "ear_xml", "easa_ad", "easa_e2"]);
});
