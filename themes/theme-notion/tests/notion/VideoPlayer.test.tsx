// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { createRef } from "react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

import { notionMessages } from "../../src/messages/index.js";
import { VideoPlayer, type VideoPlayerMark } from "../../src/notion/VideoPlayer.js";
import { installDomShims } from "../gallery/dom.js";

const copy = notionMessages.en.videoPlayer;

beforeAll(installDomShims);
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

interface FakeVideo {
  readonly element: HTMLVideoElement;
  readonly play: ReturnType<typeof vi.fn>;
  readonly pause: ReturnType<typeof vi.fn>;
}

/** Gives the rendered `<video>` a length, a clock and play and pause that fire their events, as a browser would. */
function fakeVideo(options: { readonly duration?: number; readonly refusePlay?: boolean } = {}): FakeVideo {
  const element = document.querySelector("video");
  if (element === null) throw new Error("fakeVideo: no video rendered");
  let time = 0;
  let isPaused = true;
  Object.defineProperty(element, "currentTime", {
    configurable: true,
    get: () => time,
    set: (value: number) => {
      time = value;
    },
  });
  Object.defineProperty(element, "duration", { configurable: true, get: () => options.duration ?? 17 });
  Object.defineProperty(element, "paused", { configurable: true, get: () => isPaused });
  const play = vi.fn(() => {
    if (options.refusePlay === true) return Promise.reject(new Error("NotAllowedError"));
    isPaused = false;
    fireEvent.play(element);
    return Promise.resolve();
  });
  const pause = vi.fn(() => {
    isPaused = true;
    fireEvent.pause(element);
  });
  Object.defineProperty(element, "play", { configurable: true, value: play });
  Object.defineProperty(element, "pause", { configurable: true, value: pause });
  fireEvent.durationChange(element);
  return { element, play, pause };
}

function getTimeText(): string {
  return document.querySelector('[data-slot="video-player-time"]')?.textContent ?? "";
}

function setTrackBox(left: number, width: number): HTMLElement {
  const timeline = screen.getByRole("slider", { name: copy.timeline });
  vi.spyOn(timeline, "getBoundingClientRect").mockReturnValue({ left, width, top: 0, height: 44, right: left + width, bottom: 44, x: left, y: 0, toJSON: () => ({}) });
  return timeline;
}

const MARKS: readonly VideoPlayerMark[] = [
  { id: "a", seconds: 3.4, label: "Too long a pause" },
  { id: "b", seconds: 8.5, label: "Put the beach here" },
];

describe("VideoPlayer", () => {
  it("plays inline with the given source, poster and label, and shows the time and the length", () => {
    render(<VideoPlayer src="/draft.mp4" poster="/poster.jpg" label="Draft of a fictional reel" />);
    const { element } = fakeVideo({ duration: 17 });

    expect([element.getAttribute("src"), element.getAttribute("poster"), element.hasAttribute("playsinline"), element.getAttribute("aria-label"), element.getAttribute("preload"), element.hasAttribute("controls")]).toEqual([
      "/draft.mp4",
      "/poster.jpg",
      true,
      "Draft of a fictional reel",
      "metadata",
      false,
    ]);
    expect(getTimeText()).toBe("0:00.0 / 0:17.0");
  });

  it("shows the length a video already knew when it mounted, before any durationchange event (hydration)", () => {
    const duration = vi.spyOn(HTMLMediaElement.prototype, "duration", "get").mockReturnValue(9);
    render(<VideoPlayer src="/draft.mp4" label="Draft" />);

    expect(getTimeText()).toBe("0:00.0 / 0:09.0");
    duration.mockRestore();
  });

  it("leaves the poster out when there is none and treats an unknown length as zero", () => {
    render(<VideoPlayer src="/draft.mp4" poster={null} label="Draft" />);
    const { element } = fakeVideo({ duration: Number.NaN });

    expect([element.hasAttribute("poster"), getTimeText()]).toEqual([false, "0:00.0 / 0:00.0"]);
  });

  it("plays and pauses with its button and with a click on the video", async () => {
    render(<VideoPlayer src="/draft.mp4" label="Draft" />);
    const { element, play, pause } = fakeVideo();

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: copy.play }));
      await Promise.resolve();
    });
    expect(screen.getByRole("button", { name: copy.pause })).toBeTruthy();

    fireEvent.click(element);
    expect([play.mock.calls.length, pause.mock.calls.length, screen.getByRole("button", { name: copy.play }) !== null]).toEqual([1, 1, true]);
  });

  it("stays on Play when the browser refuses to play", async () => {
    render(<VideoPlayer src="/draft.mp4" label="Draft" />);
    fakeVideo({ refusePlay: true });

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: copy.play }));
      await Promise.resolve();
    });
    expect(screen.getByRole("button", { name: copy.play })).toBeTruthy();
  });

  it("goes back to Play at the end of the video", async () => {
    render(<VideoPlayer src="/draft.mp4" label="Draft" />);
    const { element } = fakeVideo();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: copy.play }));
      await Promise.resolve();
    });

    fireEvent.ended(element);
    expect(screen.getByRole("button", { name: copy.play })).toBeTruthy();
  });

  it("follows the playhead while playing, frame by frame", async () => {
    const frames: FrameRequestCallback[] = [];
    vi.spyOn(window, "requestAnimationFrame").mockImplementation((callback) => {
      frames.push(callback);
      return frames.length;
    });
    const cancel = vi.spyOn(window, "cancelAnimationFrame").mockImplementation(() => undefined);
    render(<VideoPlayer src="/draft.mp4" label="Draft" />);
    const { element } = fakeVideo();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: copy.play }));
      await Promise.resolve();
    });

    element.currentTime = 2.3;
    act(() => {
      frames.at(-1)?.(0);
    });
    expect(getTimeText()).toBe("0:02.3 / 0:17.0");

    fireEvent.click(screen.getByRole("button", { name: copy.pause }));
    expect(cancel).toHaveBeenCalled();
  });

  it("shows the second of a time update and of a finished seek, and tells the app", () => {
    const onTimeChange = vi.fn();
    render(<VideoPlayer src="/draft.mp4" label="Draft" onTimeChange={onTimeChange} />);
    const { element } = fakeVideo();

    element.currentTime = 4.25;
    fireEvent.timeUpdate(element);
    expect(getTimeText()).toBe("0:04.2 / 0:17.0");
    element.currentTime = 6;
    fireEvent.seeked(element);
    expect([getTimeText(), onTimeChange.mock.calls.at(-1)]).toEqual(["0:06.0 / 0:17.0", [6]]);
  });

  it("steps back and forward by a second, never past the ends", () => {
    render(<VideoPlayer src="/draft.mp4" label="Draft" />);
    const { element } = fakeVideo({ duration: 1.5 });
    const forward = screen.getByRole("button", { name: "Forward 1 s" });

    fireEvent.click(forward);
    fireEvent.click(forward);
    expect(element.currentTime).toBe(1.5);
    fireEvent.click(screen.getByRole("button", { name: "Back 1 s" }));
    fireEvent.click(screen.getByRole("button", { name: "Back 1 s" }));
    expect(element.currentTime).toBe(0);
  });

  it("steps by the given seconds", () => {
    render(<VideoPlayer src="/draft.mp4" label="Draft" stepSeconds={5} />);
    const { element } = fakeVideo();

    fireEvent.click(screen.getByRole("button", { name: "Forward 5 s" }));
    expect([element.currentTime, getTimeText()]).toEqual([5, "0:05.0 / 0:17.0"]);
  });

  it("plays and pauses with space and steps with the arrows", async () => {
    render(<VideoPlayer src="/draft.mp4" label="Draft" />);
    const { element, play } = fakeVideo();
    const group = screen.getByRole("group", { name: copy.label });

    await act(async () => {
      fireEvent.keyDown(element, { key: " " });
      await Promise.resolve();
    });
    fireEvent.keyDown(group, { key: "ArrowRight" });
    fireEvent.keyDown(group, { key: "ArrowRight" });
    fireEvent.keyDown(group, { key: "ArrowLeft" });
    fireEvent.keyDown(group, { key: "Enter" });
    expect([play.mock.calls.length, element.currentTime]).toEqual([1, 1]);
  });

  it("leaves space to a focused button and every key to a text field", () => {
    render(<VideoPlayer src="/draft.mp4" label="Draft" actions={<input aria-label="Note" />} />);
    const { element, play } = fakeVideo();

    fireEvent.keyDown(screen.getByRole("button", { name: "Back 1 s" }), { key: " " });
    fireEvent.keyDown(screen.getByRole("textbox", { name: "Note" }), { key: " " });
    fireEvent.keyDown(screen.getByRole("textbox", { name: "Note" }), { key: "ArrowRight" });
    expect([play.mock.calls.length, element.currentTime]).toEqual([0, 0]);

    fireEvent.keyDown(screen.getByRole("button", { name: "Back 1 s" }), { key: "ArrowRight" });
    expect(element.currentTime).toBe(1);
  });

  it("seeks to where the timeline is tapped and follows a drag until the pointer lets go", () => {
    render(<VideoPlayer src="/draft.mp4" label="Draft" />);
    const { element } = fakeVideo({ duration: 20 });
    const timeline = setTrackBox(100, 200);

    fireEvent.pointerDown(timeline, { clientX: 150, pointerId: 1 });
    expect(element.currentTime).toBe(5);
    element.currentTime = 9;
    fireEvent.timeUpdate(element);
    expect(getTimeText()).toBe("0:05.0 / 0:20.0");
    fireEvent.pointerMove(timeline, { clientX: 250, pointerId: 1 });
    expect(element.currentTime).toBe(15);
    fireEvent.pointerUp(timeline, { clientX: 250, pointerId: 1 });
    fireEvent.pointerMove(timeline, { clientX: 300, pointerId: 1 });
    expect([element.currentTime, timeline.getAttribute("aria-valuenow"), timeline.getAttribute("aria-valuemax"), timeline.getAttribute("aria-valuetext")]).toEqual([15, "15", "20", "0:15.0 of 0:20.0"]);
  });

  it("stops following a drag the browser cancelled", () => {
    render(<VideoPlayer src="/draft.mp4" label="Draft" />);
    const { element } = fakeVideo({ duration: 20 });
    const timeline = setTrackBox(0, 200);

    fireEvent.pointerDown(timeline, { clientX: 20, pointerId: 1 });
    fireEvent.pointerCancel(timeline, { pointerId: 1 });
    fireEvent.pointerMove(timeline, { clientX: 100, pointerId: 1 });
    expect(element.currentTime).toBe(2);
  });

  it("jumps to the start and the end with Home and End on the timeline", () => {
    render(<VideoPlayer src="/draft.mp4" label="Draft" />);
    const { element } = fakeVideo({ duration: 12 });
    const timeline = screen.getByRole("slider", { name: copy.timeline });

    fireEvent.keyDown(timeline, { key: "End" });
    expect(element.currentTime).toBe(12);
    fireEvent.keyDown(timeline, { key: "Home" });
    expect(element.currentTime).toBe(0);
  });

  it("places the marks by their second and jumps to one when it is tapped", () => {
    const onMarkSelect = vi.fn();
    render(<VideoPlayer src="/draft.mp4" label="Draft" marks={MARKS} onMarkSelect={onMarkSelect} />);
    const { element } = fakeVideo({ duration: 17 });
    const mark = screen.getByRole("button", { name: "Put the beach here at 0:08.5" });

    expect([screen.getByRole("group", { name: copy.marks }).children.length, (mark).style.left]).toEqual([2, "50%"]);
    fireEvent.click(mark);
    expect([element.currentTime, onMarkSelect.mock.calls[0]?.[0]]).toEqual([8.5, MARKS[1]]);
  });

  it("shows no marks row without marks", () => {
    render(<VideoPlayer src="/draft.mp4" label="Draft" />);

    expect(document.querySelector('[data-slot="video-player-marks"]')).toBeNull();
  });

  it("puts the app's actions in the controls row and its alert under the video", () => {
    render(<VideoPlayer src="/draft.mp4" label="Draft" actions={<button type="button">Add a note</button>} alert={<p role="alert">Not loaded</p>} />);

    expect([document.querySelector('[data-slot="video-player-actions"]')?.textContent, screen.getByRole("alert").textContent]).toEqual(["Add a note", "Not loaded"]);
  });

  it("hands the app its video element and its load events", () => {
    const ref = createRef<HTMLVideoElement>();
    const calls: string[] = [];
    let fromCallback: HTMLVideoElement | null = null;
    const { unmount } = render(
      <>
        <VideoPlayer src="/a.mp4" label="A" videoRef={ref} onError={() => calls.push("error")} onLoadedData={() => calls.push("loaded")} />
        <VideoPlayer
          src="/b.mp4"
          label="B"
          videoRef={(element) => {
            fromCallback = element;
          }}
        />
      </>,
    );
    const [first, second] = document.querySelectorAll("video");

    fireEvent.error(first as HTMLVideoElement);
    fireEvent.loadedData(first as HTMLVideoElement);
    expect([ref.current === first, fromCallback === second, calls]).toEqual([true, true, ["error", "loaded"]]);
    unmount();
    expect([ref.current, fromCallback]).toEqual([null, null]);
  });

  it("speaks the app's words", async () => {
    render(
      <VideoPlayer
        src="/draft.mp4"
        label="Draft"
        marks={MARKS}
        messages={{ play: "Start", pause: "Hold", back: "Rewind {seconds} s", forward: "Skip {seconds} s", time: "{time} out of {length}", mark: "{label} ({time})" }}
      />,
    );
    fakeVideo();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Start" }));
      await Promise.resolve();
    });

    expect([
      screen.getByRole("button", { name: "Hold" }) !== null,
      screen.getByRole("button", { name: "Rewind 1 s" }) !== null,
      screen.getByRole("button", { name: "Skip 1 s" }) !== null,
      screen.getByRole("button", { name: "Too long a pause (0:03.4)" }) !== null,
      screen.getByRole("slider").getAttribute("aria-valuetext"),
    ]).toEqual([true, true, true, true, "0:00.0 out of 0:17.0"]);
  });
});
