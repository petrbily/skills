import globals from "globals";
import { reactConfig } from "@skills/config/eslint/react";

export default [
  // Synthetic sample snapshot: its files/ tree holds "changed source files" that
  // are data for the viewer, not code of this package.
  { ignores: ["fixtures/**"] },
  ...reactConfig,
  {
    files: ["server/**/*.ts"],
    languageOptions: { globals: globals.node },
  },
];
