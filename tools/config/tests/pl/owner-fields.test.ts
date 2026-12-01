import { describe, expect, it } from "vitest";
import { findPolishText } from "../../src/language/index.js";
import { blankOwnerFieldValues } from "../../src/language/owner-fields.js";

// This file lives in a folder named pl/, so the language gate exempts it: owner fields are written in Polish here.
// Owner fields (WORKFLOW §12.1.1 of @softure-ai/skills) are addressed to the owner in chatLanguage (issue #1590).

const ROADMAP = "context/foundation/roadmap.md";

const OWNER_ENTRY = [
  "- [ ] **VC-17** Create the directory reviewer account",
  "  - why: Bez konta recenzent katalogu nie zaloguje się, więc zgłoszenie czeka.",
  "  - steps:",
  "    1. Wgraj `content/reviewer-vault/` do bucketu z kluczem tylko do odczytu.",
  "    2. Uruchom `npm run reviewer -- --days=30`.",
  "  - done: projekt sprawdza, że konto działa, i zamyka VC-17.",
  "  - no: zgłoszenie idzie bez konta recenzenta; VC-17 odpada.",
  "  - later: VC-17 przechodzi do późniejszej roadmapy.",
  "  - refs: `docs/deployment.md` (Kroki właściciela 13)",
];

describe("findPolishText on owner fields in Markdown", () => {
  it("skips the owner fields of an entry under ## Owner decisions and checks", () => {
    const text = ["# Roadmap", "", "## Owner decisions and checks", "", ...OWNER_ENTRY, ""].join("\n");
    expect(findPolishText(ROADMAP, text)).toEqual([]);
  });

  it("skips them under ## Before the next release, a ticked entry and a title sub-item included", () => {
    const text = [
      "## Before the next release",
      "",
      "- [x] **VC-3** owner step: set the production key",
      "  - title: Ustaw klucz produkcyjny",
      "  - why: Bez klucza wysyłka maili nie działa.",
      "- [ ] **VC-4** Rotate the webhook secret",
      "  - what: Szczegóły w panelu dostawcy.",
      "  - origin: roadmapa płatności",
      "  - kind: secret",
      "  - yes: zamykamy VC-4.",
    ].join("\n");
    expect(findPolishText(ROADMAP, text)).toEqual([]);
  });

  it("skips the sub-items of an owner line in a change's ## Roadmap handoff", () => {
    const text = [
      "## Roadmap handoff",
      "",
      "- **Owner step:** set `SOFTURE_EMAIL_KEY_SECRET` in production",
      "  - why: Bez sekretu nie wyślemy żadnego maila.",
      "  - steps:",
      "    1. Dodaj sekret w panelu serwera.",
    ].join("\n");
    expect(findPolishText("context/changes/mail/change.md", text)).toEqual([]);
  });

  it("keeps checking the checkbox line of an owner entry", () => {
    const text = ["## Owner decisions and checks", "", "- [ ] **VC-5** Załóż konto", "  - why: Bo tak."].join("\n");
    expect(findPolishText(ROADMAP, text)).toEqual([{ line: 3, reason: 'Polish diacritic "ł"' }]);
  });

  it("keeps checking the same sub-items under any other section", () => {
    const text = ["## Done", "", ...OWNER_ENTRY].join("\n");
    expect(findPolishText(ROADMAP, text).map((hit) => hit.line)).toEqual([4, 6, 8, 9, 10, 11]);
  });

  it("keeps checking a line after the entry ends with a blank line or an unindented line", () => {
    const text = [
      "## Owner decisions and checks",
      "",
      "- [ ] **VC-6** Choose the provider",
      "  - why: Bez dostawcy wyszukiwanie zostaje alfabetyczne.",
      "",
      "  Tu jest akapit.",
      "- [ ] **VC-7** Choose the plan",
      "  - why: Bez planu nic.",
      "Notatka: nie ruszamy.",
      "  - why: luźna linia bez pozycji.",
    ].join("\n");
    expect(findPolishText(ROADMAP, text).map((hit) => hit.line)).toEqual([6, 9, 10]);
  });

  it("keeps checking an indented line that is no owner field and a list item that is no item head", () => {
    const text = [
      "## Owner decisions and checks",
      "",
      "- Notatka: nie ruszamy.",
      "  - why: pod zwykłym punktem.",
      "- [ ] **VC-8** Choose the plan",
      "  - uwaga: to nie jest pole właściciela.",
    ].join("\n");
    expect(findPolishText(ROADMAP, text).map((hit) => hit.line)).toEqual([3, 4, 6]);
  });

  it("stops skipping at the next heading", () => {
    const text = [
      "## Owner decisions and checks",
      "- [ ] **VC-9** Choose the plan",
      "  - why: Bez planu nic.",
      "## Notes",
      "- [ ] **VC-10** Choose the plan",
      "  - why: Bez planu nic.",
    ].join("\n");
    expect(findPolishText(ROADMAP, text).map((hit) => hit.line)).toEqual([6]);
  });

  it("skips owner fields only in Markdown", () => {
    const text = ["## Owner decisions and checks", "- [ ] **VC-11** Choose", "  - why: Bez planu nic."].join("\n");
    expect(findPolishText("src/a.ts", text).map((hit) => hit.line)).toEqual([3]);
  });
});

describe("findPolishText on owner fields in JSON", () => {
  const ENTRY = {
    id: "oq-06e40f59e9",
    kind: "decision",
    text: "**SR-5**: choose the ranking provider",
    title: "Wybierz dostawcę rankingu",
    why: "Bez dostawcy wyszukiwanie zostaje alfabetyczne.",
    what: "Szczegóły w `docs/ranking.md`.",
    steps: ["Porównaj oferty.", "Załóż konto u wybranego dostawcy."],
    answers: { done: "Wdrażamy ranking.", yes: "Tak samo.", no: "Zostaje kolejność alfabetyczna.", later: "Później." },
    refs: [{ label: "Porównanie ofert", path: "docs/ranking.md" }],
    origin: "roadmapa wyszukiwania",
  };

  it("skips the owner fields of owner_queue entries in context/state.json", () => {
    const text = `${JSON.stringify({ chat_language: "pl", owner_queue: [ENTRY] }, null, 2)}\n`;
    expect(findPolishText("context/state.json", text)).toEqual([]);
  });

  it("reads a file written on one line as well", () => {
    expect(findPolishText("context/state.json", JSON.stringify({ owner_queue: [ENTRY] }))).toEqual([]);
  });

  it("keeps checking an entry's text and every other value", () => {
    const state = {
      project: "Klinika zwierząt",
      owner_queue: [{ ...ENTRY, text: "**SR-5**: wybierz dostawcę" }],
      active_roadmap: { title: "Wyszukiwanie według trafności" },
    };
    const text = JSON.stringify(state, null, 2);
    const lines = text.split("\n");
    const lineOf = (needle: string): number => lines.findIndex((line) => line.includes(needle)) + 1;
    expect(findPolishText("context/state.json", text).map((hit) => hit.line)).toEqual([
      lineOf('"project"'),
      lineOf('"text"'),
      lineOf('"Wyszukiwanie według'),
    ]);
  });

  it("skips the owner fields of package-update entries in context/workflow.json and checks their step", () => {
    const workflow = {
      routines: {
        packageUpdates: {
          hold: [{ package: "@softure-ai/billing", owner: "choose how invoices are treated", why: "Bez decyzji faktury czekają." }],
          ownerSteps: [
            {
              package: "@softure-ai/mailing",
              step: "ustaw sekret, bo maile nie działają",
              title: "Ustaw sekret produkcyjny",
              steps: ["Dodaj sekret w panelu."],
              answers: { done: "Potwierdzamy krok." },
              refs: [{ label: "Instrukcja wdrożenia", path: "docs/deploy.md" }],
            },
          ],
        },
      },
    };
    const text = JSON.stringify(workflow, null, 2);
    const stepLine = text.split("\n").findIndex((line) => line.includes('"step"')) + 1;
    expect(findPolishText("context/workflow.json", text).map((hit) => hit.line)).toEqual([stepLine]);
  });

  it("checks owner_queue fields in any other JSON file", () => {
    const text = JSON.stringify({ owner_queue: [ENTRY] }, null, 2);
    expect(findPolishText("data/state.json", text).length).toBeGreaterThan(0);
  });

  it("checks a state.json that does not parse in full", () => {
    const text = `${JSON.stringify({ owner_queue: [ENTRY] }, null, 2)},`;
    expect(findPolishText("context/state.json", text).length).toBeGreaterThan(0);
  });
});

describe("blankOwnerFieldValues", () => {
  it("empties only the literals whose value is an owner field", () => {
    expect(blankOwnerFieldValues('  "why": "Bez planu nic.", "x": "Bez"', new Set(["Bez planu nic."]))).toBe(
      '  "why": "", "x": "Bez"',
    );
  });

  it("reads escaped quotes and an unterminated literal", () => {
    expect(blankOwnerFieldValues('"a \\" b", "c', new Set(['a " b']))).toBe('"", "c');
  });

  it("reads a line of thousands of escaped quotes in linear time", () => {
    const started = performance.now();
    const line = `"${'\\"'.repeat(50_000)}`;
    expect(blankOwnerFieldValues(line, new Set(["a"]))).toBe(line);
    expect(blankOwnerFieldValues('"\\"", '.repeat(50_000), new Set(['"']))).toBe('"", '.repeat(50_000));
    expect(performance.now() - started).toBeLessThan(1_000);
  });
});
