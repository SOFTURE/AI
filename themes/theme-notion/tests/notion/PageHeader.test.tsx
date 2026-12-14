import { Map } from "lucide-react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { PageHeader } from "../../src/notion/PageHeader.js";

describe("PageHeader", () => {
  it("renders the crumbs, the icon box and the page title as the one h1", () => {
    const html = renderToStaticMarkup(
      <PageHeader
        title="Projects"
        icon={<Map />}
        description="Everything in progress"
        crumbs={[{ label: "Workspace", href: "/" }, { label: "Projects" }]}
        actions={<button type="button">Show</button>}
      />,
    );

    expect(html).toContain('<a data-slot="breadcrumb-link"');
    expect(html).toContain('href="/"');
    expect(html).toContain('aria-current="page"');
    expect(html.match(/<h1 /g)).toHaveLength(1);
    expect(html).toContain('<h1 class="text-page-title text-balance">Projects</h1>');
    expect(html).toContain('<p class="mt-1 text-body text-muted-foreground">Everything in progress</p>');
    expect(html).toContain("rounded-xl bg-secondary");
  });

  it("names the breadcrumb with crumbsLabel and keeps the built-in English name without it", () => {
    const crumbs = [{ label: "Workspace", href: "/" }, { label: "Projects" }];

    expect(renderToStaticMarkup(<PageHeader title="Projects" crumbs={crumbs} crumbsLabel="Path" />)).toContain(
      '<nav aria-label="Path" data-slot="breadcrumb">',
    );
    expect(renderToStaticMarkup(<PageHeader title="Projects" crumbs={crumbs} />)).toContain(
      '<nav aria-label="breadcrumb" data-slot="breadcrumb">',
    );
  });

  it("puts what it holds right under the title, before the description", () => {
    expect(renderToStaticMarkup(<PageHeader title="Tasks" description="Open tasks"><section>filters</section></PageHeader>)).toBe(
      '<header data-slot="page-header" class="flex flex-col"><h1 class="text-page-title text-balance">Tasks</h1><section>filters</section><p class="mt-1 text-body text-muted-foreground">Open tasks</p></header>',
    );
  });

  it("puts the status on the actions row, after the actions, pushed to the end", () => {
    expect(
      renderToStaticMarkup(<PageHeader title="Project" actions={<button type="button">History</button>} status="Read 14:02" />),
    ).toBe(
      '<header data-slot="page-header" class="flex flex-col"><h1 class="text-page-title text-balance">Project</h1>' +
        '<div data-slot="page-header-actions" class="mt-3 flex flex-wrap items-center gap-1"><button type="button">History</button>' +
        '<div data-slot="page-header-status" class="ms-auto text-sm text-muted-foreground">Read 14:02</div></div></header>',
    );
  });

  it("draws the actions row with only the status when there are no actions", () => {
    expect(renderToStaticMarkup(<PageHeader title="Project" status={<time dateTime="2026-12-02">2 Dec</time>} />)).toBe(
      '<header data-slot="page-header" class="flex flex-col"><h1 class="text-page-title text-balance">Project</h1>' +
        '<div data-slot="page-header-actions" class="mt-3 flex flex-wrap items-center gap-1">' +
        '<div data-slot="page-header-status" class="ms-auto text-sm text-muted-foreground"><time dateTime="2026-12-02">2 Dec</time></div>' +
        "</div></header>",
    );
  });

  it("keeps the actions row as it was when there is no status", () => {
    expect(renderToStaticMarkup(<PageHeader title="Project" actions={<button type="button">History</button>} />)).toBe(
      '<header data-slot="page-header" class="flex flex-col"><h1 class="text-page-title text-balance">Project</h1>' +
        '<div data-slot="page-header-actions" class="mt-3 flex flex-wrap gap-1"><button type="button">History</button></div></header>',
    );
  });

  it("puts the actions on the title row from md up with actionsPlacement title-row, and under the description below md", () => {
    expect(
      renderToStaticMarkup(
        <PageHeader title="Tasks" description="Open tasks" actionsPlacement="title-row" actions={<a href="/history">History</a>} />,
      ),
    ).toBe(
      '<header data-slot="page-header" data-actions-placement="title-row" class="flex flex-col md:grid md:grid-cols-[minmax(0,1fr)_auto] md:gap-x-4 md:*:col-span-full">' +
        '<h1 class="text-page-title text-balance md:col-[1]! md:row-start-1">Tasks</h1>' +
        '<p class="mt-1 text-body text-muted-foreground">Open tasks</p>' +
        '<div data-slot="page-header-actions" class="mt-3 flex flex-wrap gap-1 md:col-[2]! md:row-start-1 md:mt-0 md:self-center md:justify-end">' +
        '<a href="/history">History</a></div></header>',
    );
  });

  it("keeps the actions on the h1's row after the crumbs and the icon", () => {
    const crumbs = [{ label: "Workspace", href: "/" }, { label: "Tasks" }];
    const withCrumbs = renderToStaticMarkup(
      <PageHeader title="Tasks" crumbs={crumbs} actionsPlacement="title-row" actions={<a href="/history">History</a>} />,
    );
    expect(withCrumbs).toContain('<h1 class="text-page-title text-balance md:col-[1]! md:row-start-2">');
    expect(withCrumbs).toContain('data-slot="page-header-actions" class="mt-3 flex flex-wrap gap-1 md:col-[2]! md:row-start-2 ');

    const withIcon = renderToStaticMarkup(
      <PageHeader title="Tasks" crumbs={crumbs} icon={<Map />} actionsPlacement="title-row" actions={<a href="/history">History</a>} status="Read 14:02" />,
    );
    expect(withIcon).toContain('<h1 class="text-page-title text-balance md:col-[1]! md:row-start-3">');
    expect(withIcon).toContain(
      'data-slot="page-header-actions" class="mt-3 flex flex-wrap items-center gap-1 md:col-[2]! md:row-start-3 md:mt-0 md:self-center md:justify-end">',
    );
  });

  it("puts the actions on the title row at every width with actionsPlacement title-row-always", () => {
    expect(
      renderToStaticMarkup(
        <PageHeader title="Clips" description="Your clips" actionsPlacement="title-row-always" actions={<a href="/history">History</a>} />,
      ),
    ).toBe(
      '<header data-slot="page-header" data-actions-placement="title-row-always" class="flex-col grid grid-cols-[minmax(0,1fr)_auto] gap-x-4 *:col-span-full">' +
        '<h1 class="text-page-title text-balance col-[1]! row-start-1">Clips</h1>' +
        '<p class="mt-1 text-body text-muted-foreground">Your clips</p>' +
        '<div data-slot="page-header-actions" class="flex flex-wrap gap-1 col-[2]! row-start-1 mt-0 self-center justify-end">' +
        '<a href="/history">History</a></div></header>',
    );
  });

  it("keeps the actions on the h1's row after the crumbs and the icon at every width", () => {
    const crumbs = [{ label: "Workspace", href: "/" }, { label: "Clips" }];
    const withIcon = renderToStaticMarkup(
      <PageHeader title="Clips" crumbs={crumbs} icon={<Map />} actionsPlacement="title-row-always" status="Read 14:02" />,
    );
    expect(withIcon).toContain('<h1 class="text-page-title text-balance col-[1]! row-start-3">');
    expect(withIcon).toContain('data-slot="page-header-actions" class="flex flex-wrap items-center gap-1 col-[2]! row-start-3 mt-0 self-center justify-end">');
  });

  it("leaves the header as it is with actionsPlacement title-row-always and nothing to place", () => {
    expect(renderToStaticMarkup(<PageHeader title="Notes" actionsPlacement="title-row-always" />)).toBe(
      '<header data-slot="page-header" class="flex flex-col"><h1 class="text-page-title text-balance">Notes</h1></header>',
    );
  });

  it("leaves the header as it is with actionsPlacement title-row and nothing to place", () => {
    expect(renderToStaticMarkup(<PageHeader title="Notes" actionsPlacement="title-row" />)).toBe(
      '<header data-slot="page-header" class="flex flex-col"><h1 class="text-page-title text-balance">Notes</h1></header>',
    );
  });

  it("leaves out the breadcrumb, icon, description and actions it is not given", () => {
    expect(renderToStaticMarkup(<PageHeader title="Notes" />)).toBe(
      '<header data-slot="page-header" class="flex flex-col"><h1 class="text-page-title text-balance">Notes</h1></header>',
    );
  });
});
