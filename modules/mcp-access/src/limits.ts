// Lengths the server checks and the token manager's fields share. This file imports nothing, so the browser reads a
// limit without loading the options' zod schemas.

/** The longest token name the table takes (`access_tokens.name`). */
export const MAX_TOKEN_NAME_LENGTH = 60;

/** The longest value the token check looks at: a longer header is refused before any pattern runs. */
export const MAX_PRESENTED_TOKEN_LENGTH = 512;
