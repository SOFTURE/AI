// ESLint flat config preset for a SOFTURE app: recommended JS and type-checked TypeScript rules,
// the build output ignored, and two test rules (integration tests as a black box, `test` from the
// app's fixtures). Next.js rules come in through `extends`, so the preset needs no Next package.
// The fixtures' test files also get `softure/shown-locators` (page-level locators wrapped in `shown`).
// The type-checked rules cover TypeScript files only: JavaScript files (`*.mjs` configs) have no type information.
import js from "@eslint/js";
import type { ESLint, Linter } from "eslint";
import { defineConfig, globalIgnores } from "eslint/config";
import globals from "globals";
import tseslint from "typescript-eslint";
import { softurePlugin } from "./shown-locators.js";

export { PAGE_LOCATOR_METHODS, SHOWN_FUNCTION, shownLocatorsRule, softurePlugin } from "./shown-locators.js";

export interface IntegrationBoundary {
  /** The integration tests. Default: `integration/**`. */
  files?: string[];
  /** Import patterns (gitignore style, as in `no-restricted-imports`) that reach the app's source. Default: `@/*`. */
  appSource?: string[];
}

export interface FixturesImport {
  /**
   * The module the tests take `test` from instead of `@playwright/test` or `@softure-ai/testing/playwright`,
   * e.g. `./fixtures` or a package.
   */
  module: string;
  /** The test files the rule covers. Default: `e2e/**` and `integration/**`. */
  files?: string[];
  /** Files that may import `test` from either base module: the fixtures module itself. */
  exempt?: string[];
  /**
   * Extra rules for the same test files, e.g. `no-restricted-syntax` guards. `no-restricted-imports` stays the
   * preset's own: naming it here throws.
   */
  rules?: Linter.RulesRecord;
  /**
   * `softure/shown-locators` on the same test files: a page-level `locator` / `getByText` / `getByLabel` /
   * `getByPlaceholder` / `getByTestId` / `getByAltText` / `getByTitle` call must be wrapped in `shown(…)` from
   * `@softure-ai/testing/playwright`. Default: on; `false` turns it off.
   */
  shownLocators?: boolean;
}

export interface SoftureEslintOptions {
  /** The folder of the app's tsconfig.json, for type-checked rules: `import.meta.dirname` in eslint.config.mjs. */
  tsconfigRootDir: string;
  /** Configs placed after the preset's base rules, e.g. Next's `core-web-vitals` flat config. */
  extends?: Linter.Config[];
  /** Ignored paths on top of the build output. */
  ignores?: string[];
  /** Integration tests import nothing from the app's source; `false` turns the rule off. */
  integration?: IntegrationBoundary | false;
  /** Tests take `test` from the app's fixtures; off when not given. */
  fixtures?: FixturesImport;
}

export const DEFAULT_IGNORES = [
  "**/dist/**",
  "**/.next/**",
  "**/next-env.d.ts",
  "coverage/**",
  "test-results/**",
  "playwright-report/**",
];
export const DEFAULT_INTEGRATION_FILES = ["integration/**"];
export const DEFAULT_APP_SOURCE = ["@/*"];
export const DEFAULT_FIXTURES_FILES = ["e2e/**", "integration/**"];
export const TYPESCRIPT_FILES = ["**/*.{ts,tsx,mts,cts}"];
/** The modules whose `test` the app's fixtures extend; tests import `test` from the fixtures instead. */
export const FIXTURES_BASE_MODULES = ["@playwright/test", "@softure-ai/testing/playwright"];

const TYPESCRIPT_PLUGIN = "@typescript-eslint";

const RULE = "no-restricted-imports";
const PLUGIN = "softure";

interface RestrictedImports {
  paths: { name: string; importNames?: string[]; message: string }[];
  patterns: { group: string[]; message: string }[];
}

/** `test` from each base module, except the one the app names as its fixtures module. */
function getFixturesPaths(fixtures: FixturesImport): RestrictedImports["paths"] {
  return FIXTURES_BASE_MODULES.filter((name) => name !== fixtures.module).map((name) => ({
    name,
    importNames: ["test"],
    message: `Import test from ${fixtures.module}: the app's fixtures extend the test of ${name}.`,
  }));
}

/** The app's extra rules for the test files; `no-restricted-imports` would replace the preset's entry. */
function getFixturesExtraRules(fixtures: FixturesImport): Linter.RulesRecord {
  const rules = fixtures.rules ?? {};
  if (RULE in rules) {
    throw new TypeError(
      `fixtures.rules must not set ${RULE}: the preset sets it for the test files; add other rules there instead.`,
    );
  }
  return rules;
}

function getAppSourcePatterns(integration: IntegrationBoundary): RestrictedImports["patterns"] {
  return [
    {
      group: integration.appSource ?? DEFAULT_APP_SOURCE,
      message: "Integration tests are a black box: drive the app through HTTP and the browser, not its source.",
    },
  ];
}

function toRule(restricted: RestrictedImports): Linter.RuleEntry {
  return ["error", restricted];
}

/**
 * The test rules as config objects. ESLint lets the last matching object set a rule's options,
 * so the integration files get the fixtures rule and the black box rule in one entry.
 */
function getTestImportConfigs(options: SoftureEslintOptions): Linter.Config[] {
  const integration = options.integration === false ? null : (options.integration ?? {});
  const { fixtures } = options;
  const configs: Linter.Config[] = [];
  if (fixtures) {
    configs.push({
      name: "softure/fixtures-import",
      files: fixtures.files ?? DEFAULT_FIXTURES_FILES,
      rules: { ...getFixturesExtraRules(fixtures), [RULE]: toRule({ paths: getFixturesPaths(fixtures), patterns: [] }) },
    });
  }
  if (fixtures && fixtures.shownLocators !== false) {
    configs.push({
      name: "softure/shown-locators",
      files: fixtures.files ?? DEFAULT_FIXTURES_FILES,
      rules: { [`${PLUGIN}/shown-locators`]: "error" },
    });
  }
  if (integration) {
    configs.push({
      name: "softure/integration-black-box",
      files: integration.files ?? DEFAULT_INTEGRATION_FILES,
      rules: {
        [RULE]: toRule({
          paths: fixtures ? getFixturesPaths(fixtures) : [],
          patterns: getAppSourcePatterns(integration),
        }),
      },
    });
  }
  if (fixtures?.exempt?.length) {
    configs.push({ name: "softure/fixtures-module", files: fixtures.exempt, rules: { [RULE]: "off" } });
  }
  return configs;
}

/**
 * The `@typescript-eslint` plugin a config in `extends` registers (Next's does), else the preset's own. Reusing it
 * keeps two installed copies of typescript-eslint from failing with "Cannot redefine plugin".
 */
function getTypeScriptPlugin(extendsConfigs: Linter.Config[]): ESLint.Plugin {
  const registered = extendsConfigs.find((config) => config.plugins?.[TYPESCRIPT_PLUGIN])?.plugins?.[TYPESCRIPT_PLUGIN];
  return registered ?? tseslint.plugin;
}

/**
 * typescript-eslint's type-checked configs with their rules and parser scoped to TypeScript files. The plugin stays
 * registered for every file, so a JavaScript file may still name one of its rules in an `eslint-disable` comment.
 */
function getTypeCheckedConfigs(plugin: ESLint.Plugin): Linter.Config[] {
  return (tseslint.configs.recommendedTypeChecked as Linter.Config[]).flatMap(({ plugins, ...config }) => [
    ...(plugins ? [{ name: "softure/typescript-plugin", plugins: { ...plugins, [TYPESCRIPT_PLUGIN]: plugin } }] : []),
    { ...config, files: config.files ?? TYPESCRIPT_FILES },
  ]);
}

/** The app's whole flat config: `export default createSoftureEslintConfig({ tsconfigRootDir: import.meta.dirname })`. */
export function createSoftureEslintConfig(options: SoftureEslintOptions): Linter.Config[] {
  const extendsConfigs = options.extends ?? [];
  return defineConfig([
    globalIgnores([...DEFAULT_IGNORES, ...(options.ignores ?? [])]),
    js.configs.recommended,
    ...getTypeCheckedConfigs(getTypeScriptPlugin(extendsConfigs)),
    { name: "softure/language-options", languageOptions: { globals: { ...globals.browser, ...globals.node } } },
    { name: "softure/plugin", plugins: { [PLUGIN]: softurePlugin } },
    ...extendsConfigs,
    // After `extends`: the type-checked rules need typescript-eslint's parser with type information, whatever
    // parser an extended config (Next's Babel parser) sets for TypeScript files.
    {
      name: "softure/typescript-parser",
      files: TYPESCRIPT_FILES,
      languageOptions: {
        parser: tseslint.parser,
        parserOptions: { projectService: true, tsconfigRootDir: options.tsconfigRootDir },
      },
    },
    ...getTestImportConfigs(options),
  ]);
}
