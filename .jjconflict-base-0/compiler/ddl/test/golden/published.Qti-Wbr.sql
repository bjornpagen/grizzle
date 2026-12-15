-- Qti
CREATE ROLE "Qti__publisher" NOLOGIN NOINHERIT NOBYPASSRLS;
CREATE SCHEMA "__grizzle__Qti__published";
GRANT USAGE ON SCHEMA "Qti" TO "Qti__publisher";
GRANT SELECT ("id") ON TABLE "Qti"."Item" TO "Qti__publisher";
GRANT SELECT ("title") ON TABLE "Qti"."Item" TO "Qti__publisher";
GRANT "Qti__publisher" TO CURRENT_USER WITH INHERIT FALSE, SET TRUE;
GRANT CREATE ON SCHEMA "__grizzle__Qti__published" TO "Qti__publisher";
SET LOCAL ROLE "Qti__publisher";
CREATE VIEW "__grizzle__Qti__published"."items" WITH (security_barrier = true) AS SELECT g__0."id" AS "id", g__0."title" AS "title" FROM "Qti"."Item" AS g__0;
RESET ROLE;
REVOKE CREATE ON SCHEMA "__grizzle__Qti__published" FROM "Qti__publisher";
REVOKE "Qti__publisher" FROM CURRENT_USER;
-- Wbr
CREATE ROLE "Wbr__importer" NOLOGIN NOINHERIT NOBYPASSRLS;
CREATE SCHEMA "__grizzle__Wbr__imports";
GRANT USAGE ON SCHEMA "__grizzle__Qti__published" TO "Wbr__importer";
GRANT SELECT ("id") ON TABLE "__grizzle__Qti__published"."items" TO "Wbr__importer";
GRANT "Wbr__importer" TO CURRENT_USER WITH INHERIT FALSE, SET TRUE;
GRANT CREATE ON SCHEMA "__grizzle__Wbr__imports" TO "Wbr__importer";
SET LOCAL ROLE "Wbr__importer";
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
CREATE VIEW "__grizzle__Wbr__imports"."visitor__Zone" WITH (security_barrier = true) AS SELECT "visitor__Zone"."id" AS "id" FROM "__grizzle__Qti__published"."items" AS "visitor__Zone";
=======
CREATE VIEW "__grizzle__Wbr__imports".pb__pijh6rmznp7hwcoh4humcshao4tf6ba6ojs5fagkmxhurpf25wea WITH (security_barrier = true) AS SELECT pb__pijh6rmznp7hwcoh4humcshao4tf6ba6ojs5fagkmxhurpf25wea."id" AS "id" FROM "__grizzle__Qti__published"."items" AS pb__pijh6rmznp7hwcoh4humcshao4tf6ba6ojs5fagkmxhurpf25wea;
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
RESET ROLE;
REVOKE CREATE ON SCHEMA "__grizzle__Wbr__imports" FROM "Wbr__importer";
REVOKE "Wbr__importer" FROM CURRENT_USER;
GRANT USAGE ON SCHEMA "__grizzle__Wbr__imports" TO "r__Wbr__visitor";
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
GRANT SELECT ("id") ON TABLE "__grizzle__Wbr__imports"."visitor__Zone" TO "r__Wbr__visitor";
=======
GRANT SELECT ("id") ON TABLE "__grizzle__Wbr__imports".pb__pijh6rmznp7hwcoh4humcshao4tf6ba6ojs5fagkmxhurpf25wea TO "r__Wbr__visitor";
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
