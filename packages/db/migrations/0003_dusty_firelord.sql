CREATE TABLE "document_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"document_id" uuid NOT NULL,
	"position" integer NOT NULL,
	"description" text NOT NULL,
	"quantity" numeric(9, 3) NOT NULL,
	"unit_price" numeric(16, 2) NOT NULL,
	"discount" numeric(16, 2) NOT NULL,
	"total" numeric(16, 2) NOT NULL,
	CONSTRAINT "document_item_values" CHECK ("document_items"."quantity">0 and "document_items"."unit_price">=0 and "document_items"."discount">=0 and "document_items"."total">=0)
);
--> statement-breakpoint
CREATE TABLE "document_sequences" (
	"organization_id" uuid NOT NULL,
	"type" text NOT NULL,
	"year" integer NOT NULL,
	"value" integer NOT NULL,
	CONSTRAINT "document_sequences_organization_id_type_year_pk" PRIMARY KEY("organization_id","type","year"),
	CONSTRAINT "sequence_positive" CHECK ("document_sequences"."value">0)
);
--> statement-breakpoint
CREATE TABLE "documents" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"type" text NOT NULL,
	"number" text NOT NULL,
	"date" date NOT NULL,
	"party" text NOT NULL,
	"reference" text DEFAULT '' NOT NULL,
	"remarks" text DEFAULT '' NOT NULL,
	"status" text DEFAULT 'draft' NOT NULL,
	"currency" text DEFAULT 'THB' NOT NULL,
	"tax_rate" numeric(5, 2) NOT NULL,
	"subtotal" numeric(16, 2) NOT NULL,
	"tax" numeric(16, 2) NOT NULL,
	"total" numeric(16, 2) NOT NULL,
	"created_by" uuid NOT NULL,
	"idempotency_key" uuid NOT NULL,
	"request_hash" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "documents_draft_only" CHECK ("documents"."status"='draft'),
	CONSTRAINT "documents_nonnegative" CHECK ("documents"."total">=0 and "documents"."subtotal">=0 and "documents"."tax">=0)
);
--> statement-breakpoint
CREATE UNIQUE INDEX "documents_org_id" ON "documents" USING btree ("organization_id","id");
--> statement-breakpoint
ALTER TABLE "document_items" ADD CONSTRAINT "document_items_organization_id_document_id_documents_organization_id_id_fk" FOREIGN KEY ("organization_id","document_id") REFERENCES "public"."documents"("organization_id","id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "document_sequences" ADD CONSTRAINT "document_sequences_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "documents" ADD CONSTRAINT "documents_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organizations"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "documents" ADD CONSTRAINT "documents_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
CREATE UNIQUE INDEX "document_item_position" ON "document_items" USING btree ("document_id","position");
--> statement-breakpoint
CREATE UNIQUE INDEX "documents_org_number" ON "documents" USING btree ("organization_id","number");
--> statement-breakpoint
CREATE UNIQUE INDEX "documents_request" ON "documents" USING btree ("organization_id","created_by","idempotency_key");
--> statement-breakpoint
CREATE INDEX "documents_org_date" ON "documents" USING btree ("organization_id","date","created_at");
