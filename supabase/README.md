# Supabase Setup

This folder contains schema migrations, storage policies, seed data, and Edge
Functions for RSS ingestion, regulation ingestion, and AI analysis.

## 1) Create a Supabase project
- Create a new project in Supabase.
- Note your `SUPABASE_URL`, `SUPABASE_ANON_KEY`, and `SUPABASE_SERVICE_ROLE_KEY`.

## 2) Run schema + storage + seed
- In Supabase SQL editor, run:
  - `supabase/migrations/schema/001_init.sql`
  - `supabase/migrations/schema/002_roles_permissions.sql`
  - `supabase/migrations/schema/004_reg_documents.sql`
  - `supabase/migrations/schema/014_rag_embeddings.sql`
  - `supabase/migrations/schema/016_rag_match_functions.sql`
  - `supabase/migrations/schema/017_source_snapshot_storage_metadata.sql`
  - `supabase/migrations/storage/001_buckets.sql`
  - `supabase/migrations/storage/002_easa_source_files.sql`
  - `supabase/sql/seed/001_easa_sources.sql`
  - `supabase/sql/seed/002_html_sources.sql`

- Key outcomes:
  - `rss-ingest` writes feed items into `rss_items`
  - `regulation-ingest` writes chunked regulation text into `document_sections`
  - `pgvector` powers `match_document_sections` for EASA regulation search
  - raw EASA source files are stored in the `easa-source-files` bucket

## 3) Deploy Edge Functions
- Deploy:
  - `supabase/functions/rss-ingest`
  - `supabase/functions/regulation-ingest`
  - `supabase/functions/ai-analyze`
- Set function environment variables:
  - `SUPABASE_URL`
  - `SUPABASE_SERVICE_ROLE_KEY`
  - `OPENAI_API_KEY` (optional; enables real AI analysis)
  - `OPENAI_EMBEDDING_MODEL` (optional; defaults to `text-embedding-3-small`)
  - `E2_API_TOKEN` (optional; only for an `easa_e2` source, see below)
- `rss-ingest` handles every feed-like source type. Connectors live in
  `supabase/functions/_shared/source-connectors.ts`:

  | `sources.type` | Source | Notes |
  |---|---|---|
  | `rss` | EASA document library RSS feeds | |
  | `eurlex` | EUR-Lex Cellar SPARQL endpoint | New EU acts adopted under the EASA Basic Regulation (EU) 2018/1139 or (EC) 216/2008. No key. |
  | `ear_xml` | Easy Access Rules publication history XML | Publications from the last 180 days, with PDF and XML links. |
  | `easa_ad` | EASA Safety Publications Tool (`ad.easa.europa.eu`) | Parses the latest directives on the list page. No official API exists, so a layout change breaks it. |
  | `easa_e2` | EASA E2 (ECCAIRS 2) API | Not seeded. Needs EASA E2 onboarding, an allow-listed IP, the endpoint EASA gives you as the source URL, and `E2_API_TOKEN`. |

## 4) Schedule the pipeline
- Create a scheduled job in Supabase:
  - Run `rss-ingest` daily.
  - Run `regulation-ingest` after RSS ingestion.
  - Run `ai-analyze` after regulation ingestion.

## 5) Configure the Next.js app
- Create `.env.local` in the repo root with:
  - `NEXT_PUBLIC_SUPABASE_URL`
  - `NEXT_PUBLIC_SUPABASE_ANON_KEY`
  - `SUPABASE_SERVICE_ROLE_KEY`
  - `EURLEX_WS_USERNAME` / `EURLEX_WS_PASSWORD` (optional): credentials for the
    EUR-Lex search web service (free registration on EUR-Lex). Without them the
    Search page's "EU law" results use the public SPARQL endpoint, which matches
    act titles only.

The dashboard "Run AI scrape" button calls `/api/run-scrape`, which invokes
RSS ingest, regulation ingest, and AI analysis in sequence.

## 6) Daily schedule
- The dashboard includes a daily automation schedule card.
- Schedule settings are stored in the `schedules` table and are restricted to
  `admin` users via RLS.
