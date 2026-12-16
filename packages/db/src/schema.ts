import { sql } from "drizzle-orm";
import {
  pgTable,
  uuid,
  text,
  timestamp,
  boolean,
  primaryKey,
  uniqueIndex,
  jsonb,
  foreignKey,
  index,
  unique,
  integer,
  numeric,
  date,
  check,
  customType,
} from "drizzle-orm/pg-core";
export const attendanceShifts = pgTable(
  "attendance_shifts",
  {
    id: uuid().primaryKey().defaultRandom(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id),
    start: timestamp("started_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    end: timestamp("ended_at", { withTimezone: true }),
  },
  (t) => [
    index("attendance_by_member").on(t.organizationId, t.userId, t.start),
    uniqueIndex("attendance_open_member")
      .on(t.organizationId, t.userId)
      .where(sql`${t.end} is null`),
    check("attendance_order", sql`${t.end} >= ${t.start}`),
  ],
);
export const payrollPeriods = pgTable(
  "payroll_periods",
  {
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id),
    month: text().notNull(),
    rules: jsonb().notNull(),
    statement: jsonb(),
    revision: integer().notNull().default(1),
    updatedBy: uuid("updated_by")
      .notNull()
      .references(() => users.id),
  },
  (t) => [primaryKey({ columns: [t.organizationId, t.userId, t.month] })],
);
const binary = customType<{ data: Buffer; driverData: Buffer }>({
  dataType: () => "bytea",
});
export const users = pgTable("users", {
  id: uuid().primaryKey().defaultRandom(),
  email: text().notNull().unique(),
  passwordHash: text("password_hash").notNull(),
  mustChangePassword: boolean("must_change_password").notNull().default(false),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});
export interface OrganizationDocumentSettings {
  templates?: {
    type: string;
    layout: "standard" | "compact";
    showBanks: boolean;
    showHistory: boolean;
    footer: string;
  }[];
  bankAccounts: {
    id: string;
    bank: string;
    accountName: string;
    accountNumber: string;
  }[];
  logoFileId: string | null;
  footer: string;
  accent: string;
  numbering: {
    type: string;
    prefix: string;
    padding: number;
    includeYear: boolean;
  }[];
}
export interface IssuerProfile {
  legalName: string;
  address: string;
  taxId: string;
  branch: string;
  phone: string;
  email: string;
}
export const organizations = pgTable("organizations", {
  id: uuid().primaryKey().defaultRandom(),
  name: text().notNull(),
  profile: jsonb().$type<IssuerProfile>(),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});
export const roles = pgTable(
  "roles",
  {
    id: uuid().primaryKey().defaultRandom(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id),
    name: text().notNull(),
    systemKey: text("system_key"),
  },
  (t) => [
    uniqueIndex("roles_org_system_key").on(t.organizationId, t.systemKey),
    uniqueIndex("roles_org_name").on(t.organizationId, t.name),
    uniqueIndex("roles_org_id").on(t.organizationId, t.id),
  ],
);
export const members = pgTable(
  "organization_members",
  {
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id),
    active: boolean().notNull().default(true),
    roleId: uuid("role_id").notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.organizationId, t.userId] }),
    foreignKey({
      columns: [t.organizationId, t.roleId],
      foreignColumns: [roles.organizationId, roles.id],
    }),
  ],
);
export const rolePermissions = pgTable(
  "role_permissions",
  {
    roleId: uuid("role_id")
      .notNull()
      .references(() => roles.id),
    resource: text().notNull(),
    action: text().notNull(),
  },
  (t) => [primaryKey({ columns: [t.roleId, t.resource, t.action] })],
);
export const organizationFeatures = pgTable(
  "organization_features",
  {
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id),
    resource: text().notNull(),
    enabled: boolean().notNull().default(false),
  },
  (t) => [primaryKey({ columns: [t.organizationId, t.resource] })],
);
export const preferences = pgTable("user_preferences", {
  userId: uuid("user_id")
    .primaryKey()
    .references(() => users.id),
  preferences: jsonb()
    .$type<{ locale?: "th" | "en" | "zh-CN" }>()
    .notNull()
    .default({}),
});

export const sessions = pgTable(
  "sessions",
  {
    tokenHash: text("token_hash").primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id),
    activeOrganizationId: uuid("active_organization_id").references(
      () => organizations.id,
    ),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    index("sessions_user").on(t.userId),
    index("sessions_expiry").on(t.expiresAt),
  ],
);
export const auditLogs = pgTable(
  "audit_logs",
  {
    id: uuid().primaryKey().defaultRandom(),
    organizationId: uuid("organization_id").references(() => organizations.id),
    actorId: uuid("actor_id")
      .notNull()
      .references(() => users.id),
    action: text().notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [index("audit_org_date").on(t.organizationId, t.createdAt)],
);

export const parties = pgTable(
  "parties",
  {
    id: uuid().primaryKey().defaultRandom(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id),
    kind: text().notNull(),
    name: text().notNull(),
    profile: jsonb().$type<IssuerProfile>().notNull(),
    creditDays: integer("credit_days").notNull().default(0),
    active: boolean().notNull().default(true),
    revision: integer().notNull().default(1),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    unique("party_org_id").on(t.organizationId, t.id),
    index("party_org_name").on(t.organizationId, t.name),
    check("party_kind", sql`${t.kind} in ('customer','supplier','both')`),
  ],
);
export const catalogItems = pgTable(
  "catalog_items",
  {
    id: uuid().primaryKey().defaultRandom(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id),
    sku: text().notNull(),
    name: text().notNull(),
    description: text().notNull().default(""),
    kind: text().notNull(),
    unit: text().notNull(),
    unitPrice: numeric("unit_price", { precision: 16, scale: 2 }).notNull(),
    active: boolean().notNull().default(true),
    revision: integer().notNull().default(1),
  },
  (t) => [
    unique("catalog_org_id").on(t.organizationId, t.id),
    unique("catalog_org_sku").on(t.organizationId, t.sku),
    check("catalog_price", sql`${t.unitPrice}>=0`),
    check("catalog_kind", sql`${t.kind} in ('product','service')`),
  ],
);
export const organizationDocumentSettings = pgTable(
  "organization_document_settings",
  {
    organizationId: uuid("organization_id")
      .primaryKey()
      .references(() => organizations.id),
    settings: jsonb().$type<OrganizationDocumentSettings>().notNull(),
    revision: integer().notNull().default(1),
  },
);

export const paymentRecords = pgTable(
  "payment_records",
  {
    id: uuid().primaryKey().defaultRandom(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id),
    direction: text().notNull(),
    date: date().notNull(),
    amount: numeric({ precision: 16, scale: 2 }).notNull(),
    method: text().notNull(),
    reference: text().notNull().default(""),
    remarks: text().notNull().default(""),
    status: text().notNull().default("active"),
    createdBy: uuid("created_by")
      .notNull()
      .references(() => users.id),
    idempotencyKey: uuid("idempotency_key").notNull(),
    requestHash: text("request_hash").notNull(),
    reversedBy: uuid("reversed_by").references(() => users.id),
    reversalReason: text("reversal_reason"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    unique("payment_org_id").on(t.organizationId, t.id),
    unique("payment_request").on(
      t.organizationId,
      t.createdBy,
      t.idempotencyKey,
    ),
    check(
      "payment_values",
      sql`${t.amount}>0 and ${t.direction} in ('in','out') and ${t.status} in ('active','reversed')`,
    ),
  ],
);

export const recoveryRequests = pgTable("recovery_requests", {
  userId: uuid("user_id")
    .primaryKey()
    .references(() => users.id),
  requestedAt: timestamp("requested_at", { withTimezone: true })
    .defaultNow()
    .notNull(),
});

export const documentSequences = pgTable(
  "document_sequences",
  {
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id),
    type: text().notNull(),
    year: integer().notNull(),
    value: integer().notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.organizationId, t.type, t.year] }),
    check("sequence_positive", sql`${t.value}>0`),
  ],
);
export const documents = pgTable(
  "documents",
  {
    id: uuid().primaryKey().defaultRandom(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id),
    type: text().notNull(),
    number: text().notNull(),
    date: date().notNull(),
    replacesId: uuid("replaces_id"),
    voidReason: text("void_reason"),
    sourceDocumentId: uuid("source_document_id"),
    paymentRecordId: uuid("payment_record_id"),
    partyId: uuid("party_id"),
    partySnapshot: jsonb("party_snapshot").$type<IssuerProfile>(),
    details: jsonb().$type<Record<string, unknown>>().notNull().default({}),
    settingsSnapshot:
      jsonb("settings_snapshot").$type<OrganizationDocumentSettings>(),
    withholding: numeric({ precision: 16, scale: 2 }).notNull().default("0"),
    netPayable: numeric("net_payable", { precision: 16, scale: 2 })
      .notNull()
      .default("0"),
    party: text().notNull(),
    reference: text().notNull().default(""),
    remarks: text().notNull().default(""),
    status: text().notNull().default("draft"),
    revision: integer().notNull().default(1),
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
    issuer: jsonb().$type<IssuerProfile>(),
    outputLocale: text("output_locale").notNull().default("th"),
    currency: text().notNull().default("THB"),
    taxRate: numeric("tax_rate", { precision: 5, scale: 2 }).notNull(),
    subtotal: numeric({ precision: 16, scale: 2 }).notNull(),
    tax: numeric({ precision: 16, scale: 2 }).notNull(),
    total: numeric({ precision: 16, scale: 2 }).notNull(),
    createdBy: uuid("created_by")
      .notNull()
      .references(() => users.id),
    idempotencyKey: uuid("idempotency_key").notNull(),
    requestHash: text("request_hash").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    foreignKey({
      columns: [t.organizationId, t.sourceDocumentId],
      foreignColumns: [t.organizationId, t.id],
    }),
    foreignKey({
      columns: [t.organizationId, t.paymentRecordId],
      foreignColumns: [paymentRecords.organizationId, paymentRecords.id],
    }),
    uniqueIndex("document_payment_receipt")
      .on(t.organizationId, t.type, t.paymentRecordId, t.sourceDocumentId)
      .where(
        sql`${t.paymentRecordId} is not null and ${t.deletedAt} is null and ${t.status}<>'cancelled'`,
      ),
    foreignKey({
      columns: [t.organizationId, t.partyId],
      foreignColumns: [parties.organizationId, parties.id],
    }),
    foreignKey({
      columns: [t.organizationId, t.replacesId],
      foreignColumns: [t.organizationId, t.id],
    }),
    unique("document_replaces").on(t.organizationId, t.replacesId),
    uniqueIndex("documents_org_number").on(t.organizationId, t.number),
    uniqueIndex("documents_org_id").on(t.organizationId, t.id),
    uniqueIndex("documents_request").on(
      t.organizationId,
      t.createdBy,
      t.idempotencyKey,
    ),
    index("documents_org_date").on(t.organizationId, t.date, t.createdAt),
    check(
      "documents_status",
      sql`${t.status} in ('draft','pending','approved','rejected','cancelled','completed')`,
    ),
    check(
      "documents_nonnegative",
      sql`${t.total}>=0 and ${t.subtotal}>=0 and ${t.tax}>=0`,
    ),
  ],
);
export const documentItems = pgTable(
  "document_items",
  {
    id: uuid().primaryKey().defaultRandom(),
    organizationId: uuid("organization_id").notNull(),
    documentId: uuid("document_id").notNull(),
    productId: uuid("product_id"),
    sku: text().notNull().default(""),
    unit: text().notNull().default(""),
    position: integer().notNull(),
    description: text().notNull(),
    quantity: numeric({ precision: 9, scale: 3 }).notNull(),
    unitPrice: numeric("unit_price", { precision: 16, scale: 2 }).notNull(),
    discount: numeric({ precision: 16, scale: 2 }).notNull(),
    total: numeric({ precision: 16, scale: 2 }).notNull(),
  },
  (t) => [
    foreignKey({
      columns: [t.organizationId, t.documentId],
      foreignColumns: [documents.organizationId, documents.id],
    }),
    unique("document_item_org_id").on(t.organizationId, t.id),
    unique("document_item_parent_id").on(t.organizationId, t.documentId, t.id),
    foreignKey({
      columns: [t.organizationId, t.productId],
      foreignColumns: [catalogItems.organizationId, catalogItems.id],
    }),
    uniqueIndex("document_item_position").on(t.documentId, t.position),
    check(
      "document_item_values",
      sql`${t.quantity}>0 and ${t.unitPrice}>=0 and ${t.discount}>=0 and ${t.total}>=0`,
    ),
  ],
);

export const approvalNotifications = pgTable(
  "approval_notifications",
  {
    id: uuid().primaryKey().defaultRandom(),
    organizationId: uuid("organization_id").notNull(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id),
    documentId: uuid("document_id").notNull(),
    event: text().notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    readAt: timestamp("read_at", { withTimezone: true }),
  },
  (t) => [
    foreignKey({
      columns: [t.organizationId, t.documentId],
      foreignColumns: [documents.organizationId, documents.id],
    }),
    index("notifications_recipient").on(
      t.organizationId,
      t.userId,
      t.createdAt,
    ),
  ],
);

export const stockMovements = pgTable(
  "stock_movements",
  {
    id: uuid().primaryKey().defaultRandom(),
    organizationId: uuid("organization_id").notNull(),
    documentId: uuid("document_id").notNull(),
    itemId: uuid("item_id").notNull(),
    productId: uuid("product_id").notNull(),
    unit: text().notNull(),
    quantity: numeric({ precision: 9, scale: 3 }).notNull(),
    reversal: boolean().default(false).notNull(),
    postedAt: timestamp("posted_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (t) => [
    foreignKey({
      columns: [t.organizationId, t.documentId, t.itemId],
      foreignColumns: [
        documentItems.organizationId,
        documentItems.documentId,
        documentItems.id,
      ],
    }),
    foreignKey({
      columns: [t.organizationId, t.productId],
      foreignColumns: [catalogItems.organizationId, catalogItems.id],
    }),
    unique("stock_item_posting").on(t.itemId, t.reversal),
    index("stock_product_posted").on(t.organizationId, t.productId, t.postedAt),
  ],
);

export const workflowDefinitions = pgTable(
  "workflow_definitions",
  {
    id: uuid().primaryKey().defaultRandom(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id),
    documentType: text("document_type").notNull(),
    name: text().notNull(),
    currentVersion: integer("current_version").notNull(),
    enabled: boolean().notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    unique("workflow_org_id").on(t.organizationId, t.id),
    unique("workflow_org_type").on(t.organizationId, t.documentType),
  ],
);
export const workflowVersions = pgTable(
  "workflow_versions",
  {
    id: uuid().primaryKey().defaultRandom(),
    organizationId: uuid("organization_id").notNull(),
    definitionId: uuid("definition_id").notNull(),
    version: integer().notNull(),
    steps: jsonb()
      .$type<
        {
          name: string;
          roleId?: string;
          userId?: string;
          minimum?: string;
          parallel?: boolean;
        }[]
      >()
      .notNull(),
    createdBy: uuid("created_by")
      .notNull()
      .references(() => users.id),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    unique("workflow_version_org_id").on(t.organizationId, t.id),
    unique("workflow_definition_version").on(t.definitionId, t.version),
    foreignKey({
      columns: [t.organizationId, t.definitionId],
      foreignColumns: [
        workflowDefinitions.organizationId,
        workflowDefinitions.id,
      ],
    }),
  ],
);
export const workflowInstances = pgTable(
  "workflow_instances",
  {
    id: uuid().primaryKey().defaultRandom(),
    organizationId: uuid("organization_id").notNull(),
    documentId: uuid("document_id").notNull(),
    versionId: uuid("version_id").notNull(),
    step: integer().notNull().default(0),
    status: text().notNull().default("pending"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    unique("workflow_instance_org_id").on(t.organizationId, t.id),
    uniqueIndex("workflow_pending_document")
      .on(t.documentId)
      .where(sql`${t.status}='pending'`),
    foreignKey({
      columns: [t.organizationId, t.documentId],
      foreignColumns: [documents.organizationId, documents.id],
    }),
    foreignKey({
      columns: [t.organizationId, t.versionId],
      foreignColumns: [workflowVersions.organizationId, workflowVersions.id],
    }),
    check(
      "workflow_instance_status",
      sql`${t.status} in ('pending','approved','rejected','returned','cancelled')`,
    ),
  ],
);
export const approvalActions = pgTable(
  "approval_actions",
  {
    id: uuid().primaryKey().defaultRandom(),
    organizationId: uuid("organization_id").notNull(),
    instanceId: uuid("instance_id").notNull(),
    step: integer().notNull(),
    actorId: uuid("actor_id")
      .notNull()
      .references(() => users.id),
    action: text().notNull(),
    comment: text().notNull().default(""),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    unique("workflow_step_decision").on(t.instanceId, t.step),
    foreignKey({
      columns: [t.organizationId, t.instanceId],
      foreignColumns: [workflowInstances.organizationId, workflowInstances.id],
    }),
    check(
      "approval_action_valid",
      sql`${t.action} in ('approve','reject','return')`,
    ),
  ],
);

export const documentLinks = pgTable(
  "document_links",
  {
    id: uuid().primaryKey().defaultRandom(),
    position: integer().notNull().default(0),
    organizationId: uuid("organization_id").notNull(),
    sourceDocumentId: uuid("source_document_id").notNull(),
    targetDocumentId: uuid("target_document_id").notNull(),
    sourceItemId: uuid("source_item_id").notNull(),
    quantity: numeric({ precision: 9, scale: 3 }).notNull(),
  },
  (t) => [
    foreignKey({
      columns: [t.organizationId, t.sourceDocumentId],
      foreignColumns: [documents.organizationId, documents.id],
    }),
    foreignKey({
      columns: [t.organizationId, t.targetDocumentId],
      foreignColumns: [documents.organizationId, documents.id],
    }),
    foreignKey({
      columns: [t.organizationId, t.sourceDocumentId, t.sourceItemId],
      foreignColumns: [
        documentItems.organizationId,
        documentItems.documentId,
        documentItems.id,
      ],
    }),
    unique("link_target_item").on(t.targetDocumentId, t.sourceItemId),
    unique("link_target_position").on(t.targetDocumentId, t.position),
    check("link_quantity", sql`${t.quantity}>0`),
    index("link_source").on(t.organizationId, t.sourceDocumentId),
  ],
);
export const paymentAllocations = pgTable(
  "payment_allocations",
  {
    organizationId: uuid("organization_id").notNull(),
    paymentId: uuid("payment_id").notNull(),
    documentId: uuid("document_id").notNull(),
    amount: numeric({ precision: 16, scale: 2 }).notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.paymentId, t.documentId] }),
    foreignKey({
      columns: [t.organizationId, t.paymentId],
      foreignColumns: [paymentRecords.organizationId, paymentRecords.id],
    }),
    foreignKey({
      columns: [t.organizationId, t.documentId],
      foreignColumns: [documents.organizationId, documents.id],
    }),
    check("allocation_positive", sql`${t.amount}>0`),
    index("allocation_document").on(t.organizationId, t.documentId),
  ],
);
export const privateFiles = pgTable(
  "private_files",
  {
    id: uuid().primaryKey().defaultRandom(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id),
    documentId: uuid("document_id"),
    kind: text().notNull(),
    name: text().notNull(),
    mime: text().notNull(),
    size: integer().notNull(),
    storageKey: text("storage_key").notNull().unique(),
    createdBy: uuid("created_by")
      .notNull()
      .references(() => users.id),
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    unique("file_org_id").on(t.organizationId, t.id),
    foreignKey({
      columns: [t.organizationId, t.documentId],
      foreignColumns: [documents.organizationId, documents.id],
    }),
    check("file_kind", sql`${t.kind} in ('attachment','logo','signature')`),
    check("file_size", sql`${t.size}>0 and ${t.size}<=5242880`),
  ],
);

export const privateFileContents = pgTable("private_file_contents", {
  storageKey: text("storage_key")
    .primaryKey()
    .references(() => privateFiles.storageKey),
  bytes: binary("bytes").notNull(),
});
export const memberSignatures = pgTable(
  "member_signatures",
  {
    organizationId: uuid("organization_id").notNull(),
    userId: uuid("user_id").notNull(),
    fileId: uuid("file_id").notNull(),
    name: text().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.organizationId, t.userId] }),
    foreignKey({
      columns: [t.organizationId, t.userId],
      foreignColumns: [members.organizationId, members.userId],
    }).onDelete("cascade"),
    foreignKey({
      columns: [t.organizationId, t.fileId],
      foreignColumns: [privateFiles.organizationId, privateFiles.id],
    }),
    check("member_signature_name", sql`length(${t.name}) between 1 and 120`),
  ],
);
export const documentSignatures = pgTable(
  "document_signatures",
  {
    id: uuid().primaryKey().defaultRandom(),
    organizationId: uuid("organization_id").notNull(),
    documentId: uuid("document_id").notNull(),
    instanceId: uuid("instance_id").notNull(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id),
    fileId: uuid("file_id").notNull(),
    name: text().notNull(),
    kind: text().notNull(),
    step: integer().notNull(),
    signedAt: timestamp("signed_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [
    foreignKey({
      columns: [t.organizationId, t.documentId],
      foreignColumns: [documents.organizationId, documents.id],
    }),
    foreignKey({
      columns: [t.organizationId, t.instanceId],
      foreignColumns: [workflowInstances.organizationId, workflowInstances.id],
    }),
    foreignKey({
      columns: [t.organizationId, t.fileId],
      foreignColumns: [privateFiles.organizationId, privateFiles.id],
    }),
    unique("document_signature_step").on(t.instanceId, t.kind, t.step),
    check("document_signature_kind", sql`${t.kind} in ('creator','approver')`),
    check("document_signature_step_nonnegative", sql`${t.step}>=0`),
  ],
);

export const memberProfiles = pgTable(
  "member_profiles",
  {
    organizationId: uuid("organization_id").notNull(),
    userId: uuid("user_id").notNull(),
    firstName: text("first_name").notNull(),
    lastName: text("last_name").notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.organizationId, t.userId] }),
    foreignKey({
      columns: [t.organizationId, t.userId],
      foreignColumns: [members.organizationId, members.userId],
    }).onDelete("cascade"),
  ],
);

export const workEvents = pgTable(
  "work_events",
  {
    id: uuid().primaryKey().defaultRandom(),
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id),
    userId: uuid("user_id").references(() => users.id),
    day: date().notNull(),
    kind: text().notNull(),
    note: text().notNull(),
    minutes: integer().notNull(),
    status: text().notNull(),
    createdBy: uuid("created_by")
      .notNull()
      .references(() => users.id),
    reviewedBy: uuid("reviewed_by").references(() => users.id),
    createdAt: timestamp("created_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
    reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
  },
  (t) => [
    index("work_events_month").on(t.organizationId, t.day, t.userId),
    check("work_event_scope", sql`(${t.kind}='holiday')=(${t.userId} is null)`),
  ],
);
export const warehouses = pgTable(
  "warehouses",
  {
    organizationId: uuid("organization_id")
      .notNull()
      .references(() => organizations.id),
    name: text().notNull(),
    minimum: numeric({ precision: 12, scale: 3 }).notNull(),
  },
  (t) => [primaryKey({ columns: [t.organizationId, t.name] })],
);
