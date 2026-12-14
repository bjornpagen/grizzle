CREATE FUNCTION "__grizzle__TimebackLists".cache_probe_bump() RETURNS int8 LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET row_security = on SET plan_cache_mode = force_generic_plan SET pg_plan_advice.advice = '' SET grizzle_w.claims = '' SET TimeZone = 'UTC' SET DateStyle = 'ISO, YMD' SET IntervalStyle = 'postgres' SET extra_float_digits = 1 AS E'UPDATE "__grizzle__TimebackLists".cache_probe AS g__0 SET n = g__0.n + 1 RETURNING g__0.n AS n';
REVOKE ALL ON FUNCTION "__grizzle__TimebackLists".cache_probe_bump() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION "__grizzle__TimebackLists".cache_probe_bump() TO "l__TimebackLists__timeback_loader_app";
GRANT EXECUTE ON FUNCTION "__grizzle__TimebackLists".cache_probe_bump() TO "l__TimebackLists__timeback_writer_app";
GRANT EXECUTE ON FUNCTION "__grizzle__TimebackLists".cache_probe_bump() TO "l__TimebackLists__timeback_reader_app";
ALTER FUNCTION "__grizzle__TimebackLists".cache_probe_bump() OWNER TO "TimebackLists__internals";
