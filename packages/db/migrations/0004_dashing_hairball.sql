CREATE TABLE "approval_actions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"instance_id" uuid NOT NULL,
	"step" integer NOT NULL,
	"actor_id" uuid NOT NULL,
	"action" text NOT NULL,
	"comment" text DEFAULT '' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "workflow_step_decision" UNIQUE("instance_id","step"),
	CONSTRAINT "approval_action_valid" CHECK ("approval_actions"."action" in ('approve','reject','return'))
);
--> statement-breakpoint
CREATE TABLE "workflow_definitions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"document_type" text NOT NULL,
	"name" text NOT NULL,
	"current_version" integer NOT NULL,
	"enabled" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "workflow_org_id" UNIQUE("organization_id","id"),
	CONSTRAINT "workflow_org_type" UNIQUE("organization_id","document_type")
);
--> statement-breakpoint
CREATE TABLE "workflow_instances" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"document_id" uuid NOT NULL,
	"version_id" uuid NOT NULL,
	"step" integer DEFAULT 0 NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "workflow_instance_org_id" UNIQUE("organization_id","id"),
	CONSTRAINT "workflow_instance_status" CHECK ("workflow_instances"."status" in ('pending','approved','rejected','returned','cancelled'))
);
--> statement-breakpoint
CREATE TABLE "workflow_versions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"definition_id" uuid NOT NULL,
	"version" integer NOT NULL,
	"steps" jsonb NOT NULL,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "workflow_version_org_id" UNIQUE("organization_id","id"),
	CONSTRAINT "workflow_definition_version" UNIQUE("definition_id","version")
);
--> statement-breakpoint
ALTER TABLE "documents" DROP CONSTRAINT "documents_draft_only";--> statement-breakpoint
ALTER TABLE "documents" ADD COLUMN "revision" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "documents" ADD COLUMN "output_locale" text DEFAULT 'th' NOT NULL;--> statement-breakpoint
ALTER TABLE "roles" ADD COLUMN "system_key" text;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "must_change_password" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "approval_actions" ADD CONSTRAINT "approval_actions_actor_id_users_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "approval_actions" ADD CONSTRAINT "approval_actions_organization_id_instance_id_workflow_instances_organization_id_id_fk" FOREIGN KEY ("organization_id","instance_id") REFERENCES "public"."workflow_instances"("organization_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "workflow_definitions" ADD CONSTRAINT "workflow_definitions_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "workflow_instances" ADD CONSTRAINT "workflow_instances_organization_id_document_id_documents_organization_id_id_fk" FOREIGN KEY ("organization_id","document_id") REFERENCES "public"."documents"("organization_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "workflow_instances" ADD CONSTRAINT "workflow_instances_organization_id_version_id_workflow_versions_organization_id_id_fk" FOREIGN KEY ("organization_id","version_id") REFERENCES "public"."workflow_versions"("organization_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "workflow_versions" ADD CONSTRAINT "workflow_versions_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "workflow_versions" ADD CONSTRAINT "workflow_versions_organization_id_definition_id_workflow_definitions_organization_id_id_fk" FOREIGN KEY ("organization_id","definition_id") REFERENCES "public"."workflow_definitions"("organization_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "workflow_pending_document" ON "workflow_instances" USING btree ("document_id") WHERE "workflow_instances"."status"='pending';--> statement-breakpoint
CREATE UNIQUE INDEX "roles_org_system_key" ON "roles" USING btree ("organization_id","system_key");--> statement-breakpoint
ALTER TABLE "documents" ADD CONSTRAINT "documents_status" CHECK ("documents"."status" in ('draft','pending','approved','rejected','cancelled','completed'));
--> statement-breakpoint
UPDATE roles SET system_key='owner' WHERE name='Owner' AND system_key IS NULL;

--> statement-breakpoint
INSERT INTO roles (organization_id,name,system_key) SELECT id,'Administrator','admin' FROM organizations ON CONFLICT (organization_id,system_key) DO NOTHING;

--> statement-breakpoint
INSERT INTO role_permissions (role_id,resource,action) SELECT r.id,g.resource,g.action FROM roles r CROSS JOIN (VALUES ('dashboard','view'),('documents','view'),('approvals','view'),('settings','view'),('settings','configure'),('master','view'),('QTN','view'),('QTN','create'),('QTN','edit'),('QTN','cancel'),('QTN','submit'),('QTN','approve'),('QTN','reject'),('QTN','export'),('INV','view'),('INV','create'),('INV','edit'),('INV','cancel'),('INV','submit'),('INV','approve'),('INV','reject'),('INV','export'),('REC','view'),('REC','create'),('REC','edit'),('REC','cancel'),('REC','submit'),('REC','approve'),('REC','reject'),('REC','export'),('PR','view'),('PR','create'),('PR','edit'),('PR','cancel'),('PR','submit'),('PR','approve'),('PR','reject'),('PR','export'),('PO','view'),('PO','create'),('PO','edit'),('PO','cancel'),('PO','submit'),('PO','approve'),('PO','reject'),('PO','export'),('GRN','view'),('GRN','create'),('GRN','edit'),('GRN','cancel'),('GRN','submit'),('GRN','approve'),('GRN','reject'),('GRN','export'),('BILL','view'),('BILL','create'),('BILL','edit'),('BILL','cancel'),('BILL','submit'),('BILL','approve'),('BILL','reject'),('BILL','export'),('PV','view'),('PV','create'),('PV','edit'),('PV','cancel'),('PV','submit'),('PV','approve'),('PV','reject'),('PV','export'),('TAX','view'),('TAX','create'),('TAX','edit'),('TAX','cancel'),('TAX','submit'),('TAX','approve'),('TAX','reject'),('TAX','export'),('CN','view'),('CN','create'),('CN','edit'),('CN','cancel'),('CN','submit'),('CN','approve'),('CN','reject'),('CN','export'),('DBN','view'),('DBN','create'),('DBN','edit'),('DBN','cancel'),('DBN','submit'),('DBN','approve'),('DBN','reject'),('DBN','export'),('WHT','view'),('WHT','create'),('WHT','edit'),('WHT','cancel'),('WHT','submit'),('WHT','approve'),('WHT','reject'),('WHT','export'),('AR','view'),('AR','create'),('AR','edit'),('AR','cancel'),('AR','submit'),('AR','approve'),('AR','reject'),('AR','export'),('CON','view'),('CON','create'),('CON','edit'),('CON','cancel'),('CON','submit'),('CON','approve'),('CON','reject'),('CON','export')) AS g(resource,action) WHERE r.system_key='admin' ON CONFLICT (role_id,resource,action) DO NOTHING;

--> statement-breakpoint
INSERT INTO roles (organization_id,name,system_key) SELECT id,'Sales','sales' FROM organizations ON CONFLICT (organization_id,system_key) DO NOTHING;

--> statement-breakpoint
INSERT INTO role_permissions (role_id,resource,action) SELECT r.id,g.resource,g.action FROM roles r CROSS JOIN (VALUES ('dashboard','view'),('documents','view'),('QTN','view'),('QTN','create'),('QTN','edit'),('QTN','cancel'),('QTN','submit'),('QTN','export'),('INV','view'),('INV','create'),('INV','edit'),('INV','cancel'),('INV','submit'),('INV','export'),('REC','view'),('REC','create'),('REC','edit'),('REC','cancel'),('REC','submit'),('REC','export')) AS g(resource,action) WHERE r.system_key='sales' ON CONFLICT (role_id,resource,action) DO NOTHING;

--> statement-breakpoint
INSERT INTO roles (organization_id,name,system_key) SELECT id,'Purchasing','purchasing' FROM organizations ON CONFLICT (organization_id,system_key) DO NOTHING;

--> statement-breakpoint
INSERT INTO role_permissions (role_id,resource,action) SELECT r.id,g.resource,g.action FROM roles r CROSS JOIN (VALUES ('dashboard','view'),('documents','view'),('PR','view'),('PR','create'),('PR','edit'),('PR','cancel'),('PR','submit'),('PR','export'),('PO','view'),('PO','create'),('PO','edit'),('PO','cancel'),('PO','submit'),('PO','export')) AS g(resource,action) WHERE r.system_key='purchasing' ON CONFLICT (role_id,resource,action) DO NOTHING;

--> statement-breakpoint
INSERT INTO roles (organization_id,name,system_key) SELECT id,'Approver','approver' FROM organizations ON CONFLICT (organization_id,system_key) DO NOTHING;

--> statement-breakpoint
INSERT INTO role_permissions (role_id,resource,action) SELECT r.id,g.resource,g.action FROM roles r CROSS JOIN (VALUES ('dashboard','view'),('documents','view'),('approvals','view'),('QTN','view'),('QTN','approve'),('QTN','reject'),('QTN','export'),('INV','view'),('INV','approve'),('INV','reject'),('INV','export'),('REC','view'),('REC','approve'),('REC','reject'),('REC','export'),('PR','view'),('PR','approve'),('PR','reject'),('PR','export'),('PO','view'),('PO','approve'),('PO','reject'),('PO','export'),('GRN','view'),('GRN','approve'),('GRN','reject'),('GRN','export'),('BILL','view'),('BILL','approve'),('BILL','reject'),('BILL','export'),('PV','view'),('PV','approve'),('PV','reject'),('PV','export'),('TAX','view'),('TAX','approve'),('TAX','reject'),('TAX','export'),('CN','view'),('CN','approve'),('CN','reject'),('CN','export'),('DBN','view'),('DBN','approve'),('DBN','reject'),('DBN','export'),('WHT','view'),('WHT','approve'),('WHT','reject'),('WHT','export'),('AR','view'),('AR','approve'),('AR','reject'),('AR','export'),('CON','view'),('CON','approve'),('CON','reject'),('CON','export')) AS g(resource,action) WHERE r.system_key='approver' ON CONFLICT (role_id,resource,action) DO NOTHING;

--> statement-breakpoint
INSERT INTO roles (organization_id,name,system_key) SELECT id,'Viewer','viewer' FROM organizations ON CONFLICT (organization_id,system_key) DO NOTHING;

--> statement-breakpoint
INSERT INTO role_permissions (role_id,resource,action) SELECT r.id,g.resource,g.action FROM roles r CROSS JOIN (VALUES ('dashboard','view'),('documents','view'),('QTN','view'),('INV','view'),('REC','view'),('PR','view'),('PO','view'),('GRN','view'),('BILL','view'),('PV','view'),('TAX','view'),('CN','view'),('DBN','view'),('WHT','view'),('AR','view'),('CON','view')) AS g(resource,action) WHERE r.system_key='viewer' ON CONFLICT (role_id,resource,action) DO NOTHING;
