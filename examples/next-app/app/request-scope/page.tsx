// Two readers of one render that share through the app's request scope (lib/request-scope.ts), on the build that
// keeps @softure-ai/db external (e2e/request-scope.spec.ts). Each reader counts its visit in the render's store: a
// shared store numbers them 1 and 2, a missing one 0 and 0. Nothing is shown; the numbers are attributes.
import { findRequestScope } from "../../lib/request-scope.ts";

export const dynamic = "force-dynamic";

function countVisit(): number {
  const scope = findRequestScope();
  if (scope === null) return 0;
  const visit = Number(scope.get("visits") ?? 0) + 1;
  scope.set("visits", visit);
  return visit;
}

function Reader() {
  return <span data-reader-visit={countVisit()} />;
}

export default function RequestScopePage() {
  return (
    <main className="page">
      <Reader />
      <Reader />
    </main>
  );
}
