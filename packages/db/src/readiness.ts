import { fileURLToPath } from "node:url";
import { sql } from "drizzle-orm";
import { readMigrationFiles } from "drizzle-orm/migrator";
import { schemaTables } from "./backup.js";
import type { createDatabase } from "./index.js";

let expected: ReturnType<typeof readMigrationFiles> | undefined;
export async function databaseReady(
  db: ReturnType<typeof createDatabase>["db"],
) {
  expected ??= readMigrationFiles({
    migrationsFolder: fileURLToPath(new URL("../migrations", import.meta.url)),
  });
  const { rows } = await db.execute(
    sql`select created_at::text as stamp, hash from drizzle.__drizzle_migrations order by created_at`,
  );
  if (
    !expected.length ||
    rows.length !== expected.length ||
    !expected.every(
      (m, i) =>
        rows[i].stamp === String(m.folderMillis) && rows[i].hash === m.hash,
    )
  )
    return false;
  await schemaTables(db);
  return true;
}
