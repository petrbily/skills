import { defineConfig } from "tsup";

// Bundles the report CLI (collect / ticket / assemble / open / serve) into one
// file that plain `node` can run. zod is bundled so the CLI has no runtime
// dependency on this package's node_modules layout.
export default defineConfig({
  entry: { cli: "server/cli.ts" },
  format: ["esm"],
  platform: "node",
  target: "node22",
  outDir: "../../skills/mr-report/runtime/server",
  outExtension: () => ({ js: ".mjs" }),
  noExternal: ["zod"],
  clean: true,
});
