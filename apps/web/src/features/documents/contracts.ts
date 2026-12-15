import { documentDetailsSchema } from "@pom/document-core";
import { z } from "zod";
export const savedDocumentSchema = z.object({
  id: z.uuid(),
  organizationId: z.uuid(),
  type: z.string(),
  number: z.string(),
  date: z.string(),
  party: z.string(),
  reference: z.string(),
  remarks: z.string(),
  status: z.enum([
    "draft",
    "pending",
    "approved",
    "rejected",
    "cancelled",
    "completed",
  ]),
  revision: z.number().int(),
  outputLocale: z.enum(["th", "en", "zh-CN"]),
  createdBy: z.uuid(),
  taxRate: z.string(),
  subtotal: z.string(),
  tax: z.string(),
  total: z.string(),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type SavedDocument = z.infer<typeof savedDocumentSchema>;
export const documentListSchema = z.object({
  rows: z.array(savedDocumentSchema),
  total: z.number(),
  page: z.number(),
  pageSize: z.number(),
});
export const summarySchema = z.object({
  total: z.number(),
  pending: z.number(),
  completed: z.number(),
  outstanding: z.string(),
  months: z.array(
    z.object({ month: z.string(), count: z.number(), amount: z.string() }),
  ),
  distribution: z.array(z.object({ type: z.string(), count: z.number() })),
});
const historySchema = z.object({
  id: z.uuid(),
  version: z.number(),
  status: z.string(),
  step: z.number(),
  steps: z.array(
    z.object({
      name: z.string(),
      roleId: z.string().optional(),
      userId: z.string().optional(),
    }),
  ),
  actions: z.array(
    z.object({
      id: z.uuid(),
      step: z.number(),
      action: z.string(),
      comment: z.string(),
      actorEmail: z.string(),
      createdAt: z.string(),
    }),
  ),
});
export const detailSchema = savedDocumentSchema.extend({
  voidReason: z.string().nullable().optional(),
  replacesId: z.string().nullable().optional(),
  history: z.array(historySchema),
  partyId: z.uuid().nullable().optional(),
  partySnapshot: z
    .object({
      legalName: z.string(),
      address: z.string(),
      taxId: z.string(),
      branch: z.string(),
      phone: z.string(),
      email: z.string(),
    })
    .nullable()
    .optional(),
  details: documentDetailsSchema.default(() => documentDetailsSchema.parse({})),
  withholding: z.string().default("0.00"),
  netPayable: z.string().optional(),
  links: z
    .array(
      z.object({
        sourceDocumentId: z.uuid(),
        sourceItemId: z.uuid(),
        quantity: z.string(),
      }),
    )
    .default([]),
  conversions: z.array(z.string()).default([]),
  issuer: z
    .object({
      legalName: z.string(),
      address: z.string(),
      taxId: z.string(),
      branch: z.string(),
      phone: z.string(),
      email: z.string(),
    })
    .nullable()
    .optional(),
  readiness: z
    .array(z.object({ name: z.string(), approvers: z.array(z.string()) }))
    .nullable()
    .default(null),
  capabilities: z.object({
    voidApproved: z.boolean().default(false),
    replaceApproved: z.boolean().default(false),
    configureSettings: z.boolean().default(false),
    remove: z.boolean().default(false),
    edit: z.boolean(),
    submit: z.boolean(),
    cancel: z.boolean(),
    withdraw: z.boolean(),
    approve: z.boolean(),
    reject: z.boolean(),
    export: z.boolean(),
  }),
  items: z.array(
    z.object({
      id: z.uuid().optional(),
      productId: z.uuid().nullable().optional(),
      sku: z.string().default(""),
      unit: z.string().default(""),
      description: z.string(),
      quantity: z.string(),
      unitPrice: z.string(),
      discount: z.string(),
      total: z.string(),
    }),
  ),
});
export function today() {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Bangkok",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}
export function dateRange(period: string) {
  const date = today();
  const year = Number(date.slice(0, 4)),
    month = Number(date.slice(5, 7));
  if (period === "year") return { from: `${year}-01-01`, to: `${year}-12-31` };
  const first = new Date(
    Date.UTC(year, month - 1 - (period === "lastPeriod" ? 1 : 0), 1),
  );
  const last = new Date(
    Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0),
  );
  return {
    from: first.toISOString().slice(0, 10),
    to: last.toISOString().slice(0, 10),
  };
}

export type DocumentDetail = z.infer<typeof detailSchema>;
