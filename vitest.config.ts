import { defineConfig } from "vitest/config";

const BROWSER = "test/**/*-browser.test.ts";

export default defineConfig({
  test: {
    globalSetup: ["./test/build-once.ts"],
    testTimeout: 30000,
    projects: [
      { extends: true, test: { name: "unit", include: ["test/**/*.test.ts"], exclude: [BROWSER] } },
      { extends: true, test: { name: "browser", include: [BROWSER] } },
    ],
  },
});
