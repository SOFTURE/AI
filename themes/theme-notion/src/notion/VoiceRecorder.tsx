"use client";

import { CircleAlert, CircleCheck, Mic, RotateCw, Send, Square } from "lucide-react";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";

import { en } from "../messages/en.js";
import { cn } from "../lib/utils.js";
import { Button } from "../ui/button.js";
import { Progress } from "../ui/progress.js";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "../ui/select.js";

import { ICON_STROKE_WIDTH } from "./icon-stroke.js";
import { createBrowserVoiceMedia, type VoiceLevelReader, type VoiceRecorderMedia, type VoiceTakeRecorder } from "./voice-media.js";
import {
  buildVoiceConstraints,
  chooseVoiceMicrophone,
  classifyMicrophoneError,
  formatVoiceTime,
  getVoiceFileType,
  listVoiceMicrophones,
  pickVoiceRecordingFormat,
  readRememberedMicrophone,
  rememberMicrophone,
  VOICE_MICROPHONE_STORAGE_KEY,
  type MicrophoneProblem,
  type VoiceMicrophone,
  type VoiceRecordingFormat,
} from "./voice-recording.js";

/** The texts of the recorder; `{seconds}`, `{time}`, `{number}` and `{percent}` are filled in. Built-in English: `notionMessages.en.voiceRecorder`. */
export type VoiceRecorderMessages = { readonly [K in keyof typeof en.voiceRecorder]: string };

/** The app's wording for the recorder; each text left out keeps the built-in English one. */
export type VoiceRecorderMessagesOverride = Partial<VoiceRecorderMessages>;

/** One recorded take, as the app sends it. */
export interface VoiceTake {
  readonly blob: Blob;
  /** The type it was recorded in, with its codecs (`audio/mp4;codecs=alac`). */
  readonly mimeType: string;
  /** The container's type, the one a file of it carries (`audio/mp4`). */
  readonly fileType: string;
  readonly extension: VoiceRecordingFormat["extension"];
  readonly seconds: number;
}

/** How the app's send ended: `error` is the sentence shown, with a button to send the same take again. */
export type VoiceSendResult = { readonly ok: true } | { readonly ok: false; readonly error: string };

export interface VoiceSendOptions {
  /** Aborted when the take is dropped (a retake, the recorder unmounted). */
  readonly signal: AbortSignal;
  /** 0–100 while the take is sent. */
  readonly onProgress: (percent: number) => void;
}

type Phase =
  | { readonly name: "idle" }
  | { readonly name: "opening" }
  | { readonly name: "countdown"; readonly left: number }
  | { readonly name: "recording"; readonly seconds: number }
  | { readonly name: "stopping" }
  | { readonly name: "recorded" }
  | { readonly name: "sending"; readonly percent: number }
  | { readonly name: "sent" }
  | { readonly name: "send_failed"; readonly error: string }
  | { readonly name: "problem"; readonly problem: MicrophoneProblem | "unsupported" | "empty" };

/** How often the level and the clock are read, in milliseconds. */
const TICK_MS = 100;

export interface VoiceRecorderProps {
  /** Sends a take (e.g. in chunks to the app's storage); a failed send can be retried with the same take. */
  readonly onSend: (take: VoiceTake, options: VoiceSendOptions) => Promise<VoiceSendResult>;
  /** What is read, shown large above the controls (a prompter); the app changes it between takes. */
  readonly prompt?: ReactNode;
  /** Seconds counted down before the take starts; 0 starts at once. Default 3. */
  readonly countdownSeconds?: number;
  /** Where the chosen microphone is remembered. */
  readonly storageKey?: string;
  readonly disabled?: boolean;
  readonly messages?: VoiceRecorderMessagesOverride;
  /** The browser's parts; a test hands fakes. */
  readonly media?: VoiceRecorderMedia;
  readonly className?: string;
  /** Called with every take that is sent, after its send succeeded. */
  readonly onSent?: (take: VoiceTake) => void;
}

/**
 * A voice recorder for a page that asks someone to read a text aloud: a microphone picker that remembers the choice, a
 * level meter, a countdown, record and stop, the take to listen to, a retake, and a send the app does (with its
 * progress and a retry after a lost network). The browser's processing is off so the voice is kept as it sounds.
 */
export function VoiceRecorder({
  onSend,
  prompt,
  countdownSeconds = 3,
  storageKey = VOICE_MICROPHONE_STORAGE_KEY,
  disabled = false,
  messages: override,
  media: givenMedia,
  className,
  onSent,
}: VoiceRecorderProps) {
  const messages: VoiceRecorderMessages = { ...en.voiceRecorder, ...override };
  const pickerId = useId();
  const [media] = useState<VoiceRecorderMedia>(() => givenMedia ?? createBrowserVoiceMedia());
  const [phase, setPhase] = useState<Phase>({ name: "idle" });
  const [level, setLevel] = useState(0);
  const [microphones, setMicrophones] = useState<VoiceMicrophone[]>([]);
  const [microphoneId, setMicrophoneId] = useState<string | null>(() => readRememberedMicrophone(media.storage, storageKey));
  const [take, setTake] = useState<VoiceTake | null>(null);
  const [takeUrl, setTakeUrl] = useState<string | null>(null);
  const stream = useRef<MediaStream | null>(null);
  const levelReader = useRef<VoiceLevelReader | null>(null);
  const recorder = useRef<VoiceTakeRecorder | null>(null);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);
  const startedAt = useRef(0);
  const sending = useRef<AbortController | null>(null);

  function stopTimer(): void {
    if (timer.current !== null) clearInterval(timer.current);
    timer.current = null;
  }

  function closeMicrophone(): void {
    stopTimer();
    levelReader.current?.close();
    levelReader.current = null;
    stream.current?.getTracks().forEach((track) => track.stop());
    stream.current = null;
    setLevel(0);
  }

  function dropTake(): void {
    sending.current?.abort();
    sending.current = null;
    // The effect on `takeUrl` revokes the old address.
    setTakeUrl(null);
    setTake(null);
  }

  // Everything opened is closed when the recorder leaves the page.
  useEffect(
    () => () => {
      closeMicrophone();
      sending.current?.abort();
    },
    // The refs are read when it unmounts, whatever they hold then.
    [],
  );
  useEffect(() => () => {
    if (takeUrl !== null) media.revokeObjectUrl(takeUrl);
  }, [media, takeUrl]);

  async function loadMicrophones(): Promise<void> {
    try {
      const listed = listVoiceMicrophones(await media.enumerateDevices(), messages.microphoneNumber);
      setMicrophones(listed);
      setMicrophoneId((current) => chooseVoiceMicrophone(listed, current));
    } catch {
      // Without the list the browser's default microphone is used.
      setMicrophones([]);
    }
  }

  function startRecording(format: VoiceRecordingFormat, opened: MediaStream): void {
    const take = media.createRecorder(opened, format.mimeType);
    recorder.current = take;
    take.start();
    startedAt.current = media.now();
    setPhase({ name: "recording", seconds: 0 });
  }

  function tick(format: VoiceRecordingFormat, opened: MediaStream, countdownEndsAt: number): void {
    setLevel(levelReader.current?.read() ?? 0);
    const now = media.now();
    if (recorder.current !== null) {
      setPhase({ name: "recording", seconds: (now - startedAt.current) / 1000 });
      return;
    }
    const left = Math.ceil((countdownEndsAt - now) / 1000);
    if (left > 0) setPhase({ name: "countdown", left });
    else startRecording(format, opened);
  }

  async function record(): Promise<void> {
    dropTake();
    if (!media.isSupported) {
      setPhase({ name: "problem", problem: "unsupported" });
      return;
    }
    const format = pickVoiceRecordingFormat((type) => media.isTypeSupported(type));
    if (format === null) {
      setPhase({ name: "problem", problem: "unsupported" });
      return;
    }
    setPhase({ name: "opening" });
    let opened: MediaStream;
    try {
      opened = await media.getUserMedia({ audio: buildVoiceConstraints(microphoneId), video: false });
    } catch (error) {
      setPhase({ name: "problem", problem: classifyMicrophoneError(error) });
      return;
    }
    stream.current = opened;
    levelReader.current = media.createLevelReader(opened);
    recorder.current = null;
    // The labels are hidden until the microphone is allowed: list them now.
    void loadMicrophones();
    const countdownEndsAt = media.now() + Math.max(0, countdownSeconds) * 1000;
    if (countdownSeconds <= 0) startRecording(format, opened);
    else setPhase({ name: "countdown", left: countdownSeconds });
    timer.current = setInterval(() => tick(format, opened, countdownEndsAt), TICK_MS);
  }

  function cancel(): void {
    recorder.current = null;
    closeMicrophone();
    setPhase({ name: "idle" });
  }

  async function stop(): Promise<void> {
    const current = recorder.current;
    if (current === null) return;
    recorder.current = null;
    stopTimer();
    setPhase({ name: "stopping" });
    const seconds = (media.now() - startedAt.current) / 1000;
    const blob = await current.stop();
    closeMicrophone();
    if (blob.size === 0) {
      setPhase({ name: "problem", problem: "empty" });
      return;
    }
    const mimeType = blob.type === "" ? "audio/webm" : blob.type;
    const recorded: VoiceTake = { blob, mimeType, fileType: getVoiceFileType(mimeType), extension: mimeType.startsWith("audio/mp4") ? "m4a" : "webm", seconds };
    setTake(recorded);
    setTakeUrl(media.createObjectUrl(blob));
    setPhase({ name: "recorded" });
  }

  async function send(): Promise<void> {
    // The send button shows only with a take.
    const current = take as VoiceTake;
    const controller = new AbortController();
    sending.current = controller;
    setPhase({ name: "sending", percent: 0 });
    let result: VoiceSendResult;
    try {
      result = await onSend(current, { signal: controller.signal, onProgress: (percent) => setPhase({ name: "sending", percent: Math.min(100, Math.max(0, percent)) }) });
    } catch {
      result = { ok: false, error: messages.sendFailed };
    }
    // The recorder left the page, or the take was dropped, while it was sent.
    if (controller.signal.aborted) return;
    sending.current = null;
    if (result.ok) {
      setPhase({ name: "sent" });
      onSent?.(current);
    } else {
      setPhase({ name: "send_failed", error: result.error });
    }
  }

  function chooseMicrophone(deviceId: string): void {
    setMicrophoneId(deviceId);
    rememberMicrophone(media.storage, storageKey, deviceId);
  }

  const isLive = phase.name === "countdown" || phase.name === "recording" || phase.name === "opening" || phase.name === "stopping";
  const status = describePhase(phase, take, messages);

  return (
    <section aria-label={messages.label} className={cn("flex flex-col gap-4", className)} data-slot="voice-recorder" data-phase={phase.name}>
      {prompt === undefined ? null : (
        <div className="text-heading-3 leading-snug font-semibold break-words" data-slot="voice-recorder-prompt">
          {prompt}
        </div>
      )}
      {microphones.length > 1 ? (
        <div className="flex flex-col gap-1.5">
          <label htmlFor={pickerId} className="text-small text-muted-foreground">
            {messages.microphone}
          </label>
          <Select value={microphoneId ?? ""} onValueChange={chooseMicrophone} disabled={isLive || disabled}>
            <SelectTrigger id={pickerId} size="touch" className="w-full md:w-80">
              <SelectValue placeholder={messages.defaultMicrophone} />
            </SelectTrigger>
            <SelectContent>
              {microphones.map((microphone) => (
                <SelectItem key={microphone.id} value={microphone.id}>
                  {microphone.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      ) : null}
      {isLive ? (
        <div className="flex flex-col gap-1.5">
          <span className="text-small text-muted-foreground" id={`${pickerId}-level`}>
            {messages.level}
          </span>
          <Progress
            value={Math.round(level * 100)}
            role="meter"
            aria-labelledby={`${pickerId}-level`}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.round(level * 100)}
            data-slot="voice-recorder-level"
          />
        </div>
      ) : null}
      <p
        role={phase.name === "problem" || phase.name === "send_failed" ? "alert" : "status"}
        className={cn("flex items-center gap-2", phase.name === "problem" || phase.name === "send_failed" ? "text-destructive" : "text-muted-foreground")}
        data-slot="voice-recorder-status"
      >
        {phase.name === "problem" || phase.name === "send_failed" ? <CircleAlert aria-hidden strokeWidth={ICON_STROKE_WIDTH} className="size-4 flex-none" /> : null}
        {phase.name === "sent" ? <CircleCheck aria-hidden strokeWidth={ICON_STROKE_WIDTH} className="size-4 flex-none text-green" /> : null}
        <span className={phase.name === "countdown" ? "text-heading-3 font-semibold text-foreground tabular-nums" : "tabular-nums"}>{status}</span>
      </p>
      {phase.name === "sending" ? <Progress value={phase.percent} aria-label={messages.sending} data-slot="voice-recorder-progress" /> : null}
      {takeUrl === null ? null : (
        // A take is the person's own voice, played back to them: there is nothing to caption.
        <audio controls src={takeUrl} aria-label={messages.listen} className="w-full" data-slot="voice-recorder-take" />
      )}
      <div className="flex flex-wrap gap-2" data-slot="voice-recorder-actions">
        {renderActions()}
      </div>
    </section>
  );

  function renderActions(): ReactNode {
    switch (phase.name) {
      case "opening":
      case "stopping":
        return null;
      case "countdown":
        return (
          <Button type="button" variant="outline" size="touch" onClick={cancel}>
            {messages.cancel}
          </Button>
        );
      case "recording":
        return (
          <Button type="button" variant="destructive" size="touch" onClick={() => void stop()}>
            <Square aria-hidden strokeWidth={ICON_STROKE_WIDTH} />
            {messages.stop}
          </Button>
        );
      case "recorded":
      case "send_failed":
        return (
          <>
            <Button type="button" size="touch" onClick={() => void send()} disabled={disabled}>
              {phase.name === "send_failed" ? <RotateCw aria-hidden strokeWidth={ICON_STROKE_WIDTH} /> : <Send aria-hidden strokeWidth={ICON_STROKE_WIDTH} />}
              {phase.name === "send_failed" ? messages.sendAgain : messages.send}
            </Button>
            <Button type="button" variant="outline" size="touch" onClick={() => void record()} disabled={disabled}>
              <Mic aria-hidden strokeWidth={ICON_STROKE_WIDTH} />
              {messages.retake}
            </Button>
          </>
        );
      case "sending":
        return null;
      case "sent":
        return (
          <Button type="button" variant="outline" size="touch" onClick={() => void record()} disabled={disabled}>
            <Mic aria-hidden strokeWidth={ICON_STROKE_WIDTH} />
            {messages.another}
          </Button>
        );
      case "idle":
      case "problem":
        return (
          <Button type="button" size="touch" onClick={() => void record()} disabled={disabled}>
            <Mic aria-hidden strokeWidth={ICON_STROKE_WIDTH} />
            {phase.name === "problem" ? messages.tryAgain : messages.record}
          </Button>
        );
    }
  }
}

/** The status line under the controls. */
function describePhase(phase: Phase, take: VoiceTake | null, messages: VoiceRecorderMessages): string {
  switch (phase.name) {
    case "idle":
      return messages.ready;
    case "opening":
      return messages.opening;
    case "countdown":
      return messages.countdown.replace("{seconds}", String(phase.left));
    case "recording":
      return messages.recording.replace("{time}", formatVoiceTime(phase.seconds));
    case "stopping":
      return messages.stopping;
    case "recorded":
    case "send_failed":
      if (phase.name === "send_failed") return phase.error;
      return messages.recorded.replace("{time}", formatVoiceTime(take?.seconds ?? 0));
    case "sending":
      return messages.sendingProgress.replace("{percent}", String(Math.round(phase.percent)));
    case "sent":
      return messages.sent;
    case "problem":
      return messages[phase.problem];
  }
}
