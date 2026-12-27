CREATE ROLE "l__TimebackLists__timeback_loader_app" LOGIN NOINHERIT NOBYPASSRLS CONNECTION LIMIT 16;
ALTER ROLE "l__TimebackLists__timeback_loader_app" SET plan_cache_mode = force_generic_plan;
ALTER ROLE "l__TimebackLists__timeback_loader_app" SET default_transaction_isolation = 'read committed';
ALTER ROLE "l__TimebackLists__timeback_loader_app" SET TimeZone = 'UTC';
ALTER ROLE "l__TimebackLists__timeback_loader_app" SET DateStyle = 'ISO, YMD';
ALTER ROLE "l__TimebackLists__timeback_loader_app" SET IntervalStyle = 'postgres';
ALTER ROLE "l__TimebackLists__timeback_loader_app" SET extra_float_digits = 1;
ALTER ROLE "l__TimebackLists__timeback_loader_app" SET idle_session_timeout = 30000;
ALTER ROLE "l__TimebackLists__timeback_loader_app" SET idle_in_transaction_session_timeout = 30000;
