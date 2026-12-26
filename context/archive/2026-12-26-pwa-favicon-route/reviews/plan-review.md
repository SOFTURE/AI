# Plan review: pwa-favicon-route

Verdict: approve.

- The test pins the favicon to the tab icon's exact bytes, so an app's colours (a mark per app) carry over.
- The route sits outside `/pwa`, which is right: browsers send cookies for a tab icon, so no bypass list moves.
- Patch release: additive exports, every dependent range keeps accepting it.
