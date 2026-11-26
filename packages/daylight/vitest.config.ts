import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [react()],
  test: {
    // The sun and time-zone maths run in plain Node; component tests opt into
    // jsdom with a `@vitest-environment jsdom` comment at the top of the file.
    globals: true,
    setupFiles: ["./src/test-setup.ts"],
    include: ["src/**/*.test.{ts,tsx}"],
  },
});
