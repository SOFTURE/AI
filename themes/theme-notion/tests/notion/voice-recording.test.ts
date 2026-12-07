import { describe, expect, it } from "vitest";

import {
  buildVoiceConstraints,
  chooseVoiceMicrophone,
  classifyMicrophoneError,
  formatVoiceTime,
  getVoiceFileType,
  listVoiceMicrophones,
  measureVoiceLevel,
  pickVoiceRecordingFormat,
  readRememberedMicrophone,
  rememberMicrophone,
  VOICE_RECORDING_TYPES,
} from "../../src/notion/voice-recording.js";

function device(deviceId: string, label: string, kind: MediaDeviceKind = "audioinput"): Pick<MediaDeviceInfo, "deviceId" | "kind" | "label"> {
  return { deviceId, label, kind };
}

describe("pickVoiceRecordingFormat", () => {
  it("takes Safari's lossless ALAC in MP4 first, saved as .m4a", () => {
    expect(pickVoiceRecordingFormat(() => true)).toEqual({ mimeType: "audio/mp4;codecs=alac", extension: "m4a" });
  });

  it("takes Chrome's PCM in WebM when ALAC is missing", () => {
    expect(pickVoiceRecordingFormat((type) => type.startsWith("audio/webm"))).toEqual({ mimeType: "audio/webm;codecs=pcm", extension: "webm" });
  });

  it("falls back to Opus, then AAC, then the bare containers, in that order", () => {
    const supported = new Set<string>();
    const picked: (string | undefined)[] = [];
    for (const type of [...VOICE_RECORDING_TYPES].reverse()) {
      supported.add(type);
      picked.push(pickVoiceRecordingFormat((asked) => supported.has(asked))?.mimeType);
    }

    expect(picked).toEqual(["audio/webm", "audio/mp4", "audio/mp4;codecs=mp4a.40.2", "audio/mp4;codecs=opus", "audio/webm;codecs=opus", "audio/webm;codecs=pcm", "audio/mp4;codecs=alac"]);
  });

  it("answers null when the browser records none of them", () => {
    expect(pickVoiceRecordingFormat(() => false)).toBeNull();
  });
});

describe("getVoiceFileType", () => {
  it("drops the codecs", () => {
    expect([getVoiceFileType("audio/mp4;codecs=alac"), getVoiceFileType("audio/webm; codecs=opus"), getVoiceFileType("audio/webm"), getVoiceFileType("")]).toEqual(["audio/mp4", "audio/webm", "audio/webm", ""]);
  });
});

describe("buildVoiceConstraints", () => {
  it("turns the browser's processing off and asks for 48 kHz mono on the default microphone", () => {
    expect(buildVoiceConstraints(null)).toEqual({ echoCancellation: false, noiseSuppression: false, autoGainControl: false, sampleRate: { ideal: 48_000 }, channelCount: { ideal: 1 } });
  });

  it("asks for exactly the chosen microphone", () => {
    expect(buildVoiceConstraints("mic-2").deviceId).toEqual({ exact: "mic-2" });
  });
});

describe("classifyMicrophoneError", () => {
  it("reads the browser's refusals by name", () => {
    const names = ["NotAllowedError", "SecurityError", "NotFoundError", "OverconstrainedError", "NotReadableError", "AbortError", "TypeError"];

    expect(names.map((name) => classifyMicrophoneError(Object.assign(new Error(name), { name })))).toEqual(["denied", "denied", "no_microphone", "no_microphone", "busy", "busy", "failed"]);
  });

  it("reads anything without a name as a failure", () => {
    expect([classifyMicrophoneError("denied"), classifyMicrophoneError(null), classifyMicrophoneError({})]).toEqual(["failed", "failed", "failed"]);
  });
});

describe("measureVoiceLevel", () => {
  it("reads full scale as 1, -30 dBFS as half and silence as 0", () => {
    const half = 10 ** (-30 / 20);

    expect(measureVoiceLevel([1, -1, 1, -1])).toBe(1);
    expect(measureVoiceLevel([half, -half])).toBeCloseTo(0.5, 6);
    expect(measureVoiceLevel([0, 0, 0])).toBe(0);
  });

  it("reads under the floor as 0 and no samples as 0", () => {
    expect(measureVoiceLevel([0.0001, -0.0001])).toBe(0);
    expect(measureVoiceLevel([])).toBe(0);
  });

  it("reads a missing sample as silence", () => {
    const sparse = { length: 2, 0: 1 } as ArrayLike<number>;

    expect(measureVoiceLevel(sparse)).toBeCloseTo(1 - 3.0103 / 60, 3);
  });
});

describe("formatVoiceTime", () => {
  it("writes minutes and two-digit seconds, rounding down", () => {
    expect([formatVoiceTime(0), formatVoiceTime(7.9), formatVoiceTime(65), formatVoiceTime(600)]).toEqual(["0:00", "0:07", "1:05", "10:00"]);
  });

  it("reads a negative or non-finite length as 0:00", () => {
    expect([formatVoiceTime(-3), formatVoiceTime(Number.NaN), formatVoiceTime(Number.POSITIVE_INFINITY)]).toEqual(["0:00", "0:00", "0:00"]);
  });
});

describe("listVoiceMicrophones", () => {
  it("keeps the audio inputs once each, naming a hidden label by its number", () => {
    const devices = [device("default", "Default - MacBook Air Microphone"), device("cam", "FaceTime HD Camera", "videoinput"), device("mic-1", ""), device("default", "Default again"), device("", "No id"), device("out", "Speakers", "audiooutput"), device("mic-2", "  ")];

    expect(listVoiceMicrophones(devices, "Microphone {number}")).toEqual([
      { id: "default", label: "Default - MacBook Air Microphone" },
      { id: "mic-1", label: "Microphone 2" },
      { id: "mic-2", label: "Microphone 3" },
    ]);
  });

  it("answers no microphones for an empty list", () => {
    expect(listVoiceMicrophones([], "Microphone {number}")).toEqual([]);
  });
});

describe("chooseVoiceMicrophone", () => {
  const microphones = [
    { id: "a", label: "A" },
    { id: "b", label: "B" },
  ];

  it("keeps the remembered microphone while it is connected", () => {
    expect(chooseVoiceMicrophone(microphones, "b")).toBe("b");
  });

  it("falls back to the default when it is gone or none is remembered", () => {
    expect([chooseVoiceMicrophone(microphones, "gone"), chooseVoiceMicrophone(microphones, null), chooseVoiceMicrophone([], "a")]).toEqual([null, null, null]);
  });
});

describe("the remembered microphone", () => {
  it("is written and read back under the key", () => {
    const values = new Map<string, string>();
    const storage = { getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => void values.set(key, value) };
    rememberMicrophone(storage, "mic", "b");

    expect(readRememberedMicrophone(storage, "mic")).toBe("b");
    expect(readRememberedMicrophone(storage, "other")).toBeNull();
  });

  it("is forgotten without a storage or when the storage throws", () => {
    const throwing = {
      getItem: () => {
        throw new Error("private mode");
      },
      setItem: () => {
        throw new Error("quota");
      },
    };

    expect(() => rememberMicrophone(throwing, "mic", "b")).not.toThrow();
    expect(() => rememberMicrophone(null, "mic", "b")).not.toThrow();
    expect([readRememberedMicrophone(throwing, "mic"), readRememberedMicrophone(null, "mic")]).toEqual([null, null]);
  });
});
