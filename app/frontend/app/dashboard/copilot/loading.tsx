import { DashboardShell } from "@/components/layout/DashboardShell";
import { PageSpinner } from "@/components/LoadingState";

export default function Loading() {
  return (
    <DashboardShell>
      <PageSpinner />
    </DashboardShell>
  );
}
