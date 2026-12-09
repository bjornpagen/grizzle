#!/bin/sh
# A root split of a WITHOUT OVERLAPS GiST index fails with XX000 on keys far under the single-tuple limit.
# usage: repro.sh <psql connection options...>; needs btree_gist. Each statement stands alone.
psql -X -v ON_ERROR_STOP=0 "$@" <<'SQL'
CREATE EXTENSION IF NOT EXISTS btree_gist;
DROP TABLE IF EXISTS gist_root_split;
CREATE TABLE gist_root_split (k text, during daterange, PRIMARY KEY (k, during WITHOUT OVERLAPS));
-- 2,665-byte texts (the B-tree's room beside a daterange): the fourth row's root split fails.
INSERT INTO gist_root_split
SELECT string_agg(substr(encode(sha256((i::text || '.' || j::text)::bytea), 'hex'), 1, 1), ''), daterange('2000-01-01'::date + i, '2000-01-01'::date + i + 1)
FROM generate_series(1, 4) i, generate_series(1, 2665) j GROUP BY i;
-- ERROR:  failed to add item to index page in "gist_root_split_pkey"
SQL
