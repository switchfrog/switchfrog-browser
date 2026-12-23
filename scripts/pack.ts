// Pack only the six files customers need, then exercise that archive outside this checkout.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  copyFileSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import source from "../package.json" with { type: "json" };

const root = resolve(import.meta.dirname, "..");
const manifestPath = join(root, "release-manifest.json");
const [argument, ...rest] = process.argv.slice(2);
// Plain npm pack invokes prepack without an output directory. Only the staged manifest ships.
if (!argument || rest.length || (argument.startsWith("-") && argument !== "--write")) {
  console.error(
    "Use pnpm pack:release <output-directory> to build and verify the browser package.",
  );
  process.exit(1);
}
const { name, version } = source;
assert.equal(name, "@switchfrog/browser");
assert.match(version, /^2\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/);
assert.deepEqual(source.repository, {
  type: "git",
  url: "git+https://github.com/switchfrog/switchfrog-browser.git",
});
assert.deepEqual(source.publishConfig, { access: "public", provenance: true });
assert.deepEqual(source.files, ["dist/index.js", "dist/index.d.ts", "dist/hosted.d.ts"]);
const paths = ["LICENSE", "README.md", ...source.files, "package.json"].sort();
const fields = [
  "name",
  "version",
  "description",
  "author",
  "license",
  "homepage",
  "keywords",
  "type",
  "sideEffects",
  "main",
  "types",
  "exports",
  "files",
  "publishConfig",
  "repository",
  "bugs",
] as const;
const published = Object.fromEntries(fields.map((key) => [key, source[key]]));
const json = (value: unknown) => JSON.stringify(value, null, 2) + "\n";
const npm = (cwd: string, ...args: string[]) =>
  execFileSync("npm", args, { cwd, encoding: "utf8" }).trim();

function testInstall(cwd: string, archive: string) {
  mkdirSync(cwd);
  writeFileSync(join(cwd, "package.json"), json({ private: true, type: "module" }));
  npm(cwd, "install", "--offline", "--ignore-scripts", "--no-audit", "--no-fund", archive);
  execFileSync(
    process.execPath,
    [
      "--input-type=module",
      "--eval",
      `
    import assert from "node:assert/strict";
    import { createRequire } from "node:module";
    import * as browser from "@switchfrog/browser";
    const require = createRequire(import.meta.url);
    assert.deepEqual(Object.keys(browser), ["SwitchfrogLoadError", "loadSwitchfrog"]);
    assert.equal(await browser.loadSwitchfrog(), null);
    assert.equal(require("@switchfrog/browser").loadSwitchfrog, browser.loadSwitchfrog);
    for (const id of ["@switchfrog/browser/hosted", "@switchfrog/browser/v1"]) {
      await assert.rejects(import(id), { code: "ERR_PACKAGE_PATH_NOT_EXPORTED" });
      assert.throws(() => require(id), { code: "ERR_PACKAGE_PATH_NOT_EXPORTED" });
    }
  `,
    ],
    { cwd, stdio: "inherit" },
  );
  writeFileSync(
    join(cwd, "install.mts"),
    `
    import { loadSwitchfrog, type Switchfrog } from "@switchfrog/browser";
    import type {} from "@switchfrog/browser/hosted";
    const hosted: Switchfrog | undefined = window.Switchfrog;
    const client: Switchfrog | null = await loadSwitchfrog({ src: "/sdk/v2.js", nonce: "demo" });
    client?.init("sf_pk_demo", { autoStart: false });
    void hosted;
  `,
  );
  execFileSync("tsc6", ["--strict", "--noEmit", "--module", "NodeNext", "install.mts"], {
    cwd,
    stdio: "inherit",
  });
}

// Both release archives and manifest updates must come from the current source.
execFileSync("pnpm", ["build"], { cwd: root, stdio: "inherit" });
const temporary = mkdtempSync(join(tmpdir(), "browser-pack-"));
try {
  const stage = join(temporary, "stage");
  mkdirSync(join(stage, "dist"), { recursive: true });
  for (const path of paths) {
    if (path === "package.json") writeFileSync(join(stage, path), json(published));
    else {
      const file = join(root, path);
      assert.ok(lstatSync(file).isFile(), "Only regular files can enter the archive");
      copyFileSync(file, join(stage, path));
    }
  }
  const [record] = JSON.parse(
    npm(stage, "pack", "--ignore-scripts", "--json", "--pack-destination", temporary),
  );
  const filename = `switchfrog-browser-${version}.tgz`;
  assert.equal(record.filename, filename);
  const archive = join(temporary, filename);
  const entries = execFileSync("tar", ["-tzf", archive], { encoding: "utf8" });
  assert.deepEqual(
    entries.trimEnd().split("\n").sort(),
    paths.map((path) => "package/" + path),
  );
  const files = Object.fromEntries(
    paths.map((path) => {
      const bytes = execFileSync("tar", ["-xOzf", archive, "package/" + path]);
      assert.deepEqual(bytes, readFileSync(join(stage, path)));
      return [path, createHash("sha256").update(bytes).digest("hex")];
    }),
  );
  const integrity = "sha512-" + createHash("sha512").update(readFileSync(archive)).digest("base64");
  assert.equal(record.integrity, integrity);
  const manifest = { name, version, files, integrity };
  if (argument !== "--write")
    assert.deepEqual(
      manifest,
      JSON.parse(readFileSync(manifestPath, "utf8")),
      "Run pnpm manifest:write after reviewing changed package bytes.",
    );
  testInstall(join(temporary, "consumer"), archive);
  if (argument === "--write") writeFileSync(manifestPath, json(manifest));
  else {
    mkdirSync(argument, { recursive: true });
    copyFileSync(archive, join(argument, filename));
    console.log(JSON.stringify({ filename: resolve(argument, filename), integrity }));
  }
} finally {
  rmSync(temporary, { recursive: true, force: true });
}
