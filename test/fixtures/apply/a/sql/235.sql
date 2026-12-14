CREATE POLICY "timeback_loader_app_loader__insert__policy" ON "TimebackStored"."MediaContentName" AS PERMISSIVE FOR INSERT TO "w__TimebackLists__timeback_loader_app_loader" WITH CHECK (true);
