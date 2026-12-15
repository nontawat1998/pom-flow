import { readFile, open, unlink, stat } from "node:fs/promises";
import { resolve } from "node:path";
import { createDatabase } from "./index.js";
import { archiveLimit, makeBackup, restoreBackup } from "./backup.js";
const [mode, path] = process.argv.slice(2),
  passphrase = process.env.POM_BACKUP_PASSPHRASE ?? "";
const limit =
  process.env.POM_BACKUP_LIMIT_MIB === undefined
    ? undefined
    : Number(process.env.POM_BACKUP_LIMIT_MIB) * 1024 * 1024;
if (
  limit !== undefined &&
  (!Number.isInteger(limit / (1024 * 1024)) || limit <= 0)
)
  throw new Error("Expected a positive whole MiB limit");
const url =
  mode === "restore"
    ? process.env.POM_RESTORE_DATABASE_URL
    : process.env.DIRECT_DATABASE_URL;
if (!url || !path || !["backup", "restore"].includes(mode))
  throw new Error(
    "Supply backup|restore and archive path; configure database and passphrase first",
  );
const connection = createDatabase(url);
try {
  if (mode === "backup") {
    const bytes = await makeBackup(
      connection.db,
      process.env.PRIVATE_UPLOAD_DIR ??
        resolve("..", "..", "apps", "api", ".data", "private-uploads"),
      passphrase,
      limit,
    );
    const file = await open(path, "wx", 0o600);
    try {
      await file.writeFile(bytes);
      await file.sync();
    } catch (error) {
      await file.close();
      await unlink(path);
      throw error;
    } finally {
      await file.close();
    }
  } else {
    const info = await stat(path);
    if (!info.isFile() || info.size > archiveLimit(limit))
      throw new Error("Invalid archive size");
    await restoreBackup(connection.db, await readFile(path), passphrase, limit);
  }
  console.log(
    mode === "backup"
      ? "Encrypted backup completed"
      : "Restored to empty database",
  );
} catch {
  console.error(
    "Operation failed. Check database version, empty restore target, archive size and integrity, private files and passphrase.",
  );
  process.exitCode = 1;
} finally {
  await connection.close();
}
