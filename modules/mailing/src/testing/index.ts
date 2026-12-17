// Test helpers of @softure-ai/mailing: a provider that captures mail instead of sending it, a mailbox reader, and a
// reader for its outbox file. Server-only (it writes files).
export { fakeMailProvider, type CapturedMail, type FakeMailProvider, type FakeMailProviderOptions } from "./fake-provider.js";
export { readMailOutbox } from "./outbox.js";
export { fakeMailboxReader, type FakeMailboxReader, type FakeMailboxReaderOptions } from "./fake-reader.js";
