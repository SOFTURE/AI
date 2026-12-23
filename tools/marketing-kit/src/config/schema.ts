import { z } from "zod";

import {
  DEVICE_KINDS,
  LAYOUTS,
  LAYOUT_NAMES,
  MIN_DESKTOP_WIDTH,
  TRANSITIONS,
  VIDEO_FORMATS,
  fitsFrame,
  isDesktopViewport,
  resolveLayout,
  type LayoutName,
} from "../compose/timeline.js";
import { bigNumberDataSchema, carouselDataSchema, headlineChartDataSchema, headlineCtaDataSchema } from "../og/templates/schemas.js";
import { CHANNEL_CODE_MAX_LENGTH, CHANNEL_CODE_PATTERN, DEFAULT_LINK_IN_BIO, PLATFORMS } from "../platforms.js";
import { DECLICK_LEVELS } from "../footage/declick.js";
import { OVERLAY_KINDS } from "../footage/overlay-schema.js";
import { CAPTION_ENTRANCES, CAPTION_HIGHLIGHT_STYLES, CAPTION_PRESETS, CAPTION_RIBBON_MAX_TILT, CAPTION_RIBBON_TILT, CAPTION_STYLES, CLIP_FITS, CLIP_ROLES, CUT_TRANSITIONS, JUMP_TRANSITIONS, MAX_CLIP_TEMPO, MIN_CLIP_TEMPO, SOUND_PITCHES } from "../footage/film.js";
import { normalizeKeyTerms } from "../footage/keyterms.js";
import { ELEVENLABS_DEFAULT_MODEL } from "../voice/voiceover.js";
import { actionSchema, type SceneAction } from "./actions-schema.js";
import { COLOR_ROLES, COLOR_THEMES, OPTIONAL_COLOR_ROLES, isHexColor, type ColorRole, type OptionalColorRole } from "./colors.js";
import { DAY_PATTERN, isCalendarDay } from "./day.js";
import { getOgImageNames } from "./og-image-names.js";
import { findMalformedPlaceholder, findPlaceholders } from "./placeholders.js";
import { getScreenshotNames } from "./screenshot-names.js";
import { cropSchema, shotStepSchema } from "./shot-steps.js";

/**
 * `marketing.json`: everything product-specific about a project's marketing material. One zod schema
 * is the contract; `schema/marketing.schema.json` is generated from it (`npm run schema`). Paths are
 * relative to the folder of the config file. Refinements that span fields name the path they check,
 * so every error points at the key to fix. Every key carries a `.describe()`: the text an editor shows
 * for it in marketing.json (tests/schema.test.ts refuses a key without one).
 */

export const DEFAULT_CONFIG_FILE = "marketing.json";

export const QUALITIES = ["draft", "standard", "high"] as const;

export type Quality = (typeof QUALITIES)[number];

export const SFX_EVENTS = ["tap", "key", "whoosh", "sparkle", "pop"] as const;

export type SfxEvent = (typeof SFX_EVENTS)[number];

/** A film's or a clip's id: lowercase words of letters and digits joined by hyphens; it names files and folders. */
export const ID_PATTERN = /^[a-z0-9]+(-[a-z0-9]+)*$/;
export const ID_RULE = "must be lowercase letters, digits and hyphens, e.g. calculator-tour";
const TOKEN_NAME_PATTERN = /^[a-z0-9]+(-[a-z0-9]+)*$/;
/** No braces, semicolons, angle brackets, backslashes or comment openers: the selector lands inside a <style>. */
const SELECTOR_PATTERN = /^(?!.*\/\*)[^{};<>\\]+$/;
const FONT_FILE_PATTERN = /\.(?:woff2|woff|ttf|otf)$/i;
const FONT_FAMILY_PATTERN = /^[A-Za-z0-9][A-Za-z0-9 _-]*$/;
const FONT_WEIGHT_RANGE_PATTERN = /^\d{1,4}( \d{1,4})?$/;
const UNICODE_RANGE_PATTERN = /^U\+[0-9A-Fa-f?]{1,6}(-[0-9A-Fa-f]{1,6})?(, ?U\+[0-9A-Fa-f?]{1,6}(-[0-9A-Fa-f]{1,6})?)*$/;
const LOCALE_PATTERN = /^[a-z]{2,3}(-[A-Za-z0-9]{2,8})*$/;
const LANGUAGE_PATTERN = /^[a-z]{2,3}$/;

const nonEmpty = z.string().min(1);
const nonBlank = z.string().refine((value) => value.trim().length > 0, "must not be blank");
const relativePath = z.string().min(1).describe("A path relative to the folder of marketing.json.");
const id = z.string().regex(ID_PATTERN, ID_RULE);
const hexColor = z.string().refine(isHexColor, "must be a hex colour such as #0c0c0d");
const pagePath = z.string().startsWith("/", "must start with /");
const pixels = (max: number) => z.number().int().min(1).max(max);

/** An IANA zone name as written in the tz database (`Europe/London`, `UTC`), not an offset such as `+01:00`. */
const TIMEZONE_PATTERN = /^[A-Za-z][A-Za-z0-9_+-]*(?:\/[A-Za-z0-9_+-]+)*$/;

function isKnownTimezone(zone: string): boolean {
  if (!TIMEZONE_PATTERN.test(zone)) return false;
  try {
    // An unknown zone throws RangeError; `Intl.supportedValuesOf` would miss aliases such as UTC.
    const resolved = new Intl.DateTimeFormat("en", { timeZone: zone }).resolvedOptions().timeZone;
    // Intl accepts any case; the config takes the tz database spelling only (`europe/london` is refused),
    // the one every consumer, the browser's timezone emulation included, is sure to accept.
    return resolved === zone || resolved.toLowerCase() !== zone.toLowerCase();
  } catch {
    return false;
  }
}

function getWords(sentence: string): string[] {
  return sentence.split(/\s+/).map((word) => word.replace(/[.,?!:;]/g, ""));
}

const channelCode = z
  .string()
  .max(CHANNEL_CODE_MAX_LENGTH, `must be at most ${CHANNEL_CODE_MAX_LENGTH} characters`)
  .regex(CHANNEL_CODE_PATTERN, "must be lowercase words joined by single dashes or underscores, e.g. ig-01");

const fontSchema = z.strictObject({
  family: z.string().regex(FONT_FAMILY_PATTERN, "must be letters, digits, spaces, - and _").describe("The CSS family name the composition declares and uses, e.g. Inter."),
  fallback: z
    .enum(["serif", "sans-serif", "monospace", "system-ui"])
    .default("sans-serif")
    .describe("The generic family used while the files load, or alone when there are no files."),
  files: z
    .array(
      z.strictObject({
        path: relativePath.regex(FONT_FILE_PATTERN, "must be a .woff2, .woff, .ttf or .otf file").describe("The font file (.woff2, .woff, .ttf or .otf), relative to the folder of marketing.json."),
        weight: z
          .union([z.number().int().min(1).max(1000), z.string().regex(FONT_WEIGHT_RANGE_PATTERN, 'must be a weight such as 400 or a range such as "100 900"')])
          .describe('The weight this file draws (400), or a variable font\'s range ("100 900").'),
        style: z.enum(["normal", "italic"]).default("normal").describe("Whether this file is the upright or the italic face."),
        unicodeRange: z
          .string()
          .regex(UNICODE_RANGE_PATTERN, "must be a CSS unicode-range such as U+0000-00FF,U+20AC")
          .optional()
          .describe("The characters this file covers, as a CSS unicode-range (U+0000-00FF,U+20AC); without it, all of them."),
      }),
    )
    .default([])
    .describe("The files of the family: one or more per weight and style, e.g. Fontsource's latin and latin-ext subsets of one weight, each with its unicodeRange. The film picks the file of a character by unicodeRange; OG images try the files in the listed order. None: only the fallback is used."),
});

/** What each colour role paints; the descriptions of `brand.colors` and `brand.tokensFrom.roles`. */
const COLOR_ROLE_DESCRIPTIONS: Record<ColorRole | OptionalColorRole, string> = {
  background: "The frame behind the phone and the vignette; #rrggbb, because the vignette appends an alpha.",
  foreground: "Text on the background: the persona card's name, the end card.",
  muted: "Secondary text: the persona card's tagline, the end card's note.",
  accent: "The touch ring and the end of the avatar's gradient.",
  cta: "The end card's link pill and the start of the avatar's gradient.",
  onCta: "Text on the cta colour.",
  captionBackground: "The caption pill.",
  captionText: "Caption words not spoken yet.",
  captionHighlight: "The word being spoken.",
  captionHighlightBox: 'The box behind the word being spoken, with captionHighlightStyle "box"; optional otherwise.',
  captionHighlightText: 'The text of the word being spoken on its box, with captionHighlightStyle "box"; optional otherwise.',
};

const colorRolesShape = Object.fromEntries(
  [...COLOR_ROLES, ...OPTIONAL_COLOR_ROLES].map((role) => [role, hexColor.optional().describe(`${COLOR_ROLE_DESCRIPTIONS[role]} A hex colour; without it, the colour comes from tokensFrom.`)]),
) as Record<
  ColorRole | OptionalColorRole,
  z.ZodOptional<typeof hexColor>
>;

const tokenName = z.string().regex(TOKEN_NAME_PATTERN, "must be a token name such as accent-fill");

const roleTokensShape = Object.fromEntries(
  [...COLOR_ROLES, ...OPTIONAL_COLOR_ROLES].map((role) => [role, tokenName.optional().describe(`The source token for the ${role} role (${COLOR_ROLE_DESCRIPTIONS[role]}) Default: the role's name in kebab case.`)]),
) as Record<
  ColorRole | OptionalColorRole,
  z.ZodOptional<typeof tokenName>
>;

const messageText = (key: string) => nonEmpty.optional().describe(`src/messages/en.ts ${key}; English when left out.`);

/** The built-in copy (`src/messages/en.ts`), every key optional: the app's own translation or changed English copy. */
const brandMessagesSchema = z
  .strictObject({
    posts: z
      .strictObject({
        title: messageText("posts.title: the heading of posts.md, {title} is the film's title"),
        linkInBio: messageText("posts.linkInBio: the call to action where a caption link is not clickable"),
        bioLink: messageText("posts.bioLink: the bio link line, {link}"),
        postLink: messageText("posts.postLink: the post link line, {link}"),
        platforms: z
          .strictObject({
            instagram: messageText("posts.platforms.instagram"),
            facebook: messageText("posts.platforms.facebook"),
            tiktok: messageText("posts.platforms.tiktok"),
            youtube: messageText("posts.platforms.youtube"),
            linkedin: messageText("posts.platforms.linkedin"),
            x: messageText("posts.platforms.x"),
          })
          .optional()
          .describe("The platform names in posts.md."),
      })
      .optional()
      .describe("The copy of posts.md."),
    film: z.strictObject({ persona: messageText("film.persona: the persona card's first line, {name} and {age}") }).optional().describe("The copy inside the film."),
  })
  .default({})
  .describe("The copy of the posts and the film, every key optional (src/messages/en.ts): the product's own translation, or changed English copy. A key left out reads English.");

const brandSchema = z.strictObject({
  name: nonEmpty.describe("The product's name, shown on the end card."),
  locale: z
    .string()
    .regex(LOCALE_PATTERN, "must be a BCP 47 locale such as en-US")
    .describe("BCP 47 locale (en-US): the recording browser's locale and <html lang>. The copy is English unless brand.messages translates it."),
  messages: brandMessagesSchema,
  timezone: z.string().refine(isKnownTimezone, "must be an IANA timezone such as Europe/London").describe("IANA zone of the recording browser, e.g. Europe/London."),
  logo: z
    .strictObject({ svg: relativePath.endsWith(".svg", "must be an .svg file").describe("The logo as an .svg file, relative to the folder of marketing.json.") })
    .optional()
    .describe("The end card's logo next to the name; without it, the name alone."),
  colors: z.strictObject(colorRolesShape).prefault({}).describe("The colour roles as hex colours; a colour set here wins over tokensFrom."),
  tokensFrom: z
    .strictObject({
      css: relativePath.optional().describe("The app's stylesheet whose custom properties hold the tokens; give this or designJson."),
      designJson: relativePath.optional().describe("An Impeccable design.json (schemaVersion 2) holding the tokens; give this or css."),
      theme: z.enum(COLOR_THEMES).default("dark").describe("Which theme's token values to read."),
      roles: z
        .strictObject(roleTokensShape)
        .prefault({})
        .describe("The source token each role reads; by default the role's own name in kebab case (onCta reads on-cta)."),
    })
    .refine((source) => (source.css === undefined) !== (source.designJson === undefined), "needs exactly one of css and designJson")
    .optional()
    .describe("Where the colours not set in colors come from: the app's stylesheet or an Impeccable design.json."),
  fonts: z
    .strictObject({
      heading: fontSchema.optional().describe("The end card's and the avatar's font; without it, the body font."),
      body: fontSchema.optional().describe("The captions' and the cards' font; without it, the system's sans-serif."),
    })
    .prefault({})
    .describe("The brand fonts the composition loads."),
});

/**
 * The recording device. A phone's viewport must fit the 9:16 phone box; a desktop's must be a landscape browser at
 * least `MIN_DESKTOP_WIDTH` wide, and a desktop is never a mobile browser.
 */
const deviceSchema = z
  .strictObject({
    kind: z
      .enum(DEVICE_KINDS)
      .default("phone")
      .describe("What records the film: a phone (touch, framed as a phone) or a desktop browser (mouse, framed as a browser window, 16:9 films only)."),
    viewport: z
      .tuple([pixels(2000), pixels(4000)])
      .describe(`The recorded screen in CSS pixels, [width, height]; a phone's at most about 2.6 times as tall as wide, a desktop's at least ${MIN_DESKTOP_WIDTH} wide and not taller than wide.`),
    scale: z.number().min(1).max(4).describe("Device pixels per CSS pixel (1-4); a phone needs about 1080 / (640 / width) to stay sharp, a desktop 1.5-2."),
    mobile: z.boolean().optional().describe("Whether a phone's browser behaves as a mobile one (mobile viewport, default true); not allowed on a desktop."),
  })
  .superRefine((device, context) => {
    const viewport = { width: device.viewport[0], height: device.viewport[1] };
    if (device.kind === "phone") {
      if (!fitsFrame(viewport)) context.addIssue({ code: "custom", path: ["viewport"], message: "is too tall for the 9:16 frame (height at most about 2.6 × width)" });
      return;
    }
    if (device.mobile !== undefined) context.addIssue({ code: "custom", path: ["mobile"], message: "is a phone's setting; a desktop browser is never a mobile one, so remove it" });
    if (!isDesktopViewport(viewport)) {
      context.addIssue({ code: "custom", path: ["viewport"], message: `a desktop viewport is at least ${MIN_DESKTOP_WIDTH} px wide and not taller than wide` });
    }
  });

const appSchema = z.strictObject({
  baseUrl: z.url().describe("Where an already running app answers, e.g. http://localhost:3000."),
  port: z.number().int().min(1).max(65535).describe("Port of the app the CLI starts itself when baseUrl does not answer."),
  startCommand: z
    .array(nonEmpty)
    .min(1)
    .describe("The command that starts the app, as arguments (no shell), run in the folder of marketing.json; {port} is replaced by port."),
  colorScheme: z.enum(COLOR_THEMES).default("light").describe("The colour scheme the recording browser prefers."),
  hideSelectors: z
    .array(z.string().regex(SELECTOR_PATTERN, "must be a CSS selector without { } ; < > \\ or /*"))
    .default([])
    .describe("CSS selectors of elements hidden while recording, e.g. a dev overlay or a floating banner."),
  screenGuardSelector: z
    .string()
    .regex(SELECTOR_PATTERN, "must be a CSS selector without { } ; < > \\ or /*")
    .default("body")
    .describe("The element whose text the screen guard reads."),
  device: deviceSchema.describe("The recording device (a phone or a desktop browser); a video can override it."),
});

const tempo = z.number().min(0.8).max(1.3);

const voiceSchema = z.strictObject({
  provider: z.enum(["elevenlabs"]).default("elevenlabs").describe("The text-to-speech service that records the voiceover."),
  voiceId: nonEmpty.describe("The provider's id of the voice; part of the voiceover cache key."),
  model: nonEmpty.default(ELEVENLABS_DEFAULT_MODEL).describe("The provider's speech model; part of the voiceover cache key."),
  language: z
    .string()
    .regex(LANGUAGE_PATTERN, "must be an ISO 639 language code such as en")
    .describe("ISO 639 code the voice speaks (en, pl); part of the voiceover cache key."),
  tempo: tempo.default(1).describe("Speed-up (0.8-1.3) applied at build time, not in the API, so the paid cache stays valid."),
  minIntervalSeconds: z
    .number()
    .min(0)
    .max(3600)
    .default(60)
    .describe("Least seconds between two paid recordings (0-3600, default 60; 0 turns it off), counted from the newest file in cacheDir, so separate runs are spaced too."),
  cacheDir: relativePath.default("marketing/voiceover").describe("The paid voiceover cache (<key>.mp3 and <key>.json), relative to the folder of marketing.json; commit it."),
  placeholder: z
    .strictObject({
      wordsPerSecond: z.number().min(0.5).max(6).default(2.5).describe("Words per second of the placeholder voiceover (0.5-6, default 2.5); match the real voice to rehearse the film's length."),
      sentencePauseSeconds: z.number().min(0).max(3).default(0.5).describe("Silence after every sentence of the placeholder voiceover but the last (0-3 s, default 0.5)."),
    })
    .prefault({})
    .describe("The free placeholder voiceover of --placeholder (a quiet tone, words at a fixed pace), to record and render a film before paying for its voiceover."),
});

type VideoBeat = { id: string; text: string; pad?: number | undefined; actions?: SceneAction[] | undefined; screenGuard?: string[] | undefined };

interface SceneShape {
  beats: VideoBeat[];
  screenGuard: string[];
  hook: { still: string; shots: { mark: string }[]; transition: string };
  sceneModule?: string | undefined;
}

/**
 * A video's scene is either a `sceneModule` or the beats' `actions`, never both. With actions, what
 * the recording would only find out at its end is checked here, by path: the words `until` waits for,
 * the opening still and marks, and the screen guard.
 */
function checkScene(video: SceneShape, context: z.RefinementCtx): void {
  const [opening, ...sceneBeats] = video.beats;
  for (const key of ["actions", "pad", "screenGuard"] as const) {
    if (opening?.[key] !== undefined) {
      context.addIssue({ code: "custom", path: ["beats", 0, key], message: "the opening sentence plays over the still; the scene starts at the second sentence" });
    }
  }
  if (video.sceneModule !== undefined) {
    video.beats.forEach((beat, index) => {
      for (const key of ["actions", "pad"] as const) {
        if (index > 0 && beat[key] !== undefined) {
          context.addIssue({ code: "custom", path: ["beats", index, key], message: "the video has a sceneModule; use one or the other" });
        }
      }
    });
    return;
  }
  const stills = new Set<string>();
  const marks = new Set<string>();
  let hasCheckScreen = false;
  sceneBeats.forEach((beat, offset) => {
    const index = offset + 1;
    if (beat.actions === undefined) {
      context.addIssue({ code: "custom", path: ["beats", index, "actions"], message: "is required when the video has no sceneModule" });
      return;
    }
    const words = getWords(beat.text);
    beat.actions.forEach((action, actionIndex) => {
      if (action.do === "until" && !words.includes(action.word)) {
        context.addIssue({ code: "custom", path: ["beats", index, "actions", actionIndex, "word"], message: `"${action.word}" is not a word of this sentence (${words.join(" ")})` });
      }
      if (action.do === "still") stills.add(action.name);
      if (action.do === "mark") marks.add(action.name);
      if (action.do === "checkScreen") hasCheckScreen = true;
    });
  });
  if (sceneBeats.some((beat) => beat.actions === undefined)) return;
  if (!stills.has(video.hook.still)) context.addIssue({ code: "custom", path: ["hook", "still"], message: `no "still" action saves "${video.hook.still}"` });
  video.hook.shots.forEach((shot, index) => {
    if (!marks.has(shot.mark)) context.addIssue({ code: "custom", path: ["hook", "shots", index, "mark"], message: `no "mark" action saves "${shot.mark}"` });
  });
  // Only the video's list waits for a checkScreen; a sentence's own phrases are checked when it ends.
  if (!hasCheckScreen && video.screenGuard.length > 0) context.addIssue({ code: "custom", path: ["beats"], message: 'needs a "checkScreen" action: the screen guard must run before the film can say what the screen shows' });
}

const videoSchema = z
  .strictObject({
    id: id.describe("The film's id: its folder under output.dir and the name social.posts refer to."),
    title: nonEmpty.describe("The film's title: the heading of its posts.md and the composition's <title>."),
    path: pagePath.describe("The recorded page of the app, e.g. /calculator."),
    format: z
      .enum(VIDEO_FORMATS)
      .default("9:16")
      .describe("The film's aspect ratio: 9:16 (full screen), 1:1 or 16:9 (a framed phone next to the copy, or a browser window with a desktop device)."),
    device: deviceSchema.optional().describe("The recording device for this film; without it, app.device."),
    voice: z
      .strictObject({
        voiceId: nonEmpty.optional().describe("This film's voice; without it, voice.voiceId."),
        model: nonEmpty.optional().describe("This film's speech model; without it, voice.model."),
        tempo: tempo.optional().describe("This film's speed-up (0.8-1.3); without it, voice.tempo."),
      })
      .optional()
      .describe("Voice settings for this film only; each key falls back to voice."),
    persona: z
      .strictObject({
        name: nonEmpty.describe("The persona's name on the persona card."),
        age: z.number().int().min(0).max(150).describe("The persona's age on the persona card."),
        tagline: z.string().describe("One line about the persona under the name."),
      })
      .describe("The person the film is about, on the persona card from the start of the scene until the persona-out cue or the end card."),
    beats: z
      .array(
        z.strictObject({
          id: id.describe("The sentence's id, unique within the film."),
          text: nonBlank.describe("What the voiceover says; also the captions."),
          pad: z.number().min(0).max(5).optional().describe("Seconds held after the voiceover ends the sentence (0-5, default 0.35); only with actions."),
          actions: z
            .array(actionSchema)
            .optional()
            .describe("What happens on screen during the sentence, in order; required on every sentence after the first when the film has no sceneModule."),
          screenGuard: z
            .array(nonBlank)
            .min(1, "a sentence's screen guard needs at least one phrase; leave it out instead")
            .optional()
            .describe(
              "Phrases this sentence says that the screen must show while it is spoken: checked at a checkScreen inside the sentence, or when the sentence ends. Not on the first sentence.",
            ),
        }),
      )
      .min(3, "a film needs at least three sentences: opening, scene, end card")
      .describe("Voiceover sentences in order (at least three): the first plays over the opening frame, the scene records the rest, the last ends with the end card."),
    hook: z
      .strictObject({
        still: nonEmpty.describe("The name of the still action whose frame opens the film."),
        shots: z
          .array(
            z.strictObject({
              mark: nonEmpty.describe("The name of the mark action whose rectangle this shot frames."),
              scale: z.number().min(0.5).max(4).describe("Camera zoom on the mark (0.5-4)."),
              word: nonEmpty.optional().describe("The word of the first sentence on which this shot starts; required on every shot after the first, which starts with the film."),
            }),
          )
          .min(1, "the opening needs at least one shot")
          .describe("Camera moves over the opening frame, at least one."),
        transition: z
          .enum(TRANSITIONS)
          .default("fade")
          .describe("How the opening frame hands over to the scene: fade (a 0.8 s cross-fade), rewind (0.8 s back through the scene in five dissolving frames) or cut."),
      })
      .describe("The opening: the result frame the first sentence plays over."),
    today: z
      .string()
      .regex(DAY_PATTERN, "must be a day as YYYY-MM-DD")
      .refine(isCalendarDay, "is not a day of the calendar")
      .optional()
      .describe(
        "The day the app is recorded as of (YYYY-MM-DD): pin it once the voiceover is paid for, so the numbers it says still match the screen in a later month. --today overrides it; without either, the day of the run.",
      ),
    screenGuard: z
      .array(nonBlank)
      .default([])
      .describe(
        "Phrases the voiceover says that the screen must show at every checkScreen; a missing one stops the recording. May be left out when the sentences carry their own screenGuard.",
      ),
    endCard: z
      .strictObject({
        headline: nonEmpty.describe("The end card's headline."),
        url: nonEmpty.describe("The address shown in the end card's link pill, as written (e.g. example.com)."),
        note: z.string().default("").describe("A small line under the link; empty: none."),
      })
      .describe("The closing card shown during the last sentence."),
    sceneModule: relativePath
      .optional()
      .describe("A TS module exporting scene(director), relative to the folder of marketing.json: what happens on screen, instead of beat actions."),
  })
  .superRefine((video, context) => {
    if (video.screenGuard.length === 0 && !video.beats.some((beat) => beat.screenGuard !== undefined)) {
      context.addIssue({ code: "custom", path: ["screenGuard"], message: "the screen guard needs at least one phrase, here or in a sentence's screenGuard" });
    }
    checkScene(video, context);
    const seen = new Set<string>();
    video.beats.forEach((beat, index) => {
      if (seen.has(beat.id)) context.addIssue({ code: "custom", path: ["beats", index, "id"], message: `"${beat.id}" appears twice` });
      seen.add(beat.id);
    });
    const hookWords = getWords(video.beats[0]?.text ?? "");
    video.hook.shots.forEach((shot, index) => {
      // Only the first shot starts with the film; every later one starts on a word of the opening sentence.
      if (shot.word === undefined && index > 0) {
        context.addIssue({ code: "custom", path: ["hook", "shots", index, "word"], message: "every shot after the first needs the word of the first sentence it starts on" });
      }
      if (shot.word !== undefined && !hookWords.includes(shot.word)) {
        context.addIssue({ code: "custom", path: ["hook", "shots", index, "word"], message: `"${shot.word}" is not a word of the first sentence` });
      }
    });
  });

const endCardSeconds = (fallback: number) =>
  z.number().min(1).max(3).optional().describe(`The card's length in seconds after the cut (1-3). Default ${fallback}.`);

/** A footage film's end card: the full card (`layout` absent or "full") or the short logo card (issue #1173). */
const footageEndCardSchema = z.discriminatedUnion("layout", [
  z.strictObject({
    layout: z.literal("full").optional().describe('"full" (the default): the brand row, headline, link pill and note.'),
    headline: nonEmpty.describe("The end card's headline."),
    url: nonEmpty.describe("The address shown in the end card's link pill, as written (e.g. example.com)."),
    note: z.string().default("").describe("A small line under the link; empty: none."),
    seconds: endCardSeconds(3),
  }),
  z.strictObject({
    layout: z.literal("logo").describe('"logo": a short brand card, the logo and one line on the brand background, the music fading out under it.'),
    line: z.string().max(80).default("").describe('One short line under the logo, e.g. "Follow for more"; empty: the logo alone.'),
    logo: relativePath
      .regex(/\.(svg|png)$/i, "must be an .svg or a .png file")
      .optional()
      .describe("The card's logo, an .svg or a .png with alpha, relative to the folder of marketing.json; without it brand.logo, or the brand name."),
    seconds: endCardSeconds(1.5),
    fadeSeconds: z.number().min(0).max(1).optional().describe("How long the card fades in over the last frame, in seconds (0-1). Default 0.2."),
  }),
]);

const clipSource = z
  .string()
  .min(1)
  .describe("The clip: a path relative to the folder of marketing.json, or an https:// URL downloaded once into the build folder.");

const volume = z.number().min(0).max(1);

const footageSchema = z
  .strictObject({
    id: id.describe("The film's id: its folder under output.dir, unique across videos and footage; social.posts may name it."),
    title: nonEmpty.describe("The film's title: the heading of its posts.md and the composition's <title>."),
    format: z.enum(VIDEO_FORMATS).default("9:16").describe("The film's aspect ratio: 9:16 (1080×1920), 1:1 or 16:9; every clip is fitted to it."),
    language: z
      .string()
      .regex(LANGUAGE_PATTERN, "must be an ISO 639 language code such as pl")
      .optional()
      .describe("ISO 639 code the clips speak (pl, en): the transcript's language and the default fillers; without it, voice.language."),
    clips: z
      .array(
        z.strictObject({
          id: id.describe("The clip's id, unique within the film; the EDL names clips by it."),
          source: clipSource,
          role: z.enum(CLIP_ROLES).default("talk").describe("talk: someone speaks, the cut follows the words; broll: pictures without speech, kept whole with a slow zoom."),
          fit: z
            .enum(CLIP_FITS)
            .default("auto")
            .describe("How a clip of another aspect fills the frame: crop (cover, edges cut), blur (the whole picture over a blurred copy) or auto (crop within 15 % of the frame's aspect, else blur)."),
          trim: z
            .strictObject({
              start: z.number().min(0).default(0).describe("Seconds cut from the clip's start."),
              end: z.number().positive().optional().describe("The second the clip ends at; without it, its own end."),
            })
            .prefault({})
            .describe("The part of the clip the film uses."),
          script: nonBlank
            .optional()
            .describe("What the clip says, for --placeholder only: its words spread evenly over the clip as a free stand-in transcript."),
          tempo: z
            .number()
            .min(MIN_CLIP_TEMPO)
            .max(MAX_CLIP_TEMPO)
            .optional()
            .describe("How much faster (above 1) or slower (below 1) the clip plays, its pitch kept: 0.5 to 2, 1 by default. Its words, cut and captions follow the played seconds."),
        }),
      )
      .min(1, "a footage film needs at least one clip")
      .describe("The filmed clips in the film's order."),
    isolateVoice: z.boolean().default(false).describe("Clean the talking clips' voice of background noise (ElevenLabs Voice Isolator, paid with --commit) before transcribing."),
    keyTerms: z
      .array(z.string())
      .superRefine((terms, context) => {
        const normalized = normalizeKeyTerms(terms);
        if (!normalized.ok) for (const message of normalized.errors) context.addIssue({ code: "custom", message });
      })
      .optional()
      .describe(
        "Names and brand words the transcript should spell as given (ElevenLabs Scribe keyterm prompting, billed on top of the transcription): up to 1000 terms of at most 50 characters and 5 words each; trimmed, deduplicated and sorted.",
      ),
    fillers: z
      .array(nonBlank)
      .optional()
      .describe("Filler words cut out of the talking clips, compared without case, punctuation and repeated letters; without it, the language's defaults (pl: yyy, eee, yhm and more; en: um, uh and more)."),
    pauseSeconds: z.number().min(0.1).max(10).default(0.6).describe("A silence between two words longer than this is cut (0.1-10 s, default 0.6)."),
    padSeconds: z.number().min(0).max(1).default(0.12).describe("Seconds kept around every cut (0-1, default 0.12)."),
    maxSeconds: z.number().min(1).max(600).optional().describe("The cut's longest length in seconds; later segments are shortened or dropped."),
    transitions: z
      .strictObject({
        jump: z
          .enum(JUMP_TRANSITIONS)
          .default("cut")
          .describe(
            "A cut inside one talking clip: cut (the default), fade, zoom (a punch-in), whoosh, or auto (zoom when the frames on both sides look alike, fade when the camera moved; measured when the cut is built).",
          ),
        clip: z.enum(CUT_TRANSITIONS).default("cut").describe("A cut from one clip to the next: cut (the default), fade, zoom, whoosh, stutter or a drawn transition (whip, card, paper, zoom_blur, slide, push, glitch, light_leak, spin, match_cut)."),
        autoThreshold: z
          .number()
          .min(0)
          .max(1)
          .optional()
          .describe("With jump auto: the frame difference (0-1) from which a jump cut fades instead of zooming (default 0.08)."),
      })
      .prefault({})
      .describe("Default transitions by kind of cut; each segment of the EDL can name its own."),
    music: z
      .strictObject({
        file: relativePath.optional().describe("A local music file, relative to the folder of marketing.json."),
        prompt: nonBlank.optional().describe("A prompt for ElevenLabs Music (instrumental, paid with --commit, cached)."),
        fromVideo: z
          .strictObject({
            description: z.string().max(4100).default("").describe("What the music should be like (up to 4100 characters)."),
            tags: z.array(nonBlank).max(10).default([]).describe("Style tags such as upbeat or cinematic (up to 10)."),
          })
          .optional()
          .describe("ElevenLabs Video to Music scored to the cut itself (paid with --commit, cached)."),
        volume: volume.default(0.35).describe("The music's volume between sentences (0-1, default 0.35)."),
        duckedVolume: volume.default(0.1).describe("The music's volume under speech (0-1, default 0.1)."),
        attack: z.number().min(0).max(5).optional().describe("Seconds the music takes to go down before speech (0-5, default 0.25)."),
        release: z.number().min(0).max(5).optional().describe("Seconds the music takes to come back up after speech (0-5, default 0.5)."),
        tempo: z
          .number()
          .min(MIN_CLIP_TEMPO)
          .max(MAX_CLIP_TEMPO)
          .optional()
          .describe(`How much faster (above 1) or slower the music plays (${String(MIN_CLIP_TEMPO)}-${String(MAX_CLIP_TEMPO)}); bought music stays cached as bought. Default 1.`),
        pitch: z.enum(SOUND_PITCHES).optional().describe("keep (default): the pitch stays; follow: it moves with the speed, like a tape."),
      })
      .superRefine((music, context) => {
        const sources = [music.file, music.prompt, music.fromVideo].filter((source) => source !== undefined).length;
        if (sources !== 1) context.addIssue({ code: "custom", path: [], message: "needs exactly one of file, prompt or fromVideo" });
      })
      .optional()
      .describe("Music under the film, ducked while someone speaks; without it, none."),
    captions: z.boolean().default(true).describe("Captions from the transcript (default true)."),
    captionStyle: z
      .enum(CAPTION_STYLES)
      .default("phrase")
      .describe("phrase (the default): 2-6 words of plain text with a soft shadow; highlight: a pill that lights each word as it is said; ribbon: bold capitals, each line on its own flat strip of brand.colors.captionBackground, the block slightly turned (captionRibbonTilt)."),
    captionRibbonTilt: z
      .number()
      .min(-CAPTION_RIBBON_MAX_TILT)
      .max(CAPTION_RIBBON_MAX_TILT)
      .optional()
      .describe(`A ribbon caption's turn in degrees, counter-clockwise positive (-${String(CAPTION_RIBBON_MAX_TILT)} to ${String(CAPTION_RIBBON_MAX_TILT)}); without it, ${String(CAPTION_RIBBON_TILT)}. Ignored by the other styles.`),
    captionHighlightStyle: z
      .enum(CAPTION_HIGHLIGHT_STYLES)
      .default("text")
      .describe('How a highlight caption lights the word being said: text (the default) colours it captionHighlight; box puts it on a rounded box of brand.colors.captionHighlightBox with its text in captionHighlightText (both then required); underline keeps its text and underlines it in captionHighlight.'),
    captionEntrance: z
      .enum(CAPTION_ENTRANCES)
      .optional()
      .describe("How a highlight caption's pill enters in the render: none, fade, or pop (grows from 96 % to 100 % while it fades in, no overshoot), 0.16 s; without it, a short rise while it fades in."),
    overlayMinSpacing: z
      .number()
      .min(0)
      .max(60)
      .optional()
      .describe("The least seconds between the starts of two EDL overlays (the app's budget, e.g. 8); without it, only one overlay at a time."),
    overlaySpacingByKind: z
      .partialRecord(z.enum(OVERLAY_KINDS), z.number().min(0).max(60).describe("Seconds between this kind and its neighbours (0-60)."))
      .optional()
      .describe("A kind's own spacing in place of overlayMinSpacing (e.g. punch_in: 0); two neighbours keep the smaller of their kinds' spacings."),
    overlayVoiceSentences: z
      .array(z.object({ start: z.number().min(0).describe("The sentence's first word's start, in film seconds."), end: z.number().min(0).describe("The sentence's last word's end, in film seconds.") }).refine((span) => span.end > span.start, "a sentence ends after it starts"))
      .optional()
      .describe("A voice laid under changing pictures: its sentences in film seconds (first word's start to last word's end); a text overlay may run across the cuts between shots inside one of them."),
    captionPreset: z
      .enum(CAPTION_PRESETS)
      .optional()
      .describe("Keeps a 9:16 film's captions inside a platform's safe zone: reels, shorts, tiktok or all; without it, layout decides."),
    captionMaxLines: z
      .number()
      .int()
      .min(1)
      .max(4)
      .optional()
      .describe("The most lines a caption card may take (1-4): the render shrinks a longer card's font, to 70 % at most; without it, no limit."),
    captionKeepWithNext: z
      .array(z.string().trim().min(1).max(20))
      .max(100)
      .optional()
      .describe("Words a caption card must not end on (they move to the next card), compared lower-case; a number always keeps with the next word. Without it, the language's default (pl: one-letter words and short prepositions, en: articles); [] keeps numbers only."),
    captionMaxWords: z.number().int().min(1).max(12).optional().describe("The words a caption card aims at (1-12, a brand's words per caption); without it, 4 for highlight and 6 for phrase captions."),
    captionMinWords: z
      .number()
      .int()
      .min(1)
      .max(4)
      .optional()
      .describe("The fewest words a caption card shows (1-4; 2 means never a one-word card): a short card joins the one before it or takes words from it; without it, cards stay as cut."),
    captionMaxCharacters: z
      .number()
      .int()
      .min(8)
      .max(200)
      .optional()
      .describe("The most characters a short card's join may make (8-200, what fits the caption's width); without it, no limit."),
    captionBreakOnSentence: z
      .boolean()
      .optional()
      .describe("Whether every sentence starts a new caption card (a word ending in . ? ! … or a new transcript sentence id): no card holds two sentences; without it, off."),
    edit: z
      .strictObject({
        zoomPercent: z.number().min(105).max(112).default(108).describe("How far a zoom cut punches in (105-112 %, default 108)."),
        zoomEaseFrames: z
          .number()
          .int()
          .min(0)
          .max(15)
          .default(0)
          .describe("Frames at 30 fps a zoom cut eases into its scale over (0-15, default 0: a step; 3-5 reads as a smooth punch-in)."),
        fadeFrames: z.number().int().min(1).max(30).default(10).describe("A fade cut's length in frames at 30 fps (1-30, default 10)."),
        kenBurnsPercent: z.number().min(0).max(5).default(0).describe("How far b-roll zooms over its length (0-5 %, default 0: still)."),
        endCardWhoosh: z.boolean().default(false).describe("Play the whoosh and pop as the end card comes in (default false)."),
        cutAudioFadeMs: z.number().int().min(10).max(100).default(20).describe("The speech track's fade at every cut in milliseconds (10-100, default 20)."),
        cutAudioCrossfade: z
          .boolean()
          .default(false)
          .describe("Cross-fade the sound of the two sides of every cut over cutAudioFadeMs, centred on the cut, instead of a short dip to silence (default false)."),
      })
      .prefault({})
      .describe("The cut's look; the defaults read as an ordinary phone video."),
    endCard: footageEndCardSchema
      .optional()
      .describe('The closing card after the last segment ("full", the default, or the short "logo" card); without it, the film ends with its last segment.'),
    speech: z
      .strictObject({
        declick: z
          .enum(DECLICK_LEVELS)
          .default("off")
          .describe(
            "Mouth clicks and lip smacks in the pauses, repaired before the loudness pass: each single impulse in a pause is replaced by AR interpolation with a 3 ms crossfade, nothing within 80 ms of a word is touched and no gain changes; gentle detects strong impulses only, strong is more sensitive; repair uses the shared mouth-click rules (impulses of 1 to 25 ms, word bounds measured on the sound plus 80 ms, nothing above -45 dBFS, only pauses of 150 ms or more after the guard, at most 25 ms per repair, 3 a second and 1 % of the track, the rest counted as skipped); off (the default) leaves the speech track as cut.",
          ),
      })
      .prefault({})
      .describe("The speech track's cleanup before its loudness normalization."),
    loudness: z
      .union([
        z.literal(false),
        z.strictObject({
          target: z.number().min(-40).max(-5).default(-14).describe("Integrated loudness in LUFS (-40 to -5, default -14)."),
          truePeak: z.number().min(-9).max(0).default(-1).describe("The highest true peak in dBTP (-9 to 0, default -1)."),
        }),
      ])
      .default({ target: -14, truePeak: -1 })
      .describe("The speech track's loudness, measured and normalized in two passes before the music goes under it; false leaves it as filmed. Default -14 LUFS, -1 dBTP."),
    mixLoudness: z
      .union([
        z.literal(false),
        z.strictObject({
          target: z.number().min(-40).max(-5).default(-14).describe("Integrated loudness in LUFS (-40 to -5, default -14)."),
          truePeak: z.number().min(-9).max(0).default(-1).describe("The highest true peak in dBTP (-9 to 0, default -1)."),
          tolerance: z.number().min(0.2).max(3).optional().describe("How far from target the mix may land, in LU (0.2 to 3, default 1)."),
          keep: z
            .enum(["loudness", "speech"])
            .optional()
            .describe('"loudness" (default): one gain brings the mix to target; "speech": no gain while the mix measures inside target ± tolerance, so the speech keeps its level whatever the music volume.'),
          attempts: z.number().int().min(1).max(6).optional().describe("How many times the mix is encoded and measured before the film fails (1 to 6, default 4); most mixes need one."),
          warnTolerance: z
            .number()
            .min(0.2)
            .max(3)
            .optional()
            .describe(
              "A near-miss band in LU (0.2 to 3, at least tolerance): a mix outside target ± tolerance but inside target ± warnTolerance, under the true peak limit, finishes with a warning instead of failing.",
            ),
          audioBitrateKbps: z
            .number()
            .int()
            .min(192)
            .max(512)
            .optional()
            .describe("The finished sound's AAC bitrate in kbps (192 to 512, default 192): the film's only lossy audio encode."),
        })
          .refine((mix) => mix.warnTolerance === undefined || mix.warnTolerance >= (mix.tolerance ?? 1), { path: ["warnTolerance"], message: "must be at least tolerance (default 1)" }),
      ])
      .default({ target: -14, truePeak: -1 })
      .describe(
        "The finished film's mix (speech, music and sound effects), mixed and measured before the frames are rendered, brought to the target by one gain at a fixed true peak ceiling and held under it by a limiter; false leaves the mix as rendered. Default -14 LUFS, -1 dBTP.",
      ),
    cover: z
      .union([
        z.literal(false),
        z.strictObject({
          at: z.number().min(0).optional().describe("The second of the film the cover is taken at; without it, the middle of the first talking segment."),
        }),
      ])
      .default({})
      .describe("The cover JPG written next to the film (its name with .jpg); false writes none."),
  })
  .superRefine((film, context) => {
    const seen = new Set<string>();
    film.clips.forEach((clip, index) => {
      if (seen.has(clip.id)) context.addIssue({ code: "custom", path: ["clips", index, "id"], message: `"${clip.id}" appears twice` });
      seen.add(clip.id);
      if (clip.trim.end !== undefined && clip.trim.end <= clip.trim.start) {
        context.addIssue({ code: "custom", path: ["clips", index, "trim", "end"], message: "must be after trim.start" });
      }
      if (/^[a-z]+:\/\//i.test(clip.source) && !/^https?:\/\//i.test(clip.source)) {
        context.addIssue({ code: "custom", path: ["clips", index, "source"], message: "a URL must start with https:// or http://" });
      }
    });
  });

const LINK_IN_BIO_DEFAULTS = PLATFORMS.filter((platform) => DEFAULT_LINK_IN_BIO[platform]).join(", ");

const socialSchema = z.strictObject({
  linkTemplate: z
    .string()
    .refine((template) => template.includes("{code}"), "must contain {code}")
    .refine((template) => URL.canParse(template.replaceAll("{code}", "code")), "must be an absolute URL")
    .describe("The absolute link every post carries, with {code} where the platform's channel code goes."),
  platforms: z
    .partialRecord(
      z.enum(PLATFORMS),
      z
        .strictObject({
          code: channelCode.describe("The channel code the platform's link carries, so a visit from the film is counted (e.g. ig-01)."),
          linkInBio: z
            .boolean()
            .optional()
            .describe(`Whether the caption points to the link in the bio instead of carrying it; default true for ${LINK_IN_BIO_DEFAULTS}.`),
        })
        .describe("The platform's channel code and link placement."),
    )
    .refine((platforms) => Object.keys(platforms).length > 0, "needs at least one platform")
    .describe(`The platforms posts go to, at least one: ${PLATFORMS.join(", ")}.`),
  posts: z
    .array(
      z.strictObject({
        video: id.describe("The id of the film in videos this post is for."),
        caption: z.string().describe("The post's text."),
        hashtags: z.array(z.string()).default([]).describe("Hashtags appended to the caption."),
        disclosure: z.boolean().default(true).describe("Whether social.disclosure follows this post's caption (default true)."),
        codes: z
          .partialRecord(z.enum(PLATFORMS), channelCode.describe("The platform's channel code for this film."))
          .optional()
          .describe("Channel codes for this film only, per platform; each falls back to platforms.<platform>.code."),
      }),
    )
    .default([])
    .describe("Post copy per film; a film without a post gets no posts.md."),
  disclosure: nonBlank
    .optional()
    .describe("A paragraph after every post's caption, e.g. that the persona is an example and the voice is AI-generated; {persona} becomes the film's persona name. A post opts out with disclosure: false."),
});

export const screenshotSchema = z.strictObject({
  id: id.describe("The screenshot's id: the file <output.dir>/screenshots/<id>.png."),
  path: pagePath.describe("The page of the app to capture, e.g. /pricing."),
  width: pixels(8000).describe("The browser viewport's width in CSS pixels."),
  height: pixels(8000).describe("The browser viewport's height in CSS pixels."),
  full: z.boolean().default(false).describe("Capture the whole page, scrolled first so lazy images load, instead of the viewport."),
  expect: nonBlank.describe("A phrase the page must show within 5 s of loading, or the screenshot is refused."),
  motion: z.enum(["reduce", "no-preference"]).default("reduce").describe("The reduced-motion preference of the browser."),
  minBytes: z.number().int().min(0).default(40_000).describe("Smaller files are deleted and refused (a blank or broken page); applies to every file of the entry, whatever its scale."),
  scale: z.number().min(1).max(4).default(1).describe("Device pixels per CSS pixel (1-4): the PNG is width × scale by height × scale pixels, e.g. 2 for a retina store listing."),
  colorSchemes: z
    .array(z.enum(COLOR_THEMES))
    .min(1)
    .refine((schemes) => new Set(schemes).size === schemes.length, "lists a scheme twice")
    .optional()
    .describe('Capture each listed scheme into its own <id>-<scheme>.png, e.g. ["light", "dark"]; without it, one <id>.png in app.colorScheme.'),
  scrollTo: z
    .number()
    .int()
    .min(0)
    .optional()
    .describe('Capture one viewport frame scrolled to this many CSS pixels from the top (e.g. to check scroll-driven motion, with motion: "no-preference"); refused when the page cannot scroll that far. Not with full.'),
  waitMs: z.number().int().min(0).max(60_000).default(0).describe("Milliseconds to wait after the page loaded (and scrolled) before the phrase gate reads it, for animations to settle (0-60000, default 0)."),
  storageState: relativePath
    .optional()
    .describe("A Playwright storage state (cookies and localStorage as JSON), relative to the folder of marketing.json, to capture a signed-in screen. It holds a session: keep it out of git."),
  signedIn: z.boolean().default(false).describe("Capture signed in through the signIn block: shots signs in once per run and keeps the session in memory. Not with storageState."),
  steps: z
    .array(shotStepSchema)
    .default([])
    .describe("Done in order after the page loaded, before any gate reads it, e.g. a click that opens a collapsed section; a failing step refuses the shot."),
  crop: cropSchema
    .optional()
    .describe("Capture one element at a fixed aspect ratio (e.g. 4:3 around a chart) instead of the viewport: as wide as the element, from its top edge (or crop.top's). Not with full or scrollTo."),
  hide: z
    .array(z.string().regex(SELECTOR_PATTERN, "must be a CSS selector without { } ; < > \\ or /*"))
    .default([])
    .describe("CSS selectors hidden in this entry's shots only, on top of app.hideSelectors (a print state: hint buttons, disclosure arrows); the shot is refused when one still shows an element in the frame."),
}).superRefine((entry, context) => {
  if (entry.full && entry.scrollTo !== undefined) {
    context.addIssue({ code: "custom", path: ["scrollTo"], message: "is one viewport frame at a scroll position; a full-page shot has none, so drop full or scrollTo" });
  }
  if (entry.crop !== undefined && entry.full) context.addIssue({ code: "custom", path: ["crop"], message: "frames one element; a full-page shot has no element to frame, so drop full or crop" });
  if (entry.crop?.fill === true && entry.crop.top !== undefined) {
    context.addIssue({ code: "custom", path: ["crop", "fill"], message: "centres the target's content in the frame; crop.top would start the frame inside it, so drop one of them" });
  }
  if (entry.crop !== undefined && entry.scrollTo !== undefined) {
    context.addIssue({ code: "custom", path: ["crop"], message: "places the frame on its element; scrollTo would place it too, so drop one of them" });
  }
  if (entry.signedIn && entry.storageState !== undefined) {
    context.addIssue({ code: "custom", path: ["signedIn"], message: "signs in through signIn; storageState is another session, so drop one of them" });
  }
  checkPlaceholderText(entry.path, ["path"], context);
  checkPlaceholderText(entry.expect, ["expect"], context);
  entry.steps.forEach((step, index) => {
    if (step.do === "fill") checkPlaceholderText(step.value, ["steps", index, "value"], context);
  });
});

/** Refuses `{kind:…}` text that is not `{env:NAME}` or `{data:key}`, so a misspelt placeholder never reaches the page. */
function checkPlaceholderText(text: string, path: (string | number)[], context: z.RefinementCtx): void {
  const malformed = findMalformedPlaceholder(text);
  if (malformed !== null) context.addIssue({ code: "custom", path, message: `${malformed} is not a placeholder: use {env:NAME} or {data:key}` });
}

/** Every text of the sign-in and the screenshots that may hold `{data:key}`, with its path in marketing.json. */
function listPlaceholderTexts(config: { signIn?: SignInConfig | undefined; screenshots: ScreenshotConfig[] }): { text: string; path: (string | number)[] }[] {
  const texts: { text: string; path: (string | number)[] }[] = [];
  const addSteps = (steps: readonly ShotStepConfig[], prefix: (string | number)[]) =>
    steps.forEach((step, index) => {
      if (step.do === "fill") texts.push({ text: step.value, path: [...prefix, "steps", index, "value"] });
    });
  if (config.signIn !== undefined) {
    addSteps(config.signIn.steps, ["signIn"]);
    texts.push({ text: config.signIn.expect, path: ["signIn", "expect"] });
  }
  config.screenshots.forEach((entry, index) => {
    texts.push({ text: entry.path, path: ["screenshots", index, "path"] }, { text: entry.expect, path: ["screenshots", index, "expect"] });
    addSteps(entry.steps, ["screenshots", index]);
  });
  return texts;
}

type ScreenshotConfig = z.output<typeof screenshotSchema>;
type ShotStepConfig = z.output<typeof shotStepSchema>;

export const signInSchema = z
  .strictObject({
    prepare: z
      .array(nonEmpty)
      .min(1)
      .optional()
      .describe(
        "A command (arguments, no shell, run in the folder of marketing.json once the app answers, with MARKETING_BASE_URL set) that creates and seeds the account; its last line of output is a JSON object of strings or numbers, read as {data:key}. Its output is not printed.",
      ),
    path: pagePath.describe("The sign-in page, e.g. /login."),
    steps: z.array(shotStepSchema).min(1, "needs at least one step").describe("What signs in on that page: fill the e-mail and password ({env:NAME} or {data:key}), click the button."),
    expect: nonBlank.describe("A phrase only a signed-in page shows, within 15 s of the last step; without it the sign-in fails and so does every signedIn screenshot."),
  })
  .superRefine((signIn, context) => {
    checkPlaceholderText(signIn.expect, ["expect"], context);
    signIn.steps.forEach((step, index) => {
      if (step.do === "fill") checkPlaceholderText(step.value, ["steps", index, "value"], context);
    });
  });

type SignInConfig = z.output<typeof signInSchema>;

/** Named sizes of `ogImages[].size`: the share card and the three social formats. */
export const OG_SIZE_PRESETS = {
  landscape: [1200, 630],
  portrait: [1080, 1350],
  square: [1080, 1080],
  story: [1080, 1920],
} as const satisfies Record<string, readonly [number, number]>;

type OgSizePreset = keyof typeof OG_SIZE_PRESETS;

/** A preset name or `[width, height]`; the loaded config always holds the pair. */
const ogSize = (preset: OgSizePreset) =>
  z
    .union([z.tuple([pixels(4000), pixels(4000)]), z.enum(Object.keys(OG_SIZE_PRESETS) as [OgSizePreset, ...OgSizePreset[]])])
    .transform((size): [number, number] => (typeof size === "string" ? [...OG_SIZE_PRESETS[size]] : size))
    .default([...OG_SIZE_PRESETS[preset]])
    .describe(
      `The image size: "landscape" (1200×630), "portrait" (1080×1350), "square" (1080×1080), "story" (1080×1920) or [width, height] in pixels; "${preset}" by default.`,
    );

const ogImageId = id.describe("The image's id: the file <output.dir>/og/<id>.png (a carousel writes <id>-1.png, <id>-2.png and so on).");

/** One entry per template; `data` is the template's input, and values the app computes (charts) arrive precomputed. */
const ogImageSchema = z.discriminatedUnion("template", [
  z.strictObject({
    id: ogImageId,
    size: ogSize("landscape"),
    template: z.literal("headline-cta").describe("A headline with an optional eyebrow, call to action and tiles."),
    data: headlineCtaDataSchema.describe("The headline-cta template's input."),
  }),
  z.strictObject({
    id: ogImageId,
    size: ogSize("landscape"),
    template: z.literal("headline-chart").describe("A headline over a chart the app computed, with optional tiles."),
    data: headlineChartDataSchema.describe("The headline-chart template's input."),
  }),
  z.strictObject({
    id: ogImageId,
    size: ogSize("portrait"),
    template: z.literal("big-number").describe("A portrait post whose number fills the frame, with the sentence that explains it, tiles, a call to action and a source line."),
    data: bigNumberDataSchema.describe("The big-number template's input."),
  }),
  z.strictObject({
    id: ogImageId,
    size: ogSize("portrait"),
    template: z.literal("carousel").describe("A numbered run of portrait slides sharing one look; each slide is its own file <id>-<n>.png."),
    data: carouselDataSchema.describe("The carousel template's input."),
  }),
]);

/** When each sound effect plays; the descriptions of the `sfx` keys. */
const SFX_DESCRIPTIONS: Record<SfxEvent, string> = {
  tap: "Played on every tap.",
  key: "Played on every typed key.",
  whoosh: "Played on camera moves that ask for it, into the opening and into the end card.",
  sparkle: "Played on the sparkle cue.",
  pop: "Played when the end card's link pill appears.",
};

const sfxShape = Object.fromEntries(
  SFX_EVENTS.map((event) => [event, relativePath.optional().describe(`${SFX_DESCRIPTIONS[event]} An audio file relative to the folder of marketing.json; without it, silence.`)]),
) as Record<SfxEvent, z.ZodOptional<typeof relativePath>>;

/** The narrowest text column an override may leave between a box's margins, in px. */
const MIN_TEXT_WIDTH = 200;

/**
 * One layout's override: every key optional, bounded by the layout's frame, and described with the layout's
 * default from `LAYOUTS`. The margins are checked on the merged box, so an override of one margin is refused
 * when the table's other margin leaves too little room.
 */
function layoutOverrideSchema(name: LayoutName) {
  const { frame, caption, persona, endCard, window } = LAYOUTS[name];
  const device = window === "phone" ? "phone" : "browser window";
  const x = (text: string, value: number) => z.number().int().min(0).max(frame.width).optional().describe(`${text} Default ${value}.`);
  const y = (text: string, value: number) => z.number().int().min(0).max(frame.height).optional().describe(`${text} Default ${value}.`);
  return z
    .strictObject({
      caption: z
        .strictObject({
          top: y("The caption's top edge, in px from the frame's top.", caption.top),
          bottom: z
            .number()
            .int()
            .min(0)
            .max(frame.height)
            .optional()
            .describe("The caption's bottom edge, in px from the frame's bottom: the box grows upwards from it and top is ignored. Default none."),
          left: x("The caption's left margin, in px from the frame's left edge.", caption.left),
          right: x("The caption's right margin, in px from the frame's right edge.", caption.right),
          fontSize: z.number().int().min(16).max(200).optional().describe(`The caption's font size in px (16-200). Default ${caption.fontSize}.`),
        })
        .optional()
        .describe("The caption box over the film and its font size."),
      persona: z
        .strictObject({
          top: y("The persona card's top edge, in px from the frame's top.", persona.top),
          left: x("The persona card's left margin, in px from the frame's left edge.", persona.left),
          right: x("The persona card's right margin, in px from the frame's right edge.", persona.right),
        })
        .optional()
        .describe("The box the persona card is centred in."),
      endCard: z
        .strictObject({
          top: y("The end card's top edge, in px from the frame's top.", endCard.top),
          left: x("The end card's left margin, in px from the frame's left edge.", endCard.left),
          right: x("The end card's right margin, in px from the frame's right edge.", endCard.right),
          headlineSize: z.number().int().min(16).max(300).optional().describe(`The end card's headline size in px (16-300). Default ${endCard.headlineSize}.`),
          phone: z
            .strictObject({
              scale: z.number().min(0.2).max(1.5).optional().describe(`The ${device}'s scale while the end card shows (0.2-1.5). Default ${endCard.phone.scale}.`),
              center: z
                .strictObject({
                  x: x("Where the screen's centre goes, in px from the frame's left edge.", endCard.phone.center.x),
                  y: y("Where the screen's centre goes, in px from the frame's top.", endCard.phone.center.y),
                })
                .optional()
                .describe(`Where the ${device}'s screen centre goes while the end card shows.`),
            })
            .optional()
            .describe(`The ${device}'s pose while the end card shows.`),
        })
        .optional()
        .describe(`The end card's box, headline size and the ${device}'s pose behind it.`),
    })
    .superRefine((override, context) => {
      const layout = resolveLayout(name, override);
      for (const box of ["caption", "persona", "endCard"] as const) {
        const width = frame.width - layout[box].left - layout[box].right;
        if (width < MIN_TEXT_WIDTH) {
          context.addIssue({ code: "custom", path: [box], message: `left and right margins leave ${width} px for the text; at least ${MIN_TEXT_WIDTH}` });
        }
      }
    });
}

const layoutSchema = z.strictObject(
  Object.fromEntries(
    LAYOUT_NAMES.map((name) => {
      const { width, height } = LAYOUTS[name].frame;
      const films = name === "desktop" ? "desktop (16:9, browser window)" : `${name} phone`;
      return [name, layoutOverrideSchema(name).optional().describe(`Overrides for every ${films} film (${width}×${height} px); a missing key keeps the default.`)];
    }),
  ) as Record<LayoutName, z.ZodOptional<ReturnType<typeof layoutOverrideSchema>>>,
);

export const marketingSchema = z
  .strictObject({
    $schema: z.string().optional().describe("The JSON Schema this file follows, for editor completion and these descriptions."),
    brand: brandSchema.describe("The product's name, language, colours, fonts and logo."),
    app: appSchema.describe("The app the films and screenshots are recorded from."),
    voice: voiceSchema.describe("The voiceover: provider, voice, language and the paid cache."),
    videos: z.array(videoSchema).describe("The screen films recorded from the app (may be empty when footage has a film); videos and footage hold at least one film between them."),
    footage: z.array(footageSchema).default([]).describe("Footage films cut from filmed clips (softure-marketing footage)."),
    social: socialSchema.optional().describe("Post copy for the films: the link, the platforms and their channel codes."),
    screenshots: z.array(screenshotSchema).default([]).describe("Screenshots taken by softure-marketing shots."),
    signIn: signInSchema
      .optional()
      .describe("How softure-marketing shots signs in for the screenshots with signedIn: true, and the optional command that prepares the account."),
    ogImages: z.array(ogImageSchema).default([]).describe("Open Graph images rendered by softure-marketing og."),
    layout: layoutSchema
      .optional()
      .describe("Per format (9:16, 1:1, 16:9 for phone films; desktop for desktop films), overrides of where the caption, the persona card and the end card go, and the end card's phone or window pose."),
    sfx: z.strictObject(sfxShape).prefault({}).describe("Sound effects of the composition; a missing one is silent."),
    output: z
      .strictObject({
        dir: relativePath.default("marketing/out").describe("Finished films and post copy (<dir>/<video>/), relative to the folder of marketing.json; not committed."),
        buildDir: relativePath.default("marketing/build").describe("Recordings and compositions (<buildDir>/<video>/), relative to the folder of marketing.json; not committed."),
        quality: z.enum(QUALITIES).default("standard").describe("The render quality; the --quality flag wins."),
      })
      .prefault({})
      .describe("Where the outputs go and at what quality."),
  })
  .superRefine((config, context) => {
    const checkUnique = (key: "videos" | "footage" | "screenshots" | "ogImages") => {
      const seen = new Set<string>();
      config[key].forEach((entry, index) => {
        if (seen.has(entry.id)) context.addIssue({ code: "custom", path: [key, index, "id"], message: `"${entry.id}" appears twice` });
        seen.add(entry.id);
      });
    };
    checkUnique("videos");
    checkUnique("footage");
    if (config.videos.length === 0 && config.footage.length === 0) {
      context.addIssue({ code: "custom", path: ["videos"], message: "needs at least one video, here or in footage" });
    }
    const screenIds = new Set(config.videos.map((video) => video.id));
    config.footage.forEach((film, index) => {
      if (screenIds.has(film.id)) context.addIssue({ code: "custom", path: ["footage", index, "id"], message: `"${film.id}" is also a video's id; both would write ${film.id}/` });
    });
    config.videos.forEach((video, index) => {
      const device = video.device ?? config.app.device;
      if (device.kind === "desktop" && video.format !== "16:9") {
        context.addIssue({ code: "custom", path: ["videos", index, "format"], message: `is ${video.format}, but a desktop device records 16:9 films only` });
      }
    });
    checkUnique("screenshots");
    checkUnique("ogImages");
    const ogFileOwners = new Map<string, number>();
    config.ogImages.forEach((entry, index) => {
      for (const name of getOgImageNames(entry)) {
        const owner = ogFileOwners.get(name);
        // Two entries with one id are reported by checkUnique already.
        if (owner !== undefined && owner !== index && config.ogImages[owner]?.id !== entry.id) {
          context.addIssue({ code: "custom", path: ["ogImages", index, "id"], message: `writes og/${name}.png, as ogImages[${String(owner)}] does` });
        }
        ogFileOwners.set(name, owner ?? index);
      }
    });
    const fileOwners = new Map<string, number>();
    config.screenshots.forEach((entry, index) => {
      for (const name of getScreenshotNames(entry.id)) {
        const owner = fileOwners.get(name);
        if (owner !== undefined && owner !== index) {
          context.addIssue({ code: "custom", path: ["screenshots", index, "id"], message: `may write ${name}.png, as screenshots[${owner}] may (<id>.png, <id>-light.png, <id>-dark.png)` });
        }
        fileOwners.set(name, owner ?? index);
      }
    });
    config.screenshots.forEach((entry, index) => {
      if (entry.signedIn && config.signIn === undefined) {
        context.addIssue({ code: "custom", path: ["screenshots", index, "signedIn"], message: "needs a signIn block that says how to sign in" });
      }
    });
    if (config.signIn?.prepare === undefined) {
      for (const { text, path } of listPlaceholderTexts(config)) {
        const data = findPlaceholders(text).find((placeholder) => placeholder.kind === "data");
        if (data !== undefined) context.addIssue({ code: "custom", path, message: `{data:${data.key}} needs signIn.prepare, the command that prints the data` });
      }
    }
    const videoIds = new Set([...config.videos, ...config.footage].map((video) => video.id));
    const posted = new Set<string>();
    config.social?.posts.forEach((post, index) => {
      if (!videoIds.has(post.video)) {
        context.addIssue({ code: "custom", path: ["social", "posts", index, "video"], message: `no video "${post.video}" in videos or footage` });
      }
      if (posted.has(post.video)) context.addIssue({ code: "custom", path: ["social", "posts", index, "video"], message: `"${post.video}" has two posts` });
      posted.add(post.video);
      for (const platform of Object.keys(post.codes ?? {})) {
        if (!Object.hasOwn(config.social?.platforms ?? {}, platform)) {
          context.addIssue({ code: "custom", path: ["social", "posts", index, "codes", platform], message: `"${platform}" is not in social.platforms` });
        }
      }
    });
   })
  .describe("marketing.json: everything product-specific about a project's marketing material, for @softure-ai/marketing-kit.");

export type MarketingJson = z.output<typeof marketingSchema>;
export type MarketingJsonInput = z.input<typeof marketingSchema>;

/** The URL `$schema` points at in a project's marketing.json. */
export const MARKETING_SCHEMA_URL = "https://unpkg.com/@softure-ai/marketing-kit/schema/marketing.schema.json";

/** The JSON Schema of the input a project writes (defaults are optional there). */
export function getMarketingJsonSchema(): Record<string, unknown> {
  return {
    ...z.toJSONSchema(marketingSchema, { io: "input" }),
    $id: MARKETING_SCHEMA_URL,
    title: "marketing.json for @softure-ai/marketing-kit",
  };
}
