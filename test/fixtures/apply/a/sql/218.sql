CREATE POLICY "timeback_loader_app_loader__writer_select__policy" ON "TimebackStored"."MediaContentName" AS PERMISSIVE FOR SELECT TO "w__TimebackLists__timeback_loader_app_loader" USING (true);
