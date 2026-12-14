CREATE SCHEMA "__grizzle_QtiTraits";
CREATE SCHEMA "Qti";
CREATE SCHEMA "QtiTraits";
CREATE TABLE "Qti"."Package" ("digest" bytea CONSTRAINT "Package_digest_not_null" NOT NULL, "package" bytea CONSTRAINT "Package_package_not_null" NOT NULL, CONSTRAINT "Package_pkey" PRIMARY KEY ("package"), CONSTRAINT "Package_digest_sha256_check" CHECK (pg_catalog.octet_length("digest") = 32), CONSTRAINT "Package_package_sha256_check" CHECK (pg_catalog.octet_length("package") = 32)) USING heap;
