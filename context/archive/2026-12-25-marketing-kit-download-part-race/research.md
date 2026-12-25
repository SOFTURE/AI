# Research: marketing-kit-download-part-race

- `writeCapped` (`tools/marketing-kit/src/footage/download.ts`) runs `pipeline(body, capGenerator, createWriteStream(part))`.
  On a refusal the generator throws and `pipeline` rejects at once; the file stream is destroyed but has not yet
  finished opening its file. `downloadClip`'s catch calls `rmSync(part, { force: true })` (a no-op: no file yet), and
  the pending open then creates the file, which nothing removes.
- Measured with a standalone Node 22 script (200 runs, first chunk over the cap): `ws.closed` is `false` when
  `pipeline` rejects, and 192 of 200 runs leave the part file behind. With three small chunks before the cap, 166 of 200.
  In the test the body arrives through `Readable.fromWeb`, so the open usually wins; on a loaded runner it loses.
- So the failure is a product bug (a leftover `.part` can later be mistaken for a partial file), not a test timing issue.
