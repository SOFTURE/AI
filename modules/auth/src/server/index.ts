// Server-only API of @softure-ai/auth. Every function receives the module context
// (`{ db, clock, config }`) and never reads request scope; tokens and client keys come in as values.
export { changePassword, type ChangePasswordErrorCode, type ChangePasswordInput, type ChangePasswordResult } from "./change-password.js";
export {
  findInvitation,
  getInvitationLink,
  INVITATION_TOKEN_PARAM,
  inviteUser,
  isInvitationEnabled,
  listInvitations,
  registerInvitedUser,
  resendInvitation,
  revokeInvitation,
  type InvitationChange,
  type InvitationStatus,
  type InvitationView,
  type InviteErrorCode,
  type InviteInput,
  type InviteResult,
  type OpenInvitation,
  type RegisterInvitedErrorCode,
  type RegisterInvitedInput,
  type RegisterInvitedResult,
} from "./invitations.js";
export { loginUser, type LoginInput, type LoginResult } from "./login.js";
export {
  resolveOnlyAccount,
  type OnlyAccountError,
  type OnlyAccountErrorCode,
  type OnlyAccountResult,
  type ResolveOnlyAccountOptions,
} from "./only-account.js";
export {
  completeOidcSignIn,
  findOidcProvider,
  getAllowedEmail,
  getOidcCallbackPath,
  getOidcProviders,
  getOidcRedirectUri,
  startOidcSignIn,
  type CompleteOidcSignInInput,
  type CompleteOidcSignInResult,
  type IdentityClaims,
  type OidcCallbackParams,
  type OidcContext,
  type StartedOidcSignIn,
  type StartOidcSignInInput,
  type StartOidcSignInResult,
} from "./oidc/index.js";
export { getAuthOptions, getAuthRoutes, type AuthRoutes } from "./options.js";
export { hashPassword, isPasswordHash, matchPassword, MAX_PASSWORD_LENGTH, needsRehash, verifyPassword, type PasswordMatch } from "./password.js";
export {
  deliverPasswordReset,
  findPasswordResetUser,
  getPasswordResetLink,
  isPasswordResetEnabled,
  issuePasswordReset,
  prunePasswordResets,
  requestPasswordReset,
  resetPassword,
  RESET_TOKEN_PARAM,
  sendPasswordReset,
  type PasswordResetRequestInput,
  type PasswordResetRequestResult,
  type ResetPasswordErrorCode,
  type ResetPasswordInput,
  type ResetPasswordResult,
} from "./password-reset.js";
export {
  assertDeclaredRole,
  findUserRoles,
  getDeclaredRoles,
  grantRole,
  isConfiguredAdmin,
  isDeclaredRole,
  revokeRole,
  type RoleChange,
  type RoleErrorCode,
} from "./roles.js";
export { authPrivacyContributor, deleteAuthUserData, exportAuthUserData, type AuthUserData } from "./privacy.js";
export { findLinkedProviders, findRecentProviderSignIn, isCurrentPassword, type RecentProviderSignInInput } from "./reauthenticate.js";
export { registerUser, type RegisterErrorCode, type RegisterInput, type RegisterResult } from "./register.js";
export {
  createSession,
  findSessionUser,
  logoutSession,
  pruneSessions,
  revokeUserSessions,
  type AuthContext,
  type RevokeUserSessionsOptions,
} from "./sessions.js";
export { isRegistrationClosed } from "./switches.js";
export { createTemporaryPassword, READABLE_PASSWORD_ALPHABET, type TemporaryPasswordOptions } from "./temporary-password.js";
export { findVerifiedAccountEmail } from "./verified-email.js";
