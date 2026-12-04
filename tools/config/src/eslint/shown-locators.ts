// The `shown-locators` rule: a page-level locator in a Playwright spec must be wrapped in `shown(…)`, so it never
// matches React's hidden streamed copy of the page (`<div hidden id="S:0">`). Needs type information: a page is known
// by its type (Playwright's `Page` or `Frame`), whatever the variable is called. It reads typescript-eslint's parser
// services directly, so the preset needs no `@typescript-eslint/utils`; without type information it reports nothing.
import type { Rule } from "eslint";
import type { CallExpression, Node } from "estree";

/** The page and frame methods whose locators can match a `[hidden]` subtree. `getByRole` skips hidden subtrees. */
export const PAGE_LOCATOR_METHODS = [
  "locator",
  "getByText",
  "getByLabel",
  "getByPlaceholder",
  "getByTestId",
  "getByAltText",
  "getByTitle",
] as const;

/** The function a page-level locator must be the direct argument of. */
export const SHOWN_FUNCTION = "shown";

const PAGE_TYPES = new Set(["Page", "Frame"]);
const EXEMPT_OPTIONS = new Set(["has", "hasNot"]);
const PLAYWRIGHT_DECLARATION = /[\\/]playwright(-core)?[\\/]/;

// The slice of TypeScript's API the rule uses, so the preset does not import `typescript` itself.
interface TypeScriptSymbol {
  getName(): string;
  getDeclarations(): { getSourceFile(): { fileName: string } }[] | undefined;
}
interface TypeScriptType {
  getSymbol(): TypeScriptSymbol | undefined;
  isUnion(): this is TypeScriptType & { types: TypeScriptType[] };
}
interface TypeServices {
  getTypeAtLocation(node: Node): TypeScriptType;
}

/** The type lookup of typescript-eslint's parser services, or `null` when the file has no type information. */
function getTypeServices(context: Rule.RuleContext): TypeServices | null {
  const services = context.sourceCode.parserServices as
    | {
        program?: { getTypeChecker(): { getTypeAtLocation(node: unknown): TypeScriptType } } | null;
        esTreeNodeToTSNodeMap?: { get(node: Node): unknown };
      }
    | undefined;
  const program = services?.program;
  const nodeMap = services?.esTreeNodeToTSNodeMap;
  if (!program || !nodeMap) return null;
  const checker = program.getTypeChecker();
  return { getTypeAtLocation: (node) => checker.getTypeAtLocation(nodeMap.get(node)) };
}

/** Playwright's `Page` or `Frame`, or a union with one of them (a helper's `Page | Locator` scope). */
function isPageType(type: TypeScriptType): boolean {
  if (type.isUnion()) return type.types.some(isPageType);
  const symbol = type.getSymbol();
  if (!symbol || !PAGE_TYPES.has(symbol.getName())) return false;
  return (symbol.getDeclarations() ?? []).some((declaration) => PLAYWRIGHT_DECLARATION.test(declaration.getSourceFile().fileName));
}

/** `node` is the first argument of a `shown(…)` call. */
function isShownArgument(node: CallExpression & Rule.NodeParentExtension): boolean {
  const { parent } = node;
  return (
    parent.type === "CallExpression" &&
    parent.callee.type === "Identifier" &&
    parent.callee.name === SHOWN_FUNCTION &&
    parent.arguments[0] === node
  );
}

/**
 * `node` only narrows another locator: the value of a `has` / `hasNot` option (matched inside the outer locator's
 * elements) or the argument of `.and(…)` (an intersection with the receiver, as in `shown` itself).
 */
function isNarrowingArgument(node: CallExpression & Rule.NodeParentExtension): boolean {
  const { parent } = node;
  if (
    parent.type === "CallExpression" &&
    parent.arguments.includes(node) &&
    parent.callee.type === "MemberExpression" &&
    parent.callee.property.type === "Identifier" &&
    parent.callee.property.name === "and"
  ) {
    return true;
  }
  if (parent.type !== "Property" || parent.value !== node) return false;
  const { key } = parent;
  const name = key.type === "Identifier" ? key.name : key.type === "Literal" ? String(key.value) : null;
  return name !== null && EXEMPT_OPTIONS.has(name);
}

const METHODS = new Set<string>(PAGE_LOCATOR_METHODS);

export const shownLocatorsRule: Rule.RuleModule = {
  meta: {
    type: "problem",
    docs: {
      description: "Wrap page-level Playwright locators in shown() so they never match React's hidden streamed copy of the page.",
    },
    schema: [],
    messages: {
      wrap:
        "Wrap page.{{method}}(…) in shown(…) from @softure-ai/testing/playwright: while Next streams the page, React keeps a hidden copy of it in <div hidden>, which this locator also matches.",
    },
  },
  create(context) {
    const types = getTypeServices(context);
    if (!types) return {};
    return {
      CallExpression(node) {
        const { callee } = node;
        if (callee.type !== "MemberExpression" || callee.computed || callee.property.type !== "Identifier") return;
        const method = callee.property.name;
        if (!METHODS.has(method)) return;
        if (isShownArgument(node) || isNarrowingArgument(node)) return;
        if (callee.object.type === "Super" || !isPageType(types.getTypeAtLocation(callee.object))) return;
        context.report({ node, messageId: "wrap", data: { method } });
      },
    };
  },
};

/** The preset's ESLint plugin (`softure`): `softure/shown-locators`. */
export const softurePlugin = {
  meta: { name: "@softure-ai/config" },
  rules: { "shown-locators": shownLocatorsRule },
};
