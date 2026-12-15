import { createDatabase, databaseReady } from "./index.js";
const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL is required.");
const connection = createDatabase(url);
try {
  const ready = await databaseReady(connection.db);
  console.log(JSON.stringify({ ready }));
  if (!ready) process.exitCode = 1;
} catch {
  console.error("Database check failed. Connection details were not logged.");
  process.exitCode = 1;
} finally {
  await connection.close();
}
