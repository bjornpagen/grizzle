CREATE SCHEMA "__grizzle__QtiTraits";
CREATE SCHEMA "Qti";
CREATE SCHEMA "QtiTraits";
CREATE TABLE "Qti"."Package" ("digest" bytea CONSTRAINT "digest__not_null" NOT NULL, "package" bytea CONSTRAINT "package__not_null" NOT NULL, CONSTRAINT "Package__pkey" PRIMARY KEY ("package"), CONSTRAINT "digest__sha256__check" CHECK (pg_catalog.octet_length("digest") = 32), CONSTRAINT "package__sha256__check" CHECK (pg_catalog.octet_length("package") = 32)) USING heap;
