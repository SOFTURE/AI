import type { Browser, BrowserContextOptions, Page, Request } from "@playwright/test";

import { openChromiumSession } from "../playwright/cdp.js";
import type { Measurement } from "./budgets.js";
import { BenchFailure, requireClient, summarizeSamples, type BenchSection } from "./sections.js";

/** The viewport of a browser section: a desktop window or a phone with touch. */
export type BenchDevice = "desktop" | "phone";

/** How much slower the processor runs, by device, when `cpuSlowdown` is not given. */
export const DEFAULT_CPU_SLOWDOWN: Readonly<Record<BenchDevice, number>> = { desktop: 1, phone: 4 };

const DEVICES: Readonly<Record<BenchDevice, BrowserContextOptions>> = {
  desktop: { viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 },
  phone: { viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true },
};

/** How long one scenario may take to draw, in ms. */
const DRAW_TIMEOUT_MS = 60_000;

export interface BrowserScenario {
  readonly name: string;
  /** The screen's address, path and query. */
  readonly path: string;
  /** The selector of the link on `startPath` that opens the screen. Default: `a[href="<path>"]`. */
  readonly link?: string;
  /** The selector of the button that opens the menu sheet holding the link; overrides the section's `menu`. */
  readonly menu?: string;
}

/**
 * A page function called every animation frame with the expected path; true once the screen is drawn. It runs in the
 * page, so it uses nothing from its module.
 */
export type DrawnPredicate = (path: string) => boolean;

export interface BrowserSectionOptions<TSection extends string> {
  readonly section: TSection;
  readonly device: BenchDevice;
  /** The CDP CPU throttling rate (1 = none). Default: 1 on desktop, 4 on a phone. */
  readonly cpuSlowdown?: number;
  readonly scenarios: readonly BrowserScenario[];
  /** The session cookie (`name=value; other=value`), set on the server's origin. */
  readonly cookie?: string;
  /** The screen the tap starts from. Default: `/`. */
  readonly startPath?: string;
  /**
   * The selector of the button that opens a menu sheet (a phone's navigation): tapped, untimed, before the link inside
   * the sheet. Default: none, the link is on the screen.
   */
  readonly menu?: string;
  /** When a screen counts as drawn. Default: the address matches and nothing is `aria-busy` for two frames. */
  readonly isDrawn?: DrawnPredicate;
  /** The Chromium to launch, for a project that pins its own Playwright. Default: Playwright's own. */
  readonly executablePath?: string;
  /** Changes the data by one unit before each full load, so the server answers cold. */
  readonly touch?: () => Promise<void> | void;
}

/**
 * What the person sees, in Chromium through Playwright (an optional peer, loaded only when the section runs): per run
 * a new context with an empty cache and the processor slowed, then a full load of the screen to drawn (`coldMs`, with
 * the compressed script and style it downloaded as `bytes`), then a tap on the screen's link from `startPath` to drawn
 * (`warmMs`). Predicates are functions, which a strict Content-Security-Policy does not refuse.
 */
export function benchBrowser<TSection extends string>(options: BrowserSectionOptions<TSection>): BenchSection<TSection> {
  const { section } = options;
  return {
    section,
    labels: [section, ...options.scenarios.map((scenario) => scenario.name)],
    needsServer: true,
    async run(context) {
      const baseURL = requireClient(context, section).baseURL;
      if (baseURL === undefined) throw new BenchFailure(`${section}: the benchmarked server has no baseURL for the browser.`);
      const scenarios = options.scenarios.filter((scenario) => context.includes(section, scenario.name));
      if (scenarios.length === 0) return [];
      const { chromium } = await import("@playwright/test");
      const browser = await chromium.launch(options.executablePath === undefined ? {} : { executablePath: options.executablePath });
      try {
        const measurements: Measurement<TSection>[] = [];
        for (const scenario of scenarios) {
          const cold: number[] = [];
          const warm: number[] = [];
          let bytes = 0;
          for (let run = 0; run < context.options.runs; run += 1) {
            const sample = await measureScenario(browser, baseURL, scenario, options, context.now);
            cold.push(sample.coldMs);
            warm.push(sample.warmMs);
            bytes = sample.bytes;
          }
          measurements.push({
            section,
            name: scenario.name,
            coldMs: summarizeSamples(section, scenario.name, cold),
            warmMs: summarizeSamples(section, scenario.name, warm),
            bytes,
          });
        }
        return measurements;
      } finally {
        await browser.close();
      }
    },
  };
}

interface BrowserSample {
  readonly coldMs: number;
  readonly warmMs: number;
  readonly bytes: number;
}

async function measureScenario<TSection extends string>(
  browser: Browser,
  baseURL: string,
  scenario: BrowserScenario,
  options: BrowserSectionOptions<TSection>,
  now: () => number,
): Promise<BrowserSample> {
  const label = `${options.section} ${scenario.name}`;
  const browserContext = await browser.newContext({ ...DEVICES[options.device], baseURL });
  try {
    if (options.cookie !== undefined) await browserContext.addCookies(parseCookies(options.cookie, baseURL));
    const page = await browserContext.newPage();
    const slowdown = options.cpuSlowdown ?? DEFAULT_CPU_SLOWDOWN[options.device];
    if (slowdown !== 1) {
      const session = await openChromiumSession(page, "benchBrowser cpuSlowdown");
      await session.send("Emulation.setCPUThrottlingRate", { rate: slowdown });
    }
    await options.touch?.();
    const assets: Request[] = [];
    const onFinished = (request: Request): void => {
      if (request.resourceType() === "script" || request.resourceType() === "stylesheet") assets.push(request);
    };
    page.on("requestfinished", onFinished);
    const loadStartedAt = now();
    const response = await page.goto(scenario.path, { waitUntil: "load" });
    if (response !== null && response.status() >= 400) throw new BenchFailure(`${label}: the server answered ${String(response.status())}.`);
    await waitUntilDrawn(page, scenario.path, options.isDrawn, label);
    const coldMs = now() - loadStartedAt;
    page.off("requestfinished", onFinished);
    let bytes = 0;
    for (const asset of assets) bytes += (await asset.sizes()).responseBodySize;

    const startPath = options.startPath ?? "/";
    await page.goto(startPath, { waitUntil: "load" });
    await waitUntilDrawn(page, startPath, options.isDrawn, `${label} (start ${startPath})`);
    const menu = scenario.menu ?? options.menu;
    if (menu !== undefined) {
      const button = page.locator(menu).first();
      if ((await button.count()) === 0) throw new BenchFailure(`${label}: ${startPath} has no menu button ${menu}.`);
      if (options.device === "phone") await button.tap();
      else await button.click();
    }
    const link = page.locator(scenario.link ?? `a[href="${scenario.path}"]`).first();
    if ((await link.count()) === 0) throw new BenchFailure(`${label}: ${startPath} has no link ${scenario.link ?? `to ${scenario.path}`}.`);
    if (menu !== undefined) {
      try {
        await link.waitFor({ state: "visible", timeout: DRAW_TIMEOUT_MS });
      } catch (error) {
        throw new BenchFailure(`${label}: the link ${scenario.link ?? `to ${scenario.path}`} did not show after a tap on ${menu}.`, { cause: error });
      }
    }
    const tapStartedAt = now();
    if (options.device === "phone") await link.tap();
    else await link.click();
    await waitUntilDrawn(page, scenario.path, options.isDrawn, label);
    return { coldMs, warmMs: now() - tapStartedAt, bytes };
  } finally {
    await browserContext.close();
  }
}

async function waitUntilDrawn(page: Page, path: string, isDrawn: DrawnPredicate | undefined, label: string): Promise<void> {
  try {
    await page.waitForFunction(isDrawn ?? isDrawnByDefault, path, { polling: "raf", timeout: DRAW_TIMEOUT_MS });
  } catch (error) {
    throw new BenchFailure(`${label}: ${path} was not drawn within ${String(DRAW_TIMEOUT_MS)} ms (now at ${page.url()}).`, { cause: error });
  }
}

/** The default drawn rule, run in the page: the address matches and nothing is `aria-busy` for two frames in a row. */
function isDrawnByDefault(path: string): boolean {
  const state = window as unknown as { softureBenchDrawn?: { path: string; frames: number } };
  const isSettled = window.location.pathname + window.location.search === path && document.querySelector('[aria-busy="true"]') === null;
  const previous = state.softureBenchDrawn?.path === path ? state.softureBenchDrawn.frames : 0;
  state.softureBenchDrawn = { path, frames: isSettled ? previous + 1 : 0 };
  return state.softureBenchDrawn.frames >= 2;
}

function parseCookies(cookie: string, url: string): { name: string; value: string; url: string }[] {
  return cookie
    .split(";")
    .map((part) => part.trim())
    .filter((part) => part !== "")
    .map((part) => {
      const equals = part.indexOf("=");
      if (equals <= 0) throw new BenchFailure(`The cookie "${part}" is not name=value.`);
      return { name: part.slice(0, equals), value: part.slice(equals + 1), url };
    });
}
