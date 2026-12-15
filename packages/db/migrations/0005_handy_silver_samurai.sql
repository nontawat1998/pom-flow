ALTER TABLE "documents" ADD COLUMN "deleted_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "documents" ADD COLUMN "issuer" jsonb;--> statement-breakpoint
ALTER TABLE "organizations" ADD COLUMN "profile" jsonb;