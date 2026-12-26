// Runs under `node --conditions=react-server` (tests/request-scope.test.ts): renders with the RSC renderer Next ships,
// so React's `cache` sees a real render, and prints what findRequestScope answered inside and outside it.
// Node strips the types itself, so this file imports only what Node resolves without a bundler.
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { Writable } from "node:stream";
import type * as ReactTypes from "react";

interface FlightServer {
  renderToPipeableStream: (
    model: ReactTypes.ReactNode,
    manifest: object,
    options: { onError: (error: unknown) => void },
  ) => { pipe: (destination: Writable) => void };
}

interface RenderSeen {
  scope: Map<string, unknown> | null;
  isMap: boolean;
  isSame: boolean;
  visits: unknown;
}

const require = createRequire(import.meta.url);
// A computed URL: Node loads the source file itself, while the type comes from the module the build compiles.
const SCOPE_SOURCE = new URL("../../src/request-scope.ts", import.meta.url).href;
const { createRequestScope, findRequestScope } = (await import(SCOPE_SOURCE)) as typeof import("../../src/request-scope.js");
const React = require("react") as typeof ReactTypes;
// React's client build, as Node hands it to a server external package (issue #2083): loaded by its file, because the
// react-server condition of this process would resolve `react` to the server build.
const CLIENT_REACT_FILE = join(dirname(require.resolve("react/package.json")), "cjs", "react.production.js");
const ClientReact = require(CLIENT_REACT_FILE) as typeof ReactTypes;

type ScopeFinder = () => Map<string, unknown> | null;
const { renderToPipeableStream } = require("next/dist/compiled/react-server-dom-webpack/server.node") as FlightServer;

function render(find: ScopeFinder): Promise<RenderSeen> {
  const seen: RenderSeen = { scope: null, isMap: false, isSame: false, visits: undefined };
  function Page(): ReactTypes.ReactElement {
    const first = find();
    const second = find();
    first?.set("visits", Number(first.get("visits") ?? 0) + 1);
    seen.scope = first;
    seen.isMap = first instanceof Map;
    seen.isSame = first === second;
    seen.visits = second?.get("visits");
    return React.createElement("p", null, "page");
  }
  return new Promise((resolve, reject) => {
    const stream = renderToPipeableStream(React.createElement(Page), {}, { onError: reject });
    stream.pipe(
      new Writable({
        write: (_chunk, _encoding, done) => {
          done();
        },
        final: (done) => {
          resolve(seen);
          done();
        },
      }),
    );
  });
}

interface RendersSeen {
  inside: { isMap: boolean; isSame: boolean; visits: unknown };
  nextRenderIsNew: boolean;
  outside: Map<string, unknown> | null;
}

async function renderTwice(find: ScopeFinder): Promise<RendersSeen> {
  const first = await render(find);
  const second = await render(find);
  return {
    inside: { isMap: first.isMap, isSame: first.isSame, visits: first.visits },
    nextRenderIsNew: first.scope !== second.scope && second.visits === 1,
    outside: find(),
  };
}

console.log(
  JSON.stringify({
    packageDefault: await renderTwice(findRequestScope),
    appServerCache: await renderTwice(createRequestScope(React.cache)),
    clientCache: await renderTwice(createRequestScope(ClientReact.cache)),
  }),
);
