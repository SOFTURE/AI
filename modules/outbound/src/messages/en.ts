export const en = {
  errors: {
    "outbound.invalid_input": "The message is incomplete or malformed.",
    "outbound.unknown_mailbox": "There is no such mailbox.",
    "outbound.suppressed": "This recipient asked not to be contacted.",
    "outbound.recently_contacted": "This recipient was contacted recently.",
    "outbound.duplicate": "This message is already queued for the recipient.",
    "outbound.thread_replied": "The conversation got a reply, so the follow-up was not sent.",
    "outbound.rejected": "The mailbox refused the message.",
    "outbound.unavailable": "The mailbox is not reachable right now. The message will be retried.",
    "outbound.mailbox_refused": "The mailbox connection was refused. Reconnect the mailbox.",
    "outbound.cursor_expired": "Replies older than the mailbox keeps could not be read.",
  },
  replyKinds: {
    reply: "Reply",
    "auto-reply": "Automatic reply",
    bounce: "Bounce",
    "opt-out": "Opt-out",
  },
};
