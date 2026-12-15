import PDFDocument from "pdfkit";
import { and, eq, isNull, sql, inArray } from "drizzle-orm";
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import {
  privateFiles,
  privateFileContents,
  memberSignatures,
  memberProfiles,
  documents,
  roles,
  members,
} from "@pom/db";
import { canManageMembers } from "@pom/shared";
import type { Database } from "../../infrastructure/database.js";
import {
  authorizeTx,
  authorizeManagerTx,
  type Actor,
} from "../auth/auth.guards.js";
import { ApiError } from "../auth/auth.service.js";
import { audit } from "./business.audit.js";
export function fileRepository(
  db: Database,
  root: string,
  signaturesEnabled: boolean,
  namesEnabled: boolean,
) {
  const filePath = (key: string) => {
    if (!/^[0-9a-f-]{36}$/i.test(key)) throw new ApiError(400, "INVALID_FILE");
    return join(root, key);
  };
  async function readAsset(key: string) {
    const [stored] = await db
      .select({
        data: sql<string>`encode(${privateFileContents.bytes}, 'base64')`,
      })
      .from(privateFileContents)
      .where(eq(privateFileContents.storageKey, key));
    if (stored) return Buffer.from(stored.data, "base64");
    return readFile(filePath(key));
  }
  return {
    async listFiles(orgId: string, documentId: string) {
      return db
        .select({
          id: privateFiles.id,
          name: privateFiles.name,
          mime: privateFiles.mime,
          size: privateFiles.size,
          createdAt: privateFiles.createdAt,
        })
        .from(privateFiles)
        .where(
          and(
            eq(privateFiles.organizationId, orgId),
            eq(privateFiles.documentId, documentId),
            isNull(privateFiles.deletedAt),
          ),
        )
        .orderBy(privateFiles.createdAt);
    },
    async upload(
      actor: Actor,
      input: {
        name: string;
        mime: string;
        data: string;
        documentId?: string;
        kind: "attachment" | "logo" | "signature";
      },
    ) {
      if (!/^[A-Za-z0-9+/]*={0,2}$/.test(input.data))
        throw new ApiError(400, "INVALID_FILE");
      if (input.kind === "signature" && !signaturesEnabled)
        throw new ApiError(503, "SIGNATURES_NOT_READY");
      const bytes = Buffer.from(input.data, "base64");
      if (!bytes.length || bytes.length > 5242880)
        throw new ApiError(400, "FILE_TOO_LARGE");
      const png = bytes
        .subarray(0, 8)
        .equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
      const jpeg =
        bytes.length > 4 &&
        bytes[0] === 255 &&
        bytes[1] === 216 &&
        bytes[2] === 255 &&
        bytes.at(-2) === 255 &&
        bytes.at(-1) === 217;
      const pdf = bytes.subarray(0, 5).toString() === "%PDF-";
      const text =
        !bytes.includes(0) && Buffer.from(bytes.toString("utf8")).equals(bytes);
      if (
        !(
          (input.mime === "image/png" && png) ||
          (input.mime === "image/jpeg" && jpeg) ||
          (input.mime === "application/pdf" && pdf) ||
          (input.mime === "text/plain" && text)
        )
      )
        throw new ApiError(400, "INVALID_FILE");
      if (input.kind !== "attachment" && !png && !jpeg)
        throw new ApiError(400, "INVALID_FILE");
      if (
        png &&
        (bytes.length < 24 ||
          bytes.readUInt32BE(16) > 4096 ||
          bytes.readUInt32BE(20) > 4096)
      )
        throw new ApiError(400, "INVALID_FILE");
      if (png || jpeg) {
        const probe = new PDFDocument();
        probe.on("error", () => {});
        try {
          probe.image(bytes, 0, 0, { fit: [80, 44] });
        } catch {
          throw new ApiError(400, "INVALID_FILE");
        } finally {
          probe.destroy();
        }
      }
      const key = randomUUID();
      return db.transaction(async (tx) => {
        if (input.kind !== "attachment") await authorizeManagerTx(tx, actor);
        else {
          if (!input.documentId) throw new ApiError(400, "INVALID_FILE");
          const doc = (
            await tx
              .select()
              .from(documents)
              .where(
                and(
                  eq(documents.organizationId, actor.organizationId),
                  eq(documents.id, input.documentId),
                  isNull(documents.deletedAt),
                ),
              )
              .for("update")
          )[0];
          if (!doc) throw new ApiError(404, "DOCUMENT_NOT_FOUND");
          const authority = await authorizeTx(tx, actor, doc.type, "edit");
          if (
            doc.status !== "draft" ||
            (doc.createdBy !== actor.userId &&
              !canManageMembers(authority.roleKey))
          )
            throw new ApiError(403, "PERMISSION_DENIED");
        }
        const existing = await tx
          .select({ count: sql<number>`count(*)::int` })
          .from(privateFiles)
          .where(
            and(
              eq(privateFiles.organizationId, actor.organizationId),
              input.documentId
                ? eq(privateFiles.documentId, input.documentId)
                : eq(privateFiles.kind, input.kind),
              isNull(privateFiles.deletedAt),
            ),
          );
        if (existing[0].count >= 50)
          throw new ApiError(409, "FILE_LIMIT_REACHED");

        const [file] = await tx
          .insert(privateFiles)
          .values({
            organizationId: actor.organizationId,
            documentId: input.documentId ?? null,
            kind: input.kind,
            name: input.name.replace(/[\\/\r\n\x00-\x1f]/g, "_").slice(0, 180),
            mime: input.mime,
            size: bytes.length,
            storageKey: key,
            createdBy: actor.userId,
          })
          .returning();
        await tx.insert(privateFileContents).values({
          storageKey: key,
          bytes: sql`decode(${bytes.toString("base64")}, 'base64')`,
        });
        await audit(tx, actor, `file.upload:${file.id}`);
        return {
          id: file.id,
          name: file.name,
          size: file.size,
          mime: file.mime,
        };
      });
    },
    async file(orgId: string, id: string) {
      const file = (
        await db
          .select()
          .from(privateFiles)
          .where(
            and(
              eq(privateFiles.organizationId, orgId),
              eq(privateFiles.id, id),
              isNull(privateFiles.deletedAt),
            ),
          )
      )[0];
      if (!file) throw new ApiError(404, "FILE_NOT_FOUND");
      return file;
    },
    async fileBytes(key: string) {
      try {
        return await readAsset(key);
      } catch {
        throw new ApiError(404, "FILE_NOT_FOUND");
      }
    },
    async removeFile(actor: Actor, id: string) {
      return db.transaction(async (tx) => {
        const file = (
          await tx
            .select()
            .from(privateFiles)
            .where(
              and(
                eq(privateFiles.organizationId, actor.organizationId),
                eq(privateFiles.id, id),
                isNull(privateFiles.deletedAt),
              ),
            )
            .for("update")
        )[0];
        if (!file) throw new ApiError(404, "FILE_NOT_FOUND");
        if (file.kind !== "attachment")
          throw new ApiError(
            409,
            file.kind === "logo" ? "LOGO_RETAINED" : "SIGNATURE_RETAINED",
          );
        const doc = (
          await tx
            .select()
            .from(documents)
            .where(
              and(
                eq(documents.organizationId, actor.organizationId),
                eq(documents.id, file.documentId!),
              ),
            )
            .for("update")
        )[0];
        const authority = await authorizeTx(tx, actor, doc.type, "edit");
        if (
          doc.status !== "draft" ||
          (doc.createdBy !== actor.userId &&
            !canManageMembers(authority.roleKey))
        )
          throw new ApiError(403, "PERMISSION_DENIED");
        await tx
          .update(privateFiles)
          .set({ deletedAt: new Date() })
          .where(eq(privateFiles.id, id));
        await audit(tx, actor, `file.delete:${id}`);
      });
    },
    async memberSignature(orgId: string, userId: string) {
      if (!signaturesEnabled) throw new ApiError(503, "SIGNATURES_NOT_READY");
      return (
        (
          await db
            .select()
            .from(memberSignatures)
            .where(
              and(
                eq(memberSignatures.organizationId, orgId),
                eq(memberSignatures.userId, userId),
              ),
            )
        )[0] ?? null
      );
    },
    async saveMemberSignature(
      actor: Actor,
      userId: string,
      input: { fileId: string; name: string } | null,
    ) {
      if (!signaturesEnabled) throw new ApiError(503, "SIGNATURES_NOT_READY");
      return db.transaction(async (tx) => {
        const authority = await authorizeManagerTx(tx, actor);
        const target = (
          await tx
            .select({ role: roles.systemKey })
            .from(members)
            .innerJoin(
              roles,
              and(
                eq(roles.id, members.roleId),
                eq(roles.organizationId, members.organizationId),
              ),
            )
            .where(
              and(
                eq(members.organizationId, actor.organizationId),
                eq(members.userId, userId),
              ),
            )
            .for("update")
        )[0];
        if (!target) throw new ApiError(404, "MEMBER_NOT_FOUND");
        if (
          userId !== actor.userId &&
          (target.role === "owner" ||
            (target.role === "admin" && authority.roleKey !== "owner"))
        )
          throw new ApiError(403, "PROTECTED_ROLE");
        if (input) {
          const current = (
            await tx
              .select()
              .from(memberSignatures)
              .where(
                and(
                  eq(memberSignatures.organizationId, actor.organizationId),
                  eq(memberSignatures.userId, userId),
                ),
              )
          )[0];
          const file = (
            await tx
              .select()
              .from(privateFiles)
              .where(
                and(
                  eq(privateFiles.organizationId, actor.organizationId),
                  eq(privateFiles.id, input.fileId),
                  eq(privateFiles.kind, "signature"),
                  isNull(privateFiles.deletedAt),
                ),
              )
          )[0];
          if (
            !file ||
            (file.createdBy !== actor.userId && current?.fileId !== file.id)
          )
            throw new ApiError(400, "INVALID_FILE");
          if (namesEnabled) {
            const [profile] = await tx
              .select()
              .from(memberProfiles)
              .where(
                and(
                  eq(memberProfiles.organizationId, actor.organizationId),
                  eq(memberProfiles.userId, userId),
                ),
              );
            if (profile)
              input = {
                ...input,
                name: `${profile.firstName} ${profile.lastName}`,
              };
          }
          await tx
            .insert(memberSignatures)
            .values({ organizationId: actor.organizationId, userId, ...input })
            .onConflictDoUpdate({
              target: [
                memberSignatures.organizationId,
                memberSignatures.userId,
              ],
              set: { ...input, updatedAt: new Date() },
            });
        } else
          await tx
            .delete(memberSignatures)
            .where(
              and(
                eq(memberSignatures.organizationId, actor.organizationId),
                eq(memberSignatures.userId, userId),
              ),
            );
        await audit(tx, actor, `member.signature:${userId}`);
      });
    },
    async signerNames(orgId: string, ids: string[]) {
      if (!namesEnabled || !ids.length) return {} as Record<string, string>;
      const profiles = await db
        .select()
        .from(memberProfiles)
        .where(
          and(
            eq(memberProfiles.organizationId, orgId),
            inArray(memberProfiles.userId, ids),
          ),
        );
      return Object.fromEntries(
        profiles.map((profile) => [
          profile.userId,
          `${profile.firstName} ${profile.lastName}`,
        ]),
      );
    },
    async signatureImages(orgId: string, ids: string[]) {
      const images: Record<string, Buffer> = {};
      if (!signaturesEnabled || !ids.length) return images;
      const files = await db
        .select()
        .from(privateFiles)
        .where(
          and(
            eq(privateFiles.organizationId, orgId),
            inArray(privateFiles.id, ids),
            eq(privateFiles.kind, "signature"),
            isNull(privateFiles.deletedAt),
          ),
        );
      for (const file of files) {
        try {
          images[file.id] = await readAsset(file.storageKey);
        } catch {
          /* Missing private assets render an unsigned line. */
        }
      }
      return images;
    },
    async logo(orgId: string, id: string | null | undefined) {
      if (!id) return undefined;
      const file = (
        await db
          .select()
          .from(privateFiles)
          .where(
            and(
              eq(privateFiles.organizationId, orgId),
              eq(privateFiles.id, id),
              eq(privateFiles.kind, "logo"),
            ),
          )
      )[0];
      if (!file) return undefined;
      try {
        return await readAsset(file.storageKey);
      } catch {
        return undefined;
      }
    },
  };
}
