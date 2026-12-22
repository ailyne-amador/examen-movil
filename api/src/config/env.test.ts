import { loadEnvironment } from "./env.js";

const validEnvironment = (): NodeJS.ProcessEnv => ({
  DATABASE_URL: "postgresql://user:password@127.0.0.1:5432/events_dev",
  DATABASE_URL_TEST: "postgresql://user:password@127.0.0.1:5432/events_dev_test?schema=public",
  JWT_SECRET: "x".repeat(32),
  GEOAPIFY_API_KEY: "test-key",
  NODE_ENV: "test",
});

describe("loadEnvironment", () => {
  it("uses the test URL when running tests", () => {
    const config = loadEnvironment(validEnvironment());

    expect(config.databaseUrl).toBe(config.databaseUrlTest);
  });

  it("rejects missing required environment values", () => {
    const source = validEnvironment();
    delete source.GEOAPIFY_API_KEY;

    expect(() => loadEnvironment(source)).toThrow(/GEOAPIFY_API_KEY/);
  });

  it("rejects a test URL whose database name does not end in _test", () => {
    const source = validEnvironment();
    source.DATABASE_URL_TEST =
      "postgresql://user:password@127.0.0.1:5432/events_dev?schema=public";

    expect(() => loadEnvironment(source)).toThrow(/termine en _test/);
  });
});
