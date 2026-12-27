CREATE POLICY "internals__maintain_select__policy" ON "TimebackStored"."MediaAddress" AS PERMISSIVE FOR SELECT TO "TimebackLists__internals" USING (true);
