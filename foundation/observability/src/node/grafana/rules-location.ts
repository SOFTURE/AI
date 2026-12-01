/**
 * Where an app keeps its Grafana alert rules file, relative to the app's root. `grafana apply` and `grafana check`
 * read it when `--rules` is not given, so every app keeps the file in the same place.
 */
export const GRAFANA_RULES_PATH = "ops/grafana/rules.json";

/**
 * The Grafana folder UID of an app's alert rules: the app's name in kebab case, without an npm scope
 * (`@acme/Shop App` -> `shop-app`). A reader finds an app's rules in Grafana by this UID without its repository.
 */
export function toGrafanaFolderUid(appName: string): string {
  const unscoped = appName.startsWith("@") ? appName.slice(appName.indexOf("/") + 1) : appName;
  // Split and join instead of trimming dashes with an anchored regex, which backtracks on long runs of "-".
  return unscoped
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((part) => part !== "")
    .join("-");
}
