# Implementation review: theme-notion-detail-row-tone

Verdict: approve. `DetailTable` renders a row without `tone` as the same bare `<td>` as before, so the existing
exact-markup tests pass unchanged; a toned row's cell carries `data-tone` and `TONE_TEXT[tone]` plus
`[&_a]:text-inherit`, scoped to that cell only. `DetailRow.tone` reuses the exported `Tone`, and `FoldRow` forwards
`details` untouched, so its opened table gains the field with no change. The two new tests assert the exact cell markup
for two tones and that an untoned cell stays unmarked. README (a `DetailTable` paragraph with a toned example) and the
CHANGELOG entry under the unpublished `0.44.0` heading describe it. The class names are literal strings in `tones.ts`
and `DetailTable.tsx`, both under the theme's `@source`. No findings.
