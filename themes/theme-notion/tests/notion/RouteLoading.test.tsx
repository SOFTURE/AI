// @vitest-environment happy-dom
import { act } from "react";
import { hydrateRoot } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";

import { LaunchScreen } from "../../src/notion/LaunchScreen.js";
import { RouteLoading } from "../../src/notion/RouteLoading.js";
import { TopLoadingBar } from "../../src/notion/TopLoadingBar.js";

const NONCE = "bm9uY2Utb2YtdGhlLXJlcXVlc3Q=";
const PROPS = { name: "Fire", iconSrc: "/pwa/icons/icon-192.png", label: "Loading" };

function readScripts(html: string): (string | null)[][] {
  return [...new DOMParser().parseFromString(html, "text/html").querySelectorAll("script")].map((script) => [script.textContent, script.getAttribute("nonce")]);
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("the loading state's counters under a nonce policy", () => {
  it("stamps both counters of RouteLoading with the request's nonce", () => {
    expect(readScripts(renderToString(<RouteLoading {...PROPS} launchScript="a()" barScript="b()" nonce={NONCE} />))).toEqual([
      ["a()", NONCE],
      ["b()", NONCE],
    ]);
  });

  it("stamps LaunchScreen's and TopLoadingBar's own counters, and draws no nonce without one", () => {
    expect(readScripts(renderToString(<LaunchScreen {...PROPS} script="a()" nonce={NONCE} />))).toEqual([["a()", NONCE]]);
    expect(readScripts(renderToString(<TopLoadingBar label="Loading" script="b()" nonce={NONCE} />))).toEqual([["b()", NONCE]]);
    expect(readScripts(renderToString(<RouteLoading {...PROPS} launchScript="a()" barScript="b()" />))).toEqual([
      ["a()", null],
      ["b()", null],
    ]);
  });

  it("hydrates a stamped counter whose nonce the browser hid, without a warning", () => {
    const container = document.createElement("div");
    container.innerHTML = renderToString(<RouteLoading {...PROPS} launchScript="a()" barScript="b()" nonce={NONCE} />);
    for (const script of container.querySelectorAll("script")) script.setAttribute("nonce", "");
    document.body.append(container);
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    const errors = vi.spyOn(console, "error").mockImplementation(() => undefined);

    let root: ReturnType<typeof hydrateRoot> | null = null;
    act(() => {
      root = hydrateRoot(container, <RouteLoading {...PROPS} launchScript="a()" barScript="b()" nonce={NONCE} />);
    });

    expect(errors).not.toHaveBeenCalled();
    act(() => root?.unmount());
    container.remove();
  });
});
