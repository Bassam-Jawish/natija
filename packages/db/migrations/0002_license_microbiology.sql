CREATE TABLE "lab_licenses" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"lab_id" uuid NOT NULL,
	"license_id" text NOT NULL,
	"key" text NOT NULL,
	"plan" text NOT NULL,
	"starts_on" date NOT NULL,
	"ends_on" date,
	"issued_at" timestamp with time zone,
	"lab_name" text,
	"note" text,
	"activated_by" uuid,
	"activated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "lab_licenses_lab_id_uq" UNIQUE("lab_id","id")
);
--> statement-breakpoint
CREATE TABLE "micro_antibiotics" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"lab_id" uuid NOT NULL,
	"code" varchar(20) NOT NULL,
	"name" text NOT NULL,
	"name_ar" text,
	"drug_class" text,
	"trade_names" text,
	"disk_content" text,
	"breakpoint_group" text DEFAULT 'all' NOT NULL,
	"resistant_max" double precision,
	"susceptible_min" double precision,
	"urine_only" boolean DEFAULT false NOT NULL,
	"standard" text,
	"is_active" boolean DEFAULT true NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "micro_antibiotics_lab_id_uq" UNIQUE("lab_id","id")
);
--> statement-breakpoint
CREATE TABLE "micro_organisms" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"lab_id" uuid NOT NULL,
	"code" varchar(30) NOT NULL,
	"name" text NOT NULL,
	"name_ar" text,
	"gram" text DEFAULT 'negative' NOT NULL,
	"breakpoint_group" text DEFAULT 'other' NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "micro_organisms_lab_id_uq" UNIQUE("lab_id","id")
);
--> statement-breakpoint
CREATE TABLE "micro_specimens" (
	"id" uuid PRIMARY KEY DEFAULT uuidv7() NOT NULL,
	"lab_id" uuid NOT NULL,
	"code" varchar(20) NOT NULL,
	"name_ar" text NOT NULL,
	"name_en" text NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "micro_specimens_lab_id_uq" UNIQUE("lab_id","id")
);
--> statement-breakpoint
ALTER TABLE "labs" ADD COLUMN "license_seen_on" date;--> statement-breakpoint
ALTER TABLE "result_versions" ADD COLUMN "culture" jsonb;--> statement-breakpoint
ALTER TABLE "results" ADD COLUMN "culture" jsonb;--> statement-breakpoint
ALTER TABLE "lab_licenses" ADD CONSTRAINT "lab_licenses_lab_id_labs_id_fk" FOREIGN KEY ("lab_id") REFERENCES "public"."labs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "micro_antibiotics" ADD CONSTRAINT "micro_antibiotics_lab_id_labs_id_fk" FOREIGN KEY ("lab_id") REFERENCES "public"."labs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "micro_organisms" ADD CONSTRAINT "micro_organisms_lab_id_labs_id_fk" FOREIGN KEY ("lab_id") REFERENCES "public"."labs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "micro_specimens" ADD CONSTRAINT "micro_specimens_lab_id_labs_id_fk" FOREIGN KEY ("lab_id") REFERENCES "public"."labs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "lab_licenses_license_uq" ON "lab_licenses" USING btree ("lab_id","license_id");--> statement-breakpoint
CREATE UNIQUE INDEX "micro_antibiotics_code_uq" ON "micro_antibiotics" USING btree ("lab_id","code","breakpoint_group");--> statement-breakpoint
CREATE UNIQUE INDEX "micro_organisms_code_uq" ON "micro_organisms" USING btree ("lab_id","code");--> statement-breakpoint
CREATE UNIQUE INDEX "micro_specimens_code_uq" ON "micro_specimens" USING btree ("lab_id","code");--> statement-breakpoint
-- Row-level security for the new lab-owned tables, as in 0001_rls.sql.
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['lab_licenses', 'micro_organisms', 'micro_antibiotics', 'micro_specimens']
  LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format('DROP POLICY IF EXISTS lab_isolation ON %I', t);
    EXECUTE format('CREATE POLICY lab_isolation ON %I USING (lab_id = app_lab_id()) WITH CHECK (lab_id = app_lab_id())', t);
  END LOOP;
END $$;
