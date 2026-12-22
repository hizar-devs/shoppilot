import { defineConfig } from "@playwright/test";

// Runs against a real stack: Next.js (E2E_BASE_URL) proxying to Flask + a real database.
export default defineConfig({
  testDir: "./e2e",
  timeout: 60_000,
  workers: 1,
  use: { baseURL: process.env.E2E_BASE_URL ?? "http://localhost:3100", channel: process.env.E2E_CHANNEL || undefined, trace: "retain-on-failure" },
});
