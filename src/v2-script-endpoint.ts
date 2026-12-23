export const DEFAULT_API_URL = "https://api.switchfrog.com";
export const DEFAULT_SRC = DEFAULT_API_URL + "/sdk/v2.js";

// Independent loader copies and the hosted entry share this on the replacement element only.
export const originalHostedTag = Symbol.for("switchfrog.browser.loader.v2.originalTag");
export type RetriedHostedTag = HTMLScriptElement & { [originalHostedTag]?: HTMLScriptElement };

function httpUrl(value: unknown): URL | null {
  if (typeof value !== "string") return null;
  const input = value.trim();
  if (!input || /[\\\s\u0000-\u001f\u007f]/u.test(input)) return null;
  try {
    let url: URL;
    if (input.startsWith("/") && !input.startsWith("//")) {
      url = new URL(input, window.location.origin);
    } else {
      if (!/^https?:\/\/[^/]/i.test(input)) return null;
      url = new URL(input);
    }
    const loopback =
      url.hostname === "localhost" ||
      url.hostname === "[::1]" ||
      /^127(?:\.\d+){3}$/.test(url.hostname);
    if (
      url.username ||
      url.password ||
      (url.protocol !== "https:" && !(loopback && url.protocol === "http:"))
    )
      return null;
    return url;
  } catch {
    return null;
  }
}

export function normalizeApiUrl(value: unknown): string | null {
  const url = httpUrl(value);
  return url && !/[?#]/.test(url.href) ? (url.origin + url.pathname).replace(/\/+$/, "") : null;
}

export function normalizeScriptUrl(value: unknown): string | null {
  return httpUrl(value)?.href ?? null;
}
