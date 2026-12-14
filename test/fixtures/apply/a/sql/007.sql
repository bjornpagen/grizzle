CREATE ROLE "l__TimebackLists__timeback_reader_app" LOGIN NOINHERIT NOBYPASSRLS CONNECTION LIMIT 48;
ALTER ROLE "l__TimebackLists__timeback_reader_app" SET plan_cache_mode = force_generic_plan;
ALTER ROLE "l__TimebackLists__timeback_reader_app" SET TimeZone = 'UTC';
ALTER ROLE "l__TimebackLists__timeback_reader_app" SET DateStyle = 'ISO, YMD';
ALTER ROLE "l__TimebackLists__timeback_reader_app" SET IntervalStyle = 'postgres';
ALTER ROLE "l__TimebackLists__timeback_reader_app" SET extra_float_digits = 1;
