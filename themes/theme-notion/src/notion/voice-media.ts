/**
 * The browser's parts `VoiceRecorder` uses (the microphone, `MediaRecorder`, Web Audio, `localStorage`), behind one
 * interface a test replaces with fakes. A plain module, so a Server Component can import its types.
 */
import { measureVoiceLevel, type VoiceChoiceStorage } from "./voice-recording.js";

/** A take being recorded: started once, stopped once with everything it holds. */
export interface VoiceTakeRecorder {
  start(): void;
  stop(): Promise<Blob>;
}

/** Reads the microphone's level, 0–1, while it is open. */
export interface VoiceLevelReader {
  read(): number;
  close(): void;
}

/** What the recorder needs from the browser; `createBrowserVoiceMedia()` by default, a fake in tests. */
export interface VoiceRecorderMedia {
  /** False where the browser has no microphone API or no `MediaRecorder` (an old browser, a page not served over HTTPS). */
  readonly isSupported: boolean;
  readonly storage: VoiceChoiceStorage | null;
  getUserMedia(constraints: MediaStreamConstraints): Promise<MediaStream>;
  enumerateDevices(): Promise<MediaDeviceInfo[]>;
  isTypeSupported(mimeType: string): boolean;
  createRecorder(stream: MediaStream, mimeType: string): VoiceTakeRecorder;
  createLevelReader(stream: MediaStream): VoiceLevelReader | null;
  createObjectUrl(blob: Blob): string;
  revokeObjectUrl(url: string): void;
  /** Milliseconds, for the take's length. */
  now(): number;
}

/** A `MediaRecorder` that collects its data and hands it over as one blob when stopped. */
function createMediaRecorderTake(stream: MediaStream, mimeType: string): VoiceTakeRecorder {
  const recorder = new MediaRecorder(stream, { mimeType });
  const chunks: Blob[] = [];
  recorder.addEventListener("dataavailable", (event) => {
    if (event.data.size > 0) chunks.push(event.data);
  });
  return {
    // A timeslice keeps a long take in pieces instead of one buffer held to the end.
    start: () => recorder.start(1000),
    stop: () =>
      new Promise<Blob>((resolve) => {
        recorder.addEventListener("stop", () => resolve(new Blob(chunks, { type: mimeType })), { once: true });
        recorder.stop();
      }),
  };
}

/** An analyser on the stream: the level of its latest 2048 samples. */
function createAnalyserLevel(stream: MediaStream): VoiceLevelReader | null {
  const AudioContextType = globalThis.AudioContext as typeof AudioContext | undefined;
  if (AudioContextType === undefined) return null;
  const context = new AudioContextType();
  const analyser = context.createAnalyser();
  analyser.fftSize = 2048;
  context.createMediaStreamSource(stream).connect(analyser);
  const samples = new Float32Array(analyser.fftSize);
  return {
    read: () => {
      analyser.getFloatTimeDomainData(samples);
      return measureVoiceLevel(samples);
    },
    close: () => void context.close(),
  };
}

/** Reads `localStorage`, or null where reading it throws (a sandboxed frame). */
function findLocalStorage(): VoiceChoiceStorage | null {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

/** The browser's microphone, `MediaRecorder` and Web Audio, as the recorder uses them. */
export function createBrowserVoiceMedia(): VoiceRecorderMedia {
  const mediaDevices = globalThis.navigator?.mediaDevices as MediaDevices | undefined;
  const Recorder = globalThis.MediaRecorder as typeof MediaRecorder | undefined;
  const isSupported = typeof mediaDevices?.getUserMedia === "function" && Recorder !== undefined;
  return {
    isSupported,
    storage: findLocalStorage(),
    getUserMedia: (constraints) => (mediaDevices as MediaDevices).getUserMedia(constraints),
    enumerateDevices: () => (mediaDevices as MediaDevices).enumerateDevices(),
    isTypeSupported: (mimeType) => Recorder?.isTypeSupported(mimeType) ?? false,
    createRecorder: createMediaRecorderTake,
    createLevelReader: createAnalyserLevel,
    createObjectUrl: (blob) => URL.createObjectURL(blob),
    revokeObjectUrl: (url) => URL.revokeObjectURL(url),
    now: () => Date.now(),
  };
}

