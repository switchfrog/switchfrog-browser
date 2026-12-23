import { minify } from "terser";
import { defineConfig } from "tsdown";

export default defineConfig({
  entry: { index: "src/v2-loader.ts" },
  format: ["esm"],
  outExtensions: () => ({ js: ".js" }),
  target: "es2017",
  platform: "browser",
  minify: true,
  dts: { tsc: { eager: true } },
  plugins: [
    {
      name: "loader",
      generateBundle: {
        order: "post",
        async handler(_options, bundle) {
          const loader = bundle["index.js"];
          if (loader?.type !== "chunk") throw new Error("Missing browser loader");
          const { code } = await minify(loader.code, {
            ecma: 2017,
            module: true,
            compress: { passes: 3 },
            mangle: true,
            format: { ascii_only: true },
          });
          if (!code) throw new Error("Empty browser loader");
          loader.code = code + "\n";
          this.emitFile({
            type: "asset",
            fileName: "hosted.d.ts",
            source: `declare global {
  interface Window {
    Switchfrog?: import("./index.js").Switchfrog;
  }
}
export {};
`,
          });
        },
      },
    },
  ],
});
