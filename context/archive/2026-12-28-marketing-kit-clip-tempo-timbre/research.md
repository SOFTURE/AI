# Research: marketing-kit-clip-tempo-timbre

## Measurements (ffmpeg 6.1, CC-BY LibriSpeech voices upsampled to 48 kHz stereo, right channel 0.4 ms late)
| stretch | LTAS of L+R vs source (RMS / peak) | F2 shift | HNR |
| --- | --- | --- | --- |
| rubberband formant=preserved (current) | 1.5-2.3 dB / 5-7.6 dB | -4 to -9 % | -1 to -3 dB |
| rubberband, left channel only | 0.4-0.8 dB | small | -1 dB |
| rubberband channels=together | 0.4-0.8 dB | small | -1 dB |
| atempo | 0.2-0.4 dB | within 1 % | closest |

- `formant=preserved` is a no-op at pitch 1 (identical numbers without it): not the cause.
- Most of the change comes from the channels stretched apart: their phases drift, and the mix a phone plays (or a
  mono downmix) comb-filters. The rest is the phase vocoder's smearing of the voice's harmonics.
- At speech tempos (1 to 1.3) `atempo` (WSOLA) is the most transparent on every metric.

## Code paths that stretch a clip's sound
`normalize.ts` (`buildNormalizeArgs`), `pipeline.ts` (`applyClipTempos`, normalized cache key), `isolate-ranges.ts`.
Music and sound effects: `getSoundTempoFilter`, `film-mix` (unchanged choice, rubberband gets `channels=together`).
