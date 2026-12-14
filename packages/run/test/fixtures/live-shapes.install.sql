-- The live shapes of metis's den watches (speech-flow, media-grant-flow, media-copy, analytics-refresh at metis
-- 3e6661a83d), a timestamptz-keyed one (an attempt's item and instant), and a relation the publication does not hold,
-- over the web fixture's installation: run as a superuser after web.install.sql. Each relation is
-- published by the installation's publication and read by the web login's author role.
CREATE SCHEMA den;
CREATE TYPE den.k1 AS (a text);
CREATE TYPE den.k2 AS (a text, b text);
CREATE TYPE den.k3 AS (a text, b text, c text);
CREATE TABLE den."Live" (resource text, seat text, PRIMARY KEY (resource, seat));
CREATE TABLE den."Step" (root text, step text, kind text NOT NULL, PRIMARY KEY (root, step));
CREATE TABLE den."Result" (root text, step text, PRIMARY KEY (root, step));
CREATE TABLE den."Finish" (root text, step text, scope text NOT NULL, PRIMARY KEY (root, step));
CREATE TABLE den."Root" (root text PRIMARY KEY);
CREATE TABLE den."Scope" (root text, scope text, PRIMARY KEY (root, scope));
CREATE TABLE den."Admitted" (root text, scope text, PRIMARY KEY (root, scope));
CREATE TABLE den."Skipped" (root text, scope text, PRIMARY KEY (root, scope));
CREATE TABLE den."Exclusive" (kind text, key text, turn text, scope text NOT NULL, PRIMARY KEY (kind, key, turn));
CREATE TABLE den."Released" (kind text, key text, turn text, PRIMARY KEY (kind, key, turn));
CREATE TABLE den."Paused" (target text, turn text, PRIMARY KEY (target, turn));
CREATE TABLE den."Resumed" (target text, turn text, PRIMARY KEY (target, turn));
CREATE TABLE den."Attempt" (item text, at timestamptz, note text NOT NULL, PRIMARY KEY (item, at));
CREATE TABLE den."Unpublished" (k text PRIMARY KEY);
ALTER PUBLICATION grizzle_qti ADD TABLE den."Live", den."Step", den."Result", den."Finish", den."Root", den."Scope",
	den."Admitted", den."Skipped", den."Exclusive", den."Released", den."Paused", den."Resumed", den."Attempt";
GRANT USAGE ON SCHEMA den TO r_qti_author;
GRANT USAGE ON TYPE den.k1, den.k2, den.k3 TO r_qti_author;
GRANT SELECT ON ALL TABLES IN SCHEMA den TO r_qti_author;
