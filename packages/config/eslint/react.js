import globals from "globals";
import reactHooks from "eslint-plugin-react-hooks";

import { baseConfig } from "./base.js";

/**
 * React rules.
 *
 * `eslint-plugin-react` is deliberately absent. Its 7.37.5 release — the
 * latest — still calls `context.getFilename()`, which ESLint 10 removed, so it
 * throws on load. Little is lost: its main contribution is prop-types
 * validation, which TypeScript already covers, and the automatic JSX runtime
 * makes its react-in-scope rules obsolete. The rules of hooks, which static
 * types cannot check, come from eslint-plugin-react-hooks below.
 *
 * Revisit if eslint-plugin-react ships ESLint 10 support.
 *
 * @type {import("eslint").Linter.Config[]}
 */
export const reactConfig = [
  ...baseConfig,
  // v7 also ships a legacy-shaped `configs["recommended-latest"]` whose
  // `plugins` is an array of strings; the flat-shaped one lives under
  // `configs.flat` and is the only variant ESLint 10 accepts.
  reactHooks.configs.flat["recommended-latest"],
  {
    languageOptions: {
      globals: { ...globals.browser, ...globals.serviceworker },
    },
  },
];

export default reactConfig;
