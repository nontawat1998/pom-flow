import { z } from "zod";
export const supportedDocumentCodes = [
  "QTN",
  "SO",
  "DN",
  "BN",
  "INV",
  "REC",
  "PR",
  "RFQ",
  "PO",
  "GRN",
  "BILL",
  "PV",
  "TAX",
  "CN",
  "DBN",
  "WHT",
  "AR",
  "CON",
] as const;
export const partyProfileSchema = z
  .object({
    legalName: z.string().trim().max(200).default(""),
    address: z.string().trim().max(1000).default(""),
    taxId: z.string().trim().max(30).default(""),
    branch: z.string().trim().max(100).default(""),
    phone: z.string().trim().max(60).default(""),
    email: z.union([z.literal(""), z.string().email().max(254)]).default(""),
  })
  .strict();
export const documentDetailsSchema = z
  .object({
    recipientName: z.string().trim().max(200).default(""),
    paymentId: z.uuid().optional(),
    dueDate: z.iso.date().optional(),
    validUntil: z.iso.date().optional(),
    warehouse: z.string().trim().min(1).max(60).optional(),
    deliveryDate: z.iso.date().optional(),
    paymentTerms: z.string().trim().max(1000).default(""),
    deliveryTerms: z.string().trim().max(1000).default(""),
    taxMode: z.enum(["exclusive", "inclusive", "none"]).default("exclusive"),
    withholdingRate: z
      .string()
      .regex(/^(0|[1-9]\d?)(\.\d{1,2})?$|^100(\.0{1,2})?$/)
      .default("0"),
    incomeType: z.string().trim().max(200).default(""),
    contractStart: z.iso.date().optional(),
    contractEnd: z.iso.date().optional(),
  })
  .strict();
export const conversionTargets: Partial<
  Record<
    (typeof supportedDocumentCodes)[number],
    (typeof supportedDocumentCodes)[number][]
  >
> = {
  QTN: ["SO", "INV"],
  SO: ["DN", "INV"],
  DN: ["INV"],
  BN: ["INV"],
  INV: ["TAX", "REC", "CN", "DBN", "WHT"],
  PR: ["RFQ", "PO"],
  RFQ: ["PO"],
  PO: ["GRN", "BILL"],
  GRN: ["BILL"],
  BILL: ["PV", "WHT"],
  CON: ["INV"],
  AR: ["PO"],
};
export const money = z.string().regex(/^(0|[1-9]\d{0,8})(\.\d{1,2})?$/);
const quantity = z
  .string()
  .regex(/^(0|[1-9]\d{0,5})(\.\d{1,3})?$/)
  .refine((v) => scaled(v, 3) > 0n);
export const documentInputSchema = z
  .object({
    type: z.enum(supportedDocumentCodes),
    outputLocale: z.enum(["th", "en", "zh-CN"]).default("th"),
    date: z.iso.date(),
    refreshIssuer: z.boolean().default(false),
    partyId: z.uuid().nullable().optional(),
    partySnapshot: partyProfileSchema.optional(),
    details: documentDetailsSchema.default(() =>
      documentDetailsSchema.parse({}),
    ),
    source: z
      .object({
        documentId: z.uuid(),
        revision: z.number().int().positive(),
        selection: z
          .array(
            z
              .object({
                itemId: z.uuid(),
                quantity: z.string().regex(/^(0|[1-9]\d{0,5})(\.\d{1,3})?$/),
              })
              .strict(),
          )
          .min(1)
          .max(100),
      })
      .strict()
      .optional(),
    party: z.string().trim().min(1).max(200),
    reference: z.string().trim().max(120).default(""),
    remarks: z.string().trim().max(4000).default(""),
    taxRate: z
      .string()
      .regex(/^(0|[1-9]\d?)(\.\d{1,2})?$|^100(\.0{1,2})?$/)
      .default("7"),
    items: z
      .array(
        z
          .object({
            productId: z.uuid().nullable().optional(),
            sku: z.string().trim().max(80).default(""),
            unit: z.string().trim().max(30).default(""),
            description: z.string().trim().min(1).max(500),
            quantity,
            unitPrice: money,
            discount: money.default("0"),
          })
          .strict(),
      )
      .min(1)
      .max(100),
  })
  .strict();
export type DocumentInput = z.infer<typeof documentInputSchema>;
export function scaled(value: string, places: number): bigint {
  const [whole, fraction = ""] = value.split(".");
  return (
    BigInt(whole) * 10n ** BigInt(places) + BigInt(fraction.padEnd(places, "0"))
  );
}
export function decimal(value: bigint) {
  const absolute = value < 0n ? -value : value;
  return `${value < 0n ? "-" : ""}${absolute / 100n}.${String(absolute % 100n).padStart(2, "0")}`;
}
export function calculateDocument(input: DocumentInput) {
  const items = input.items.map((item) => {
    const gross =
      (scaled(item.quantity, 3) * scaled(item.unitPrice, 2) + 500n) / 1000n;
    const discount = scaled(item.discount, 2);
    if (discount > gross) throw new Error("DISCOUNT_EXCEEDS_LINE");
    return { ...item, total: decimal(gross - discount) };
  });
  const subtotal = items.reduce((sum, item) => sum + scaled(item.total, 2), 0n);
  const rate = scaled(input.taxRate, 2),
    mode = input.details.taxMode;
  const tax =
    mode === "none"
      ? 0n
      : mode === "inclusive"
        ? (subtotal * rate + (10000n + rate) / 2n) / (10000n + rate)
        : (subtotal * rate + 5000n) / 10000n;
  const total = mode === "inclusive" ? subtotal : subtotal + tax;
  const base = mode === "inclusive" ? subtotal - tax : subtotal;
  const withholding =
    (base * scaled(input.details.withholdingRate, 2) + 5000n) / 10000n;
  if (total > 99999999999999n) throw new Error("AMOUNT_LIMIT_EXCEEDED");
  return {
    items,
    subtotal: decimal(base),
    withholding: decimal(withholding),
    netPayable: decimal(total - withholding),
    tax: decimal(tax),
    total: decimal(total),
  };
}

export const documentStatuses = [
  "draft",
  "pending",
  "approved",
  "rejected",
  "cancelled",
  "completed",
] as const;
export type DocumentStatus = (typeof documentStatuses)[number];
export const workflowInputSchema = z
  .object({
    documentType: z.enum(supportedDocumentCodes),
    name: z.string().trim().min(2).max(120),
    enabled: z.boolean().default(true),
    steps: z
      .array(
        z
          .object({
            name: z.string().trim().min(1).max(80),
            minimum: money.optional(),
            parallel: z.boolean().optional(),
            roleId: z.uuid().optional(),
            userId: z.uuid().optional(),
          })
          .strict()
          .refine(
            (v) => Boolean(v.roleId) !== Boolean(v.userId),
            "Choose one role or user",
          ),
      )
      .min(1)
      .max(5),
  })
  .strict();
export type WorkflowInput = z.infer<typeof workflowInputSchema>;
type Rule = WorkflowInput["steps"][number];
// Indexes remain those of the immutable workflow version, including skipped rules.
export function approvalStage(
  steps: Rule[],
  total: string,
  completed: number[],
) {
  let group: number[] = [];
  for (const [index, step] of steps.entries()) {
    if (!step.parallel) {
      if (group.length) break;
      group = [];
    }
    if (
      scaled(total, 2) >= scaled(step.minimum ?? "0", 2) &&
      !completed.includes(index)
    )
      group.push(index);
  }
  return group;
}
export function transitionAllowed(
  status: DocumentStatus,
  action: "submit" | "cancel" | "edit",
) {
  return action === "submit"
    ? status === "draft"
    : action === "cancel"
      ? ["draft", "pending", "rejected"].includes(status)
      : status === "draft";
}

export function groupDecimal(value: string, fixed = false) {
  if (!/^\d*(\.\d*)?$/.test(value)) return value;
  const [whole = "", fraction] = value.split(".");
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  if (fixed) return `${grouped || "0"}.${(fraction ?? "").padEnd(2, "0")}`;
  return grouped + (fraction === undefined ? "" : "." + fraction);
}

export const issuerProfileSchema = z
  .object({
    legalName: z.string().trim().max(200).default(""),
    address: z.string().trim().max(1000).default(""),
    taxId: z.string().trim().max(30).default(""),
    branch: z.string().trim().max(100).default(""),
    phone: z.string().trim().max(60).default(""),
    email: z.union([z.literal(""), z.string().email().max(254)]).default(""),
  })
  .strict();
export type IssuerProfile = z.infer<typeof issuerProfileSchema>;

export function approvalReadiness(
  steps: { name: string; userId?: string; roleId?: string }[],
  candidates: { userId: string; roleId: string; email: string }[],
  creatorId: string,
) {
  return steps.map((step) => ({
    name: step.name,
    approvers: candidates
      .filter(
        (member) =>
          member.userId !== creatorId &&
          (step.userId
            ? member.userId === step.userId
            : member.roleId === step.roleId),
      )
      .map((member) => member.email),
  }));
}

export function validateDocumentDetails(input: DocumentInput) {
  const d = input.details;
  if (d.dueDate && d.dueDate < input.date)
    throw new Error("DATE_BEFORE_DOCUMENT");
  if (d.validUntil && d.validUntil < input.date)
    throw new Error("DATE_BEFORE_DOCUMENT");
  if (d.contractStart && d.contractEnd && d.contractEnd < d.contractStart)
    throw new Error("INVALID_CONTRACT_DATES");
  if (
    input.type === "CON" &&
    (!d.contractStart || !d.contractEnd || !input.remarks.trim())
  )
    throw new Error("CONTRACT_DETAILS_REQUIRED");
  if (
    input.type === "WHT" &&
    (!d.incomeType || scaled(d.withholdingRate, 2) === 0n)
  )
    throw new Error("WITHHOLDING_DETAILS_REQUIRED");
}
export const businessPartySchema = z
  .object({
    kind: z.enum(["customer", "supplier", "both"]),
    name: z.string().trim().min(1).max(200),
    profile: partyProfileSchema,
    creditDays: z.number().int().min(0).max(365).default(0),
    active: z.boolean().default(true),
  })
  .strict();
export const catalogItemSchema = z
  .object({
    sku: z.string().trim().min(1).max(80),
    name: z.string().trim().min(1).max(200),
    description: z.string().trim().max(500).default(""),
    kind: z.enum(["product", "service"]),
    unit: z.string().trim().min(1).max(30),
    unitPrice: money,
    active: z.boolean().default(true),
  })
  .strict();
export const organizationDocumentSettingsSchema = z
  .object({
    templates: z
      .array(
        z
          .object({
            type: z.enum(supportedDocumentCodes),
            layout: z.enum(["standard", "compact"]),
            showBanks: z.boolean(),
            showHistory: z.boolean(),
            footer: z.string().trim().max(1000).default(""),
          })
          .strict(),
      )
      .max(18)
      .default([]),
    bankAccounts: z
      .array(
        z
          .object({
            id: z.string().min(1).max(50),
            bank: z.string().trim().min(1).max(100),
            accountName: z.string().trim().min(1).max(200),
            accountNumber: z.string().trim().min(1).max(50),
          })
          .strict(),
      )
      .max(10)
      .default([]),
    logoFileId: z.uuid().nullable().default(null),
    footer: z.string().trim().max(1000).default(""),
    accent: z
      .string()
      .regex(/^#[0-9a-fA-F]{6}$/)
      .default("#5639ce"),
    numbering: z
      .array(
        z
          .object({
            type: z.enum(supportedDocumentCodes),
            prefix: z.string().regex(/^[A-Z0-9_-]{1,20}$/),
            padding: z.number().int().min(3).max(8),
            includeYear: z.boolean(),
          })
          .strict(),
      )
      .max(18)
      .default([]),
  })
  .strict()
  .refine(
    (v) =>
      new Set(v.bankAccounts.map((n) => n.id)).size === v.bankAccounts.length &&
      new Set(v.templates.map((n) => n.type)).size === v.templates.length &&
      new Set(v.numbering.map((n) => n.type)).size === v.numbering.length &&
      new Set(v.numbering.map((n) => n.prefix)).size === v.numbering.length,
    "Duplicate numbering configuration",
  );
export type OrganizationDocumentSettings = z.infer<
  typeof organizationDocumentSettingsSchema
>;

export function documentPartyKind(
  type: string,
): "customer" | "supplier" | undefined {
  if (["PR", "RFQ", "PO", "GRN", "BILL", "PV"].includes(type))
    return "supplier";
  if (
    ["QTN", "SO", "DN", "BN", "INV", "REC", "TAX", "CN", "DBN"].includes(type)
  )
    return "customer";
  return undefined;
}
