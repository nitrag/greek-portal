import { afterEach, describe, expect, it, vi } from "vitest";
import { getDatabaseUrl } from "@/db/url";

describe("getDatabaseUrl", () => {
  afterEach(() => vi.unstubAllEnvs());
  const local = () => {
    vi.stubEnv("POSTGRES_USER", "u");
    vi.stubEnv("POSTGRES_PASSWORD", "p@ss");
    vi.stubEnv("POSTGRES_DB", "app");
    vi.stubEnv("POSTGRES_PORT", "4455");
  };

  it("prefers DB_DSN", () => {
    local();
    vi.stubEnv("DB_DSN", "postgres://remote.example/db");
    expect(getDatabaseUrl()).toBe("postgres://remote.example/db");
  });

  it("falls back to POSTGRES_* in development", () => {
    local();
    vi.stubEnv("DB_DSN", "");
    vi.stubEnv("NODE_ENV", "development");
    expect(getDatabaseUrl()).toBe("postgres://u:p%40ss@localhost:4455/app");
  });

  it("requires DB_DSN in production", () => {
    local();
    vi.stubEnv("DB_DSN", "");
    vi.stubEnv("NODE_ENV", "production");
    expect(() => getDatabaseUrl()).toThrow(/DB_DSN/);
  });
});
