CREATE POLICY "internals__maintain_select__policy" ON "TimebackStored"."MediaUrl" AS PERMISSIVE FOR SELECT TO "TimebackLists__internals" USING (true);
