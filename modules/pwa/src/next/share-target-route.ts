// `GET|POST <action>`: the share target's route. The system opens it in the installed app with what the user shared;
// the route reads the link, text and title, hands the files on as they stream in, and lets the app's `handle` answer
// where to go next (303). A signed-out user goes to the sign-in page, which returns to this route with the link and
// text. A share started by another site is refused (403): only the share sheet and the app's own pages start one. A
// signed-out share's resume carries a one-off key that a cookie on the action's path matches, so it resumes also when
// the sign-in came back through another site (an OpenID Connect provider).
import {
  isAcceptedFile,
  isSameOriginPath,
  resolveShareTarget,
  type ResolvedShareTarget,
  type ShareTargetOptions,
} from "../share/share-target.js";
import { findSharedUrl } from "../share/shared-url.js";
import { getMultipartBoundary, MultipartError, readMultipart, readTextPart, type MultipartPart } from "../share/multipart.js";

/** A shared file: read `body` (e.g. as `saveFile`'s body) before asking for the next file, or it is skipped. */
export interface SharedFile {
  /** The form field it came in. */
  readonly field: string;
  /** The file name the system sent (unsanitized; `saveFile` keeps only its last part, sanitized). */
  readonly name: string;
  /** The part's type, `application/octet-stream` when the system sent none. */
  readonly contentType: string;
  readonly body: AsyncIterable<Uint8Array>;
}

/** What the user shared. */
export interface SharedContent {
  /** The first http(s) link in the `url` field, else in `text`; null when there is none. */
  readonly url: string | null;
  /** The `text` field as sent (it often holds the link too); null when empty. */
  readonly text: string | null;
  readonly title: string | null;
  /** The accepted files, in order, streamed. Empty for a `GET` share. */
  readonly files: AsyncIterable<SharedFile>;
}

export interface ShareHandleContext<TUser> {
  /** The signed-in user from `getUser`; null when the route has no `getUser`. */
  readonly user: TUser;
  readonly request: Request;
}

/** Signed-in shares only: a signed-out share goes to `signInPath` with the link and text kept in `returnParam`. */
interface SignedInShareOptions<TUser> {
  /** The signed-in user from the request's cookies, or null. */
  readonly getUser: (request: Request) => Promise<TUser | null>;
  /** The sign-in page, a same-origin path, e.g. `/login`. */
  readonly signInPath: string;
  /** The query parameter the sign-in page returns to: `next` by default (auth's). */
  readonly returnParam?: string;
}

interface ShareRouteBaseOptions<TUser> {
  /** The same options the manifest route takes (`createManifestRoute({ shareTarget })`). */
  readonly shareTarget: ShareTargetOptions;
  /** The app's action: stores the share (a job, `saveFile` for the files) and answers a same-origin path to go to. */
  readonly handle: (context: ShareHandleContext<TUser>, share: SharedContent) => Promise<string>;
  /** The most files handed on per share; later ones are skipped. 10 by default. */
  readonly maxFiles?: number;
  /** The longest `url`, `text` or `title` value in bytes: 16 KiB by default; a longer one is a 413. */
  readonly maxFieldBytes?: number;
}

export type ShareTargetRouteOptions<TUser> = ShareRouteBaseOptions<TUser> &
  (SignedInShareOptions<TUser> | { readonly getUser?: never; readonly signInPath?: never; readonly returnParam?: never });

export interface ShareTargetRoute {
  /** A text-only share, and a share coming back from the sign-in page. */
  readonly GET: (request: Request) => Promise<Response>;
  /** A share with files (`multipart/form-data`). */
  readonly POST: (request: Request) => Promise<Response>;
}

type TextFields = Readonly<Record<"url" | "text" | "title", string | null>>;

const DEFAULT_MAX_FILES = 10;
const DEFAULT_MAX_FIELD_BYTES = 16 * 1024;
const OCTET_STREAM = "application/octet-stream";
const ROLES = ["url", "text", "title"] as const;
const ENCODER = new TextEncoder();
/** The resume key's query parameter and the cookie that holds it while the user signs in. */
const RESUME_PARAM = "share-resume";
const RESUME_COOKIE = "softure-pwa-share";
// On https the cookie carries the `__Host-` prefix: the browser then takes it only from this origin, never from a
// sibling subdomain, which is why its path is `/`. Plain http (local development) cannot hold a prefixed cookie.
const HOST_RESUME_COOKIE = `__Host-${RESUME_COOKIE}`;
const RESUME_MAX_AGE_SECONDS = 15 * 60;
const RESUME_KEY_PATTERN = /^[0-9a-f-]{36}$/;

function answer(status: number): Response {
  return new Response(null, { status, headers: { "cache-control": "no-store" } });
}

/**
 * Whether another site started the request (`Sec-Fetch-Site` `cross-site` or `same-site`). The share sheet opens the
 * action as `none`, the app's own pages (the sign-in page resuming a share) as `same-origin`; a client that sends no
 * such header sends no browser cookie from another site either.
 */
function isFromAnotherSite(request: Request): boolean {
  const site = request.headers.get("sec-fetch-site");
  return site === "cross-site" || site === "same-site";
}

function redirectTo(path: string, setCookie?: string): Response {
  const headers = new Headers({ location: path, "cache-control": "no-store" });
  if (setCookie !== undefined) headers.set("set-cookie", setCookie);
  return new Response(null, { status: 303, headers });
}

function isHttps(request: Request): boolean {
  return new URL(request.url).protocol === "https:";
}

function getResumeCookie(target: ResolvedShareTarget, request: Request, key: string, maxAge: number): string {
  const attributes = `Max-Age=${String(maxAge)}; HttpOnly; SameSite=Lax`;
  if (isHttps(request)) return `${HOST_RESUME_COOKIE}=${key}; Path=/; ${attributes}; Secure`;
  return `${RESUME_COOKIE}=${key}; Path=${target.action}; ${attributes}`;
}

function readCookie(request: Request, name: string): string | null {
  for (const pair of (request.headers.get("cookie") ?? "").split(";")) {
    const separator = pair.indexOf("=");
    if (separator !== -1 && pair.slice(0, separator).trim() === name) return pair.slice(separator + 1).trim();
  }
  return null;
}

/** Whether the request resumes this browser's signed-out share: its key matches the cookie the route set. */
function isOwnResume(request: Request, key: string | null): boolean {
  if (key === null || !RESUME_KEY_PATTERN.test(key)) return false;
  return readCookie(request, isHttps(request) ? HOST_RESUME_COOKIE : RESUME_COOKIE) === key;
}

function toValue(value: string | null): string | null {
  return value === null || value.trim().length === 0 ? null : value;
}

function checkPositiveInteger(value: number, name: string): number {
  if (!Number.isSafeInteger(value) || value < 1) throw new Error(`@softure-ai/pwa: ${name} must be a positive integer, got ${String(value)}`);
  return value;
}

/** The share's path again, with its link, text, title and resume key, for the sign-in page to return to. */
function getResumePath(target: ResolvedShareTarget, fields: TextFields, key: string): string {
  const query = new URLSearchParams();
  for (const role of ROLES) {
    const value = fields[role];
    if (value !== null) query.set(target.params[role], value);
  }
  query.set(RESUME_PARAM, key);
  return `${target.action}?${query.toString()}`;
}

function getSignInRedirect(signInPath: string, returnParam: string, resumePath: string): string {
  const url = new URL(signInPath, "http://share.invalid");
  url.searchParams.set(returnParam, resumePath);
  return `${url.pathname}${url.search}`;
}

/** The text fields before the first file part, and that part (or null). Null when a field is over `maxBytes`. */
async function readLeadingFields(
  parts: AsyncGenerator<MultipartPart, void, undefined>,
  target: ResolvedShareTarget,
  maxBytes: number,
): Promise<{ fields: TextFields; firstFile: MultipartPart | null } | null> {
  const fields: Record<"url" | "text" | "title", string | null> = { url: null, text: null, title: null };
  for (let next = await parts.next(); next.done !== true; next = await parts.next()) {
    const part = next.value;
    if (part.fileName !== null) return { fields, firstFile: part };
    const role = ROLES.find((candidate) => target.params[candidate] === part.name);
    if (role === undefined || fields[role] !== null) continue;
    const value = await readTextPart(part, maxBytes);
    if (value === null) return null;
    fields[role] = toValue(value);
  }
  return { fields, firstFile: null };
}

/** The accepted files: from `first` on, declared fields and accepted types only, at most `maxFiles`. */
async function* streamFiles(
  first: MultipartPart | null,
  parts: AsyncGenerator<MultipartPart, void, undefined>,
  target: ResolvedShareTarget,
  maxFiles: number,
): AsyncGenerator<SharedFile, void, undefined> {
  let count = 0;
  let part: MultipartPart | null = first;
  while (part !== null && count < maxFiles) {
    const field = target.files.find((candidate) => candidate.name === part?.name);
    if (part.fileName !== null && field !== undefined) {
      const file = { field: part.name, name: part.fileName, contentType: part.contentType ?? OCTET_STREAM };
      if (isAcceptedFile(field.accept, file)) {
        count += 1;
        yield { ...file, body: part.body };
      }
    }
    const next = await parts.next();
    part = next.done === true ? null : next.value;
  }
}

const NO_FILES: AsyncIterable<SharedFile> = {
  async *[Symbol.asyncIterator]() {
    // A GET share carries no files.
  },
};

/**
 * The share target's route: `export const { GET, POST } = createShareTargetRoute({ shareTarget, handle })` in
 * `app/<action>/route.ts`. The options are checked when the module loads, so a wrong option fails the build.
 */
export function createShareTargetRoute<TUser = null>(options: ShareTargetRouteOptions<TUser>): ShareTargetRoute {
  const target = resolveShareTarget(options.shareTarget);
  const maxFiles = checkPositiveInteger(options.maxFiles ?? DEFAULT_MAX_FILES, "maxFiles");
  const maxFieldBytes = checkPositiveInteger(options.maxFieldBytes ?? DEFAULT_MAX_FIELD_BYTES, "maxFieldBytes");
  const returnParam = options.returnParam ?? "next";
  if (Object.values(target.params).includes(RESUME_PARAM)) {
    throw new Error(`@softure-ai/pwa: shareTarget field name "${RESUME_PARAM}" is reserved for the sign-in resume`);
  }
  if (options.getUser !== undefined && !isSameOriginPath(options.signInPath)) {
    throw new Error(`@softure-ai/pwa: signInPath must be a same-origin path, got "${options.signInPath}"`);
  }

  /** The user, or the sign-in redirect for a signed-out share. */
  async function getUserOrRedirect(request: Request, fields: () => Promise<TextFields | null>): Promise<{ user: TUser } | Response> {
    // Without `getUser` the route is typed with its default `TUser = null`, so null is the user it promises.
    if (options.getUser === undefined) return { user: null as TUser };
    const user = await options.getUser(request);
    if (user !== null) return { user };
    const kept = await fields();
    if (kept === null) return answer(413);
    const key = crypto.randomUUID();
    const resumePath = getResumePath(target, kept, key);
    return redirectTo(getSignInRedirect(options.signInPath, returnParam, resumePath), getResumeCookie(target, request, key, RESUME_MAX_AGE_SECONDS));
  }

  async function runHandle(context: ShareHandleContext<TUser>, share: SharedContent, setCookie?: string): Promise<Response> {
    const path = await options.handle(context, share);
    // A path elsewhere would make the share an open redirect: a bug in the app's handle.
    if (!isSameOriginPath(path)) throw new Error(`@softure-ai/pwa: the share handle must answer a same-origin path, got "${path}"`);
    return redirectTo(path, setCookie);
  }

  return {
    async GET(request) {
      const query = new URL(request.url).searchParams;
      const resumeKey = query.get(RESUME_PARAM);
      // A sign-in through another site comes back cross-site: only this browser's own resume key lets it through.
      if (isFromAnotherSite(request) && !isOwnResume(request, resumeKey)) return answer(403);
      const fields: TextFields = {
        url: toValue(query.get(target.params.url)),
        text: toValue(query.get(target.params.text)),
        title: toValue(query.get(target.params.title)),
      };
      if (ROLES.some((role) => ENCODER.encode(fields[role] ?? "").length > maxFieldBytes)) return answer(413);
      const signedIn = await getUserOrRedirect(request, () => Promise.resolve(fields));
      if (signedIn instanceof Response) return signedIn;
      // A resume key is used once: the cookie goes with the share it kept, and only with it, so another tab's pending
      // share keeps its own.
      const clearCookie = isOwnResume(request, resumeKey) ? getResumeCookie(target, request, "", 0) : undefined;
      const share: SharedContent = { url: findSharedUrl(fields), text: fields.text, title: fields.title, files: NO_FILES };
      return runHandle({ user: signedIn.user, request }, share, clearCookie);
    },

    async POST(request) {
      if (isFromAnotherSite(request)) return answer(403);
      const boundary = getMultipartBoundary(request.headers.get("content-type"));
      if (boundary === null || request.body === null) return answer(415);
      const parts = readMultipart(request.body, boundary);
      let leading: ReturnType<typeof readLeadingFields> | null = null;
      // Read once, after the user is known: a signed-out share needs only the text fields.
      const readLeading = (): ReturnType<typeof readLeadingFields> => (leading ??= readLeadingFields(parts, target, maxFieldBytes));
      try {
        const signedIn = await getUserOrRedirect(request, async () => (await readLeading())?.fields ?? null);
        if (signedIn instanceof Response) return signedIn;
        const read = await readLeading();
        if (read === null) return answer(413);
        const share: SharedContent = {
          url: findSharedUrl(read.fields),
          text: read.fields.text,
          title: read.fields.title,
          files: streamFiles(read.firstFile, parts, target, maxFiles),
        };
        return await runHandle({ user: signedIn.user, request }, share);
      } catch (error) {
        if (error instanceof MultipartError) return answer(400);
        throw error;
      } finally {
        // Whatever `handle` left unread is dropped with the request body.
        await parts.return(undefined);
      }
    },
  };
}
