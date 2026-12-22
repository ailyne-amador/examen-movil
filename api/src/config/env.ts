import "dotenv/config";

export interface RuntimeEnvironment {
  databaseUrl: string;
  databaseUrlTest: string;
  jwtSecret: string;
  geoapifyApiKey: string;
  port: number;
}

function required(source: NodeJS.ProcessEnv, key: string): string {
  const value = source[key]?.trim();
  if (!value) {
    throw new Error(`Falta la variable de entorno ${key}.`);
  }
  return value;
}

function databaseName(value: string, key: string): string {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new Error(`${key} debe ser una URL válida de PostgreSQL.`);
  }

  if (
    (url.protocol !== "postgres:" && url.protocol !== "postgresql:") ||
    url.pathname.length < 2
  ) {
    throw new Error(`${key} debe incluir una base de datos PostgreSQL.`);
  }

  return url.pathname.slice(1);
}

export function loadEnvironment(
  source: NodeJS.ProcessEnv = process.env,
): RuntimeEnvironment {
  const configuredDatabaseUrl = required(source, "DATABASE_URL");
  const databaseUrlTest = required(source, "DATABASE_URL_TEST");
  databaseName(configuredDatabaseUrl, "DATABASE_URL");

  if (!databaseName(databaseUrlTest, "DATABASE_URL_TEST").endsWith("_test")) {
    throw new Error("DATABASE_URL_TEST debe apuntar a una base cuyo nombre termine en _test.");
  }

  const jwtSecret = required(source, "JWT_SECRET");
  if (Buffer.byteLength(jwtSecret, "utf8") < 32) {
    throw new Error("JWT_SECRET debe tener al menos 32 bytes.");
  }

  const geoapifyApiKey = required(source, "GEOAPIFY_API_KEY");
  const port = Number(source.PORT?.trim() || "3000");
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error("PORT debe ser un entero entre 1 y 65535.");
  }

  return {
    databaseUrl:
      source.NODE_ENV === "test" ? databaseUrlTest : configuredDatabaseUrl,
    databaseUrlTest,
    jwtSecret,
    geoapifyApiKey,
    port,
  };
}

export const env = loadEnvironment();
