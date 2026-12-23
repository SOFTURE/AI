// Result types and error codes of the connections module. No user-facing copy here: the UI translates codes
// through `messages` (docs/02-module-standard.md §6).
import type { CoreErrorCode, Err } from "@softure-ai/core";

/** The keyring cannot seal or open a secret: a configuration problem, never fixed by retrying. */
export type ConnectionsKeyErrorCode =
  /** `SOFTURE_CONNECTIONS_KEYS` is not set. */
  | "connections.key_missing"
  /** `SOFTURE_CONNECTIONS_KEYS` is set but is not a list of `<id>:<base64 32 bytes>`. */
  | "connections.key_invalid"
  /** The secret was sealed with a key id the keyring no longer holds. */
  | "connections.key_unknown"
  /** The ciphertext does not open with its key (tampered, or moved to another row). */
  | "connections.secret_unreadable";

/** Why `getAccessToken` or `getCredential` could not answer. */
export type ConnectionsTokenErrorCode =
  | ConnectionsKeyErrorCode
  /** The provider id is not declared in `connections({ providers })`, or the account is not one of its accounts. */
  | "connections.unknown_provider"
  /** The call does not fit the provider's kind: a token for an API key provider, or the other way round. */
  | "connections.wrong_kind"
  /** Nothing is stored for this provider and account. */
  | "connections.not_connected"
  /**
   * The call does not fit the provider's owner: an owner named for an app provider, or none for a provider whose
   * connections belong to users (`owner: "user"`).
   */
  | "connections.wrong_owner"
  /** Terminal: the grant or the key is gone (revoked, expired, rejected); only a new connect fixes it. */
  | "connections.reconnect_required"
  /** Retryable: the token endpoint was unreachable, rate limited, down or answered something unexpected. */
  | "connections.refresh_failed"
  /** Retryable: another worker is refreshing this connection and did not finish in time. */
  | "connections.refresh_in_progress"
  /** The provider refused the app's client id or secret (`invalid_client`); fix the configuration. */
  | "connections.client_rejected"
  /** The provider's client id or secret variable is not set. */
  | "connections.provider_not_configured";

/** Why a connect flow, a key form or a disconnect failed. */
export type ConnectionsFlowErrorCode =
  | ConnectionsKeyErrorCode
  | "connections.unknown_provider"
  | "connections.wrong_kind"
  | "connections.provider_not_configured"
  | "connections.client_rejected"
  /** The callback's state is unknown, used, expired or was started by another user. */
  | "connections.state_invalid"
  /** The user declined the consent screen (`error=access_denied`). */
  | "connections.consent_denied"
  /** The provider sent the user back with another error, or without a code. */
  | "connections.authorization_failed"
  /** Exchanging the code for tokens failed. */
  | "connections.exchange_failed"
  /** The key form was empty or too long. */
  | "connections.credential_invalid"
  | "connections.not_connected"
  | "connections.wrong_owner";

/** What the token endpoint answered to a failed refresh. Never its body or error description. */
export interface TokenEndpointAnswer {
  /**
   * The token endpoint's HTTP status (any 2xx reads as 200); null when no answer came: a network failure or a
   * timeout. Named apart from the `status` of a `core.http_*` failure, which is the provider API's own answer.
   */
  readonly httpStatus: number | null;
  /** The OAuth `error` code (`invalid_request`, `temporarily_unavailable`); null when the answer had none. */
  readonly oauthError: string | null;
}

/** A refresh the token endpoint failed, with what it answered. */
export interface ConnectionsRefreshFailure extends Err<"connections.refresh_failed" | "connections.client_rejected">, TokenEndpointAnswer {}

/** A token failure: a refresh failure carries the token endpoint's answer, every other code is bare. */
export type ConnectionsTokenFailure = Err<Exclude<ConnectionsTokenErrorCode, ConnectionsRefreshFailure["error"]>> | ConnectionsRefreshFailure;

export type ConnectionsErrorCode = ConnectionsTokenErrorCode | ConnectionsFlowErrorCode;

/** Every code the page can show: the module's own, the role refusal and the generic ones. */
export type ConnectionsFormErrorCode = ConnectionsErrorCode | "auth.forbidden" | CoreErrorCode;

/** The kinds of credential a provider can have. */
export type ConnectionKind = "oauth" | "api_key" | "basic";

/**
 * A connection's health as the page shows it:
 * - `connected`: usable;
 * - `expiring`: usable, but its refresh token (or, without one, its access token) dies within `expiringWithinHours`;
 * - `reconnect_required`: unusable until an admin connects it again;
 * - `not_connected`: nothing stored.
 */
export type ConnectionStatus = "connected" | "expiring" | "reconnect_required" | "not_connected";

/** One provider account as the page and the app see it. Never carries a secret. */
export interface ConnectionView {
  readonly provider: string;
  readonly accountId: string;
  /** The auth user id the connection belongs to (`owner: "user"`); null for the app's own connection. */
  readonly ownerId: string | null;
  /** The provider's id of the connected account (the token response's `subjectField`); null when it gave none. */
  readonly subject: string | null;
  readonly kind: ConnectionKind;
  /** The provider's label in the app's locale. */
  readonly label: string;
  readonly status: ConnectionStatus;
  readonly scopes: readonly string[];
  readonly expiresAt: Date | null;
  readonly refreshExpiresAt: Date | null;
  readonly connectedAt: Date | null;
  readonly connectedBy: string | null;
  readonly refreshedAt: Date | null;
  readonly lastError: string | null;
  readonly lastErrorAt: Date | null;
  /** The token endpoint's HTTP status for the last failed refresh; null when no answer came or nothing failed. */
  readonly lastErrorHttpStatus: number | null;
  /** The OAuth `error` code the token endpoint answered (`invalid_request`); null when it gave none. */
  readonly lastErrorOAuthError: string | null;
}

/** An access token ready for an `Authorization` header. */
export interface AccessToken {
  readonly accessToken: string;
  /** As the provider named it (`Bearer`, `bearer`); send `Bearer` unless its API says otherwise. */
  readonly tokenType: string;
  readonly expiresAt: Date | null;
  readonly scopes: readonly string[];
}

/** A stored API key or Basic credential. */
export type StoredCredential =
  | { readonly kind: "api_key"; readonly apiKey: string }
  | { readonly kind: "basic"; readonly username: string; readonly password: string };

/** Why a connection needs reconnecting, as the hook receives it. */
export type ReconnectReason =
  /** The provider answered `invalid_grant` to a refresh. */
  | "invalid_grant"
  /** The access token expired and there is no refresh token. */
  | "expired"
  /** The app reported the credential rejected (`reportCredentialRejected`, e.g. after a 401). */
  | "rejected";

/** What `onReconnectRequired` receives. */
export interface ReconnectRequiredEvent {
  readonly provider: string;
  readonly accountId: string;
  /** The user the connection belongs to; null for the app's own connection. */
  readonly ownerId: string | null;
  readonly kind: ConnectionKind;
  readonly reason: ReconnectReason;
  readonly at: Date;
}

/** Fields every `onConnectionChanged` event carries. */
interface ConnectionChangeBase {
  readonly provider: string;
  readonly accountId: string;
  /** The user the connection belongs to; null for the app's own connection. */
  readonly ownerId: string | null;
  readonly kind: ConnectionKind;
  /** The auth user id of the admin who acted; null for an operator script. */
  readonly actorId: string | null;
  readonly at: Date;
}

/**
 * What `onConnectionChanged` receives, after the change is stored. Never carries a credential.
 * - `connected`: a new connection (OAuth callback or a saved key);
 * - `reconnected`: a connection that existed (connected or `reconnect_required`) was replaced;
 * - `disconnected`: the connection was deleted; `revoked` says whether the provider accepted the revocation;
 * - `connect_failed`: an OAuth callback failed after its authorization was found, so the provider is known.
 */
export type ConnectionChangedEvent =
  | (ConnectionChangeBase & { readonly change: "connected" | "reconnected" })
  | (ConnectionChangeBase & { readonly change: "disconnected"; readonly revoked: boolean })
  | (ConnectionChangeBase & { readonly change: "connect_failed"; readonly code: ConnectionsFlowErrorCode });

/** The kinds of change `onConnectionChanged` reports. */
export type ConnectionChange = ConnectionChangedEvent["change"];

/** What the page's key form and disconnect actions return (`useActionState`). */
export interface ConnectionFormState {
  readonly status: "idle" | "ok" | "error";
  readonly error?: ConnectionsFormErrorCode;
  /** The username as typed, to fill the key form's field again after an error (never a password or key). */
  readonly username?: string;
}
