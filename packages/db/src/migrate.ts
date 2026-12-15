import { migrate } from "drizzle-orm/neon-serverless/migrator";
import { fileURLToPath } from "node:url";
import { createDatabase } from "./index.js";
const url = process.env.DIRECT_DATABASE_URL;
if (!url)
  throw new Error(
    "DIRECT_DATABASE_URL is required. Set a development database before applying migrations.",
  );
const connection = createDatabase(url);
try {
  await migrate(connection.db, {
    migrationsFolder: fileURLToPath(new URL("../migrations", import.meta.url)),
  });
  console.log("Migrations applied.");
} catch {
  console.error("Migration failed. Connection details were not logged.");
  process.exitCode = 1;
} finally {
  await connection.close();
}
