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
    { name: "webkit", use: { ...devices["Desktop Safari"] } },
    { name: "iphone-se", use: { ...devices["iPhone SE"] } },
    { name: "iphone-13", use: { ...devices["iPhone 13"] } },
    { name: "iphone-15-pro-max", use: { ...devices["iPhone 15 Pro Max"] } },
    { name: "pixel-2", use: { ...devices["Pixel 2"] } },
    { name: "ipad", use: { ...devices["iPad Pro 11"] } },
  ],
});