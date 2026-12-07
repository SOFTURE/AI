---
change_id: theme-notion-voice-recorder
title: "theme-notion: a voice recorder for a text read aloud"
status: archived
roadmap_item: null
issue: null
branch: claude/project-thread-vcx5to
created: 2026-12-07
updated: 2026-12-07
archived_at: 2026-12-07
---

## Intent
A page that asks someone to read a text aloud (a voiceover, a dictated note) records it in the browser with one
component: a microphone picker that remembers the choice, a level meter, a countdown, record and stop, the take to listen
to, a retake, and a send the app does, with its progress and a retry after a lost network. The browser's echo
cancellation, noise suppression and automatic gain stay off so the voice keeps its sound.

## Context
An adopting app records a reel's voiceover on the reel's page on a laptop and a phone. No `@softure-ai/*` package opens
the microphone or wraps `MediaRecorder`; each app would write its own. Safari records ALAC in MP4 (and AAC), Chrome PCM
or Opus in WebM; a `MediaRecorder` WebM has no duration in its header (the kit's `inspectRecordingFile`, 0.53.0, reads
it by decoding). Microphone labels are hidden until the microphone is allowed.

## Constraints
- The component sends nothing itself: the app's transport (e.g. `@softure-ai/files` chunked uploads) does, so a lost
  network resumes where it stopped.
- Every browser part sits behind one interface, so tests run on fakes in happy-dom; the helpers are plain functions.
- Client modules export only components (`tests/repo/themes.test.ts`): the browser glue lives in a plain module.

## Decisions (auto)
- Format order: ALAC in MP4, PCM in WebM, Opus in WebM, Opus in MP4, AAC in MP4, then the bare containers. Safari's PCM
  in MP4 (`ipcm`) is left out: not every ffmpeg a server runs reads it.
- The microphone opens before the countdown, so the level meter shows while it counts.
- The picker shows only with two or more microphones; a remembered one that is no longer connected falls back to the
  browser's default instead of failing on an exact constraint.
- A failed send keeps the take; Send again sends the same blob. A send in flight is aborted when the recorder unmounts.
- Touch-sized buttons and picker (`size="touch"`): the recorder is used on a phone too.
- Minor release (new exports only).

## Notes
- research skipped: the browser facts (formats, hidden labels, processing constraints) were gathered in the adopting
  app's change and are in Context.
- frame skipped: a missing shared component, not a disputed problem.
- The Design System artifact is not updated from this change: it belongs to another project's session.

## Done
`VoiceRecorder` records a voice reading a text: microphone picker remembered in `localStorage`, level meter, countdown,
record and stop, listen, retake, the app's send with progress and Send again; processing off, 48 kHz mono asked for,
the best format the browser records. Plain parts `pickVoiceRecordingFormat`, `buildVoiceConstraints`,
`classifyMicrophoneError`, `measureVoiceLevel`, `formatVoiceTime`, `listVoiceMicrophones`, `chooseVoiceMicrophone`,
`readRememberedMicrophone`, `rememberMicrophone`, `createBrowserVoiceMedia`. Locked by `VoiceRecorder.test.tsx` and
`voice-recording.test.ts`, the message layer, the parity fixture and the gallery baselines. Released as theme-notion
0.57.0.
