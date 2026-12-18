import { redirect } from "next/navigation";
import ProgrammesClient from "@/components/training/ProgrammesClient";
import { getTrainingPageContext, loadProgrammes } from "@/services/training";

export default async function TrainingProgrammesPage() {
  const ctx = await getTrainingPageContext();
  if (!ctx.orgId) redirect("/");

  const data = await loadProgrammes(ctx.orgId);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="easa-page-title">Training programmes</h1>
        <p className="mt-1 text-sm text-[var(--easa-color-text-muted)]">
          Create programmes, then add phases, lessons, reading assignments, and sign-offs.
        </p>
      </div>

      {!data.schemaReady ? (
        <div className="easa-card p-6">
          <p className="text-sm text-[var(--easa-color-danger)]">
            Training is not switched on for your school yet. Contact us and we will set it up.
          </p>
        </div>
      ) : (
        <ProgrammesClient
          programmes={data.programmes}
          canManage={ctx.role !== "viewer" && ctx.role !== "student"}
        />
      )}
    </div>
  );
}
