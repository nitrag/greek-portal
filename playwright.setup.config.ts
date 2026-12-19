import { config as loadEnv } from "dotenv";
import { defineConfig, devices } from "@playwright/test";
import { testDatabaseUrl } from "./scripts/test-db";

// First-run setup flow: needs an EMPTY (migrated, unseeded) database, so it runs in its own Playwright invocation
// after the main suite (`npm run test:e2e` chains them). Same port + test DB name as the main config: never run both at once.
loadEnv({ path: [".env.local", ".env"], quiet: true });

const PORT = 3101;
const BASE_URL = `http://localhost:${PORT}`;
export const SETUP_TOKEN = "e2e-setup-token";

export default defineConfig({
  testDir: "tests/e2e-setup",
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  reporter: [["list"]],
  use: { baseURL: BASE_URL, channel: "chrome", trace: "retain-on-failure" },
  projects: [{ name: "chrome-setup", use: { ...devices["Desktop Chrome"], channel: "chrome" } }],
  webServer: {
    command: `npm run test:db:reset -- --empty && npx next dev -p ${PORT}`,
    url: `${BASE_URL}/login`,
    reuseExistingServer: false,
    timeout: 180_000,
    env: {
      DB_DSN: testDatabaseUrl().url,
      BETTER_AUTH_URL: BASE_URL,
      NEXT_DIST_DIR: ".next-e2e",
      GEOCODER: "fake",
      S3_BUCKET: "greek-uploads-test",
      SETUP_TOKEN,
    },
  },
});
