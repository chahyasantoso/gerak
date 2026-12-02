import { defineConfig } from "vitest/config";

const BROWSER = "test/**/*-browser.test.ts";
const MEASURE = "test/measure/**/*.test.ts";

export default defineConfig({
  test: {
    globalSetup: ["./test/build-once.ts"],
    testTimeout: 30000,
    projects: [
      {
        extends: true,
        test: { name: "unit", include: ["test/**/*.test.ts"], exclude: [BROWSER, MEASURE] },
      },
      { extends: true, test: { name: "browser", include: [BROWSER], exclude: [MEASURE] } },
      { extends: true, test: { name: "measure", include: [MEASURE] } },
    ],
  },
});
