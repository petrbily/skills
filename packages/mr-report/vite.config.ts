import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// In dev, the viewer runs on Vite while report data comes from the report
// server (`pnpm start`), so the data routes are proxied to it.
const reportServer = `http://127.0.0.1:${process.env.MR_REPORT_PORT ?? "4380"}`;

// skills.sh packs drop any file of 2 MB or more, and Monaco alone is ~3 MB,
// so its modules are split into one chunk per source area. The syntax
// grammars (vs/languages/definitions) keep their own lazy chunks.
const MONACO_AREA =
  /monaco-editor\/esm\/vs\/(base|platform|editor\/(?:common|browser|contrib|standalone))\//;
const MONACO_GRAMMAR =
  /monaco-editor\/esm\/vs\/(?:languages\/definitions|basic-languages)\//;

function monacoChunk(id: string): string | null {
  if (!id.includes("/monaco-editor/") || MONACO_GRAMMAR.test(id)) return null;
  const area = MONACO_AREA.exec(id)?.[1];
  return `monaco-${area ? area.replace("/", "-") : "rest"}`;
}

export default defineConfig({
  plugins: [react(), tailwindcss()],
  build: {
    // Built straight into the skill folder, which is what skills.sh installs.
    outDir: "../../skills/mr-report/runtime/web",
    emptyOutDir: true,
    rolldownOptions: {
      output: { codeSplitting: { groups: [{ name: monacoChunk }] } },
    },
  },
  server: {
    port: 3003,
    // changeOrigin: the report server only accepts its own loopback Host.
    proxy: {
      "/api": { target: reportServer, changeOrigin: true },
      "/reports": { target: reportServer, changeOrigin: true },
    },
  },
});
