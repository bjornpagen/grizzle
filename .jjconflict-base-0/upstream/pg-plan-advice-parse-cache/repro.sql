-- pg_plan_advice parses the whole advice string in force at every planning: a plan's cost grows with the string's
-- length, whatever the statement it plans. Run with psql -X against PostgreSQL 19 built with contrib.
\set ON_ERROR_STOP 1
LOAD 'pg_plan_advice';
CREATE TEMP TABLE adv(n int, advice text);
INSERT INTO adv SELECT n, string_agg(format('NO_GATHER(r%s) SEQ_SCAN(r%s)', i, i), ' ')
	FROM (VALUES (0), (100), (400), (1600)) AS v(n), LATERAL generate_series(1, greatest(n, 1)) AS i GROUP BY n;
UPDATE adv SET advice = '' WHERE n = 0;
CREATE FUNCTION pg_temp.plans(advice text) RETURNS numeric LANGUAGE plpgsql AS $$
DECLARE t0 timestamptz; v int;
BEGIN
	PERFORM set_config('pg_plan_advice.advice', advice, true);
	t0 := clock_timestamp();
	FOR i IN 1..2000 LOOP EXECUTE 'SELECT 1 + $1' INTO v USING i; END LOOP;
	RETURN round(extract(epoch FROM clock_timestamp() - t0) * 1e6 / 2000, 1);
END $$;
SELECT n AS atoms, length(advice) AS bytes, pg_temp.plans(advice) AS us_per_plan FROM adv ORDER BY n;
