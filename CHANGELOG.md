# Changelog

## 2.0.0

- Load the hosted v2 SDK on demand with `loadSwitchfrog()`. Independent callers on the same page share one download. Server rendering resolves to `null`.
- Use the `src` and `nonce` options for a custom script location and Content Security Policy.
- Import the browser SDK types from `@switchfrog/browser` or declare `window.Switchfrog` with the type-only `@switchfrog/browser/hosted` entry.
