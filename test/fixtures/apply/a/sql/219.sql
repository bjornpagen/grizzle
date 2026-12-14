CREATE POLICY "timeback_reader_app_reader__select__policy" ON "TimebackStored"."MediaContentName" AS PERMISSIVE FOR SELECT TO "r__TimebackLists__timeback_reader_app_reader" USING (true);
