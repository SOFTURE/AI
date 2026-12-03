// @vitest-environment happy-dom
import { cleanup, render, screen } from "@testing-library/react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it } from "vitest";

import { notionMessages } from "../../src/messages/index.js";
import { ExternalTextLink, GitHubIcon, describeExternalLink } from "../../src/notion/ExternalLink.js";

afterEach(() => {
  cleanup();
});

/** The accessible name with its spaces collapsed: the visually hidden hint is joined with a space. */
function named(expected: string): (name: string) => boolean {
  return (name) => name.replace(/\s+/g, " ") === expected;
}

describe("GitHubIcon (#1634)", () => {
  it("is the monochrome mark in currentColor, sized like a lucide icon and hidden from assistive tech", () => {
    const html = renderToStaticMarkup(<GitHubIcon className="size-4" />);

    expect(html).toContain('data-slot="github-icon"');
    expect(html).toContain('fill="currentColor"');
    expect(html).toContain('width="24"');
    expect(html).toContain('height="24"');
    expect(html).toContain('aria-hidden="true"');
    expect(html).toContain('class="size-4 shrink-0"');
  });
});

describe("describeExternalLink (#1634)", () => {
  it("names a new tab, the destination when given, or the app's own hint", () => {
    expect(describeExternalLink(true)).toBe(notionMessages.en.externalLink.newTab);
    expect(describeExternalLink({ label: "GitHub" })).toBe("opens in GitHub, new tab");
    expect(describeExternalLink({ label: "GitHub", hint: "new window" })).toBe("new window");
    expect(describeExternalLink({})).toBe("opens in a new tab");
  });
});

describe("ExternalTextLink (#1634)", () => {
  it("opens in a new tab without a referrer, with the given icon after the text and the destination in its name", () => {
    render(
      <ExternalTextLink href="https://github.com/acme/app/pull/42" icon={<GitHubIcon />} label="GitHub">
        #42
      </ExternalTextLink>,
    );
    const link = screen.getByRole("link", { name: named("#42 (opens in GitHub, new tab)") });

    expect(link.getAttribute("target")).toBe("_blank");
    expect(link.getAttribute("rel")).toBe("noreferrer");
    expect(link.getAttribute("data-slot")).toBe("external-text-link");
    expect(link.querySelector('[data-slot="external-text-link-icon"] [data-slot="github-icon"]')).not.toBeNull();
  });

  it("draws the theme's external-link icon by default and keeps the app's classes and attributes", () => {
    render(
      <ExternalTextLink href="https://example.com" className="my-link" data-run="7">
        Docs
      </ExternalTextLink>,
    );
    const link = screen.getByRole("link", { name: named("Docs (opens in a new tab)") });

    expect(link.className).toContain("my-link");
    expect(link.getAttribute("data-run")).toBe("7");
    expect(link.querySelector(".lucide-external-link")).not.toBeNull();
  });

  it("takes the app's own hint", () => {
    render(
      <ExternalTextLink href="https://example.com" hint="new window">
        Docs
      </ExternalTextLink>,
    );

    expect(screen.getByRole("link", { name: named("Docs (new window)") })).toBeTruthy();
  });
});
