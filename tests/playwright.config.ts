import { defineConfig } from "@playwright/test";
const dev = process.env.CENTRE_DEV === "1";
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
      command: dev
        ? "node --import tsx apps/api/src/server.ts"
        : "node apps/api/dist/server.js",
      cwd: process.cwd(),
      url: "http://localhost:4010/api/health",
      env: { PORT: "4010", CORS_ORIGINS: baseURL },
    },
    {
      command: dev
        ? "node node_modules/next/dist/bin/next dev apps/web -p 3010"
        : "node node_modules/next/dist/bin/next start apps/web -p 3010",
      cwd: process.cwd(),
      url: baseURL,
      env: {
        WEB_ORIGIN: baseURL,
        INTERNAL_API_URL: "http://localhost:4010",
        NODE_ENV: dev ? "development" : "production",
      },
    },
  ],
});
