import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // アプリ（Expo）は mobile/ の設定で確かめる
    "mobile/**",
    // AWSへ置く道具（SST・OpenNext）が作るもの
    ".sst/**",
    ".open-next/**",
    "sst.config.ts",
  ]),
]);

export default eslintConfig;
