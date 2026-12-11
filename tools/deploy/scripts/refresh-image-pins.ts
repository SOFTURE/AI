// Refreshes src/init/image-pins.ts: every floating base image tag the init templates use (node:22-alpine,
// node:22-trixie-slim, postgres:<major> and postgres:<major>-alpine for each pinned major) is resolved on Docker Hub
// to its exact version tag and the digest of its multi-platform index, e.g. node:22.24.0-alpine@sha256:….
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

export interface ImagePins {
  node: string;
  nodeDebian: string;
  postgres: Record<string, string>;
  postgresAlpine: Record<string, string>;
}

const TokenSchema = z.object({ token: z.string() });
const ManifestSchema = z.object({
  manifests: z
    .array(z.object({ digest: z.string(), platform: z.object({ os: z.string(), architecture: z.string() }).optional() }))
    .optional(),
  config: z.object({ digest: z.string() }).optional(),
});
const ConfigSchema = z.object({ config: z.object({ Env: z.array(z.string()).optional() }).optional() });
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

/** One environment variable of the tag's linux/amd64 image config (NODE_VERSION, PG_VERSION). */
async function readImageEnv(repository: string, manifest: Manifest, name: string): Promise<string> {
  let image = manifest;
  if (manifest.manifests !== undefined) {
    const entry = manifest.manifests.find((item) => item.platform?.os === "linux" && item.platform.architecture === "amd64");
    if (entry === undefined) throw new Error(`docker hub ${repository}: no linux/amd64 image`);
    image = ManifestSchema.parse(await (await fetchRegistry(repository, `manifests/${entry.digest}`, MANIFEST_TYPES)).json());
  }
  if (image.config === undefined) throw new Error(`docker hub ${repository}: the image has no config`);
  const config = ConfigSchema.parse(await (await fetchRegistry(repository, `blobs/${image.config.digest}`, "*/*")).json());
  const line = (config.config?.Env ?? []).find((item) => item.startsWith(`${name}=`));
  if (line === undefined) throw new Error(`docker hub ${repository}: the image sets no ${name}`);
  return line.slice(name.length + 1);
}

/**
 * Resolves `<image>:<floating>` to `<image>:<exact>@sha256:…`; the exact tag is built from the image's own version
 * variable and must resolve to the same digest, so a pin never names a tag that points elsewhere.
 */
async function pinImage(options: { image: string; floating: string; versionEnv: string; toTag: (version: string) => string }): Promise<string> {
  const repository = `library/${options.image}`;
  const { digest, manifest } = await getManifest(repository, options.floating);
  const exact = options.toTag(await readImageEnv(repository, manifest, options.versionEnv));
  const exactDigest = (await getManifest(repository, exact)).digest;
  if (exactDigest !== digest) {
    throw new Error(`${options.image}:${exact} (${exactDigest}) is not ${options.image}:${options.floating} (${digest}); run again later`);
  }
  return `${options.image}:${exact}@${digest}`;
}

/** PG_VERSION reads 16.16 (alpine) or 16.16-1.pgdg13+1 (Debian): the tag is its leading major.minor. */
function toPostgresTag(suffix: string): (version: string) => string {
  return (version) => `${/^\d+\.\d+/.exec(version)?.[0] ?? version}${suffix}`;
}

async function resolvePins(): Promise<ImagePins> {
  const node = await pinImage({ image: "node", floating: `${NODE_MAJOR}-alpine`, versionEnv: "NODE_VERSION", toTag: (version) => `${version}-alpine` });
  const nodeDebian = await pinImage({
    image: "node",
    floating: `${NODE_MAJOR}-trixie-slim`,
    versionEnv: "NODE_VERSION",
    toTag: (version) => `${version}-trixie-slim`,
  });
  const postgres: Record<string, string> = {};
  const postgresAlpine: Record<string, string> = {};
  for (const major of POSTGRES_MAJORS) {
    postgres[major] = await pinImage({ image: "postgres", floating: major, versionEnv: "PG_VERSION", toTag: toPostgresTag("") });
    postgresAlpine[major] = await pinImage({ image: "postgres", floating: `${major}-alpine`, versionEnv: "PG_VERSION", toTag: toPostgresTag("-alpine") });
  }
  return { node, nodeDebian, postgres, postgresAlpine };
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
