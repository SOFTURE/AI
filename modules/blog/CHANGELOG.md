# Changelog

Newest first. Each version lists what changed for an app that uses `@softure-ai/blog`. When an app has run a version in
production, the version gets a line `verified in: <app>@<commit>` ([docs/05](../../docs/05-adoption-playbook.md),
"Definition of done"). Versions before the first one below are described in their GitHub Releases (`blog@x.y.z`).

## Unreleased

- Dependencies (#2131): `markdown-it` ^15.2.1.

## 0.5.9

- **The refresh route empties the proxy's caches (#1876):** `refreshBlogCache` also empties the remembered Markdown
  reads and the 301/410 decisions of the proxy in that process, so a text withdrawn with `--withdraw` stops answering
  as Markdown at once instead of up to 60 s later. Other processes of the app follow within `ttlMs`.
- The Markdown piece keeps misses (unknown or unpublished slugs) apart from texts, so made-up slugs never push a real
  text out of its cache.
  - Migrate: nothing.

## 0.5.8

- **The Markdown piece of the proxy keeps its reads (#1876):** `createBlogMarkdown` keeps a read (a published text,
  or none) for 60 s (`ttlMs`) in a process cache of at most 500 slugs (`maxEntries`), as the redirect piece keeps its
  decisions; a failed read is not remembered. `createBlogProxy` passes `ttlMs`, `maxEntries` and `now` to both pieces.
- The redirect piece keeps the decisions for unknown paths apart from its redirects and 410s, so made-up paths never
  push a real decision out of the cache.
  - Migrate: nothing.

## 0.5.7

- **A request path that cannot name a text costs no read (#1876):** `getTextBySlug`, and with it the article and term
  pages and the article's OG card, answers a segment that is not a slug (kebab-case, at most 100 characters) as no
  text before the cached read: a 404 page, or the blog's own card.
  - Migrate: nothing.

## 0.5.6

- Dependencies (#1865): `markdown-it` ^15.1.0, `markdown-it-footnote` ^4.1.0.

## 0.5.5

- **Hosts that refuse automated link checks (#1600):** `quality.externalLinks.refusingHosts` names hosts (with their
  subdomains) whose 401, 403 or 429 answer to `check --external` is the warning `external-link-refused` instead of the
  error `external-link-dead`; every other status and network failure stays an error. External findings now follow the
  `severity` overrides like every other rule. `checkExternalLinks` takes the hosts as an optional third argument.
  - Migrate: nothing. An app whose weekly run is red on a live page that refuses the runner lists that host.

## 0.5.4

- Runs on Cloudflare Workers (runtime-providers RP-4): the manifest lists `runtimes: ["node", "workers"]`, and
  `./server` and `./jobs` are declared Workers-safe (`softure.workers`) now that `@softure-ai/jobs` runs there.
  - Migrate: nothing.

## 0.5.3

- The entries `.`, `./next`, `./ui`, `./proxy` are declared Workers-safe (`softure.workers`, runtime-providers RP-7); the pages, the proxy and
  the sitemap reach the database through `@softure-ai/db/request` (db `^0.1.15`). On Workers, give the OG card fonts
  as https URLs: a Worker has no app folder to read a font path from. `./server` follows once `@softure-ai/jobs` runs
  on Workers (RP-4), and so does `workers` in the manifest's `runtimes`.
  - Migrate: nothing.

## 0.5.2

- **The quality gate no longer stalls on a crafted line (#1109, #1110, #1111):** the heading, list item and footnote
  definition patterns of `splitBlocks` match only the block marker and read the rest of the line by position, so a
  long whitespace run before a line separator (U+2028, U+2029, a bare CR) no longer takes quadratic time
  (code-scanning `js/polynomial-redos`). Blocks of ordinary Markdown are unchanged. Migrate: nothing.

## 0.5.1

- **`markdown-it` 15.0.3 or newer (#1101):** the dependency floor rises from `^15.0.2` to `^15.0.3`, which fixes two
  quadratic-time denial-of-service advisories (GHSA-vfgh-jcmw-g37q, GHSA-gfr2-rv44-r23c) on article bodies. Migrate:
  nothing. The same audit found an unauthenticated remote code execution in `next` 16.0.0 to 16.4.0
  (GHSA-2464-fhr4-w9xw, GHSA-673q-mjm6-r5xr): the module's peer range stays `^16.0.0`, so update the app's own `next`
  to 16.4.1 or newer.

## 0.5.0

- **A term page no longer renders every article (#937):** `findArticlesLinkingTerm` (and `findArticlesLinkingTermFor`,
  the ready-made term page) reads the links with the new `findLinkedTerms(markdown, options)`, which parses the text
  without rendering it, so no block plugin runs. The result is the same list of articles. An app that stubbed block
  `render` in its own `renderPageBody` call to find the links can call `findArticlesLinkingTermFor` or
  `findLinkedTerms` instead.

## 0.4.2

- **`emoji` passes `©`, `®` and `™` written as text (#712):** the rule no longer flags these signs unless U+FE0F
  follows them, so a footer such as `© 2026 Product name` passes `checkCopyText` and the article check. Real emoji
  and the signs in emoji presentation (`©️`) stay errors. An app that filtered this finding out by hand can drop the
  filter.

## 0.4.1

- **`dash-pivot` catches two more pivots (#699):** a spaced dash with a number on one side only (`Up to 65 — after
  tax.`) and an em dash glued to two words (`small—they`). Only a dash with a number on both sides passes as a range
  (`2020 – 2024`, `20% – 30%`, `$10 – $20`); a glued en dash (`Warsaw–Berlin`) still passes. An app that added its
  own voice phrase for these pivots can drop it.
- **`stacked-asides` ignores formulas (#700):** a word in an aside counts from two letters up, so formula variables
  and one-letter words no longer make an aside worded. `K × (1 + r/m)^(m × n)` passes `checkCopyText` and gives no
  warning in an article; real worded asides are flagged as before.

## 0.4.0

- **A voice check for copy that is not an article (#690):** `checkCopyText(text, { mode, quality })` from
  `/server` checks landing text, posts and mails with the same `quality` options as `blog()`; `mode: "channel"` also
  flags markdown that a plain-text editor shows as noise (README, "Copy that is not an article"). An app that
  composed `plRuleset`, `toProse`, `splitSentences` and `wordPattern` into its own checker can replace it with this
  call.
- **New rules:** `verdict-label` ("Conclusion:" at a sentence start) and `fragile-spot` ("the weakest link") in both
  rulesets, errors; `not-x-but-y-bare` in `pl`, the contrast without the leading pronoun, a warning in articles and an
  error in copy; `stacked-asides`, two worded asides in one sentence, a warning in articles. An article that uses
  these phrases now gets findings; `quality.severity` turns any of them off. Copy-only rules: `dash-pivot`,
  `channel-markup`.
- `StylePattern` has an optional `copySeverity`; `resolveStyleSettings(options)` and the `StyleSettings` type are
  exported for apps that run the style rules themselves.

## 0.3.3

- **The runner is the caller's choice (#670):** `blog-links.yml` takes the input `runs-on`, JSON: one label
  (`'"ubuntu-latest"'`, the default) or an array of labels (`'["self-hosted","linux"]'`). Nothing to do for an app
  that stays on GitHub's hosted runners; the deploy README, "Runner", lists what a self-hosted runner needs.

## 0.3.2

- **Docs fix (#620):** README §8 now writes the `outputFileTracingIncludes` key for the article card with escaped
  brackets, `"/blog/\\[slug\\]/opengraph-image"`. Turbopack reads the keys as globs, so the old
  `"/blog/[slug]/opengraph-image"` traced nothing and a standalone build shipped no brand fonts (every card answered
  500, ENOENT). An app that copied the old key replaces it with the escaped one; the escaped key works with webpack too.

## 0.3.1

- **Fix (#549):** the CLI no longer pulls the optional `@softure-ai/jobs` peer into a single-file bundle. It loads
  `@softure-ai/blog/jobs` by a specifier bundlers do not follow, so an app that bundles `runBlogCli` without jobs
  builds and starts with no alias or stub. An app that bundles the CLI and uses the `blog.indexnow` queue passes
  `runBlogCli({ enqueueIndexNow: enqueueBlogIndexNow })` (new option, type `EnqueueBlogIndexNow` from
  `@softure-ai/blog/cli`). `node_modules` installs need no change.

## 0.3.0

- **Breaking (#509):** tool blocks return data and leave React out of the config. `defineToolBlock` moved from
  `@softure-ai/blog/ui` to the root entry `@softure-ai/blog` (also `/server`) and no longer takes `Island`: its page
  node is a plain `BlogToolNode` (`{ kind: "blog-tool", directive, tool, props, html, mode, className }`), so a
  config that registers it imports no React. The page renders it with the app's islands, passed by tool name as
  `view.tools` (`BlogViewOptions.tools`, `ArticleBody`'s `context.tools`, or `renderToolNode(node, islands)` in an
  app's own page). A tool without an island keeps its static HTML.
- `mode: "append"` keeps the static HTML and mounts the island in an element after it (`replace` stays the default).
- `lazyToolIsland(() => import(…))` (`/ui`): the island's code loads only after hydration of a page that shows it.
- `defineToolBlocks({ name, tools })`: several tools behind one directive, picked by its `type` attribute.
- `BlockPlugin.numbers` may return `null`: no `block-numbers` check for that block.
- Migrate: in the module the config imports, import `defineToolBlock` from `@softure-ai/blog` and drop `Island`;
  build `export const BLOG_TOOLS: BlogToolIslands = { "<name>": Island }` in a plain module (no `"use client"`) from
  the `"use client"` island components (a lazy one is `export const X = lazyToolIsland(() => import("./x").then((m) =>
  m.X))` in a `"use client"` module); pass `view={{ tools: BLOG_TOOLS }}` to
  `BlogArticlePage` and `GlossaryTermPage` (or `context.tools` to `ArticleBody`). An app with one directive for
  several tools replaces its own dispatch with `defineToolBlocks` and keys `BLOG_TOOLS` by `type`.
- The IndexNow submit as a retried job (#493). With `@softure-ai/jobs` and a `blog.indexnow` queue in
  `jobs({ queues })`, `softure-blog publish --commit` enqueues one job with the changed paths (deduplicated by a hash
  of the paths) instead of submitting at once, and prints `indexnow: queued …` (`blog|indexnow|queued|<count>|<job
  id>|<new|duplicate>|<paths>`). The new entry `@softure-ai/blog/jobs` has the worker's handler (`blogJobHandlers`):
  it retries an unreachable engine, a 5xx and a 429 (after its `Retry-After`) and fails at once on any other 4xx.
  `enqueueBlogIndexNow(ctx, run.changes)` is the enqueue for an app's own publishing path. `@softure-ai/jobs` is a
  new optional peer; without the queue nothing changes.
- `BlogIndexNowOutcome` has a new member, `queued`: an exhaustive `switch` over it needs the case.
- Migrate (opt-in): add `jobs({ queues: { "blog.indexnow": {} } })` (with `@softure-ai/jobs` installed and migrated),
  spread `blogJobHandlers` into the worker's handlers, and, in an app's own publishing path, replace
  `submitBlogChanges(config, run.changes, { commit: true })` after a committed run with
  `enqueueBlogIndexNow({ db, clock, config }, run.changes)`. A release script that parses `blog|indexnow|submitted`
  accepts `queued` as success too.

## 0.2.0

- **Breaking (#446):** the built-in `pl` dictionary is gone; English is the only built-in copy and the fallback for
  every other locale, which is now any BCP 47 tag. Migrate: an app that shows Polish keeps its own translation and
  passes it as the overrides for its locale, `blog({ messages: { pl: myTranslation } })`; a key it leaves out reads
  English. `disclaimer`, cluster and 410 link labels take any locale key; `locales` is keyed by any tag;
  `DEFAULT_OPEN_GRAPH_LOCALES` is replaced by `getDefaultOpenGraphLocale(locale)` (the locale's likely
  `language_TERRITORY`).

## 0.1.13

- Tool blocks (#413). `defineToolBlock({ name, schema, renderStatic, Island })` (`/ui`) turns a `::name{…}` directive
  into an interactive tool: the page's server HTML holds the static version in a mount point and `BlogToolIsland`
  (a client component) swaps in `Island` with the props the schema parsed; the Markdown answer carries the static
  version (or `markdown(props)`); `requires`, `numbers(props)`, `renderInvalid` and `className` are optional.
  `BlockPlugin.validate(block)` (new, optional) lets any directive plugin refuse readable but wrong attributes; the gate
  reports them as `block-directive`, which a tool block does with its schema's issues.
- The OG font loader lives in `@softure-ai/core/og` and an app reaches it from `@softure-ai/seo/server` for cards
  outside the blog (#414). The blog still exports `createOgFontLoader`, `loadBrandOgFonts` and their types from
  `/server` and `/next`, with the same `Blog OG card: brand.fonts[i]` messages; seo stays an optional peer.
- The `@softure-ai/ui` peer range also accepts 0.2.0.
- Requires `@softure-ai/core` `^0.1.11`, the release with `@softure-ai/core/og` (#414).

## 0.1.12

- The method page takes the app's own sections (#380). `BlogMethodPage({ sections })` and
  `BlogMethodView({ context, sections })` take `BlogMethodSection[]` (`{ id, title, body }`, `body` a node or a string
  in a paragraph) in place of the five default sections, so a section can hold a list, a link or a `mailto:` address.
  The AI disclosure still opens the page and the footer note still closes it. New types: `BlogMethodSection`,
  `BlogMethodViewProps` (`/ui`), `BlogMethodPageProps` (`/next`).
- Fact rules read the value where the pattern points and check every year (#379). A pattern with a capture group
  reads the value from group 1 (its first number), so a sentence that quotes another amount before the keyword no
  longer fails; without a group 1 holding a number the value is the first number of the sentence, as before. The value passes when
  it is one of the values of any year the sentence names, not only the first. `onUnknownYear: "warn"` (default
  `"skip"`) makes a sentence none of whose years has values a warning of the rule's id.

## 0.1.11

- Quality and helpers for a data-driven blog (#318):
  - `BlockPlugin.numbers(block)` and the rule `block-numbers`: every significant number of the paragraph right
    before and right after a block is one of the block's numbers. `FoundBlock` gains `endLine` and `content`.
  - `quality.facts` with `factRule({ id, description, patterns, allowedValues(year), unit, expires, severity })`:
    the first number of a sentence that quotes the rule must be a value of the sentence's year (`unit` `"cents"`
    or `"bps"` for hundredths). The rules join the catalog under the group `facts`.
  - `softure-blog refresh [<path>...] [--today]` (no database) and `findTextsToRefresh`: the published texts that
    are stale or quote a fact rule whose value changed (`expires: "yearly" | "quarterly"`) after `current_as_of`.
  - `readForStaticPage(read, { onError })` (`/server`) and `getStaticPublishedArticles(config)` (`/next`): nothing
    during `next build`, nothing (logged) when the read fails.
  - `readArticleDir(dir)` (`/server`, `/cli`): the content folder as `softure-blog` reads it.
  - `createBlogProxy(config)` (`/proxy`): `createBlogMarkdown`, then `createBlogRedirects`.
  - `selectFeaturedArticles(articles, { limit })` (`/server`) and `getFeaturedArticles(config, { limit })`
    (`/next`): pillars first, then the newest.
- The views take the app's look (#317). `BlogPageContext` gains `classNames` (one class per element, see
  `BLOG_SLOT_CLASSES`), `unstyled` (drop the `blog-*` classes; `blog-visually-hidden` stays until the app maps
  it) and `layout` (the app's page frame in place of `<main class="blog-page">` and its header, given `title`,
  `lead`, `crumbs`, `meta` and `children`). The ready-made pages take them as `view`, the listing also
  `renderCard`. Without them the markup is unchanged.
- `BlogPageContext.disclaimer` is a `ReactNode`: a string renders in a paragraph as before, any other node (a
  sentence with links) as given; `view.disclaimer` replaces the configured one.
- `blog({ aiDisclosure: true })` opens the method page with an AI disclosure (`method.aiTitle`,
  `method.aiBody`; AI Act art. 50(4)) and swaps "who writes" for `method.whoBodyAi`, which claims no human
  editorial control. Default `false`.
- The OG card: `renderArticleOgImage({ logo })` draws the app's mark before the brand's name, the label line
  is `brand.colors.muted` (default the foreground, so the default card is unchanged), and
  `createBlogArticleOgImage({ logo, label })` builds the route; `BlogArticleOgImage` is the default one.
- `/server` exports `getBodyOptions`, `findArticlesLinkingTermFor`, `getPageContext` and `createOgFontLoader`
  (the same functions as `/next`), for renderers outside Next.
- `RelatedList` (the "read next" section) is exported from `/ui`, with its props `RelatedListProps`, so an app's
  own article view places it (#332). New slots `relatedTitle`, `relatedList` and `relatedItem` take the app's
  classes; they have no default class, so the markup without them is unchanged.
- The static pages' Open Graph (#332): `buildBlogIndexMetadata`, `buildGlossaryIndexMetadata` and
  `buildMethodMetadata` set `locale` as the article and term pages do, and take `images` (Next's
  `openGraph.images`), so an app carries its layout's card over; Next replaces the layout's `openGraph` with the
  page's. `buildMethodMetadata(config, { images })`; types `StaticMetadataInput` and `BlogOpenGraphImages` on
  `/next`.
- Reads driver errors with `findDriverError` and `isConstraintViolation` from `@softure-ai/db` instead of a private copy. Same behaviour;
  requires `@softure-ai/db` `^0.1.7` (#313).
- `formatDay` (`/pages`) and the `stale` quality rule use core's `formatCalendarDay` and `calendarDaysBetween`;
  same output. Requires `@softure-ai/core` `^0.1.9` (#312).
- `BLOG_RATE_LIMIT_BUCKETS` declares `key: "ip"` on `blog-refresh` (security 0.1.8 bucket kinds).
- Requires `@softure-ai/security` `^0.1.8`: earlier versions refuse the `key` field.

## 0.1.10

- `/next` exports `getBodyOptions(config, terms)`, the `RenderPageBodyOptions` the ready-made pages render
  bodies with, and `findArticlesLinkingTermFor(config, { articles, termSlug, terms })`, a glossary term page's
  "explained in these texts" list. An app with its own page components no longer copies the binding, so its
  list and body links follow the package's rule. The ready-made pages go through the same functions.
- `getDayInZone` (`/pages`) and `getLocalDate` (`/quality`) compute the day with `toCalendarDay` from
  `@softure-ai/core` instead of a local `en-CA` formatter, whose date pattern has changed between ICU versions. Same
  results; requires `@softure-ai/core` `^0.1.7` (#270).

## 0.1.9

- `og:locale` of articles and terms is an Open Graph locale now: `en_US` / `pl_PL` by default, not the bare
  `en` / `pl` (which Open Graph does not accept). `locales: { pl: { openGraph } }` sets another.
- `locales` (`blog({ ... })`): per locale, `bcp47` (JSON-LD `inLanguage` and the feed's `<language>`, default the
  bare code as before) and `openGraph` (`og:locale`). `getBlogLocaleTags(config)` (`/server`) resolves them.
- `jsonLd: { ids: { article, term, glossary } }`: the JSON-LD `@id` fragments, default `article`, `term`,
  `glossary` as before. `JsonLdContext` takes optional `ids` and `language`.
- `anchors: { cluster }`: the listing's cluster anchor prefix, default `cluster` as before; also the target of an
  article's middle breadcrumb. `getClusterAnchor(cluster, prefix?)`, `getArticleCrumbs(…, { clusterAnchorPrefix })`
  and the optional `BlogPageContext.clusterAnchorPrefix` carry it.
- Message `glossary.termTitleWithBrand` titles a glossary term's page (default `{title} | {brand}`, as before).

## 0.1.8

- `externalLinkMarker` (`blog({ ... })`) and `renderArticle({ externalMarker })`: `"icon-and-text"`
  (default, as before), `"text"` (the visually hidden "opens in a new tab" only) or `"none"`. External
  links keep `target`, `rel` and the `blog-external` class either way.
- The quality gate takes the paths of articles and terms from the blog's `routes`; `quality.paths`
  (each key optional now) only overrides them. `QualitySettings.paths` holds the resolved pair;
  `QualityOptions.paths` is the override alone.
- `/next` exports `buildArticleMetadata`, `buildTermMetadata`, `buildBlogIndexMetadata`,
  `buildGlossaryIndexMetadata`, `buildMethodMetadata`, `buildArticleJsonLd`, `buildTermJsonLd`,
  `buildGlossaryJsonLd` and `getCrumbLabels`: the ready-made pages' metadata and JSON-LD for an app
  with its own page components, without a database read.
- `gonePage` (`blog({ ... })`): `links` add further ways on to the 410 page, `render` writes its whole
  body. `buildGonePage` takes `links`.
- An imported history keeps its timestamps to the microsecond. Breaking for code that builds an
  `ArticleHistory` by hand: its timestamps are ISO strings now, not `Date` (`parseArticleHistory`
  callers see no change).

## 0.1.7

- Block plugins with `syntax: "directive"` render top-level `::name{key="value"}` lines with parsed
  `attributes`; the quality gate checks their `requires` and reports an unknown directive or unreadable
  attributes (`block-directive`). `ArticleBlock` and `FoundBlock` carry `syntax` and `attributes`.
- `createBlogMarkdown` (`/proxy`) answers an article or term asked for with `Accept: text/markdown` with
  `toArticleMarkdown`; a block plugin may give its Markdown form (`markdown`).
- `softure-blog publish --stdin` reads one file (`--name`) or a JSON bundle (files and an optional
  history) from standard input; `--format lines` prints a stable `blog|<key>|…` contract.
- `publish --history <file.json>` (and `runBlogPublish({ history })`) imports `published_at`, `updated_at`
  and old slugs on the first publish of each article, for an app moving its existing blog in.

## 0.1.6

- Adapters and commands use the configured database handle.
- `@softure-ai/ui` is a peer dependency; the package keeps its own CSS.
