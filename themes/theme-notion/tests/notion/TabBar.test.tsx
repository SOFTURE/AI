import { Window } from "happy-dom";
import { Inbox } from "lucide-react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import * as theme from "../../src/index.js";
import { TabBar, type TabBarLinkComponent } from "../../src/notion/TabBar.js";

const LINK_CLASS =
  "relative inline-flex h-control-height items-center gap-1.5 rounded-md px-2 text-ui-medium whitespace-nowrap text-muted-foreground transition-colors duration-120 after:absolute after:inset-x-0 after:-bottom-1 after:h-0.5 after:bg-foreground after:opacity-0 hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none aria-[current=page]:text-foreground aria-[current=page]:after:opacity-100 [&amp;_svg]:size-4 [&amp;_svg]:shrink-0";

const NAV_CLASS =
  "overflow-x-auto border-b border-border data-overflow-start:mask-l-from-[calc(100%---spacing(8))] data-overflow-end:mask-r-from-[calc(100%---spacing(8))]";

const TABS = [
  { key: "open", label: "Open", href: "?tab=open", count: 3 },
  { key: "empty", label: "Empty", href: "?tab=empty", count: 0 },
  { key: "all", label: "All", href: "?tab=all" },
] as const;

describe("TabBar", () => {
  it("renders a labelled nav of links with the line-tab classes", () => {
    expect(renderToStaticMarkup(<TabBar label="Views" tabs={[{ key: "all", label: "All", href: "/all" }]} current="all" />)).toBe(
      `<nav aria-label="Views" data-slot="tab-bar" class="${NAV_CLASS}"><ul class="flex gap-1 pb-1"><li><a href="/all" class="${LINK_CLASS}" data-tab="all" aria-current="page">All</a></li></ul></nav>`,
    );
  });

  it("marks only the current tab with aria-current", () => {
    const html = renderToStaticMarkup(<TabBar label="Views" tabs={TABS} current="empty" />);

    expect(html.match(/aria-current="page"/g)).toHaveLength(1);
    expect(html).toContain('data-tab="empty" aria-current="page"');
    expect(html).toContain('data-tab="open">');
    expect(html).toContain('data-tab="all">');
  });

  it("draws the count only when it is given, 0 included", () => {
    const html = renderToStaticMarkup(<TabBar label="Views" tabs={TABS} current="open" />);

    expect(html.match(/data-slot="tab-bar-count"/g)).toHaveLength(2);
    expect(html).toContain(
      'Open<span data-slot="tab-bar-count" class="rounded-xs bg-accent px-1 text-small text-muted-foreground tabular-nums">3</span>',
    );
    expect(html).toContain('Empty<span data-slot="tab-bar-count" class="rounded-xs bg-accent px-1 text-small text-muted-foreground tabular-nums">0</span>');
    expect(html).toContain('data-tab="all">All</a>');
  });

  it("draws the icon before the label", () => {
    const html = renderToStaticMarkup(
      <TabBar label="Views" tabs={[{ key: "inbox", label: "Inbox", href: "/inbox", icon: <Inbox aria-hidden /> }]} current="inbox" />,
    );

    expect(html).toMatch(/aria-current="page"><svg[^>]*>.*<\/svg>Inbox<\/a>/);
  });

  it("draws every tab at the touch target with size touch, marked for the app's checks", () => {
    const html = renderToStaticMarkup(<TabBar label="Views" tabs={TABS} current="open" size="touch" />);

    expect(html.match(/data-size="touch"/g)).toHaveLength(3);
    const classes = (/<a [^>]*class="([^"]*)"[^>]*data-tab="open"/.exec(html)?.[1] ?? "").split(" ");
    expect(classes).toEqual(expect.arrayContaining(["h-touch-target", "min-w-touch-target", "justify-center", "px-3"]));
    expect(classes).not.toContain("h-control-height");
    expect(classes).not.toContain("px-2");
  });

  it("adds the tab class after the size, so a breakpoint brings the pointer size back on a desktop", () => {
    const html = renderToStaticMarkup(<TabBar label="Views" tabs={TABS} current="open" size="touch" tabClassName="md:h-control-height md:min-w-0" />);

    const classes = (/<a [^>]*class="([^"]*)"[^>]*data-tab="all"/.exec(html)?.[1] ?? "").split(" ");
    expect(classes).toEqual(expect.arrayContaining(["h-touch-target", "min-w-touch-target", "md:h-control-height", "md:min-w-0"]));
    expect(classes.indexOf("md:h-control-height")).toBeGreaterThan(classes.indexOf("h-touch-target"));
  });

  it("keeps the default tabs unmarked and passes a tab class on the default size", () => {
    const html = renderToStaticMarkup(<TabBar label="Views" tabs={TABS} current="open" tabClassName="font-semibold" />);

    expect(html).not.toContain("data-size");
    expect(html).toContain("h-control-height");
    expect(html).toContain("font-semibold");
  });

  it("renders every tab through the link component with the tab's attributes", () => {
    const RouterLink: TabBarLinkComponent = ({ children, ...props }) => (
      <a data-router="" {...props}>
        {children}
      </a>
    );
    const html = renderToStaticMarkup(<TabBar label="Views" tabs={TABS} current="empty" size="touch" linkComponent={RouterLink} />);

    expect(html.match(/<a data-router=""/g)).toHaveLength(3);
    expect(html).toMatch(/<a data-router="" href="\?tab=empty" class="[^"]*h-touch-target[^"]*" data-tab="empty" data-size="touch" aria-current="page">Empty/);
    expect(html).toMatch(/<a data-router="" href="\?tab=all" class="[^"]*" data-tab="all" data-size="touch">All<\/a>/);
  });

  it("puts a tab's title on its link as the native tooltip", () => {
    const html = renderToStaticMarkup(
      <TabBar label="Projects" tabs={[{ key: "app", label: "APP", href: "/app", title: "owner/APP" }]} current="app" />,
    );

    expect(html).toContain(`<a href="/app" class="${LINK_CLASS}" title="owner/APP" data-tab="app" aria-current="page">APP</a>`);
  });

  it("renders no title on a tab without one", () => {
    const html = renderToStaticMarkup(<TabBar label="Views" tabs={TABS} current="open" />);

    expect(html).not.toContain("title=");
  });

  it("passes a tab's title to the link component", () => {
    const RouterLink: TabBarLinkComponent = ({ children, ...props }) => (
      <a data-router="" {...props}>
        {children}
      </a>
    );
    const html = renderToStaticMarkup(
      <TabBar
        label="Projects"
        tabs={[
          { key: "app", label: "APP", href: "/app", title: "owner/APP" },
          { key: "all", label: "All", href: "/all" },
        ]}
        current="all"
        linkComponent={RouterLink}
      />,
    );

    expect(html).toContain('<a data-router="" href="/app" class="');
    expect(html).toMatch(/<a data-router="" href="\/app" class="[^"]*" title="owner\/APP" data-tab="app">APP<\/a>/);
    expect(html).toMatch(/<a data-router="" href="\/all" class="[^"]*" data-tab="all" aria-current="page">All<\/a>/);
  });

  it("is exported from the package root", () => {
    expect(theme.TabBar).toBe(TabBar);
  });
});

const STATUS_MARKS = [
  { tone: "success", icon: "lucide-circle-check", color: "text-green" },
  { tone: "warning", icon: "lucide-triangle-alert", color: "text-orange" },
  { tone: "danger", icon: "lucide-circle-x", color: "text-red" },
  { tone: "neutral", icon: "lucide-circle", color: "text-gray" },
] as const;

/** The text a screen reader gets from the markup: every `aria-hidden` subtree removed, the rest as plain text. */
async function getAccessibleText(html: string): Promise<string> {
  const window = new Window();
  try {
    window.document.body.innerHTML = html;
    for (const hidden of window.document.body.querySelectorAll('[aria-hidden="true"]')) hidden.remove();
    return window.document.body.textContent;
  } finally {
    await window.happyDOM.close();
  }
}

describe("TabBar status", () => {
  for (const { tone, icon, color } of STATUS_MARKS) {
    it(`draws the ${tone} mark after the label and the count, hidden, in the tone's colour`, () => {
      const html = renderToStaticMarkup(
        <TabBar label="Projects" tabs={[{ key: "a", label: "ASYSTENT", href: "?p=a", count: 2, status: { tone, label: "all current" } }]} current="a" />,
      );

      const mark = new RegExp(
        `ASYSTENT<span data-slot="tab-bar-count"[^>]*>2</span><span aria-hidden="true" data-slot="tab-bar-status" data-tone="${tone}" class="inline-flex ${color}"><svg[^>]*class="lucide [^"]*\\b${icon}\\b[^"]* size-3\\.5!"[^>]*>.*</svg></span><span data-slot="tab-bar-status-label" class="sr-only">, all current</span></a>`,
      );
      expect(html).toMatch(mark);
    });
  }

  it("puts the status label into the tab's accessible text and hides only the mark", async () => {
    const html = renderToStaticMarkup(
      <TabBar label="Projects" tabs={[{ key: "a", label: "ASYSTENT", href: "?p=a", status: { tone: "success", label: "all current" } }]} current={null} />,
    );

    expect(html).toContain('<span aria-hidden="true" data-slot="tab-bar-status"');
    expect(await getAccessibleText(html)).toBe("ASYSTENT, all current");
  });

  it("draws no mark without a status", () => {
    expect(renderToStaticMarkup(<TabBar label="Views" tabs={TABS} current="open" />)).not.toContain("tab-bar-status");
  });
});

describe("TabBar with no current tab", () => {
  it("marks no tab as current", () => {
    const html = renderToStaticMarkup(<TabBar label="Views" tabs={TABS} current={null} />);

    expect(html).not.toContain("aria-current");
    expect(html.match(/<a /g)).toHaveLength(3);
  });
});

describe("TabBar sub level", () => {
  const SUB_NAV_CLASS =
    "overflow-x-auto data-overflow-start:mask-l-from-[calc(100%---spacing(8))] data-overflow-end:mask-r-from-[calc(100%---spacing(8))]";

  it("draws a strip without its own border, marked as the sub level", () => {
    const html = renderToStaticMarkup(<TabBar label="Members" tabs={TABS} current="open" level="sub" />);

    expect(html).toContain(`<nav aria-label="Members" data-slot="tab-bar" data-level="sub" class="${SUB_NAV_CLASS}">`);
    expect(html).not.toContain("border-b");
  });

  it("draws smaller tabs whose current one is a filled pill, never an underline", () => {
    const html = renderToStaticMarkup(<TabBar label="Members" tabs={TABS} current="open" level="sub" />);

    const classes = (/<a [^>]*class="([^"]*)"[^>]*data-tab="open"/.exec(html)?.[1] ?? "").split(" ");
    expect(classes).toEqual(expect.arrayContaining(["h-6", "px-1.5", "text-ui", "aria-[current=page]:bg-accent", "aria-[current=page]:text-foreground", "[&amp;_svg]:size-3.5"]));
    expect(classes.some((name) => name.startsWith("after:"))).toBe(false);
    expect(classes).not.toContain("h-control-height");
    expect(classes).not.toContain("text-ui-medium");
  });

  it("keeps the touch size on the sub level", () => {
    const html = renderToStaticMarkup(<TabBar label="Members" tabs={TABS} current="open" level="sub" size="touch" />);

    const classes = (/<a [^>]*class="([^"]*)"[^>]*data-tab="open"/.exec(html)?.[1] ?? "").split(" ");
    expect(classes).toEqual(expect.arrayContaining(["h-touch-target", "min-w-touch-target", "px-3"]));
    expect(classes).not.toContain("h-6");
    expect(classes).not.toContain("px-1.5");
  });

  it("keeps the top level unmarked by default and with level top", () => {
    const byDefault = renderToStaticMarkup(<TabBar label="Views" tabs={TABS} current="open" />);

    expect(renderToStaticMarkup(<TabBar label="Views" tabs={TABS} current="open" level="top" />)).toBe(byDefault);
    expect(byDefault).not.toContain("data-level");
  });
});
