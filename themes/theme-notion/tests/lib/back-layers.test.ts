import { describe, expect, it, vi } from "vitest";

import { BACK_LAYER_KEY, createBackLayers } from "../../src/lib/back-layers.js";
import { createFakeHistory, settleHistory } from "../back-history.js";

function setUp() {
  const fake = createFakeHistory();
  const layers = createBackLayers(fake);
  return { fake, layers };
}

describe("back layers (#2032)", () => {
  it("gives an open window one entry at the same place, keeping the router's own keys", async () => {
    const { fake, layers } = setUp();

    const token = layers.open(() => undefined);
    expect(fake.entries).toHaveLength(1);
    await settleHistory();

    expect(fake.entries).toEqual([{ router: "page" }, { router: "page", [BACK_LAYER_KEY]: token }]);
    expect(fake.index()).toBe(1);
  });

  it("starts from an empty state when the current entry has none", async () => {
    const fake = createFakeHistory(null);
    const layers = createBackLayers(fake);

    const token = layers.open(() => undefined);
    await settleHistory();

    expect(fake.entries[1]).toEqual({ [BACK_LAYER_KEY]: token });
  });

  it("closes the open window on the back gesture and leaves the page where it is; the next back leaves the page", async () => {
    const { fake, layers } = setUp();
    const close = vi.fn();
    const token = layers.open(close);

    await fake.userBack();

    expect(close).toHaveBeenCalledTimes(1);
    expect(fake.index()).toBe(0);
    // The window then reports itself closed; its entry is already gone, so nothing goes back again.
    layers.release(token);
    await settleHistory();
    expect(fake.goCalls).toEqual([]);
    expect(fake.index()).toBe(0);
  });

  it("closes nested windows one at a time, the top one first", async () => {
    const { fake, layers } = setUp();
    const closeForm = vi.fn();
    const closeConfirm = vi.fn();
    layers.open(closeForm);
    layers.open(closeConfirm);

    await fake.userBack();
    expect(closeConfirm).toHaveBeenCalledTimes(1);
    expect(closeForm).not.toHaveBeenCalled();

    await fake.userBack();
    expect(closeForm).toHaveBeenCalledTimes(1);
    expect(fake.index()).toBe(0);
  });

  it("goes back over the entry of a window closed another way, so no extra back step is left", async () => {
    const { fake, layers } = setUp();
    const close = vi.fn();
    const token = layers.open(close);
    await settleHistory();

    layers.release(token);
    await settleHistory();

    expect(fake.goCalls).toEqual([-1]);
    expect(fake.index()).toBe(0);
    expect(close).not.toHaveBeenCalled();
  });

  it("swallows the popstate of its own going back: an open window below stays open", async () => {
    const { fake, layers } = setUp();
    const closeForm = vi.fn();
    layers.open(closeForm);
    const confirm = layers.open(() => undefined);
    await settleHistory();

    layers.release(confirm);
    await settleHistory();

    expect(closeForm).not.toHaveBeenCalled();
    expect(fake.index()).toBe(1);
  });

  it("closing a window with a window open above it closes both and goes back over both in one step", async () => {
    const { fake, layers } = setUp();
    const form = layers.open(() => undefined);
    const closeConfirm = vi.fn();
    const confirm = layers.open(closeConfirm);
    await settleHistory();

    layers.release(form);
    expect(closeConfirm).toHaveBeenCalledTimes(1);
    layers.release(confirm);
    await settleHistory();

    expect(fake.goCalls).toEqual([-2]);
    expect(fake.index()).toBe(0);
  });

  it("closing the top window and then the one below in one tick goes back twice, one after the other", async () => {
    const { fake, layers } = setUp();
    const form = layers.open(() => undefined);
    const confirm = layers.open(() => undefined);
    await settleHistory();

    layers.release(confirm);
    layers.release(form);
    await settleHistory();

    expect(fake.goCalls).toEqual([-1, -1]);
    expect(fake.index()).toBe(0);
  });

  it("does not undo a route change: a window closed after a navigation goes nowhere", async () => {
    const { fake, layers } = setUp();
    const token = layers.open(() => undefined);
    await settleHistory();

    fake.navigate({ router: "other page" });
    layers.release(token);
    await settleHistory();

    expect(fake.goCalls).toEqual([]);
    expect(fake.index()).toBe(2);
  });

  it("opens again after a close in the same tick: the new entry is pushed once the going back is done", async () => {
    const { fake, layers } = setUp();
    const first = layers.open(() => undefined);
    await settleHistory();

    layers.release(first);
    const second = layers.open(() => undefined);
    expect(fake.entries).toHaveLength(2);
    expect(fake.goCalls).toEqual([-1]);
    await settleHistory();

    expect(fake.entries).toEqual([{ router: "page" }, { router: "page", [BACK_LAYER_KEY]: second }]);
    expect(fake.index()).toBe(1);
  });

  it("closes every window on a jump back past all their entries", async () => {
    const { fake, layers } = setUp();
    const closeForm = vi.fn();
    const closeConfirm = vi.fn();
    layers.open(closeForm);
    layers.open(closeConfirm);

    await fake.userBack(2);

    expect(closeConfirm).toHaveBeenCalledTimes(1);
    expect(closeForm).toHaveBeenCalledTimes(1);
    expect(closeConfirm.mock.invocationCallOrder[0]).toBeLessThan(closeForm.mock.invocationCallOrder[0] ?? 0);
  });

  it("orders windows opened in one commit by depth: a confirmation opened before its dialog still sits above it", async () => {
    const { fake, layers } = setUp();
    const closeForm = vi.fn();
    const closeConfirm = vi.fn();
    const confirm = layers.open(closeConfirm, 2);
    const form = layers.open(closeForm, 1);
    await settleHistory();

    expect(fake.entries.slice(1)).toEqual([
      { router: "page", [BACK_LAYER_KEY]: form },
      { router: "page", [BACK_LAYER_KEY]: confirm },
    ]);
    await fake.userBack();
    expect(closeConfirm).toHaveBeenCalledTimes(1);
    expect(closeForm).not.toHaveBeenCalled();
  });

  it("a window opened and closed before its entry was pushed pushes nothing and goes nowhere", async () => {
    const { fake, layers } = setUp();

    const token = layers.open(() => undefined);
    layers.release(token);
    await settleHistory();

    expect(fake.entries).toHaveLength(1);
    expect(fake.goCalls).toEqual([]);
  });

  it("runs a follow-up after the going back of a window closed in the same step, so it lands on the page's entry", async () => {
    const { fake, layers } = setUp();
    const token = layers.open(() => undefined);
    await settleHistory();

    layers.release(token);
    layers.afterHistory(() => fake.navigate({ router: "next page" }));
    expect(fake.entries).toHaveLength(2);
    await settleHistory();

    expect(fake.entries).toEqual([{ router: "page" }, { router: "next page" }]);
    expect(fake.index()).toBe(1);
  });

  it("runs a follow-up at once when no history operation waits", () => {
    const { layers } = setUp();
    const next = vi.fn();

    layers.afterHistory(next);

    expect(next).toHaveBeenCalledTimes(1);
  });

  it("ignores the release of a token it does not hold", async () => {
    const { fake, layers } = setUp();

    layers.release("unknown");
    await settleHistory();

    expect(fake.goCalls).toEqual([]);
    expect(fake.entries).toHaveLength(1);
  });

  describe("a link's navigation (#2035)", () => {
    function setUpWithClock() {
      const fake = createFakeHistory();
      let time = 10_000;
      const layers = createBackLayers({ ...fake, now: () => time });
      return { fake, layers, advance: (ms: number) => (time += ms) };
    }

    it("a window closed by a link keeps its entry, so the router's later push is not undone", async () => {
      const { fake, layers } = setUpWithClock();
      const token = layers.open(() => undefined);
      await settleHistory();

      layers.noteLinkNavigation();
      layers.release(token);
      await settleHistory();
      // The router pushes the new page once its data arrives, after the window closed.
      fake.navigate({ router: "other page" });
      await settleHistory();

      expect(fake.goCalls).toEqual([]);
      expect(fake.index()).toBe(2);
      expect(fake.history.state).toEqual({ router: "other page" });
    });

    it("the back gesture steps over the entry a link's window left: one back returns to the page below", async () => {
      const { fake, layers } = setUpWithClock();
      const token = layers.open(() => undefined);
      await settleHistory();
      layers.noteLinkNavigation();
      layers.release(token);
      fake.navigate({ router: "other page" });

      await fake.userBack();
      await settleHistory();

      expect(fake.goCalls).toEqual([-1]);
      expect(fake.index()).toBe(0);
      expect(fake.history.state).toEqual({ router: "page" });
    });

    it("a link inside nested windows closes both and keeps both entries; one back steps over each", async () => {
      const { fake, layers } = setUpWithClock();
      const closed: string[] = [];
      const outer = layers.open(() => closed.push("outer"), 0);
      await settleHistory();
      layers.open(() => closed.push("inner"), 1);
      await settleHistory();

      layers.noteLinkNavigation();
      layers.release(outer);
      fake.navigate({ router: "other page" });
      await settleHistory();
      expect(closed).toEqual(["inner"]);
      expect(fake.goCalls).toEqual([]);

      await fake.userBack();
      await settleHistory();

      expect(fake.goCalls).toEqual([-1, -1]);
      expect(fake.history.state).toEqual({ router: "page" });
    });

    it("a link's note expires: a window closed a second later goes back over its entry as before", async () => {
      const { fake, layers, advance } = setUpWithClock();
      const token = layers.open(() => undefined);
      await settleHistory();

      layers.noteLinkNavigation();
      advance(1000);
      layers.release(token);
      await settleHistory();

      expect(fake.goCalls).toEqual([-1]);
      expect(fake.index()).toBe(0);
    });

    it("a link's click counts for the windows it closes only: a window closed after them goes back as before", async () => {
      const { fake, layers } = setUpWithClock();
      const menu = layers.open(() => undefined);
      await settleHistory();
      layers.noteLinkNavigation();
      layers.release(menu);
      fake.navigate({ router: "other page" });
      const dialog = layers.open(() => undefined);
      await settleHistory();

      layers.release(dialog);
      await settleHistory();

      expect(fake.goCalls).toEqual([-1]);
      expect(fake.history.state).toEqual({ router: "other page" });
    });

    it("an entry of a window open before a reload is stepped over, and windows open now stay", async () => {
      const fake = createFakeHistory();
      fake.navigate({ router: "page", [BACK_LAYER_KEY]: "before-reload" });
      fake.navigate({ router: "page" });
      const layers = createBackLayers(fake);

      await fake.userBack();
      await settleHistory();

      expect(fake.goCalls).toEqual([-1]);
      expect(fake.index()).toBe(0);
      void layers;
    });

    it("the back gesture onto an open window's entry still closes only the windows above it", async () => {
      const { fake, layers } = setUpWithClock();
      const closed: string[] = [];
      layers.open(() => closed.push("outer"), 0);
      await settleHistory();
      layers.open(() => closed.push("inner"), 1);
      await settleHistory();

      await fake.userBack();
      await settleHistory();

      expect(closed).toEqual(["inner"]);
      expect(fake.goCalls).toEqual([]);
    });
  });
});
