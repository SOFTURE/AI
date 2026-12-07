# Plan review: theme-notion-voice-recorder

Verdict: approved (auto).

| # | Finding | Severity | Decision |
| --- | --- | --- | --- |
| 1 | A remembered microphone that was unplugged would make `getUserMedia` fail on an exact `deviceId`. | Warning | Accepted: the remembered id is used only while the list still has it. |
| 2 | A client module that exports `createBrowserVoiceMedia` breaks the rule that client modules export only components. | Warning | Accepted: the browser glue moves to the plain `voice-media.ts`. |
| 3 | Safari's PCM in MP4 may not be readable by the server's ffmpeg. | Warning | Accepted: left out of the format order. |
| 4 | The level meter would show nothing during the countdown if the microphone opened only at its end. | Suggestion | Accepted: the microphone opens first. |
