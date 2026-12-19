# Plan: marketing-kit-tempo-sound-full-length

## Approach
Append `apad` to the normalize step's tempo audio filter; the output's `-t` cuts it to the played length.

## Phases
1. **Test-first.** `tempo.test.ts`: an AAC synthetic clip of 6 s at 1.2 and 1.25 normalizes to 5 s and 4.8 s on both
   streams within a frame (fails before: 4.949 s); the argument tests name `,apad`. Then the fix, CHANGELOG, 0.71.1.

## Done when
- The tempo, normalize and pipeline suites green; typecheck, lint, build, CI green; 0.71.1 released.

## Progress
- [x] 1 Test-first: the AAC test failed before (0.051 s over a frame), 31 of 31 green after; normalize and pipeline 57 of 57
