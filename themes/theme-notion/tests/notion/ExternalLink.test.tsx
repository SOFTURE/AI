// @vitest-environment happy-dom
import { cleanup, render, screen } from "@testing-library/react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it } from "vitest";

import { notionMessages } from "../../src/messages/index.js";
import { ExternalTextLink, GitHubIcon, describeExternalLink } from "../../src/notion/ExternalLink.js";
import { ExternalLinkProvider } from "../../src/notion/ExternalLinkProvider.js";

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

const GERMAN_COPY = { newTab: "öffnet in neuem Tab", newTabAt: "öffnet {destination} in neuem Tab" };

describe("describeExternalLink with the app's copy (#1664)", () => {
  it("uses the given copy, and the per-link hint still wins", () => {
    expect(describeExternalLink(true, GERMAN_COPY)).toBe("öffnet in neuem Tab");
    expect(describeExternalLink({ label: "GitHub" }, GERMAN_COPY)).toBe("öffnet GitHub in neuem Tab");
    expect(describeExternalLink({ hint: "own" }, GERMAN_COPY)).toBe("own");
  });
});

describe("ExternalTextLink under ExternalLinkProvider (#1664)", () => {
  it("announces the provider's copy, set once for every link", () => {
    render(
      <ExternalLinkProvider messages={GERMAN_COPY}>
        <ExternalTextLink href="https://example.com">Docs</ExternalTextLink>
        <ExternalTextLink href="https://github.com/acme" label="GitHub">
          acme
        </ExternalTextLink>
      </ExternalLinkProvider>,
    );

    expect(screen.getByRole("link", { name: named("Docs (öffnet in neuem Tab)") })).toBeTruthy();
    expect(screen.getByRole("link", { name: named("acme (öffnet GitHub in neuem Tab)") })).toBeTruthy();
  });

  it("keeps the English copy for a text the provider leaves out, and the per-link hint over the provider", () => {
    render(
      <ExternalLinkProvider messages={{ newTabAt: "öffnet {destination} in neuem Tab" }}>
        <ExternalTextLink href="https://example.com">Docs</ExternalTextLink>
        <ExternalTextLink href="https://example.com/b" hint="own window">
          Blog
        </ExternalTextLink>
      </ExternalLinkProvider>,
    );

    expect(screen.getByRole("link", { name: named("Docs (opens in a new tab)") })).toBeTruthy();
    expect(screen.getByRole("link", { name: named("Blog (own window)") })).toBeTruthy();
  });
});

describe("ExternalTextLink colour (#1664)", () => {
  it("inherits the line's text colour and keeps the border-coloured underline", () => {
    const html = renderToStaticMarkup(<ExternalTextLink href="https://example.com">Docs</ExternalTextLink>);
    const classes = /class="([^"]*)"/.exec(html)?.[1]?.split(" ") ?? [];

    expect(classes).toContain("text-inherit");
    expect(classes).not.toContain("text-foreground");
    expect(classes).toContain("decoration-border");
  });
});
