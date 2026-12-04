import oracles from "@tanstack/eslint-plugin-oracles";
import tsParser from "@typescript-eslint/parser";

export default [
  { files: ["**/*.ts", "**/*.tsx"], languageOptions: { parser: tsParser } },
  // Solid's own visibility-oracle tests predate @tanstack/oracles and match the preset's `*oracle*` glob.
  { ...oracles.configs.recommended, files: ["**/*.oracle.ts"] },
  oracles.configs.production
];
