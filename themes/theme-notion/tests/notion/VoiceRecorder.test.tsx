// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { notionMessages } from "../../src/messages/index.js";
import { createBrowserVoiceMedia, type VoiceRecorderMedia } from "../../src/notion/voice-media.js";
import { VoiceRecorder, type VoiceSendResult, type VoiceTake } from "../../src/notion/VoiceRecorder.js";
import { installDomShims } from "../gallery/dom.js";

const copy = notionMessages.en.voiceRecorder;

beforeAll(installDomShims);
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["setInterval", "clearInterval", "setTimeout", "clearTimeout", "Date"] });
  vi.setSystemTime(new Date("2026-12-07T10:00:00Z"));
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

interface FakeOptions {
  readonly isSupported?: boolean;
  readonly types?: readonly string[];
  readonly refusal?: Error;
  readonly devices?: MediaDeviceInfo[] | Error;
  readonly blob?: Blob;
  readonly level?: number | null;
  readonly remembered?: string | null;
}

function micDevice(deviceId: string, label: string): MediaDeviceInfo {
  const info: MediaDeviceInfo = { deviceId, label, kind: "audioinput", groupId: "", toJSON: () => ({}) };
  return info;
}

function createFakeMedia(options: FakeOptions = {}) {
  const trackStop = vi.fn();
  const stream = { getTracks: () => [{ stop: trackStop }] } as unknown as MediaStream;
  const recorderStart = vi.fn();
  const levelClose = vi.fn();
  const stored = new Map<string, string>();
  if (options.remembered != null) stored.set("softure.voice-recorder.microphone", options.remembered);
  const revoked: string[] = [];
  const types = options.types ?? ["audio/webm;codecs=opus"];
  const blob = options.blob ?? new Blob(["voice"], { type: "audio/webm;codecs=opus" });
  let urls = 0;
  const getUserMedia = vi.fn<(constraints: MediaStreamConstraints) => Promise<MediaStream>>(() => (options.refusal === undefined ? Promise.resolve(stream) : Promise.reject(options.refusal)));
  const createRecorder = vi.fn<(stream: MediaStream, mimeType: string) => { start: () => void; stop: () => Promise<Blob> }>(() => ({ start: recorderStart, stop: () => Promise.resolve(blob) }));
  const media: VoiceRecorderMedia = {
    isSupported: options.isSupported ?? true,
    storage: { getItem: (key) => stored.get(key) ?? null, setItem: (key, value) => void stored.set(key, value) },
    getUserMedia,
    enumerateDevices: () => (options.devices instanceof Error ? Promise.reject(options.devices) : Promise.resolve(options.devices ?? [micDevice("default", "Built-in")])),
    isTypeSupported: (type) => types.includes(type),
    createRecorder,
    createLevelReader: () => (options.level === null ? null : { read: () => options.level ?? 0.5, close: levelClose }),
    createObjectUrl: () => {
      urls += 1;
      return `blob:take-${String(urls)}`;
    },
    revokeObjectUrl: (url) => void revoked.push(url),
    now: () => Date.now(),
  };
  /** The microphone asked for by the last `getUserMedia` call, or undefined for the default one. */
  const lastDeviceId = () => {
    const audio = getUserMedia.mock.lastCall?.[0].audio;
    return typeof audio === "object" ? audio.deviceId : "none asked";
  };
  return { media, getUserMedia, createRecorder, lastDeviceId, trackStop, recorderStart, levelClose, stored, revoked };
}

const sendOk = vi.fn(() => Promise.resolve<VoiceSendResult>({ ok: true }));

async function flush(): Promise<void> {
  await act(async () => {
    await Promise.resolve();
    await Promise.resolve();
  });
}

async function advance(ms: number): Promise<void> {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
}

function getStatus(): string {
  return document.querySelector('[data-slot="voice-recorder-status"]')?.textContent ?? "";
}

function getPhase(): string | null {
  return document.querySelector('[data-slot="voice-recorder"]')?.getAttribute("data-phase") ?? null;
}

async function recordTake(seconds = 2): Promise<void> {
  fireEvent.click(screen.getByRole("button", { name: copy.record }));
  await flush();
  await advance(3000 + seconds * 1000);
  fireEvent.click(screen.getByRole("button", { name: copy.stop }));
  await flush();
}

describe("VoiceRecorder", () => {
  it("shows the prompt and waits for the record button", () => {
    const { media } = createFakeMedia();
    render(<VoiceRecorder media={media} onSend={sendOk} prompt="Four in the morning, a fictional airport." />);

    expect(screen.getByRole("region", { name: copy.label })).toBeTruthy();
    expect(document.querySelector('[data-slot="voice-recorder-prompt"]')?.textContent).toBe("Four in the morning, a fictional airport.");
    expect(getStatus()).toBe(copy.ready);
    expect(document.querySelector('[data-slot="voice-recorder-level"]')).toBeNull();
  });

  it("opens the microphone without processing, counts down with the level shown, records and stops into a take", async () => {
    const fake = createFakeMedia({ level: 0.42 });
    render(<VoiceRecorder media={fake.media} onSend={sendOk} />);

    fireEvent.click(screen.getByRole("button", { name: copy.record }));
    expect(getStatus()).toBe(copy.opening);
    await flush();

    expect(fake.getUserMedia).toHaveBeenCalledWith({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false, sampleRate: { ideal: 48_000 }, channelCount: { ideal: 1 } }, video: false });
    expect(getStatus()).toBe("Recording in 3");
    await advance(1000);
    expect(getStatus()).toBe("Recording in 2");
    expect(screen.getByRole("meter", { name: copy.level }).getAttribute("aria-valuenow")).toBe("42");
    expect(fake.recorderStart).not.toHaveBeenCalled();

    await advance(2000);
    expect(fake.createRecorder).toHaveBeenCalledWith(expect.anything(), "audio/webm;codecs=opus");
    expect(fake.recorderStart).toHaveBeenCalledTimes(1);
    await advance(2500);
    expect(getStatus()).toBe("Recording 0:02");

    fireEvent.click(screen.getByRole("button", { name: copy.stop }));
    await flush();

    expect(getPhase()).toBe("recorded");
    expect(getStatus()).toBe("Take 0:02: listen to it, then send it or record it again");
    expect(document.querySelector('[data-slot="voice-recorder-take"]')?.getAttribute("src")).toBe("blob:take-1");
    expect(fake.trackStop).toHaveBeenCalledTimes(1);
    expect(fake.levelClose).toHaveBeenCalledTimes(1);
    expect(document.querySelector('[data-slot="voice-recorder-level"]')).toBeNull();
  });

  it("starts at once without a countdown and reads no level without an analyser", async () => {
    const fake = createFakeMedia({ level: null });
    render(<VoiceRecorder media={fake.media} onSend={sendOk} countdownSeconds={0} />);

    fireEvent.click(screen.getByRole("button", { name: copy.record }));
    await flush();

    expect(fake.recorderStart).toHaveBeenCalledTimes(1);
    expect(getStatus()).toBe("Recording 0:00");
    await advance(1000);
    expect(screen.getByRole("meter", { name: copy.level }).getAttribute("aria-valuenow")).toBe("0");
  });

  it("cancels during the countdown: the microphone closes and nothing is recorded", async () => {
    const fake = createFakeMedia();
    render(<VoiceRecorder media={fake.media} onSend={sendOk} />);

    fireEvent.click(screen.getByRole("button", { name: copy.record }));
    await flush();
    fireEvent.click(screen.getByRole("button", { name: copy.cancel }));
    await advance(5000);

    expect(getPhase()).toBe("idle");
    expect(fake.recorderStart).not.toHaveBeenCalled();
    expect(fake.trackStop).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["NotAllowedError", copy.denied],
    ["NotFoundError", copy.no_microphone],
    ["NotReadableError", copy.busy],
    ["TypeError", copy.failed],
  ])("says why the microphone did not open (%s) and offers to try again", async (name, sentence) => {
    const fake = createFakeMedia({ refusal: Object.assign(new Error(name), { name }) });
    render(<VoiceRecorder media={fake.media} onSend={sendOk} />);

    fireEvent.click(screen.getByRole("button", { name: copy.record }));
    await flush();

    expect(screen.getByRole("alert").textContent).toBe(sentence);
    expect(screen.getByRole("button", { name: copy.tryAgain })).toBeTruthy();
    expect(fake.createRecorder).not.toHaveBeenCalled();
  });

  it("says the browser cannot record when it has no recorder or no format it records", async () => {
    const unsupported = createFakeMedia({ isSupported: false });
    const { unmount } = render(<VoiceRecorder media={unsupported.media} onSend={sendOk} />);
    fireEvent.click(screen.getByRole("button", { name: copy.record }));
    await flush();

    expect(screen.getByRole("alert").textContent).toBe(copy.unsupported);
    expect(unsupported.getUserMedia).not.toHaveBeenCalled();
    unmount();

    const noFormat = createFakeMedia({ types: [] });
    render(<VoiceRecorder media={noFormat.media} onSend={sendOk} />);
    fireEvent.click(screen.getByRole("button", { name: copy.record }));
    await flush();

    expect(screen.getByRole("alert").textContent).toBe(copy.unsupported);
    expect(noFormat.getUserMedia).not.toHaveBeenCalled();
  });

  it("refuses an empty take", async () => {
    const fake = createFakeMedia({ blob: new Blob([], { type: "audio/webm" }) });
    render(<VoiceRecorder media={fake.media} onSend={sendOk} />);
    await recordTake();

    expect(screen.getByRole("alert").textContent).toBe(copy.empty);
    expect(document.querySelector('[data-slot="voice-recorder-take"]')).toBeNull();
  });

  it("reads a take without a type as WebM and an MP4 take as .m4a", async () => {
    const send = vi.fn((take: VoiceTake) => Promise.resolve<VoiceSendResult>(take.seconds >= 0 ? { ok: true } : { ok: false, error: "never" }));
    const untyped = createFakeMedia({ blob: new Blob(["voice"]) });
    const { unmount } = render(<VoiceRecorder media={untyped.media} onSend={send} />);
    await recordTake();
    fireEvent.click(screen.getByRole("button", { name: copy.send }));
    await flush();

    expect(send.mock.calls[0]?.[0]).toMatchObject({ mimeType: "audio/webm", fileType: "audio/webm", extension: "webm", seconds: 2 });
    unmount();

    const mp4 = createFakeMedia({ types: ["audio/mp4;codecs=alac"], blob: new Blob(["voice"], { type: "audio/mp4;codecs=alac" }) });
    render(<VoiceRecorder media={mp4.media} onSend={send} />);
    await recordTake(1);
    fireEvent.click(screen.getByRole("button", { name: copy.send }));
    await flush();

    expect(send.mock.calls[1]?.[0]).toMatchObject({ mimeType: "audio/mp4;codecs=alac", fileType: "audio/mp4", extension: "m4a", seconds: 1 });
  });

  it("sends the take with its progress, says it is sent and records another", async () => {
    const fake = createFakeMedia();
    const onSent = vi.fn();
    let finish: (result: VoiceSendResult) => void = () => undefined;
    const send = vi.fn((_take: VoiceTake, options: { onProgress: (percent: number) => void }) => {
      options.onProgress(40.4);
      return new Promise<VoiceSendResult>((resolve) => {
        finish = resolve;
      });
    });
    render(<VoiceRecorder media={fake.media} onSend={send} onSent={onSent} />);
    await recordTake();

    fireEvent.click(screen.getByRole("button", { name: copy.send }));
    await flush();
    expect(getStatus()).toBe("Sending 40%");
    expect(screen.getByRole("progressbar", { name: copy.sending })).toBeTruthy();

    await act(async () => {
      finish({ ok: true });
      await Promise.resolve();
    });
    expect(getStatus()).toBe(copy.sent);
    expect(onSent).toHaveBeenCalledWith(expect.objectContaining({ seconds: 2 }));

    fireEvent.click(screen.getByRole("button", { name: copy.another }));
    await flush();
    expect(getPhase()).toBe("countdown");
    expect(fake.revoked).toEqual(["blob:take-1"]);
  });

  it("keeps the progress between 0 and 100", async () => {
    const fake = createFakeMedia();
    let report: (percent: number) => void = () => undefined;
    const send = vi.fn((_take: VoiceTake, options: { onProgress: (percent: number) => void }) => {
      report = options.onProgress;
      return new Promise<VoiceSendResult>(() => undefined);
    });
    render(<VoiceRecorder media={fake.media} onSend={send} />);
    await recordTake();
    fireEvent.click(screen.getByRole("button", { name: copy.send }));
    await flush();

    act(() => report(140));
    expect(getStatus()).toBe("Sending 100%");
    act(() => report(-5));
    expect(getStatus()).toBe("Sending 0%");
  });

  it("says why a send failed and sends the same take again", async () => {
    const fake = createFakeMedia();
    const send = vi
      .fn<(take: VoiceTake) => Promise<VoiceSendResult>>()
      .mockResolvedValueOnce({ ok: false, error: "The network is gone." })
      .mockRejectedValueOnce(new Error("fetch failed"))
      .mockResolvedValueOnce({ ok: true });
    render(<VoiceRecorder media={fake.media} onSend={send} />);
    await recordTake();

    fireEvent.click(screen.getByRole("button", { name: copy.send }));
    await flush();
    expect(screen.getByRole("alert").textContent).toBe("The network is gone.");

    fireEvent.click(screen.getByRole("button", { name: copy.sendAgain }));
    await flush();
    expect(screen.getByRole("alert").textContent).toBe(copy.sendFailed);

    fireEvent.click(screen.getByRole("button", { name: copy.sendAgain }));
    await flush();
    expect(getStatus()).toBe(copy.sent);
    expect(send.mock.calls.map(([take]) => take.blob)).toEqual([send.mock.calls[0]?.[0].blob, send.mock.calls[0]?.[0].blob, send.mock.calls[0]?.[0].blob]);
  });

  it("shows no button while a take is sent", async () => {
    const fake = createFakeMedia();
    render(<VoiceRecorder media={fake.media} onSend={() => new Promise<VoiceSendResult>(() => undefined)} />);
    await recordTake();
    fireEvent.click(screen.getByRole("button", { name: copy.send }));
    await flush();

    expect(screen.queryByRole("button")).toBeNull();
    expect(getPhase()).toBe("sending");
  });

  it("lists the microphones once allowed, remembers the one chosen and records with it next time", async () => {
    const fake = createFakeMedia({ devices: [micDevice("default", "Built-in"), micDevice("usb", "USB microphone")] });
    render(<VoiceRecorder media={fake.media} onSend={sendOk} />);
    expect(screen.queryByRole("combobox")).toBeNull();

    await recordTake();
    const picker = screen.getByRole("combobox", { name: copy.microphone });
    fireEvent.pointerDown(picker, { button: 0, ctrlKey: false, pointerType: "mouse" });
    fireEvent.click(screen.getByRole("option", { name: "USB microphone" }));

    expect(fake.stored.get("softure.voice-recorder.microphone")).toBe("usb");
    fireEvent.click(screen.getByRole("button", { name: copy.retake }));
    await flush();
    expect(fake.lastDeviceId()).toEqual({ exact: "usb" });
    expect(screen.getByRole("combobox", { name: copy.microphone }).hasAttribute("disabled")).toBe(true);
  });

  it("uses the remembered microphone while it is connected, and forgets it when it is gone", async () => {
    const connected = createFakeMedia({ remembered: "usb", devices: [micDevice("default", "Built-in"), micDevice("usb", "USB microphone")] });
    const { unmount } = render(<VoiceRecorder media={connected.media} onSend={sendOk} />);
    await recordTake();
    fireEvent.click(screen.getByRole("button", { name: copy.retake }));
    await flush();

    expect(connected.lastDeviceId()).toEqual({ exact: "usb" });
    unmount();

    const gone = createFakeMedia({ remembered: "usb", devices: [micDevice("default", "Built-in")] });
    render(<VoiceRecorder media={gone.media} onSend={sendOk} />);
    await recordTake();
    fireEvent.click(screen.getByRole("button", { name: copy.retake }));
    await flush();

    expect(gone.lastDeviceId()).toBeUndefined();
  });

  it("records on the default microphone when the list cannot be read", async () => {
    const fake = createFakeMedia({ devices: new Error("no list") });
    render(<VoiceRecorder media={fake.media} onSend={sendOk} />);
    await recordTake();

    expect(getPhase()).toBe("recorded");
    expect(screen.queryByRole("combobox")).toBeNull();
  });

  it("closes the microphone and drops a send when it leaves the page", async () => {
    const fake = createFakeMedia();
    let signal: AbortSignal | null = null;
    let finish: (result: VoiceSendResult) => void = () => undefined;
    const onSent = vi.fn();
    const send = vi.fn((_take: VoiceTake, options: { signal: AbortSignal }) => {
      signal = options.signal;
      return new Promise<VoiceSendResult>((resolve) => {
        finish = resolve;
      });
    });
    const { unmount } = render(<VoiceRecorder media={fake.media} onSend={send} onSent={onSent} />);
    await recordTake();
    fireEvent.click(screen.getByRole("button", { name: copy.send }));
    await flush();
    unmount();
    finish({ ok: true });
    await flush();

    expect((signal as AbortSignal | null)?.aborted).toBe(true);
    expect(onSent).not.toHaveBeenCalled();
    expect(fake.revoked).toEqual(["blob:take-1"]);

    const live = createFakeMedia();
    const second = render(<VoiceRecorder media={live.media} onSend={sendOk} />);
    fireEvent.click(screen.getByRole("button", { name: copy.record }));
    await flush();
    second.unmount();
    expect(live.trackStop).toHaveBeenCalledTimes(1);
  });

  it("is disabled on the app's word and speaks the app's words", () => {
    const { media } = createFakeMedia();
    render(<VoiceRecorder media={media} onSend={sendOk} disabled messages={{ record: "Nagraj", label: "Nagrywanie" }} className="mt-4" />);

    expect(screen.getByRole("button", { name: "Nagraj" }).hasAttribute("disabled")).toBe(true);
    expect(screen.getByRole("region", { name: "Nagrywanie" }).className).toContain("mt-4");
  });

  it("speaks the app's words in every phase", async () => {
    const filled: Record<string, string> = { countdown: " {seconds}", recording: " {time}", recorded: " {time}", sendingProgress: " {percent}", microphoneNumber: " {number}" };
    const words = Object.fromEntries(Object.keys(copy).map((key) => [key, `App ${key}${filled[key] ?? ""}`]));
    const fake = createFakeMedia({ devices: [micDevice("a", ""), micDevice("b", "")] });
    let finish: (result: VoiceSendResult) => void = () => undefined;
    const send = vi.fn((_take: VoiceTake, options: { onProgress: (percent: number) => void }) => {
      options.onProgress(5);
      return new Promise<VoiceSendResult>((resolve) => {
        finish = resolve;
      });
    });
    render(<VoiceRecorder media={fake.media} onSend={send} messages={words} />);
    const name = (key: string) => words[key] ?? "";

    fireEvent.click(screen.getByRole("button", { name: name("record") }));
    expect(getStatus()).toBe(name("opening"));
    await flush();
    expect(getStatus()).toBe("App countdown 3");
    expect(screen.getByRole("button", { name: name("cancel") })).toBeTruthy();
    expect(screen.getByRole("meter", { name: name("level") })).toBeTruthy();
    expect(screen.getByRole("combobox", { name: name("microphone") }).textContent).toBe(name("defaultMicrophone"));
    await advance(4000);
    expect(getStatus()).toBe("App recording 0:01");
    fireEvent.click(screen.getByRole("button", { name: name("stop") }));
    expect(getStatus()).toBe(name("stopping"));
    await flush();
    expect(getStatus()).toBe("App recorded 0:01");
    fireEvent.pointerDown(screen.getByRole("combobox"), { button: 0, ctrlKey: false, pointerType: "mouse" });
    expect(screen.getAllByRole("option").map((option) => option.textContent)).toEqual(["App microphoneNumber 1", "App microphoneNumber 2"]);
    fireEvent.keyDown(screen.getByRole("listbox"), { key: "Escape" });
    expect(document.querySelector('[data-slot="voice-recorder-take"]')?.getAttribute("aria-label")).toBe(words["listen"]);

    fireEvent.click(screen.getByRole("button", { name: name("send") }));
    await flush();
    expect(getStatus()).toBe("App sendingProgress 5");
    expect(screen.getByRole("progressbar", { name: words["sending"] })).toBeTruthy();
    await act(async () => {
      finish({ ok: true });
      await Promise.resolve();
    });
    expect(getStatus()).toBe(name("sent"));
    expect(screen.getByRole("button", { name: name("another") })).toBeTruthy();
  });

  it("speaks the app's words for a failed send and every refusal", async () => {
    const words = Object.fromEntries(Object.keys(copy).map((key) => [key, `App ${key}`]));
    const failing = createFakeMedia();
    const { unmount } = render(<VoiceRecorder media={failing.media} onSend={() => Promise.reject(new Error("offline"))} messages={words} />);
    fireEvent.click(screen.getByRole("button", { name: words["record"] }));
    await flush();
    await advance(4000);
    fireEvent.click(screen.getByRole("button", { name: words["stop"] }));
    await flush();
    fireEvent.click(screen.getByRole("button", { name: words["send"] }));
    await flush();
    expect(screen.getByRole("alert").textContent).toBe(words["sendFailed"]);
    expect([screen.getByRole("button", { name: words["sendAgain"] }), screen.getByRole("button", { name: words["retake"] })]).toHaveLength(2);
    unmount();

    for (const [error, key] of [
      [Object.assign(new Error("x"), { name: "NotAllowedError" }), "denied"],
      [Object.assign(new Error("x"), { name: "NotFoundError" }), "no_microphone"],
      [Object.assign(new Error("x"), { name: "AbortError" }), "busy"],
      [new Error("x"), "failed"],
    ] as const) {
      const refused = createFakeMedia({ refusal: error });
      const view = render(<VoiceRecorder media={refused.media} onSend={sendOk} messages={words} />);
      fireEvent.click(screen.getByRole("button", { name: words["record"] }));
      await flush();
      expect(screen.getByRole("alert").textContent).toBe(words[key]);
      expect(screen.getByRole("button", { name: words["tryAgain"] })).toBeTruthy();
      view.unmount();
    }

    const unsupported = createFakeMedia({ isSupported: false });
    const view = render(<VoiceRecorder media={unsupported.media} onSend={sendOk} messages={words} />);
    fireEvent.click(screen.getByRole("button", { name: words["record"] }));
    await flush();
    expect(screen.getByRole("alert").textContent).toBe(words["unsupported"]);
    view.unmount();

    const empty = createFakeMedia({ blob: new Blob([]) });
    render(<VoiceRecorder media={empty.media} onSend={sendOk} messages={words} />);
    fireEvent.click(screen.getByRole("button", { name: words["record"] }));
    await flush();
    await advance(4000);
    fireEvent.click(screen.getByRole("button", { name: words["stop"] }));
    await flush();
    expect(screen.getByRole("alert").textContent).toBe(words["empty"]);
  });

  it("ignores a second stop", async () => {
    const fake = createFakeMedia();
    render(<VoiceRecorder media={fake.media} onSend={sendOk} countdownSeconds={0} />);
    fireEvent.click(screen.getByRole("button", { name: copy.record }));
    await flush();
    const stop = screen.getByRole("button", { name: copy.stop });
    fireEvent.click(stop);
    fireEvent.click(stop);
    await flush();

    expect(getPhase()).toBe("recorded");
  });
});

describe("createBrowserVoiceMedia", () => {
  class FakeMediaRecorder extends EventTarget {
    static isTypeSupported = (type: string) => type === "audio/webm;codecs=opus";
    readonly options: { mimeType: string };
    started: number | undefined;
    constructor(_stream: MediaStream, options: { mimeType: string }) {
      super();
      this.options = options;
    }
    start(timeslice?: number): void {
      this.started = timeslice;
      this.emit(new Blob(["a"]));
      this.emit(new Blob([]));
    }
    stop(): void {
      this.emit(new Blob(["b"]));
      this.dispatchEvent(new Event("stop"));
    }
    private emit(data: Blob): void {
      this.dispatchEvent(Object.assign(new Event("dataavailable"), { data }));
    }
  }

  class FakeAudioContext {
    static closed = 0;
    createAnalyser() {
      return { fftSize: 0, getFloatTimeDomainData: (samples: Float32Array) => samples.fill(1) };
    }
    createMediaStreamSource() {
      return { connect: () => undefined };
    }
    close(): Promise<void> {
      FakeAudioContext.closed += 1;
      return Promise.resolve();
    }
  }

  const stream = {} as MediaStream;

  it("wraps the browser's microphone, recorder and analyser", async () => {
    const getUserMedia = vi.fn(() => Promise.resolve(stream));
    const enumerateDevices = vi.fn(() => Promise.resolve([]));
    vi.stubGlobal("navigator", { mediaDevices: { getUserMedia, enumerateDevices } });
    vi.stubGlobal("MediaRecorder", FakeMediaRecorder);
    vi.stubGlobal("AudioContext", FakeAudioContext);
    const media = createBrowserVoiceMedia();

    expect(media.isSupported).toBe(true);
    expect([media.isTypeSupported("audio/webm;codecs=opus"), media.isTypeSupported("audio/mp4")]).toEqual([true, false]);
    await media.getUserMedia({ audio: true });
    await media.enumerateDevices();
    expect([getUserMedia.mock.calls.length, enumerateDevices.mock.calls.length]).toEqual([1, 1]);

    const recorder = media.createRecorder(stream, "audio/webm;codecs=opus");
    recorder.start();
    const blob = await recorder.stop();
    expect([blob.type, await blob.text()]).toEqual(["audio/webm;codecs=opus", "ab"]);

    const level = media.createLevelReader(stream);
    expect(level?.read()).toBe(1);
    level?.close();
    expect(FakeAudioContext.closed).toBe(1);

    const url = media.createObjectUrl(new Blob(["x"]));
    expect(url.startsWith("blob:")).toBe(true);
    media.revokeObjectUrl(url);
    expect(media.now()).toBe(Date.now());
    expect(media.storage).toBe(globalThis.localStorage);
  });

  it("is unsupported without a recorder, and reads no level without Web Audio", () => {
    vi.stubGlobal("navigator", { mediaDevices: { getUserMedia: () => Promise.resolve(stream) } });
    vi.stubGlobal("MediaRecorder", undefined);
    vi.stubGlobal("AudioContext", undefined);
    const media = createBrowserVoiceMedia();

    expect(media.isSupported).toBe(false);
    expect(media.isTypeSupported("audio/webm")).toBe(false);
    expect(media.createLevelReader(stream)).toBeNull();
  });

  it("is unsupported without the microphone API, and remembers nothing where storage throws", () => {
    vi.stubGlobal("navigator", {});
    vi.stubGlobal("MediaRecorder", FakeMediaRecorder);
    const descriptor = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
    Object.defineProperty(globalThis, "localStorage", {
      configurable: true,
      get: () => {
        throw new Error("sandboxed");
      },
    });
    try {
      const media = createBrowserVoiceMedia();

      expect(media.isSupported).toBe(false);
      expect(media.storage).toBeNull();
    } finally {
      if (descriptor !== undefined) Object.defineProperty(globalThis, "localStorage", descriptor);
    }
  });
});
