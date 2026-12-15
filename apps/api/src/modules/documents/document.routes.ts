import type { BusinessRepository } from "../business/business.repository.js";
import { createDocumentPdf } from "./document.pdf.js";
import { canManageMembers } from "@pom/shared";
import { approvalStage } from "@pom/document-core";
import { Router, type Request, type RequestHandler } from "express";
import { z } from "zod";
import { can, visibleTypes } from "@pom/shared";
import {
  documentInputSchema,
  supportedDocumentCodes,
} from "@pom/document-core";
import { ApiError, type AuthService } from "../auth/auth.service.js";
import type { DocumentRepository } from "./document.repository.js";
interface Guards {
  authenticate: (req: Request) => ReturnType<AuthService["authenticate"]>;
  mutation: (req: Request) => ReturnType<AuthService["authenticate"]>;
  origin: RequestHandler;
  available: () => AuthService;
}
const filters = z
  .object({
    from: z.iso.date().default(
      () =>
        new Intl.DateTimeFormat("en", {
          year: "numeric",
          timeZone: "Asia/Bangkok",
        }).format(new Date()) + "-01-01",
    ),
    to: z.iso.date().default(
      () =>
        new Intl.DateTimeFormat("en", {
          year: "numeric",
          timeZone: "Asia/Bangkok",
        }).format(new Date()) + "-12-31",
    ),
    q: z.string().trim().max(200).default(""),
    page: z.coerce.number().int().min(1).max(10000).default(1),
    type: z.enum(supportedDocumentCodes).optional(),
    status: z
      .enum([
        "draft",
        "pending",
        "approved",
        "rejected",
        "cancelled",
        "completed",
      ])
      .optional(),
    creatorId: z.uuid().optional(),
    sort: z.enum(["updated", "date", "number", "amount"]).default("updated"),
  })
  .refine((v) => v.from <= v.to, { message: "Invalid date range" });
export function documentRouter(
  guards: Guards,
  repository: DocumentRepository | null,
  business: BusinessRepository | null = null,
) {
  const router = Router();
  router.use("/organizations/:organizationId", (_req, res, next) => {
    res.set("Cache-Control", "no-store");
    next();
  });
  const context = async (req: Request, write = false) => {
    const id = z.uuid().parse(req.params.organizationId);
    const auth = await (write
      ? guards.mutation(req)
      : guards.authenticate(req));
    const tenant = await guards.available().tenant(auth.user.id, id);
    if (!repository) throw new ApiError(503, "DATABASE_NOT_CONFIGURED");
    return { auth, tenant, repository };
  };
  router.get("/organizations/:organizationId/documents", async (req, res) => {
    const { tenant, repository } = await context(req);
    const filter = filters.parse(req.query);
    const types = visibleTypes(tenant).map((t) => t.code);
    res.json({
      data: await repository.list(tenant.organizationId, types, filter),
    });
  });
  router.get(
    "/organizations/:organizationId/documents/:documentId",
    async (req, res) => {
      const { auth, tenant, repository } = await context(req);
      const id = z.uuid().parse(req.params.documentId);
      const doc = await repository.get(tenant.organizationId, id);
      if (!doc) throw new ApiError(404, "DOCUMENT_NOT_FOUND");
      if (!can(tenant, doc.type)) throw new ApiError(403, "PERMISSION_DENIED");
      const active = doc.history.find((item) => item.status === "pending");
      const assigned =
        doc.createdBy !== auth.user.id &&
        !!active &&
        approvalStage(
          active.steps,
          doc.total,
          active.actions.map((a) => a.step),
        ).some(
          (i) =>
            active.steps[i].userId === auth.user.id ||
            active.steps[i].roleId === tenant.roleId,
        );
      res.json({
        data: {
          ...doc,
          capabilities: {
            configureSettings:
              canManageMembers(tenant.roleKey) &&
              can(tenant, "settings", "configure"),
            voidApproved:
              doc.status === "approved" &&
              canManageMembers(tenant.roleKey) &&
              can(tenant, doc.type, "cancel"),
            replaceApproved:
              doc.status === "approved" &&
              canManageMembers(tenant.roleKey) &&
              can(tenant, doc.type, "cancel") &&
              can(tenant, doc.type, "create"),
            remove:
              !doc.voidReason &&
              ["draft", "cancelled"].includes(doc.status) &&
              can(tenant, doc.type, "delete") &&
              (doc.createdBy === auth.user.id ||
                canManageMembers(tenant.roleKey)),
            edit:
              doc.status === "draft" &&
              can(tenant, doc.type, "edit") &&
              (doc.createdBy === auth.user.id ||
                canManageMembers(tenant.roleKey)),
            submit:
              doc.status === "draft" &&
              can(tenant, doc.type, "submit") &&
              (doc.createdBy === auth.user.id ||
                canManageMembers(tenant.roleKey)),
            cancel:
              ["draft", "pending", "rejected"].includes(doc.status) &&
              can(tenant, doc.type, "cancel") &&
              (doc.createdBy === auth.user.id ||
                canManageMembers(tenant.roleKey)),
            withdraw:
              ["pending", "rejected"].includes(doc.status) &&
              can(tenant, doc.type, "submit") &&
              (doc.createdBy === auth.user.id ||
                canManageMembers(tenant.roleKey)),
            approve:
              doc.status === "pending" &&
              assigned &&
              can(tenant, doc.type, "approve"),
            reject:
              doc.status === "pending" &&
              assigned &&
              can(tenant, doc.type, "reject"),
            export: can(tenant, doc.type, "export"),
          },
        },
      });
    },
  );
  router.get(
    "/organizations/:organizationId/documents/:documentId/conversion-options",
    async (req, res) => {
      const { tenant, repository } = await context(req);
      const id = z.uuid().parse(req.params.documentId),
        target = z.enum(supportedDocumentCodes).parse(req.query.target);
      const doc = await repository.get(tenant.organizationId, id);
      if (!doc) throw new ApiError(404, "DOCUMENT_NOT_FOUND");
      if (!can(tenant, doc.type) || !can(tenant, target, "create"))
        throw new ApiError(403, "PERMISSION_DENIED");
      res.json({
        data: await repository.conversionOptions(
          tenant.organizationId,
          id,
          target,
        ),
      });
    },
  );
  router.delete(
    "/organizations/:organizationId/documents/:documentId",
    guards.origin,
    async (req, res) => {
      const { auth, tenant, repository } = await context(req, true);
      const { revision } = z
        .object({ revision: z.number().int().positive() })
        .strict()
        .parse(req.body);
      await repository.remove(
        {
          organizationId: tenant.organizationId,
          userId: auth.user.id,
          sessionHash: auth.session.tokenHash,
        },
        z.uuid().parse(req.params.documentId),
        revision,
      );
      res.status(204).end();
    },
  );
  router.patch(
    "/organizations/:organizationId/documents/:documentId",
    guards.origin,
    async (req, res) => {
      const { auth, tenant, repository } = await context(req, true);
      const input = documentInputSchema
        .extend({ revision: z.number().int().positive() })
        .parse(req.body);
      const { revision, ...body } = input;
      try {
        res.json({
          data: await repository.update(
            {
              organizationId: tenant.organizationId,
              userId: auth.user.id,
              sessionHash: auth.session.tokenHash,
            },
            z.uuid().parse(req.params.documentId),
            body,
            revision,
          ),
        });
      } catch (error) {
        if (
          error instanceof Error &&
          [
            "DISCOUNT_EXCEEDS_LINE",
            "AMOUNT_LIMIT_EXCEEDED",
            "DATE_BEFORE_DOCUMENT",
            "INVALID_CONTRACT_DATES",
            "CONTRACT_DETAILS_REQUIRED",
            "WITHHOLDING_DETAILS_REQUIRED",
          ].includes(error.message)
        )
          throw new ApiError(400, error.message);
        throw error;
      }
    },
  );
  router.post(
    "/organizations/:organizationId/documents/:documentId/void",
    guards.origin,
    async (req, res) => {
      const { tenant, auth, repository } = await context(req, true);
      const input = z
        .object({
          revision: z.number().int().positive(),
          reason: z.string().trim().min(1).max(1000),
          replace: z.boolean(),
        })
        .strict()
        .parse(req.body);
      res.json({
        data: await repository.voidApproved(
          {
            organizationId: tenant.organizationId,
            userId: auth.user.id,
            sessionHash: auth.session.tokenHash,
          },
          z.uuid().parse(req.params.documentId),
          input.revision,
          input.reason,
          input.replace,
        ),
      });
    },
  );
  let activePdfs = 0;
  router.get(
    "/organizations/:organizationId/documents/:documentId/pdf",
    async (req, res) => {
      const { tenant, repository } = await context(req);
      const doc = await repository.get(
        tenant.organizationId,
        z.uuid().parse(req.params.documentId),
      );
      if (!doc) throw new ApiError(404, "DOCUMENT_NOT_FOUND");
      if (!can(tenant, doc.type) || !can(tenant, doc.type, "export"))
        throw new ApiError(403, "PERMISSION_DENIED");
      if (activePdfs >= 2) {
        res.set("Retry-After", "1");
        throw new ApiError(429, "PDF_BUSY");
      }
      const locale =
        z.enum(["th", "en", "zh-CN"]).optional().parse(req.query.locale) ??
        doc.outputLocale;
      activePdfs++;
      try {
        const names =
          (await business?.signerNames(
            tenant.organizationId,
            (doc.signatures ?? []).map((signature) => signature.userId),
          )) ?? {};
        const printable = {
          ...doc,
          signatures: doc.signatures.map((signature) => ({
            ...signature,
            name:
              !signature.name || signature.name.includes("@")
                ? (names[signature.userId] ?? "")
                : signature.name,
          })),
        };
        const buffer = await createDocumentPdf(
          printable,
          tenant.name,
          locale as "th" | "en" | "zh-CN",
          await business?.logo(
            tenant.organizationId,
            doc.settingsSnapshot?.logoFileId,
          ),
          await business?.signatureImages(
            tenant.organizationId,
            (doc.signatures ?? []).map((signature) => signature.fileId),
          ),
        );
        res
          .set({
            "Content-Type": "application/pdf",
            "Content-Disposition": `${req.query.download === "1" ? "attachment" : "inline"}; filename="${doc.number.replace(/[^A-Za-z0-9_.-]/g, "_")}.pdf"`,
            "Content-Length": String(buffer.length),
            "Cache-Control": "no-store",
          })
          .send(buffer);
      } finally {
        activePdfs--;
      }
    },
  );
  router.post(
    "/organizations/:organizationId/documents",
    guards.origin,
    async (req, res) => {
      const { auth, tenant, repository } = await context(req, true);
      const input = documentInputSchema.parse(req.body);
      const key = z.uuid().parse(req.headers["idempotency-key"]);
      if (!can(tenant, input.type, "create"))
        throw new ApiError(403, "PERMISSION_DENIED");
      let result;
      try {
        result = await repository.create(
          tenant,
          auth.user.id,
          auth.session.tokenHash,
          input,
          key,
        );
      } catch (error) {
        if (
          error instanceof Error &&
          [
            "DISCOUNT_EXCEEDS_LINE",
            "AMOUNT_LIMIT_EXCEEDED",
            "DATE_BEFORE_DOCUMENT",
            "INVALID_CONTRACT_DATES",
            "CONTRACT_DETAILS_REQUIRED",
            "WITHHOLDING_DETAILS_REQUIRED",
          ].includes(error.message)
        )
          throw new ApiError(400, error.message);
        throw error;
      }
      res.status(result.replayed ? 200 : 201).json({ data: result.document });
    },
  );
  router.get("/organizations/:organizationId/dashboard", async (req, res) => {
    const { tenant, repository } = await context(req);
    if (!can(tenant, "dashboard")) throw new ApiError(403, "PERMISSION_DENIED");
    res.json({
      data: await repository.summary(
        tenant.organizationId,
        visibleTypes(tenant).map((t) => t.code),
        filters.parse(req.query),
      ),
    });
  });
  return router;
}
