# Plan review: files-find-save-files-2113

Verdict: approved (auto).

- Covers every ask of #2113: `findFiles` in one statement with `findFile`'s rule and options (1), `saveFiles` in one
  transaction with one lock and one quota check for the total, all or none, order kept, duplicates answering the
  stored row (2), statement-count tests for both (3).
- Statement count of `saveFiles` is fixed (quota read, lock, dedupe read, quota read, insert), independent of the
  batch size; `findFiles` sends one or none.
- Cleanup covers every exit: refusals before the transaction, a refusal inside it, a thrown storage or database error.
- Version deviation from a minor recorded (D1); the owner rule follows the issue's wording (D2).
