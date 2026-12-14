CREATE SCHEMA "__grizzle__Shop";
CREATE ROLE "l__Shop__web" LOGIN NOINHERIT NOBYPASSRLS;
ALTER ROLE "l__Shop__web" SET plan_cache_mode = force_generic_plan;
ALTER ROLE "l__Shop__web" SET TimeZone = 'UTC';
ALTER ROLE "l__Shop__web" SET DateStyle = 'ISO, YMD';
ALTER ROLE "l__Shop__web" SET IntervalStyle = 'postgres';
ALTER ROLE "l__Shop__web" SET extra_float_digits = 1;
DO LANGUAGE plpgsql E'BEGIN IF NOT pg_catalog.has_database_privilege(pg_catalog.current_database(), ''CONNECT WITH GRANT OPTION'') THEN RAISE insufficient_privilege USING MESSAGE = ''database CONNECT grant option required''; END IF; EXECUTE pg_catalog.format(E''GRANT CONNECT ON DATABASE %I TO %I'', pg_catalog.current_database(), E''l__Shop__web''); IF NOT EXISTS (SELECT FROM pg_catalog.pg_database d CROSS JOIN LATERAL pg_catalog.aclexplode(d.datacl) a JOIN pg_catalog.pg_roles r ON r.oid = a.grantee WHERE d.datname = pg_catalog.current_database() AND r.rolname = E''l__Shop__web'' AND a.privilege_type = ''CONNECT'') THEN RAISE insufficient_privilege USING MESSAGE = ''database CONNECT not granted''; END IF; END;';
CREATE TABLE "__grizzle__Shop".generation (ordinal int8 CONSTRAINT ordinal__not_null NOT NULL, folder text CONSTRAINT folder__not_null NOT NULL, contract text CONSTRAINT contract__not_null NOT NULL, CONSTRAINT generation__pkey PRIMARY KEY (contract), CONSTRAINT generation__ordinal__key UNIQUE (ordinal), CONSTRAINT generation__folder__key UNIQUE (folder), CONSTRAINT generation__ordinal__check CHECK (ordinal >= 0)) USING heap;
CREATE TABLE "__grizzle__Shop".migration_history (ordinal int8 CONSTRAINT ordinal__not_null NOT NULL, folder text CONSTRAINT folder__not_null NOT NULL, file text CONSTRAINT file__not_null NOT NULL, digest bytea CONSTRAINT digest__not_null NOT NULL, CONSTRAINT migration_history__pkey PRIMARY KEY (ordinal), CONSTRAINT migration_history__folder__file__key UNIQUE (folder, file), CONSTRAINT migration_history__ordinal__check CHECK (ordinal >= 0)) USING heap;
CREATE TABLE "__grizzle__Shop".installation (id bool CONSTRAINT id__not_null NOT NULL, state text CONSTRAINT state__not_null NOT NULL, advice_mode text CONSTRAINT advice_mode__not_null NOT NULL, CONSTRAINT installation__pkey PRIMARY KEY (id), CONSTRAINT installation__id__check CHECK (id), CONSTRAINT installation__state__check CHECK (state IN (E'ready', E'migrating')), CONSTRAINT installation__advice_mode__check CHECK (advice_mode IN (E'Off', E'On'))) USING heap;
CREATE TABLE "__grizzle__Shop".accepted_contract (contract text CONSTRAINT contract__not_null NOT NULL, CONSTRAINT accepted_contract__pkey PRIMARY KEY (contract)) USING heap;
CREATE TABLE "__grizzle__Shop".binding_lease (deployment text CONSTRAINT deployment__not_null NOT NULL, fingerprint text CONSTRAINT fingerprint__not_null NOT NULL, CONSTRAINT binding_lease__pkey PRIMARY KEY (deployment, fingerprint)) USING heap;
CREATE TABLE "__grizzle__Shop".plan_verdict (mode text CONSTRAINT mode__not_null NOT NULL, statement text CONSTRAINT statement__not_null NOT NULL, verdict text CONSTRAINT verdict__not_null NOT NULL, notes text[] CONSTRAINT notes__not_null NOT NULL, CONSTRAINT plan_verdict__pkey PRIMARY KEY (mode, statement)) USING heap;
ALTER TABLE "__grizzle__Shop".migration_history ADD CONSTRAINT migration_history__folder__fkey FOREIGN KEY (folder) REFERENCES "__grizzle__Shop".generation (folder);
ALTER TABLE "__grizzle__Shop".accepted_contract ADD CONSTRAINT accepted_contract__contract__fkey FOREIGN KEY (contract) REFERENCES "__grizzle__Shop".generation (contract);
-- statements
lock		LOCK TABLE "__grizzle__Shop".migration_history, "__grizzle__Shop".generation, "__grizzle__Shop".installation, "__grizzle__Shop".accepted_contract, "__grizzle__Shop".binding_lease IN SHARE ROW EXCLUSIVE MODE NOWAIT
revokeConnect		DO LANGUAGE plpgsql E'BEGIN IF NOT pg_catalog.has_database_privilege(pg_catalog.current_database(), ''CONNECT WITH GRANT OPTION'') THEN RAISE insufficient_privilege USING MESSAGE = ''database CONNECT grant option required''; END IF; EXECUTE pg_catalog.format(E''REVOKE CONNECT ON DATABASE %I FROM %I'', pg_catalog.current_database(), E''l__Shop__web''); IF pg_catalog.has_database_privilege(E''l__Shop__web'', pg_catalog.current_database(), ''CONNECT'') THEN RAISE insufficient_privilege USING MESSAGE = ''the login still holds CONNECT on the database''; END IF; END;'
handshake		SELECT CASE WHEN coalesce(current_setting(E'pg_plan_advice.feedback_warnings', true), E'') = E'' THEN E'Off' ELSE E'On' END AS mode, g__0.recorded AS recorded, current_setting(E'server_version_num')::int4 AS server_version_num, current_setting(E'plan_cache_mode') AS plan_cache_mode, current_setting(E'jit')::bool AS jit, current_setting(E'geqo')::bool AS geqo, current_setting(E'geqo_threshold')::int4 AS geqo_threshold, current_setting(E'join_collapse_limit')::int4 AS join_collapse_limit, current_setting(E'from_collapse_limit')::int4 AS from_collapse_limit, coalesce(current_setting(E'pg_stash_advice.stash_name', true), E'') AS stash FROM "__grizzle__Shop".handshake() AS g__0
fn	fence	p__0 text	bool	fenced	GZ001	grizzle__fence	SELECT true FROM "__grizzle__Shop".installation AS g__0 WHERE g__0.state = E'ready' AND EXISTS (SELECT true FROM "__grizzle__Shop".accepted_contract AS g__1 WHERE g__1.contract = p__0)	
fn	lease_binding	p__0 text,p__1 text	bool	fenced	GZ001	grizzle__fence	SELECT true FROM "__grizzle__Shop".installation AS g__0 WHERE g__0.state = E'ready' AND EXISTS (SELECT true FROM "__grizzle__Shop".accepted_contract AS g__1 WHERE g__1.contract = p__1)	INSERT INTO "__grizzle__Shop".binding_lease AS g__0 (deployment, fingerprint) VALUES (p__0, p__1) ON CONFLICT (deployment, fingerprint) DO NOTHING
fn	diagnose	p__0 text	text	answer	SELECT CASE WHEN g__0.state = E'migrating' THEN E'Migrating' WHEN EXISTS (SELECT true FROM "__grizzle__Shop".accepted_contract AS g__1 WHERE g__1.contract = p__0) THEN E'Behind' WHEN EXISTS (SELECT true FROM "__grizzle__Shop".generation AS g__1 WHERE g__1.contract = p__0) THEN E'Migrated' ELSE E'NotInstalled' END FROM "__grizzle__Shop".installation AS g__0
fn	handshake		TABLE (recorded text)	answer	SELECT g__0.advice_mode AS recorded FROM "__grizzle__Shop".installation AS g__0
fn	transition	p__0 text,p__1 text	bool	moved	GZ002	grizzle__transition	UPDATE "__grizzle__Shop".installation AS g__0 SET state = p__1 WHERE g__0.state = p__0 AND (p__0 = E'ready' OR p__1 = E'ready')
applied		SELECT g__0.folder AS folder, g__0.file AS file, g__0.digest AS digest FROM "__grizzle__Shop".migration_history AS g__0 ORDER BY g__0.ordinal
receipt	int8,text,text,bytea	INSERT INTO "__grizzle__Shop".migration_history AS g__0 (ordinal, folder, file, digest) VALUES ($1, $2, $3, $4)
install	text	INSERT INTO "__grizzle__Shop".installation AS g__0 (id, state, advice_mode) VALUES (true, E'ready', $1)
fence		SELECT "__grizzle__Shop".transition(E'ready', E'migrating')
rollback		SELECT "__grizzle__Shop".transition(E'migrating', E'ready')
serveFromReady		SELECT "__grizzle__Shop".transition(E'ready', E'ready')
serveRetry		SELECT "__grizzle__Shop".transition(E'migrating', E'ready')
adviceMode	text	UPDATE "__grizzle__Shop".installation AS g__0 SET advice_mode = $1
withdraw		DELETE FROM "__grizzle__Shop".accepted_contract AS g__0
accept	text	INSERT INTO "__grizzle__Shop".accepted_contract AS g__0 (contract) VALUES ($1)
generation	int8,text,text	INSERT INTO "__grizzle__Shop".generation AS g__0 (ordinal, folder, contract) VALUES ($1, $2, $3)
live		SELECT g__0.deployment AS deployment, g__0.fingerprint AS fingerprint FROM "__grizzle__Shop".binding_lease AS g__0 ORDER BY g__0.deployment, g__0.fingerprint
drain	text	DELETE FROM "__grizzle__Shop".binding_lease AS g__0 WHERE g__0.deployment = $1
lease	text,text	INSERT INTO "__grizzle__Shop".binding_lease AS g__0 (deployment, fingerprint) VALUES ($1, $2) ON CONFLICT (deployment, fingerprint) DO NOTHING
connectGrantable		SELECT pg_catalog.has_database_privilege(pg_catalog.current_database(), E'CONNECT WITH GRANT OPTION') AS g__0
installation		SELECT g__0.state AS state, g__0.advice_mode AS advice_mode FROM "__grizzle__Shop".installation AS g__0
accepted		SELECT g__0.contract AS contract FROM "__grizzle__Shop".accepted_contract AS g__0 ORDER BY g__0.contract
generations		SELECT g__0.contract AS contract, g__0.folder AS folder, g__0.ordinal AS ordinal FROM "__grizzle__Shop".generation AS g__0 ORDER BY g__0.ordinal
