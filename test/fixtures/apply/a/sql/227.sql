CREATE POLICY "timeback_loader_app_loader__select__policy" ON "TimebackStored"."MediaContentName" AS PERMISSIVE FOR SELECT TO "r__TimebackLists__timeback_loader_app_loader" USING (true);
