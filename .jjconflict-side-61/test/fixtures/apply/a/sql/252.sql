CREATE POLICY "timeback_writer_app_writer__select__policy" ON "TimebackStored"."MediaFile" AS PERMISSIVE FOR SELECT TO "r__TimebackLists__timeback_writer_app_writer" USING (true);
