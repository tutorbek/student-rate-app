import { defineConfig } from "@playwright/test";
export default defineConfig({
  testDir: "./tests/finance/browser",
  testMatch: "*.spec.js",
  fullyParallel: false,
  workers: 1,
  timeout: 30000,
  retries: 0,
  use: {
    baseURL: "http://127.0.0.1:5373",
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [
    { name: "desktop", use: { viewport: { width: 1280, height: 900 } } },
    {
      name: "mobile",
      use: {
        viewport: { width: 390, height: 844 },
        isMobile: true,
        hasTouch: true,
        colorScheme: "dark",
        reducedMotion: "reduce",
      },
    },
  ],
  webServer: [
    {
      command: "FINANCE_TEST_API_PORT=5301 node tests/finance/browser/server.mjs",
      url: "http://127.0.0.1:5301/health",
      reuseExistingServer: false,
    },
    {
      command: "API_PROXY_TARGET=http://127.0.0.1:5301 npx vite --host 127.0.0.1 --port 5373 --strictPort",
      url: "http://127.0.0.1:5373",
      reuseExistingServer: false,
    },
  ],
});
