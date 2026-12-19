import webpush from "web-push";
import { config as loadEnv } from "dotenv";
import { defineConfig, devices } from "@playwright/test";
import { testDatabaseUrl } from "./scripts/test-db";

// Real process env wins over these files (dotenv never overrides existing vars).
loadEnv({ path: [".env.local", ".env"], quiet: true });

const PORT = 3101;
const BASE_URL = `http://localhost:${PORT}`;

const testVapid = webpush.generateVAPIDKeys();

export default defineConfig({
  testDir: "tests/e2e",
  globalSetup: "./tests/e2e/global-setup.ts",
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  reporter: [["list"]],
  use: { baseURL: BASE_URL, channel: "chrome", trace: "retain-on-failure" },
  projects: [{ name: "chrome", use: { ...devices["Desktop Chrome"], channel: "chrome" } }],
  webServer: {
    // Reset first so the server (and its pool) only ever sees the fresh test database.
    command: `npm run test:db:reset && npx next dev -p ${PORT}`,
    url: `${BASE_URL}/login`,
    reuseExistingServer: false,
    timeout: 180_000,
    env: {
      DB_DSN: testDatabaseUrl().url,
      BETTER_AUTH_URL: BASE_URL,
      NEXT_DIST_DIR: ".next-e2e",
      GEOCODER: "fake",
      // push on, with a throwaway key pair (the test database is fresh each run)
      VAPID_PUBLIC_KEY: testVapid.publicKey,
      VAPID_PRIVATE_KEY: testVapid.privateKey,
      VAPID_SUBJECT: "https://example.com",
      // the fixtures use canonical headers: ignore any local config/import-columns.json
      IMPORT_COLUMNS_PATH: "tests/fixtures/import-columns.canonical.json",
      S3_BUCKET: "greek-uploads-test",
      // the suite signs the same few addresses in constantly
      SIGNIN_LIMIT_EMAIL: "1000",
      SIGNIN_LIMIT_IP: "1000",
      // a local .env may enable a bot check; the suite cannot pass one
      TURNSTILE_SECRET_KEY: "",
      RECAPTCHA_SECRET_KEY: "",
    },
  },
});
