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
        '<div class="mt-3 flex flex-wrap items-center gap-1"><button type="button">History</button>' +
        '<div data-slot="page-header-status" class="ms-auto text-sm text-muted-foreground">Read 14:02</div></div></header>',
    );
  });

  it("draws the actions row with only the status when there are no actions", () => {
    expect(renderToStaticMarkup(<PageHeader title="Project" status={<time dateTime="2026-12-02">2 Dec</time>} />)).toBe(
      '<header data-slot="page-header" class="flex flex-col"><h1 class="text-page-title text-balance">Project</h1>' +
        '<div class="mt-3 flex flex-wrap items-center gap-1">' +
        '<div data-slot="page-header-status" class="ms-auto text-sm text-muted-foreground"><time dateTime="2026-12-02">2 Dec</time></div>' +
        "</div></header>",
    );
  });

  it("keeps the actions row as it was when there is no status", () => {
    expect(renderToStaticMarkup(<PageHeader title="Project" actions={<button type="button">History</button>} />)).toBe(
      '<header data-slot="page-header" class="flex flex-col"><h1 class="text-page-title text-balance">Project</h1>' +
        '<div class="mt-3 flex flex-wrap gap-1"><button type="button">History</button></div></header>',
    );
  });

  it("leaves out the breadcrumb, icon, description and actions it is not given", () => {
    expect(renderToStaticMarkup(<PageHeader title="Notes" />)).toBe(
      '<header data-slot="page-header" class="flex flex-col"><h1 class="text-page-title text-balance">Notes</h1></header>',
    );
  });
});
