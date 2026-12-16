import { acquirePdf } from "../documents/pdf-limit.js";
import { payslip } from "./payslip.js";
import type { PayrollStatement, PayrollRules } from "@pom/shared";
import { Router } from "express";
import { z } from "zod";
import { rateLimit } from "express-rate-limit";
import { payrollRules, payMonth } from "@pom/shared";
import { visibleTypes, can, canManageMembers } from "@pom/shared";
import {
  businessPartySchema,
  catalogItemSchema,
  organizationDocumentSettingsSchema,
  money,
} from "@pom/document-core";
import { tenantContext, type AuthGuards } from "../auth/auth.guards.js";
import { ApiError } from "../auth/auth.service.js";
import {
  businessResources,
  type BusinessRepository,
} from "./business.repository.js";
const pageQuery = z.object({
  partyKind: z.enum(["customer", "supplier"]).optional(),
  documentId: z.uuid().optional(),
  q: z.string().trim().max(200).default(""),
  page: z.coerce.number().int().min(1).max(10000).default(1),
  inactive: z.enum(["0", "1"]).default("0"),
});
const paymentInput = z
  .object({
    direction: z.enum(["in", "out"]),
    date: z.iso.date(),
    amount: money.refine((v) => Number(v) > 0),
    method: z.enum(["transfer", "cash", "cheque", "other"]),
    reference: z.string().trim().max(120).default(""),
    remarks: z.string().trim().max(1000).default(""),
    allocations: z
      .array(
        z
          .object({
            documentId: z.uuid(),
            amount: money.refine((v) => Number(v) > 0),
          })
          .strict(),
      )
      .min(1)
      .max(50),
  })
  .strict()
  .refine(
    (v) =>
      new Set(v.allocations.map((a) => a.documentId)).size ===
      v.allocations.length,
    "Duplicate allocation",
  );
const grant = z
  .object({
    resource: z.enum(businessResources),
    action: z.enum([
      "view",
      "create",
      "edit",
      "delete",
      "cancel",
      "submit",
      "approve",
      "reject",
      "export",
      "configure",
    ]),
  })
  .strict();
export function businessRouter(
  guards: AuthGuards,
  repository: BusinessRepository | null,
) {
  const router = Router();
  const context = (
    req: Parameters<AuthGuards["authenticate"]>[0],
    resource: string,
    action:
      | "view"
      | "create"
      | "edit"
      | "delete"
      | "configure"
      | "cancel" = "view",
    write = false,
  ) => tenantContext(guards, req, repository, write, resource, action);
  router.use("/organizations/:organizationId", (_req, res, next) => {
    res.set("Cache-Control", "no-store");
    next();
  });
  const workforce = "/organizations/:organizationId/workforce";
  router.get(workforce + "/people", async (req, res) => {
    const c = await context(req, "settings", "configure");
    res.json({ data: await c.repository.workforce.people(c.actor) });
  });
  router.get(workforce + "/month", async (req, res) => {
    const c = await context(req, "");
    const { month, userId } = z
      .object({ month: payMonth, userId: z.uuid().optional() })
      .strict()
      .parse(req.query);
    res.json({
      data: await c.repository.workforce.month(
        c.actor,
        userId ?? c.actor.userId,
        month,
      ),
    });
  });
  router.post(workforce + "/events", guards.origin, async (req, res) => {
    const input = z
      .object({
        day: z.iso.date().regex(/^20/),
        kind: z.enum(["leave", "holiday", "ot"]),
        note: z.string().trim().min(1).max(250),
        minutes: z.number().int().min(0).max(1440),
      })
      .strict()
      .refine((v) => (v.kind === "ot" ? v.minutes > 0 : v.minutes === 0))
      .parse(req.body);
    const c = await context(req, "", "view", true);
    res
      .status(201)
      .json({ data: await c.repository.workforce.request(c.actor, input) });
  });
  router.post(workforce + "/events/:id", guards.origin, async (req, res) => {
    const status = z
      .enum(["approved", "rejected", "withdrawn"])
      .parse(req.body?.status);
    const c =
      status === "withdrawn"
        ? await context(req, "", "view", true)
        : await context(req, "settings", "configure", true);
    res.json({
      data: await c.repository.workforce.review(
        c.actor,
        z.uuid().parse(req.params.id),
        status,
      ),
    });
  });
  router.get(workforce + "/history", async (req, res) => {
    const c = await context(req, ""),
      id = z.uuid().parse(req.query.userId);
    const rows = await c.repository.workforce.history(
      c.actor,
      id,
      payMonth.optional().parse(req.query.pdf),
    );
    if (!req.query.pdf) {
      res.json({
        data: rows.map((r) => ({
          month: r.month,
          net: (r.statement as PayrollStatement).net,
        })),
      });
      return;
    }
    const month = payMonth.parse(req.query.pdf),
      locale = z.enum(["th", "en", "zh-CN"]).parse(req.query.locale);
    const row = rows.find((r) => r.month === month);
    if (!row) throw new ApiError(404, "NOT_FOUND");
    const st = row.statement as PayrollStatement & {
      name?: string;
      org?: string;
    };
    const release = acquirePdf(res);
    try {
      const file = await payslip(
        locale,
        month,
        st.name ?? row.name,
        st.org ?? row.org,
        st,
        row.rules as PayrollRules,
      );
      res
        .type("application/pdf")
        .attachment("payslip-" + month + ".pdf")
        .send(file);
    } finally {
      release();
    }
  });
  for (const event of ["clock-in", "clock-out"] as const) {
    router.post(workforce + "/" + event, guards.origin, async (req, res) => {
      const c = await context(req, "", "view", true);
      const shiftId =
        event === "clock-out"
          ? z.object({ shiftId: z.uuid() }).strict().parse(req.body).shiftId
          : undefined;
      if (event === "clock-in") z.object({}).strict().parse(req.body);
      res.json({ data: await c.repository.workforce.punch(c.actor, shiftId) });
    });
  }
  router.post(workforce + "/payroll", guards.origin, async (req, res) => {
    const c = await context(req, "settings", "configure", true);
    const { userId, month, rules, revision, close } = z
      .object({
        userId: z.uuid(),
        month: payMonth,
        rules: payrollRules,
        revision: z.number().int().nonnegative(),
        close: z.boolean(),
      })
      .strict()
      .parse(req.body);
    res.json({
      data: await c.repository.workforce.save(
        c.actor,
        userId,
        month,
        rules,
        revision,
        close,
      ),
    });
  });
  router.use(
    workforce,
    (
      error: Error & { code?: string; cause?: { code?: string } },
      _req: import("express").Request,
      _res: import("express").Response,
      next: import("express").NextFunction,
    ) => {
      next(
        (error.code ?? error.cause?.code) === "42P01"
          ? new ApiError(503, "WORKFORCE_NOT_READY")
          : error,
      );
    },
  );
  router.get("/organizations/:organizationId/warehouses", async (req, res) => {
    const c = await context(req, "");
    if (
      !["master", "GRN", "DN"].some(
        (k) => can(c.tenant, k) || can(c.tenant, k, "create"),
      )
    )
      throw new ApiError(403, "PERMISSION_DENIED");
    res.json({ data: await c.repository.warehouses(c.tenant.organizationId) });
  });
  router.post(
    "/organizations/:organizationId/warehouses",
    guards.origin,
    async (req, res) => {
      const c = await context(req, "settings", "configure", true);
      const value = z
        .object({
          name: z.string().trim().min(1).max(60),
          minimum: z.string().regex(/^\d{1,9}(\.\d{1,3})?$/),
        })
        .strict()
        .parse(req.body);
      res.json({ data: await c.repository.warehouse(c.actor, value) });
    },
  );
  for (const kind of ["parties", "catalog"] as const) {
    router.post(
      `/organizations/:organizationId/${kind}/import`,
      guards.origin,
      async (req, res) => {
        const c = await context(req, "master", "create", true);
        const batch =
          kind === "parties"
            ? {
                kind,
                rows: z
                  .array(businessPartySchema)
                  .min(1)
                  .max(500)
                  .parse(req.body),
              }
            : {
                kind,
                rows: z
                  .array(catalogItemSchema)
                  .min(1)
                  .max(500)
                  .parse(req.body),
              };
        res
          .status(201)
          .json({ data: await c.repository.importMaster(c.actor, batch) });
      },
    );
    router.get(`/organizations/:organizationId/${kind}`, async (req, res) => {
      const c = await context(req, "master"),
        q = pageQuery.parse(req.query);
      res.json({
        data: await c.repository.listMaster(
          c.tenant.organizationId,
          kind,
          q.q,
          q.page,
          q.inactive === "1",
          kind === "parties" ? q.partyKind : undefined,
        ),
      });
    });
    router.post(
      `/organizations/:organizationId/${kind}`,
      guards.origin,
      async (req, res) => {
        const c = await context(req, "master", "create", true);
        const data =
          kind === "parties"
            ? await c.repository.saveParty(
                c.actor,
                businessPartySchema.parse(req.body),
              )
            : await c.repository.saveProduct(
                c.actor,
                catalogItemSchema.parse(req.body),
              );
        res.status(201).json({ data });
      },
    );
    router.patch(
      `/organizations/:organizationId/${kind}/:id`,
      guards.origin,
      async (req, res) => {
        const c = await context(req, "master", "edit", true),
          id = z.uuid().parse(req.params.id);
        if (kind === "parties") {
          const { revision, ...body } = businessPartySchema
            .extend({ revision: z.number().int().positive() })
            .parse(req.body);
          res.json({
            data: await c.repository.saveParty(c.actor, body, id, revision),
          });
        } else {
          const { revision, ...body } = catalogItemSchema
            .extend({ revision: z.number().int().positive() })
            .parse(req.body);
          res.json({
            data: await c.repository.saveProduct(c.actor, body, id, revision),
          });
        }
      },
    );
    router.delete(
      `/organizations/:organizationId/${kind}/:id`,
      guards.origin,
      async (req, res) => {
        const c = await context(req, "master", "delete", true),
          { revision } = z
            .object({ revision: z.number().int().positive() })
            .strict()
            .parse(req.body);
        await c.repository.archiveMaster(
          c.actor,
          kind,
          z.uuid().parse(req.params.id),
          revision,
        );
        res.status(204).end();
      },
    );
  }
  router.get(
    "/organizations/:organizationId/document-settings",
    async (req, res) => {
      const c = await context(req, "settings");
      res.json({ data: await c.repository.settings(c.tenant.organizationId) });
    },
  );
  router.patch(
    "/organizations/:organizationId/document-settings",
    guards.origin,
    async (req, res) => {
      const c = await context(req, "settings", "configure", true),
        { settings, revision } = z
          .object({
            settings: organizationDocumentSettingsSchema,
            revision: z.number().int().nonnegative(),
          })
          .strict()
          .parse(req.body);
      await c.repository.saveSettings(c.actor, settings, revision);
      res.json({ data: await c.repository.settings(c.tenant.organizationId) });
    },
  );
  router.get("/organizations/:organizationId/audit", async (req, res) => {
    const c = await context(req, "settings", "configure");
    const { q, page } = pageQuery.parse(req.query);
    res.json({
      data: await c.repository.auditTrail(c.tenant.organizationId, q, page),
    });
  });
  router.get(
    "/organizations/:organizationId/notifications",
    async (req, res) => {
      const c = await context(req, "");
      const { page } = pageQuery.parse(req.query);
      res.json({
        data: await c.repository.notices(
          c.actor,
          visibleTypes(c.tenant).map((t) => t.code),
          page,
        ),
      });
    },
  );
  router.post(
    "/organizations/:organizationId/notifications/:id/read",
    guards.origin,
    async (req, res) => {
      const c = await context(req, "", "view", true);
      await c.repository.readNotice(c.actor, z.uuid().parse(req.params.id));
      res.status(204).end();
    },
  );
  router.get(
    "/organizations/:organizationId/reports/:kind",
    async (req, res) => {
      const kind = z
        .enum(["aging", "daily", "stock", "inventory", "cashflow", "profit"])
        .parse(req.params.kind);
      const stock = kind === "stock" || kind === "inventory";
      const c = await context(req, stock ? "master" : "payments");
      const date = z.iso.date().parse(req.query.date);
      const types = visibleTypes(c.tenant)
        .filter(
          (t) => req.query.export !== "1" || can(c.tenant, t.code, "export"),
        )
        .map((t) => t.code);
      if (stock && !(types.includes("GRN") && types.includes("DN")))
        throw new ApiError(403, "PERMISSION_DENIED");
      res.json({
        data: await c.repository.report(
          c.tenant.organizationId,
          kind,
          date,
          types,
        ),
      });
    },
  );
  router.get("/organizations/:organizationId/access", async (req, res) => {
    const c = await context(req, "settings");
    res.json({ data: await c.repository.access(c.tenant.organizationId) });
  });
  router.post(
    "/organizations/:organizationId/roles",
    guards.origin,
    async (req, res) => {
      const c = await context(req, "settings", "configure", true),
        body = z
          .object({
            name: z.string().trim().min(2).max(80),
            grants: z.array(grant).max(300),
          })
          .strict()
          .parse(req.body);
      res.status(201).json({
        data: await c.repository.saveRole(c.actor, body.name, body.grants),
      });
    },
  );
  router.patch(
    "/organizations/:organizationId/roles/:id",
    guards.origin,
    async (req, res) => {
      const c = await context(req, "settings", "configure", true),
        body = z
          .object({
            name: z.string().trim().min(2).max(80),
            grants: z.array(grant).max(300),
          })
          .strict()
          .parse(req.body);
      res.json({
        data: await c.repository.saveRole(
          c.actor,
          body.name,
          body.grants,
          z.uuid().parse(req.params.id),
        ),
      });
    },
  );
  router.delete(
    "/organizations/:organizationId/roles/:id",
    guards.origin,
    async (req, res) => {
      const c = await context(req, "settings", "configure", true);
      await c.repository.removeRole(c.actor, z.uuid().parse(req.params.id));
      res.status(204).end();
    },
  );
  router.patch(
    "/organizations/:organizationId/features",
    guards.origin,
    async (req, res) => {
      const c = await context(req, "settings", "configure", true),
        { features } = z
          .object({
            features: z
              .array(
                z
                  .object({
                    resource: z.enum(businessResources),
                    enabled: z.boolean(),
                  })
                  .strict(),
              )
              .max(30),
          })
          .strict()
          .parse(req.body);
      await c.repository.features(c.actor, features);
      res.json({ data: await c.repository.access(c.tenant.organizationId) });
    },
  );
  router.patch(
    "/organizations/:organizationId/members/:userId",
    guards.origin,
    async (req, res) => {
      const c = await context(req, "settings", "configure", true),
        input = z
          .object({
            active: z.boolean().optional(),
            roleId: z.uuid().optional(),
          })
          .strict()
          .refine((v) => v.active !== undefined || !!v.roleId)
          .parse(req.body);
      await c.repository.membership(
        c.actor,
        z.uuid().parse(req.params.userId),
        input,
      );
      res.status(204).end();
    },
  );
  router.get("/organizations/:organizationId/payments", async (req, res) => {
    const c = await context(req, "payments"),
      { page, documentId } = pageQuery.parse(req.query);
    res.json({
      data: await c.repository.payments(
        c.tenant.organizationId,
        page,
        visibleTypes(c.tenant).map((t) => t.code),
        documentId,
      ),
    });
  });
  router.post(
    "/organizations/:organizationId/payments",
    guards.origin,
    async (req, res) => {
      const c = await context(req, "payments", "create", true);
      res.status(201).json({
        data: await c.repository.recordPayment(
          c.actor,
          paymentInput.parse(req.body),
          z.uuid().parse(req.headers["idempotency-key"]),
        ),
      });
    },
  );
  router.post(
    "/organizations/:organizationId/payments/:id/reverse",
    guards.origin,
    async (req, res) => {
      const c = await context(req, "payments", "cancel", true),
        { reason } = z
          .object({ reason: z.string().trim().min(1).max(1000) })
          .strict()
          .parse(req.body);
      await c.repository.reversePayment(
        c.actor,
        z.uuid().parse(req.params.id),
        reason,
      );
      res.status(204).end();
    },
  );
  router.get(
    "/organizations/:organizationId/documents/:documentId/balance",
    async (req, res) => {
      const c = await context(req, "payments"),
        id = z.uuid().parse(req.params.documentId);
      await c.repository.assertDocumentView(c.tenant, id);
      res.json({
        data: (await c.repository.balances(c.tenant.organizationId, [id]))[0],
      });
    },
  );
  const uploadLimit = rateLimit({
    windowMs: 60 * 60 * 1000,
    limit: 60,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    message: { error: { code: "RATE_LIMITED" } },
  });
  router.get(
    "/organizations/:organizationId/members/:userId/signature",
    async (req, res) => {
      const c = await context(req, "settings", "configure");
      if (!canManageMembers(c.tenant.roleKey))
        throw new ApiError(403, "PERMISSION_DENIED");
      res.set("Cache-Control", "no-store").json({
        data: await c.repository.memberSignature(
          c.tenant.organizationId,
          z.uuid().parse(req.params.userId),
        ),
      });
    },
  );
  router.patch(
    "/organizations/:organizationId/members/:userId/signature",
    guards.origin,
    async (req, res) => {
      const c = await context(req, "settings", "configure", true);
      const input = z
        .object({
          fileId: z.uuid().nullable(),
          name: z.string().trim().min(1).max(120),
        })
        .strict()
        .parse(req.body);
      await c.repository.saveMemberSignature(
        c.actor,
        z.uuid().parse(req.params.userId),
        input.fileId ? { fileId: input.fileId, name: input.name } : null,
      );
      res.status(204).end();
    },
  );
  router.post(
    "/organizations/:organizationId/files",
    guards.origin,
    uploadLimit,
    async (req, res) => {
      const input = z
        .object({
          name: z.string().trim().min(1).max(180),
          mime: z.enum([
            "image/png",
            "image/jpeg",
            "application/pdf",
            "text/plain",
          ]),
          data: z.string().min(1).max(6990510),
          documentId: z.uuid().optional(),
          kind: z.enum(["attachment", "logo", "signature"]),
        })
        .strict()
        .parse(req.body);
      const c = await context(
        req,
        input.kind !== "attachment" ? "settings" : "",
        input.kind !== "attachment" ? "configure" : "view",
        true,
      );
      res.status(201).json({ data: await c.repository.upload(c.actor, input) });
    },
  );
  router.get(
    "/organizations/:organizationId/documents/:documentId/files",
    async (req, res) => {
      const c = await context(req, "");
      const id = z.uuid().parse(req.params.documentId);
      await c.repository.assertDocumentView(c.tenant, id);
      res.json({
        data: await c.repository.listFiles(c.tenant.organizationId, id),
      });
    },
  );
  router.get("/organizations/:organizationId/files/:id", async (req, res) => {
    const c = await context(req, ""),
      file = await c.repository.file(
        c.tenant.organizationId,
        z.uuid().parse(req.params.id),
      );
    if (file.documentId) {
      const doc = await c.repository.assertDocumentView(
        c.tenant,
        file.documentId,
      );
      if (!can(c.tenant, doc.type, "export"))
        throw new ApiError(403, "PERMISSION_DENIED");
    } else if (!canManageMembers(c.tenant.roleKey))
      throw new ApiError(403, "PERMISSION_DENIED");
    const bytes = await c.repository.fileBytes(file.storageKey);
    res
      .set({
        "Content-Type": file.mime,
        "Content-Disposition": `attachment; filename="${file.name.replace(/[^A-Za-z0-9_.-]/g, "_")}"; filename*=UTF-8''${encodeURIComponent(file.name)}`,
        "Content-Security-Policy": "sandbox; default-src 'none'",
        "X-Content-Type-Options": "nosniff",
      })
      .send(bytes);
  });
  router.delete(
    "/organizations/:organizationId/files/:id",
    guards.origin,
    async (req, res) => {
      const c = await context(req, "", "view", true);
      await c.repository.removeFile(c.actor, z.uuid().parse(req.params.id));
      res.status(204).end();
    },
  );
  return router;
}
