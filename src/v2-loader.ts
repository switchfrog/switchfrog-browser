import { supportsBrowserSdk } from "./v2-supported-browser";
// ABOUTME: Loads the hosted browser SDK once per page, including across independent npm copies.
import type { Switchfrog } from "./hosted-api.generated";
import {
  DEFAULT_SRC,
  normalizeScriptUrl,
  originalHostedTag,
  type RetriedHostedTag,
} from "./v2-script-endpoint";

export type * from "./hosted-api.generated";

export type SwitchfrogLoadOptions = { src?: string; nonce?: string };
export type SwitchfrogLoadErrorCode =
  | "load_failed"
  | "timeout"
  | "incompatible"
  | "invalid_configuration";

export class SwitchfrogLoadError extends Error {
  constructor(readonly code: SwitchfrogLoadErrorCode) {
    super(
      {
        load_failed:
          "Switchfrog could not load the SDK. Check the script request in DevTools, CSP script-src and script-src-elem rules, and the script nonce. See https://docs.switchfrog.com/sdk/installation",
        timeout:
          "Switchfrog did not load within 10 seconds. Check the script request in DevTools, then call loadSwitchfrog() again.",
        incompatible:
          "Switchfrog v2 is unavailable. Check browser support and conflicting window.Switchfrog globals. Load one v2 build from /sdk/v2.js or your proxy. See https://docs.switchfrog.com/sdk/installation",
        invalid_configuration:
          "Switchfrog could not read the loader options. Omit src for the hosted SDK or supply an HTTPS script URL without credentials. Pass nonce as a string.",
      }[code],
    );
    this.name = "SwitchfrogLoadError";
  }
}

type Wait = {
  promise: Promise<Switchfrog>;
  resolve: (sdk: Switchfrog) => void;
  reject: (error: SwitchfrogLoadError) => void;
  timer: ReturnType<typeof setTimeout>;
};
type PageLoad = { wait?: Wait; retryAdopted?: () => void };
type PageState = { load?: PageLoad; failed: WeakSet<HTMLScriptElement> };
const stateKey = Symbol.for("switchfrog.browser.loader.v2");
type Page = Window & { Switchfrog?: Switchfrog; [stateKey]?: PageState };

function installed(page: Page): Switchfrog | null | undefined {
  const sdk = page.Switchfrog;
  if (sdk === undefined) return;
  if (!sdk || typeof sdk.init !== "function" || !/^2\./.test(sdk.version)) return null;
  return sdk;
}

function waitFor(load: PageLoad): Promise<Switchfrog> {
  if (load.wait) return load.wait.promise;
  let resolve!: Wait["resolve"], reject!: Wait["reject"];
  const promise = new Promise<Switchfrog>((yes, no) => {
    resolve = yes;
    reject = no;
  });
  const timer = setTimeout(() => {
    delete load.wait;
    reject(new SwitchfrogLoadError("timeout"));
  }, 10_000);
  load.wait = { promise, resolve, reject, timer };
  const retry = load.retryAdopted;
  delete load.retryAdopted;
  retry?.();
  return promise;
}

/** Resolves the installed SDK, or null during server rendering. */
export function loadSwitchfrog(options?: SwitchfrogLoadOptions): Promise<Switchfrog | null> {
  if (typeof window === "undefined") return Promise.resolve(null);
  try {
    const page = window as Page;
    const sdk = supportsBrowserSdk(page.navigator.userAgent) ? installed(page) : null;
    if (sdk === null) return Promise.reject(new SwitchfrogLoadError("incompatible"));
    if (sdk) return Promise.resolve(sdk);
    const state = (page[stateKey] ??= { failed: new WeakSet() });
    if (state.load) return waitFor(state.load);
    const { src = DEFAULT_SRC, nonce } = options ?? {};
    const scriptUrl = normalizeScriptUrl(src);
    if (!scriptUrl || (nonce !== undefined && typeof nonce !== "string"))
      return Promise.reject(new SwitchfrogLoadError("invalid_configuration"));
    const url = scriptUrl;
    const matching = Array.from(document.scripts).filter(
      (tag) => (!tag.type || /^(text|application)\/javascript$/i.test(tag.type)) && tag.src === url,
    );
    const pending = matching.find((tag) => !state.failed.has(tag));
    const existing = pending ?? matching[0];
    let tag: RetriedHostedTag | undefined;
    const load: PageLoad = {};
    state.load = load;
    const promise = waitFor(load);
    function unlisten(source: HTMLScriptElement) {
      source.removeEventListener("load", loaded);
      source.removeEventListener("error", failed);
    }
    function finish(source: HTMLScriptElement | undefined, error?: SwitchfrogLoadError) {
      if (state.load !== load) return;
      if (source && error) {
        state.failed.add(source);
        if (source !== tag) {
          unlisten(source);
          return; // A late error on the page tag cannot reject the retry.
        }
      }
      if (existing) unlisten(existing);
      if (tag && tag !== existing) {
        unlisten(tag);
        delete tag[originalHostedTag];
        if (error || source !== tag) tag.remove();
      }
      delete state.load;
      const wait = load.wait;
      clearTimeout(wait?.timer);
      if (error) {
        wait?.reject(error);
      } else {
        wait?.resolve(page.Switchfrog!);
      }
    }
    function loaded(this: HTMLScriptElement) {
      try {
        if (installed(page)) return finish(this);
      } catch {}
      finish(this, new SwitchfrogLoadError("incompatible"));
    }
    function failed(this: HTMLScriptElement) {
      finish(this, new SwitchfrogLoadError("load_failed"));
    }
    function start(adopt?: HTMLScriptElement) {
      try {
        tag = adopt ?? document.createElement("script");
        tag.addEventListener("load", loaded);
        tag.addEventListener("error", failed);
        if (adopt) {
          // A page tag can have already failed before we subscribed. Give an explicit retry
          // one fresh request, while still accepting a genuine late load from the original.
          load.retryAdopted = () => {
            state.failed.add(adopt);
            start();
          };
          return;
        }
        tag.async = true;
        tag.nonce =
          existing?.nonce ||
          (nonce ?? document.querySelector<HTMLScriptElement>("script[nonce]")?.nonce ?? "");
        if (existing) {
          tag.integrity = existing.integrity;
          tag.crossOrigin = existing.crossOrigin;
          tag.referrerPolicy = existing.referrerPolicy;
          tag[originalHostedTag] = existing;
        }
        tag.src = url;
        (document.head ?? document.documentElement).append(tag);
      } catch {
        finish(tag, new SwitchfrogLoadError("load_failed"));
      }
    }
    start(pending);
    return promise;
  } catch {
    return Promise.reject(new SwitchfrogLoadError("invalid_configuration"));
  }
}
