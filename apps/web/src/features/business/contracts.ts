import { z } from "zod";
import {
  businessPartySchema,
  catalogItemSchema,
  organizationDocumentSettingsSchema,
} from "@pom/document-core";
export const partyRowSchema = businessPartySchema
  .extend({ id: z.uuid(), revision: z.number().int() })
  .strip();
export const productRowSchema = catalogItemSchema
  .extend({ id: z.uuid(), revision: z.number().int() })
  .strip();
export type PartyRow = z.infer<typeof partyRowSchema>;
export type ProductRow = z.infer<typeof productRowSchema>;
export const partyListSchema = z.object({
  rows: z.array(partyRowSchema),
  total: z.number(),
  page: z.number(),
  pageSize: z.number(),
});
export const productListSchema = z.object({
  rows: z.array(productRowSchema),
  total: z.number(),
  page: z.number(),
  pageSize: z.number(),
});
export const settingsSchema = z.object({
  settings: organizationDocumentSettingsSchema,
  revision: z.number(),
});
export const balanceSchema = z.object({
  documentId: z.uuid(),
  due: z.string(),
  paid: z.string(),
  remaining: z.string(),
  settled: z.boolean(),
});
export const paymentRowsSchema = z.array(
  z.object({
    id: z.uuid(),
    direction: z.enum(["in", "out"]),
    date: z.string(),
    amount: z.string(),
    method: z.string(),
    reference: z.string(),
    remarks: z.string(),
    status: z.string(),
    reversalReason: z.string().nullable(),
    receipts: z
      .array(
        z.object({
          documentId: z.uuid(),
          sourceDocumentId: z.uuid().nullable(),
          type: z.string(),
          number: z.string(),
        }),
      )
      .default([]),
    allocations: z.array(
      z.object({ documentId: z.uuid(), amount: z.string() }),
    ),
  }),
);
export const fileRowsSchema = z.array(
  z.object({
    id: z.uuid(),
    name: z.string(),
    mime: z.string(),
    size: z.number(),
    createdAt: z.string(),
  }),
);
export const accessSchema = z.object({
  roles: z.array(
    z.object({
      id: z.uuid(),
      name: z.string(),
      systemKey: z.string().nullable(),
      grants: z.array(z.object({ resource: z.string(), action: z.string() })),
    }),
  ),
  features: z.array(z.object({ resource: z.string(), enabled: z.boolean() })),
});
