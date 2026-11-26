import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// In dev, the viewer runs on Vite while report data comes from the report
// server (`pnpm start`), so the data routes are proxied to it.
const reportServer = `http://127.0.0.1:${process.env.MR_REPORT_PORT ?? "4380"}`;

export default defineConfig({
  plugins: [react(), tailwindcss()],
  // Built straight into the skill folder, which is what skills.sh installs.
  build: { outDir: "../../skills/mr-report/runtime/web", emptyOutDir: true },
  server: {
    port: 3003,
    // changeOrigin: the report server only accepts its own loopback Host.
    proxy: {
      "/api": { target: reportServer, changeOrigin: true },
      "/reports": { target: reportServer, changeOrigin: true },
    },
  },
});
