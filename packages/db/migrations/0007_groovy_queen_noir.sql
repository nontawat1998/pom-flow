ALTER TABLE "document_links" DROP CONSTRAINT "document_links_organization_id_source_item_id_document_items_organization_id_id_fk";
--> statement-breakpoint
ALTER TABLE "document_links" ADD COLUMN "position" integer DEFAULT 0 NOT NULL;
--> statement-breakpoint
ALTER TABLE "documents" ADD COLUMN "source_document_id" uuid;
--> statement-breakpoint
ALTER TABLE "documents" ADD COLUMN "payment_record_id" uuid;
--> statement-breakpoint
ALTER TABLE "document_items" ADD CONSTRAINT "document_item_parent_id" UNIQUE("organization_id","document_id","id");
--> statement-breakpoint
ALTER TABLE "document_links" ADD CONSTRAINT "document_links_organization_id_source_document_id_source_item_id_document_items_organization_id_document_id_id_fk" FOREIGN KEY ("organization_id","source_document_id","source_item_id") REFERENCES "public"."document_items"("organization_id","document_id","id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "documents" ADD CONSTRAINT "documents_organization_id_source_document_id_documents_organization_id_id_fk" FOREIGN KEY ("organization_id","source_document_id") REFERENCES "public"."documents"("organization_id","id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
ALTER TABLE "documents" ADD CONSTRAINT "documents_organization_id_payment_record_id_payment_records_organization_id_id_fk" FOREIGN KEY ("organization_id","payment_record_id") REFERENCES "public"."payment_records"("organization_id","id") ON DELETE no action ON UPDATE no action;
--> statement-breakpoint
CREATE UNIQUE INDEX "document_payment_receipt" ON "documents" USING btree ("organization_id","type","payment_record_id","source_document_id") WHERE "documents"."payment_record_id" is not null and "documents"."deleted_at" is null and "documents"."status"<>'cancelled';
--> statement-breakpoint
ALTER TABLE "document_links" ADD CONSTRAINT "link_target_position" UNIQUE("target_document_id","position");
--> statement-breakpoint
INSERT INTO role_permissions(role_id,resource,action) SELECT id,'payments','view' FROM roles WHERE system_key in ('sales','purchasing') ON CONFLICT DO NOTHING;
