# @softure-ai/marketing-kit

A CLI and a library that turn a project's **real app** (or [filmed clips](#footage-films)) into a vertical film (1080×1920, one file for
Instagram Reels, TikTok and Facebook Reels) plus ready post copy for each platform.

The film is not an animation that imitates the app. Playwright walks through the real page on a phone
screen (or a desktop browser, framed as a browser window in 16:9) frame by frame while a scene types and taps; the camera follows the thumb, captions follow the
voiceover word by word, and hyperframes renders the HTML composition to MP4.

Ported from FIRE_TRACKER's `video/` pipeline (roadmap item MK-1). Everything product-specific comes
from one `marketing.json` (MK-2), the scene included as declarative actions (MK-3); the 1:1 and 16:9 formats (MK-6),
TTS providers (MK-7), screenshots (MK-4) and OG images (MK-5) build on it. Background:
[docs/03-marketing-kit.md](../../docs/03-marketing-kit.md).

## Install

An app runs the kit through `npx` with a pinned version, not as a dependency:

```json
{ "scripts": { "marketing": "npx -y @softure-ai/marketing-kit@0.1.12" } }
```

`npm run marketing -- all <video>` then runs the CLI. As a `devDependency` the kit would add more than 100 MB
(hyperframes, Playwright, sharp, resvg) to every `npm ci` and to the deps stage of the app's Docker image, which
never runs it. Bump the pin and the `$schema` URL of `marketing.json` together. A project that imports the library
API (`@softure-ai/marketing-kit`, `@softure-ai/marketing-kit/og`) installs it as usual.

### npm audit

`npm audit --omit=dev` reports nothing for the kit: hyperframes 0.10 pins `undici` 8.13.0 and satori 0.64 pins
`fflate` 0.7.5, both past the advisories that the older pins carried, so a project needs no `overrides` for them.

## Commands

```bash
softure-marketing all <video> [--placeholder]     # voiceover from the cache -> recording -> render -> post copy
softure-marketing voice <video>... [--commit]     # voiceovers in order; without --commit only the cost estimate
softure-marketing record <video> [--today=YYYY-MM-DD] [--url=...] [--placeholder]
softure-marketing render <video> [--quality=draft|standard|high] [--placeholder]
softure-marketing preview <video>                 # the composition in the hyperframes preview
softure-marketing posts <video>                   # post copy only
softure-marketing og [image]                      # OG images (PNG) of every ogImages entry, or of one
softure-marketing shots [<id>] [--url=...]        # the screenshots entries (or one), each behind its gates
softure-marketing shots --page=<url> --out=<file.png> --expect=<phrase> [...]   # one page anywhere, same gates
softure-marketing footage <film> [--step=transcribe|cut|render] [--commit] [--placeholder]   # a film from filmed clips
```

Every command takes `--config=<path>` (default `./marketing.json`). Exit codes: `0` done, `1` failed, `2`
the screen guard refused the recording (the screen did not show what the voiceover says).

- **`--commit`** is the only way to spend money: `voice` prints the cost estimate, then calls the
  configured TTS provider (ElevenLabs, `ELEVENLABS_API_KEY` from the environment) and writes
  `<video>/<key>.mp3` + `<video>/<key>.json` into `voice.cacheDir`. Commit them: the next render of the same text costs
  nothing. `all` never pays; on a cache miss it prints the estimate and stops. See
  [Voiceover providers and cost](#voiceover-providers-and-cost).
- **`voice` takes several videos** and records them in order: each paid call waits until `voice.minIntervalSeconds`
  have passed since the newest recording in the cache, and the first failure stops the batch (the summary names
  what was recorded, where it stopped and which videos were never sent). Without `--commit` the summary prints
  the batch's characters and estimate, so the cost is known before paying. Use it instead of a shell loop: a
  loop runs on after a failed call, and the provider sees every call it makes.
- **`--placeholder`** rehearses a film before paying for its voiceover: `all`, `record` and `render` use a free
  stand-in, a quiet tone with the script's words at `voice.placeholder.wordsPerSecond` (default 2.5) and
  `voice.placeholder.sentencePauseSeconds` (default 0.5) between sentences. It is written into
  `<output.buildDir>/<video>/placeholder/`, never into `voice.cacheDir` (where it would count as the paid recording),
  and the film goes to `<video>.placeholder.mp4`. A recording made on it renders only with `--placeholder`, and a
  recording made on the paid voiceover only without it. Match the pace to the voice to see the film's real length.
  `record <video> --placeholder` proves a new scene's actions and screen guard before paying, with no script around
  `createFakeTtsProvider`, no second cache directory and no copy of `marketing.json`.
- **`--today`** records the app as of another day for one run; it overrides the video's `today`. Once a
  voiceover is paid for, pin its day in the video's `today` instead, so a plain `all` reproduces the film in any
  later month (the voiceover says numbers that depend on the day).
- **Server:** when the configured app does not answer, `record` starts `app.startCommand` in the config
  folder on `app.port` and stops it afterwards (log in `<output.buildDir>/server.log`).
- Every command checks that the video's scene module exists (when it has one); `render`, `preview` and `all` also check
  the brand files (logo, fonts, sound effects). A missing one is reported by its JSON path.

Output: `<output.dir>/<video>/<video>.mp4` and `posts.md`, OG images in `<output.dir>/og/<image>.png`;
recordings and compositions in `<output.buildDir>/<video>/`. None of it belongs in git.

### Screenshots

`shots` captures every `screenshots[]` entry, or the one named, into `<output.dir>/screenshots/<id>.png`.
Each entry gets a fresh browser at `width`×`height` CSS px with `app.colorScheme`, `brand.locale`,
`brand.timezone`, `app.hideSelectors` and its own `hide` hidden, and its own `motion` preference (`reduce` by default).
`scale` sets the device pixels per CSS pixel (1-4, default 1): at `2` an 800×600 entry is a 1600×1200 PNG,
sharp on a retina screen or a store listing. `colorSchemes` (e.g. `["light", "dark"]`) captures the entry
once per scheme, in its own browser, into `<id>-light.png` and `<id>-dark.png`; without it, one `<id>.png`
in `app.colorScheme`. `shots <id>` takes the entry's id and writes all of its files. Since an entry may
write any of those three names, an id that is another entry's `<id>-light` or `<id>-dark` is refused.
`full: true` first scrolls the page one screen at a time to the bottom, so lazy images and sections
load, then captures the whole page. `scrollTo: <px>` instead captures one viewport frame scrolled that far, e.g. to
check scroll-driven motion (set `motion: "no-preference"` for it, or the page shows its end state). `waitMs` waits
that long after loading and scrolling, before the gates read the page, for an animation to settle (default 0).
`storageState` captures a signed-in screen: a Playwright storage state (cookies and localStorage), relative to the
folder of `marketing.json`, written by the app's own login script (`await context.storageState({ path })`) or by
`npx playwright codegen --save-storage=<file> <url>`. It holds a live session, so keep it out of git and regenerate
it when the session expires; a missing or broken file stops `shots` before the browser starts. To have `shots` sign
in itself, see [Signed-in screens](#signed-in-screens). `steps` run on the page after it loaded, before any gate
reads it: `click` (open a collapsed section), `fill`, `check`, `press`, `open`, `hide` and `flatten`, each with 10 s. `crop`
frames one element at a fixed aspect ratio instead of the viewport, see [A frame around one element](#a-frame-around-one-element);
`hide`, `crop.fill` and the `open`, `hide` and `flatten` steps give a frame its print state, see [A still image of an interactive card](#a-still-image-of-an-interactive-card).
A screenshot is kept only when it passes every gate:

| Gate | Refused when |
| --- | --- |
| `sign-in` | a `signedIn` entry, and the run's sign-in failed (the reason is printed with every such file) |
| `status` | the page answers with HTTP 400 or above, or not at all (`load`: it did not load within 30 s) |
| `steps` | a step could not be done (its element never appeared, matched several, is not an input, is not a `<details>`, left nothing to hide, matched nothing to flatten) |
| `scroll` | the page cannot scroll as far as `scrollTo` (the frame would show another place) |
| `phrase` | the page does not show `expect` within 5 s of loading (hidden elements do not count) |
| `crop` | the crop's target (or `crop.top`) matches no element or several, `crop.top` lies outside the target, `crop.fill` could not stretch the target to the frame, its frame runs past the page, or the file is not the frame's size |
| `hide` | a selector of the entry's `hide` still shows an element inside the frame (an inline `!important` beat it), or the browser cannot parse it |
| `size` | the file is smaller than `minBytes` (40 kB by default: a blank or broken page); the file is deleted |
| `duplicate` | an earlier file of the same run has the same bytes (the page did not change between the two shots); deleted |

Each file of an entry passes the gates on its own, so a page that shows its phrase only in the dark scheme
keeps `<id>-dark.png` and refuses `<id>-light.png`. `minBytes` applies to every file as written, whatever the
`scale`: a larger scale only makes the file bigger, so the default floor stays safe.

A failed file is not left behind, nor is an older file of its entry (any of `<id>.png`, `<id>-light.png`,
`<id>-dark.png`), and the others still run; any failure ends with
exit code `1`. `--url` points at another address of the app; without it, `shots` uses `app.baseUrl` or
starts `app.startCommand` as `record` does. A plain page can be smaller than 40 kB: set `minBytes` for it
(the fixture's calculator, a dark page with one form, is about 16 kB and sets 5000).

#### Signed-in screens

```jsonc
"signIn": {
  "prepare": ["npx", "tsx", "scripts/seed-marketing-account.ts"],
  "path": "/login",
  "steps": [
    { "do": "fill", "target": { "label": "Email" }, "value": "{data:email}" },
    { "do": "fill", "target": { "label": "Password" }, "value": "{env:MARKETING_PASSWORD}" },
    { "do": "click", "target": { "role": "button", "name": "Sign in" } }
  ],
  "expect": "Your accounts"
},
"screenshots": [
  { "id": "breakdown", "path": "/dashboard", "width": 390, "height": 900, "scale": 2, "signedIn": true,
    "expect": "{data:positionName}", "minBytes": 15000,
    "steps": [{ "do": "click", "target": { "text": "Components", "nth": 0 } }],
    "crop": { "target": { "css": "section", "hasText": "Portfolio" }, "aspect": "6:5" } }
]
```

An entry with `signedIn: true` is captured in the session of `signIn`. `shots` signs in once per run, before the
first such entry: it opens `signIn.path` in a fresh browser (the run's locale, timezone and scheme), does the
`steps`, and waits up to 15 s for `expect`. The phrase must be one only a signed-in page shows, and the browser must
then hold a cookie or a localStorage entry, or the sign-in fails. The session stays in memory and is never written
to disk; `sessionStorage` is not carried over, so an app that keeps its session there cannot be captured this way.
When the sign-in fails, every `signedIn` file is refused (gate `sign-in`) and the other entries still run.
`signedIn` and `storageState` exclude each other.

`signIn.prepare` (optional) is the app's own command that creates and seeds the account: arguments, no shell, run in
the folder of `marketing.json` once the app answers, with `MARKETING_BASE_URL` set to the app's address. It runs
only when a selected entry is `signedIn` or reads its data. Its last line of output must be a JSON object of
strings or numbers, e.g. `{"email": "demo-1@example.com", "positionName": "Bonds fund", "total": "12,345 USD"}`;
its output is not printed (it may hold a password), its errors are. Print values as the page shows them: the kit
formats nothing, so an amount the page writes as `12,345 USD` must be printed that way.

Placeholders, in `signIn.steps[].value`, `signIn.expect` and each entry's `path`, `expect` and `steps[].value`:

- `{env:NAME}`: an environment variable, e.g. the password of an account the app's seed script created. An unset
  or empty one stops `shots` before the app starts.
- `{data:key}`: a value `signIn.prepare` printed. With it in `expect`, the phrase gate proves the frame shows the
  seeded account, not an empty one or another account's. A key the output lacks stops `shots` before the browser
  starts; in `path` the value is URL-encoded.

No value is ever printed by the kit (a failing step names its index, not what it typed); a failing phrase gate
prints the phrase it looked for, so do not put a secret in `expect`.

#### A frame around one element

`crop: { target, aspect, padding }` captures one element instead of the viewport: `target` is a locator descriptor
as in [Scene actions](#scene-actions) (exactly one match; `nth` picks one of several), `aspect` is `W:H` (`"4:3"`,
`"6:5"`), `padding` the CSS pixels of page kept on the left, right and above (0-200, default 0). The frame is as wide
as the element plus the padding, starts at its top edge, and is as tall as the aspect asks: a card that is taller is
cut at the bottom, a shorter one shows what follows it. The viewport (`width`, `height`) still lays the page out,
so a 390 px wide entry frames the card as a phone shows it. The frame is taken from the whole page, not from the
viewport, so a sticky header does not cover the element and the element may lie below the first screen; a page
whose layout uses `100vh` may lay out taller for the capture. The file is the frame × `scale` (a 358 px wide card at
`6:5` and scale 2 is 716×596) and is checked against it. A frame running past the page's edge is refused; so is a
target that matches nothing or several elements. `crop` excludes `full` and `scrollTo`. An element is smaller than
a page, so set `minBytes` for it (15000 is a fair floor for a filled card).

`crop.top` (a second locator, exactly one match) starts the frame at its element's top edge instead of the target's,
e.g. a row inside a card, while the width stays the target's. Its top edge must lie inside the target, or the crop
is refused: the frame would no longer show the target.

`crop.fill: true` stretches a target that is shorter than its frame down to the frame's bottom edge and centres its
content vertically (`min-height` and a centred flex column, inline with `!important`, in the capture browser only), so
no page background or next card shows below it. A target that is already as tall as the frame is left as it is. The
`crop` gate refuses the file when the target still ends above the frame's bottom edge (an SVG, or a script that resets
its style). `crop.fill` excludes `crop.top`: centring would move the row the frame starts at.

#### A still image of an interactive card

A frame of a signed-in card shows controls that mean nothing in a still image: hint `?` buttons, disclosure arrows,
closed sections, a chart that scrolls sideways and cuts its first amounts at the edge. An entry gives the frame its
print state:

```jsonc
{ "id": "breakdown", "path": "/dashboard", "width": 390, "height": 900, "scale": 2, "signedIn": true,
  "expect": "{data:positionName}", "minBytes": 15000,
  "hide": ["button.hint", "summary .arrow", ".chart-footnote"],
  "steps": [
    { "do": "open", "target": { "css": "details" } },
    { "do": "hide", "target": { "css": ".chart .column" }, "keepLast": 3 }
  ],
  "crop": { "target": { "testId": "breakdown-card" }, "top": { "testId": "breakdown-total" }, "aspect": "6:5" } }
```

- `hide`: CSS selectors hidden in this entry's files only, on top of `app.hideSelectors`, from the first paint. Before
  the capture, the `hide` gate refuses the file when one of them still matches a rendered element inside the frame
  (the crop's frame, the whole page with `full`, the viewport otherwise): an inline `!important` on the page beats the
  kit's rule, and an element the frame keeps showing would look clickable. A selector that matches nothing passes.
- `{ "do": "open", "target": … }` opens every matching `<details>` (`nth` picks one). It fails when a match is not a
  `<details>`, or does not stay open: details that share a `name` show one at a time.
- `{ "do": "hide", "target": …, "keepLast": N }` hides every match but the last `N` (default 0: all of them), e.g. all
  but the last three columns of a chart that scrolls sideways, so no amount is cut at the frame's edge. It fails when
  there are not more matches than `keepLast`, which hides nothing.
- `{ "do": "flatten", "target": … }` removes the top border and top margin of every match, e.g. the line a list's
  `border-top` draws above the first row a print state still shows. It fails when nothing matches.

One row of a card, when the rest is hidden and the card is shorter than its frame: `crop.fill` stretches the card to
the frame and centres the row, and `flatten` drops the border the list kept above it.

```jsonc
{ "id": "frame-change", "path": "/dashboard", "width": 390, "height": 900, "scale": 2, "signedIn": true,
  "expect": "Change since last month", "minBytes": 15000,
  "steps": [
    { "do": "open", "target": { "css": "details.change" } },
    { "do": "hide", "target": { "css": "section.rail > header" } },
    { "do": "hide", "target": { "css": "section.rail > div" } },
    { "do": "hide", "target": { "css": "section.rail > dl > div" }, "keepLast": 1 },
    { "do": "flatten", "target": { "css": "section.rail > dl" } }
  ],
  "crop": { "target": { "css": "section.rail" }, "aspect": "6:5", "fill": true } }
```

#### One page anywhere: `shots --page`

```bash
softure-marketing shots --page=https://example.com/pricing --out=shots/pricing.png --expect="Pricing" \
  [--width=1440 --height=900 --scale=1 --full --scroll=<px> --wait=<ms> --motion=reduce|no-preference \
   --scheme=light|dark --auth=<storage-state.json> --minbytes=40000]
```

A competitor's page, production, or any page that is not a `screenshots` entry: the same browser settings
(`brand.locale`, `brand.timezone`, `app.hideSelectors`, `app.colorScheme` unless `--scheme`) and the same gates, one
file at `--out` (relative to the current directory; an older file there is removed first). The flags are the entry's
fields: `--scroll` is `scrollTo`, `--wait` is `waitMs`, `--auth` is `storageState` (relative to the current
directory), `--minbytes` is `minBytes`; the viewport defaults to 1440×900. `--expect` is required, so an error page
is never kept. The app is not started and `--url` does not apply. Every flag needs `=<value>` except `--full`, and
an unknown flag stops the run: a typo must never switch a gate off.

## `marketing.json`

The contract is one zod schema (`src/config/schema.ts`), published as
[`schema/marketing.schema.json`](schema/marketing.schema.json) (also `@softure-ai/marketing-kit/marketing.schema.json`).
Point `$schema` at it for editor completion: every key carries a description (what it does, and its default when
the schema cannot state one), so an editor or an agent sees the reference below while typing. A broken file is refused with every problem at once, each
on its JSON path (`videos[0].beats[2].id: "scene" appears twice`). Every path resolves against the
folder of `marketing.json`. A complete example: [examples/fixture/marketing.json](examples/fixture/marketing.json).

```jsonc
{
  "$schema": "https://unpkg.com/@softure-ai/marketing-kit/schema/marketing.schema.json",
  "brand": {
    "name": "Acme Plan",
    "locale": "en-US",
    "timezone": "Europe/London",
    "logo": { "svg": "brand/mark.svg" },
    "tokensFrom": { "css": "../src/app/globals.css", "theme": "dark", "roles": { "cta": "success" } },
    "colors": { "captionBackground": "#ecf1f7", "captionHighlight": "#047857" },
    "fonts": {
      "body": { "family": "Inter", "files": [{ "path": "fonts/inter.woff2", "weight": "100 900" }] },
      "heading": { "family": "Lora", "fallback": "serif", "files": [{ "path": "fonts/lora-600.ttf", "weight": 600 }] }
    }
  },
  "app": {
    "baseUrl": "http://localhost:3000",
    "port": 3100,
    "startCommand": ["npx", "next", "dev", "-p", "{port}"],
    "colorScheme": "dark",
    "hideSelectors": ["nextjs-portal"],
    "screenGuardSelector": "main",
    "device": { "viewport": [390, 844], "scale": 3 }
  },
  "voice": { "voiceId": "<ElevenLabs voice id>", "language": "en", "tempo": 1.1 },
  "videos": [{
    "id": "calculator-tour", "title": "Anna counts her date", "path": "/calculator",
    "persona": { "name": "Anna", "age": 36, "tagline": "works out when she can stop working" },
    "beats": [
      { "id": "hook", "text": "Forty-nine years. That is when Anna stops working." },
      { "id": "age", "text": "She types her age and taps next.", "actions": [
          { "do": "fill", "input": "age", "value": "36" },
          { "do": "until", "word": "taps" },
          { "do": "tap", "target": { "role": "button", "name": { "regex": "^Next$" } }, "after": 0.3 },
          { "do": "mark", "name": "exit-age", "target": { "testId": "exit-age" } },
          { "do": "focus", "target": [{ "text": "Exit age", "exact": true }, { "testId": "exit-age" }], "scale": 1.4 },
          { "do": "checkScreen" },
          { "do": "still", "name": "result" } ] },
      { "id": "cta", "text": "Count your own date.", "pad": 1.2, "actions": [{ "do": "wide" }] }
    ],
    "hook": { "still": "result", "shots": [{ "mark": "exit-age", "scale": 1.6 }] },
    "screenGuard": ["49 years"],
    "endCard": { "headline": "Count your date", "url": "example.com/calculator", "note": "Free, no account" }
  }],
  "social": {
    "linkTemplate": "https://example.com/calculator?ref={code}",
    "platforms": { "instagram": { "code": "ig-01" }, "facebook": { "code": "fb-01" } },
    "posts": [{ "video": "calculator-tour", "caption": "Anna is 36 and can stop at 49.", "hashtags": ["money"] }]
  },
  "sfx": { "tap": "sfx/click.mp3", "key": "sfx/key.mp3", "whoosh": "sfx/whoosh.mp3", "sparkle": "sfx/sparkle.mp3", "pop": "sfx/pop.mp3" },
  "output": { "dir": "marketing/out", "buildDir": "marketing/build", "quality": "standard" }
}
```

| Section | Keys (default) | Meaning |
| --- | --- | --- |
| `brand` | `name`, `locale`, `timezone`, `messages` | the end card's name; BCP 47 locale of the recording browser and `<html lang>`; IANA zone of the recording browser; `messages`: the posts' and the film's copy, every key optional (`src/messages/en.ts`), the product's own translation or changed English copy (English by default, the only built-in language) |
| | `logo.svg` | the end card's logo next to the name (none: the name alone) |
| | `colors`, `tokensFrom` | the nine colour roles, see below |
| | `fonts.body`, `fonts.heading` | `family`, `fallback` (`sans-serif`), `files`: `path`, `weight` (`400` or `"100 900"`), `style` (`normal`), `unicodeRange`; none: the system's sans-serif. The heading font is the end card's and the avatar's; without one, the body font |
| `app` | `baseUrl`, `port`, `startCommand` | the running app, or the one the CLI starts (`startCommand` as arguments, no shell, `{port}` replaced) |
| | `colorScheme` (`light`), `hideSelectors` (`[]`), `screenGuardSelector` (`body`) | what the recording browser prefers; elements hidden while recording; the element whose text the screen guard reads |
| | `device` | the recording device: `kind` (`phone`, or `desktop` for a browser window in a 16:9 film), `viewport` `[width, height]` in CSS px (a desktop's at least 1024 wide, not taller than wide), `scale` (device pixels per CSS pixel), `mobile` (a phone's, default `true`; not allowed on a desktop); a video can override it |
| `voice` | `provider` (`elevenlabs`), `voiceId`, `model` (`eleven_multilingual_v2`), `language`, `tempo` (`1`, 0.8-1.3), `cacheDir` (`marketing/voiceover`), `minIntervalSeconds` (`60`, 0-3600, `0` off) | the voiceover; text, voice, model and language make the cache key, the tempo is applied at build time; paid calls are spaced by `minIntervalSeconds`, counted from the newest recording in the cache, so separate runs are spaced too |
| `videos[]` | `id`, `title`, `path`, `format` (`9:16`, or `1:1`, `16:9`), `device`, `voice` (`voiceId`, `model`, `tempo`) | a film and its overrides |
| | `persona`, `beats`, `hook`, `screenGuard`, `endCard` | the script, see [A film](#a-film) |
| | `hook.transition` (`fade`, or `rewind`, `cut`) | how the opening frame hands over to the scene |
| | `today` (`YYYY-MM-DD`) | the day the app is recorded as of; none: the day of the run; `--today` wins |
| | `beats[].actions`, `beats[].pad` | the scene as data, see [Scene actions](#scene-actions) |
| | `sceneModule` | instead of actions: the TS module exporting `scene` |
| `social` | `linkTemplate` | the link every post carries, `{code}` replaced by the platform's channel code |
| | `platforms` | `instagram`, `facebook`, `tiktok`, `youtube`, `linkedin`, `x`: `code`, `linkInBio` (true for Instagram, TikTok, YouTube) |
| | `posts[]` | `video`, `caption`, `hashtags`, `codes` (this video's own codes), `disclosure` (`true`; `false` leaves the disclosure out); a video without one gets no `posts.md` |
| | `disclosure` | a paragraph after every post's caption, before the link: that the persona is an example, that it is not advice, that the voice is AI-generated; `{persona}` becomes the video's persona name |
| `screenshots[]` | `id`, `path`, `width`, `height`, `full` (`false`), `expect`, `motion` (`reduce`), `minBytes` (`40000`), `scale` (`1`), `colorSchemes`, `scrollTo`, `waitMs` (`0`), `storageState`, `signedIn` (`false`), `steps` (`[]`), `crop`, `hide` (`[]`) | for `softure-marketing shots`, see [Screenshots](#screenshots) |
| `signIn` | `prepare`, `path`, `steps`, `expect` | how `shots` signs in for `signedIn` entries, see [Signed-in screens](#signed-in-screens) |
| `ogImages[]` | `id`, `template` (`headline-cta`, `headline-chart`, `big-number`, `carousel`), `size` (`"landscape"`, `"portrait"`, `"square"`, `"story"` or `[width, height]`; `landscape` for the headline cards, `portrait` for the others), `data` | for `softure-marketing og`, see [OG images](#og-images) |
| `layout` | per layout (`9:16`, `1:1`, `16:9` for phone films; `desktop` for desktop films): `caption` (`top` or `bottom`, `left`, `right`, `fontSize`), `persona` (`top`, `left`, `right`), `endCard` (`top`, `left`, `right`, `headlineSize`, `phone.scale`, `phone.center`) | overrides of the layout's geometry table for every film of that layout, in frame px (`endCard.phone` is the browser window's pose in `desktop`); a missing key keeps the table's value. A caption `bottom` (px from the frame's bottom) anchors the box by its foot, so a card of more lines grows upwards, and wins over `top`. Values must fit the frame and each box's margins must leave at least 200 px for its text. The frame, the screen box and the camera target are fixed |
| `sfx` | `tap`, `key`, `whoosh`, `sparkle`, `pop` | sound effects; a missing one is silent |
| `output` | `dir` (`marketing/out`), `buildDir` (`marketing/build`), `quality` (`standard`) | where films go; `--quality` wins |

Channel codes follow the rule of `@softure-ai/analytics`, which counts them on the receiving app:
lowercase words joined by single dashes or underscores, at most 32 characters.

### Brand colours

| Role | Paints |
| --- | --- |
| `background` | the frame behind the phone and the vignette (`#rrggbb`) |
| `foreground`, `muted` | the end card and the persona card's text |
| `accent` | the touch ring, the end of the avatar's gradient |
| `cta`, `onCta` | the end card's link pill and its text; the avatar |
| `captionBackground`, `captionText`, `captionHighlight` | the caption pill, its words, the word being spoken |
| `captionHighlightBox`, `captionHighlightText` (optional) | with `captionHighlightStyle: "box"`: the box behind the word being spoken and its text |

A colour in `brand.colors` wins. Otherwise the role reads a token from `brand.tokensFrom`: the app's
stylesheet (`css`, custom properties in `[data-theme="<theme>"]`, then `:root`, `var()` resolved; a
stylesheet with other themes but not this one is an error) or an
Impeccable `design.json` (`designJson`, schemaVersion 2, `themes.<theme>.roles`). A role reads the token
of its own kebab name (`onCta` reads `on-cta`) unless `tokensFrom.roles` names another one, e.g.
`"roles": { "cta": "accessible", "onCta": "background" }`. A role with no colour is an error, never a
default. Values must be hex literals (`#rgb`, `#rrggbb`, `#rrggbbaa`).

### From FIRE_TRACKER's constants

What MK-1 hard-coded and the key that holds it now. The table names the kind of value, not the value: a project's
look changes in its own `marketing.json`, without a change to the kit.

| What MK-1 still had in code | Where it is now |
| --- | --- |
| `marketing.config.json` (`locale`, `brand.name`, `app`, `siteCss`, `posts.site`, `paths`) | `marketing.json`: `brand`, `app`, `brand.tokensFrom.css`, `social.linkTemplate`, `voice.cacheDir`, `output`, `sfx`, `brand.fonts` |
| film modules with data and scene | the data in `videos[]`, the scene in `beats[].actions` (or `sceneModule`, `export const scene: Scene`) |
| phone 390×844 @3, mobile | `app.device` |
| `pl-PL`, `Europe/Warsaw`, dark scheme | `brand.locale`, `brand.timezone`, `app.colorScheme` |
| hidden `nextjs-portal` and the mailing-list pill | `app.hideSelectors` |
| the screen guard reading `main` | `app.screenGuardSelector` |
| Geist and Newsreader files | `brand.fonts` |
| the logo, the caption highlight colour and the light caption pill | `brand.logo`, `brand.colors.captionHighlight`, `captionBackground` |
| the token used for the link pill and the avatar | `brand.colors.cta` (or `tokensFrom.roles.cta: "<token>"`) |
| FIRE's narrator voice, Polish | `voice.voiceId`, `voice.language: "pl"` (the cache keys of FIRE's paid recordings stay the same) |
| `?z=` and three fixed platforms | `social.linkTemplate`, `social.platforms` |
| five fixed sound file names | `sfx` |

## A film

A film is a `videos[]` entry: the script and the scene, either as beat `actions` or as a scene module.
The fixture has the same film both ways in [examples/fixture/marketing.json](examples/fixture/marketing.json):
`fixture-tour-actions` with actions, `fixture-tour` with the module
[examples/fixture/films/fixture-tour.ts](examples/fixture/films/fixture-tour.ts). Both record the same log.

- **`beats`**: the voiceover sentences. The first plays over the opening (a frame of the result), the last
  ends on the end card. Changing the text means a new, paid recording.
- **`hook.transition`**: how the opening frame hands over to the scene's first frame. `fade` (the default) is a
  0.8 s cross-fade; `rewind` runs 0.8 s back through the scene in five key frames joined by dissolves; `cut`
  starts the scene at once. Before 0.1.6 every film had a rewind of 24 blended frames that flickered; a film
  rendered again now opens with a fade unless it asks for `rewind`.
- **`today`**: the day the app is recorded as of. Pin it to the day the voiceover's numbers were true, so the
  screen guard keeps passing after the calendar moves.
- **`actions`** on every beat after the first: what happens on screen during that sentence (below).
- **`sceneModule`**, the escape hatch for a scene that needs logic: a TS module exporting `scene`
  (typed `Scene`) that drives the Director itself: `d.beat(id, …, { pad })`, then the same methods as
  the actions (`d.fill(name, value)`, `d.tap(locator)`, `d.until(word)`, …). A video uses one or the other.
- **`screenGuard`**: every number the voiceover says, as the screen writes it. If the screen does not
  show one, the recording stops with code 2 and no film is made. The video's list is checked at every
  `checkScreen`, all phrases at once, so place it after the last action that reveals one of them.
- **`beats[].screenGuard`**: the phrases one sentence says, checked while that sentence is on screen: at a
  `checkScreen` inside the sentence (together with the video's list), or, without one, when the sentence ends,
  after its `pad`. A film whose later sentence reveals a number keeps proving the earlier numbers were on screen
  when the voiceover said them. Any sentence but the first can carry one, with `actions` or a `sceneModule`; when
  the sentences carry every phrase, the video's `screenGuard` and the `checkScreen` can be left out.

### Scene actions

Each action is `{ "do": "<name>", …arguments }` and calls the Director method of the same name.
Optional arguments left out keep the Director's defaults.

| `do` | Arguments (default) | What it does |
| --- | --- | --- |
| `wide` | `scale` (`1`), `whoosh` (`false`) | camera on the whole screen |
| `tap` | `target`, `after` (`0.35` s) | scrolls the element into view if needed and taps its centre (clicks it on a desktop) |
| `type` | `text`, `perChar` (`0.13` s) | types into the focused element, one key at a time |
| `press` | `key`, `times` (`1`, up to 50), `perKey` (`0.13` s) | presses a key on the focused element: a Playwright key name such as `Backspace`, `Enter`, `Tab` or `ControlOrMeta+A` (Meta on macOS, Control elsewhere) |
| `fill` | `input`, `value`, `clear` (`true`) | taps `input[name=<input>]`, moves the camera onto it (1.55×; on a desktop at most what still fits the frame) and types the value. A value already in the field (a prefilled default, or one the app sets on focus) is selected and deleted on screen first, so `fill intentAge 50` over `45` ends as `50`; if the app puts a value back, the action fails. `clear: false` types after the old value (`4550`) |
| `blur` | | takes the focus off the active element |
| `focus` | `target` (one or many), `scale` (fits the element), `height` | camera on the element, or on the rectangle around several |
| `bring` | `target`, `top` (`140` px), `seconds` (`0.5`) | scrolls so the element's top edge stands `top` px from the top |
| `mark` | `name`, `target` (one or many) | remembers the rectangle, e.g. for an opening shot |
| `still` | `name` | remembers the current frame as the opening frame |
| `cue` | `name` (`sparkle`, `persona-out`) | an event on the film's timeline |
| `hold` | `seconds` (0-30) | lets the screen run |
| `until` | `word` | waits until the voiceover says this word of the sentence |
| `checkScreen` | | the screen guard, now: the video's `screenGuard` and the current sentence's |

A beat's `pad` (`0.35` s) is how long the screen holds after the voiceover ends the sentence.

A **target** is a locator descriptor with exactly one of these keys, plus `nth` (0 = the first match):

| Descriptor | Playwright | Options |
| --- | --- | --- |
| `{ "role": "button", "name": "Next" }` | `getByRole` | `name` (the accessible name), `exact` |
| `{ "text": "Your wealth today" }` | `getByText` | `exact` |
| `{ "label": "Age" }` | `getByLabel` | `exact` |
| `{ "testId": "exit-age" }` | `getByTestId` | |
| `{ "css": "label", "hasText": "I want to know" }` | `locator` | `hasText` |

`name`, `text`, `label` and `hasText` take a string (a case-insensitive substring; with `exact: true` the
whole text, case-sensitive) or a regex: `{ "regex": "^Next$", "flags": "i" }` (flags from `imsu`).
Without `nth`, a target that matches several elements fails while recording: add `nth`, or narrow it.

Actions cover what FIRE's film uses, not all of Playwright: no chained or filtered locators, no
`getByPlaceholder`, `getByAltText` or `getByTitle`, no role options beyond `name` and `exact`, no regex
`testId`; numbers stay in ranges that catch unit slips (`scale` 0.5-4, `after`, `perChar` and `seconds`
up to 10 s, `hold` up to 30 s, whole pixels for `top` and `height`). A scene that needs more is a
`sceneModule`.

What can be checked without a browser is checked when the config loads, by JSON path: an `until` word
the sentence does not say, a `hook.still` or `hook.shots[].mark` no action saves, an opening shot after
the first without the `word` it starts on, a scene without `checkScreen` while the video has its own `screenGuard`,
a film with no screen guard phrase at all, actions, a pad or a `screenGuard` on the opening sentence,
actions next to a `sceneModule`. The checks that span
sentences run once the rest of the config is valid, so fixing one round of errors can reveal the next.
An action that fails while recording names its path and the config file:

```text
✗ videos[0].beats[1].actions[2] (tap): sentence "age": getByRole('button', { name: /^Next$/ }) did not appear within 5 s. …
```

## Voiceover providers and cost

The voiceover goes through a `TtsProvider` (`src/voice/provider.ts`): `estimate(input)` is free and
needs no key, `synthesize(input)` returns the audio and the time of every word, or an error value.
`input` is `{ text, voiceId, model, language }`, and those four make the cache key
(`sha256({text, voice, model, lang})`, 16 hex characters). The tempo is applied at build time, so
changing it costs nothing.

| Run | What happens |
| --- | --- |
| the cache has `<video>/<key>.mp3` and `.json` (or, from 0.1.5 and earlier, `<key>.mp3` and `.json` in the cache root) | `voiceover: from the cache <key>, nothing spent.` |
| no cache, no `--commit` | `voiceover estimate (elevenlabs): 412 characters, at most 412 ElevenLabs credits.` and a dry-run line; no request is sent |
| no cache, `--commit` | the same estimate line **first**, a wait when the last paid recording is under `voice.minIntervalSeconds` old, then one paid request, the charge the provider reported (`voiceover: elevenlabs charged 175 ElevenLabs credits for 412 characters (the estimate was at most 412).`), then the files are written |

ElevenLabs bills per input character, at most one credit each; API plans may discount it, so the
estimate is an upper bound (FIRE_TRACKER paid about 0.42 credits per character). The real charge comes from the
`character-cost` response header; a provider that does not report one gets a line saying so. Providers available to `voice.provider`: `elevenlabs`. For tests, the
package exports `createFakeTtsProvider()` (deterministic audio, evenly spaced words, records its calls)
and `produceVoiceover({ cacheDir, input, provider, isCommit, pace, log })` (`produceVoiceovers` for a batch,
`waitForPace` for a project's own loop), so a project can test its films
without the network. A second real provider must add its id to the cache key, so that its recordings
never collide with ElevenLabs's under the same voice and model names.

### The cache layout

Each video keeps its recordings in its own folder, `<voice.cacheDir>/<video id>/<key>.mp3` and `<key>.json`, so a
reader sees which film a paid file belongs to. The key is unchanged from earlier versions, so nothing is recorded
again:

- A recording saved by 0.1.5 or earlier sits flat in `voice.cacheDir`. It is still found (the video's folder first,
  then the flat file), and `voice`/`all` print where to move it; `git mv` both files into the video's folder.
- When the script changes, the new recording lands next to the old one, and `voice`/`all` list the files in the
  folder the current script no longer uses. Delete them in git once no film needs them.

### Migrating FIRE_TRACKER's voiceover cache

FIRE's key hashed the same object with the language fixed to `pl`, and its words files have the same
format, so its paid recordings are reused as they are, with no re-keying and no new paid call:

1. Copy FIRE's voiceover folder (`<key>.mp3` + `<key>.json` pairs) into `voice.cacheDir`, ideally into the folder of
   the video each pair belongs to (`<voice.cacheDir>/<video id>/`); flat files are found too.
2. Set `voice.language` to `"pl"`, and `voice.voiceId` and `voice.model` (or a video's `voice`
   override) to the values FIRE used.
3. Run `softure-marketing voice <video>` **without** `--commit` for every video. Each must print
   `from the cache`; an estimate line means the text, voice or model differs from FIRE's, and nothing
   was spent.

### Upgrading to 0.1.12

- A 0.1.11 `marketing.json` works as it is. New: `crop.fill` and the step `flatten`. An app that frames one row of a
  card with its own capture styles (a `min-height` on the card, a dropped `border-top`) can move that frame to
  `marketing.json`.

### Upgrading to 0.1.11

- A 0.1.10 `marketing.json` works as it is. New: `hide` on entries (with the `hide` gate), `crop.top`, and the steps
  `open` and `hide`. An app that still captures its signed-in frames with its own browser test because it injects a
  print stylesheet, opens every `<details>` or trims a sideways chart can move that file to `marketing.json` too.
- `SCREENSHOT_GATES` lists the new gate `hide`; code that switches over `ScreenshotGate` exhaustively needs its case.

### Upgrading to 0.1.10

- A 0.1.9 `marketing.json` works as it is, with one new refusal: two files of one `shots` run with the same bytes
  (gate `duplicate`). A `colorSchemes` pair of a page that ignores the scheme now keeps the first file only; drop
  `colorSchemes` there, or give the page its other scheme.
- New: `signIn` (sign in once per run, optionally after a `prepare` command that seeds the account), `signedIn`,
  `steps` and `crop` on entries, and `{env:NAME}` / `{data:key}` placeholders. An app that generates its signed-in
  product frames with its own browser test (sign in, seed, check a seeded value is on screen, crop a card at a
  fixed ratio, compare the files) can move that to `marketing.json`.

### Upgrading to 0.1.9

- A 0.1.8 `marketing.json` works as it is. New: `beats[].screenGuard`, a sentence's own phrases, checked while that
  sentence is on screen. A film that moved its `checkScreen` to the last sentence because a later sentence reveals
  a number can move each number to the sentence that says it.
- A script that records fake voiceovers into a second cache with a copy of `marketing.json`, to rehearse scenes
  before paying, can go: `record <video> --placeholder` (from 0.1.8) does that without touching `voice.cacheDir`.
- `fill` replaces a value already in the field instead of typing after it: over a prefilled `45`, `fill … "50"` now
  records `50` (0.1.8 recorded `4550`). The old value is selected and deleted on screen, with a key sound for each
  key. A field that is empty records frame for frame as before. `"clear": false` keeps 0.1.8's behaviour.
- A new `press` action presses any key (`Backspace`, `Enter`, `Tab`, `Escape`, `ControlOrMeta+A`), `times` times, so
  a scene that shows a deletion key by key or submits with Enter needs no `sceneModule`. A scene module calls
  `d.press(key, { times, perKey })`; a hand-written `Director` needs the new method.

### Upgrading to 0.1.8

- Portrait social posts get their own templates: move a `headline-cta` entry with `size: [1080, 1350]` to
  `big-number` (one figure as the hero) or to a `carousel` slide. `headline-cta` and `headline-chart` render as
  before.
- A 0.1.7 `marketing.json`, its screenshots and the voiceover cache work as they are. New: `scrollTo`, `waitMs` and
  `storageState` on `screenshots[]` entries, `shots --page` for any page, `--placeholder` on `all`/`record`/`render`
  with `voice.placeholder`. An app that kept its own screenshot script for these can drop it.

### Upgrading to 0.1.7

- A batch of voiceovers is one command: `voice a b c --commit` instead of a shell loop. Paid calls are spaced by
  `voice.minIntervalSeconds` (default 60 s); set it to `0` to keep 0.1.6's back-to-back calls.
- A disclosure pasted into every caption moves to `social.disclosure` with `{persona}` for the name; delete it from
  the captions, or the posts carry it twice.

## Footage films

A footage film is cut from **filmed clips** instead of a screen recording: someone talking to camera, shot on a
phone, plus b-roll. The transcript decides the cut: filler words and long pauses go, captions follow the words,
music sits under the voice and ducks while someone speaks. The only running cost is the provider's credits.

```bash
softure-marketing footage <film>                     # probe -> normalize -> transcribe -> cut -> render -> posts
softure-marketing footage <film> --commit            # the same, paying for the transcript (and isolation, music)
softure-marketing footage <film> --placeholder       # a free rehearsal on each clip's script
softure-marketing footage <film> --step=transcribe   # the transcripts only
softure-marketing footage <film> --step=cut          # the EDL again from the transcripts (overwrites edl.json)
softure-marketing footage <film> --step=render       # the EDL as it is, maybe edited by hand
```

```jsonc
"footage": [
  {
    "id": "founder-intro",
    "title": "Why we built it",
    "language": "pl",
    "clips": [
      { "id": "talk", "source": "clips/IMG_0412.MOV", "trim": { "start": 1.2 } },
      { "id": "desk", "source": "https://example.com/b-roll/desk.mp4", "role": "broll", "fit": "blur" }
    ],
    "isolateVoice": true,
    "pauseSeconds": 0.6,
    "maxSeconds": 45,
    "music": { "prompt": "warm acoustic guitar, calm", "duckedVolume": 0.08 },
    "transitions": { "jump": "cut", "clip": "fade" },
    "edit": { "fadeFrames": 8, "kenBurnsPercent": 3 },
    "captionPreset": "all",
    "endCard": { "headline": "Try it free", "url": "example.com" },
    "speech": { "declick": "gentle" },
    "loudness": { "target": -14, "truePeak": -1 },
    "cover": { "at": 2.5 }
  }
]
```

- **Clips** are local files (relative to `marketing.json`) or `http(s)` URLs, downloaded once into the build
  folder. `role: talk` (the default) is cut by its words; `role: broll` is kept whole. `fit` fills
  a frame of another aspect with a `crop` or a `blur` (the whole picture over a blurred copy); `auto` crops within
  15 % of the frame's aspect. `trim` picks the part of the clip. `script` is only for `--placeholder`.
  `tempo` (0.5 to 2, 1 by default) plays the clip faster or slower with its pitch kept: see "Clip tempo" below.
- **Probe and normalize:** every clip is probed first (all problems reported before anything is paid for), then
  made into one intermediate format: the film's frame (`format`: 9:16 1080×1920, 1:1 or 16:9) at 30 fps, upright
  (a phone's rotation applied), SDR BT.709 (HDR from PQ, HLG or Dolby Vision tone-mapped with zscale, so an iPhone clip
  is not washed out), 48 kHz stereo sound (silence for a clip without). A clip is normalized again only when it or
  its settings change. With `normalizeCacheDir` (a folder, or a function naming one per clip) the normalized clips are
  shared across films: a clip the build lacks is taken from there when it holds the same source bytes (SHA-256) with
  the same trim, fit and frame, as a hard link (a copy across file systems), and a clip normalized now is stored there
  (`PreparedClip.normalizeCache` says `hit` or `stored`). The app owns the folder and removes an entry with its clip. A
  step that only looks at and listens to the clips before the cut is known (contact sheets, motion, transcripts) can
  pass `frame: getStudyFrame(film)` (540 wide for 9:16 by default): light copies at a smaller frame of the same shape,
  under their own stamp and cache key, so a draft or a render later normalizes only the clips its cut uses at the
  film's frame. Frames are dropped to 30 fps and scaled to the frame (covered and cropped, or fitted for the
  blur) before the HDR tone map, so it runs on frame-sized pictures. The tone map is the Hable curve applied through
  a 3D LUT (`lut3d`, 65 points, 16-bit): the first HDR clip of a transfer makes the LUT once in the build's `clips/`
  folder (`tonemap-v1-<transfer>.cube`, about 7 MB, 0.2 s) by running the float chain over every lattice point.
  Colours outside BT.709 are clipped per RGB channel.
- **Transcript:** ElevenLabs Scribe (`scribe_v2`) with a time for every word, in `language` (default
  `voice.language`). With `isolateVoice`, ElevenLabs Voice Isolator cleans the voice first and the film speaks with
  the cleaned voice. Both are paid, keyed by the clip's bytes, trim and settings, and cached in
  `<voice.cacheDir>/<film>/` (`<key>.transcript.json`, `<key>.isolated.mp3`): commit them, a re-render never pays twice.
- **Key terms:** `keyTerms` (e.g. `["Acme Cloud", "Zakopane"]`) lists names and brand words Scribe should spell as
  given (keyterm prompting, sent as one `keyterms` field per term). Scribe v2 takes up to 1000 terms of at most 50
  characters and 5 words each (`SCRIBE_KEYTERM_LIMITS`); the list is trimmed, deduplicated and sorted
  (`normalizeKeyTerms`), and a term over a limit stops the run before anything is paid for. Key terms are part of the
  transcript's cache key only when there are any, so adding them buys the transcript once more and a film without
  them keeps its cache. Keyterm prompting is billed on top of the transcription: ElevenLabs lists Scribe at $0.22 per
  hour and keyterm prompting at $0.05 per hour more (API pricing page, checked 2026-11-03).
- **Cut (EDL):** `fillers` (default per language: Polish `yyy`, `eee`, `yhm` and more; English `um`, `uh` and more,
  compared without case, punctuation and repeated letters) are cut out, a silence longer than `pauseSeconds` is cut,
  `padSeconds` stays around every cut, `maxSeconds` caps the length. The result is
  `<output.buildDir>/<film>/edl.json` ([JSON Schema](schema/edl.schema.json), version 2): segments
  `{ id, clip, start, end, transition, motion, audio?, caption? }` in order. A talking segment's `id` is the sentence it starts
  with (`s4`, `s4.2` for its second part), b-roll is `r1`, `r2`… Check or edit it (drop a segment, move one, change a
  `transition` to `cut`, `fade`, `zoom` or `whoosh`, give a segment `audio: { clip, start, end, ownVolume }` to play
  another span's sound under its picture: a J- or L-cut, or b-roll over speech with its own sound muted or at
  `ownVolume`, give a segment `caption: { bottom }` or `caption: { top }` (px of the film's frame) to move the caption
  box for the captions that start in it, so they clear what the frame shows low down; or add
  `captionRanges: [{ from, to, bottom? | top? }]` in film seconds to move it only for the captions said in that
  stretch, over the segment's box, when something shows for part of a segment) and render with `--step=render`; a plain `footage` run keeps an EDL that is there, `--step=cut` writes
  it afresh and prints the sentences it would suggest dropping (retakes, false starts, cut-off sentences). A version 1
  file is still read, with generated ids.
- **Overlays on words** (issue #1200): `edl.json` may carry `overlays[]`, small accents of a hand-edited reel placed by
  the app's editor over the transcript. Each is `{ kind, at_word | at, duration, text?, items?, anchor?, style? }`:
  `at_word: { text, occurrence? }` names a word of the cut (compared without case and punctuation, the first time it
  is said unless `occurrence` says otherwise; its start after the cut is the overlay's start), `at` a film second;
  `duration` is 1-8 s (a list with `item_words` or `item_at` up to 8 s after its last point, since 0.41.0). The kinds: `punch_in` (an emphasis zoom of the picture to 108, 112 or 115 % by `style.size`
  `s`, `m`, `l`, eased in and back out; not a cut transition), `keyword` (one word or number beside the subject, up
  to 24 characters), `lower_third` (a place or a name just above the captions, up to 40), `list` (2-4 points of up to
  32 characters), `arrow` (pointing at `anchor: { x, y }`) and `highlight` (marking `anchor: { x, y, width, height }`),
  in px of the film's frame. Colours and fonts are the brand's (the card in `background`, its text in `foreground`,
  the dot, arrow and marker in `accent`; the keyword in the heading font), `style.size` and `style.side` (`left`,
  `right`) are the only knobs. The render draws them from markup vendored into the kit (no network) and the draft
  draws them in the same place at the same time (the cards, a straight arrow, the marker's outline, the punch-in
  zoom). Before anything is rendered, `resolveEdlOverlays` refuses with a reason per overlay: a word the cut never
  says, an overlay running past the cut or across a cut that changes the shot (since 0.26.0 an overlay other than a
  `punch_in` runs on across a jump cut: the same clip, a plain `cut`, no Ken Burns zoom, the same caption box;
  `findShotBreak` names why a cut ends the shot; since 0.68.0 a text overlay, `VOICE_SPANNING_KINDS`, also runs on
  across the cuts between shots that fall inside one sentence of a voice laid under the pictures, the film's
  `overlayVoiceSentences` in film seconds, as long as every cut it crosses lies in the same sentence and the caption box
  stays; `findVoiceCutSentence` names the sentence of a cut and `findOverlayRoomEnd` how far an overlay may run), two
  on screen at once, two starting
  closer than the film's `overlayMinSpacing` (the app's budget, e.g. 8), a text overlay that does not fit between the
  platform safe zone and the captions, an anchor outside the safe zone or on the captions, a `punch_in` inside a zoom
  cut's ease or (since 0.46.0) a stutter's wide frames. Since 0.46.0 a `punch_in` multiplies its segment's own zoom
  (a camera's framing or move, a Ken Burns zoom, a stutter's tight framing) instead of being refused on it, its scale
  lowered so the peak stays within `MAX_CAMERA_SCALE` (1.6); the render sets a moving zoom times the punch-in at every
  frame (`getComposedScaleSets`), the draft's `zoompan` multiplies them alike. An EDL without `overlays` renders
  exactly as before.
- **Travel overlays and style knobs** (0.24.0): five more kinds. `hook_title` (the hook's question or title at the
  top of the frame, up to 64 characters on one or two lines, with an optional `place` label above it drawn with a pin,
  e.g. "Hanoi, Vietnam"; it may stay up to 180 s and across cuts, does not count against one overlay at a time or
  `overlayMinSpacing`, but nothing drawn while it shows may sit on it), `search_bar` (a rounded search field with a
  magnifier whose query, up to 40 characters, types in letter by letter), `place_card` (a big place title, up to 28
  characters, with an optional one-line `subtitle`), `counter` (a `value` with up to two decimals counting up from
  `from`, 0 by default, eased, with an optional `unit`, grouped as the brand's locale writes numbers) and
  `date_stamp` (a day or a date with an optional `place`, small, in a top corner). Every overlay takes optional
  knobs in `style`, each checked against its kind: `size`; `side` (keyword, lower third, list, date stamp; a lower
  third without one sits on the frame's axis, as the captions do, since 0.59.0);
  `position` (`top`, `middle`, `bottom` of the room above the captions: keyword, search bar, place card, counter;
  `top` or `bottom` for a lower third; `top` or `middle` for a list); `entrance` (`fade`, `slide`, `type` for text
  kinds, `none`, and since 0.31.0 `pop`, `rise`, `blur`, `wipe`; never a bounce; without it the kind's own); `typing_speed` (4-40 characters per second, 14
  by default) for a typed text; `colors: { card, text, accent }` (`#rrggbb`, each in place of the brand's). Missing
  knobs keep the kinds' defaults, so a stored EDL reads and renders as before. Titles, keywords and numbers are drawn
  in the brand's heading font, labels, lists, the search query and the stamp in its new optional interface font
  (`brand.fonts.interface`, the body font without one); the glyph check reads each text against its own font. The
  draft draws the same cards (a rounded card, the pin, the magnifier, the text typing in, the number stepping up).
- **An overlay on a point of the frame** (0.60.0): `style.center: { x, y }` (px of the film's frame) centres the card
  of any drawn kind but an arrow, a highlight, a sticker and an object box (they sit on their `anchor`), and a
  shrink's window, on that point, in place of `position`. The card keeps its size, stays inside the platform safe zone
  (a shrink's window inside the frame) and is refused on the caption rows unless `captions_yield`; the render and the
  draft move it alike (`moveOverlayTo`). Without it the kind's own place.
- **The card an overlay draws** (0.25.0): a keyword, a lower third and a list are placed in the whole width they may
  take (`box`), but the card shows only round its text. `getDrawnOverlayCard(overlay)` answers that card in px of the
  frame: its widest line by `estimateTextWidth` plus its padding, on its `side`, as tall as its box (every other kind:
  `getOverlayBounds`; a `punch_in`: null). The draft draws exactly this card (rounded, 0.42 em, its text inside the
  padding on its side, a list's points on the render's line height), so an app reporting where an overlay sits (does
  it cover a face?) reads the box the frame shows.
- **Brand style** (0.27.0): `brand.style` (`BrandStyle`: `cornerRadius`, `padding`, `shadow`, `border`, optional
  `captionCornerRadius`) gives every box one look: the caption pill, the overlay cards (a search bar stays a pill), the
  end card's button and, with `PhotoCoverInput.cornerRadius`, the cover's pill and kicker box. An overlay's own
  `style.corner_radius` wins for its card. The draft measures a caption chunk with the draft font's advances
  (`createDraftTextMeasure`) and draws the pill, its shadow and its border as rounded drawings that fit the text.
- **Title cards fitted and centred** (0.28.0): a hook title and a place card take `style.align` (`center`, the default,
  or `left`) and a place card `style.subtitle_size` (`s`, `m` about 55 % of the title, the default, or `l`; never
  under 44 px of a 1080 px frame unless a long subtitle must shrink to fit). A title wraps to two balanced lines
  (`wrapOverlayTitle`) and shrinks by 10 % steps, at most three, before it is refused. A centred typed title shows
  only what is typed, centred in a card that keeps the whole title's width, in the draft and the render alike.
  `brand.style.padding` pads every overlay card (`resolveEdlOverlays({ style })`, `getOverlayPadding`), and
  `getTitleContentBox` answers where a title's text block sits in its card.
- **Entrances and exits** (0.31.0): `style.entrance` also takes `pop` (92 % to 100 % with an ease-out, never past its
  size), `rise` (up from 5 % of the frame's height with a fade), `blur` (from a slight blur to sharp) and `wipe` (the
  card revealed from the left under an accent panel, then its text), on every kind with a card. `style.exit` (`auto`,
  the default, mirrors the entrance; `fade`, `slide` down and out, `none`) and `style.easing` (`smooth`, the default,
  or `snappy`: 0.7 as long, `expo.out`) shape the way out and the curve. Per kind: a list's `style.stagger` (its
  points one by one, spaced automatically) or `item_words` (one transcript word per point, each point on its word; since 0.40.0 a point's word and its
  `occurrence` count from the list's start, the whole cut only for a word the list never reaches) or `item_at` (the
  film second of each point, for a caller that reads the words itself); a point never comes in before the one ahead of
  it, and once a later point is in, every earlier one carries its tick (0.40.0);
  a place card's `style.pin` (`none`, `static`, or `drop`: an accent pin above the title that falls a little and
  stops) and `style.subtitle_delay` (0-0.6 s; pin first, then the title, then the subtitle); a keyword's
  `style.underline` (an accent bar drawn under the word once it is in). The motion lives in one model
  (`getEntranceMotion`, `getExitMotion`, `getEntranceScaleAt`) that the render's tweens and the draft's tags both read;
  the soft pill of a keyword, a lower third and a list without an entrance now eases out without overshoot. The draft
  draws a pop about the card's middle, a rise and a slide as moves, a blur, a wipe as clips, and the parts that come
  later from their own seconds.
- **List layouts** (0.33.0): a list's card comes in with its first point and grows to each next one as it comes in
  (eased out, no overshoot), so it never stands empty or sized for the whole list from the start. Without
  `style.side` its card sits in the middle of the room it may take, its lines centred and without bullets; with a
  side it keeps its side and bullets. `style.list_layout` (`OVERLAY_LIST_LAYOUTS`): `stack` (the default), `chips`
  (each point its own small card in one centred row, entering in turn; the chips shown so far are always a row of
  their own on the frame's axis, the earlier ones easing aside as each next point comes in (0.39.0); a row too
  wide shrinks like a title, three 10 % steps, and an asked row of chips keeps shrinking down to
  `LIST_CHIP_MIN_FONT_SIZE` (36 px at 1080 px wide, since 0.38.1), in the span centred on the frame down to
  `LIST_CHIP_CENTRED_MIN_FONT_SIZE` (32 px, since 0.39.0), before it is refused) or `auto` (chips when they fit one
  row, else the stack). A resolved list carries `isCentred` or `chips` (each chip's box in the full row) and
  `chipAxis`; `getDrawnOverlayCard` answers the full row's box, `getListCardsByItem` the drawn boxes after each point,
  `getListStops` the step shown from each distinct second and `getListItemTimes` each point's second.
- **Centred on the frame, chips as a countdown** (0.38.0): every centred overlay is centred on the frame's axis, as
  the captions are, not on the safe zone whose sides differ (`getCentredLeft`); a card too wide for the span centred
  on the frame is measured again in it, and only one that never fits keeps the whole zone. Chips come in one by one,
  each with a numbered accent badge; when the next point comes in, the earlier chip steps back (fainter point, a tick
  in place of its number) and the newest leads (`getChipCoveredTimes`, `getChipParts`). A note without a side sits on
  the axis, leaning half as much.
- **Keyword alignment** (0.34.0): a keyword takes `style.align` (`OVERLAY_KEYWORD_ALIGNS`: `left`, `center` or
  `right`) in place of `style.side`: its card on the left, in the middle of the room it may take (its text centred,
  also while it types in) or on the right; giving both is refused. Without either it stays on the right. A resolved
  keyword carries `isCentred`, and `getDrawnOverlayCard` answers the card where it is drawn. A title still aligns its
  lines `center` or `left` only.
- **Text devices** (0.35.0): two more kinds and two knobs, each meant to look made by hand, never generated.
  `note` (up to 72 characters, at most four lines, on its `side`, `top` or `middle`): a `card` (`style.note_style`,
  the default) is a slightly tilted paper card with a torn bottom edge, handwritten in the kit's own `HAND_FONT`
  (Caveat, OFL, shipped in `fonts/`), each word coming in as it is said (matched in order against the cut's words,
  `timeNote`; spaced over the first half when none is said); a `strip` is a torn strip of paper that grows in and
  types its text in capitals in the heading font. `style.tick` draws a hand-drawn tick after the last word.
  `end_word` (up to 16 characters, 0.5-2 s): one big handwritten line at the top of the room, white with a soft
  shadow, no card, shrunk to fit or refused; like a hook title it may cross cuts and does not count against one
  overlay at a time, one title at the top at a time and nothing may sit on it (`isTitleBand`). `style.backdrop`
  (`card`, the default, or `highlight`) on a keyword or a hook title draws a tight highlight mark in the card colour
  behind each line instead of a card (with a typed entrance it widens with each letter; refused with `underline`).
  `style.entrance: "drop"` (keyword, hook title, end word; the end word's default) brings the letters in one by one,
  each falling a little from above with a small turn and an ease-out, never below its line (`getDropOffsetAt`). The
  render copies the hand font to `assets/fonts/hand.ttf` only when a note card or an end word needs it
  (`isHandFontNeeded`); the draft copies it next to its caption font and sizes it so its letters match the render's.
  Handwriting is measured from the font itself (`measureHandText`), a strip's capitals by their own wider average.
- **Transitions and look:** `jump` (a cut inside one talking clip) and `clip` (between clips) are hard cuts by
  default; `zoom` punches in by `edit.zoomPercent` (105-112, default 108) and back out on the next, `fade` lasts
  `edit.fadeFrames` (default 10 at 30 fps), `whoosh` is a cut with the `sfx.whoosh` sound. B-roll stays still unless
  `edit.kenBurnsPercent` (up to 5) zooms it; the end card plays its whoosh only with `edit.endCardWhoosh`.
- **Drawn transitions and the stutter:** `whip` (14 frames: the outgoing shot slides left under a growing horizontal
  motion blur, the incoming one slides in from the right and lands from 110 %), `card` (13 frames: the incoming shot
  grows from a small tilted card with rounded corners to the full frame) and `paper` (12 frames: a paper grain settles
  over the outgoing shot, then a torn edge opens from the middle) play the outgoing segment on under the incoming one,
  as a `fade` does, and are drawn by one filter builder (`buildDrawnTransitionFilters`) in the draft and in the
  render's picture, so both show the same frames. The paper's grain and tear are made in code (ffmpeg noise, a sum of
  sines). No sound is added. `stutter` shows the incoming segment's first 5 frames at the full frame, then its still
  camera framing (or 150 %). A drawn transition needs a segment longer than its frames, a stutter one longer than 5
  frames and no moving camera or Ken Burns zoom (`validateEdl`). The paper costs the most (about 8 s of ffmpeg at
  1080x1920); the per-segment composition without a picture plays a drawn transition as a plain cut.
- **More drawn transitions (0.48.0):** `zoom_blur` (10 frames: the outgoing shot zooms in to 130 % under a growing
  blur, the incoming one settles back from it), `slide` (12 frames: the incoming shot slides in over the outgoing one),
  `push` (12 frames: the incoming shot pushes the outgoing one out), `glitch` (6 frames: 3 of each shot, shifted
  sideways and split into colour channels, the last one clean), `light_leak` (14 frames: a warm flare from the top
  left corner over a dissolve), `spin` (12 frames: a turn away up to 12° and back, zoomed just enough to keep the
  corners filled, blurred about the cut) and `match_cut` (8 frames: the incoming shot starts moved so its subject lies
  on the outgoing one's and eases home while it fades in over 7 frames). A segment's `direction` (`left`, the default,
  `right`, `up`, `down`) steers a `slide` or a `push`; its `match` (`{ from: {x, y}, to: {x, y} }`, fractions of the
  frame: the subject on the outgoing shot's last frame and on the incoming shot's first one) places a `match_cut`;
  without it the match cut is a short dissolve. `validateEdl` refuses a `direction` or a `match` on any other
  transition. Each is a sound-effect moment of its own (`SOUND_EFFECT_MOMENTS`).
- **Split screen (`split3`):** a segment's `split` stacks three shots in horizontal bands, to compare three places:
  `{ layout: "split3", bands: [{ clip, start, label, focus? }, ×3] }`. Each band plays its clip from `start` for the
  segment's length, scaled to cover the band and cropped at `focus` (0 its top, 1 its foot, 0.5 by default); the
  segment's sound stays its own (`clip`, or `audio`). A short handwritten label (the kit's hand font, at most 24
  characters and half the frame's width) and a drawn curved arrow point into each band, zig-zagging (top band low on
  the left, middle band high on the right, bottom band high on the left) with a thin line between the bands. The
  labels, arrows and lines are one SVG layer (`getSplitLayerSvg`) rasterised by resvg at each path's size
  (`renderSplitLayerPng`) and laid over the bands by one filter builder (`buildSplitScreenFilters`) in the draft and the
  render's picture, so both show the same picture. A split holds still (no camera, Ken Burns, zoom or stutter), is not
  the cut's last segment, and the segment after it starts on a plain cut (`validateEdl`); overlays keep off it
  (`resolveEdlOverlays`). With caption bounds, `validateEdl` also asks for the segment's own caption box clear of the
  labels: `getSplitCaption(frame)` puts the captions in the lower half of the middle band. The per-segment composition
  without a picture cannot show one and throws.
- **Panels (several clips in one frame):** a segment's `panels` plays one to three clips at once, each in its own
  rectangle on a canvas, to put two shots on one screen (before and after, a view and the face reacting to it, two
  places): `{ layout, panels: [{ clip, start, focus?: { x, y }, box?: { x, y, width, height } }], canvas?, gap?,
  radius?, border?, corner? }`. Named layouts place them (`getLayoutBoxes`): `single` (one 16:9 panel centred),
  `stack` (two 16:9 panels top and bottom, centred as a group), `side_by_side` (two vertical halves), `pip` (a small
  9:16 panel in a `corner`, default `top_right`, over a full-frame first panel) and `split` (three equal full-width
  bands, the split screen's own bands without its labels). A panel's `box` (px of the film's frame) replaces its slot.
  Each clip is scaled to cover its rectangle and cropped at `focus` (fractions of the shot, the middle by default), so a
  horizontal shot fills a 16:9 panel without bars. The canvas is a colour (`{ kind: "color", color: "#rrggbb" }`, black
  by default; an app passes its brand's) or a blurred copy of one panel's shot (`{ kind: "blur", panel }`); `gap`,
  corner `radius` and `border` (`{ width, color }`) are off by default. The segment's sound stays its own (`clip`, or
  `audio`); the panels' pictures are silent. One filter builder (`buildPanelsFilters`) draws them in the draft (boxes
  scaled from the film's frame, `scalePanelBox`) and in the render's picture, so both show the same picture. Panels
  hold still, are not the cut's last segment, the segment after them starts on a plain cut, and a segment is a split or
  panels, not both (`validateEdl`). Each panel opens a decoder (`countSegmentDecoders`, counted by
  `estimateFootageDraftMemory`): a 30 s 1080x1920 piece of two panels took 14 s and 344 MB at peak against 10 s and
  279 MB for one shot (veryfast, two threads); with rounded corners, a border and a blurred canvas 21 s and 388 MB.
  The per-segment composition without a picture cannot show them and throws.
- **Panels that move (layout steps and an exit):** a panels span can change its layout over time, off unless set.
  `steps` (at most 12, in order, each after the one before ends) go at `at` (seconds into the segment) to a named
  `layout` or to `boxes` (a rectangle per panel, or `null` for one still hidden), over `frames` (3 to 12, default 5)
  with `easing` `linear_out` (constant speed, a short ease-out; default) or `ease_in_out`; neither passes its target.
  Each panel `follow`s by `move` (its window and picture translate together) or `reveal` (its picture stays pinned and
  its window grows or shrinks; a hidden panel grows from an `edge` of its new rectangle, `top` by default). A span may
  hold more panels than its first layout: the extra ones start hidden and a step reveals them, so an uneven run of
  small steps that ends on a full layout is a stepped reveal, and one step a plain layout change. `exit` makes one
  panel leave after the steps (`cut`; `slide` past an `edge`, `left` by default; `shrink` to its centre) while the
  others `stay` (default), move to the frame's `center` over the same frames, cut to the `full` frame when the exit
  ends, or `grow` into the full frame over the exit's frames (the last two with one panel left). A grow draws the
  panel's whole shot scaled from its window's crop to the frame's and its window opening to the frame on every frame
  (`PanelPose.cover`), over the panels, so it starts on the panel's own picture and lands on the full frame's without a
  jump; the next segment, on a cut, continues from the full frame. `motion: { frames, easing }` sets the span's defaults. A panel's picture is cropped once at
  its largest window (or its own `size`, for a reveal that stops short), so nothing zooms during a step; every window
  and picture position is worked out per frame in even px of the film's frame (`getPanelsMotion`) and drawn as an
  alpha mask moved by `overlay` expressions on the segment's frame, by one builder for the draft (scaled) and the
  render's picture (`buildPanelsPicture`), locked on every frame of every step in `footage/panel-motion.test.ts`.
  A panel's `hold` (seconds into the segment) shows its first frame (its shot at `start`) as a still that long, then
  plays from `start`, still or moving, so a panel can wait on a frame until its moment (`getHoldFrames`); its clip needs
  only what plays after the still, and a hold past the segment is refused.
  `validateEdl` refuses steps out of order or past the segment, a step that hides a shown panel, a hidden panel
  entering by a move, a window that leaves its picture, the last panel leaving, `full` with more than one panel left,
  and `radius` or `border` with motion (square, unlined panels only for now). A 30 s 1080x1920 piece with six steps and
  an exit took 17 s and 400 MB at peak against 9 s and 350 MB for still panels (veryfast, two threads).
- **Overlays on a panel, one line across the room:** an overlay's `panel` (a keyword, lower third, list, place card,
  counter or note) sits in that panel's rectangle of the panels segment it starts in: the rectangle is its room (its
  `position`, `side` and `style.center` read inside it, the platform safe zone and the caption band cut to it), its
  type still sized by the film's frame (`findOverlayPanelBox`). The panel must show and hold still from the overlay's
  start to its end, inside the segment. `style.fit: "width"` (a keyword or a place card, in place of `size`) sets the
  text on one line across its room, the type size worked out from the text (`getFittedFontSize`, at most 1.5 times
  the kind's `l`, refused below 0.75 times its `s`). Both are off unless set; the draft and the render draw the
  resolved overlay alike.
- **Smooth cuts on handheld footage:** three options for cuts that do not jump, all off by default.
  - `edit.zoomEaseFrames` (0-15, 3-5 reads naturally) eases a `zoom` cut into its scale over that many frames, from
    the scale on screen before the cut (in and back out), in the render (a `power1.out` tween) and the draft alike.
    A `kenburns` segment keeps its own slow zoom and is not eased.
  - `edit.cutAudioFadeMs` (10-100, default 20) is the speech track's fade at every cut; `edit.cutAudioCrossfade`
    turns the dip to silence into a cross-fade of that length centred on the cut: each side plays on half the fade
    into its source (silence where the source ends), so the track keeps the cut's length and every word stays under
    its picture.
  - `transitions.jump: "auto"` looks at each jump cut when the cut is built: the last frame before it and the first
    after it, from the normalized clips, are shrunk to a 48×48 gray thumbnail and compared (the mean absolute
    difference, 0-1). Below `transitions.autoThreshold` (default 0.08) the cut gets a `zoom` (the same shot, a
    removed pause), from it up a `fade` (the camera moved). `--step=cut` prints each cut's measure and writes them to
    `cuts.json` next to the EDL; the EDL holds the chosen transitions, so a hand edit stays as set and a render never
    measures again. Cuts between clips keep `transitions.clip`. For a short dissolve set `edit.fadeFrames` to 4-6.

  ```json
  "transitions": { "jump": "auto", "clip": "fade" },
  "edit": { "zoomPercent": 110, "zoomEaseFrames": 4, "fadeFrames": 5, "cutAudioFadeMs": 40, "cutAudioCrossfade": true }
  ```
- **A segment's camera:** an EDL segment may carry `camera: { from, to, ease, seconds?, anchor? }` (`camera.ts`):
  the framing it is shown at (1 is the full frame, up to `MAX_CAMERA_SCALE` 1.6) and a slow move over it, a push-in
  (`from` below `to`), a pull-out or a settle (`from` above `to`); `ease` `linear` keeps one speed, `out` slows down
  (`power1.out`); `seconds` ends the move early and holds; `anchor` (fractions of the frame, e.g. the face's centre) is
  the point the zoom keeps still, so the crop never leaves the source frame. The draft (`zoompan` or a crop about the
  anchor) and the render (a GSAP tween with the anchor as `transform-origin`) draw it alike; captions and overlays are
  drawn over the moved picture. A camera is refused beside a Ken Burns zoom or a zoom cut, ends a shot for overlays
  (`findShotBreak`) and takes no `punch_in`. A `fade` segment may set its own `fadeFrames` (1-30) over the film's.
- **Music:** `file` (local), `prompt` (ElevenLabs Music, instrumental, the film's length) or `fromVideo` (ElevenLabs
  Video to Music, scored to the cut itself, with `description` and `tags`). Generated music is paid and cached the same
  way. It plays at `volume` and ducks to `duckedVolume` while someone speaks, from the word times, with a fade in and out;
  `attack` (default 0.25 s) and `release` (default 0.5 s, both 0-5 s) set how long it takes to go down before speech
  and to come back up after it.
  A `file` must be one of `MUSIC_FILE_TYPES` (`.mp3`, `.m4a`, `.aac`, `.wav`, `.ogg`, `.oga`, `.opus`, `.flac`, and
  the video containers `.mp4`, `.m4v`, `.mov`, `.webm`, whose sound becomes the bed) and hold an audio stream: the run
  probes it right after the clips and stops before anything is paid for when it does not. A file stored without an
  extension (a `@softure-ai/files` storage key) takes its original name and content type on the film's source,
  `{ kind: "file", path, fileName, contentType }`; with neither, the type check is skipped and the probe alone decides.
- **Captions** (`captions`, default true) are the transcript's words in film time: `captionStyle: "phrase"` (the
  default) shows 2-6 words of plain text with a soft shadow, `"highlight"` the pill that lights each word in the
  brand's caption colours. `captionHighlightStyle` picks how the word being said lights up: `"text"` (the default)
  colours it `captionHighlight`; `"box"` sets it on a rounded box of `captionHighlightBox` (0.15 em past the word on
  each side, radius 12 px, the line's layout unmoved) with its text in `captionHighlightText`, for the same 0.32 s, in
  the render and the draft alike. Both box colours are then required (a film without them stops before anything is
  rendered); `getCaptionHighlightContrast(colors)` returns the lit text's contrast on its box and the box's on the
  pill, so the app can warn (the kit never changes the colours). `"underline"` keeps the word in `captionText` and
  draws a bar of `captionHighlight` under it (0.09 em thick, 1 em below the line's top) for the same 0.32 s.
  `"ribbon"` cuts its cards like the highlight pill and lights no word: its words in bold capitals of the brand's
  locale (`toCaptionDisplayText`), each wrapped line on its own flat strip of `captionBackground` (0.1 x 0.32 em
  padding, 6 px corners) in `captionText`, the lines 1.42 font sizes apart, the whole block turned
  `captionRibbonTilt` degrees about its middle (counter-clockwise positive, -10 to 10, default 4), in the render and
  the draft alike (`CAPTION_RIBBON`). A turned block dips below its foot: `getRibbonCaptionExtent` says how far, for
  an app that keeps captions off a face.
  `captionEntrance` sets how a highlight pill (or a ribbon) enters in the render: `"none"`, `"fade"` or `"pop"` (it grows from 96 %
  to 100 % while it fades in, `power2.out`, never past its size), 0.16 s each; without it, a 14 px rise while it fades
  in (`getCaptionEntranceTween`). `layout` moves their box per format; `captionPreset` (`reels`, `shorts`, `tiktok` or `all`)
  keeps a 9:16 film's captions inside that platform's safe zone (`CAPTION_SAFE_ZONES`, the margins its own buttons and
  text cover): the box is anchored by its foot at the zone's bottom margin and grows upwards. `captionMaxLines` (1-4)
  shrinks a longer card's font in the render, to 70 % of the box's size at most (`CAPTION_MIN_FONT_SCALE`), until it
  fits; the draft keeps its size. A card never ends on a word that keeps with the next: `captionKeepWithNext` (compared
  lower-case; `[]` keeps numbers only), else the language's `DEFAULT_CAPTION_KEEP_WITH_NEXT` (Polish one-letter words
  and short prepositions, English articles), and every number; a full card hands that word to the next card, and a
  pause after it does not end a phrase. The cards are cut in film time, so this holds across a cut too
  (`getFootageCaptionChunks`). `captionMaxWords` sets the words a card aims at (default 4 for `highlight`, 6 for
  `phrase`); `captionMinWords` (2: never a one-word card) evens out a short card: it joins the card before it when the
  join holds at most one word over the target and `captionMaxCharacters` (what fits the box's width), otherwise words
  move over from the card before (`balanceCaptionGroups`); without it, cards stay as cut. `captionBreakOnSentence: true` starts every sentence on a new card: a card
  ends after a word ending in `.`, `?`, `!` or `…` and where the words' `sentence` id (`TimedWord.sentence`, an id the app
  gives, kept by `remapWords`) changes, and evening out never crosses a sentence (`isSentenceBreak`). The caption text metrics are exported (`CAPTION_LINE_HEIGHT`,
  `CAPTION_PILL_PADDING`) for an app that sizes the box itself. Before the render the caption and end-card fonts are checked against the film's words: a letter no
  file of the brand font draws (an accented letter outside a Latin-only subset) stops the run with the letters it lacks. The **end card** follows the cut over its last
  frame. `social.posts` may name a footage film; its `posts.md` carries no persona disclosure.
- **End card (`endCard`, issue #1173):** no speech plays under it; the music plays on. Two layouts:
  - `"full"` (the default when `layout` is left out): the brand row, `headline`, the `url` pill and the `note`, for
    `seconds` (1-3, default 3; a shorter card plays its entrances faster, so every line is on screen before the end);
  - `"logo"`: a short brand card, `{ "layout": "logo", "line": "Follow for more", "logo": "brand/mark.png" }`. The
    brand's background fades in over the last frame in `fadeSeconds` (default 0.2), with the logo (its own `logo`, an
    `.svg` or a `.png` with alpha; else `brand.logo`; else the brand name) and the optional `line` in the heading font,
    inside the 9:16 platform safe zone (the film's `captionPreset`, `all` without one; `getLogoCardBox`). An SVG fills
    a 720×480 box as a vector; a PNG is never drawn past its own pixels, so give it at least the size it should show at
    1080×1920. It lasts `seconds` (1-3, default 1.5), and the music fades out over the whole card to the film's end.
  The film's length is the cut plus `getEndCardSeconds(endCard)` (`getFootageFilmSeconds`), the final loudness pass
  (`mixLoudness`) covers the card, and the glyph check covers the card's line. The end card's pop plays only when it
  starts before the film's end.
- **Paying:** without `--commit` a run that needs a paid call prints each one (speech to text, isolation, music) with
  the seconds billed and stops; nothing is sent. `--placeholder` rehearses without any paid call: a transcript from
  each talking clip's `script` (its words spread evenly over the clip), no isolation, no generated music (a local
  music file still plays). It writes `edl.placeholder.json` and `<film>.placeholder.mp4`, never the real film's files.
- **Mouth clicks (`speech.declick`, issues #1084, #1170):** `"gentle"` or `"strong"` adds a declick stage between
  the cut speech track and its loudness pass (the draft runs it too). It repairs single impulses and changes no gain:
  nothing within ±80 ms of a transcript word is touched (`DECLICK_WORD_GUARD`; the speech-to-text boundaries are 20 to
  60 ms off the real sound), so only pauses longer than 160 ms are searched. An impulse is a burst under 12 ms whose
  2-8 kHz energy jumps 15 dB (`gentle`) or 9 dB (`strong`) above the band's running median over ±100 ms (2 ms frames,
  1 ms hop); its samples are replaced by least-squares AR interpolation (order 24, fitted by Burg's method on 10 ms on
  each side) joined to the original by a 3 ms raised-cosine crossfade on each side. Every other sample leaves the
  stage as it came in, and a track without words is not repaired. The log and the result's `declick`
  (`{ level, impulses, repairs }`, each repair's start and end in seconds; null when off) report every intervention.
  `"off"` (the default) runs no extra pass: the speech track is unchanged. Until 0.17.0 the levels also gated the
  pauses by 15 or 20 dB, which lowered decays and onsets (heard as hoarseness and pumping); that gate is gone.
- **The `repair` level and the mouth-click detector (issues #1182, #1183):** `"repair"` finds impulses by the rules
  shared with `findMouthClicks` (`MOUTH_CLICK_RULES`): 1 to 25 ms, 2-10 kHz energy more than 12 dB over the band's
  ±50 ms median, not periodic (normalized autocorrelation under 0.3 at lags of 2.5 to 15 ms over 30 ms), and over
  within its length (the 10 ms after it 12 dB under its peak). Protected is each word's bound on the real sound (the
  wider of the transcript's bound and where the 10 ms energy falls 20 dB under the word's peak) ±80 ms, and every
  10 ms window above −45 dBFS with the impulses' own samples left out. It repairs only in pauses of at least 150 ms
  after the guard, at most 25 ms per repair (crossfades included), 3 a second and 1 % of the track; the impulses over
  a limit stay and are counted in `declick.skippedLimit` (0 for the other levels). To move a segment's cut past a
  click instead, without touching the sound:

  ```ts
  import { findMouthClicks } from "@softure-ai/marketing-kit";

  // mono: the pre-gained speech of the stretch, sample 0 playing at `offset` seconds; words in the same time.
  const { clicks, words: bounds, isQuiet } = findMouthClicks({ mono, sampleRate: 48_000, offset, words });
  // clicks: impulses outside the protection zone; bounds: each word on the real sound; isQuiet(stretch): no 10 ms
  // window above -45 dBFS in it once the clicks are left out (the stretch a moved cut drops).
  ```
- **A lossless speech chain (issue #1139):** each clip's sound is read from its source (with the clip's trim) into
  `audio/<clip>.wav`, 24-bit 48 kHz stereo, and pre-gained right away by one linear gain to about −23 LUFS, its true
  peak kept at or under −3 dBTP (`SPEECH_PRE_GAIN`); a b-roll or other non-talking clip takes the mean gain of the
  talking clips, so its own sound under the speech keeps its level against it. The voice isolator and speech to text
  hear that WAV; the cleaned voice the provider answers is decoded to `audio/<clip>.isolated.wav`. Every stage after
  it (`assets/speech.raw.wav`, `speech.declicked.wav`, `speech.wav`) is float WAV, so quiet speech is never encoded
  lossily at its quiet level and the film's final AAC (`mixLoudness.audioBitrateKbps`, 192 to 512 kbps, default 192,
  48 kHz) is the only lossy encode.
- **A clip recorded in one channel (issue #1385):** before its loudness is measured, each clip's channels are measured
  (`astats`, RMS per channel). A stereo clip whose quieter channel is under -70 dBFS and at least 30 dB under the other
  (`ONE_SIDED_CHANNEL`), as a wireless lavalier receiver in stereo mode records a single transmitter, has its live
  channel copied onto both (`pan=stereo|c0=c0|c1=c0` or the right-hand mirror) in the measure and in
  `audio/<clip>.wav`, so the voice plays in the middle of the draft and the render. `ClipSound.channels` answers
  `balanced` or `one_sided` (with `live`, `liveRmsDb`, `deadRmsDb`) and the `log` gets one line per folded clip.
- **What the pre-gain reached (issue #1181):** quiet speech with a few short peaks (a mouth click, a bump on the
  microphone) has a crest of about 25 dB, so the −3 dBTP ceiling stops the gain under −23 LUFS. Each `ClipSound`
  answers `preGain`, and `transcribeFootage` / `isolateSpeechRanges` answer `speechPreGain` by clip id: `on_target`,
  `held_by_peak_ceiling` or `peaks_over_ceiling` (each with `inputLufs`, `inputTruePeakDbtp`, `reachedLufs`,
  `truePeakDbtp`), `silent`, or `shared` (a non-talking clip). The `log` gets one line for every clip the ceiling
  held. `speechPeaks: "float"` (opt-in, in the run options and `isolateSpeechRanges`) raises every talking clip to the
  target with the same single linear gain and writes the clip sound as 32-bit float WAV, so its rare peaks above the
  ceiling (or 0 dBFS) do not clip; the film's loudness pass keeps its own true-peak limit. Only the range cut sent to
  the voice isolator stays 24-bit, so a peak above 0 dBFS is cut there, in what the provider hears, and nowhere else.
- **Publishable output:** the speech track is measured and normalized to `loudness` (default −14 LUFS integrated,
  −1 dBTP true peak; two-pass `loudnorm`, one linear gain) before the music goes under it, so a quiet phone clip is
  not left quiet and a loud one does not clip; `"loudness": false` leaves it as filmed. **Before hyperframes renders a
  frame**, the whole mix (speech, music, sound effects, mixed by ffmpeg as the composition plays them) is measured and
  brought to `mixLoudness` (default −14 LUFS, −1 dBTP): one linear gain, a true peak limiter at 4x the film's rate with
  its ceiling 1 dB under the limit, and a 16 kHz low-pass that keeps AAC's overshoot small. The gain is solved at that
  fixed ceiling on uncompressed passes of the chain (no encode), then the sound is encoded to AAC and measured; when an
  encode misses, the ceiling is lowered only by its true peak excess and the gain solved again (at most
  `mixLoudness.attempts` encodes, default 4; most mixes need one). A mix that cannot meet the target fails the run
  before any frame. The final pass muxes this sound under the picture, and the finished file is measured too: true
  peak above the limit or integrated loudness outside the target ± 1 LU fails the run, naming both values, unless
  `mixLoudness.warnTolerance` (in LU, at least the tolerance) covers the miss: then the film finishes and
  `loudness.warning` names both values (the true peak limit is never relaxed). `renderFootage`'s result carries the
  measurement as `loudness` (and the mix before the stage, the gain, the ceiling and the encodes as `mix`). With `"mixLoudness": { "keep": "speech", "tolerance": 1 }` the mix gets
  no gain while it measures inside `target ± tolerance` and otherwise only the smallest gain to that window, so the
  speech keeps the level `loudness` gave it whatever the music volume (the limiter and the gate still run). A silent mix is
  left as it is; `"mixLoudness": false` keeps the mix as rendered (still measured, not held to a target). So the
  published file plays at the platforms' level whatever the music adds; H.264 yuv420p in
  Constrained Baseline, Main or High (another picture is re-encoded to High), AAC 48 kHz stereo, `+faststart` (the `moov` box first, so a platform or a scheduler streaming the URL starts at
  once), the picture copied when the render already matches (the sound too when no loudness pass changes it); ffprobe checks
  the result, and a film that does not match fails the run. A **cover** JPG is written next to the film
  (`<film>.jpg`) from the second `cover.at`, by default the middle of the first talking segment; `"cover": false`
  writes none.

### Text over a bright picture

Text the film draws straight on the picture, with no card, pill, mark or paper of its own, is white with a soft dark
shadow: a `hook_title`'s place row when the title stands on highlight marks (`style.backdrop: "highlight"`), an
`end_word` without its own `colors.text`, and every chunk of the `phrase` caption style. Before it draws, the draft
(`renderFootageDraft`) and the render (`renderFootage`) look at the picture under each such text while it shows (three
small grey crops of its clip, at 15, 50 and 85 % of its span) and draw it in dark ink (`#111111`, a soft light shadow)
where white would be lost: when white's contrast against the median of that picture is below 2.2:1
(`LIGHT_INK_MIN_CONTRAST`), as over a white sky or snow. Everything else keeps white, so a film over a dark or mid
picture renders exactly as before. A text in a split screen or panels, or whose picture cannot be read, stays white;
each text that turned dark is logged (`text ink: place:0 (0.5-3.5 s) is dark over a bright picture`). A camera zoom
is not modelled: the crop is the unzoomed clip under the text, grown by a tenth. The pieces are exported for an app
that wants to judge a picture itself: `chooseTextInk`, `getBareTextAreas`, `measureTextInks`, `findFilmTextInks`,
`createGreyCropReader`, `DARK_INK`.

### Clip tempo

Any footage clip can play faster (`tempo` above 1) or slower (below 1), from 0.5 to 2, its pitch kept: a person who
talks slowly, a long b-roll, a recording. The normalize step is the one boundary where source seconds become played
seconds:

- the picture's timestamps are stretched before the frame rate is set (`setpts=(PTS-STARTPTS)/t`, still 30 fps) and the
  sound with `atempo` (`CLIP_TEMPO_STRETCH`: WSOLA keeps a voice as it was; `rubberband` measurably changed a stereo
  voice's timbre, see the constant); the normalized clip is the trimmed length divided by the tempo, and its stamp
  and shared cache key carry the tempo and the stretch (a tempo of 1 keeps the keys of a clip without one);
- `PreparedClip.duration` is in played seconds; `getSourceSeconds(clip)` gives the trimmed source seconds, which is
  what the isolator and the speech to text hear and charge: transcripts and cleaned voices stay cached in source
  seconds, so a tempo never buys anything again;
- `transcribeFootage` answers the words scaled by `1 / tempo` and each clip's speech stretched
  (`<build>/audio/<id>.tempo.wav`, `applyClipTempos`), so the cut, captions, overlays on words, declick, the speech
  track, music and sound effects all live in played seconds without a change; `isolateSpeechRanges` cuts its ranges
  from the stretched sound under a key of its own.

`stretchAudio({ input, output, tempo, pitch? })` stretches any sound file (a voice track, a sound effect) the same way
(`pitch: "follow"` changes the speed and the pitch together, like a tape), and `scaleTimedWords`, `scaleTimeRange` and
`toPlayedSeconds` move words and ranges into played seconds.

Sound effects and the music take a tempo too: a segment's or an overlay's `sfx` takes `tempo` (0.5 to 2) and `pitch`
(`keep`, the default, or `follow`), and so does the film's `music` (`FootageMusic.tempo`, `pitch`; `footage[].music`
in `marketing.json`). A stretched sound lasts its length divided by the tempo on the film's timeline
(`planSoundEffects`); the film's mix stretches each cue before trimming it (`buildFilmMixArgs`), and the music track
is stretched before it is looped, ducked and faded (`buildMusicArgs`), so bought music stays cached as it was bought.
`findSoundStretch` asks ffmpeg for its stretch only when a sound has a tempo. Without a tempo, or at 1, every argument
is exactly as before.

### Footage films from code

Every step is a library export, so an application (an MCP tool, a queue worker) builds a film without a
`marketing.json`, from a `FootageFilm` object:

```ts
import { createElevenLabsFootageProviders, getDefaultFillers, renderFootageFilm, type FootageFilm } from "@softure-ai/marketing-kit";

const film: FootageFilm = {
  id: "intro", title: "Intro", format: "9:16", language: "pl",
  clips: [{ id: "talk", source: "/uploads/talk.mov", role: "talk", fit: "auto", trim: { start: 0, end: null }, script: null }],
  isolateVoice: false,
  cut: { fillers: getDefaultFillers("pl"), pauseSeconds: 0.6, padSeconds: 0.12, maxSeconds: 60 },
  transitions: { jump: "cut", clip: "cut" },
  music: { source: { kind: "none" }, volume: 0.35, duckedVolume: 0.1 },
  captions: true,
  endCard: null,
};
const result = await renderFootageFilm(film, {
  buildDir: "/tmp/intro", cacheDir: "/data/footage-cache", output: "/tmp/intro.mp4",
  providers: createElevenLabsFootageProviders(process.env), isCommit: true, isPlaceholder: false,
  brand: { name: "Acme", locale: "pl-PL", colors, fonts: { heading: null, body: null }, logo: null },
  sfx: {}, quality: "standard", log: console.log,
});
```

**Clip URLs (0.76.1).** A clip whose `source` is an `http(s)` URL is downloaded once into `<buildDir>/sources`
(`downloadClip`). The URL may come from a user, so every hop is checked before it is requested: `http:` or `https:`
without credentials, and every address of its host public (no loopback, private, link-local or other special-purpose
range, `isPublicAddress`). Without an app's own `fetch`, the request goes through the kit's transport
(`createPinnedFetch`), whose socket lookup runs the same check, so the address checked is the address connected to
(0.76.2); an app's `fetch` gets the check before each request only. Redirects are followed by the kit, at most 5. The whole download has one time limit
(`downloadTimeoutMs`, 10 minutes by default), and the body streams to disk up to `maxDownloadBytes` (2 GiB). A refused
URL or a file over the cap is an `input` failure; a time-out or a network failure a `process` one. A film's and a
clip's `id` must be lowercase letters, digits and hyphens, as in `marketing.json`: they name files.
The copy keeps the URL's extension only when it is a video one (`DOWNLOAD_EXTENSIONS`: `.mp4`, `.mov`, `.m4v`,
`.webm`, `.mkv`), else it is saved as `.mp4` (0.77.1), so ffmpeg reads it only as a video file. Right after the download, the copy is checked (0.77.2, `checkDownloadedClip`): ffprobe opens it with only the
`file` protocol and the `mov` and `matroska` demuxers (`DOWNLOAD_DEMUXERS`), anything else is an `input` failure,
and ffmpeg copies its picture and sound into a file its own muxer writes, which every later step reads. A redirect
from `https:` to `http:` is refused. Local files are read only as listed containers too (0.77.4): ffprobe opens a
local clip (`probeFile`, so `prepareFootage` and the estimates) with only the `file` protocol and `VIDEO_CONTAINERS`
(`mov`, `matroska`), and a music file (`probeAudio`, so `music.file`) or a voice recording (`inspectRecordingFile`,
`measureAudioQuality`) with `AUDIO_CONTAINERS` (`mp3`, `aac`, `wav`, `ogg`, `flac`, `caf`, `mov`, `matroska`); a
manifest, playlist or concat list is refused before anything it names is opened. ffmpeg checks the list against the
demuxer it detects, so a file that passes is read the same way by every later step. The music track and the film's
mix read the music file and the sound effect files with the same audio guard (0.77.5), so a music file swapped after
`prepareFootage` is still refused. The exported lower-level helpers (`normalizeFootage`, `mapSoundFile`,
`detectSpeechActivity`, `measureFootageMotion` and the like) take files already accepted by `probeFile` or
`probeAudio`; an app's own ffmpeg call can use `getInputGuardArgs(VIDEO_CONTAINERS | AUDIO_CONTAINERS)` before its
`-i`. A clip `source` that is a local path still names a file the kit reads: take local paths only from the app's own
folders, not a path a user typed.

**Sound effects under the cut (0.47.0).** `renderFootage`, `renderFootageFilm` and `renderFootageDraft` take
`soundEffects: { files, moments, volume, underSpeech }`: the film's library (`files`, a name to `{ path, seconds }`),
the default sound of each moment (`moments`: a transition but the plain cut, `whoosh`, `whip`, `card`, `paper`,
`stutter`, `zoom_blur`, `slide`, `push`, `glitch`, `light_leak`, `spin`, `match_cut`, `zoom`, `fade`; an overlay's entrance, `punch_in`, `keyword`, `lower_third`, `arrow`, `highlight`,
`hook_title`, `search_bar`, `place_card`, `counter`, `date_stamp`, `note_card`, `note_strip`, `end_word`; each later
point of a list, `list`; a note's drawn tick, `note_tick`), the volume between sentences and the share kept under
speech. A segment's or an overlay's `sfx` in the EDL names its own sound (`{ name, volume?, offset_seconds?, tempo?, pitch? }`) or
`none`. `planSoundEffects` turns the cut into cues: a whoosh leads its cut by 0.1 s, a whip by 0.05 s, a stutter's
click falls on its tight frame; a cue starting inside speech plays at most `MAX_SOUND_EFFECT_UNDER_SPEECH` (0.25,
-12 dB), so an effect peaks at least 6 dB under the voice. A name without a file plays nothing and is logged.
`createElevenLabsSoundEffectsProvider` generates a library sound (`eleven_text_to_sound_v3`, 0.5 to 30 s); the kit
never calls it itself, so the app decides when a paid sound is made.

**More overlay animations (0.49.0).** Three kinds, a list layout, a punch-in knob and spacing per kind:

- `style.list_layout: "checklist"`: every point shows from the list's start in one card on its `style.side`, or
  without one on the frame's axis as the captions are (0.53.2), each with an empty box; each box fills in the accent and its tick draws on its point's `item_words` or `item_at`, else spread
  over the stay (`getChecklistLayout`, `CHECKLIST_BOX_EM`, `CHECKLIST_TICK_SECONDS`). A checklist takes no `stagger`
  and stays at most 8 s after its last tick.
- `sticker`: a round badge in the accent, ringed in the card colour, centred on `anchor: { x, y }` and leaning
  `STICKER_TILT` (-8 degrees), with a drawn `icon` (`OVERLAY_STICKER_ICONS`: star, heart, check, sparkle, bolt,
  exclamation; drawn, not emoji, since libass draws no colour emoji) at three fifths of it; it pops in about its
  middle (`STICKER_SIZES` by `style.size`).
- `progress`: `value/total` (2-99) over a bar whose fill grows from the step before to this one, in the top right
  corner of the room above the captions by default (`getProgressParts`, `PROGRESS_FILL`). It does not count against
  one overlay at a time or the spacing, but never sits on what shows with it, titles included; one mark per step.
- `object_box`: four corner brackets in the accent around `anchor: { x, y, width, height }`, moving linearly to
  `anchor_to` over the stay when it is given (`getObjectBoxAt`, `getObjectBoxBrackets`); it fades in and out.
- `style.tilt` on a `punch_in` (-4 to 4 degrees, `MAX_PUNCH_IN_TILT`) turns the picture with the zoom, lowered to
  what the zoom covers (`getPunchInMaxTilt`); the render tweens `rotation` with `scale`, the draft rotates before its
  `zoompan` and shifts the window by the turn about the origin.
- `overlaySpacingByKind` on a footage film: a kind's own spacing in place of `overlayMinSpacing` (e.g.
  `{ punch_in: 0 }`); two overlays keep the smaller of their spacings (`getOverlayPairSpacing`), each compared with
  every earlier one, so a punch-in between two keywords does not bring them closer.
- Sound moments `sticker`, `progress`, `object_box` and `list_tick` (each tick of a checklist; the list's entrance
  stays `list`).

The draft draws each in the same place at the same time (frame-by-frame comparisons in
`tests/new-overlays-match-render.test.ts` and `tests/tilted-punch-in.test.ts`). An EDL without them renders as before.

**A keyword at the side, captions that give way (0.50.0).** Two ways for a card to find room when a face sits high
and the captions low:

- `position: "side"` on a `keyword` (only a keyword takes it): a column of `SIDE_COLUMN_SHARE` (0.45) of the safe
  width on `style.side` (or `align` left or right; `align: "center"` is refused), at the middle row of the room above
  the captions, so it sits beside a face in the top of the frame. The text wraps to at most two lines
  (`MAX_SIDE_KEYWORD_LINES`) and shrinks step by step down to `SIDE_KEYWORD_MIN_SCALE` (0.75) of the `s` size; a
  keyword that still does not fit is refused with a sentence naming the column's width.
- `captions_yield: true` on any overlay but a `punch_in`: the overlay is placed without the caption band (it may sit
  on the caption rows) and the captions hide while it shows. The render fades the `.caption` layer out and back in
  over `CAPTION_YIELD_FADE_SECONDS` (0.15 s, `getCaptionYieldTweens`); the draft cuts every caption event out of the
  overlay's window (`withholdCaptionEvents`). `getCaptionYieldWindows(overlays)` lists the windows of a resolved
  cut; a resolved overlay carries `captionsYield: true`.

An EDL without either renders and drafts exactly as before.

**A shrink aside (0.51.0).** `kind: "shrink"` drops the picture, with its burned captions, into a smaller window on
a backdrop for a quick aside (1-3 s is the natural length), then gives the whole frame back:

- The window (`getShrinkRect`) is 72, 79 or 86 % of the frame by `style.size` (`l`, the default, `m`, `s`;
  `SHRINK_SCALES`), centred across, at `position: "bottom"` (the default, 59:41 above and below,
  `SHRINK_BOTTOM_SHARE`) or `"middle"`, in even px. `style.corner_radius` rounds it (`none` to `l`, no `pill`),
  `style.tilt` turns it about its middle.
- `style.fill` paints round it: `black` (the default), `blur` (the same frames blurred and darkened, `SHRINK_BLUR`)
  or `brand` (`style.colors.card`, else the brand's background).
- `style.entrance`: `none` (the default, a hard cut in and out) or `pop` (the picture eases into the window over
  `SHRINK_POP_FRAMES`, 8 frames, `power1.out`, and back out over its last 8, `power1.in`). `exit` and `easing` are
  refused.
- A shrink stays inside one segment and shows alone: no other overlay (a `punch_in`, a `hook_title`, an `end_word`
  and a `progress` mark included) may be on screen with it. Sound moment `shrink`.

The render wraps the picture and the captions in two stages (`#stage`, `#stage-captions`) only when the cut has a
shrink and moves both onto the window about the frame's middle (`getShrinkStageVars`); the draft burns its captions
first and draws each window over them (`buildShrinkFilters`: a canvas of the backdrop, `zoompan` for a pop), in a
`pieces` draft at the join. Both put the window on the same rectangle within 2 px on every frame
(`tests/shrink-aside.test.ts`). An EDL without a shrink renders and drafts exactly as before.

`cutFootage` (sync) builds and writes the EDL as it is; `cutFootageFilm` (async, what `renderFootageFilm` and the CLI
run) does the same and resolves `transitions.jump: "auto"` from the frames, answering `{ edl, cuts }` where `cuts`
lists each measured cut (`{ segment, difference, transition }`, `describeCutMeasures` for log lines). The measuring
step alone is `chooseCutTransitions(edl, clipFiles, { workDir, threshold? })`, with the pure `measureFrameDifference`
and `chooseCutTransition` under it.

A rendered result is `{ kind: "rendered", output, seconds, edlPath, bytes, width, height, durationSeconds, cover }`:
`seconds` is the planned length, the rest is read with ffprobe from the written file (`cover` is the JPG's path, or
null with `cover: null`). `loudness` and `cover` are optional on `FootageFilm`: absent means the defaults, null turns
them off.

A failed result is `{ ok: false, error, failure }`: `error` is the sentence for logs, `failure.kind` what the app acts
on. `loudness` (the mix or the finished film misses `mixLoudness`; `failure.loudness` is the last
`{ integrated, truePeak }`, null for a mix silent after its limiter), `publishable` (`failure.problems`: container,
profile, fast start) and `input` (the film, its EDL, fonts, files or settings) fail the same way again;
`process` (a process that exited, the network, the disk) may not. A paid provider's failure (speech to text, voice
isolation, music) is `provider`, with the provider's structured `failure.provider` (below), retryable only when the
provider says so. `isRetryableFootageFailure(failure)` says which, so an admin panel offers "render again" only where
it can help:

```ts
if (!result.ok) showError(result.error, { canRetry: isRetryableFootageFailure(result.failure) });
```

A failed ffmpeg step throws and an abort rejects with the signal's reason, as before; treat a throw as transient.

A provider's failed answer (`TtsResult` with `ok: false`) carries, next to its `error` sentence, `providerFailure`
whenever the provider answered or the kit refused before asking (the ElevenLabs providers always set it on a failed
request; a custom provider may leave it out):

```ts
type ProviderFailure = {
  kind: "refused" | "rate_limited" | "unavailable" | "timeout" | "connection";
  status: number | null; // HTTP status; null without an answer
  code: string | null; // the provider's error code, e.g. "audio_too_short"; "missing_api_key" without a key
  message: string | null; // the provider's message, at most 300 characters
  requestId: string | null; // the `request-id` / `x-request-id` header, or the body's request_id
  isRetryable: boolean; // 5xx, 408, 429, a timeout, a failed connection
};
```

Every field is safe to log: no key, path, transcript or audio. `describeProviderFailure(failure)` gives it in one line.

**Editing with an agent.** The kit holds no language model; the editorial choices stay with the caller, who gets
the means to make them:

```ts
import { diffEdl, extractFrames, findRetakes, getEdlJsonSchema, getFootageSentences, readEdlFile, renderFootageFilm, validateEdl } from "@softure-ai/marketing-kit";

const sentences = getFootageSentences(clips, transcript.words); // [{ id: "s1", clip, start, end, text, isComplete }]
const drop = findRetakes(sentences); // [{ sentence: "s3", kind: "retake", of: "s5", reason }], never applied by itself
await renderFootageFilm(film, { ...options, isRecut: true, keepSentences: sentences.map((s) => s.id).filter((id) => !drop.some((d) => d.sentence === id)) });

const sheet = await extractFrames("/build/intro/clips/desk.mp4", { count: 6 }, { outDir: "/tmp/sheet", width: 360 }); // JPGs to look at
const problems = validateEdl(editedEdl, clips.map((c) => ({ id: c.clip.id, duration: c.duration })), film.id);
const changes = diffEdl(previousEdl, editedEdl); // ["moved s7 to the start", "dropped s3", "r1 over s4", "s4 captions moved"]
```

A segment's `caption` is merged over the film's caption box (after `captionPreset` and the project's `layout`):
`bottom` anchors the box by its foot and wins, `top` alone hangs it from that top. A caption chunk that spans a cut
keeps the box of the segment its first word starts in, in the render and the draft alike. `readEdlFile` refuses an
edge past the frame's height less one caption card (`validateEdl`'s fourth argument, `getCaptionBounds`), and
`getSegmentCaptionLayout(film, edl, index, layout?)` and `getCaptionChunkLayouts(chunks, edl, filmBox)` tell an app
which box a segment or a chunk is drawn in without rendering.

**Music beds from an upload.** An app that lets the owner upload a music file checks it with the same rules the run
applies to `music.file`, and stores the probe with the asset:

```ts
import { checkMusicFileType, probeAudio } from "@softure-ai/marketing-kit";

const type = checkMusicFileType({ fileName: upload.name, contentType: upload.type }); // before accepting the upload
if (!type.ok) return reject(type.error); // "bed.mkv: not a music file (accepted: .mp3, .m4a, …)"
const probed = await probeAudio(storedPath); // ffprobe, asynchronous
if (!probed.ok) return reject(probed.error); // probed.reason: "no-audio-stream" | "no-duration" | "unreadable" | "unexpected-output"
await saveAsset({ ...probed.probe }); // { duration, codec, sampleRate, channels, bitRate (null when unknown) }

// Later, the stored file as the film's bed: the key has no extension, so pass what the upload said.
const music = { source: { kind: "file", path: join(filesDir, getStorageKey(file.id)), fileName: file.name, contentType: file.contentType }, volume: 0.35, duckedVolume: 0.1 };
```

A clip with sound (`.mp4`, `.mov`) is a bed as it is: the music track reads only its audio, so nothing needs extracting.

Under the cut the bed needs no fitting by the app: the render resamples it to 48 kHz stereo, loops it when it is
shorter than the film and trims it when it is longer (`buildMusicArgs`: `-stream_loop -1`, `-t <film seconds>`),
fades it in over 1 s and out over 1.5 s, and ducks it under the voice by the film's word times (`duckingKeyframes`:
`volume` between sentences, `duckedVolume` under speech, `attack` seconds down before the first word, by default
0.25, and `release` seconds back up after the last, by default 0.5). Comparing `probe.duration` with the film's length tells the app whether the bed will loop; a bed of a third of
the film or less repeats audibly, so a longer one is worth asking for.

The blocks run alone too: `probeFootage`, `probeAudio`, `normalizeFootage`, `transcribeFootage` (or a provider's `transcribe`),
`buildEdl` / `readEdl` / `remapWords`, `duckingKeyframes`, `composeFootage`, `renderFootage`. Results are values
(`{ ok, value } | { ok, error }`), and a dry run is `{ kind: "dry-run", steps }`. `createFakeSttProvider`,
`createFakeIsolationProvider` and `createFakeMusicProvider` stand in for ElevenLabs in tests.

### Isolating only the cut's voice

`isolateVoice` cleans whole talking clips before transcribing. To pay the Voice Isolator only for what the cut keeps
(a 54 s reel from 1.5 min of recording costs about 40 % of the whole clips), transcribe the raw voice
(`isolateVoice: false`), cut, then isolate the cut's ranges and render with the speech map it answers:

```ts
import { estimateSpeechRanges, isolateSpeechRanges, renderFootage } from "@softure-ai/marketing-kit";

const estimate = await estimateSpeechRanges(film, { cacheDir, buildDir, providers, rates, edl }); // one item per range, cached at 0
const isolated = await isolateSpeechRanges(film, clips, edl, { buildDir, cacheDir, providers, isCommit, onCharge, signal });
if (!isolated.ok) throw new Error(isolated.error);
await renderFootage(film, clips, { ...transcript, speech: isolated.value.speech }, edl, renderOptions);
```

- The ranges are every segment's sound span (and the picture clip's own span when `audio.ownVolume` keeps it under)
  widened by `margin` (default 0.25 s, so a cut's cross-fade reads cleaned sound), clamped to the clip, in whole
  milliseconds. Identical ranges and ranges inside another are dropped, and ranges of a clip at most `mergeGap`
  seconds apart (default 2; `null` keeps them apart, `Infinity` isolates each clip's whole used span once) are sent as
  one range: they are source ranges, not cut segments.
- The isolation provider names the shortest input it accepts (`IsolationProvider.minSeconds`; 4.6 s for the
  ElevenLabs Voice Isolator, `ELEVENLABS_ISOLATION_MIN_SECONDS`). A range still shorter is widened symmetrically with
  the clip's own context to the minimum plus `minPad` (default 0.4 s), inside the clip, and only the part the cut hears
  (`range.heard`) is laid back. A range that cannot reach the minimum (a clip shorter than it) is never sent: it is
  marked `skip: { reason: "too_short", minSeconds }`, answered with outcome `skipped`, keeps the clip's own sound and
  is priced at 0 with `skipped` in the estimate. A provider without `minSeconds` gets every range as it is.
- Each range is cached as `<cacheDir>/<film>/<key>.isolated.mp3`, keyed by the clip's bytes and trim, the range and the
  provider: an unchanged segment is never paid twice and a changed cut pays only its new ranges. `onCharge` reports
  each with step `isolate`, the clip id as `item` (or `chargeItem(range)`, e.g. the app's segment id, for one ledger
  entry per range) and its `range` in seconds. An app that already holds paid ranges under its own keys passes
  `rangeCache: (range, clipKey) => ({ key, path })` to both the block and the estimate.
- A range the provider refuses is asked again (`retry: { attempts, delaysMs, wait }`, default 3 attempts after 1 s and
  2 s, the wait stopped by `signal`), unless its `providerFailure` says `isRetryable: false` (a 400 `audio_too_short`
  fails the same way every time, so it is asked once). A range refused on every attempt does not fail the call: its
  window keeps the clip's own sound, the other ranges are laid, and only a cancel throws; its cut file under
  `<buildDir>/audio/ranges/` is removed. Each range carries an `outcome`: `cached`, `bought` (with `attempts`), `failed`
  (with the last `error`, `attempts` and `providerFailure`, null when the provider gave none), `skipped` (too short for
  the provider) or `not_bought` (without `isCommit`).
- Each range is cut for the isolator from the clip's lossless, pre-gained sound (`<buildDir>/audio/<clip>.wav`, as
  the speech chain reads it) as WAV, and the gain it was cut at is recorded next to its cached file
  (`<path>.gain.json`, `getSpeechRangeGainPath`; commit it with the file). Every window lands at the level of the
  clip's pre-gained sound (#1159): a range cached before the pre-gain (#1139) was cleaned from the un-gained sound, so
  it is raised by the clip's pre-gain. A range without a record is told apart by its loudness against the same range
  of the clip's sound (`getRangeInputGainDb`: nearer to the clip's gain under it means un-gained). Each range answers
  the `gainDb` it was raised by, and the outcome answers `speechGainDb`, each clip's pre-gain, as `transcribeFootage`
  does: an app that lays its own cached ranges over the speech map raises one cut from the un-gained sound by it.
- Each clip's cleaned windows are laid over its lossless sound into `<buildDir>/audio/<clip>.ranges.wav`, as long as the
  clip; overlapping ranges switch at the middle of their overlap, and a mono answer goes to both channels at full level.
  Every join is a linear crossfade of `fadeMs` (default 15; 0 switches at once): centred on a switch between two
  ranges, inside the window at a range's own edge, the clip's sound under one minus the windows' gains.
- Without `isCommit` only cached ranges are laid (a free draft); `ranges` says which are `cached` and `laid`.
- `estimateFootageFilm(film, { …, isolate: "segments", margin, mergeGap, minPad })` prices isolation on exactly the
  ranges the block will send instead of whole clips; both estimates need the cut (`edl`, or `edl.json` in `buildDir`).
- `createFakeIsolationProvider({ minSeconds })` declares a minimum and refuses a shorter input with
  `audio_too_short` (its `refused` lists them), for tests of an app's own flow.

### Footage films in a worker

The blocks spawn ffmpeg, ffprobe and hyperframes asynchronously, so a jobs worker (`@softure-ai/jobs`) keeps its
event loop and lease heartbeat through a long normalize or render. For a job that pays, ask first, then run with the
job's signal and report back:

```ts
import { checkFootageTools, estimateFootageFilm, findCachedStep, renderFootageFilm } from "@softure-ai/marketing-kit";

const problems = await checkFootageTools({ tempDir, buildDir }); // ffmpeg + ffprobe, hevc decoder, zscale + tonemap + lut3d, hyperframes' browser, 1 GiB free
if (problems.length > 0) throw new Error(problems.join("\n"));

// Probes local files only: no download, no normalize, no provider call. A URL clip is priced from the checked copy
// `prepareFootage` leaves in `buildDir`; without one the estimate fails, so run `prepareFootage` first.
// Rates are the app's own credits per second for each paid step;
// `keyTerms` is added to `transcribe` for a film with key terms (keyterm prompting's surcharge).
const estimate = await estimateFootageFilm(film, { cacheDir, buildDir, providers, rates: { transcribe: 0.5, isolate: 1, music: 4, keyTerms: 0.12 } });
// estimate.value: { items: [{ step, item, provider, units, unit: "seconds", credits, cached }], totalCredits }
// An app that stores each clip's probed length and its file's SHA-256 hands them over as `knownFiles` (by clip id):
// such a clip is neither probed (no ffprobe process) nor read for its hash, and the estimate is the same. The facts
// must belong to the exact file the clip names; one that cannot be a length or a SHA-256 is ignored.
// await estimateFootageFilm(film, { ...options, knownFiles: { c1: { duration: 12.4, sha256: "9f86d0…" } } });

const result = await renderFootageFilm(film, {
  ...options,
  signal: job.signal, // an abort kills ffmpeg or hyperframes, removes the partial file, rejects with the reason
  onProgress: ({ step, item, itemIndex, itemCount, done, total }) => job.progress(`${step} ${item} (${itemIndex}/${itemCount})`, done / total),
  onCharge: ({ step, item, provider, units, credits, cacheKey }) => ledger.record({ step, item, provider, units, credits, cacheKey }),
});
```

- `onProgress` reports the stages `normalize`, `isolate`, `transcribe`, `music`, `assets`, `render` and `finish`; `done` and
  `total` are seconds of media across the stage (ffmpeg's `-progress`, hyperframes' percentage), `itemIndex` of
  `itemCount` names the clip ("normalizing clip 2 of 4").
- `onCharge` fires after each paid call, with the provider's reported charge in `credits` when its API returns one
  (ElevenLabs' `character-cost` header), the paid cache's key of the result and, for speech to text with key terms,
  `keyTerms`: how many terms the call sent, so a ledger that prices by the second can add the surcharge.
  `createFootageChargeRecorder` of `@softure-ai/metering` turns it into a spend ledger with budgets ([metering README](../../modules/metering/README.md),
  section 10).
- `findCachedStep(film, step, item, { cacheDir, providers, buildDir })` answers whether a paid step (`transcribe` or
  `isolate` for a clip id, `music` for `film`) is already cached, without network. A cached step costs 0 in the
  estimate. Video-scored music depends on the cut, so it counts as cached only once `edl.json` is in `buildDir`.
- `normalize: { preset, threads }` tunes the intermediate clips' encoding for a small worker: `preset` is an x264
  preset (`X264_PRESETS`, default `veryfast`; `superfast` encodes faster into bigger files), `threads` sets ffmpeg's
  encoder and filter threads (ffmpeg otherwise follows the host's cores, not a container's CPU quota). Neither makes
  clips already normalized be made again. Measured at one CPU with `ultrafast` and `threads: 1` (ffmpeg 6.1, 20 s
  generated clips, normalize time per second of footage): 1080×1920 H.264 SDR about 0.7 s, 1080×1920 HEVC 10-bit HLG
  about 1.2 s (1.6 s with the float tone map before #1037). A 4K HEVC 10-bit HDR clip spends about 1.8 s per second
  on decoding alone, which the software decoder cannot do at a lower resolution: give a worker that takes 4K HDR
  phone footage two CPUs (and `threads: 2`).
- The CLI runs `checkFootageTools` before `footage`, letting hyperframes download its browser on the first render;
  a worker image ships the browser instead.
- **Disk room.** hyperframes refuses to render when its temp folder or the build folder has under 1 GiB free
  (`RENDER_MIN_FREE_BYTES`), and it extracts the clips' frames into the temp folder
  (`hyperframes-extract-cache-<uid>`, about 750 MB for a 36 s 1080×1920 film, kept afterwards up to 2 GiB). Point
  `TMPDIR` at a data volume, not a small tmpfs (a container's 256 MB `/tmp` fails every render), or pass
  `renderFootage`'s `tempDir`, which reaches hyperframes as `TMPDIR`. `checkFootageTools({ tempDir, buildDir })` reports
  a folder that is too small, and `renderFootage` checks both folders before anything is bought or built, ending with
  `not enough disk space to render: …` instead of hyperframes' exit code. `findLowDiskProblems` is the check on its
  own.
- **When an ffmpeg step fails.** The thrown error names the step and the last five stderr lines. To keep the whole
  failure, pass `onFfmpegFailure` to `renderFootageFilm`, `prepareFootage`, `transcribeFootage`, `renderFootage`,
  `renderFootageDraft` or `cutFootageFilm`: it gets an `FfmpegFailure` (`step`, the exact `args` ffmpeg was spawned
  with, the `cwd` it ran in, `code`, `signal`, the whole `stderr` and every `-i` input) before the step throws, and
  a promise it returns is awaited. `writeFfmpegFailure(dir, failure, { signal })` writes it for a person to run again;
  keep that folder with the job (and the build folder's `clips/` and `draft/`, which the command reads):

  ```ts
  const result = await renderFootageFilm(film, {
    ...options,
    onFfmpegFailure: (failure) => writeFfmpegFailure(join(jobDir, "ffmpeg-failure"), failure, { signal: job.signal }),
  });
  ```

  | File | What it holds |
  | --- | --- |
  | `command.sh` | the command, run from the folder it ran in (`sh command.sh` fails the same way) |
  | `filtergraph.txt` | the `-filter_complex` graph, one chain per line, read with `-/filter_complex` on ffmpeg 7.1+ and `-filter_complex_script` before it |
  | `stderr.log` | the whole stderr |
  | `inputs.json` | ffprobe's facts of every input (or why it cannot read one) |

  With or without the hook, `log` gets one line: `ffmpeg failed: <step>, in <cwd>: ffmpeg <args>`, so an app that keeps
  only its log still has the command. A direct `runFfmpeg` caller passes `onFailure`, or wraps the calls in
  `withFfmpegFailureReporting({ onFailure, log }, run)`.
- **A CPU-limited container.** hyperframes picks its capture workers from the host's cores, not the container's CPU
  quota: set `PRODUCER_MAX_WORKERS` to the quota. `HYPERFRAMES_EXTRACT_CACHE_MAX_MB` caps the extraction cache
  (default 2048).

- **Memory.** The render plays the cut's picture as one `<video>`: in the `assets` stage `renderFootage` renders it
  in film time (`assets/picture.mp4`, one short ffmpeg per segment, one after the other, cross-fades drawn in, the
  same encoder as `normalize`), so hyperframes extracts the film's frames with one ffmpeg and its Chrome holds one
  video instead of one per segment. Measured on a 45 s 1080×1920 film of 12 segments with captions, one CPU,
  hyperframes' low-memory profile (cgroup `rss + shmem`, peak per stage):

  | Stage | One `<video>` per segment (0.6.0) | One `<video>` (now) |
  | --- | --- | --- |
  | `video_extract` | 970 MiB (12 ffmpeg at once) | 222 MiB |
  | `capture_streaming` | 1716 MiB | 1209 MiB |

  What is left is hyperframes' own: Chrome's renderer starts at about 0.75 GiB and grows by about 0.3 MB per
  captured frame (about 9 MB per second of film at 30 fps), with libx264 about 400 MB beside it (`quality: "draft"`
  encodes faster and peaks about 150 MB lower). A 1.5 GiB worker renders about a minute of film; budget about
  0.75 GiB plus 10 MB per second of film. The picture costs one extra encode of the cut (about 75 s for 45 s of film
  at one CPU with `veryfast`; the render itself takes about 18 s per second of film). `workers` and `lowMemory` pass
  hyperframes' `--workers` and `--low-memory-mode` / `--no-low-memory-mode` (by default hyperframes turns its
  low-memory profile on by itself at 8 GB or less, reading a cgroup v2 limit).

- **Capture path.** hyperframes' low-memory profile (`lowMemory: true`, or its own default at 8 GB or less) pins
  screenshot capture, the slower path; Chrome's heap cap, GPU budget and frame caches follow the cgroup limit
  regardless. Measured on one CPU under a 1536 MiB cgroup (chrome-headless-shell, software GL), a 37.1 s film of 15
  segments captured in 156.4 s with `lowMemory: true` (screenshot) against 110.3 s with `lowMemory: false`
  (beginframe), about 30 % slower, at a memory peak of 598 MB against 608 MB. The rendered value's `capture` says
  which path a render took (#1145), read from hyperframes' summary line; log or alert on it:

  ```ts
  if (result.ok && result.value.kind === "rendered" && result.value.capture?.path === "screenshot") {
    logger.warn("footage captured on the screenshot path", { seconds: result.value.capture.seconds, hint: result.value.capture.fallbackHint });
  }
  ```

  `capture` is `{ path, gpu, seconds, isEncodeStreamed, fallbackHint }`: `path` `beginframe`, `screenshot` or
  `drawelement`; `gpu` `software` or `hardware`; `seconds` per stage hyperframes printed (`compile`, `extract`,
  `audio`, `probe`, `setup`, `capture`, `encode`, `assemble`); `isEncodeStreamed` when the encode ran during the
  capture; `fallbackHint` hyperframes' `Screenshot capture (slower): …` line. It is null when hyperframes printed no
  summary. `readHyperframesCapture(lines)` is the parser on its own.

- **Encoder speed.** hyperframes encodes while it captures, with libx264 at the quality tier's preset and CRF:
  `draft` `ultrafast` CRF 28, `standard` `medium` CRF 18, `high` `slow` CRF 15. On one CPU the `medium` encode
  shares the core with Chrome and takes about half the capture. `crf` (a whole number from 0 to 51) passes
  hyperframes' `--crf`, which overrides the tier's CRF but not its preset, so `quality: "draft", crf: 18` encodes
  with `ultrafast` at the published CRF. `draft` also captures its screenshots as JPEG 80 instead of 95. Measured
  on a 56.7 s 1080×1920 film at one CPU (#1036):

  | Encoder | hyperframes total | Per second of film | Film |
  | --- | --- | --- | --- |
  | `quality: "standard"` | 664 s | 11.7 s | 94 MB |
  | `quality: "draft", crf: 18` | 393 s | 6.9 s | 173 MB |

  Against `medium` CRF 18 the fast film scores PSNR 44.3 dB and SSIM 0.99; it is about twice as big (24 Mbit/s),
  far under the platforms' upload limits, and they encode it again. `ultrafast` writes H.264 Constrained Baseline,
  which the final pass copies like High (#1051), so the whole run gains the encoder's time: in the issue's run
  `renderFootage` took 858 s with the fast tier when that pass still re-encoded the picture at `medium` (about 320 s),
  against 835 s for `standard`; with the copy the fast run takes about 540 s.

  The copy keeps the draft's Constrained Baseline at about 21 Mbit/s. To publish H.264 High at a chosen size, pass
  `finishVideo: { preset, crf, maxBitrate? }` (#1068): the final pass then re-encodes the picture to High yuv420p at
  that x264 preset and CRF, capped at `maxBitrate` (an ffmpeg rate such as `"12M"`; the buffer is twice the cap).
  Measured on a 20 s 1080×1920 grainy test pattern at one CPU:

  | Encode | Time | Profile |
  | --- | --- | --- |
  | `ultrafast` CRF 18 (hyperframes `draft`) | 34 s | Constrained Baseline |
  | `medium` CRF 18 (hyperframes `standard`) | 148 s | High |
  | re-encode of the `ultrafast` file, `veryfast` CRF 20 | 37 s | High |
  | re-encode of the `ultrafast` file, `veryfast` CRF 22 | 31 s | High |

  So `quality: "draft", crf: 18, finishVideo: { preset: "veryfast", crf: 20 }` stays well under the `standard` tier's
  time and publishes High.

**Container recipe.** [`docker/footage-worker.Dockerfile`](docker/footage-worker.Dockerfile) is a worker base image:
`node:22-trixie-slim`, Debian's ffmpeg 7.1 (libzimg, so `zscale` and `tonemap`, and the HEVC decoder), the libraries and
fonts Chrome needs, and the chrome-headless-shell hyperframes 0.8.85 pins, named by `HYPERFRAMES_BROWSER_PATH`. CI
builds it and renders the fixture footage film inside it (job `footage-image`). The package ships it, so an app
builds it (`docker build -t footage-worker -f node_modules/@softure-ai/marketing-kit/docker/footage-worker.Dockerfile .`)
or copies it, and adds its own code on top:

```Dockerfile
FROM footage-worker
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev
COPY . .
CMD ["node", "dist/worker.js"]
```

### Is anyone speaking? (voice activity)

`detectSpeechActivity(file, { workDir, audioStream? })` tells whether a clip's sound holds speech and where, with no
network, no paid call and no native module: ffmpeg decodes one audio stream to mono 16 kHz floats, and
[Silero VAD](https://github.com/snakers4/silero-vad) 6.3's 16 kHz network, run in plain TypeScript from the weights in
`models/silero-vad-16k.f32`, gives one speech probability per 32 ms. The segments are cut as Silero's own
`get_speech_timestamps` cuts them (`SPEECH_ACTIVITY_RULES`: start at 0.5, end after 100 ms under 0.35, drop segments
under 250 ms, pad each by 30 ms), and a clip counts as speaking (`hasSpeech`) with at least one second of speech in all.

```ts
import { detectSpeechActivity } from "@softure-ai/marketing-kit";

const activity = await detectSpeechActivity("/clips/IMG_0001.mov", { workDir: "/tmp", audioStream: probe.audioStream });
// { hasSpeech: true, speechSeconds: 8.4, speechRatio: 0.28, seconds: 29.9, segments: [{ start: 1.2, end: 4.9 }, ...], model: "silero-vad-6.3" }
```

- A 30 s clip takes about a second on one core; the network's probabilities match Silero's ONNX model to 1e-4
  (`speech-activity.test.ts` locks them).
- Wind, engine and street noise stay under the threshold; a steady musical tone or a hum with harmonics can pass it,
  which the one-second rule keeps from making a whole clip speak on a short false burst.
- `measureSpeechSamples(samples)` measures samples already decoded; `getSpeechProbabilities` and `findSpeechSegments`
  give the steps separately. A clip with no audio stream has nothing to decode: check `FootageProbe.hasAudio` first
  (ffmpeg fails on a missing stream and the call throws).
- `scripts/silero-vad-weights.py` rewrites the weights file from Silero's ONNX model and prints its SHA-256.

### Who is speaking? (speaker recognition)

`findVoices(file, { segments, workDir, audioStream? })` tells how many voices speak in a clip's speech and gives each a
speaker embedding, with no network, paid call or native module. The speech (the segments of `detectSpeechActivity`)
is cut into windows of 1 to 3 seconds (at most 12 per clip, spread over its speech; shorter segments are not heard),
each window gets an embedding from [CAM++](https://github.com/modelscope/3D-Speaker) (3D-Speaker, trained on
VoxCeleb), run in plain TypeScript from the float16 weights in `models/campplus-voxceleb-16k.f16`, and the windows are
grouped into voices by cosine similarity (average linkage while at least `SPEAKER_RULES.mergeFrom`). `matchVoice`
compares a voice with known voices (`VoiceProfile`: a label and an averaged embedding) and answers `same` (at least
`sameFrom`, the closest label), `other` (under `otherBelow`, or no profiles) or `unsure` in between: an unsure
comparison says so instead of guessing.

```ts
import { detectSpeechActivity, findVoices, matchVoice } from "@softure-ai/marketing-kit";

const activity = await detectSpeechActivity(file, { workDir: "/tmp" });
const reading = await findVoices(file, { segments: activity.segments, workDir: "/tmp" });
// { voices: [{ seconds: 7.5, embedding: [512 numbers], windows: [...] }, ...], unheardSeconds: 0.4, model: "campplus-voxceleb-3dspeaker" }
const match = matchVoice(reading.voices[0].embedding, [{ label: "owner", embedding: ownerProfile }]);
// { kind: "same", label: "owner", similarity: 0.71 }
```

- Cost: about 0.7 s of CPU per second of embedded speech (one core, Node 22), so at most about 25 s per clip.
- The thresholds were set on real recordings of different people: one person's voices compare at 0.5 and up, two
  people's under 0.4; between `otherBelow` (0.3) and `sameFrom` (0.5) the answer is `unsure`.
- `embedSpeaker(samples)`, `computeFbank`, `groupVoices`, `cutSpeechWindows` and `averageEmbeddings` expose the steps;
  the embeddings match the ONNX model's (cosine 0.9999 with float16 weights; `speaker-embedding.test.ts` locks them).
- `scripts/campplus-weights.py` rewrites the weights file from the ONNX model and prints its SHA-256.

### A fast draft before the render

`renderFootageDraft` makes a free draft of a cut film with ffmpeg alone (no hyperframes, no browser), so an app can
show the owner what the paid render will look like in seconds instead of minutes: the cut at a small width (540×960
for 9:16 by default), the film's captions burned in (placed like the render's, the caption preset included), zoom
cuts, cross-fades and Ken Burns b-roll as the render draws them, and the render's sound: the speech track's stages,
the film's music when it costs nothing, and the mix brought to the film's loudness target. It takes the same clips, transcript and EDL as `renderFootage` and spends nothing:

```ts
import { checkFootageTools, cutFootage, prepareFootage, renderFootageDraft, transcribeFootage } from "@softure-ai/marketing-kit";

const problems = await checkFootageTools({ needsRender: false, needsDraft: true }); // ass (libass + libfreetype), xfade, zoompan
const draft = await renderFootageDraft(film, clips, transcript, edl, { buildDir, output: "draft.mp4", width: 540, brand, cacheDir, providers, log, signal: job.signal, onProgress });
// draft.value: { output, music, captionFont, seconds, assembly, pieces, piecesKept, width, height, bytes, declick, loudness, mix }: H.264 yuv420p and AAC with fast start, exactly the cut's length
```

**Assembly, pieces or one run (`assembly`).** By default (`"pieces"`) the picture is drawn `segmentsPerPiece`
segments at a time (`FOOTAGE_DRAFT_PIECE_SEGMENTS`, 4), each piece by its own short ffmpeg into
`<buildDir>/draft/pieces/`, then the pieces are joined by the concat demuxer with the captions burned in once over the
whole film and the sound muxed. A piece whose first segment starts on a fade or a drawn transition starts its graph one
segment early and cuts that segment away, so the outgoing tail plays under it exactly as in one run: the frames match
the one-run draft within the second encode's grain (a test compares them at every border). Memory is one piece's
(five decoders at most, plus a split screen's bands) whatever the cut's length; a draft of 150 cuts costs what one of
50 does, and takes a little longer. `"single"` draws the whole cut in one ffmpeg run (`buildFootageDraftArgs`,
unchanged): faster, but every segment keeps its decoder for the whole run, so memory grows with the number of cuts
(about 70 MB per cut of a 1080x1920 source). `estimateFootageDraftMemory({ edl, frame, assembly })` answers the
largest run's decoders and its peak by that estimate, so an app can warn before a draft its worker cannot hold.
`planFootageDraftPieces`, `buildFootageDraftPieceArgs` and `buildFootageDraftJoinArgs` are the pure builders of the
pieces. The pieces are removed after the join; a failed draft leaves them in the draft folder for its snapshot, and a
failed piece's step is named `The footage draft's piece N of M`.

**Pieces kept between drafts (`keptPiecesDir`).** A film is drafted many times with small edits between the drafts.
With `keptPiecesDir` (a folder outside `<buildDir>/draft`, which every draft removes) each drawn piece is kept under
a key of its ffmpeg arguments and the SHA-256 of the files it reads, and the next draft links a piece with the same
key instead of drawing it: after a change of captions, of a window overlay or of the sound no piece is drawn, and
after a change of one segment only the pieces that show it. A kept piece is the file the run would write, so the
frames are the same with and without the folder. The entries a draft did not use are removed, so the folder holds
one draft's pieces (about the draft's picture at CRF 16); `keptPiecesMaxBytes` caps what one draft keeps. A kept
piece is taken only when its bytes still have the SHA-256 noted when it was drawn: a missing or damaged entry, a full
disk or a folder that cannot be written mean the piece is drawn again, never a failed draft. `piecesKept` in the
answer and a log line say how many pieces were taken. Remove the folder with the film's build folder.
The clips' sound needs no option: `transcribeFootage` notes each clip's channel measure, loudness measure and
extraction next to its file in `<buildDir>/audio/` and starts no ffmpeg for a stage whose source bytes and arguments
did not change, and a clip at a tempo is stretched once. `chooseCutTransitions` keeps what each jump cut measured in
`keptFile` the same way. A clip that came from the shared normalize cache (`normalizeCacheDir`) is known by the cache's
key (`PreparedClip.contentKey`: its source's SHA-256 and its normalize settings), so no kept step reads a clip's bytes
only to learn that it did not change; give `chooseCutTransitions` the same with
`hasher: createPreparedClipHasher(prepared)`.

What the draft matches and what it leaves out:

- **Captions follow `captionStyle`.** The cards are the render's (`getFootageCaptionChunks`, kept words included). `phrase`: the render's phrases in white with a dark outline and shadow.
  `ribbon`: each line of capitals broken by the font's measured widths, on its own flat strip, the block turned about
  its middle by the same tilt (`\org`, `\frz`); libass draws a line one font size tall, so its letters are a little
  smaller than the render's on strips of the same width.
  `highlight`: the render's chunks of up to four words on an opaque box of the brand's `captionBackground` (its alpha
  kept), in `captionText`, each word in `captionHighlight` for the 0.32 s the render lights it. libass draws a square
  box per line: no rounded corners, no drop shadow, no pop-in, and the colour switches instead of fading back. With
  `captionHighlightStyle: "box"` the lit word sits on a square box of `captionHighlightBox` in the same place, its
  text in `captionHighlightText`. With `"underline"` and a brand `style` (the drawn pill) a rounded bar of
  `captionHighlight` sits under the lit word; without a style libass underlines the word in that colour. The draft
  draws no `captionEntrance`.
- **The brand's body font** (`brand`, the value `renderFootage` takes): the TrueType or OpenType file of
  `brand.fonts.body` closest to the captions' weight (650, normal style first) is copied to the draft's `fonts/`
  and named by the family the file itself declares (libass matches that, not the CSS family). A body font shipped only
  as WOFF or WOFF2, or no `brand`, draws in DejaVu Sans Bold subset to Latin with every Polish letter, shipped in
  [`fonts/`](fonts/README.md) (`FOOTAGE_DRAFT_FONT`), and the log says so. Without `brand` a highlight film uses
  `FOOTAGE_DRAFT_CAPTION_COLORS`. With `captionMaxLines` each chunk's font shrinks as the render's does, in 1 px
  steps down to `CAPTION_MIN_FONT_SCALE` of the box's size, until it takes that many lines (`fitDraftCaptionPlace`,
  0.45.0).
- **Text at the render's size** (`loadFootageDraftFonts`): every font is drawn as large as the render draws it.
  libass sizes a font by `usWinAscent + usWinDescent`, a browser by its em, so each size the draft writes (`Fontsize`,
  `\fs`) is the render's CSS px times the font's own `(usWinAscent + usWinDescent) / unitsPerEm` (`DraftFont.assScale`;
  0.73x too small for Open Sans before 0.42.0). Letters are spaced as the render spaces them (`\fsp`, the style's
  `Spacing`), and lines are broken by the font's own widths in CSS px: a caption pill's, and a keyword's or lower
  third's that is wider than its box (the render's card wraps it). An app that draws its own scenes with
  `buildFootageDraftCaptions` (a preset preview) passes the same `fonts` set; without it, the sizes go to libass
  unconverted, as before.
- **Cards in the render's shape** (0.43.0): with `fonts`, the draft lays a keyword's, a lower third's and a counter's
  card out as the render does (`getSideTextLayout`, `getCounterCard`: wrapped lines one CSS line apart, a keyword's
  accent edge, a lower third's dot, a counter's card following its number) and sizes highlight marks to the text
  (`getKeywordMarkBlock`, a hook title's marks to each line and its font's `contentArea`). An app reports the same
  cards with `getDrawnOverlayCard(overlay, createOverlayTextMeasure(fonts))`.
- **Animations at the render's pace** (0.44.0): every animated value the draft draws is the render's own at that second.
  The curves (`OVERLAY_EASES`) are GSAP's (`power2.out` is cubic, `power3.out` quartic, as GSAP computes them); a
  counter shows the value the render's tween shows in every frame (`getCounterValueAt`, one step per frame, half a
  frame either side, `getFrameSteps`); typed letters come one render stagger apart (`getTypingStep`), a later line
  going on from the letters before it (`getTypingTimes`' `firstIndex`); a wipe's clips move along the render's ease
  in one `\t` per frame (`getEasedClipTags`). At any second the draft and the render differ by at most one frame.
- **Lines on the render's baseline** (0.45.0): libass sets a line's baseline `usWinAscent` below its top, a browser half
  the leading plus the content area's ascent below the line box's top. With `fonts`, every overlay line placed by its
  top or its middle moves by the difference (`getDraftLineShift`, `getDraftMiddleShift`, from
  `DraftFont.drawnAscentEm` and `drawnDescentEm`), so a display serif whose win ascent stands far above its typo
  ascent no longer sits low in its card.
- **Music without spending** (`cacheDir`, `providers`, as `renderFootage` takes them): a `file` source plays as is;
  a `prompt` or `video` source plays only when its paid cache entry exists (`findFootageMusic`, the render's lookup).
  It is ducked under the speech, looped and faded to the cut's length exactly as in the render. No provider is ever
  called: music that is not cached yet (or a draft without `cacheDir` and `providers`) gives a draft without music,
  `music: "not_cached"` in the result and a log line; `"none"` when the film has none, `"played"` otherwise.
- **The render's sound chain:** the speech is cut, declicked and brought to `loudness` with the render's functions and
  file names (`getSpeechChainFiles`), the music is ducked under it, and the mix goes through the render's mix stage
  (`mixFootage`: `mixLoudness` with its `attempts`, `warnTolerance` and true peak ceiling). The stage's AAC is copied
  into the draft, not encoded again, so the draft plays at the render's loudness: quiet speech from a clip-on mic no
  longer drafts 18 dB under the film. The draft answers as the render does: `loudness` (`integrated`, `truePeak`,
  `warning` on a near miss) and `mix` (what the stage did); a mix that misses its target fails with
  `{ kind: "loudness" }`. `loudness: null` and `mixLoudness: null` skip those stages as in the render.
- **Left out:** the end card, the cover and the built-in sound effects (whoosh, pop). The cut's sound effects
  (`soundEffects`, below) play in the draft as in the render: through the mix stage, or premixed into the speech
  track (`draft/sound.wav`) when `mixLoudness` is null.
- `buildFootageDraftArgs` (one run), `buildFootageDraftPieceArgs` and `buildFootageDraftJoinArgs` (pieces),
  `buildFootageDraftCaptions` (an ASS file), `planFootageDraft` and `planFootageDraftPieces` are the pure builders, for
  an app that runs ffmpeg its own way. ffmpeg runs in `<buildDir>/draft/`, so the captions and font paths are relative.
- `onProgress` reports the stage `draft` (the speech track, its declick when the film sets one, its loudness pass, the
  music track when it plays, the mix, then the film; in pieces the pieces take the film's first 80 % and the join the
  rest).
- `threads` sets ffmpeg's threads for every segment's decoder, the filter graph and the encoder. ffmpeg otherwise
  follows the host's cores, not a container's CPU quota, and the draft opens one decoder per segment: pass the
  worker's CPU limit (`threads: 1` on a 1-CPU worker), as with `normalize.threads`. The extra threads buy no speed
  under a quota but multiply the memory (a 20-segment draft on 4 visible cores: 1119 MB, 433 MB with `threads: 1`).

## OG images

`softure-marketing og` renders each `ogImages` entry with [Satori](https://github.com/vercel/satori)
and resvg to `<output.dir>/og/<id>.png`, at `size` (1200×630 for the headline cards and 1080×1350 for the
portrait posts by default), outside Next. The brand
supplies everything around the copy: the background and text colours, the logo and name in the top
corner, and the fonts. `data` is the template's input, checked by its own schema (each template's
fields are in the JSON Schema):

| Template | `data` |
| --- | --- |
| `headline-cta` | `headline` (≤ 90 characters), `eyebrow` (≤ 40), `cta` (≤ 32, a pill in `cta`/`onCta` colours), `tiles` (≤ 4 of `label` ≤ 24, `value` ≤ 16) |
| `headline-chart` | `headline`, `eyebrow`, `tiles` (≤ 3), `chart`: `viewBox` `[width, height]` and `paths` (1-8) of `d` (SVG path data), `tone` (`accent`, `cta`, `foreground`, `muted`), `fill` (a tint instead of a line), `strokeWidth` (view box units) |
| `big-number` | `number` (≤ 12 characters, unit included, e.g. `898 PLN`; shorter numbers get bigger type), `caption` (≤ 90, the sentence under it), `eyebrow` (≤ 40), `tiles` (≤ 2), `cta` (≤ 32), `source` (≤ 80, small at the bottom) |
| `carousel` | `slides` (2-10) of `headline` (≤ 90), `eyebrow` (≤ 40), `body` (≤ 200), `tiles` (≤ 2), `cta` (≤ 32), `source` (≤ 80); `counter` (`true`: `n/N` in the top corner) |

**Social posts.** `big-number` and `carousel` are written for a 1080×1350 portrait post (their default `size`) and
scale by the limiting side, so `"square"` and `"story"` hold the same copy. The logo and name sit on top, the copy
fills the middle, the call to action and the source line are pinned to the bottom. A carousel entry writes one file
per slide, `<output.dir>/og/<id>-1.png`…`<id>-<n>.png`, with a shared look; an `ogImages` id that a slide's file
would also take is refused. The limits are what the post holds: copy at every limit stays inside the frame's margin
(a test renders it and checks the pixels), and a word too long for the line is broken rather than run past the edge.

Values the app computes, such as a chart or a projected date, are computed by the app and arrive in
`data` as numbers, text or SVG paths; the package only draws them.

**Fonts.** Satori reads static `.ttf`, `.otf` and `.woff` files only, so OG images refuse a `.woff2`
file or a variable range (`"100 900"`) in `brand.fonts`, by its JSON path; add a static file for OG
next to it. Templates ask for a weight (the headline for 700, the copy for 400 and 600) and get the
nearest one the brand loads, so a card never names a weight that is not loaded (Satori would draw
another one silently). Satori draws nothing, or an empty box, for a character no font maps, so a
card is checked before layout: a character of the copy (or of `brand.name`) that none of the fonts
Satori would try has is refused with the image id, the JSON path and the characters, e.g.
`ogImages[0].data.headline: "…" (U+0105)` for a Polish letter with a `latin` subset file.
Subset files work: list `latin` and `latin-ext` (or more) for each weight, as Fontsource ships them,
and a text tries them in the order listed, then the other family. Satori uses one file per family,
weight and style, so the second file of a weight and style is registered as the family `<family> #2`
(the third as `#3`) and templates write `font-family: <family>, <family> #2`; `unicodeRange` does
not steer this, the first listed file that has the character draws it. A subset file must exist at
every weight the copy uses: a letter only a `latin-ext` file of another weight has would come out
lighter or heavier than its line, so it is refused like a missing one. Whitespace, format characters
and variation selectors are not checked; emoji are, and need a font that has them.

**An uploaded font file.** An app that lets its owner upload a brand font reads it with `readFontFileInfo(data)`
before storing it as a `brand.fonts` file: the `family` (the typographic family, name ID 16, else name ID 1), the
`format` (`ttf`, `otf`, `woff`, `woff2`), the `weight` (`{ kind: "static", value }` from `OS/2`, or
`{ kind: "variable", min, max, default }` from a `wght` axis), `cssWeight` (`"400"` or `"100 900"`, as a file's
`weight` takes it) and the `style`. `usableFor` answers each use, `captions` (the browser render: all four
formats), `draft` (libass: `.ttf` and `.otf` that name a family) and `cover` (Satori, OG images and the photo
cover: static `.ttf`, `.otf` and `.woff` at 100-900 in steps of 100), with `{ isUsable: false, reason, detail }`
where it cannot be used: `reason` is a code (`format`, `variable`, `weight`, `character-map`, `family-name`) the app
words in its own language, `detail` an English sentence for logs. A `.woff2` file is read but not drawn on the
cover, so refuse it there at upload, or ask for a `.ttf`, `.otf` or `.woff` next to it.
`findMissingCharacters(data, characters)` lists the characters the file has no glyph for, unique and in order
(whitespace skipped), e.g. the Polish letters an app requires. Both return error values for a broken file, never
exceptions.

**A thin Next route.** The `@softure-ai/marketing-kit/og` entry does not load Playwright, so a route
can render the same card per request, with live values in place of the configured `data`:

```ts
// app/calculator/opengraph-image.ts
import { join } from "node:path";
import { loadMarketingConfig, renderConfiguredOgImage } from "@softure-ai/marketing-kit/og";

export const runtime = "nodejs"; // resvg is a native module
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default async function Image(): Promise<Response> {
  const loaded = loadMarketingConfig(join(process.cwd(), "marketing.json"));
  if (!loaded.ok) throw new Error(loaded.error);
  const png = await renderConfiguredOgImage({
    config: loaded.config,
    id: "calculator",
    data: { headline: "Stop working at 49", cta: "Count your date" }, // optional: per-request values
  });
  if (!png.ok) throw new Error(png.error);
  return new Response(new Uint8Array(png.value), { headers: { "content-type": contentType } });
}
```

`@resvg/resvg-js` is a native module and `satori` carries its layout engine as 3.7 MB of source, which a bundler
writes into every server bundle that reaches it: list both in `serverExternalPackages` in `next.config.ts` when the
server draws (`serverExternalPackages: ["@resvg/resvg-js", "satori"]`).

A server that only reads, and draws elsewhere (a worker), imports `@softure-ai/marketing-kit/og/info` instead: a
photo's size and orientation (`readPhotoInfo`, `getCoverCrop`), a font file's facts and missing characters
(`readFontFileInfo`, `findMissingCharacters`), the brand's fonts (`loadOgFonts`, `findMissingGlyphs`), the photo
cover's limits and geometry (`PHOTO_COVER_SIZE`, `MAX_COVER_*`, `getCoverTextArea`, `isPointUnderCoverText`) and the
cover's types. It loads neither satori nor resvg; `/og` exports the same names with the same values.

`renderOgImage({ template, data, size, brand, fonts })`
renders without a `marketing.json` at all. For a carousel, pass `slide` (1-based) to either function;
`countOgSlides(template, data)` says how many there are.

### A video cover from a photo

`renderPhotoCover` (from `@softure-ai/marketing-kit/og` or the root) draws a Reels, Shorts or TikTok cover from a
photo the owner picks, instead of a frame of the film:

```ts
import { isPointUnderCoverText, loadOgFonts, renderPhotoCover } from "@softure-ai/marketing-kit/og";

const fonts = loadOgFonts(config.brand.fonts);
if (!fonts.ok) throw new Error(fonts.error);
const cover = await renderPhotoCover({
  photo: "covers/street.jpg", // a JPEG or PNG path, or its bytes
  focus: { x: 0.5, y: 0.35 }, // optional, the centre by default
  caption: "Stop working at 49", // optional
  colors: config.brand.colors,
  fonts: fonts.value,
});
if (!cover.ok) throw new Error(cover.error);
// cover.value: { jpeg, width: 1080, height: 1920, bytes, textBox, focusPoint }
if (isPointUnderCoverText(cover.value, cover.value.focusPoint, 40)) console.warn("the caption covers the photo's subject");
```

- The photo fills the part of the cover a profile grid shows: Instagram (since January 2025) and TikTok cut the
  centre 3:4 of a vertical cover for the grid (`getCoverGridWindow(size)`: rows 240 to 1680 of 1080×1920,
  `COVER_GRID_ASPECT`). With `fit: "grid"` (the default, `PHOTO_COVER_FITS`) the photo is scaled to cover that window
  and placed so the `focus` point (fractions of the upright photo's width and height) stays inside it, a tenth of its
  height from its edges where the photo allows (`getGridCoverCrop`): an upright 3:4 phone photo shows whole on the
  grid, and a 9:16 photo still fills the whole frame when its focus lets it. Where the photo leaves the frame's top
  and bottom bare, its own edge rows are stretched over them and blurred (drawn at an eighth of the size, about
  100 ms), so the full 9:16 view continues the photo. `fit: "frame"` scales the photo to cover the whole frame with the
  focus as near the centre as the photo allows (`getCoverCrop`), as before 0.84.0; its top and bottom eighth are not
  on the grid. EXIF orientation (JPEG `APP1`, PNG `eXIf`) is applied first.
- The text is set in the brand's heading font (the loaded weight nearest 700), centred, in the lighter of the brand's
  `foreground` and `background`, with a soft shadow and a gradient scrim of the darker one behind it. `tone: "dark"`
  swaps them (dark text over a light scrim); `tone: "light"` is the default. `tone: "auto"` (`PHOTO_COVER_TONES`)
  reads the photo under the text (its median brightness, the cropped photo drawn at a quarter size) and draws `dark`
  when the light colour reads under `COVER_LIGHT_TONE_MIN_CONTRAST` (2.2:1) against it, as over a white sky, else
  `light`; the result's `tone` names the tone drawn and `backdropContrast` the ratio the choice was made on. The text keeps to its part of the centre
  4:5 band (1080×1350 of 1080×1920; `getCoverBand(size)`), which the platforms keep when they crop the cover for the
  profile grid; a long caption wraps. A caption over 80 characters, a kicker over 40, a pill label over 32, text whose
  drawn pixels reach outside its part of the band (measured on the pixels, so it holds for any font) and a character
  the fonts cannot draw are errors, never drawn or clipped.
- `accent: true` draws the brand's `accent` colour (off by default, so a cover without it is unchanged): with
  `kicker-title` the kicker is set in it, with `pill` the box is the accent (opaque) and the label is `foreground` or
  `background`, whichever reads better on it. Another layout with `accent: true` is an error, and so is an accent
  whose contrast against what it stands on (the scrim colour for the kicker, the label for the pill) is under 3:1,
  the WCAG bound for large text (`MIN_COVER_ACCENT_CONTRAST`); the error names both colours and the ratio.
- `accentStyle` (with `accent: true`, `PHOTO_COVER_ACCENT_STYLES`) says how the `kicker-title` accent is drawn:
  `"text"` (the default) as above; `"box"` sets the kicker on an opaque accent box in `foreground` or `background`,
  whichever reads better on it, so an accent too weak as text still reads; `"auto"` draws text when the accent reads
  3:1 against the scrim and the box when it does not. A box no text colour reads on at 3:1 is still an error, with the
  reason. The `pill` accent is a box whatever the style. The result's `accent` says what was drawn
  (`{ style: "text" | "box", contrast }`, null without the accent).
- `layout` picks where the text goes (`PHOTO_COVER_LAYOUTS`). Without it, a caption is `title-bottom` and no caption
  is `photo`, so a call without `layout` draws what it always drew. A layout that needs a text it was not given, or a
  text its layout does not draw, is an error.

  | `layout` | Draws | Example |
  | --- | --- | --- |
  | `photo` | the cropped photo alone | `{ layout: "photo" }` |
  | `title-bottom` | the caption in the lower half of the band, the scrim rising from the bottom | `{ layout: "title-bottom", caption: "Stop working at 49" }` |
  | `title-center` | the caption in the band's middle third, the scrim a soft stripe behind it | `{ layout: "title-center", caption: "One evening, real numbers" }` |
  | `title-top` | the caption in the upper half of the band, the scrim falling from the top | `{ layout: "title-top", caption: "Retire at 49?" }` |
  | `kicker-title` | a small kicker line above the caption, in the lower half | `{ layout: "kicker-title", kicker: "Episode 3", caption: "The early retirement plan" }` |
  | `pill` | the caption as a short label in a rounded box of the dark colour (the box is its scrim), in the lower half | `{ layout: "pill", caption: "Lisbon, Portugal" }` |

- `textPosition` (`PHOTO_COVER_TEXT_POSITIONS`) moves the text block of `title-bottom`, `kicker-title` and `pill` up
  the band, so it can stand over empty sky or background instead of the people, without touching the photo's crop:

  | `textPosition` | Where the text block sits (1080×1920 cover) | Must fit |
  | --- | --- | --- |
  | `top` | its head 48 px under the band's top (row 333, about 17 % of the height); the scrim falls from the top | the band's upper half |
  | `upper` | its head 15 % of the band under its top (row 487, about 25 %); a soft stripe of scrim around it | the band's upper two thirds |
  | `middle` | centred in the band's middle third; a soft stripe of scrim around it | the middle third |
  | `lower` | its head on one row (1180 of 1920: a boxed kicker and a two-line title at the largest type end 120 px above the band's lower edge); a taller block moves up to end there (the default); the scrim rises from the bottom | the lower half |

  `lower` starts every block of a kicker and a title on one or two lines on the same row, so the kickers and titles of
  a profile's covers line up on the grid (before 0.84.0 its foot was fixed and the head moved with the number of
  lines). The other layouts have their own place and refuse
  it. The result's `textPosition` says where the block went (null for the layouts that take no position).

- `textOffsetPercent` (0 to 100, fractions allowed) gives the same layouts a precise height instead of a
  `textPosition`: the drawn block (its shadow included) sits that far down the text area, `getCoverTextArea(size)`,
  the centre 4:5 band without the top bar and the foot the networks' apps draw over (`COVER_SAFE_TOP` 15 %,
  `COVER_SAFE_BOTTOM` 35 % of the height: rows 288 to 1248 of a 1080×1920 cover). 0 puts its top at the area's top,
  100 its foot at the area's foot, 50 centres it; the scrim is a soft stripe around it. Every value fits a block that
  fits the area; a taller block is refused naming the area's rows. Refused together with `textPosition` (`auto` included), and by the
  other layouts; `people`, when asked for, says whom the block covers. The result's `textOffsetPercent` answers it (`textPosition` is then null). The safe zones are the
  largest of Reels, TikTok and Shorts (top: Google's 288 px of 1920, TikTok's 240; foot: Meta's and Google's 35 %,
  672 px, TikTok's 660), checked 2026-12-22; they are not the right-hand buttons' column, so keep a block short.

- **The people on the photo.** `findPeople: true` finds the people on the photo with a local detector (YOLOX-Nano,
  `findPhotoPeople`, about a second of CPU, no network) and the result's `people` answers them: `people` (each person
  the crop shows, as a box in the cover's pixels with the detector's score; a person less than a quarter in view or
  narrower than 2 % of the width is left out), `covered` (the indexes of the people the drawn `textBox` meets: any
  shared pixel counts), `positions` (for `title-bottom`, `kicker-title` and `pill`: each position the text fits at,
  with its text box, whom it would cover and how busy the photo is under it, `detail` 0 to 1), `clearPosition` (the
  position covering no one over the least busy photo, so empty sky or a plain wall first; null when every one covers
  someone) and `found` (the detector's finding on the whole photo). `textPosition: "auto"`
  (`PHOTO_COVER_TEXT_POSITION_OPTIONS`) finds them too and draws at `clearPosition`, or, when every position covers
  someone, at the one covering the fewest pixels of people; the result's `textPosition` is the one chosen. Pass
  `people: result.people.found` to draw the same photo again (another size, a preview) without finding them again. An
  app that bundles the kit copies `models/yolox-nano-416.json` and `models/yolox-nano-416.f16` next to its bundle and
  names that folder in `peopleModelsDir`. A missed person (a back turned in the dark, a tiny figure) is not avoided.

- The result is a baseline JPEG (`quality` 90 by default) of exactly the size, with its `width`, `height` and
  `bytes`. No network, no system fonts. An ICC profile in the photo (e.g. Display P3) is not converted: its values are
  taken as sRGB.
- **Memory and time.** Every drawing runs on a libuv thread (resvg's `renderAsync`) and frees its parsed SVG, the
  photo's bytes and its decoded pixels when it is done, so covers drawn one after another keep resident memory flat
  instead of growing by about 125 MB each until a collection. The text is drawn in the rows around it (the same pixels
  as the whole frame), each layout once per cover, the four `auto` positions at the same time, and the photo's quarter
  size sample once for the positions and the tone. Measured on 4 CPUs (Node 22): a kicker-title cover with `tone` and
  `textPosition` `auto` plus its 540×960 preview from a 12 MP photo takes about 1.1 s (2.0 s before 0.83.2). The peak
  of a cover is about one decoded photo over the process: decoding a 48 MP photo needs about 550 MB.
- `encodeJpeg: ({ data, width, height, quality }) => Buffer | Promise<Buffer>` replaces the kit's pure-JavaScript
  `jpeg-js` (150 to 250 ms for a 1080×1920 cover) with the app's encoder, which answers a baseline JPEG without an ICC
  profile; `data` is RGBA. With `sharp` installed:

  ```ts
  import sharp from "sharp";

  const encodeJpeg = ({ data, width, height, quality }) =>
    sharp(data, { raw: { width, height, channels: 4 } }).removeAlpha().jpeg({ quality, chromaSubsampling: "4:2:0" }).toBuffer();
  const cover = await renderPhotoCover({ photo, colors, fonts, caption: "Lisbon in three days", encodeJpeg });
  ```

  An answer that is not a JPEG fails the cover with an error naming it.
- The result also says where things landed, in pixels of the cover: `textBox` (`{ left, top, right, bottom }`, right
  and bottom excluded) is the drawn text with its shadow, the box the fit check measured (null for layout `photo`), and
  `focusPoint` (`{ x, y }`) is where the focus point landed after the crop, off-centre when the photo's edge stopped the
  shift. `isPointUnderCoverText(cover, point, marginPx = 0)` says whether a point lies inside `textBox` grown by the
  margin on every side, so every app tests "the text covers the subject" the same way.

## Requirements

- Node 22, **ffmpeg** in PATH.
- A Chromium for the recording and the screenshots: Playwright's own, or `PLAYWRIGHT_CHROMIUM_PATH=<path>`.
- A Chrome for hyperframes: downloaded on the first render (into `~/.cache/hyperframes/chrome`; an older
  `~/.cache/puppeteer/chrome-headless-shell` is still used when it is there), or `HYPERFRAMES_BROWSER_PATH=<path>`
  (a Chromium headless shell works).
- The CLI runs hyperframes with `HYPERFRAMES_NO_TELEMETRY=1` unless you set it yourself.

## Licences

| Asset | Licence | How the package handles it |
| --- | --- | --- |
| hyperframes `0.9.20` | Apache-2.0 | npm dependency, pinned, run from `node_modules`; the EDL overlays' motion is adapted from its registry blocks (`lt-soft-pill`, `marker-highlight`, `hw-arrow`, `push-in`), credited in [NOTICE](NOTICE) |
| GSAP | GreenSock's standard "no charge" licence | npm dependency `gsap`; `gsap.min.js` is copied into the project's build folder at render time, never shipped in this package |
| Fonts | the project's | not bundled; `brand.fonts` names the files, copied next to the composition at render time |
| Sound effects | the project's | not bundled; `sfx` names the files |
| ElevenLabs | paid API | key from `ELEVENLABS_API_KEY`, only with `--commit` |
| satori, @resvg/resvg-js | MPL-2.0 | npm dependencies, unmodified; resvg ships a prebuilt native binary per platform |
| jpeg-js | BSD-3-Clause | npm dependency, unmodified, pure JavaScript (the photo cover's JPEG encoder) |
| Silero VAD 6.3 weights | MIT | `models/silero-vad-16k.f32`, the 16 kHz network's weights extracted from Silero's ONNX model, unmodified, run by `speech-activity.ts`; licence in `models/LICENSE-silero-vad.txt`, credited in [NOTICE](NOTICE) |
| YOLOX-Nano weights | Apache-2.0 | `models/yolox-nano-416.f16` and `models/yolox-nano-416.json`, the weights (float16) and the list of operations of Megvii's YOLOX-Nano ONNX model, run by `src/og/people.ts`; licence in `models/LICENSE-yolox.txt`, credited in [NOTICE](NOTICE) |
| CAM++ (3D-Speaker) weights | Apache-2.0 | `models/campplus-voxceleb-16k.f16`, the speaker embedding network of 3D-Speaker's `speech_campplus_sv_en_voxceleb_16k` with its batch norms folded, stored as float16, run by `speaker-embedding.ts`; licence in `models/LICENSE-campplus.txt`, credited in [NOTICE](NOTICE) |

## Limitations

- Actions have no conditions or loops; a scene that needs them stays a `sceneModule`.
- Three formats: `9:16` (1080×1920), `1:1` (1080×1080) and `16:9` (1920×1080). A phone film is a framed phone laid
  out by the geometry table in `src/compose/timeline.ts` (in 16:9 the phone stands left, the copy right);
  one phone recording renders in every format; `layout` in `marketing.json` moves the copy and the end card, not the
  phone. A desktop film (`device.kind: "desktop"`) is 16:9 only: the recorder opens a desktop browser (no touch,
  mouse clicks) and the film frames it as a browser window whose address bar shows the end card's URL. The same
  scene can record both when the app is responsive. Camera scales are relative to the screen, so an element as wide
  as a desktop page needs a lower scale (about 1.2) than on a phone, or the zoom crops it.
- ElevenLabs is the only real voice provider; the estimate is an upper bound in credits, not money.
- Footage films: the cut works from the transcript and each clip's role only, never from the picture (no "best take"
  detection); `estimateFootageFilm` prices seconds billed at the caller's rates, since the providers' reference pages
  give no per-call price.
- Footage films need an ffmpeg with `zscale` (libzimg) for HDR clips; the static builds, Homebrew's and Debian's have
  it, and `checkFootageTools` says when it is missing.
- The worker image is linux/amd64 only: Chrome for Testing publishes no linux arm64 chrome-headless-shell.
- Two OG templates.

## Development

```bash
npm test                                   # unit tests (FIRE's, ported), the contract, the architecture test
npm run schema -w @softure-ai/marketing-kit # regenerate schema/marketing.schema.json after changing the schema
MARKETING_KIT_RENDER=1 \
PLAYWRIGHT_CHROMIUM_PATH=... HYPERFRAMES_BROWSER_PATH=... \
  npx vitest run tools/marketing-kit/tests/render.test.ts   # the fixture film end to end (~1.5 min)
```

The render test copies [examples/fixture/](examples/fixture/) into a temporary folder, generates a tone
as its voiceover and tones as its sound effects with ffmpeg, runs `softure-marketing all` and checks the
MP4 with ffprobe. For the footage film it also generates three clips with ffmpeg's test sources (a portrait clip
with a display rotation and sound, landscape b-roll, an HLG HDR clip; ours, CC0, nothing binary in the repository),
checks the dry run pays nothing and renders `footage --placeholder`. `MARKETING_KIT_KEEP=1` keeps the folder. CI runs it on every push in the `render` job of
[ci.yml](../../.github/workflows/ci.yml), with hyperframes on its own chrome-headless-shell and ffmpeg from a
pinned static build.

The screenshot tests (`tests/screenshot.test.ts`, `tests/shots-cli.test.ts`) drive a browser against
static pages and the fixture app. They run whenever a Chromium is available (`PLAYWRIGHT_CHROMIUM_PATH`
or Playwright's own) and fail if `PLAYWRIGHT_CHROMIUM_PATH` names a missing file; CI points it at the
runner's Chrome.
