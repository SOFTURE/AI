---
change_id: db-template-global-setup
verdict: approved
---

# Plan review

The plan removes the cause named in the issue: with the template stored before workers start, the first-wave files
take the `readStoredTemplate` path and no hook migrates. It reuses the content-hash name, so a template built in the
main process is found by every worker without new keys. The factory composes with the existing entry (the folder
check keeps a folder already set), and the failure cases (unnamed custom hook, failed migration) are tested instead of
silently degrading to per-file builds. Docs and changelog are in scope.

Verdict: approved.
