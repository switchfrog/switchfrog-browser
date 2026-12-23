# @switchfrog/browser

Load the [Switchfrog Browser SDK](https://docs.switchfrog.com/sdk/overview) in a web app to measure human activity, automation and AI agent activity. This repository contains the TypeScript loader, public declarations and tests. The loader reuses the hosted v2 SDK on the page or downloads it from `/sdk/v2.js`.

## Install

```sh
npm install @switchfrog/browser@^2
```

Use one installation method per page. For a script-only integration, follow the [hosted installation guide](https://docs.switchfrog.com/sdk/installation#tag-mode).

## Initialize the client

Initialize once in your browser entry point with the publishable key from **Settings → Installation**. `init()` starts collection by default and confirms a Session asynchronously. If you need consent first, pass `{ autoStart: false }` as the second argument to `init()`.

```ts
import { loadSwitchfrog } from "@switchfrog/browser";

const sdk = await loadSwitchfrog().catch(() => null);
sdk?.init("sf_pk_your_publishable_key");
```

The loader returns `null` during server rendering. This example also continues without a Session if the download fails. To diagnose a failure, inspect `SwitchfrogLoadError.code` in the catch handler.

## Consent, identity and protected requests

- Bind your [consent manager](https://docs.switchfrog.com/sdk/consent-and-stop#apply-the-cmp-decision) in every tab. Call `start()` on approval and `stop()` on withdrawal.
- Once the SDK is collecting and [app auth resolves](https://docs.switchfrog.com/guides/sdk-v2-identity), call `setIdentity({ userId, accountId })`. Call `resetIdentity()` on ordinary sign-out.
- Immediately before a [protected request](https://docs.switchfrog.com/use-cases/check-server-action), call `await sdk?.getSessionToken()`. Send a token in `Switchfrog-Session-Token` only if one is available. Keep it out of URLs and logs.
- Review [what the SDK collects](https://docs.switchfrog.com/privacy#what-the-sdk-collects) before enabling request or schema capture.

## Package entries

Import `loadSwitchfrog` and `SwitchfrogLoadError` from `@switchfrog/browser`. Use `import type { Switchfrog, BrowserIdentity } from "@switchfrog/browser"` for TypeScript. If you load the script directly, `import type {} from "@switchfrog/browser/hosted"` declares `window.Switchfrog` without loading another script.

[Browser SDK reference](https://docs.switchfrog.com/sdk/overview) · [Next.js](https://docs.switchfrog.com/sdk/integrations/nextjs) · [Nuxt](https://docs.switchfrog.com/sdk/integrations/nuxt) · [Migration guide](https://docs.switchfrog.com/guides/migrate-sdk-v2)

## Build from source

Use the Node version in `.nvmrc` and the pnpm version in `package.json`.

```sh
pnpm install --frozen-lockfile
pnpm typecheck
pnpm test
pnpm pack:release ./artifacts
```

The last command builds the loader and declarations, checks the package contents and tests a clean install. It writes the verified tarball to `artifacts/`.

See the [changelog](CHANGELOG.md) for release notes.

## Related

- [Server SDK (`@switchfrog/server`)](https://docs.switchfrog.com/server-sdk/overview): Read session assessments and confirm identity on your backend.
- [Switchfrog documentation index (`llms.txt`)](https://docs.switchfrog.com/llms.txt): Machine-readable index for coding agents.
