# Research: guarded-form-actions

- 24 `useActionState` calls in 15 files of 9 modules (`grep -rn useActionState modules`), listed in issue #1966.
- `foundation/ui/src/ui/action-form.tsx` catches a rejection and replays values; `token-manager.tsx` revoke catches.
- Every module's form error code union includes `CoreErrorCode` (`core.unexpected`); jobs and mailing map unknown
  codes to their generic copy.
- React 19.3 server renderer (`react-dom-server.node.development.js`, `useActionState`): only an action with
  `$$FORM_ACTION` gets a real form post; a client function renders a `javascript:` placeholder. The client's
  dispatch reads the latest action passed, so a wrapper only in the browser keeps SSR markup and hydration intact.
- `tests/repo/release-rules.test.ts`: an internal range must accept the workspace version, so raising the peer
  range to `^0.3.14` needs ui at 0.3.14 in the same change.
