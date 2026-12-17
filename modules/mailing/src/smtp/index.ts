// `@softure-ai/mailing/smtp`: the SMTP provider. Node only (it needs `node:tls`), so it is not part of `"."`, which
// must run on Workers.
export {
  DEFAULT_SMTP_TIMEOUT_MS,
  dotStuff,
  parseReply,
  readSmtpOutcome,
  smtp,
  SMTP_PASSWORD_ENV,
  SMTP_USER_ENV,
  type SmtpOptions,
  type SmtpReply,
  type SmtpStage,
  type SmtpTlsMode,
} from "../providers/smtp.js";
