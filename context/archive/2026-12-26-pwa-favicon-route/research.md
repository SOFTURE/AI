# Research: pwa-favicon-route

- `modules/pwa/src/next/routes.ts`: `createIconRoute` draws each registry entry with theme-kit's `drawAppIcon`
  (an `ImageResponse`); `getGlyphScale` resolves the per-shape glyph scale. A favicon route reuses both for the
  `tab` entry, so its bytes equal `/pwa/icons/icon-32.png`.
- Next 16 (`lib/metadata/is-metadata-route.js`) treats `/favicon.ico` as a metadata path, like
  `/manifest.webmanifest`; a folder route `app/favicon.ico/route.ts` builds as a route handler the same way the
  adopting app's `app/pwa/manifest.webmanifest/route.ts` does. A route without the request prerenders statically.
- Every browser reads a PNG served at `/favicon.ico` (the `content-type` says `image/png`).
- `module.json` and the inline manifest list `routes` and `mount`; `tests/module.test.ts` pins both.
