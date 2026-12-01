import { defineConfig } from "@playwright/test";

import { API_PORT, APP_PORT, APP_URL } from "./fixture/statements.ts";

export default defineConfig({
  testDir: "tests",
  use: {
    baseURL: APP_URL,
    channel: "chrome",
  },
  webServer: [
    { command: "tsx fixture/api.ts", port: API_PORT, reuseExistingServer: false },
    { command: "vite", port: APP_PORT, reuseExistingServer: false },
  ],
});
