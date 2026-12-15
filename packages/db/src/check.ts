import { sql } from "drizzle-orm";
import { createDatabase } from "./index.js";
const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL is required.");
const connection = createDatabase(url);
try {
  const result = await connection.db.execute(
    sql`select 1 as reachable, to_regclass('public.sessions') is not null as sessions_ready, to_regclass('public.organization_members') is not null as membership_ready`,
  );
  console.log(JSON.stringify(result.rows[0]));
} catch {
  console.error("Database check failed. Connection details were not logged.");
  process.exitCode = 1;
} finally {
  await connection.close();
}
