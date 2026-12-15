CREATE TABLE "catalog_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"sku" text NOT NULL,
	"name" text NOT NULL,
	"description" text DEFAULT '' NOT NULL,
	"kind" text NOT NULL,
	"unit" text NOT NULL,
	"unit_price" numeric(16, 2) NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"revision" integer DEFAULT 1 NOT NULL,
	CONSTRAINT "catalog_org_id" UNIQUE("organization_id","id"),
	CONSTRAINT "catalog_org_sku" UNIQUE("organization_id","sku"),
	CONSTRAINT "catalog_price" CHECK ("catalog_items"."unit_price">=0),
	CONSTRAINT "catalog_kind" CHECK ("catalog_items"."kind" in ('product','service'))
);
--> statement-breakpoint
CREATE TABLE "document_links" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"source_document_id" uuid NOT NULL,
	"target_document_id" uuid NOT NULL,
	"source_item_id" uuid NOT NULL,
	"quantity" numeric(9, 3) NOT NULL,
	CONSTRAINT "link_target_item" UNIQUE("target_document_id","source_item_id"),
	CONSTRAINT "link_quantity" CHECK ("document_links"."quantity">0)
);
--> statement-breakpoint
CREATE TABLE "organization_document_settings" (
	"organization_id" uuid PRIMARY KEY NOT NULL,
	"settings" jsonb NOT NULL,
	"revision" integer DEFAULT 1 NOT NULL
);
--> statement-breakpoint
CREATE TABLE "parties" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"name" text NOT NULL,
	"profile" jsonb NOT NULL,
	"credit_days" integer DEFAULT 0 NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"revision" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "party_org_id" UNIQUE("organization_id","id"),
	CONSTRAINT "party_kind" CHECK ("parties"."kind" in ('customer','supplier','both'))
);
--> statement-breakpoint
CREATE TABLE "payment_allocations" (
	"organization_id" uuid NOT NULL,
	"payment_id" uuid NOT NULL,
	"document_id" uuid NOT NULL,
	"amount" numeric(16, 2) NOT NULL,
	CONSTRAINT "payment_allocations_payment_id_document_id_pk" PRIMARY KEY("payment_id","document_id"),
	CONSTRAINT "allocation_positive" CHECK ("payment_allocations"."amount">0)
);
--> statement-breakpoint
CREATE TABLE "payment_records" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"direction" text NOT NULL,
	"date" date NOT NULL,
	"amount" numeric(16, 2) NOT NULL,
	"method" text NOT NULL,
	"reference" text DEFAULT '' NOT NULL,
	"remarks" text DEFAULT '' NOT NULL,
	"status" text DEFAULT 'active' NOT NULL,
	"created_by" uuid NOT NULL,
	"idempotency_key" uuid NOT NULL,
	"request_hash" text NOT NULL,
	"reversed_by" uuid,
	"reversal_reason" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "payment_org_id" UNIQUE("organization_id","id"),
	CONSTRAINT "payment_request" UNIQUE("organization_id","created_by","idempotency_key"),
	CONSTRAINT "payment_values" CHECK ("payment_records"."amount">0 and "payment_records"."direction" in ('in','out') and "payment_records"."status" in ('active','reversed'))
);
--> statement-breakpoint
CREATE TABLE "private_files" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"document_id" uuid,
	"kind" text NOT NULL,
	"name" text NOT NULL,
	"mime" text NOT NULL,
	"size" integer NOT NULL,
	"storage_key" text NOT NULL,
	"created_by" uuid NOT NULL,
	"deleted_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "private_files_storage_key_unique" UNIQUE("storage_key"),
	CONSTRAINT "file_org_id" UNIQUE("organization_id","id"),
	CONSTRAINT "file_kind" CHECK ("private_files"."kind" in ('attachment','logo')),
	CONSTRAINT "file_size" CHECK ("private_files"."size">0 and "private_files"."size"<=5242880)
);
--> statement-breakpoint
ALTER TABLE "document_items" ADD COLUMN "product_id" uuid;
--> statement-breakpoint
ALTER TABLE "document_items" ADD COLUMN "sku" text DEFAULT '' NOT NULL;
--> statement-breakpoint
ALTER TABLE "document_items" ADD COLUMN "unit" text DEFAULT '' NOT NULL;
--> statement-breakpoint
ALTER TABLE "documents" ADD COLUMN "party_id" uuid;
--> statement-breakpoint
ALTER TABLE "documents" ADD COLUMN "party_snapshot" jsonb;
--> statement-breakpoint
ALTER TABLE "documents" ADD COLUMN "details" jsonb DEFAULT '{}'::jsonb NOT NULL;
--> statement-breakpoint
ALTER TABLE "documents" ADD COLUMN "settings_snapshot" jsonb;
--> statement-breakpoint
ALTER TABLE "documents" ADD COLUMN "withholding" numeric(16, 2) DEFAULT '0' NOT NULL;
--> statement-breakpoint
ALTER TABLE "documents" ADD COLUMN "net_payable" numeric(16, 2) DEFAULT '0' NOT NULL;
--> statement-breakpoint
ALTER TABLE "organization_members" ADD COLUMN "active" boolean DEFAULT true NOT NULL;
--> statement-breakpoint
ALTER TABLE "catalog_items" ADD CONSTRAINT "catalog_items_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "document_items" ADD CONSTRAINT "document_item_org_id" UNIQUE("organization_id","id");
--> statement-breakpoint
ALTER TABLE "document_links" ADD CONSTRAINT "document_links_organization_id_source_document_id_documents_organization_id_id_fk" FOREIGN KEY ("organization_id","source_document_id") REFERENCES "public"."documents"("organization_id","id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "document_links" ADD CONSTRAINT "document_links_organization_id_target_document_id_documents_organization_id_id_fk" FOREIGN KEY ("organization_id","target_document_id") REFERENCES "public"."documents"("organization_id","id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "document_links" ADD CONSTRAINT "document_links_organization_id_source_item_id_document_items_organization_id_id_fk" FOREIGN KEY ("organization_id","source_item_id") REFERENCES "public"."document_items"("organization_id","id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "organization_document_settings" ADD CONSTRAINT "organization_document_settings_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "parties" ADD CONSTRAINT "parties_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "payment_allocations" ADD CONSTRAINT "payment_allocations_organization_id_payment_id_payment_records_organization_id_id_fk" FOREIGN KEY ("organization_id","payment_id") REFERENCES "public"."payment_records"("organization_id","id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "payment_allocations" ADD CONSTRAINT "payment_allocations_organization_id_document_id_documents_organization_id_id_fk" FOREIGN KEY ("organization_id","document_id") REFERENCES "public"."documents"("organization_id","id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "payment_records" ADD CONSTRAINT "payment_records_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "payment_records" ADD CONSTRAINT "payment_records_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "payment_records" ADD CONSTRAINT "payment_records_reversed_by_users_id_fk" FOREIGN KEY ("reversed_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "private_files" ADD CONSTRAINT "private_files_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "private_files" ADD CONSTRAINT "private_files_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "private_files" ADD CONSTRAINT "private_files_organization_id_document_id_documents_organization_id_id_fk" FOREIGN KEY ("organization_id","document_id") REFERENCES "public"."documents"("organization_id","id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
CREATE INDEX "link_source" ON "document_links" USING btree ("organization_id","source_document_id");
--> statement-breakpoint
CREATE INDEX "party_org_name" ON "parties" USING btree ("organization_id","name");
--> statement-breakpoint
CREATE INDEX "allocation_document" ON "payment_allocations" USING btree ("organization_id","document_id");
--> statement-breakpoint
ALTER TABLE "document_items" ADD CONSTRAINT "document_items_organization_id_product_id_catalog_items_organization_id_id_fk" FOREIGN KEY ("organization_id","product_id") REFERENCES "public"."catalog_items"("organization_id","id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "documents" ADD CONSTRAINT "documents_organization_id_party_id_parties_organization_id_id_fk" FOREIGN KEY ("organization_id","party_id") REFERENCES "public"."parties"("organization_id","id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
-- Business data backfill: old documents retain their previously calculated payable amount.
UPDATE documents SET net_payable=total;

--> statement-breakpoint
INSERT INTO organization_features(organization_id,resource,enabled) SELECT o.id,r.resource,true FROM organizations o CROSS JOIN (VALUES ('dashboard'),('documents'),('approvals'),('master'),('payments'),('settings'),('QTN'),('SO'),('DN'),('BN'),('INV'),('REC'),('PR'),('RFQ'),('PO'),('GRN'),('BILL'),('PV'),('TAX'),('CN'),('DBN'),('WHT'),('AR'),('CON')) AS r(resource) ON CONFLICT DO NOTHING;

--> statement-breakpoint
INSERT INTO role_permissions(role_id,resource,action) SELECT roles.id,g.resource,g.action FROM roles CROSS JOIN (VALUES ('dashboard','view'),('dashboard','create'),('dashboard','edit'),('dashboard','delete'),('dashboard','cancel'),('dashboard','submit'),('dashboard','approve'),('dashboard','reject'),('dashboard','export'),('dashboard','configure'),('documents','view'),('documents','create'),('documents','edit'),('documents','delete'),('documents','cancel'),('documents','submit'),('documents','approve'),('documents','reject'),('documents','export'),('documents','configure'),('approvals','view'),('approvals','create'),('approvals','edit'),('approvals','delete'),('approvals','cancel'),('approvals','submit'),('approvals','approve'),('approvals','reject'),('approvals','export'),('approvals','configure'),('master','view'),('master','create'),('master','edit'),('master','delete'),('master','cancel'),('master','submit'),('master','approve'),('master','reject'),('master','export'),('master','configure'),('payments','view'),('payments','create'),('payments','edit'),('payments','delete'),('payments','cancel'),('payments','submit'),('payments','approve'),('payments','reject'),('payments','export'),('payments','configure'),('settings','view'),('settings','create'),('settings','edit'),('settings','delete'),('settings','cancel'),('settings','submit'),('settings','approve'),('settings','reject'),('settings','export'),('settings','configure'),('QTN','view'),('QTN','create'),('QTN','edit'),('QTN','delete'),('QTN','cancel'),('QTN','submit'),('QTN','approve'),('QTN','reject'),('QTN','export'),('QTN','configure'),('SO','view'),('SO','create'),('SO','edit'),('SO','delete'),('SO','cancel'),('SO','submit'),('SO','approve'),('SO','reject'),('SO','export'),('SO','configure'),('DN','view'),('DN','create'),('DN','edit'),('DN','delete'),('DN','cancel'),('DN','submit'),('DN','approve'),('DN','reject'),('DN','export'),('DN','configure'),('BN','view'),('BN','create'),('BN','edit'),('BN','delete'),('BN','cancel'),('BN','submit'),('BN','approve'),('BN','reject'),('BN','export'),('BN','configure'),('INV','view'),('INV','create'),('INV','edit'),('INV','delete'),('INV','cancel'),('INV','submit'),('INV','approve'),('INV','reject'),('INV','export'),('INV','configure'),('REC','view'),('REC','create'),('REC','edit'),('REC','delete'),('REC','cancel'),('REC','submit'),('REC','approve'),('REC','reject'),('REC','export'),('REC','configure'),('PR','view'),('PR','create'),('PR','edit'),('PR','delete'),('PR','cancel'),('PR','submit'),('PR','approve'),('PR','reject'),('PR','export'),('PR','configure'),('RFQ','view'),('RFQ','create'),('RFQ','edit'),('RFQ','delete'),('RFQ','cancel'),('RFQ','submit'),('RFQ','approve'),('RFQ','reject'),('RFQ','export'),('RFQ','configure'),('PO','view'),('PO','create'),('PO','edit'),('PO','delete'),('PO','cancel'),('PO','submit'),('PO','approve'),('PO','reject'),('PO','export'),('PO','configure'),('GRN','view'),('GRN','create'),('GRN','edit'),('GRN','delete'),('GRN','cancel'),('GRN','submit'),('GRN','approve'),('GRN','reject'),('GRN','export'),('GRN','configure'),('BILL','view'),('BILL','create'),('BILL','edit'),('BILL','delete'),('BILL','cancel'),('BILL','submit'),('BILL','approve'),('BILL','reject'),('BILL','export'),('BILL','configure'),('PV','view'),('PV','create'),('PV','edit'),('PV','delete'),('PV','cancel'),('PV','submit'),('PV','approve'),('PV','reject'),('PV','export'),('PV','configure'),('TAX','view'),('TAX','create'),('TAX','edit'),('TAX','delete'),('TAX','cancel'),('TAX','submit'),('TAX','approve'),('TAX','reject'),('TAX','export'),('TAX','configure'),('CN','view'),('CN','create'),('CN','edit'),('CN','delete'),('CN','cancel'),('CN','submit'),('CN','approve'),('CN','reject'),('CN','export'),('CN','configure'),('DBN','view'),('DBN','create'),('DBN','edit'),('DBN','delete'),('DBN','cancel'),('DBN','submit'),('DBN','approve'),('DBN','reject'),('DBN','export'),('DBN','configure'),('WHT','view'),('WHT','create'),('WHT','edit'),('WHT','delete'),('WHT','cancel'),('WHT','submit'),('WHT','approve'),('WHT','reject'),('WHT','export'),('WHT','configure'),('AR','view'),('AR','create'),('AR','edit'),('AR','delete'),('AR','cancel'),('AR','submit'),('AR','approve'),('AR','reject'),('AR','export'),('AR','configure'),('CON','view'),('CON','create'),('CON','edit'),('CON','delete'),('CON','cancel'),('CON','submit'),('CON','approve'),('CON','reject'),('CON','export'),('CON','configure')) AS g(resource,action) WHERE roles.system_key='owner' ON CONFLICT DO NOTHING;

--> statement-breakpoint
INSERT INTO role_permissions(role_id,resource,action) SELECT roles.id,g.resource,g.action FROM roles CROSS JOIN (VALUES ('dashboard','view'),('documents','view'),('approvals','view'),('settings','view'),('settings','configure'),('master','view'),('master','create'),('master','edit'),('master','delete'),('payments','view'),('payments','create'),('payments','cancel'),('QTN','view'),('QTN','create'),('QTN','edit'),('QTN','delete'),('QTN','cancel'),('QTN','submit'),('QTN','approve'),('QTN','reject'),('QTN','export'),('SO','view'),('SO','create'),('SO','edit'),('SO','delete'),('SO','cancel'),('SO','submit'),('SO','approve'),('SO','reject'),('SO','export'),('DN','view'),('DN','create'),('DN','edit'),('DN','delete'),('DN','cancel'),('DN','submit'),('DN','approve'),('DN','reject'),('DN','export'),('BN','view'),('BN','create'),('BN','edit'),('BN','delete'),('BN','cancel'),('BN','submit'),('BN','approve'),('BN','reject'),('BN','export'),('INV','view'),('INV','create'),('INV','edit'),('INV','delete'),('INV','cancel'),('INV','submit'),('INV','approve'),('INV','reject'),('INV','export'),('REC','view'),('REC','create'),('REC','edit'),('REC','delete'),('REC','cancel'),('REC','submit'),('REC','approve'),('REC','reject'),('REC','export'),('PR','view'),('PR','create'),('PR','edit'),('PR','delete'),('PR','cancel'),('PR','submit'),('PR','approve'),('PR','reject'),('PR','export'),('RFQ','view'),('RFQ','create'),('RFQ','edit'),('RFQ','delete'),('RFQ','cancel'),('RFQ','submit'),('RFQ','approve'),('RFQ','reject'),('RFQ','export'),('PO','view'),('PO','create'),('PO','edit'),('PO','delete'),('PO','cancel'),('PO','submit'),('PO','approve'),('PO','reject'),('PO','export'),('GRN','view'),('GRN','create'),('GRN','edit'),('GRN','delete'),('GRN','cancel'),('GRN','submit'),('GRN','approve'),('GRN','reject'),('GRN','export'),('BILL','view'),('BILL','create'),('BILL','edit'),('BILL','delete'),('BILL','cancel'),('BILL','submit'),('BILL','approve'),('BILL','reject'),('BILL','export'),('PV','view'),('PV','create'),('PV','edit'),('PV','delete'),('PV','cancel'),('PV','submit'),('PV','approve'),('PV','reject'),('PV','export'),('TAX','view'),('TAX','create'),('TAX','edit'),('TAX','delete'),('TAX','cancel'),('TAX','submit'),('TAX','approve'),('TAX','reject'),('TAX','export'),('CN','view'),('CN','create'),('CN','edit'),('CN','delete'),('CN','cancel'),('CN','submit'),('CN','approve'),('CN','reject'),('CN','export'),('DBN','view'),('DBN','create'),('DBN','edit'),('DBN','delete'),('DBN','cancel'),('DBN','submit'),('DBN','approve'),('DBN','reject'),('DBN','export'),('WHT','view'),('WHT','create'),('WHT','edit'),('WHT','delete'),('WHT','cancel'),('WHT','submit'),('WHT','approve'),('WHT','reject'),('WHT','export'),('AR','view'),('AR','create'),('AR','edit'),('AR','delete'),('AR','cancel'),('AR','submit'),('AR','approve'),('AR','reject'),('AR','export'),('CON','view'),('CON','create'),('CON','edit'),('CON','delete'),('CON','cancel'),('CON','submit'),('CON','approve'),('CON','reject'),('CON','export')) AS g(resource,action) WHERE roles.system_key='admin' ON CONFLICT DO NOTHING;

--> statement-breakpoint
INSERT INTO role_permissions(role_id,resource,action) SELECT roles.id,g.resource,g.action FROM roles CROSS JOIN (VALUES ('master','view'),('master','create'),('master','edit'),('dashboard','view'),('documents','view'),('QTN','view'),('QTN','create'),('QTN','edit'),('QTN','delete'),('QTN','cancel'),('QTN','submit'),('QTN','export'),('SO','view'),('SO','create'),('SO','edit'),('SO','delete'),('SO','cancel'),('SO','submit'),('SO','export'),('DN','view'),('DN','create'),('DN','edit'),('DN','delete'),('DN','cancel'),('DN','submit'),('DN','export'),('BN','view'),('BN','create'),('BN','edit'),('BN','delete'),('BN','cancel'),('BN','submit'),('BN','export'),('INV','view'),('INV','create'),('INV','edit'),('INV','delete'),('INV','cancel'),('INV','submit'),('INV','export'),('REC','view'),('REC','create'),('REC','edit'),('REC','delete'),('REC','cancel'),('REC','submit'),('REC','export')) AS g(resource,action) WHERE roles.system_key='sales' ON CONFLICT DO NOTHING;

--> statement-breakpoint
INSERT INTO role_permissions(role_id,resource,action) SELECT roles.id,g.resource,g.action FROM roles CROSS JOIN (VALUES ('master','view'),('master','create'),('master','edit'),('dashboard','view'),('documents','view'),('PR','view'),('PR','create'),('PR','edit'),('PR','delete'),('PR','cancel'),('PR','submit'),('PR','export'),('RFQ','view'),('RFQ','create'),('RFQ','edit'),('RFQ','delete'),('RFQ','cancel'),('RFQ','submit'),('RFQ','export'),('PO','view'),('PO','create'),('PO','edit'),('PO','delete'),('PO','cancel'),('PO','submit'),('PO','export'),('GRN','view'),('GRN','create'),('GRN','edit'),('GRN','delete'),('GRN','cancel'),('GRN','submit'),('GRN','export'),('BILL','view'),('BILL','create'),('BILL','edit'),('BILL','delete'),('BILL','cancel'),('BILL','submit'),('BILL','export')) AS g(resource,action) WHERE roles.system_key='purchasing' ON CONFLICT DO NOTHING;

--> statement-breakpoint
INSERT INTO role_permissions(role_id,resource,action) SELECT roles.id,g.resource,g.action FROM roles CROSS JOIN (VALUES ('dashboard','view'),('documents','view'),('approvals','view'),('QTN','view'),('QTN','approve'),('QTN','reject'),('QTN','export'),('SO','view'),('SO','approve'),('SO','reject'),('SO','export'),('DN','view'),('DN','approve'),('DN','reject'),('DN','export'),('BN','view'),('BN','approve'),('BN','reject'),('BN','export'),('INV','view'),('INV','approve'),('INV','reject'),('INV','export'),('REC','view'),('REC','approve'),('REC','reject'),('REC','export'),('PR','view'),('PR','approve'),('PR','reject'),('PR','export'),('RFQ','view'),('RFQ','approve'),('RFQ','reject'),('RFQ','export'),('PO','view'),('PO','approve'),('PO','reject'),('PO','export'),('GRN','view'),('GRN','approve'),('GRN','reject'),('GRN','export'),('BILL','view'),('BILL','approve'),('BILL','reject'),('BILL','export'),('PV','view'),('PV','approve'),('PV','reject'),('PV','export'),('TAX','view'),('TAX','approve'),('TAX','reject'),('TAX','export'),('CN','view'),('CN','approve'),('CN','reject'),('CN','export'),('DBN','view'),('DBN','approve'),('DBN','reject'),('DBN','export'),('WHT','view'),('WHT','approve'),('WHT','reject'),('WHT','export'),('AR','view'),('AR','approve'),('AR','reject'),('AR','export'),('CON','view'),('CON','approve'),('CON','reject'),('CON','export')) AS g(resource,action) WHERE roles.system_key='approver' ON CONFLICT DO NOTHING;

--> statement-breakpoint
INSERT INTO role_permissions(role_id,resource,action) SELECT roles.id,g.resource,g.action FROM roles CROSS JOIN (VALUES ('dashboard','view'),('documents','view'),('QTN','view'),('SO','view'),('DN','view'),('BN','view'),('INV','view'),('REC','view'),('PR','view'),('RFQ','view'),('PO','view'),('GRN','view'),('BILL','view'),('PV','view'),('TAX','view'),('CN','view'),('DBN','view'),('WHT','view'),('AR','view'),('CON','view')) AS g(resource,action) WHERE roles.system_key='viewer' ON CONFLICT DO NOTHING;
