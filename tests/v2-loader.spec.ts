// ABOUTME: Tests acquisition of the hosted SDK from the standalone npm entry.
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { loadSwitchfrog, SwitchfrogLoadError } from "../src/v2-loader";

const source = "https://api.switchfrog.com/sdk/v2.js";
const sdk = { version: "2.0.1", init: vi.fn() };
class Tag extends EventTarget {
  src = "";
  type = "";
  nonce = "";
  integrity = "";
  crossOrigin: string | null = null;
  referrerPolicy = "";
  remove = vi.fn();
}
let tags: Tag[];
let page: { navigator: { userAgent: string }; Switchfrog?: typeof sdk };
beforeEach(() => {
  vi.useFakeTimers();
  tags = [];
  page = { navigator: { userAgent: "Chrome/130" } };
  vi.stubGlobal("window", page);
  vi.stubGlobal("document", {
    scripts: tags,
    head: { append: (tag: Tag) => tags.push(tag) },
    createElement: () => new Tag(),
    querySelector: () => ({ nonce: "page-nonce" }),
  });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it("resolves null in server rendering without reading loader options", async () => {
  vi.stubGlobal("window", undefined);
  await expect(
    loadSwitchfrog({
      get src(): string {
        throw Error();
      },
    }),
  ).resolves.toBeNull();
});

it("shares one download and wait across packages, with a detached loader configuration", async () => {
  vi.resetModules();
  // eslint-disable-next-line no-restricted-syntax -- Exercise a second independent bundle.
  const copy = await import("../src/v2-loader");
  expect(Reflect.ownKeys(page)).toEqual(["navigator"]);
  const read = vi.fn(() => "https://proxy.example/service/sdk.js");
  const first = loadSwitchfrog({
    get src() {
      return read();
    },
    nonce: "own",
  });
  expect(copy.loadSwitchfrog()).toBe(first);
  expect(tags).toHaveLength(1);
  expect(tags[0]).toMatchObject({ src: "https://proxy.example/service/sdk.js", nonce: "own" });
  expect(read).toHaveBeenCalledTimes(1);
  page.Switchfrog = sdk;
  tags[0]!.dispatchEvent(new Event("load"));
  await expect(first).resolves.toBe(sdk);
  await expect(copy.loadSwitchfrog()).resolves.toBe(sdk);
  expect(sdk.init).not.toHaveBeenCalled();
});

it("bounds each wait while keeping the original request available for a late success", async () => {
  const first = expect(loadSwitchfrog()).rejects.toMatchObject({
    code: "timeout",
    message: expect.stringContaining("call loadSwitchfrog() again"),
  });
  expect(tags[0]).toMatchObject({ src: source, nonce: "page-nonce" });
  await vi.advanceTimersByTimeAsync(10_000);
  await first;
  const next = loadSwitchfrog();
  expect(tags).toHaveLength(1);
  expect(tags[0]!.remove).not.toHaveBeenCalled();
  page.Switchfrog = sdk;
  tags[0]!.dispatchEvent(new Event("load"));
  await expect(next).resolves.toBe(sdk);
});

it("shares an existing hosted tag, and leaves it to the page after failure", async () => {
  const tag = new Tag();
  tag.src = source;
  tags.push(tag);
  const result = loadSwitchfrog();
  expect(tags).toHaveLength(1);
  tag.dispatchEvent(new Event("error"));
  await expect(result).rejects.toMatchObject({
    code: "load_failed",
    message: expect.stringMatching(/CSP script-src.*nonce/),
  });
  expect(tag.remove).not.toHaveBeenCalled();
  const next = loadSwitchfrog({ src: "http://localhost/proxy" });
  expect(tags).toHaveLength(2);
  tags[1]!.dispatchEvent(new Event("load"));
  await expect(next).rejects.toMatchObject({
    code: "incompatible",
    message: expect.stringMatching(/window\.Switchfrog.*\/sdk\/v2\.js.*proxy/),
  });
  expect(tags[1]!.remove).toHaveBeenCalledOnce();
});

it("keeps the original source and integrity across explicit retries after a script error", async () => {
  const owner = new Tag();
  owner.src = source + "?pin=original";
  owner.integrity = "sha384-qualified-script";
  tags.push(owner);
  const first = loadSwitchfrog({ src: owner.src });
  owner.dispatchEvent(new Event("error"));
  await expect(first).rejects.toMatchObject({ code: "load_failed" });
  const next = loadSwitchfrog({ src: owner.src });
  expect(tags[1]).toMatchObject({ src: owner.src, integrity: owner.integrity });
  page.Switchfrog = sdk;
  tags[1]!.dispatchEvent(new Event("load"));
  await expect(next).resolves.toBe(sdk);
});

it.each(["original", "replacement"])(
  "accepts a late %s after retrying an adopted tag",
  async (winner) => {
    const original = new Tag();
    original.src = source + "?version=canary";
    original.nonce = "owner-nonce";
    original.integrity = "sha384-qualified-script";
    original.crossOrigin = "anonymous";
    original.referrerPolicy = "no-referrer";
    tags.push(original);
    const timedOut = expect(
      loadSwitchfrog({ src: original.src, nonce: "app-nonce" }),
    ).rejects.toMatchObject({
      code: "timeout",
    });
    await vi.advanceTimersByTimeAsync(10_000);
    await timedOut;
    expect(tags).toHaveLength(1);

    const retry = loadSwitchfrog();
    expect(loadSwitchfrog()).toBe(retry);
    expect(tags).toHaveLength(2);
    const replacement = tags[1]!;
    expect(replacement).toMatchObject({
      src: original.src,
      nonce: "owner-nonce",
      integrity: original.integrity,
      crossOrigin: "anonymous",
      referrerPolicy: "no-referrer",
    });
    if (winner === "replacement") original.dispatchEvent(new Event("error"));
    page.Switchfrog = sdk;
    (winner === "original" ? original : replacement).dispatchEvent(new Event("load"));
    await expect(retry).resolves.toBe(sdk);
    replacement.dispatchEvent(new Event("error"));
    await expect(loadSwitchfrog()).resolves.toBe(sdk);
    expect(original.remove).not.toHaveBeenCalled();
    expect(replacement.remove).toHaveBeenCalledTimes(winner === "original" ? 1 : 0);
  },
);

it("rejects a conflicting page global and invalid or unreadable loader settings safely", async () => {
  page.Switchfrog = { ...sdk, version: "1.0.0" };
  await expect(loadSwitchfrog()).rejects.toMatchObject({ code: "incompatible" });
  delete page.Switchfrog;
  for (const options of [
    { src: "http://example.com" },
    {
      get nonce(): string {
        throw Error("private");
      },
    },
  ]) {
    const result = loadSwitchfrog(options);
    await expect(result).rejects.toBeInstanceOf(SwitchfrogLoadError);
    await expect(result).rejects.toMatchObject({
      code: "invalid_configuration",
      message: expect.stringMatching(/HTTPS script URL.*nonce as a string/),
    });
    await expect(result).rejects.not.toThrow("private");
  }
  expect(tags).toHaveLength(0);
});

it("keeps errors thrown by page accessors out of loader failures, including SDK-shaped errors", async () => {
  const untrusted = new SwitchfrogLoadError("incompatible");
  untrusted.message = "customer-provided private details";
  Object.assign(untrusted, { cause: "private source URL" });
  const result = loadSwitchfrog({
    get nonce(): string {
      throw untrusted;
    },
  });
  await expect(result).rejects.toBeInstanceOf(SwitchfrogLoadError);
  await expect(result).rejects.toMatchObject({ code: "invalid_configuration" });
  await expect(result).rejects.not.toBe(untrusted);
  await expect(result).rejects.not.toHaveProperty("cause");
  expect(tags).toHaveLength(0);
});

it.each([
  "Chrome/129.0",
  "Chrome/130.0 Edg/129.0",
  "Firefox/132.0",
  "Version/18.1 Safari/605.1.15",
  "iPhone; CPU iPhone OS 18_1 like Mac OS X) CriOS/150.0 Mobile Safari/604.1",
])("rejects a browser below the supported floor before downloading (%s)", async (userAgent) => {
  page.navigator.userAgent = userAgent;
  await expect(loadSwitchfrog()).rejects.toMatchObject({ code: "incompatible" });
  expect(tags).toHaveLength(0);
});
