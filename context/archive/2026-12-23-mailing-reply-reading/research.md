# Research: mailing-reply-reading

## Findings
- `stripQuotedText` returns the lines before the first line that is quoted (`>`), a signature separator or a marker.
  A bottom-posted or inline answer (`> May we write?` then `no thanks`) gives `""`, so `classifyReply` never sees the
  opt-out and the message is stored as `reply`.
- Markers are tested per trimmed line. Mail programs wrap at 78 characters, so `On Mon, 5 Jan 2026 at 10:00, Ann
  Example` / `<ann@example.com> wrote:` matches no marker.
- In a Gmail-style reply the attribution line is followed by quoted lines; in an Outlook-style reply the markers
  (`-----Original Message-----`, `From:`, `_____`) are followed by the unquoted original. So whether the text after a
  marker is the sender's own depends on what follows the marker.
- `isBounce` is true for any message from a mailer daemon or any `multipart/report; report-type=delivery-status`.
  Delay notices are such reports ("Delivery Status Notification (Delay)", "Warning: message ... delayed", "Delayed
  Mail (still being retried)", "Delivery delayed:"), with `Action: delayed` in the delivery-status part.
  `handleMessage` suppresses the recipient on `bounce`.
- The Gmail reader's `text` is the first `text/plain` part, which in a report is the human-readable part; the
  `Action:` field reaches `text` only when a server puts it there. The subject is the reliable signal.
- All of this reads the sender's text: scans stay linear (anchored patterns, index scans).

## Options
1. Own text from every unquoted segment, markers decided by the next non-empty line, wrapped markers by a short
   window, delay by subject or `Action: delayed` (chosen).
2. Leave `stripQuotedText` and scan the whole text for opt-outs: would read the quoted original (our own mail) as
   the sender's words and misfire on our own "reply stop" footer.
