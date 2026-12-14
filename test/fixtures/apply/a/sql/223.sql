CREATE POLICY "timeback_writer_app_writer__writer_select__policy" ON "TimebackStored"."MediaContentName" AS PERMISSIVE FOR SELECT TO "w__TimebackLists__timeback_writer_app_writer" USING (true);
