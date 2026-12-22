// Bounds of the values the ledger stores, shared by every function that checks its input.

/** `numeric(24, 8)` holds up to 16 digits before the point: the most an amount or a budget limit can be. */
export const MAX_AMOUNT = 1e15;
export const MAX_STEP_LENGTH = 100;
export const MAX_ACCOUNT_ID_LENGTH = 200;
