CREATE TABLE "approval_notifications" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"document_id" uuid NOT NULL,
	"event" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"read_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "private_file_contents" (
	"storage_key" text PRIMARY KEY NOT NULL,
	"bytes" "bytea" NOT NULL
);
--> statement-breakpoint
CREATE TABLE "recovery_requests" (
	"user_id" uuid PRIMARY KEY NOT NULL,
	"requested_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "stock_movements" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"document_id" uuid NOT NULL,
	"item_id" uuid NOT NULL,
	"product_id" uuid NOT NULL,
	"unit" text NOT NULL,
	"quantity" numeric(9, 3) NOT NULL,
	"reversal" boolean DEFAULT false NOT NULL,
	"posted_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "stock_item_posting" UNIQUE("item_id","reversal")
);
--> statement-breakpoint
ALTER TABLE "documents" ADD COLUMN "replaces_id" uuid;--> statement-breakpoint
ALTER TABLE "documents" ADD COLUMN "void_reason" text;--> statement-breakpoint
ALTER TABLE "approval_notifications" ADD CONSTRAINT "approval_notifications_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "approval_notifications" ADD CONSTRAINT "approval_notifications_organization_id_document_id_documents_organization_id_id_fk" FOREIGN KEY ("organization_id","document_id") REFERENCES "public"."documents"("organization_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "private_file_contents" ADD CONSTRAINT "private_file_contents_storage_key_private_files_storage_key_fk" FOREIGN KEY ("storage_key") REFERENCES "public"."private_files"("storage_key") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "recovery_requests" ADD CONSTRAINT "recovery_requests_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_movements_organization_id_document_id_item_id_document_items_organization_id_document_id_id_fk" FOREIGN KEY ("organization_id","document_id","item_id") REFERENCES "public"."document_items"("organization_id","document_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "stock_movements" ADD CONSTRAINT "stock_movements_organization_id_product_id_catalog_items_organization_id_id_fk" FOREIGN KEY ("organization_id","product_id") REFERENCES "public"."catalog_items"("organization_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "notifications_recipient" ON "approval_notifications" USING btree ("organization_id","user_id","created_at");--> statement-breakpoint
CREATE INDEX "stock_product_posted" ON "stock_movements" USING btree ("organization_id","product_id","posted_at");--> statement-breakpoint
ALTER TABLE "documents" ADD CONSTRAINT "documents_organization_id_replaces_id_documents_organization_id_id_fk" FOREIGN KEY ("organization_id","replaces_id") REFERENCES "public"."documents"("organization_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "documents" ADD CONSTRAINT "document_replaces" UNIQUE("organization_id","replaces_id");
--> statement-breakpoint
INSERT INTO stock_movements (organization_id,document_id,item_id,product_id,unit,quantity,posted_at)
SELECT i.organization_id,i.document_id,i.id,i.product_id,i.unit,
       CASE WHEN d.type='GRN' THEN i.quantity ELSE -i.quantity END,d.updated_at
FROM document_items i
JOIN documents d ON d.organization_id=i.organization_id AND d.id=i.document_id
JOIN catalog_items c ON c.organization_id=i.organization_id AND c.id=i.product_id
WHERE c.kind='product' AND d.type IN ('GRN','DN') AND d.status='approved' AND d.deleted_at IS NULL;