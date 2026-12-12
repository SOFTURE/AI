// Refreshes src/init/image-pins.ts: every floating image tag the init templates use (node:22-alpine,
// node:22-trixie-slim, postgres:<major> and postgres:<major>-alpine for each pinned major, traefik:v3.5 and
// cloudflare/cloudflared:latest) is resolved on Docker Hub to its exact version tag and the digest of its
// multi-platform index, e.g. node:22.24.0-alpine@sha256:….
// Run it before every release of @softure-ai/deploy (`npm run image-pins -w @softure-ai/deploy`), review the diff and
// release it: an app's package bump then carries a reviewed base image bump (issue #1732).
// `--check` writes nothing and exits 1 when a pin is behind its floating tag.
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";

export const PINS_FILE = join(import.meta.dirname, "..", "src", "init", "image-pins.ts");
const REGISTRY = "https://registry-1.docker.io/v2";
const MANIFEST_TYPES = [
  "application/vnd.oci.image.index.v1+json",
  "application/vnd.docker.distribution.manifest.list.v2+json",
  "application/vnd.oci.image.manifest.v1+json",
  "application/vnd.docker.distribution.manifest.v2+json",
].join(", ");
/** The Postgres majors init pins; a compose file on another major keeps its floating tag. */
export const POSTGRES_MAJORS = ["13", "14", "15", "16", "17", "18"] as const;
const NODE_MAJOR = "22";
/** The Traefik line the compose file runs; a move to another minor is a change of its own. */
const TRAEFIK_LINE = "v3.5";
const CLOUDFLARED_REPOSITORY = "cloudflare/cloudflared";
/** cloudflared's release tags (2026.10.1); the per-platform ones carry a suffix (2026.10.1-amd64). */
const CLOUDFLARED_RELEASE = /^(\d{4})\.(\d+)\.(\d+)$/;

export interface ImagePins {
  node: string;
  nodeDebian: string;
  postgres: Record<string, string>;
  postgresAlpine: Record<string, string>;
  traefik: string;
  cloudflared: string;
}

const TokenSchema = z.object({ token: z.string() });
const ManifestSchema = z.object({
  manifests: z
    .array(z.object({ digest: z.string(), platform: z.object({ os: z.string(), architecture: z.string() }).optional() }))
    .optional(),
  config: z.object({ digest: z.string() }).optional(),
});
const ConfigSchema = z.object({
  config: z.object({ Env: z.array(z.string()).optional(), Labels: z.record(z.string(), z.string()).nullable().optional() }).optional(),
});
const TagListSchema = z.object({ tags: z.array(z.string()).nullable() });
type ImageConfig = NonNullable<z.infer<typeof ConfigSchema>["config"]>;
type Manifest = z.infer<typeof ManifestSchema>;

const tokens = new Map<string, string>();

async function getToken(repository: string): Promise<string> {
  const cached = tokens.get(repository);
  if (cached !== undefined) return cached;
  const url = `https://auth.docker.io/token?service=registry.docker.io&scope=repository:${repository}:pull`;
  const response = await fetch(url);
  if (!response.ok) throw new Error(`docker hub token for ${repository}: HTTP ${String(response.status)}`);
  const { token } = TokenSchema.parse(await response.json());
  tokens.set(repository, token);
  return token;
}

async function fetchRegistry(repository: string, path: string, accept: string): Promise<Response> {
  const response = await fetch(`${REGISTRY}/${repository}/${path}`, {
    headers: { Authorization: `Bearer ${await getToken(repository)}`, Accept: accept },
  });
  if (!response.ok) throw new Error(`docker hub ${repository}/${path}: HTTP ${String(response.status)}`);
  return response;
}

/** The digest of a tag's index (what `docker pull <tag>` resolves on every platform) and the index itself. */
async function getManifest(repository: string, tag: string): Promise<{ digest: string; manifest: Manifest }> {
  const response = await fetchRegistry(repository, `manifests/${tag}`, MANIFEST_TYPES);
  const digest = response.headers.get("docker-content-digest");
  if (digest === null || !/^sha256:[0-9a-f]{64}$/.test(digest)) throw new Error(`docker hub ${repository}:${tag}: no digest`);
  return { digest, manifest: ManifestSchema.parse(await response.json()) };
}

/** The linux/amd64 image config of a tag (its Env and Labels). */
async function readImageConfig(repository: string, manifest: Manifest): Promise<ImageConfig> {
  let image = manifest;
  if (manifest.manifests !== undefined) {
    const entry = manifest.manifests.find((item) => item.platform?.os === "linux" && item.platform.architecture === "amd64");
    if (entry === undefined) throw new Error(`docker hub ${repository}: no linux/amd64 image`);
    image = ManifestSchema.parse(await (await fetchRegistry(repository, `manifests/${entry.digest}`, MANIFEST_TYPES)).json());
  }
  if (image.config === undefined) throw new Error(`docker hub ${repository}: the image has no config`);
  const config = ConfigSchema.parse(await (await fetchRegistry(repository, `blobs/${image.config.digest}`, "*/*")).json());
  return config.config ?? {};
}

/** Reads one environment variable of the image (NODE_VERSION, PG_VERSION). */
function readEnv(name: string): (config: ImageConfig, repository: string) => string {
  return (config, repository) => {
    const line = (config.Env ?? []).find((item) => item.startsWith(`${name}=`));
    if (line === undefined) throw new Error(`docker hub ${repository}: the image sets no ${name}`);
    return line.slice(name.length + 1);
  };
}

/** Reads one label of the image (Traefik's org.opencontainers.image.version). */
function readLabel(name: string): (config: ImageConfig, repository: string) => string {
  return (config, repository) => {
    const value = config.Labels?.[name];
    if (value === undefined) throw new Error(`docker hub ${repository}: the image has no label ${name}`);
    return value;
  };
}

/** `<image>:<exact>@<digest>` once the exact tag is checked to resolve to the floating tag's digest. */
async function confirmPin(options: { image: string; repository: string; floating: string; digest: string; exact: string }): Promise<string> {
  const exactDigest = (await getManifest(options.repository, options.exact)).digest;
  if (exactDigest !== options.digest) {
    throw new Error(
      `${options.image}:${options.exact} (${exactDigest}) is not ${options.image}:${options.floating} (${options.digest}); run again later`,
    );
  }
  return `${options.image}:${options.exact}@${options.digest}`;
}

/**
 * Resolves `<image>:<floating>` to `<image>:<exact>@sha256:…`; the exact tag is built from the image's own version
 * (an environment variable or a label) and must resolve to the same digest, so a pin never names a tag that points
 * elsewhere.
 */
async function pinImage(options: {
  image: string;
  floating: string;
  readVersion: (config: ImageConfig, repository: string) => string;
  toTag: (version: string) => string;
}): Promise<string> {
  const repository = options.image.includes("/") ? options.image : `library/${options.image}`;
  const { digest, manifest } = await getManifest(repository, options.floating);
  const exact = options.toTag(options.readVersion(await readImageConfig(repository, manifest), repository));
  return confirmPin({ image: options.image, repository, floating: options.floating, digest, exact });
}

/** Every tag of a repository, following the registry's `Link` pages. */
async function listTags(repository: string): Promise<string[]> {
  const tags: string[] = [];
  let path: string | null = "tags/list?n=1000";
  while (path !== null) {
    const response = await fetchRegistry(repository, path, "application/json");
    tags.push(...(TagListSchema.parse(await response.json()).tags ?? []));
    const last = /[?&]last=([^&>]+)/.exec(response.headers.get("link") ?? "")?.[1];
    path = last === undefined ? null : `tags/list?n=1000&last=${last}`;
  }
  return tags;
}

/** The newest `YYYY.M.P` release tag, or undefined when there is none. */
export function findNewestRelease(tags: readonly string[]): string | undefined {
  const toParts = (tag: string): number[] => (CLOUDFLARED_RELEASE.exec(tag) ?? []).slice(1).map(Number);
  const compare = (left: string, right: string): number => {
    const [a, b] = [toParts(left), toParts(right)];
    return (a[0] ?? 0) - (b[0] ?? 0) || (a[1] ?? 0) - (b[1] ?? 0) || (a[2] ?? 0) - (b[2] ?? 0);
  };
  return tags.filter((tag) => CLOUDFLARED_RELEASE.test(tag)).sort(compare).at(-1);
}

/** cloudflared carries no version in its image: `latest` must be the newest release tag's index. */
async function pinCloudflared(): Promise<string> {
  const { digest } = await getManifest(CLOUDFLARED_REPOSITORY, "latest");
  const exact = findNewestRelease(await listTags(CLOUDFLARED_REPOSITORY));
  if (exact === undefined) throw new Error(`docker hub ${CLOUDFLARED_REPOSITORY}: no release tag`);
  return confirmPin({ image: CLOUDFLARED_REPOSITORY, repository: CLOUDFLARED_REPOSITORY, floating: "latest", digest, exact });
}

/** PG_VERSION reads 16.16 (alpine) or 16.16-1.pgdg13+1 (Debian): the tag is its leading major.minor. */
function toPostgresTag(suffix: string): (version: string) => string {
  return (version) => `${/^\d+\.\d+/.exec(version)?.[0] ?? version}${suffix}`;
}

async function resolvePins(): Promise<ImagePins> {
  const node = await pinImage({ image: "node", floating: `${NODE_MAJOR}-alpine`, readVersion: readEnv("NODE_VERSION"), toTag: (version) => `${version}-alpine` });
  const nodeDebian = await pinImage({
    image: "node",
    floating: `${NODE_MAJOR}-trixie-slim`,
    readVersion: readEnv("NODE_VERSION"),
    toTag: (version) => `${version}-trixie-slim`,
  });
  const postgres: Record<string, string> = {};
  const postgresAlpine: Record<string, string> = {};
  for (const major of POSTGRES_MAJORS) {
    postgres[major] = await pinImage({ image: "postgres", floating: major, readVersion: readEnv("PG_VERSION"), toTag: toPostgresTag("") });
    postgresAlpine[major] = await pinImage({ image: "postgres", floating: `${major}-alpine`, readVersion: readEnv("PG_VERSION"), toTag: toPostgresTag("-alpine") });
  }
  const traefik = await pinImage({
    image: "traefik",
    floating: TRAEFIK_LINE,
    readVersion: readLabel("org.opencontainers.image.version"),
    toTag: (version) => version,
  });
  return { node, nodeDebian, postgres, postgresAlpine, traefik, cloudflared: await pinCloudflared() };
}

function formatRecord(record: Readonly<Record<string, string>>): string {
  return Object.entries(record)
    .map(([major, pin]) => `    "${major}": "${pin}",`)
    .join("\n");
}

/** The text of src/init/image-pins.ts for these pins; tests/image-pins-file.test.ts checks the committed file is it. */
export function formatPinsFile(pins: Readonly<ImagePins>): string {
  return `// Generated by scripts/refresh-image-pins.ts (issue #1732): run \`npm run image-pins -w @softure-ai/deploy\` before every
// release, review the diff, commit. Exact version tags with the digest of their multi-platform index, so a release
// builds and runs the base images it was tested with, and every package bump carries a reviewed base image bump.

/** The base images init writes into the files it generates, each pinned to a version and a digest. */
export const IMAGE_PINS = {
  /** node:${NODE_MAJOR}-alpine: the app image's builder and runner, the helper image's Node. */
  node: "${pins.node}",
  /** node:${NODE_MAJOR}-trixie-slim: the worker image's builder and default base. */
  nodeDebian: "${pins.nodeDebian}",
  /** postgres:<major>: the compose file's database, by major. */
  postgres: {
${formatRecord(pins.postgres)}
  } as Readonly<Record<string, string>>,
  /** postgres:<major>-alpine: the base of deploy.sh's helper image, which carries that major's client tools. */
  postgresAlpine: {
${formatRecord(pins.postgresAlpine)}
  } as Readonly<Record<string, string>>,
  /** traefik:${TRAEFIK_LINE}: the compose file's own Traefik, which reads the Docker socket and terminates TLS. */
  traefik: "${pins.traefik}",
  /** ${CLOUDFLARED_REPOSITORY}:latest: the compose file's Cloudflare Tunnel connector. */
  cloudflared: "${pins.cloudflared}",
} as const;
`;
}

if (process.argv[1] === import.meta.filename) {
  const isCheck = process.argv.includes("--check");
  const next = formatPinsFile(await resolvePins());
  if (next === readFileSync(PINS_FILE, "utf8")) {
    console.log("image-pins: every pin matches its floating tag.");
  } else if (isCheck) {
    console.error("image-pins: pins are behind their floating tags; run `npm run image-pins -w @softure-ai/deploy`.");
    process.exitCode = 1;
  } else {
    writeFileSync(PINS_FILE, next);
    console.log(`image-pins: updated ${PINS_FILE}; review the diff and commit it.`);
  }
}
