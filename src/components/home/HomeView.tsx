"use client";

import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, Check, Loader2, RefreshCw } from "lucide-react";
import type { HomeData } from "@/services/home";
import { formatWhen } from "@/lib/utils/format-date";
import { HOME } from "@/lib/ui-copy";
import FlightbookUpload from "@/components/flightbooks/FlightbookUpload";
import RegulatoryScopeSettings from "@/components/admin/RegulatoryScopeSettings";

type CheckState = { status: "idle" | "running" | "done" | "error"; message?: string };

function useEasaCheck() {
  const router = useRouter();
  const [state, setState] = useState<CheckState>({ status: "idle" });
  async function run() {
    setState({ status: "running" });
    try {
      const res = await fetch("/api/run-scrape", { method: "POST" });
      const payload = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string };
      if (!res.ok || !payload.ok) throw new Error(payload.error ?? "The check did not finish.");
      setState({ status: "done" });
      router.refresh();
    } catch (error) {
      setState({
        status: "error",
        message: `${error instanceof Error ? error.message : "The check did not finish."} Try again in a minute.`,
      });
    }
  }
  return { state, run };
}

function sourcesLine(data: HomeData) {
  if (data.sourcesTotal === 0) return "No EASA sources are set up.";
  if (data.sourcesActive === data.sourcesTotal) return `All ${data.sourcesTotal} sources responding.`;
  return `${data.sourcesActive} of ${data.sourcesTotal} sources switched on.`;
}

function lastCheckLine(data: HomeData) {
  if (!data.lastCheckAt) return "EASA has not been checked yet.";
  if (data.lastCheckStatus === "running") return `A check started ${formatWhen(data.lastCheckAt).toLowerCase()} and is still running.`;
  if (!data.lastCheckOk) return `The last check, ${formatWhen(data.lastCheckAt).toLowerCase()}, did not finish.`;
  return `Last checked ${formatWhen(data.lastCheckAt).replace(/^Today/, "today").replace(/^Yesterday/, "yesterday")}.`;
}

/* ─── First run ─────────────────────────────────────────────────────────── */

function Step({
  n,
  title,
  done,
  open,
  children,
}: {
  n: number;
  title: string;
  done: boolean;
  open: boolean;
  children?: React.ReactNode;
}) {
  return (
    <li className="px-4 py-4 [&+li]:border-t [&+li]:border-[var(--easa-color-border)]">
      <div className="flex items-center gap-3">
        <span
          className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-sm font-semibold ${
            done
              ? "bg-[var(--easa-color-ok-soft)] text-[var(--easa-color-ok)]"
              : open
                ? "bg-[var(--easa-color-accent)] text-white"
                : "bg-[var(--easa-color-surface-2)] text-[var(--easa-color-text-muted)]"
          }`}
        >
          {done ? <Check size={15} strokeWidth={2.4} /> : n}
        </span>
        <h2 className={`text-base font-semibold ${!done && !open ? "text-[var(--easa-color-text-muted)]" : ""}`}>{title}</h2>
      </div>
      {open && children ? <div className="mt-4 pl-10">{children}</div> : null}
    </li>
  );
}

function FirstRun({ data, isAdmin }: { data: HomeData; isAdmin: boolean }) {
  const router = useRouter();
  const [scopeConfirmed, setScopeConfirmed] = useState(false);
  const { state, run } = useEasaCheck();

  const step1Done = data.hasManual;
  const step2Done = step1Done && scopeConfirmed;
  const step3Done = data.hasCompletedCheck;
  const current = !step1Done ? 1 : !step2Done ? 2 : 3;

  return (
    <div className="space-y-6">
      <header>
        <h1 className="easa-page-title">Welcome to Flight Lyceum</h1>
        <p className="mt-1 max-w-prose text-sm text-[var(--easa-color-text-muted)]">
          Three steps and Flight Lyceum starts watching EASA for you. When something changes that affects your manual, it
          drafts the new wording and puts it in your inbox.
        </p>
      </header>

      <ol className="easa-list">
        <Step n={1} title="Upload your manual" done={step1Done} open={current === 1}>
          <p className="mb-3 text-sm text-[var(--easa-color-text-secondary)]">
            Your operations or training manual. PDF, Word (.doc or .docx), text, Markdown or JSON.
          </p>
          <FlightbookUpload existingBooks={[]} onUploaded={() => router.refresh()} />
        </Step>
        <Step n={2} title="Choose what applies to you" done={step2Done} open={current === 2}>
          <p className="mb-3 text-sm text-[var(--easa-color-text-secondary)]">
            Tick the EASA Parts that cover your school. Updates to Parts you leave out are ignored.
          </p>
          <RegulatoryScopeSettings />
          <button type="button" className="easa-btn primary mt-4 text-sm" onClick={() => setScopeConfirmed(true)}>
            These are right
            <ArrowRight size={15} />
          </button>
        </Step>
        <Step n={3} title="Run your first check" done={step3Done} open={current === 3}>
          {!isAdmin ? (
            <p className="text-sm text-[var(--easa-color-text-secondary)]">Ask your school&apos;s admin to run the first check.</p>
          ) : state.status === "running" ? (
            <p className="flex items-center gap-2 text-sm text-[var(--easa-color-text-secondary)]">
              <Loader2 size={15} className="animate-spin" />
              Reading EASA and comparing it with your manual. This can take a few minutes.
            </p>
          ) : (
            <>
              <p className="mb-3 text-sm text-[var(--easa-color-text-secondary)]">
                Flight Lyceum reads the latest EASA publications and compares them with your manual.
              </p>
              <button type="button" className="easa-btn primary text-sm" onClick={() => void run()}>
                Run the check
              </button>
              {state.status === "error" ? <p className="mt-2 text-sm text-[var(--easa-color-danger)]">{state.message}</p> : null}
            </>
          )}
        </Step>
      </ol>
    </div>
  );
}

/* ─── Home ──────────────────────────────────────────────────────────────── */

export default function HomeView({ data, isAdmin, firstName }: { data: HomeData; isAdmin: boolean; firstName: string }) {
  const { state, run } = useEasaCheck();

  if (!data.hasManual || !data.hasCompletedCheck) {
    return <FirstRun data={data} isAdmin={isAdmin} />;
  }

  return (
    <div className="space-y-10">
      <header>
        <h1 className="easa-page-title">{firstName ? `Good to see you, ${firstName}` : "Home"}</h1>
      </header>

      {/* 1. Is anything waiting for me? */}
      <section aria-labelledby="waiting" className="rounded-2xl border border-[var(--easa-color-border)] bg-white p-6 sm:p-8">
        {data.toReview > 0 ? (
          <div className="flex flex-wrap items-end justify-between gap-6">
            <div>
              <h2 id="waiting" className="easa-page-title !text-4xl">
                {data.toReview === 1 ? HOME.waitingOne : HOME.waitingMany(data.toReview)}
              </h2>
              <p className="mt-2 text-sm text-[var(--easa-color-text-muted)]">
                Suggested changes to your manuals, drafted from recent EASA updates.
                {data.drafting > 0 ? ` ${data.drafting} more ${data.drafting === 1 ? "is" : "are"} still being drafted.` : ""}
              </p>
            </div>
            <Link href={data.firstReviewId ? `/inbox/${data.firstReviewId}` : "/inbox"} className="easa-btn primary !min-h-11 !px-5 text-base">
              {HOME.startReviewing}
              <ArrowRight size={16} />
            </Link>
          </div>
        ) : (
          <div>
            <h2 id="waiting" className="easa-page-title !text-4xl">{HOME.nothingWaiting}</h2>
            <p className="mt-2 text-sm text-[var(--easa-color-text-muted)]">
              {data.drafting > 0
                ? `${data.drafting} ${data.drafting === 1 ? "item is" : "items are"} being drafted and will be ready soon.`
                : data.lastCheckAt
                  ? `Nothing EASA published affects your manuals. ${lastCheckLine(data)}`
                  : "Nothing EASA published affects your manuals."}
            </p>
          </div>
        )}
      </section>

      {/* 2. Are my manuals up to date? */}
      <section aria-labelledby="manuals-title" className="space-y-3">
        <div className="flex items-baseline justify-between">
          <h2 id="manuals-title" className="text-base font-semibold">{HOME.manualsTitle}</h2>
          <Link href="/manuals" className="text-sm text-[var(--easa-color-text-secondary)] underline-offset-2 hover:underline">
            All manuals
          </Link>
        </div>
        <ul className="easa-list">
          {data.manuals.map((m) => (
            <li key={m.id} className="easa-list-row items-center">
              <div className="min-w-0 flex-1">
                <Link href={`/manuals/${m.id}`} className="text-sm font-semibold hover:underline">
                  {m.name}
                </Link>
                <p className="mt-0.5 text-xs text-[var(--easa-color-text-muted)]">
                  {m.versionNumber ? `Version ${m.versionNumber}` : "Original upload"} · {formatWhen(m.versionDate, { withTime: false })}
                </p>
              </div>
              {m.openItems > 0 ? (
                <span className="easa-status is-risk-medium">{m.openItems} open {m.openItems === 1 ? "item" : "items"}</span>
              ) : (
                <span className="easa-status is-ok">Up to date</span>
              )}
            </li>
          ))}
        </ul>
      </section>

      {/* 3. When did we last check EASA? */}
      <section aria-labelledby="checks-title" className="flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-[var(--easa-color-border)] pt-5">
        <h2 id="checks-title" className="sr-only">{HOME.lastCheckedTitle}</h2>
        <p className="flex-1 text-sm text-[var(--easa-color-text-secondary)]">
          {state.status === "running" ? (
            <span className="inline-flex items-center gap-2">
              <Loader2 size={14} className="animate-spin" /> Checking EASA now. This can take a few minutes.
            </span>
          ) : (
            <>
              {lastCheckLine(data)} {sourcesLine(data)}
            </>
          )}
        </p>
        {isAdmin ? (
          <button type="button" className="easa-btn secondary text-sm" disabled={state.status === "running"} onClick={() => void run()}>
            <RefreshCw size={14} />
            {HOME.checkNow}
          </button>
        ) : null}
        {state.status === "error" ? <p className="w-full text-sm text-[var(--easa-color-danger)]">{state.message}</p> : null}
      </section>
    </div>
  );
}
