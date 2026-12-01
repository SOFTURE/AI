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

  it("is exported from the package root", () => {
    expect(theme.TabBar).toBe(TabBar);
  });
});
