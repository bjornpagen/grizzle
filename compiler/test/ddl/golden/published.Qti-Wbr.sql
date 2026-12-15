-- Qti
CREATE ROLE "Qti__publisher" NOLOGIN NOINHERIT NOBYPASSRLS;
CREATE SCHEMA "__grizzle__Qti__published";
GRANT USAGE ON SCHEMA "Qti" TO "Qti__publisher";
GRANT SELECT ("id") ON TABLE "Qti"."Item" TO "Qti__publisher";
GRANT SELECT ("title") ON TABLE "Qti"."Item" TO "Qti__publisher";
CREATE POLICY "publisher__published__policy" ON "Qti"."Item" AS PERMISSIVE FOR SELECT TO "Qti__publisher" USING (true);
GRANT "Qti__publisher" TO CURRENT_USER WITH INHERIT FALSE, SET TRUE;
GRANT CREATE ON SCHEMA "__grizzle__Qti__published" TO "Qti__publisher";
SET LOCAL ROLE "Qti__publisher";
CREATE VIEW "__grizzle__Qti__published".ps__w3omqa2cnwu2bfqazpmvlpgx6srjvcstjq3x4vwqemymxlgutzmq WITH (security_barrier = true) AS SELECT g__0."id" AS "id", g__0."title" AS "title" FROM "Qti"."Item" AS g__0;
RESET ROLE;
REVOKE CREATE ON SCHEMA "__grizzle__Qti__published" FROM "Qti__publisher";
REVOKE "Qti__publisher" FROM CURRENT_USER;
-- Wbr
CREATE ROLE "Wbr__importer" NOLOGIN NOINHERIT NOBYPASSRLS;
CREATE SCHEMA "__grizzle__Wbr__imports";
GRANT USAGE ON SCHEMA "__grizzle__Qti__published" TO "Wbr__importer";
GRANT SELECT ("id") ON TABLE "__grizzle__Qti__published".ps__w3omqa2cnwu2bfqazpmvlpgx6srjvcstjq3x4vwqemymxlgutzmq TO "Wbr__importer";
GRANT "Wbr__importer" TO CURRENT_USER WITH INHERIT FALSE, SET TRUE;
GRANT CREATE ON SCHEMA "__grizzle__Wbr__imports" TO "Wbr__importer";
SET LOCAL ROLE "Wbr__importer";
CREATE VIEW "__grizzle__Wbr__imports".pb__njdbgiiqlqwzsquitcxtpivewqv6unljy75gfhgx7hnp5amujy7a WITH (security_barrier = true) AS SELECT pb__njdbgiiqlqwzsquitcxtpivewqv6unljy75gfhgx7hnp5amujy7a."id" AS "id" FROM "__grizzle__Qti__published".ps__w3omqa2cnwu2bfqazpmvlpgx6srjvcstjq3x4vwqemymxlgutzmq AS pb__njdbgiiqlqwzsquitcxtpivewqv6unljy75gfhgx7hnp5amujy7a;
RESET ROLE;
REVOKE CREATE ON SCHEMA "__grizzle__Wbr__imports" FROM "Wbr__importer";
REVOKE "Wbr__importer" FROM CURRENT_USER;
GRANT USAGE ON SCHEMA "__grizzle__Wbr__imports" TO "r__Wbr__visitor";
GRANT SELECT ("id") ON TABLE "__grizzle__Wbr__imports".pb__njdbgiiqlqwzsquitcxtpivewqv6unljy75gfhgx7hnp5amujy7a TO "r__Wbr__visitor";
