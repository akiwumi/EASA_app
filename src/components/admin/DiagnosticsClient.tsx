"use client";

import { useRouter } from "next/navigation";
import SetupTab from "@/components/admin/SetupTab";

/** Pipeline internals for developers and platform owners. Never linked for customers. */
export default function DiagnosticsClient() {
  const router = useRouter();
  return (
    <div className="space-y-6">
      <header>
        <h1 className="easa-page-title">Diagnostics</h1>
        <p className="mt-1 text-sm text-[var(--easa-color-text-muted)]">
          Pipeline internals. Visible in development and to platform owners only.
        </p>
      </header>
      <SetupTab onOpenTab={(tab) => router.push(`/settings?tab=${tab}`)} />
    </div>
  );
}
