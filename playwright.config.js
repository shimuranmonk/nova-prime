import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "./browser-tests",
  forbidOnly: Boolean(process.env.CI),
  workers: 2,
  use: {
    baseURL: "http://127.0.0.1:4178",
    browserName: "chromium",
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [
    { name: "phone", testIgnore: "**/training-sources.spec.js", use: { viewport: { width: 390, height: 844 } } },
    { name: "tablet", testIgnore: "**/live-completion.spec.js", use: { viewport: { width: 1280, height: 800 } } },
  ],
  webServer: {
    command: "node browser-tests/serve.mjs",
    url: "http://127.0.0.1:4178/index.html",
    reuseExistingServer: false,
  },
});
