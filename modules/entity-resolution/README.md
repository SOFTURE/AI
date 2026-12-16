# @softure-ai/entity-resolution

Observations from many sources turned into one record per real thing. The same business shows up on a maps listing,
its website, a booking portal and social profiles; this module stores each observation as it came, groups them into
**entities** by normalised keys, a rule score and an AI judge, and keeps every attach, merge, split and decision in a
ledger, so each merge is explained and can be undone.

## 1. What it provides

- **Key normalisers** (`.`): `normaliseDomain` (scheme, path, port, `www.` dropped), `normalisePhone` (E.164, default
  country for numbers without a code, `00` and `(0)` handled, extensions dropped), `normaliseEmail`,
  `normaliseSocialHandle` (`instagram:salon.ania` from a profile URL), `normaliseTaxId` (`PL1234563218`),
  `normaliseAddress`, `normaliseName` (legal forms such as `sp. z o.o.`, `S.A.`, `GmbH`, `LLC` dropped) and
  `normaliseKey` for any type, the app's own included.
- **The rule score** (`.`): `scoreProfiles(left, right)` in [0, 1] from name similarity, address similarity,
  distance in metres and shared soft keys; parts one side lacks are left out and the rest scaled.
- **Matching** (`/server`): `ingestObservations` attaches an observation to the entity it shares a **hard key** with
  (and merges the others that share one), else to the best candidate at or above `thresholds.merge`, else creates an
  entity and sends its candidates in the **review band** to the judge or the review queue. `runDedupe` matches
  existing entities against each other; `resplitEntity` takes an entity apart and matches its observations again.
- **The AI judge** (`/server`): `createLlmJudge(llm)` asks the app's model through `@softure-ai/llm` with both sides
  as cards and a structured `yes` / `no` / `unsure` answer with a reason. Each run calls it at most
  `judge.maxCallsPerRun` times; `unsure`, a failure and everything past the limit go to a person.
- **The ledger** (`/server`): every `attach`, `merge`, `split`, `reject`, `review`, `recheck` and `undo` is a
  `match_log` row with its method (`hard_key`, `rule`, `ai`, `human`, `split`), score and reason. `undoMerge(logId)`
  restores both sides, also after later attaches; the pair is then remembered as rejected. A rejected pair is never
  proposed again until `recheckPair`.
- **The admin page** (`/next`): the review queue (Same / Different), recent merges and attaches with Undo, and
  suspicious entities (more distinct values of one hard key type than `suspicious.maxDistinctHardKeys`).

## 2. Installation

```bash
npm install @softure-ai/entity-resolution
```

`@softure-ai/llm` (for `createLlmJudge`), `@softure-ai/auth`, `@softure-ai/ui`, `next` and `react` (for the admin
page) are optional peers: install them when you use those parts.

## 3. Configuration

```ts
import { entityResolution } from "@softure-ai/entity-resolution";

entityResolution({
  defaultCountry: "PL", // phones and tax ids written without a country code
  hardKeyTypes: ["domain", "phone", "email", "social", "tax_id"], // the default; other types only add to the score
  platformKeys: [{ type: "domain", value: "booksy.com" }], // shared by many businesses: never merge
  thresholds: { merge: 0.85, review: 0.6 },
  weights: { name: 0.5, address: 0.2, geo: 0.2, softKeys: 0.1 },
  geo: { closeMeters: 50, farMeters: 1000 },
  maxCandidates: 50,
  judge: { maxCallsPerRun: 20 },
  suspicious: { maxDistinctHardKeys: 3 },
  adminRole: "admin", // a role of auth({ roles })
});
```

Every field is optional; the values above are the defaults (except `platformKeys`, empty by default). Platform keys
are normalised like any key, so `https://www.booksy.com/pl-pl` names the same key as `booksy.com`.

The app supplies the **key extractor** per call, since only it knows its payloads:

```ts
import { createLlmJudge, ingestObservations } from "@softure-ai/entity-resolution/server";

const result = await ingestObservations(ctx, observations, {
  extractKeys: (observation) => ({
    name: String(observation.payload.title),
    keys: [
      { type: "phone", value: String(observation.payload.phone) },
      { type: "domain", value: String(observation.payload.website) },
    ],
    address: String(observation.payload.address),
    point: { lat: Number(observation.payload.lat), lng: Number(observation.payload.lng) },
  }),
  judge: createLlmJudge(llm, { attributes: { step: "entity-judge" } }),
});
```

Each result says whether the observation was `attached` (with its method, score and ledger row), `created` or
`updated` (the same `source` and `externalId` seen again), and which keys did not normalise (`droppedKeys`).

## 4. Mounting

- `app/admin/entities/page.tsx`: `export { EntityResolutionAdminPage as default } from "@softure-ai/entity-resolution/next";`
  (the path is `routes.admin`, `/admin/entities` by default). It needs `@softure-ai/auth` with `adminRole` declared;
  anyone else gets Next's "not found". Its actions (`acceptReviewAction`, `rejectReviewAction`, `undoMergeAction`)
  read the admin from the session before the form.

## 5. Migrations and tables

Schema `entity_resolution`, migration `0001_create_entity_resolution.sql`:

| Table | Holds |
| --- | --- |
| `entities` | `id`, `seq` (creation order), `name` (the first observation's), `status` `active` or `merged`, `merged_into` |
| `observations` | `source` + `external_id` (unique), `entity_id`, `name`, normalised `address`, `lat`/`lng`, `payload` (jsonb, as given), `observed_at` |
| `observation_keys` | normalised `type` + `value` per observation, indexed by `(type, value)` |
| `observation_tokens` | name words of three or more letters, the blocking tokens |
| `match_log` | the ledger: `action`, `method`, `entity_id`, `other_entity_id`, `observation_id`, `score`, `reason`, `details` (the observations a merge moved), `actor`, `undone_at`, `undone_by` |
| `rejected_pairs` | pairs found different (`entity_a < entity_b`), with method and reason |
| `review_items` | the review queue: the pair, score, reason, `open` / `accepted` / `rejected` / `stale` |
| `platform_keys` | keys marked at runtime with `markPlatformKey` |

Observations always point at an active entity: a merge moves them to the survivor (the older entity, by `seq`), so an
app may store entity ids and resolve a merged one through `getEntity(...).mergedInto`.

## 6. Environment variables

None.

## 7. Switches

None.

## 8. Appearance

`ReviewQueue` (slots `root`, `empty`, `item`, `title`, `side`, `details`, `actions`), `MergeHistory` (`root`,
`empty`, `item`, `title`, `details`, `status`) and `SuspiciousList` (`root`, `empty`, `item`, `title`, `details`) from
`/ui`, styled with `@softure-ai/ui` tokens; each takes `classNames` and `unstyled`.

## 9. Copy

`src/messages/en.ts`: `errors[code]` for every error code, and `admin.*` for the page. `getEntityResolutionErrorMessage(code, messages?)`
reads an error; an app passes its own dictionary for other languages.

## 10. Hooks

- **`extractKeys(observation)`** (required by `ingestObservations`): returns `{ name, keys, address, point }`.
- **`judge(request)`** (optional on every run): any `EntityJudge`; `createLlmJudge(llm, { instructions })` builds one.
  A throw counts as `unsure`.
- `markPlatformKey(ctx, { type, value, note })` / `unmarkPlatformKey` change the platform keys at runtime; entities a
  key already merged stay until `resplitEntity`.

Reads: `getEntity`, `listMatchLog(ctx, entityId)`, `listRecentMerges`, `listReviewQueue`, `findSuspiciousEntities`.
Decisions: `acceptReview`, `rejectReview`, `undoMerge`, `recheckPair` (each takes `{ actor }`).

## 11. GDPR

The module holds no account data of its own (`privacy: { exports: false, deletes: false }`). Observations may still
describe people (a sole trader's phone): the app decides what it ingests and deletes those observations itself.

## 12. Limitations

- Candidates are found by shared non-platform keys and name tokens, at most `maxCandidates` per observation or entity;
  two listings with no key and no name word in common are never compared, and geography alone does not block.
- Every write takes one advisory lock, so matching is serial per database; the judge runs outside it.
- Phone normalisation covers the formats of the countries in `CALLING_CODES`; it does not validate numbering plans.
- Undo of a merge moves back the observations that merge moved; a later resplit or undo that moved them elsewhere
  wins, and rejections copied to the survivor at merge time stay with it.
