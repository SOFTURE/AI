import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterAll, describe, expect, it } from "vitest";

import { createElevenLabsFootageProviders, createElevenLabsIsolationProvider, createElevenLabsMusicProvider, createElevenLabsSoundEffectsProvider, createElevenLabsSttProvider, getMusicLengthMs, getSoundEffectSeconds, readScribeResponse } from "./elevenlabs.js";

const dir = mkdtempSync(join(tmpdir(), "footage-elevenlabs-"));
const audio = join(dir, "talk.mp3");
writeFileSync(audio, "mp3 bytes");
afterAll(() => rmSync(dir, { recursive: true, force: true }));

interface Sent {
  url: string;
  init: RequestInit | undefined;
}

function fakeFetch(respond: () => Response) {
  const sent: Sent[] = [];
  const fetch: typeof globalThis.fetch = (url, init) => {
    sent.push({ url: typeof url === "string" ? url : "(not a string)", init });
    return Promise.resolve(respond());
  };
  return { sent, fetch };
}

const form = (sent: Sent | undefined): FormData => sent?.init?.body as FormData;

describe("readScribeResponse", () => {
  it("keeps spoken words only, trimmed, with their times", () => {
    const body = {
      language_code: "pol",
      words: [
        { text: "Hello,", start: 0.12, end: 0.5, type: "word" },
        { text: " ", start: 0.5, end: 0.6, type: "spacing" },
        { text: "(laughter)", start: 0.6, end: 1, type: "audio_event" },
        { text: "yyy", start: 1.1, end: 1.6, type: "word" },
      ],
    };
    expect(readScribeResponse(body, "pl")).toEqual({
      ok: true,
      value: {
        language: "pol",
        words: [
          { text: "Hello,", start: 0.12, end: 0.5 },
          { text: "yyy", start: 1.1, end: 1.6 },
        ],
      },
    });
  });

  it("refuses a body without words", () => {
    expect(readScribeResponse({ text: "hi" }, "pl")).toEqual({ ok: false, error: "ElevenLabs speech to text: the response has no words list." });
  });
});

describe("ElevenLabs footage providers", () => {
  it("sends the clip to Scribe with the model, language and word timestamps", async () => {
    const { sent, fetch } = fakeFetch(() => Response.json({ words: [{ text: "Hej", start: 0, end: 0.4, type: "word" }] }));
    const result = await createElevenLabsSttProvider({ apiKey: "key", fetch }).transcribe({ audio, language: "pl" });
    expect(result).toEqual({ ok: true, value: { language: "pl", words: [{ text: "Hej", start: 0, end: 0.4 }] } });
    expect(sent[0]?.url).toBe("https://api.elevenlabs.io/v1/speech-to-text");
    expect(sent[0]?.init?.headers).toEqual({ "xi-api-key": "key" });
    const body = form(sent[0]);
    expect([body.get("model_id"), body.get("language_code"), body.get("timestamps_granularity"), body.get("tag_audio_events")]).toEqual(["scribe_v2", "pl", "word", "false"]);
    expect((body.get("file") as File).name).toBe("talk.mp3");
    expect(body.getAll("keyterms")).toEqual([]);
  });

  it("sends one keyterms field per key term", async () => {
    const { sent, fetch } = fakeFetch(() => Response.json({ words: [] }));
    await createElevenLabsSttProvider({ apiKey: "key", fetch }).transcribe({ audio, language: "pl", keyTerms: ["Acme Cloud", "Zakopane"] });
    expect(form(sent[0]).getAll("keyterms")).toEqual(["Acme Cloud", "Zakopane"]);
  });

  it("returns the cleaned voice of the isolator", async () => {
    const { sent, fetch } = fakeFetch(() => new Response("clean audio"));
    const result = await createElevenLabsIsolationProvider({ apiKey: "key", fetch }).isolate({ audio });
    expect(result).toEqual({ ok: true, value: { audio: Buffer.from("clean audio") } });
    expect(sent[0]?.url).toBe("https://api.elevenlabs.io/v1/audio-isolation");
    expect(form(sent[0]).get("audio")).not.toBeNull();
  });

  it("passes on the charge a response reports and the caller's signal", async () => {
    const charged = () => Response.json({ words: [] }, { headers: { "character-cost": "120" } });
    const { sent, fetch } = fakeFetch(charged);
    const controller = new AbortController();
    const result = await createElevenLabsSttProvider({ apiKey: "key", fetch }).transcribe({ audio, language: "en", signal: controller.signal });
    expect(result).toEqual({ ok: true, value: { language: "en", words: [], credits: 120 } });
    expect(sent[0]?.init?.signal).toBe(controller.signal);
    const music = fakeFetch(() => new Response("music", { headers: { "character-cost": "80" } }));
    expect(await createElevenLabsMusicProvider({ apiKey: "key", fetch: music.fetch }).compose({ prompt: "calm", seconds: 5 })).toEqual({
      ok: true,
      value: { audio: Buffer.from("music"), credits: 80 },
    });
  });

  it("asks Music for an instrumental of the film's length", async () => {
    const { sent, fetch } = fakeFetch(() => new Response("music"));
    await createElevenLabsMusicProvider({ apiKey: "key", fetch }).compose({ prompt: "calm piano", seconds: 12.34 });
    expect(sent[0]?.url).toBe("https://api.elevenlabs.io/v1/music?output_format=mp3_44100_128");
    expect(JSON.parse(sent[0]?.init?.body as string)).toEqual({ prompt: "calm piano", music_length_ms: 12340, model_id: "music_v1", force_instrumental: true });
  });

  it("sends the cut with its description and tags to Video to Music", async () => {
    const { sent, fetch } = fakeFetch(() => new Response("music"));
    await createElevenLabsMusicProvider({ apiKey: "key", fetch }).scoreVideo({ video: audio, description: "warm", tags: ["upbeat", "acoustic"] });
    expect(sent[0]?.url).toBe("https://api.elevenlabs.io/v1/music/video-to-music?output_format=mp3_44100_128");
    expect(form(sent[0]).getAll("tags")).toEqual(["upbeat", "acoustic"]);
    expect(form(sent[0]).get("description")).toBe("warm");
  });

  it("fails without a key, before any request", async () => {
    const { sent, fetch } = fakeFetch(() => new Response("never"));
    const { stt } = createElevenLabsFootageProviders({}, fetch);
    expect(await stt.transcribe({ audio, language: "pl" })).toEqual({
      ok: false,
      error: "no ELEVENLABS_API_KEY in the environment.",
      providerFailure: { kind: "refused", status: null, code: "missing_api_key", message: null, requestId: null, isRetryable: false },
    });
    expect(sent).toHaveLength(0);
  });

  it("names the service and the status of a refused call", async () => {
    const { fetch } = fakeFetch(() => new Response("quota exceeded", { status: 401 }));
    expect(await createElevenLabsIsolationProvider({ apiKey: "key", fetch }).isolate({ audio })).toEqual({
      ok: false,
      error: "ElevenLabs voice isolation answered 401: quota exceeded",
      providerFailure: { kind: "refused", status: 401, code: null, message: "quota exceeded", requestId: null, isRetryable: false },
    });
  });

  it("answers a 400 audio_too_short with its code, message, request id and no retry (issue #1141)", async () => {
    const body = JSON.stringify({ detail: { status: "audio_too_short", message: "The audio is too short to isolate." } });
    const { fetch } = fakeFetch(() => new Response(body, { status: 400, headers: { "request-id": "req_abc" } }));
    const result = await createElevenLabsIsolationProvider({ apiKey: "secret-key", fetch }).isolate({ audio });
    expect(result).toEqual({
      ok: false,
      error: `ElevenLabs voice isolation answered 400: ${body}`,
      providerFailure: { kind: "refused", status: 400, code: "audio_too_short", message: "The audio is too short to isolate.", requestId: "req_abc", isRetryable: false },
    });
    expect(JSON.stringify(result)).not.toContain("secret-key");
    expect(JSON.stringify(result)).not.toContain(audio);
  });

  it("answers 503 from speech to text, 429 from music and a failed connection as retryable (issue #1141)", async () => {
    const unavailable = await createElevenLabsSttProvider({ apiKey: "key", fetch: fakeFetch(() => new Response("busy", { status: 503 })).fetch }).transcribe({ audio, language: "pl" });
    expect(!unavailable.ok && unavailable.providerFailure).toEqual({ kind: "unavailable", status: 503, code: null, message: "busy", requestId: null, isRetryable: true });
    const limited = await createElevenLabsMusicProvider({ apiKey: "key", fetch: fakeFetch(() => new Response("{}", { status: 429 })).fetch }).compose({ prompt: "calm", seconds: 10 });
    expect(!limited.ok && limited.providerFailure).toEqual({ kind: "rate_limited", status: 429, code: null, message: null, requestId: null, isRetryable: true });
    const down: typeof globalThis.fetch = () => Promise.reject(new TypeError("fetch failed"));
    const failed = await createElevenLabsIsolationProvider({ apiKey: "key", fetch: down }).isolate({ audio });
    expect(!failed.ok && failed.providerFailure).toEqual({ kind: "connection", status: null, code: null, message: null, requestId: null, isRetryable: true });
  });

  it("asks Sound Effects for a sound of its length on the v3 model, with the prompt influence when given, and keeps the charge", async () => {
    const { sent, fetch } = fakeFetch(() => new Response("whoosh", { headers: { "character-cost": "200" } }));
    const provider = createElevenLabsSoundEffectsProvider({ apiKey: "key", fetch });
    expect([provider.id, provider.model]).toEqual(["elevenlabs", "eleven_text_to_sound_v3"]);
    expect(await provider.generate({ prompt: "a soft air whoosh", seconds: 0.8, promptInfluence: 0.6 })).toEqual({ ok: true, value: { audio: Buffer.from("whoosh"), credits: 200 } });
    expect(sent[0]?.url).toBe("https://api.elevenlabs.io/v1/sound-generation?output_format=mp3_44100_128");
    expect(JSON.parse(sent[0]?.init?.body as string)).toEqual({ text: "a soft air whoosh", duration_seconds: 0.8, model_id: "eleven_text_to_sound_v3", prompt_influence: 0.6 });
    await createElevenLabsSoundEffectsProvider({ apiKey: "key", fetch, soundEffectsModel: "eleven_text_to_sound_v2" }).generate({ prompt: "pop", seconds: 0.2 });
    expect(JSON.parse(sent[1]?.init?.body as string)).toEqual({ text: "pop", duration_seconds: 0.5, model_id: "eleven_text_to_sound_v2" });
  });

  it("names Sound Effects in a refused call and an empty answer", async () => {
    const refused = await createElevenLabsSoundEffectsProvider({ apiKey: "key", fetch: fakeFetch(() => new Response("bad prompt", { status: 422 })).fetch }).generate({ prompt: "x", seconds: 1 });
    expect(!refused.ok && refused.error).toBe("ElevenLabs sound effects answered 422: bad prompt");
    const empty = await createElevenLabsSoundEffectsProvider({ apiKey: "key", fetch: fakeFetch(() => new Response("")).fetch }).generate({ prompt: "x", seconds: 1 });
    expect(!empty.ok && empty.error).toBe("ElevenLabs sound effects: the response has no audio.");
  });

  it("clamps a sound effect's length to 0.5 - 30 s, to the hundredth", () => {
    expect([getSoundEffectSeconds(0.1), getSoundEffectSeconds(1.234), getSoundEffectSeconds(45)]).toEqual([0.5, 1.23, 30]);
  });

  it("clamps the music length to 3 s - 10 min", () => {
    expect([getMusicLengthMs(1), getMusicLengthMs(30.0001), getMusicLengthMs(900)]).toEqual([3000, 30001, 600000]);
  });
});
