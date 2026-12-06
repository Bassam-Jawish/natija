ALTER TABLE "orders" ADD COLUMN "trimester" integer;--> statement-breakpoint
ALTER TABLE "reference_ranges" ADD COLUMN "pregnant" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "reference_ranges" ADD COLUMN "trimester" integer;