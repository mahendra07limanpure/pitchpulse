import { defineConfig } from "@playwright/test";
const baseURL = "http://localhost:3010";
export default defineConfig({
  testDir: "./browser",
  outputDir: "../test-results",
  use: {
    baseURL,
    viewport: { width: 375, height: 812 },
    channel: process.platform === "win32" ? "msedge" : undefined,
  },
  webServer: [
    {
      command: "node apps/api/dist/server.js",
      cwd: process.cwd(),
      url: "http://localhost:4010/api/health",
      env: { PORT: "4010", CORS_ORIGINS: baseURL },
    },
    {
      command: "node node_modules/next/dist/bin/next start apps/web -p 3010",
      cwd: process.cwd(),
      url: baseURL,
      env: {
        WEB_ORIGIN: baseURL,
        INTERNAL_API_URL: "http://localhost:4010",
        NODE_ENV: "production",
      },
    },
  ],
});
