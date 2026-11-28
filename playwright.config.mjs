import { defineConfig, devices } from "@playwright/test";

export default defineConfig({
  testDir: "./test/e2e",
  fullyParallel: false,
  reporter: [["list"], ["html", { open: "off" }]],
  use: {
    baseURL: "http://127.0.0.1:4173",
    trace: "on-first-retry",
    // Mobile emulation settings: viewport, touch, user agent.
    // These defaults apply to all projects unless overridden.
    viewport: { width: 1280, height: 800 },
    touch: false,
    colorScheme: "light",
  },
  webServer: {
    command: "node test/e2e/static-server.mjs",
    url: "http://127.0.0.1:4173",
    reuseExistingServer: true,
  },
  projects: [
    // Desktop projects
    { name: "chromium", use: { ...devices["Desktop Chrome"] } },
    { name: "firefox", use: { ...devices["Desktop Firefox"] } },

    // Mobile projects — use Playwright device descriptors
    // iPhone SE (320×568)
    {
      name: "iphone-se",
      use: { ...devices["iPhone SE"] },
    },
    // iPhone 13/14 (390×844)
    {
      name: "iphone-13",
      use: { ...devices["iPhone 13"] },
    },
    // iPhone 15 Pro Max (430×932)
    {
      name: "iphone-15-pro-max",
      use: { ...devices["iPhone 15 Pro Max"] },
    },
    // Pixel Android (360×640)
    {
      name: "pixel-2",
      use: { ...devices["Pixel 2"] },
    },
    // iPad (768×1024)
    {
      name: "ipad",
      use: { ...devices["iPad Pro 12.9\""] },
    },
  ],
});