"use client";

import { useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import UsersTab from "@/components/admin/UsersTab";
import SourcesTab from "@/components/admin/SourcesTab";
import AutomationTab from "@/components/admin/AutomationTab";
import BrandingTab from "@/components/admin/BrandingTab";
import AiSettingsTab from "@/components/admin/AiSettingsTab";
import RegulatoryScopeSettings from "@/components/admin/RegulatoryScopeSettings";
import ClearDataButton from "@/components/admin/ClearDataButton";

const TABS = [
  { id: "school", label: "School and billing" },
  { id: "users", label: "Users" },
  { id: "sources", label: "EASA sources" },
  { id: "scope", label: "Regulatory scope" },
  { id: "automation", label: "Automation" },
  { id: "ai", label: "AI" },
  { id: "danger", label: "Danger zone" },
] as const;

type TabId = (typeof TABS)[number]["id"];

// Old tab names from links and bookmarks.
const ALIASES: Record<string, TabId> = {
  setup: "school",
  branding: "school",
  billing: "school",
  onboarding: "school",
  flightbooks: "school",
  exports: "school",
};

function resolveTab(raw: string | null): TabId {
  if (!raw) return "school";
  if (TABS.some((t) => t.id === raw)) return raw as TabId;
  return ALIASES[raw] ?? "school";
}

export default function SettingsClient({ schoolName }: { schoolName: string }) {
  const searchParams = useSearchParams();
  const [active, setActive] = useState<TabId>(resolveTab(searchParams.get("tab")));

  useEffect(() => {
    const url = new URL(window.location.href);
    if (url.searchParams.get("tab") === active) return;
    url.searchParams.set("tab", active);
    window.history.replaceState(window.history.state, "", url);
  }, [active]);

  return (
    <div className="space-y-6">
      <header>
        <h1 className="easa-page-title">Settings</h1>
        <p className="mt-1 text-sm text-[var(--easa-color-text-muted)]">
          Your school, its users, and how Flight Lyceum watches EASA for you.
        </p>
      </header>

      <div className="md:hidden">
        <label className="mb-1.5 block text-xs font-medium text-[var(--easa-color-text-muted)]" htmlFor="settings-section">
          Section
        </label>
        <select
          id="settings-section"
          className="easa-input w-full text-sm"
          value={active}
          onChange={(event) => setActive(event.target.value as TabId)}
        >
          {TABS.map((tab) => (
            <option key={tab.id} value={tab.id}>
              {tab.label}
            </option>
          ))}
        </select>
      </div>

      <div role="tablist" aria-label="Settings" className="hidden gap-1 border-b border-[var(--easa-color-border)] md:flex">
        {TABS.map((tab) => (
          <button
            key={tab.id}
            role="tab"
            type="button"
            aria-selected={active === tab.id}
            className={`-mb-px border-b-2 px-3 py-2.5 text-sm font-medium transition-colors ${
              active === tab.id
                ? tab.id === "danger"
                  ? "border-[var(--easa-color-danger)] text-[var(--easa-color-danger)]"
                  : "border-[var(--easa-color-accent)] text-[var(--easa-color-text-primary)]"
                : "border-transparent text-[var(--easa-color-text-muted)] hover:text-[var(--easa-color-text-secondary)]"
            }`}
            onClick={() => setActive(tab.id)}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {active === "school" && <BrandingTab />}
      {active === "users" && <UsersTab />}
      {active === "sources" && <SourcesTab />}
      {active === "scope" && <RegulatoryScopeSettings />}
      {active === "automation" && <AutomationTab />}
      {active === "ai" && <AiSettingsTab />}
      {active === "danger" && <ClearDataButton schoolName={schoolName} />}
    </div>
  );
}
