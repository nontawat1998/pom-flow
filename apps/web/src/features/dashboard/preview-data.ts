import type { AccessContext, DashboardDocument } from "@pom/shared";
import { documentTypes } from "@pom/shared";
export type PreviewRole = "admin" | "employee" | "manager";
export function previewAccess(role: PreviewRole): AccessContext {
  const resources =
    role === "admin"
      ? [
          "dashboard",
          "documents",
          "approvals",
          "master",
          "settings",
          ...documentTypes.map((d) => d.code),
        ]
      : role === "employee"
        ? ["dashboard", "documents", "QTN", "INV"]
        : ["dashboard", "documents", "approvals", "PR", "PO", "GRN", "BILL"];
  return {
    enabled: resources,
    grants: resources.flatMap((r) => [
      `${r}:view`,
      ...(!["INV", "dashboard", "documents", "master", "settings"].includes(r)
        ? [`${r}:create`]
        : []),
      ...(r === "approvals" ? [`${r}:approve`] : []),
      ...(r === "settings" ? [`${r}:configure`] : []),
    ]),
  };
}
export const previewDocuments: DashboardDocument[] = [
  {
    number: "PO-008427",
    type: "PO",
    party: "Apex Supplies Co.",
    amount: "24500.00",
    status: "pending",
    updatedAt: "2026-11-09T10:24:00+07:00",
  },
  {
    number: "INV-003776",
    type: "INV",
    party: "Brightview Ltd.",
    amount: "12640.00",
    status: "unpaid",
    updatedAt: "2026-11-09T09:17:00+07:00",
  },
  {
    number: "QTN-004981",
    type: "QTN",
    party: "Northside Retail",
    amount: "18900.00",
    status: "approved",
    updatedAt: "2026-11-08T16:36:00+07:00",
  },
  {
    number: "GRN-000563",
    type: "GRN",
    party: "Evergreen Solutions",
    amount: "45000.00",
    status: "completed",
    updatedAt: "2026-11-07T11:02:00+07:00",
  },
  {
    number: "CON-000215",
    type: "CON",
    party: "Evergreen Solutions",
    amount: "450000.00",
    status: "active",
    updatedAt: "2026-11-05T14:20:00+07:00",
  },
  {
    number: "AR-000122",
    type: "AR",
    party: "Pomeranian Labs Co., Ltd.",
    amount: "50000.00",
    status: "pending",
    updatedAt: "2026-11-09T08:20:00+07:00",
  },
];
export const monthlyData = [
  190, 370, 320, 490, 390, 490, 600, 510, 620, 720, 570, 580,
].map((count, index) => ({
  month: index,
  count,
  bar: Math.round(count * 0.85),
  value: count * 850,
}));
export const distribution = [
  { key: "sales", value: 38 },
  { key: "purchasing", value: 24 },
  { key: "finance", value: 18 },
  { key: "general", value: 12 },
  { key: "other", value: 8 },
] as const;
