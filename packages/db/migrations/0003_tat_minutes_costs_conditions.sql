ALTER TABLE "patients" ADD COLUMN "conditions" text[] DEFAULT '{}'::text[] NOT NULL;--> statement-breakpoint
ALTER TABLE "tests" ADD COLUMN "short_name" text;--> statement-breakpoint
ALTER TABLE "tests" ADD COLUMN "aliases" text[] DEFAULT '{}'::text[] NOT NULL;--> statement-breakpoint
ALTER TABLE "tests" ADD COLUMN "tariff_no" integer;--> statement-breakpoint
ALTER TABLE "tests" ADD COLUMN "reagent_cost" numeric(14, 2);--> statement-breakpoint
ALTER TABLE "tests" ADD COLUMN "consumables_cost" numeric(14, 2);--> statement-breakpoint
ALTER TABLE "tests" ADD COLUMN "tat_minutes" integer DEFAULT 1440 NOT NULL;--> statement-breakpoint
UPDATE "tests" SET "tat_minutes" = "tat_hours" * 60;--> statement-breakpoint
ALTER TABLE "tests" DROP COLUMN "tat_hours";
