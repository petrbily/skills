import js from "@eslint/js";
import eslintConfigPrettier from "eslint-config-prettier";
import tseslint from "typescript-eslint";

/**
 * Shared base config for every package in the monorepo.
 *
 * Type-aware linting is enabled via `projectService`, which is why the
 * repository pins TypeScript to the 6.0.x line: typescript-eslint 8.x
 * declares `typescript: ">=4.8.4 <6.1.0"`.
 *
 * @type {import("eslint").Linter.Config[]}
 */
export const baseConfig = [
  {
    ignores: [
      "**/dist/**",
      "**/.next/**",
      "**/.turbo/**",
      "**/coverage/**",
      "**/storybook-static/**",
      "**/node_modules/**",
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommendedTypeChecked,
  {
    languageOptions: {
      parserOptions: {
        projectService: true,
        tsconfigRootDir: process.cwd(),
      },
    },
    rules: {
      "@typescript-eslint/no-unused-vars": [
        "error",
        { argsIgnorePattern: "^_", varsIgnorePattern: "^_" },
      ],
      "@typescript-eslint/consistent-type-imports": [
        "error",
        { prefer: "type-imports", fixStyle: "inline-type-imports" },
      ],
    },
  },
  {
    // Config and build files are not part of any tsconfig project.
    files: ["**/*.config.{js,mjs,ts}", "**/*.setup.{js,mjs,ts}"],
    ...tseslint.configs.disableTypeChecked,
  },
  eslintConfigPrettier,
];

export default baseConfig;
