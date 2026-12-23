# Research: mcp-access-client-id-control-chars

- Callers of `findOAuthClient`: `validateAuthorizationRequest` (`/authorize`, the consent page and the decision) and
  the token handler (`oauth-http.ts`); both turn `null` into the unknown-client answer (`show-error unknown_client`,
  401 `invalid_client`).
- Other request strings that reach queries: authorization codes, refresh tokens, client secrets and access tokens are
  hashed (`hashAccessToken`) first; the token endpoint's rate-limit key appends the stored client id only after a
  successful lookup. So the client id is the only raw request string compared in a text column.
- Postgres `text` cannot hold some control characters, which is why the query fails instead of matching nothing.
