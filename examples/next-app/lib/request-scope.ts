// The app's own request scope (@softure-ai/db README, "One store per server render"). This app builds for Node with
// `@softure-ai/db` as a server external package, where the package's own `react` is the client build; the `cache`
// imported here is bundled in the server layer, so the store is shared per render (issue #2083).
import { createRequestScope } from "@softure-ai/db/request-scope";
import { cache } from "react";

export const findRequestScope = createRequestScope(cache);
