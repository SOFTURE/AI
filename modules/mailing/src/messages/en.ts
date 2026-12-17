export const en = {
  errors: {
    mailing: {
      invalid_input: "This message cannot be sent. Check the address and try again.",
      rejected: "The mail service refused this message.",
      unavailable: "The mail service is not answering. Try again in a moment.",
      suppressed: "This address unsubscribed from these emails, so nothing was sent.",
      provider_refused: "The mail service refused our account, so nothing was sent. We need to fix it on our side.",
      quota_exceeded: "We reached our sending limit for now. Try again later.",
      delivery_in_flight: "This message is being sent right now.",
      delivery_uncertain: "This message may already have been sent. Check before sending it again.",
      recently_contacted: "This person got a first message from us recently, so nothing was queued.",
      duplicate: "This message is already queued for this person.",
      thread_replied: "This person already answered, so the follow-up was not sent.",
    },
  },
  footer: {
    text: "Don't want these emails? Unsubscribe here:",
    htmlLead: "Don't want these emails?",
    htmlLink: "Unsubscribe",
  },
  unsubscribe: {
    title: "Unsubscribe",
    lead: "You will stop getting these emails from us. Mail about your account, such as password resets, still arrives.",
    submit: "Unsubscribe me",
    doneTitle: "You are unsubscribed",
    doneBody: "We will not send you these emails any more.",
    invalidTitle: "This link does not work",
    invalidBody: "Open the link from the email again, the whole of it. If it still fails, reply to the email and ask us to stop.",
    failed: "We could not save that. Try again in a moment.",
  },
};
