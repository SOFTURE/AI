# Changelog

Newest first. Each version lists what changed for an app that uses `@softure-ai/seo`. When an app has run a version in
production, the version gets a line `verified in: <app>@<commit>` ([docs/05](../../docs/05-adoption-playbook.md),
"Definition of done"). Versions before the first one below are described in their GitHub Releases (`seo@x.y.z`).

## Unreleased

- A path with a space is a path on the site again (#1876): `buildCanonicalUrl` encodes the space (`%20`) as before
  0.2.10 instead of refusing it, so one such page no longer breaks the blog's metadata or an IndexNow batch. A
  backslash and control characters are still refused.

## 0.2.10

- A path on the site (the options' paths, `buildCanonicalUrl`, a sitemap contributor's entry) is refused when it holds a
  backslash, a space or a control character, not only when it starts with `//` (#1876): the URL parser can read such
  a path as another host. `createPageMarkdown` leaves a path ending in more than one `/` to the page.

## 0.2.9

- `createPageMarkdown` keeps each Markdown answer by the path it rendered (#1876). In 0.2.8 a path the app redirects
  (e.g. its trailing-slash variant) could store that redirect under the page's own address, so the page answered with
  a redirect to itself for `cacheSeconds`. An invalid `selfOrigin` is now refused when the piece is created, and a
  render that fails unexpectedly is reported through `onError` and not kept.

## 0.2.8

- `createPageMarkdown` keeps each page's Markdown answer for `cacheSeconds` (default 60, at most 500 pages, one
  render for concurrent requests), so an agent's repeated requests no longer render the page each time (#1876). A
  new option `maxHtmlBytes` (default 5 MiB) caps the page it reads; a larger page is reported through `onError` and
  left to the page. A rendered body it does not read (a redirect, an error page, not HTML) is released at once.

## 0.2.7

- `createPageMarkdown` no longer fails a Markdown request when the rendered page has a canonical link that is not a
  URL, or when its body cannot be read (#1876): the frontmatter keeps the page's own address, and a page that cannot
  be read or converted is reported through `onError` and left to the page.
- A sitemap contributor's entry is now checked field by field (#1876): a `lastModified` that is not a valid `Date`, a
  `changeFrequency` outside the sitemap's values or a `priority` that is not a number from 0 to 1 is logged and left
  out of the entry, which keeps its URL; an entry that is not an object is logged and left out. `formatSitemapXml`
  escapes `changefreq` and `priority` like `loc`.

## 0.2.6

- Security (#1728): the package no longer pulls `css-what` 6 (GHSA-4x64-245j-54h4, GHSA-2xp8-p559-r942,
  GHSA-9j36-46c5-8qff) into an app. `htmlToMarkdown` parses with `htmlparser2`, selects with `css-select` 7 (`css-what`
  8.1) and writes Markdown with its own serializer; `node-html-parser` and `node-html-markdown` are gone. Headings,
  paragraphs, emphasis, links, images, lists, code, quotes and tables come out as before. An app can drop its
  `css-what` or `css-select` override.

## 0.2.5

- `NEXT_DEFAULT_HTML_LIMITED_BOTS` follows Next 16.5's default list (#1692): its first two entries are now
  `[\w-]-Google|Google-[\w-]`, word for word as Next ships them. The list still matches the same user agents,
  since the expression is unanchored. `node-html-parser` ^9.0.10.

## 0.2.4

- Static sites (#1539): `resolveStaticSeoSettings({ origin, ...seoOptions })` resolves the settings without
  `softure.config.ts`; `formatRobotsTxt(robots)` and `formatSitemapXml(urls)` write the text Next writes for the same
  objects (the sitemap URL XML-escaped); `buildSeoHeadTags(page, settings)` and `renderSeoHead(page, settings)` give
  a page's title, description, canonical, Open Graph, Twitter card, robots `noindex` and JSON-LD scripts, escaped;
  `serializeJsonLd(data)`; `SEO_ROUTES`. All in the root entry, framework-free and Workers-safe.
  - Migrate: nothing. A static site that writes these files by hand can replace that code (README, "Static sites").

## 0.2.3

- Runs on Cloudflare Workers (runtime-providers RP-7): the manifest lists `runtimes: ["node", "workers"]` and the
  entries `.`, `./server`, `./proxy`, `./next` are declared Workers-safe (`softure.workers`).
  - Migrate: nothing.

## 0.2.2

- **Dependencies:** `node-html-parser` ^9.0.7 (was ^9.0.6). `htmlToMarkdown` output is unchanged.

## 0.2.1

- `node-html-parser` ^9.0.6 (was ^6.1.13). `htmlToMarkdown` output is unchanged.

## 0.2.0

- **Breaking (#446):** the built-in `pl` dictionary is gone; English is the only built-in copy and the fallback for
  every other locale, which is now any BCP 47 tag. Migrate: an app that shows Polish keeps its own translation and
  passes it as the overrides for its locale, `seo({ messages: { pl: myTranslation } })`; a key it leaves out reads
  English.

## 0.1.9

- OG card fonts for an app's own `opengraph-image` routes, without the blog (#414): `@softure-ai/seo/server`
  exports `loadOgFonts(fonts)` (paths from the app's root, cached for the process) and
  `createOgFontLoader({ root, label })`, with the types `OgFontSource`, `OgFont`, `OgFontsResult`. An app can drop
  its own loader. It is core's loader (`@softure-ai/core/og`), so this release needs the core release that has it.
- Requires `@softure-ai/core` `^0.1.11`, the release with `@softure-ai/core/og` (#414).

## 0.1.8

- `createPageMarkdown`: a redirect of the internal render now answers as the same redirect, its `Location`
  moved from the app's own server to the site origin, with `vary: Accept`, so an agent follows it asking for
  Markdown again; before, the HTML page answered the Markdown request (#324).
- `createPageMarkdown`: a 404 or 410 HTML page answers its `<main>` as Markdown with the same status.
- `htmlToMarkdown`: a header or footer that no article, section or aside holds is dropped wherever it sits in
  the root, also inside a layout wrapper; before, only one placed directly in the root was.

## 0.1.7

- Markdown for agents: `createPageMarkdown(config, options)` in the new `@softure-ai/seo/proxy` entry answers a GET or
  HEAD of a sitemap page whose `Accept` asks for Markdown with the page's main element as Markdown (`vary: Accept`,
  `cache-control: private`, `x-markdown-tokens`). The page is rendered by a request to the app's own server with no
  cookie, authorization or query; anything but a 200 HTML page with the element leaves the request to the page.
  Options: `paths`, `cacheSeconds` (60), `selfOrigin`, `root`, `remove`, `onError`. Nothing changes for an app that
  does not chain it.
- `prefersMarkdown(accept)` in the root entry and `htmlToMarkdown(html, { root, origin, url, remove, frontmatter })`
  in `@softure-ai/seo/server`.
- New dependencies: `node-html-markdown` 2 and `node-html-parser` 6.

## 0.1.6

- `robots.other` (default `{}`): more `name: value` lines written in every group of `robots.txt`, e.g.
  `{ "Content-Signal": "ai-train=yes, search=yes, ai-input=yes" }`; a list writes one line per value. Every group gets
  them, the one closing switched-off categories too, since a crawler with a group of its own reads only that group.
  Names the module writes itself (`User-agent`, `Allow`, `Disallow`, `Sitemap`) and values with a line break are
  refused at start-up. `RobotsRule` has the matching `other` field (Next's shape).
- README: signing IndexNow requests (e.g. web-bot-auth) through `submitToIndexNow`'s `fetchImpl`.
- The package tarball ships `CHANGELOG.md`; the README drops a stale status line.

## 0.1.5

- Described in the GitHub Release `seo@0.1.5`.
