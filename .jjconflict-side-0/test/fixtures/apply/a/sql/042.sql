CREATE FUNCTION "__grizzle__TimebackLists".handshake() RETURNS TABLE (recorded text) LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, pg_temp SET row_security = on SET plan_cache_mode = force_generic_plan SET pg_plan_advice.advice = '' SET grizzle_w.claims = '' SET TimeZone = 'UTC' SET DateStyle = 'ISO, YMD' SET IntervalStyle = 'postgres' SET extra_float_digits = 1 AS E'SELECT g__0.advice_mode AS recorded FROM "__grizzle__TimebackLists".installation AS g__0';
REVOKE ALL ON FUNCTION "__grizzle__TimebackLists".handshake() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION "__grizzle__TimebackLists".handshake() TO "l__TimebackLists__timeback_loader_app";
GRANT EXECUTE ON FUNCTION "__grizzle__TimebackLists".handshake() TO "l__TimebackLists__timeback_writer_app";
GRANT EXECUTE ON FUNCTION "__grizzle__TimebackLists".handshake() TO "l__TimebackLists__timeback_reader_app";
ALTER FUNCTION "__grizzle__TimebackLists".handshake() OWNER TO "TimebackLists__internals";
