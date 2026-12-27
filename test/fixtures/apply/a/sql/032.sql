CREATE DOMAIN "__grizzle__TimebackLists".digest32 AS bytea NOT NULL CONSTRAINT digest32__len CHECK (pg_catalog.octet_length(VALUE) = 32);
