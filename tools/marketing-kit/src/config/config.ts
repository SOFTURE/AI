import { existsSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";

import { getLayoutName } from "../compose/timeline.js";
import type { Device, FilmScript } from "../film.js";
import { DEFAULT_MUSIC_VOLUME, getDefaultFillers, type FootageEndCard, type FootageFilm, type MusicSource } from "../footage/film.js";
import { normalizeKeyTerms } from "../footage/keyterms.js";
import type { LayoutOverride } from "../compose/timeline.js";
import { getMarketingMessages, type MarketingMessages } from "../messages/index.js";
import { DEFAULT_LINK_IN_BIO, PLATFORMS, type Platform } from "../platforms.js";
import type { PlaceholderPace } from "../voice/placeholder.js";
import type { SceneAction } from "./actions-schema.js";
import { resolveBrandColors } from "./brand.js";
import type { BrandColors, ColorTheme } from "./colors.js";
import { expandUnionIssues, formatIssues, type ConfigIssue } from "./issues.js";
import { SFX_EVENTS, marketingSchema, type MarketingJson, type Quality, type SfxEvent } from "./schema.js";

/**
 * `marketing.json`, loaded: validated by the schema, every path absolute (resolved against the
 * config file's folder, never the current directory), brand colours resolved and per-video settings
 * merged with the defaults of `app` and `voice`.
 */

export { DEFAULT_CONFIG_FILE } from "./schema.js";

export interface FontFile {
  path: string;
  /** A weight or a range, as CSS writes it (`400`, `100 900`). */
  weight: string;
  style: "normal" | "italic";
  unicodeRange: string | null;
}

export interface BrandFont {
  family: string;
  fallback: string;
  files: FontFile[];
}

export interface PlatformChannel {
  platform: Platform;
  code: string;
  linkInBio: boolean;
}

export interface VideoPost {
  caption: string;
  /** `social.disclosure` with the persona's name; null or absent when none is configured or the post opts out. */
  disclosure?: string | null;
  hashtags: string[];
  /** The configured platforms in `PLATFORMS` order, with this video's codes. */
  channels: PlatformChannel[];
}

/** A sentence the scene records, with its actions; `index` is its position in `videos[].beats`. */
export interface ActionBeat {
  id: string;
  index: number;
  /** Seconds held after the sentence; null for the Director's default. */
  pad: number | null;
  actions: SceneAction[];
}

/** Where a video's scene comes from: a TS module, or the beats' `actions`. */
export type SceneSource = { kind: "module"; path: string } | { kind: "actions"; beats: ActionBeat[] };

export interface VideoConfig extends FilmScript {
  /** The entry's position in `videos`, for errors about it. */
  index: number;
  /** The recorded page on the already running app, and on the app the CLI starts. */
  url: string;
  ownUrl: string;
  sceneSource: SceneSource;
  /** The post copy, or null when `social.posts` has no entry for this video. */
  post: VideoPost | null;
  /** `videos[].today`: the day the app is recorded as of, or null for the day of the run. */
  today: string | null;
}

/** A footage film from `marketing.json` (`footage[]`), paths absolute, defaults applied. */
export interface FootageConfig extends FootageFilm {
  /** The entry's position in `footage`, for errors about it. */
  index: number;
  /** The project's override of this format's caption box and end card (`marketing.json` `layout`). */
  layout: LayoutOverride;
  /** The post copy, or null when `social.posts` has no entry for this film. */
  post: VideoPost | null;
}

export interface MarketingConfig {
  /** Absolute path of the config file and the folder every path resolves against. */
  file: string;
  root: string;
  brand: {
    name: string;
    /** BCP 47, e.g. `en-US`. */
    locale: string;
    /** The copy of the posts and the film: English with `brand.messages` applied. */
    messages: MarketingMessages;
    timezone: string;
    logo: string | null;
    colors: BrandColors;
    fonts: { heading: BrandFont | null; body: BrandFont | null };
  };
  app: {
    baseUrl: string;
    port: number;
    startCommand: string[];
    colorScheme: ColorTheme;
    hideSelectors: string[];
    screenGuardSelector: string;
  };
  voice: { provider: "elevenlabs"; cacheDir: string; minIntervalSeconds: number; placeholder: PlaceholderPace };
  videos: VideoConfig[];
  footage: FootageConfig[];
  social: { linkTemplate: string } | null;
  screenshots: MarketingJson["screenshots"];
  /** How `shots` signs in for `signedIn` entries; null without a `signIn` block. */
  signIn: NonNullable<MarketingJson["signIn"]> | null;
  ogImages: MarketingJson["ogImages"];
  sfx: Partial<Record<SfxEvent, string>>;
  output: { dir: string; buildDir: string; quality: Quality };
}

export type LoadConfigResult = { ok: true; config: MarketingConfig } | { ok: false; error: string };

function resolveFont(font: MarketingJson["brand"]["fonts"]["body"], at: (relative: string) => string): BrandFont | null {
  if (font === undefined) return null;
  return {
    family: font.family,
    fallback: font.fallback,
    files: font.files.map((file) => ({ path: at(file.path), weight: String(file.weight), style: file.style, unicodeRange: file.unicodeRange ?? null })),
  };
}

function resolveDevice(device: MarketingJson["app"]["device"]): Device {
  const viewport = { width: device.viewport[0], height: device.viewport[1] };
  // The schema refuses `mobile: true` on a desktop; a phone is a mobile browser unless it says otherwise.
  if (device.kind === "desktop") return { kind: "desktop", viewport, scale: device.scale };
  return { kind: "phone", viewport, scale: device.scale, isMobile: device.mobile ?? true };
}

function resolveVideos(data: MarketingJson, at: (relative: string) => string): VideoConfig[] {
  const posts = new Map((data.social?.posts ?? []).map((post) => [post.video, post]));
  return data.videos.map((video, index) => {
    const device = video.device ?? data.app.device;
    const post = posts.get(video.id);
    const platforms = data.social?.platforms ?? {};
    return {
      index,
      id: video.id,
      title: video.title,
      path: video.path,
      format: video.format,
      layout: data.layout?.[getLayoutName(video.format, device.kind)] ?? {},
      device: resolveDevice(device),
      persona: video.persona,
      voice: {
        voiceId: video.voice?.voiceId ?? data.voice.voiceId,
        modelId: video.voice?.model ?? data.voice.model,
        language: data.voice.language,
        tempo: video.voice?.tempo ?? data.voice.tempo,
      },
      beats: video.beats.map((beat) => ({ id: beat.id, text: beat.text, ...(beat.screenGuard === undefined ? {} : { screenGuard: beat.screenGuard }) })),
      hook: video.hook,
      screenGuard: video.screenGuard,
      today: video.today ?? null,
      endCard: video.endCard,
      url: new URL(video.path, data.app.baseUrl).href,
      ownUrl: `http://localhost:${data.app.port}${video.path}`,
      sceneSource:
        video.sceneModule === undefined
          ? {
              kind: "actions",
              // The schema requires actions on every beat after the opening when there is no module.
              beats: video.beats.slice(1).map((beat, offset) => ({ id: beat.id, index: offset + 1, pad: beat.pad ?? null, actions: beat.actions ?? [] })),
            }
          : { kind: "module", path: at(video.sceneModule) },
      post:
        post === undefined
          ? null
          : {
              caption: post.caption,
              disclosure:
                post.disclosure && data.social?.disclosure !== undefined ? data.social.disclosure.replaceAll("{persona}", video.persona.name).trim() : null,
              hashtags: post.hashtags,
              channels: PLATFORMS.flatMap((platform) => {
                const channel = platforms[platform];
                if (channel === undefined) return [];
                return [{ platform, code: post.codes?.[platform] ?? channel.code, linkInBio: channel.linkInBio ?? DEFAULT_LINK_IN_BIO[platform] }];
              }),
            },
    };
  });
}

function resolveMusicSource(music: NonNullable<MarketingJson["footage"][number]["music"]>, at: (relative: string) => string): MusicSource {
  if (music.file !== undefined) return { kind: "file", path: at(music.file) };
  if (music.prompt !== undefined) return { kind: "prompt", prompt: music.prompt };
  // The schema requires exactly one of the three sources.
  const fromVideo = music.fromVideo ?? { description: "", tags: [] };
  return { kind: "video", description: fromVideo.description, tags: fromVideo.tags };
}

/** A footage film's end card with its own logo resolved against the folder of marketing.json; null without a card. */
function resolveFootageEndCard(card: MarketingJson["footage"][number]["endCard"], at: (relative: string) => string): FootageEndCard | null {
  if (card === undefined) return null;
  if (card.layout !== "logo") return card;
  return { ...card, ...(card.logo === undefined ? {} : { logo: at(card.logo) }) };
}

/** The film's key terms, normalized (the schema has checked them); none when absent or empty. */
function resolveKeyTerms(terms: string[] | undefined): { keyTerms?: string[] } {
  const normalized = normalizeKeyTerms(terms ?? []);
  return normalized.ok && normalized.terms.length > 0 ? { keyTerms: normalized.terms } : {};
}

function resolveFootage(data: MarketingJson, at: (relative: string) => string): FootageConfig[] {
  const posts = new Map((data.social?.posts ?? []).map((post) => [post.video, post]));
  const platforms = data.social?.platforms ?? {};
  return data.footage.map((film, index) => {
    const language = film.language ?? data.voice.language;
    const post = posts.get(film.id);
    return {
      index,
      id: film.id,
      title: film.title,
      format: film.format,
      language,
      layout: data.layout?.[film.format] ?? {},
      clips: film.clips.map((clip) => ({
        id: clip.id,
        source: /^https?:\/\//i.test(clip.source) ? clip.source : at(clip.source),
        role: clip.role,
        fit: clip.fit,
        trim: { start: clip.trim.start, end: clip.trim.end ?? null },
        script: clip.script ?? null,
        ...(clip.tempo === undefined ? {} : { tempo: clip.tempo }),
      })),
      isolateVoice: film.isolateVoice,
      ...resolveKeyTerms(film.keyTerms),
      cut: { fillers: film.fillers ?? getDefaultFillers(language), pauseSeconds: film.pauseSeconds, padSeconds: film.padSeconds, maxSeconds: film.maxSeconds ?? null },
      transitions: film.transitions,
      music:
        film.music === undefined
          ? { source: { kind: "none" }, ...DEFAULT_MUSIC_VOLUME }
          : {
              source: resolveMusicSource(film.music, at),
              volume: film.music.volume,
              duckedVolume: film.music.duckedVolume,
              ...(film.music.attack === undefined ? {} : { attack: film.music.attack }),
              ...(film.music.release === undefined ? {} : { release: film.music.release }),
              ...(film.music.tempo === undefined ? {} : { tempo: film.music.tempo }),
              ...(film.music.pitch === undefined ? {} : { pitch: film.music.pitch }),
            },
      captions: film.captions,
      captionStyle: film.captionStyle,
      ...(film.captionRibbonTilt === undefined ? {} : { captionRibbonTilt: film.captionRibbonTilt }),
      ...(film.captionHighlightStyle === "text" ? {} : { captionHighlightStyle: film.captionHighlightStyle }),
      ...(film.captionEntrance === undefined ? {} : { captionEntrance: film.captionEntrance }),
      ...(film.captionPreset === undefined ? {} : { captionPreset: film.captionPreset }),
      ...(film.overlayMinSpacing === undefined ? {} : { overlayMinSpacing: film.overlayMinSpacing }),
      ...(film.overlaySpacingByKind === undefined ? {} : { overlaySpacingByKind: film.overlaySpacingByKind }),
      ...(film.overlayVoiceSentences === undefined ? {} : { overlayVoiceSentences: film.overlayVoiceSentences }),
      ...(film.captionMaxLines === undefined ? {} : { captionMaxLines: film.captionMaxLines }),
      ...(film.captionKeepWithNext === undefined ? {} : { captionKeepWithNext: film.captionKeepWithNext }),
      ...(film.captionMaxWords === undefined ? {} : { captionMaxWords: film.captionMaxWords }),
      ...(film.captionMinWords === undefined ? {} : { captionMinWords: film.captionMinWords }),
      ...(film.captionMaxCharacters === undefined ? {} : { captionMaxCharacters: film.captionMaxCharacters }),
      ...(film.captionBreakOnSentence === undefined ? {} : { captionBreakOnSentence: film.captionBreakOnSentence }),
      edit: {
        zoomPercent: film.edit.zoomPercent,
        zoomEaseFrames: film.edit.zoomEaseFrames,
        fadeFrames: film.edit.fadeFrames,
        kenBurnsPercent: film.edit.kenBurnsPercent,
        isEndCardWhoosh: film.edit.endCardWhoosh,
        cutAudioFadeMs: film.edit.cutAudioFadeMs,
        isCutAudioCrossfade: film.edit.cutAudioCrossfade,
      },
      endCard: resolveFootageEndCard(film.endCard, at),
      ...(film.speech.declick === "off" ? {} : { speech: { declick: film.speech.declick } }),
      loudness: film.loudness === false ? null : film.loudness,
      mixLoudness: film.mixLoudness === false ? null : film.mixLoudness,
      cover: film.cover === false ? null : film.cover,
      post:
        post === undefined
          ? null
          : {
              caption: post.caption,
              // The disclosure speaks of a persona and an AI voice, which a filmed person is not.
              disclosure: null,
              hashtags: post.hashtags,
              channels: PLATFORMS.flatMap((platform) => {
                const channel = platforms[platform];
                if (channel === undefined) return [];
                return [{ platform, code: post.codes?.[platform] ?? channel.code, linkInBio: channel.linkInBio ?? DEFAULT_LINK_IN_BIO[platform] }];
              }),
            },
    };
  });
}

/** Reads and validates `marketing.json`; every problem comes back at once, by JSON path. */
export function loadMarketingConfig(path: string): LoadConfigResult {
  const file = resolve(path);
  let text: string;
  try {
    text = readFileSync(file, "utf8");
  } catch (error) {
    return { ok: false, error: `Reading the marketing config ${file}: ${(error as NodeJS.ErrnoException).code ?? String(error)}.` };
  }
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch (error) {
    return { ok: false, error: `Reading the marketing config ${file}: not JSON (${error instanceof Error ? error.message : String(error)}).` };
  }
  const parsed = marketingSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, error: formatIssues(file, expandUnionIssues(parsed.error.issues)) };
  const data = parsed.data;
  const root = dirname(file);
  const at = (relative: string) => resolve(root, relative);
  const colors = resolveBrandColors(data.brand, root);
  if (!colors.ok) return { ok: false, error: formatIssues(file, colors.issues) };
  return {
    ok: true,
    config: {
      file,
      root,
      brand: {
        name: data.brand.name,
        locale: data.brand.locale,
        messages: getMarketingMessages(data.brand.messages),
        timezone: data.brand.timezone,
        logo: data.brand.logo === undefined ? null : at(data.brand.logo.svg),
        colors: colors.colors,
        fonts: { heading: resolveFont(data.brand.fonts.heading, at), body: resolveFont(data.brand.fonts.body, at) },
      },
      app: {
        baseUrl: data.app.baseUrl,
        port: data.app.port,
        startCommand: data.app.startCommand.map((part) => part.replaceAll("{port}", String(data.app.port))),
        colorScheme: data.app.colorScheme,
        hideSelectors: data.app.hideSelectors,
        screenGuardSelector: data.app.screenGuardSelector,
      },
      voice: { provider: data.voice.provider, cacheDir: at(data.voice.cacheDir), minIntervalSeconds: data.voice.minIntervalSeconds, placeholder: data.voice.placeholder },
      videos: resolveVideos(data, at),
      footage: resolveFootage(data, at),
      social: data.social === undefined ? null : { linkTemplate: data.social.linkTemplate },
      screenshots: data.screenshots,
      signIn: data.signIn ?? null,
      ogImages: data.ogImages,
      sfx: Object.fromEntries(SFX_EVENTS.flatMap((event) => (data.sfx[event] === undefined ? [] : [[event, at(data.sfx[event])]]))),
      output: { dir: at(data.output.dir), buildDir: at(data.output.buildDir), quality: data.output.quality },
    },
  };
}

/** Finds a video by id; null when the config has none. */
export function findVideo(config: MarketingConfig, id: string): VideoConfig | null {
  return config.videos.find((video) => video.id === id) ?? null;
}

/**
 * Files the pipeline reads, checked before anything slow starts: the scene module (if any) always, and with
 * `isRendering` the logo, the fonts and the sound effects too. Returns the problems by JSON path.
 */
export function findMissingFiles(config: MarketingConfig, video: VideoConfig, isRendering: boolean): ConfigIssue[] {
  const issues: ConfigIssue[] = [];
  const check = (path: PropertyKey[], file: string) => {
    if (!existsSync(file)) issues.push({ path, message: `no file at ${file}` });
  };
  if (video.sceneSource.kind === "module") check(["videos", video.index, "sceneModule"], video.sceneSource.path);
  if (!isRendering) return issues;
  if (config.brand.logo !== null) check(["brand", "logo", "svg"], config.brand.logo);
  for (const kind of ["heading", "body"] as const) {
    config.brand.fonts[kind]?.files.forEach((font, index) => check(["brand", "fonts", kind, "files", index, "path"], font.path));
  }
  for (const event of SFX_EVENTS) {
    const sound = config.sfx[event];
    if (sound !== undefined) check(["sfx", event], sound);
  }
  return issues;
}

/** Finds a footage film by id; null when the config has none. */
export function findFootage(config: MarketingConfig, id: string): FootageConfig | null {
  return config.footage.find((film) => film.id === id) ?? null;
}

/** Files a footage film reads, checked before anything slow starts: local clips and music, and the brand's files when it renders. */
export function findMissingFootageFiles(config: MarketingConfig, film: FootageConfig, isRendering: boolean): ConfigIssue[] {
  const issues: ConfigIssue[] = [];
  const check = (path: PropertyKey[], file: string) => {
    if (!existsSync(file)) issues.push({ path, message: `no file at ${file}` });
  };
  film.clips.forEach((clip, index) => {
    if (!/^https?:\/\//i.test(clip.source)) check(["footage", film.index, "clips", index, "source"], clip.source);
  });
  if (film.music.source.kind === "file") check(["footage", film.index, "music", "file"], film.music.source.path);
  if (!isRendering) return issues;
  if (config.brand.logo !== null) check(["brand", "logo", "svg"], config.brand.logo);
  if (film.endCard?.layout === "logo" && film.endCard.logo !== undefined) check(["footage", film.index, "endCard", "logo"], film.endCard.logo);
  for (const kind of ["heading", "body"] as const) {
    config.brand.fonts[kind]?.files.forEach((font, index) => check(["brand", "fonts", kind, "files", index, "path"], font.path));
  }
  for (const event of SFX_EVENTS) {
    const sound = config.sfx[event];
    if (sound !== undefined) check(["sfx", event], sound);
  }
  return issues;
}

/** Problems found after loading, in the same format as the load errors. */
export function formatConfigIssues(config: MarketingConfig, issues: readonly ConfigIssue[]): string {
  return formatIssues(config.file, issues);
}
