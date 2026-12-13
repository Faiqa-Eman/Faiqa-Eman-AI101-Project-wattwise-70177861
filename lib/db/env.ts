/**
 * Resolves PostgreSQL connection strings across standard Neon and Vercel Storage
 * environment variable naming conventions (including custom STORAGE_ prefixes).
 */

const RUNTIME_ENV_KEYS = [
  "DATABASE_URL",
  "POSTGRES_URL",
  "STORAGE_DATABASE_URL",
  "STORAGE_POSTGRES_URL",
  "POSTGRES_URL_NON_POOLING",
  "STORAGE_POSTGRES_URL_NON_POOLING",
] as const;

const MIGRATION_ENV_KEYS = [
  "POSTGRES_URL_NON_POOLING",
  "STORAGE_POSTGRES_URL_NON_POOLING",
  "DATABASE_URL_UNPOOLED",
  "STORAGE_DATABASE_URL_UNPOOLED",
  "DATABASE_URL",
  "POSTGRES_URL",
  "STORAGE_DATABASE_URL",
  "STORAGE_POSTGRES_URL",
] as const;

function isValidPostgresUri(value: string | undefined): value is string {
  if (!value) return false;
  const trimmed = value.trim();
  return (
    trimmed.startsWith("postgres://") || trimmed.startsWith("postgresql://")
  );
}

/** First available runtime PostgreSQL connection URL (pooled preferred). */
export function resolveRuntimePostgresUrl(): {
  url: string | null;
  sourceEnv: string | null;
} {
  for (const key of RUNTIME_ENV_KEYS) {
    const val = process.env[key];
    if (isValidPostgresUri(val)) {
      return { url: val.trim(), sourceEnv: key };
    }
  }
  return { url: null, sourceEnv: null };
}

/** Non-pooling connection URL preferred for DDL schema migrations, falling back to runtime URL. */
export function resolveMigrationPostgresUrl(): {
  url: string | null;
  sourceEnv: string | null;
} {
  for (const key of MIGRATION_ENV_KEYS) {
    const val = process.env[key];
    if (isValidPostgresUri(val)) {
      return { url: val.trim(), sourceEnv: key };
    }
  }
  return { url: null, sourceEnv: null };
}
