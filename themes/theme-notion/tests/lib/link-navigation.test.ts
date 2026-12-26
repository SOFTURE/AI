// @vitest-environment happy-dom
import { afterEach, describe, expect, it } from "vitest";

import { findPageLink, isLinkNavigation, type LinkClick } from "../../src/lib/link-navigation.js";

const HERE = "https://app.example/transport?day=2";

afterEach(() => {
  document.body.innerHTML = "";
});

function clickOn(html: string, keys: Partial<LinkClick> = {}): LinkClick {
  document.body.innerHTML = html;
  const target = document.querySelector("[data-target]") ?? document.body.firstElementChild;
  return { button: 0, metaKey: false, ctrlKey: false, shiftKey: false, altKey: false, target, ...keys };
}

describe("findPageLink", () => {
  it("returns the resolved URL of a same-origin link pressed through a child", () => {
    const url = findPageLink(clickOn('<a href="/stays"><span data-target>Stays</span></a>'), HERE);

    expect(url?.href).toBe("https://app.example/stays");
  });

  it.each([
    ["another origin", '<a href="https://example.com/map">Map</a>', {}],
    ["a download", '<a href="/report.pdf" download>Report</a>', {}],
    ["a new tab", '<a href="/stays" target="_blank">Stays</a>', {}],
    ["no href", "<a>Stays</a>", {}],
    ["a button", "<button>Filter</button>", {}],
    ["the middle button", '<a href="/stays">Stays</a>', { button: 1 }],
    ["a meta click", '<a href="/stays">Stays</a>', { metaKey: true }],
    ["a ctrl click", '<a href="/stays">Stays</a>', { ctrlKey: true }],
    ["a shift click", '<a href="/stays">Stays</a>', { shiftKey: true }],
    ["an alt click", '<a href="/stays">Stays</a>', { altKey: true }],
  ])("returns null for %s", (_case, html, keys) => {
    expect(findPageLink(clickOn(html, keys), HERE)).toBeNull();
  });

  it("accepts an explicit _self target", () => {
    expect(findPageLink(clickOn('<a href="/stays" target="_self">Stays</a>'), HERE)).not.toBeNull();
  });
});

describe("isLinkNavigation", () => {
  it("is true for a page link to another address", () => {
    expect(isLinkNavigation(clickOn('<a href="/stays">Stays</a>'), HERE)).toBe(true);
  });

  it("is false for a link to the address already shown", () => {
    expect(isLinkNavigation(clickOn('<a href="/transport?day=2">Transport</a>'), HERE)).toBe(false);
  });

  it("is true for a link that changes only the query or the hash", () => {
    expect(isLinkNavigation(clickOn('<a href="/transport?day=3">Day 3</a>'), HERE)).toBe(true);
    expect(isLinkNavigation(clickOn('<a href="#notes">Notes</a>'), HERE)).toBe(true);
  });

  it("is false for a link to another site", () => {
    expect(isLinkNavigation(clickOn('<a href="https://example.com/map">Map</a>'), HERE)).toBe(false);
  });
});
