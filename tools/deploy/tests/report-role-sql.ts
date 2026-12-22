import { readFileSync } from "node:fs";
import { join } from "node:path";

const TEMPLATE = join(import.meta.dirname, "../templates/docker/server/deploy.sh.tmpl");

/** The SQL deploy.sh runs as the superuser before a report (issue #1876): its heredoc, as psql reads it. */
export function readReportRoleSql(): string {
  const match = /<<'REPORT_ROLE_SQL'\n([\s\S]*?\n)REPORT_ROLE_SQL\n/.exec(readFileSync(TEMPLATE, "utf8"));
  if (!match?.[1]) throw new Error(`readReportRoleSql: no REPORT_ROLE_SQL heredoc in ${TEMPLATE}`);
  return match[1];
}

/** The heredoc's top-level statements, one by one: psql commits each on its own (every DO block ends on a `$$;` line). */
export function readReportRoleStatements(): string[] {
  return readReportRoleSql()
    .split(/(?<=^\$\$;)\n/m)
    .filter((statement) => statement.trim() !== "");
}
