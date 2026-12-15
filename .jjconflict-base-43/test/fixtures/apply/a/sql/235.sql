CREATE POLICY "timeback_writer_app_writer__insert__policy" ON "TimebackStored"."MediaAddress" AS PERMISSIVE FOR INSERT TO "w__TimebackLists__timeback_writer_app_writer" WITH CHECK (true);
