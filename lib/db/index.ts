import { neon } from "@neondatabase/serverless";
import {
  drizzle as drizzleNeon,
  type NeonHttpDatabase,
} from "drizzle-orm/neon-http";
import type { PgliteDatabase } from "drizzle-orm/pglite";
import { sql } from "drizzle-orm";
import * as schema from "./schema";
import {
  resolveMigrationPostgresUrl,
  resolveRuntimePostgresUrl,
} from "./env";
import { SCHEMA_BOOTSTRAP_STATEMENTS } from "./migrations";
import { seedDemoDataIfNeeded } from "./seed";

export type AppDatabase =
  | NeonHttpDatabase<typeof schema>
  | PgliteDatabase<typeof schema>;

interface GlobalDbCache {
  db: AppDatabase | null;
  initPromise: Promise<AppDatabase> | null;
  mode: "neon" | "pglite" | null;
}

const globalForDb = globalThis as unknown as {
  __wattwiseDb?: GlobalDbCache;
};

const cache: GlobalDbCache =
  globalForDb.__wattwiseDb ??
  (globalForDb.__wattwiseDb = {
    db: null,
    initPromise: null,
    mode: null,
  });

function isIgnoredIdempotentDdlError(err: unknown): boolean {
  const code =
    typeof err === "object" && err !== null && "code" in err
      ? String((err as { code?: unknown }).code)
      : "";
  // 42P07 = duplicate_table, 42701 = duplicate_column, 42710 = duplicate_object,
  // 23505 on pg_type_typname_nsp_index = concurrent CREATE TABLE IF NOT EXISTS race
  return (
    code === "42P07" ||
    code === "42701" ||
    code === "42710" ||
    code === "23505"
  );
}

async function createAndBootstrapDb(): Promise<AppDatabase> {
  const { url: runtimeUrl } = resolveRuntimePostgresUrl();
  const { url: migrationUrl } = resolveMigrationPostgresUrl();

  // 1. Production / Neon PostgreSQL path (whenever any Postgres env var is set)
  if (runtimeUrl) {
    const ddlUrl = migrationUrl || runtimeUrl;
    const migrationClient = neon(ddlUrl);
    const migrationDb = drizzleNeon(migrationClient, { schema });

    for (const stmt of SCHEMA_BOOTSTRAP_STATEMENTS) {
      try {
        await migrationDb.execute(sql.raw(stmt));
      } catch (err) {
        if (!isIgnoredIdempotentDdlError(err)) {
          throw err;
        }
      }
    }

    const runtimeClient = neon(runtimeUrl);
    const db = drizzleNeon(runtimeClient, { schema });

    await seedDemoDataIfNeeded(db);
    cache.mode = "neon";
    return db;
  }

  // 2. Strictly block local filesystem / PGlite fallback on Vercel or production builds
  const isProductionOrVercel =
    Boolean(process.env.VERCEL) || process.env.NODE_ENV === "production";

  if (isProductionOrVercel) {
    throw new Error(
      "PostgreSQL connection string not found in production. Set one of DATABASE_URL, POSTGRES_URL, STORAGE_DATABASE_URL, or STORAGE_POSTGRES_URL in Vercel Environment Variables."
    );
  }

  // 3. Local development ONLY: dynamically load PGlite so production bundles never touch disk or .data
  const pathMod = await import("node:path");
  const fsMod = await import("node:fs");
  const { PGlite } = await import("@electric-sql/pglite");
  const { drizzle: drizzlePglite } = await import("drizzle-orm/pglite");

  const dataDir = pathMod.default.join(process.cwd(), ".data", "wattwise-pg");
  fsMod.default.mkdirSync(dataDir, { recursive: true });
  const pgClient = new PGlite(dataDir);
  await pgClient.waitReady;

  for (const stmt of SCHEMA_BOOTSTRAP_STATEMENTS) {
    await pgClient.exec(stmt);
  }

  const db = drizzlePglite(pgClient, { schema });
  await seedDemoDataIfNeeded(db);
  cache.mode = "pglite";
  return db;
}

export async function getDb(): Promise<AppDatabase> {
  if (cache.db) return cache.db;
  if (!cache.initPromise) {
    cache.initPromise = createAndBootstrapDb().catch((err) => {
      cache.initPromise = null;
      throw err;
    });
  }
  cache.db = await cache.initPromise;
  return cache.db;
}

export function getDbMode(): "neon" | "pglite" {
  return resolveRuntimePostgresUrl().url ? "neon" : "pglite";
}
