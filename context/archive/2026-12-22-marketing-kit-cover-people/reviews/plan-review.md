# Plan review: marketing-kit-cover-people

Verdict: approve.

- Safety: every new path is behind `findPeople`, `people` or `textPosition: "auto"`; without them the cover is drawn
  through the same code with the same placement, so 0.78.0 covers stay byte for byte (the existing tests stay).
- Licence: YOLOX weights are Apache 2.0 (licence file, NOTICE, README table); the fixture person is a NASA portrait in
  the public domain; no AGPL model.
- Contract: the result's `textPosition` stays one of the four positions, so a consumer that stores it needs no new value.
- Cost: no network, no paid call; one detector run per photo, reusable through `people`.
