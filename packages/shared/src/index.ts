export * from "@pom/shared/payroll";
import { z } from "zod";
export const locales = ["th", "en", "zh-CN"] as const;
export type Locale = (typeof locales)[number];
export const categories = [
  "sales",
  "purchasing",
  "finance",
  "general",
] as const;
export type Category = (typeof categories)[number];
export const documentTypes = [
  { code: "QTN", category: "sales" },
  { code: "SO", category: "sales" },
  { code: "DN", category: "sales" },
  { code: "BN", category: "sales" },
  { code: "INV", category: "sales" },
  { code: "REC", category: "sales" },
  { code: "PR", category: "purchasing" },
  { code: "RFQ", category: "purchasing" },
  { code: "PO", category: "purchasing" },
  { code: "GRN", category: "purchasing" },
  { code: "BILL", category: "purchasing" },
  { code: "PV", category: "finance" },
  { code: "TAX", category: "finance" },
  { code: "CN", category: "finance" },
  { code: "DBN", category: "finance" },
  { code: "WHT", category: "finance" },
  { code: "AR", category: "general" },
  { code: "CON", category: "general" },
] as const;
export type DocumentCode = (typeof documentTypes)[number]["code"];
export type Action =
  | "view"
  | "create"
  | "delete"
  | "edit"
  | "cancel"
  | "submit"
  | "approve"
  | "reject"
  | "export"
  | "configure";
export interface AccessContext {
  enabled: readonly string[];
  grants: readonly string[];
  denied?: readonly string[];
}
export function can(
  access: AccessContext,
  resource: string,
  action: Action = "view",
): boolean {
  const key = `${resource}:${action}`;
  return (
    access.enabled.includes(resource) &&
    !access.denied?.includes(key) &&
    access.grants.includes(key)
  );
}
export function visibleTypes(access: AccessContext, action: Action = "view") {
  return documentTypes.filter((type) => can(access, type.code, action));
}
export const foundationSchema = z.object({
  status: z.literal("ok"),
  service: z.literal("pom-flow-api"),
  database: z.enum(["not_configured", "configured_unverified"]),
  phase: z.literal(1),
});
export type FoundationStatus = z.infer<typeof foundationSchema>;
export interface DashboardDocument {
  number: string;
  type: DocumentCode;
  party: string;
  amount: string;
  status:
    | "draft"
    | "pending"
    | "unpaid"
    | "approved"
    | "completed"
    | "active"
    | "rejected"
    | "cancelled";
  updatedAt: string;
}

const membershipSchema = z.object({
  organizationId: z.uuid(),
  name: z.string(),
  roleId: z.uuid(),
  roleName: z.string(),
  roleKey: z.string().nullable().optional(),
});
export const sessionSchema = z.object({
  user: z.object({
    id: z.uuid(),
    email: z.string(),
    mustChangePassword: z.boolean().default(false),
    isPlatformOwner: z.boolean().default(false),
  }),
  organizations: z.array(membershipSchema),
  activeOrganization: membershipSchema
    .extend({ enabled: z.array(z.string()), grants: z.array(z.string()) })
    .nullable(),
  csrfToken: z.string(),
  expiresAt: z.string(),
});
export type SessionInfo = z.infer<typeof sessionSchema>;

export const assignableRoleKeys = [
  "admin",
  "sales",
  "purchasing",
  "approver",
  "viewer",
] as const;
export type RoleKey = "owner" | (typeof assignableRoleKeys)[number];
export function canManageMembers(roleKey: string | null | undefined) {
  return roleKey === "owner" || roleKey === "admin";
}
export const roleTemplates = {
  admin: [
    "dashboard:view",
    "documents:view",
    "approvals:view",
    "settings:view",
    "settings:configure",
    "master:view",
    "master:create",
    "master:edit",
    "master:delete",
    "payments:view",
    "payments:create",
    "payments:cancel",
    ...documentTypes.flatMap((t) =>
      [
        "view",
        "create",
        "edit",
        "delete",
        "cancel",
        "submit",
        "approve",
        "reject",
        "export",
      ].map((action) => `${t.code}:${action}`),
    ),
  ],
  sales: [
    "payments:view",
    "master:view",
    "master:create",
    "master:edit",
    "dashboard:view",
    "documents:view",
    ...["QTN", "SO", "DN", "BN", "INV", "REC"].flatMap((code) =>
      ["view", "create", "edit", "delete", "cancel", "submit", "export"].map(
        (action) => `${code}:${action}`,
      ),
    ),
  ],
  purchasing: [
    "payments:view",
    "master:view",
    "master:create",
    "master:edit",
    "dashboard:view",
    "documents:view",
    ...["PR", "RFQ", "PO", "GRN", "BILL"].flatMap((code) =>
      ["view", "create", "edit", "delete", "cancel", "submit", "export"].map(
        (action) => `${code}:${action}`,
      ),
    ),
  ],
  approver: [
    "dashboard:view",
    "documents:view",
    "approvals:view",
    ...documentTypes.flatMap((t) =>
      ["view", "approve", "reject", "export"].map(
        (action) => `${t.code}:${action}`,
      ),
    ),
  ],
  viewer: [
    "dashboard:view",
    "documents:view",
    ...documentTypes.map((t) => `${t.code}:view`),
  ],
} as const;

export const documentLabels: Record<Locale, Record<DocumentCode, string>> = {
  th: {
    SO: "ใบสั่งขาย",
    DN: "ใบส่งสินค้า",
    BN: "ใบวางบิล",
    RFQ: "ใบขอใบเสนอราคา",
    QTN: "ใบเสนอราคา",
    INV: "ใบแจ้งหนี้",
    REC: "ใบเสร็จรับเงิน",
    PR: "ใบขอซื้อ",
    PO: "ใบสั่งซื้อ",
    GRN: "ใบรับสินค้า",
    BILL: "ใบวางบิลผู้ขาย",
    PV: "ใบสำคัญจ่าย",
    TAX: "ใบกำกับภาษี",
    CN: "ใบลดหนี้",
    DBN: "ใบเพิ่มหนี้",
    WHT: "หนังสือรับรองหัก ณ ที่จ่าย",
    AR: "ใบขออนุมัติ",
    CON: "สัญญา",
  },
  en: {
    SO: "Sales order",
    DN: "Delivery note",
    BN: "Billing note",
    RFQ: "Request for quotation",
    QTN: "Quotation",
    INV: "Invoice",
    REC: "Receipt",
    PR: "Purchase request",
    PO: "Purchase order",
    GRN: "Goods receipt",
    BILL: "Supplier bill",
    PV: "Payment voucher",
    TAX: "Tax invoice",
    CN: "Credit note",
    DBN: "Debit note",
    WHT: "Withholding certificate",
    AR: "Approval request",
    CON: "Contract",
  },
  "zh-CN": {
    SO: "销售订单",
    DN: "送货单",
    BN: "客户结算单",
    RFQ: "询价单",
    QTN: "报价单",
    INV: "账单",
    REC: "收据",
    PR: "采购申请",
    PO: "采购订单",
    GRN: "收货单",
    BILL: "供应商账单",
    PV: "付款凭证",
    TAX: "税务发票",
    CN: "贷项通知单",
    DBN: "借项通知单",
    WHT: "预扣税证明",
    AR: "审批申请",
    CON: "合同",
  },
};
