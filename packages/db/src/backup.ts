import {
  createCipheriv,
  createDecipheriv,
  randomBytes,
  scryptSync,
} from "node:crypto";
import { gzipSync, gunzipSync } from "node:zlib";
import { readFile, stat } from "node:fs/promises";
import { join } from "node:path";
import { sql } from "drizzle-orm";
import type { createDatabase } from "./index.js";
type Database = ReturnType<typeof createDatabase>["db"];
// Parent tables precede dependent rows. Login sessions are intentionally excluded.
const tables = [
  "users",
  "organizations",
  "roles",
  "organization_members",
  "member_profiles",
  "role_permissions",
  "organization_features",
  "user_preferences",
  "audit_logs",
  "parties",
  "catalog_items",
  "organization_document_settings",
  "payment_records",
  "document_sequences",
  "documents",
  "document_items",
  "workflow_definitions",
  "workflow_versions",
  "workflow_instances",
  "approval_actions",
  "document_links",
  "payment_allocations",
  "private_files",
  "private_file_contents",
  "member_signatures",
  "document_signatures",
  "stock_movements",
  "approval_notifications",
  "recovery_requests",
  "attendance_shifts",
  "payroll_periods",
  "work_events",
  "warehouses",
] as const;
type Dump = Record<string, Record<string, unknown>[]>;
// POMBACK1 materializes JSON in memory. Reserve space before fetching rows.
const defaultLimit = 128 * 1024 * 1024;
export function archiveLimit(limit = defaultLimit) {
  if (limit <= 0) throw new Error("Invalid backup size limit");
  checkSize(limit, 512 * 1024 * 1024);
  return limit + 1024 * 1024;
}
function checkSize(size: number, limit: number) {
  if (!Number.isSafeInteger(size) || size < 0 || size > limit)
    throw new Error("Backup size limit exceeded");
}
const magic = Buffer.from("POMBACK1");
function secret(passphrase: string, salt: Buffer) {
  if (passphrase.length < 16)
    throw new Error(
      "A backup passphrase of at least 16 characters is required",
    );
  return scryptSync(passphrase, salt, 32);
}
export async function schemaTables(tx: Pick<Database, "execute">) {
  const result = await tx.execute(
    sql`select table_name from information_schema.tables where table_schema='public' and table_type='BASE TABLE' order by table_name`,
  );
  if (
    JSON.stringify(result.rows.map((r) => r.table_name)) !==
    JSON.stringify([...tables, "sessions"].sort())
  )
    throw new Error("Unexpected schema; use the matching application version");
}
export async function makeBackup(
  db: Database,
  legacyRoot: string,
  passphrase: string,
  backupLimit = defaultLimit,
) {
  archiveLimit(backupLimit);
  let remaining =
    backupLimit -
    Buffer.byteLength(
      JSON.stringify(Object.fromEntries(tables.map((t) => [t, []]))),
    );
  const reserve = (size: number) => {
    checkSize(size, remaining);
    remaining -= size;
  };
  const dump: Dump = {};
  await db.transaction(
    async (tx) => {
      await schemaTables(tx);
      for (const name of tables) {
        // Keep numeric columns as strings in JSON to preserve exact PostgreSQL decimal precision.
        const numeric = (
          await tx.execute(
            sql`select column_name from information_schema.columns where table_schema='public' and table_name=${name} and data_type='numeric'`,
          )
        ).rows;
        const pairs = numeric.map(
          (c) =>
            sql`${String(c.column_name)}::text,t.${sql.identifier(String(c.column_name))}::text`,
        );
        const row = pairs.length
          ? sql`to_jsonb(t) || jsonb_build_object(${sql.join(pairs, sql`,`)})`
          : sql`to_jsonb(t)`;
        const size = await tx.execute(
          sql`select coalesce(sum(octet_length((${row})::text)+1),0)::text as bytes from ${sql.identifier(name)} t`,
        );
        reserve(Number(size.rows[0].bytes));
        const result = await tx.execute(
          sql`select (${row})::text as row from ${sql.identifier(name)} t`,
        );
        dump[name] = result.rows.map(
          (r) => JSON.parse(String(r.row)) as Record<string, unknown>,
        );
      }
      const present = new Set(
        dump.private_file_contents.map((r) => r.storage_key),
      );
      for (const row of dump.private_files) {
        if (present.has(row.storage_key)) continue;
        const key = String(row.storage_key);
        if (!/^[0-9a-f-]{36}$/i.test(key))
          throw new Error("Invalid legacy file key");
        const path = join(legacyRoot, key);
        const info = await stat(path);
        if (!info.isFile() || info.size !== row.size)
          throw new Error("Legacy file size mismatch");
        reserve(2 * info.size + 128);
        const bytes = await readFile(path);
        if (bytes.length !== row.size)
          throw new Error("Legacy file size mismatch");
        dump.private_file_contents.push({
          storage_key: key,
          bytes: "\\x" + bytes.toString("hex"),
        });
      }
    },
    { isolationLevel: "repeatable read", accessMode: "read only" },
  );
  const json = JSON.stringify(dump);
  checkSize(Buffer.byteLength(json), backupLimit);
  const salt = randomBytes(16),
    iv = randomBytes(12),
    cipher = createCipheriv("aes-256-gcm", secret(passphrase, salt), iv);
  const bytes = Buffer.concat([cipher.update(gzipSync(json)), cipher.final()]);
  return Buffer.concat([magic, salt, iv, cipher.getAuthTag(), bytes]);
}
export async function restoreBackup(
  db: Database,
  archive: Buffer,
  passphrase: string,
  backupLimit = defaultLimit,
) {
  checkSize(archive.length, archiveLimit(backupLimit));
  if (!archive.subarray(0, 8).equals(magic))
    throw new Error("Unknown backup format");
  const decipher = createDecipheriv(
    "aes-256-gcm",
    secret(passphrase, archive.subarray(8, 24)),
    archive.subarray(24, 36),
  );
  decipher.setAuthTag(archive.subarray(36, 52));
  const dump = JSON.parse(
    gunzipSync(
      Buffer.concat([decipher.update(archive.subarray(52)), decipher.final()]),
      { maxOutputLength: backupLimit },
    ).toString(),
  ) as Dump;
  if (!("work_events" in dump) && !("warehouses" in dump)) {
    dump.work_events = [];
    dump.warehouses = [];
  }
  if (!("attendance_shifts" in dump) && !("payroll_periods" in dump)) {
    dump.attendance_shifts = [];
    dump.payroll_periods = [];
  }
  if (
    Object.keys(dump).length !== tables.length ||
    tables.some((name) => !Array.isArray(dump[name]))
  )
    throw new Error("Invalid archive");
  await db.transaction(async (tx) => {
    await schemaTables(tx);
    await tx.execute(
      sql`lock table ${sql.join(
        [...tables, "sessions"].map((t) => sql.identifier(t)),
        sql`,`,
      )} in access exclusive mode`,
    );
    for (const name of [...tables, "sessions"]) {
      if (
        (await tx.execute(sql`select 1 from ${sql.identifier(name)} limit 1`))
          .rows.length
      )
        throw new Error("Restore requires an empty migrated database");
    }
    for (const name of tables) {
      if (!dump[name].length) continue;
      const table = sql.identifier(name);
      await tx.execute(
        sql`insert into ${table} select * from jsonb_populate_recordset(null::${table},${JSON.stringify(dump[name])}::jsonb)`,
      );
    }
  });
}
