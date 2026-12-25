"use client";

import { Pause, Play, RotateCcw, RotateCw } from "lucide-react";
import { useCallback, useEffect, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactEventHandler, type ReactNode, type Ref } from "react";

import { en } from "../messages/en.js";
import { cn } from "../lib/utils.js";
import { Button } from "../ui/button.js";

import { ICON_STROKE_WIDTH } from "./icon-stroke.js";
import { clampVideoSeconds, formatVideoTime, getTimelinePercent, getTimelineSeconds } from "./video-time.js";

/** The texts of the player; `{seconds}`, `{time}`, `{length}` and `{label}` are filled in. Built-in English: `notionMessages.en.videoPlayer`. */
export type VideoPlayerMessages = { readonly [K in keyof typeof en.videoPlayer]: string };

/** The app's wording for the player; each text left out keeps the built-in English one. */
export type VideoPlayerMessagesOverride = Partial<VideoPlayerMessages>;

/** A mark on the timeline: a second of the video and what it is (read by a screen reader, shown on hover). */
export interface VideoPlayerMark {
  readonly id: string;
  readonly seconds: number;
  readonly label: string;
}

export interface VideoPlayerProps {
  readonly src: string;
  readonly poster?: string | null;
  /** What the video is, for a screen reader. */
  readonly label: string;
  /** Marks on the timeline; a tap on one jumps there. */
  readonly marks?: readonly VideoPlayerMark[];
  /** Called after a tap on a mark moved the video to its second. */
  readonly onMarkSelect?: (mark: VideoPlayerMark) => void;
  /** The app's actions, at the end of the controls row (e.g. a button that pins a note to the current second). */
  readonly actions?: ReactNode;
  /** Shown under the video, e.g. the app's message when the file did not load. */
  readonly alert?: ReactNode;
  /** The `<video>` element itself, for the app's own rules (a retry after a failed load, a pause, a seek). */
  readonly videoRef?: Ref<HTMLVideoElement>;
  readonly onError?: ReactEventHandler<HTMLVideoElement>;
  readonly onLoadedData?: ReactEventHandler<HTMLVideoElement>;
  /** Called whenever the shown second changes (playing, a seek, a step). */
  readonly onTimeChange?: (seconds: number) => void;
  /** How far a step back or forward moves, in seconds. Default 1. */
  readonly stepSeconds?: number;
  readonly preload?: "none" | "metadata" | "auto";
  readonly messages?: VideoPlayerMessagesOverride;
  readonly className?: string;
  /** Classes of the `<video>` element (its size and aspect). */
  readonly videoClassName?: string;
}

function fill(text: string, values: Readonly<Record<string, string>>): string {
  return text.replace(/\{(\w+)\}/g, (whole, key: string) => values[key] ?? whole);
}

/** Whether a key press belongs to a field the user types in, so the player leaves it alone. */
function isTextEntry(target: EventTarget): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return target.isContentEditable || target.closest("input, textarea, select") !== null;
}

function isButton(target: EventTarget): boolean {
  return target instanceof HTMLElement && target.closest("button") !== null;
}

function assignRef(ref: Ref<HTMLVideoElement> | undefined, element: HTMLVideoElement | null): void {
  if (typeof ref === "function") ref(element);
  else if (ref !== null && ref !== undefined) ref.current = element;
}

/**
 * A video with the theme's own controls: it plays inline (an iPhone keeps the page around it), a play and pause button,
 * a step back and forward, the time and the length, a timeline to drag or tap, marks above it that jump to their second,
 * and a slot for the app's actions. Space plays and pauses, the arrows step, on a desk. Below `md` every control is a
 * 44 px target; the timeline takes the drag (`touch-action: none`) while the page around it still scrolls.
 */
export function VideoPlayer({
  src,
  poster,
  label,
  marks = [],
  onMarkSelect,
  actions,
  alert,
  videoRef,
  onError,
  onLoadedData,
  onTimeChange,
  stepSeconds = 1,
  preload = "metadata",
  messages: override,
  className,
  videoClassName,
}: VideoPlayerProps) {
  const messages: VideoPlayerMessages = { ...en.videoPlayer, ...override };
  const video = useRef<HTMLVideoElement | null>(null);
  const track = useRef<HTMLDivElement | null>(null);
  const [seconds, setSeconds] = useState(0);
  const [duration, setDuration] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const isDragging = useRef(false);
  const onTimeChangeRef = useRef(onTimeChange);
  useEffect(() => {
    onTimeChangeRef.current = onTimeChange;
  }, [onTimeChange]);

  const show = useCallback((value: number) => {
    setSeconds(value);
    onTimeChangeRef.current?.(value);
  }, []);

  const setVideo = useCallback(
    (element: HTMLVideoElement | null) => {
      video.current = element;
      assignRef(videoRef, element);
      // A server-rendered video can load its metadata before hydration attaches the handlers: read what it knows now.
      if (element !== null && Number.isFinite(element.duration)) setDuration(element.duration);
    },
    [videoRef],
  );

  // While playing, the playhead follows every frame, not only the browser's few `timeupdate` events a second.
  useEffect(() => {
    if (!isPlaying) return undefined;
    let frame = 0;
    const follow = () => {
      const element = video.current;
      if (element !== null && !isDragging.current) show(element.currentTime);
      frame = requestAnimationFrame(follow);
    };
    frame = requestAnimationFrame(follow);
    return () => {
      cancelAnimationFrame(frame);
    };
  }, [isPlaying, show]);

  function seek(value: number): void {
    const element = video.current;
    if (element === null) return;
    const target = clampVideoSeconds(value, element.duration);
    element.currentTime = target;
    // The asked second shows at once: iOS reports the new `currentTime` only after `seeked`.
    show(target);
  }

  function toggle(): void {
    const element = video.current;
    if (element === null) return;
    if (element.paused) {
      // A refused play (no user gesture, a file that did not load) leaves the button on Play.
      Promise.resolve(element.play()).catch(() => undefined);
    } else {
      element.pause();
    }
  }

  function step(direction: -1 | 1): void {
    const element = video.current;
    if (element === null) return;
    seek(element.currentTime + direction * stepSeconds);
  }

  function seekToPointer(event: PointerEvent<HTMLDivElement>): void {
    const element = track.current;
    if (element === null) return;
    const box = element.getBoundingClientRect();
    seek(getTimelineSeconds({ clientX: event.clientX, left: box.left, width: box.width, duration: video.current?.duration ?? 0 }));
  }

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>): void {
    if (isTextEntry(event.target)) return;
    if (event.key === " " && !isButton(event.target)) {
      event.preventDefault();
      toggle();
      return;
    }
    if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
      event.preventDefault();
      step(event.key === "ArrowLeft" ? -1 : 1);
    }
  }

  function onSliderKeyDown(event: KeyboardEvent<HTMLDivElement>): void {
    if (event.key === "Home" || event.key === "End") {
      event.preventDefault();
      event.stopPropagation();
      seek(event.key === "Home" ? 0 : duration);
    }
  }

  const percent = getTimelinePercent(seconds, duration);
  const time = formatVideoTime(seconds);
  const length = formatVideoTime(duration);

  return (
    <div data-slot="video-player" role="group" aria-label={messages.label} className={cn("flex flex-col gap-1", className)} onKeyDown={onKeyDown}>
      <video
        ref={setVideo}
        data-slot="video-player-video"
        playsInline
        preload={preload}
        src={src}
        poster={poster ?? undefined}
        aria-label={label}
        className={cn("bg-muted", videoClassName)}
        onClick={toggle}
        onPlay={() => {
          setIsPlaying(true);
        }}
        onPause={(event) => {
          setIsPlaying(false);
          show(event.currentTarget.currentTime);
        }}
        onEnded={() => {
          setIsPlaying(false);
        }}
        onTimeUpdate={(event) => {
          if (!isDragging.current) show(event.currentTarget.currentTime);
        }}
        onSeeked={(event) => {
          show(event.currentTarget.currentTime);
        }}
        onDurationChange={(event) => {
          setDuration(Number.isFinite(event.currentTarget.duration) ? event.currentTarget.duration : 0);
        }}
        onLoadedData={onLoadedData}
        onError={onError}
      />
      {alert}
      <div data-slot="video-player-controls" className="flex flex-col pr-[env(safe-area-inset-right)] pl-[env(safe-area-inset-left)]">
        {marks.length > 0 ? (
          <div data-slot="video-player-marks" role="group" aria-label={messages.marks} className="relative mx-3 h-touch-target md:h-6">
            {marks.map((mark) => {
              const markTime = formatVideoTime(mark.seconds);
              const markLabel = fill(messages.mark, { label: mark.label, time: markTime });
              return (
                <button
                  key={mark.id}
                  type="button"
                  data-slot="video-player-mark"
                  data-seconds={mark.seconds}
                  aria-label={markLabel}
                  title={markLabel}
                  className="group absolute top-0 flex size-touch-target -translate-x-1/2 items-end justify-center pb-1 outline-none md:size-6"
                  style={{ left: `${String(getTimelinePercent(mark.seconds, duration))}%` }}
                  onClick={() => {
                    seek(mark.seconds);
                    onMarkSelect?.(mark);
                  }}
                >
                  <span className="size-2.5 rounded-full bg-primary ring-2 ring-background group-hover:bg-primary-hover group-focus-visible:ring-ring" />
                </button>
              );
            })}
          </div>
        ) : null}
        <div
          ref={track}
          data-slot="video-player-timeline"
          role="slider"
          tabIndex={0}
          aria-label={messages.timeline}
          aria-valuemin={0}
          aria-valuemax={Math.round(duration * 10) / 10}
          aria-valuenow={Math.round(seconds * 10) / 10}
          aria-valuetext={fill(messages.time, { time, length })}
          className="group relative mx-3 flex h-touch-target cursor-pointer touch-none items-center rounded-md outline-none focus-visible:ring-2 focus-visible:ring-ring md:h-6"
          onKeyDown={onSliderKeyDown}
          onPointerDown={(event) => {
            isDragging.current = true;
            event.currentTarget.setPointerCapture(event.pointerId);
            seekToPointer(event);
          }}
          onPointerMove={(event) => {
            if (isDragging.current) seekToPointer(event);
          }}
          onPointerUp={(event) => {
            isDragging.current = false;
            event.currentTarget.releasePointerCapture(event.pointerId);
          }}
          onPointerCancel={() => {
            isDragging.current = false;
          }}
        >
          <div className="relative h-1 w-full rounded-full bg-accent-strong">
            <div data-slot="video-player-progress" className="absolute inset-y-0 left-0 rounded-full bg-primary" style={{ width: `${String(percent)}%` }} />
            <div className="absolute top-1/2 size-3 -translate-x-1/2 -translate-y-1/2 rounded-full bg-primary ring-2 ring-background" style={{ left: `${String(percent)}%` }} />
          </div>
        </div>
        <div className="flex items-center gap-1 pb-[env(safe-area-inset-bottom)]">
          <Button
            type="button"
            variant="ghost"
            size="icon-touch-compact"
            data-slot="video-player-back"
            aria-label={fill(messages.back, { seconds: String(stepSeconds) })}
            onClick={() => {
              step(-1);
            }}
          >
            <RotateCcw strokeWidth={ICON_STROKE_WIDTH} />
          </Button>
          <Button type="button" variant="ghost" size="icon-touch-compact" data-slot="video-player-play" aria-label={isPlaying ? messages.pause : messages.play} onClick={toggle}>
            {isPlaying ? <Pause strokeWidth={ICON_STROKE_WIDTH} /> : <Play strokeWidth={ICON_STROKE_WIDTH} />}
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon-touch-compact"
            data-slot="video-player-forward"
            aria-label={fill(messages.forward, { seconds: String(stepSeconds) })}
            onClick={() => {
              step(1);
            }}
          >
            <RotateCw strokeWidth={ICON_STROKE_WIDTH} />
          </Button>
          <span data-slot="video-player-time" className="text-small whitespace-nowrap text-muted-foreground tabular-nums">
            {time} / {length}
          </span>
          {actions === undefined ? null : (
            <div data-slot="video-player-actions" className="ml-auto flex items-center gap-1">
              {actions}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
