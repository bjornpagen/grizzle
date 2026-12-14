CREATE POLICY "timeback_reader_app_reader__writer_select__policy" ON "TimebackStored"."MediaContentName" AS PERMISSIVE FOR SELECT TO "w__TimebackLists__timeback_reader_app_reader" USING (true);
