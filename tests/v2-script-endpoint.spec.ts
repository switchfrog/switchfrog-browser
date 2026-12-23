import { afterEach, expect, it, vi } from "vitest";
import { normalizeScriptUrl, normalizeApiUrl } from "../src/v2-script-endpoint";

afterEach(() => {
  vi.unstubAllGlobals();
});

it("resolves root-relative sources against the page origin, including the exact filename and query", () => {
  vi.stubGlobal("window", { location: { origin: "https://shop.example" } });
  expect(normalizeScriptUrl("/static/renamed.js?v=1")).toBe(
    "https://shop.example/static/renamed.js?v=1",
  );
  expect(normalizeApiUrl("/proxy/")).toBe("https://shop.example/proxy");
  expect(normalizeApiUrl("/")).toBe("https://shop.example");
});
it.each([
  "//foreign.test/a",
  "relative/file",
  "https://u:p@bad.test/file",
  "http://non-loopback.test/file",
  "javascript:alert(1)",
  "https://bad.test\\@evil.test/path",
])("rejects unsafe routings %s", (value) => {
  expect(normalizeScriptUrl(value)).toBeNull();
  expect(normalizeApiUrl(value)).toBeNull();
});
