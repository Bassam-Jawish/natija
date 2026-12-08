-- Order tracking: a secret code behind the receipt's QR opens the public page /t/<code>, which
-- shows the patient how far the tests have got (never results).
-- The code: 12 characters of an unambiguous alphabet (60 bits) from the strong random source
-- behind gen_random_uuid(). The app normally sets it; this default covers rows written without
-- one (existing orders here, a restored older backup).
CREATE OR REPLACE FUNCTION natija_track_code() RETURNS text
  LANGUAGE plpgsql VOLATILE
  AS $$
DECLARE
  alphabet constant text := '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
  bytes constant bytea := uuid_send(gen_random_uuid());
  code text := '';
  i int;
BEGIN
  -- Bytes 6 and 8 of a version 4 uuid carry its version and variant bits: skip them.
  FOREACH i IN ARRAY ARRAY[0, 1, 2, 3, 4, 5, 7, 9, 10, 11, 12, 13] LOOP
    code := code || substr(alphabet, 1 + get_byte(bytes, i) % 32, 1);
  END LOOP;
  RETURN code;
END $$;
--> statement-breakpoint
-- A volatile default is evaluated for each existing order while the table is rewritten.
ALTER TABLE "orders" ADD COLUMN "track_code" varchar(16) DEFAULT natija_track_code() NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "orders_track_code_uq" ON "orders" USING btree ("track_code");--> statement-breakpoint
-- Public tracking page: resolve a code to its lab and order, nothing else.
CREATE OR REPLACE FUNCTION public_resolve_track_code(code text)
RETURNS TABLE (lab_id uuid, order_id uuid)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
  SELECT o.lab_id, o.id FROM orders o WHERE o.track_code = upper($1)
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION public_resolve_track_code(text) FROM PUBLIC;
--> statement-breakpoint
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'natija_app') THEN
    GRANT EXECUTE ON FUNCTION public_resolve_track_code(text) TO natija_app;
  END IF;
END $$;
