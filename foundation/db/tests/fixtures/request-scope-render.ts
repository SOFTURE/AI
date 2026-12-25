// Runs under `node --conditions=react-server` (tests/request-scope.test.ts): renders with the RSC renderer Next ships,
// so React's `cache` sees a real render, and prints what findRequestScope answered inside and outside it.
// Node strips the types itself, so this file imports only what Node resolves without a bundler.
import { createRequire } from "node:module";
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
const { findRequestScope } = (await import(SCOPE_SOURCE)) as typeof import("../../src/request-scope.js");
const React = require("react") as typeof ReactTypes;
const { renderToPipeableStream } = require("next/dist/compiled/react-server-dom-webpack/server.node") as FlightServer;

function render(): Promise<RenderSeen> {
  const seen: RenderSeen = { scope: null, isMap: false, isSame: false, visits: undefined };
  function Page(): ReactTypes.ReactElement {
    const first = findRequestScope();
    const second = findRequestScope();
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

const first = await render();
const second = await render();
console.log(
  JSON.stringify({
    inside: { isMap: first.isMap, isSame: first.isSame, visits: first.visits },
    nextRenderIsNew: first.scope !== second.scope && second.visits === 1,
    outside: findRequestScope(),
  }),
);
