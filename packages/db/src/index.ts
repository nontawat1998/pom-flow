import { Pool, neonConfig } from "@neondatabase/serverless";
import { drizzle } from "drizzle-orm/neon-serverless";
import ws from "ws";
export * from "./schema.js";
export { databaseReady } from "./readiness.js";
export function createDatabase(url: string) {
  if (!url) throw new Error("DATABASE_URL is required");
  neonConfig.webSocketConstructor = ws;
  const pool = new Pool({
    connectionString: url,
    max: 5,
    connectionTimeoutMillis: 10000,
    idleTimeoutMillis: 30000,
  });
  return { db: drizzle(pool), close: () => pool.end() };
}
