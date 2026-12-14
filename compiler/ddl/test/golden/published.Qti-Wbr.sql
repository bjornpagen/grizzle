-- local Qti
CREATE ROLE "Qti__publisher" NOLOGIN NOINHERIT NOBYPASSRLS;
CREATE SCHEMA "Qti__published";
GRANT USAGE ON SCHEMA "Qti" TO "Qti__publisher";
GRANT SELECT ("id") ON TABLE "Qti"."Item" TO "Qti__publisher";
GRANT SELECT ("title") ON TABLE "Qti"."Item" TO "Qti__publisher";
GRANT "Qti__publisher" TO CURRENT_USER WITH INHERIT FALSE, SET TRUE;
GRANT CREATE ON SCHEMA "Qti__published" TO "Qti__publisher";
SET LOCAL ROLE "Qti__publisher";
CREATE VIEW "Qti__published"."items" WITH (security_barrier = true) AS SELECT g__0."id" AS "id", g__0."title" AS "title" FROM "Qti"."Item" AS g__0;
RESET ROLE;
REVOKE CREATE ON SCHEMA "Qti__published" FROM "Qti__publisher";
REVOKE "Qti__publisher" FROM CURRENT_USER;
-- local Wbr
CREATE ROLE "Wbr__importer" NOLOGIN NOINHERIT NOBYPASSRLS;
CREATE SCHEMA "Wbr__imports";
-- offers Qti
GRANT USAGE ON SCHEMA "Qti__published" TO "Wbr__importer";
GRANT SELECT ("id") ON TABLE "Qti__published"."items" TO "Wbr__importer";
GRANT SELECT ("title") ON TABLE "Qti__published"."items" TO "Wbr__importer";
-- offers Wbr
-- bindings Qti
-- bindings Wbr
GRANT "Wbr__importer" TO CURRENT_USER WITH INHERIT FALSE, SET TRUE;
GRANT CREATE ON SCHEMA "Wbr__imports" TO "Wbr__importer";
SET LOCAL ROLE "Wbr__importer";
CREATE VIEW "Wbr__imports"."visitor__Zone" WITH (security_barrier = true) AS SELECT g__0."id" AS "id" FROM "Qti__published"."items" AS g__0;
RESET ROLE;
REVOKE CREATE ON SCHEMA "Wbr__imports" FROM "Wbr__importer";
REVOKE "Wbr__importer" FROM CURRENT_USER;
GRANT USAGE ON SCHEMA "Wbr__imports" TO "r__Wbr__visitor";
GRANT SELECT ("id") ON TABLE "Wbr__imports"."visitor__Zone" TO "r__Wbr__visitor";
