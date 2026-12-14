-- The cross-installation protocol of grizzle Next on PostgreSQL 19 (lane GENERATIONS; SPINE 16.1, 16.1a b; GRZ-2349).
-- Every installation K holds exactly the private tables installation, migration_history, binding_manifest and
-- binding_lease in "__grizzle_K" (names locked 14 Dec), its layers in "K_<Layer>", its roles "K_<login>".
-- This file is the database side Migrate.Generation and Migrate.Retire decide over; C-DDL prints it (Ddl.Functions).
-- Installed per installation by psql -v key=K -v internals=__grizzle_K, the function bodies' @KEY@ replaced by K and,
-- for a converted installation alone, @V1_HEAD_FOLDER@ and @V1_HEAD_FINGERPRINT@ by Migrate.Rows' qtiV1Head* (a fresh
-- installation's file drops the adopt function: it has none).
--
-- Invariants held by construction, never by a caller's care:
-- - No role but the owner holds a privilege on any private table or function; a trigger refuses every write that
--   breaks the installation row's laws whoever writes it: the served contract is the history head's; every rollback
--   target is a contract the history applied and no predecessor; the window moves only {g} -> {g, g+1} (open) or
--   {g, g+1} -> {g+1} (retire); key, first folder and origin never change; the row is never deleted.
-- - Every function addresses only its own installation ('@KEY@'), runs with search_path pg_catalog, refuses outside
--   READ COMMITTED (each statement reads what committed before it) and refuses a caller with no lock_timeout, so a
--   lock waits at most the caller's deadline; logins carry idle_in_transaction_session_timeout (the role DDL's), so no
--   idle transaction holds a row lock longer than that.
-- - A missing row is a refusal (IS DISTINCT FROM, NOT FOUND), never a pass.

-- A converted installation's schema already exists (the v1 lane moved its history into it): IF NOT EXISTS.
CREATE SCHEMA IF NOT EXISTS :"internals";
REVOKE ALL ON SCHEMA :"internals" FROM PUBLIC;

-- One row. Its key is the declared installation key: [a-z][a-z0-9]*, no `_` (so a login's or layer's name says whose
-- it is by its first segment), at most 53 bytes (so "__grizzle_<key>" fits 63), not pg or grizzle.
CREATE TABLE :"internals".installation (
  key text PRIMARY KEY CHECK (key = :'key' AND key ~ '^[a-z][a-z0-9]*$' AND octet_length(key) <= 53
                              AND key NOT IN ('pg', 'grizzle')),
  first_folder text NOT NULL,
  origin text NOT NULL CHECK (origin IN ('fresh', 'converted')),
  state text NOT NULL CHECK (state IN ('serving', 'migrating')),
  contract bytea NOT NULL CHECK (octet_length(contract) = 32),
  rollback bytea[] NOT NULL CHECK (array_position(rollback, NULL) IS NULL),
  generations int[] NOT NULL CHECK (array_position(generations, NULL) IS NULL AND generations[1] >= 1
    AND (cardinality(generations) = 1 OR (cardinality(generations) = 2 AND generations[2] = generations[1] + 1))),
  -- the plan-advice mode its plans were made under, the snapshot's: 0 off, 1 on
  advice_mode int NOT NULL CHECK (advice_mode IN (0, 1))
);
CREATE TABLE :"internals".migration_history (
  ordinal int PRIMARY KEY CHECK (ordinal >= 0),
  folder text NOT NULL UNIQUE,
  snapshot bytea NOT NULL CHECK (octet_length(snapshot) = 32),
  contract bytea NOT NULL CHECK (octet_length(contract) = 32),
  applied_at timestamptz NOT NULL DEFAULT statement_timestamp()
);
CREATE TABLE :"internals".binding_manifest (
  contract bytea NOT NULL,
  -- One meaning per column for every fact: the contract relies on the thing identified by (owner installation,
  -- namespace, name, version) having content `digest`. 'pin': an export (owner the exporter for an import, this key
  -- for its own published export): namespace its layer, name its relation, version its generation, digest its
  -- definition's. 'case': a plan case the contract's images run (owner this key, namespace the read role, name the
  -- statement's content name, version the advice mode, digest the statement's), written by migrate. 'verdict': the
  -- same identity and digest, written by grizzle verify only when the case passes. 'image': a program image of the
  -- contract (owner this key, namespace 'image', name its fingerprint, version the advice mode, digest the SHA-256 of
  -- its cases in identity order), written by migrate after the image's cases, in their transaction: the record that
  -- its case set is complete.
  fact text NOT NULL CHECK (fact IN ('pin', 'case', 'verdict', 'image')),
  owner text NOT NULL,
  namespace text NOT NULL,
  name text NOT NULL,
  version int NOT NULL CHECK (version >= 0),
  digest bytea NOT NULL CHECK (octet_length(digest) = 32),
  PRIMARY KEY (contract, fact, owner, namespace, name, version)
);
CREATE TABLE :"internals".binding_lease (
  contract bytea NOT NULL,
  fingerprint text NOT NULL,
  leased_until timestamptz NOT NULL,
  PRIMARY KEY (contract, fingerprint)
);
REVOKE ALL ON ALL TABLES IN SCHEMA :"internals" FROM PUBLIC;

-- The common preamble of every function: READ COMMITTED, and a caller-bounded lock wait.
CREATE FUNCTION :"internals".bounded() RETURNS void LANGUAGE plpgsql SET search_path = pg_catalog AS $f$
BEGIN
  IF current_setting('transaction_isolation') <> 'read committed' THEN
    RAISE EXCEPTION 'a migration or binding statement runs in read committed' USING ERRCODE = 'GZ804';
  END IF;
  IF current_setting('lock_timeout') = '0' THEN
    RAISE EXCEPTION 'no lock_timeout: the caller states its deadline' USING ERRCODE = 'GZ804';
  END IF;
END $f$;

-- The installation row's laws, whoever writes it (deferred to commit, so a transaction that appends and serves sees
-- them hold together).
CREATE FUNCTION :"internals".installation_laws() RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog AS $f$
DECLARE me text := '@KEY@'; head bytea; predecessor bytea; held int; now record;
BEGIN
  EXECUTE format('SELECT * FROM %I.installation', '__grizzle_' || me) INTO now;
  EXECUTE format('SELECT contract FROM %I.migration_history ORDER BY ordinal DESC LIMIT 1', '__grizzle_' || me) INTO head;
  IF now.contract IS DISTINCT FROM head THEN
    RAISE EXCEPTION 'the served contract is not the history head''s' USING ERRCODE = 'GZ802',
      DETAIL = format('serves %s, head %s', encode(now.contract, 'hex'), coalesce(encode(head, 'hex'), 'none'));
  END IF;
  IF now.origin = 'converted' THEN
    EXECUTE format('SELECT contract FROM %I.migration_history WHERE ordinal = 0', '__grizzle_' || me) INTO predecessor;
  END IF;
  EXECUTE format('SELECT count(*) FROM unnest($1) r WHERE r IS NOT DISTINCT FROM $2
                    OR NOT EXISTS (SELECT FROM %I.migration_history h WHERE h.contract = r)', '__grizzle_' || me)
    USING now.rollback, predecessor INTO held;
  IF held > 0 THEN
    RAISE EXCEPTION 'a rollback target is no contract the history applied' USING ERRCODE = 'GZ802';
  END IF;
  IF TG_OP = 'UPDATE' AND NEW.generations IS DISTINCT FROM OLD.generations
     AND NOT (cardinality(OLD.generations) = 1 AND NEW.generations = ARRAY[OLD.generations[1], OLD.generations[1] + 1])
     AND NOT (cardinality(OLD.generations) = 2 AND NEW.generations = ARRAY[OLD.generations[2]]) THEN
    RAISE EXCEPTION 'the window moves only by opening the next generation or retiring the previous' USING ERRCODE = 'GZ803',
      DETAIL = format('%s -> %s', OLD.generations, NEW.generations);
  END IF;
  IF TG_OP = 'UPDATE' AND (NEW.key, NEW.first_folder, NEW.origin) IS DISTINCT FROM (OLD.key, OLD.first_folder, OLD.origin) THEN
    RAISE EXCEPTION 'an installation''s key, first folder and origin never change' USING ERRCODE = 'GZ802';
  END IF;
  RETURN NULL;
END $f$;
CREATE CONSTRAINT TRIGGER installation_laws AFTER INSERT OR UPDATE ON :"internals".installation
  DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION :"internals".installation_laws();
CREATE FUNCTION :"internals".installation_kept() RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog AS $f$
BEGIN
  RAISE EXCEPTION 'an installation row is never deleted' USING ERRCODE = 'GZ802';
END $f$;
CREATE TRIGGER installation_kept BEFORE DELETE ON :"internals".installation
  FOR EACH ROW EXECUTE FUNCTION :"internals".installation_kept();

-- install: a fresh installation's row and its first folder (Migrate.Generation First, origin Fresh).
CREATE FUNCTION :"internals".install(declared text, folder text, snapshot bytea, contract bytea, advice_mode int)
RETURNS void LANGUAGE plpgsql SET search_path = pg_catalog AS $f$
DECLARE me text := '@KEY@'; n int;
BEGIN
  EXECUTE format('SELECT %I.bounded()', '__grizzle_' || me);
  IF declared IS DISTINCT FROM me THEN
    RAISE EXCEPTION 'foreign history' USING ERRCODE = 'GZ802', DETAIL = format('recorded %s declared %s', me, declared);
  END IF;
  EXECUTE format('LOCK TABLE %1$I.installation, %1$I.migration_history IN EXCLUSIVE MODE', '__grizzle_' || me);
  EXECUTE format('SELECT (SELECT count(*) FROM %1$I.installation) + (SELECT count(*) FROM %1$I.migration_history)', '__grizzle_' || me) INTO n;
  IF n > 0 THEN RAISE EXCEPTION 'fresh over history' USING ERRCODE = 'GZ802', DETAIL = me; END IF;
  EXECUTE format('INSERT INTO %I.migration_history (ordinal, folder, snapshot, contract) VALUES (0, $1, $2, $3)', '__grizzle_' || me)
    USING folder, snapshot, contract;
  EXECUTE format('INSERT INTO %I.installation VALUES ($1, $2, ''fresh'', ''serving'', $3, ''{}'', ''{1}'', $4)', '__grizzle_' || me)
    USING me, folder, contract, advice_mode;
END $f$;

-- adopt: a converted installation's Next-native baseline (Migrate.Generation Adopt, origin Converted). History row 0
-- holds the v1 head the one-shot conversion (outside Next) hands over, bound here to the one head this installation
-- converts from (@V1_HEAD_FOLDER@, @V1_HEAD_FINGERPRINT@), with the conversion's predecessor digest (the head, the v1
-- manifest digest and the frozen catalog, grants and row counts) as its contract: never presentable by a binding
-- (check_pins and the row's laws refuse it); row 1 the baseline built from the desired catalog. Next reads no v1 file.
CREATE FUNCTION :"internals".adopt(declared text, head_folder text, head_fingerprint bytea, predecessor bytea,
                                   folder text, snapshot bytea, contract bytea, advice_mode int)
RETURNS void LANGUAGE plpgsql SET search_path = pg_catalog AS $f$
DECLARE me text := '@KEY@'; n int;
BEGIN
  EXECUTE format('SELECT %I.bounded()', '__grizzle_' || me);
  IF declared IS DISTINCT FROM me THEN
    RAISE EXCEPTION 'foreign history' USING ERRCODE = 'GZ802', DETAIL = format('recorded %s declared %s', me, declared);
  END IF;
  IF head_folder IS DISTINCT FROM '@V1_HEAD_FOLDER@' OR head_fingerprint IS DISTINCT FROM '\x@V1_HEAD_FINGERPRINT@'::bytea THEN
    RAISE EXCEPTION 'not the v1 head this installation converts from' USING ERRCODE = 'GZ802',
      DETAIL = format('%s %s', head_folder, encode(head_fingerprint, 'hex'));
  END IF;
  IF octet_length(predecessor) IS DISTINCT FROM 32 OR predecessor = contract THEN
    RAISE EXCEPTION 'the predecessor is no SHA-256 digest of its own' USING ERRCODE = 'GZ802';
  END IF;
  EXECUTE format('LOCK TABLE %1$I.installation, %1$I.migration_history IN EXCLUSIVE MODE', '__grizzle_' || me);
  EXECUTE format('SELECT (SELECT count(*) FROM %1$I.installation) + (SELECT count(*) FROM %1$I.migration_history)', '__grizzle_' || me) INTO n;
  IF n > 0 THEN RAISE EXCEPTION 'fresh over history' USING ERRCODE = 'GZ802', DETAIL = me; END IF;
  EXECUTE format('INSERT INTO %I.migration_history (ordinal, folder, snapshot, contract) VALUES (0, $1, $2, $3), (1, $4, $5, $6)', '__grizzle_' || me)
    USING head_folder, head_fingerprint, predecessor, folder, snapshot, contract;
  EXECUTE format('INSERT INTO %I.installation VALUES ($1, $2, ''converted'', ''serving'', $3, ''{}'', ''{1}'', $4)', '__grizzle_' || me)
    USING me, head_folder, contract, advice_mode;
END $f$;

-- append: a migration folder over the recorded head (Migrate.Generation After), under the history's lock and this
-- installation's row FOR UPDATE: refuses another declared key, another history, a replay of any applied folder, and
-- a moved head (folder or snapshot). It serves the folder's contract in the same statement: the served contract is
-- the head's by construction.
CREATE FUNCTION :"internals".append(declared text, first text, predecessor text, predecessor_snapshot bytea,
                                    folder text, snapshot bytea, contract bytea)
RETURNS int LANGUAGE plpgsql SET search_path = pg_catalog AS $f$
DECLARE me text := '@KEY@'; i record; head record; applied bool;
BEGIN
  EXECUTE format('SELECT %I.bounded()', '__grizzle_' || me);
  IF declared IS DISTINCT FROM me THEN
    RAISE EXCEPTION 'foreign history' USING ERRCODE = 'GZ802', DETAIL = format('recorded %s declared %s', me, declared);
  END IF;
  EXECUTE format('LOCK TABLE %I.migration_history IN EXCLUSIVE MODE', '__grizzle_' || me);
  EXECUTE format('SELECT * FROM %I.installation FOR UPDATE', '__grizzle_' || me) INTO i;
  IF i.key IS DISTINCT FROM declared THEN
    RAISE EXCEPTION 'foreign history' USING ERRCODE = 'GZ802', DETAIL = format('recorded %s declared %s', i.key, declared);
  END IF;
  IF i.first_folder IS DISTINCT FROM first THEN
    RAISE EXCEPTION 'other history' USING ERRCODE = 'GZ802', DETAIL = format('recorded %s committed %s', i.first_folder, first);
  END IF;
  EXECUTE format('SELECT EXISTS (SELECT FROM %I.migration_history WHERE folder = $1)', '__grizzle_' || me) USING folder INTO applied;
  IF applied THEN
    RAISE EXCEPTION 'replay' USING ERRCODE = 'GZ802', DETAIL = format('%s already applied', folder);
  END IF;
  EXECUTE format('SELECT * FROM %I.migration_history ORDER BY ordinal DESC LIMIT 1', '__grizzle_' || me) INTO head;
  IF head.folder IS DISTINCT FROM predecessor OR head.snapshot IS DISTINCT FROM predecessor_snapshot THEN
    RAISE EXCEPTION 'head moved' USING ERRCODE = 'GZ802', DETAIL = format('recorded %s predecessor %s', head.folder, predecessor);
  END IF;
  EXECUTE format('INSERT INTO %I.migration_history (ordinal, folder, snapshot, contract) VALUES ($1, $2, $3, $4)',
                 '__grizzle_' || me) USING head.ordinal + 1, folder, snapshot, contract;
  EXECUTE format('UPDATE %I.installation SET contract = $1', '__grizzle_' || me) USING contract;
  RETURN head.ordinal + 1;
END $f$;

-- set_rollback: the contracts the installation may roll back to (the row's laws admit only applied, non-predecessor
-- contracts).
CREATE FUNCTION :"internals".set_rollback(targets bytea[]) RETURNS void LANGUAGE plpgsql SET search_path = pg_catalog AS $f$
DECLARE me text := '@KEY@';
BEGIN
  EXECUTE format('SELECT %I.bounded()', '__grizzle_' || me);
  EXECUTE format('SELECT 1 FROM %I.installation FOR UPDATE', '__grizzle_' || me);
  EXECUTE format('UPDATE %I.installation SET rollback = $1', '__grizzle_' || me) USING targets;
END $f$;

-- open_generation: from Settled g, Transition [g, g+1]; the exporter's migrate calls it in the transaction that
-- publishes g+1's pins. From a Transition it is refused (no third generation).
CREATE FUNCTION :"internals".open_generation() RETURNS int LANGUAGE plpgsql SET search_path = pg_catalog AS $f$
DECLARE me text := '@KEY@'; i record;
BEGIN
  EXECUTE format('SELECT %I.bounded()', '__grizzle_' || me);
  EXECUTE format('SELECT * FROM %I.installation FOR UPDATE', '__grizzle_' || me) INTO i;
  IF cardinality(i.generations) <> 1 THEN
    RAISE EXCEPTION 'a transition is open' USING ERRCODE = 'GZ803', DETAIL = i.generations::text;
  END IF;
  EXECUTE format('UPDATE %I.installation SET generations = $1', '__grizzle_' || me) USING ARRAY[i.generations[1], i.generations[1] + 1];
  RETURN i.generations[1] + 1;
END $f$;

-- check_pins: every import the contract's manifest pins is live at its owner, published by that owner at the same
-- definition, and released to the login at the pinned generation's own view (GZ801, HINT one of five kinds; DETAIL
-- the contract's hex for unrecorded, else {owner,relation}). Pins are scanned in (owner, name) order and the refusal
-- is the highest kind (wrong-owner > not-released > not-live > definition-differs) at its first pin.
-- Locks: this installation's row FOR SHARE (append, set_rollback, open_generation and retire take FOR UPDATE), and
-- each owner's row FOR SHARE in owner order: whichever commits second sees the first.
CREATE FUNCTION :"internals".check_pins(contract bytea, login name) RETURNS void LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog AS $f$
DECLARE
  me text := '@KEY@'; i record; x record; r record; d bytea; view regclass; kind text; recorded bool; published bool;
  predecessor bytea; best int := 0; bestKind text; bestPin text[];
  ranks constant jsonb := '{"wrong-owner": 4, "not-released": 3, "not-live": 2, "definition-differs": 1}';
BEGIN
  EXECUTE format('SELECT %I.bounded()', '__grizzle_' || me);
  EXECUTE format('SELECT * FROM %I.installation FOR SHARE', '__grizzle_' || me) INTO i;
  EXECUTE format('SELECT EXISTS (SELECT FROM %I.migration_history WHERE contract = $1)', '__grizzle_' || me) USING contract INTO recorded;
  IF i.origin = 'converted' THEN
    EXECUTE format('SELECT contract FROM %I.migration_history WHERE ordinal = 0', '__grizzle_' || me) INTO predecessor;
  END IF;
  IF i.key IS NULL OR contract IS NULL OR NOT recorded OR contract IS NOT DISTINCT FROM predecessor
     OR NOT coalesce(contract = i.contract OR contract = ANY (i.rollback), false) THEN
    RAISE EXCEPTION 'binding unrecorded' USING ERRCODE = 'GZ801', DETAIL = coalesce(encode(contract, 'hex'), ''), HINT = 'unrecorded';
  END IF;
  -- a login of another installation is never released here
  IF split_part(login, '_', 1) IS DISTINCT FROM me THEN
    RAISE EXCEPTION 'binding refused' USING ERRCODE = 'GZ801', DETAIL = ARRAY[me, login::text]::text, HINT = 'not-released';
  END IF;
  FOR r IN EXECUTE format('SELECT * FROM %I.binding_manifest WHERE fact = ''pin'' AND contract = $1 AND owner <> $2
                           ORDER BY owner, name, namespace, version', '__grizzle_' || me) USING contract, me LOOP
    kind := NULL; x := NULL; d := NULL; view := NULL;
    BEGIN
      EXECUTE format('SELECT * FROM %I.installation FOR SHARE', '__grizzle_' || r.owner) INTO x;
      IF x.key IS NULL THEN kind := 'wrong-owner'; END IF;
    EXCEPTION WHEN undefined_table OR invalid_schema_name THEN kind := 'wrong-owner';
    END;
    IF kind IS NULL THEN
      EXECUTE format('SELECT EXISTS (SELECT FROM %I.binding_manifest WHERE fact = ''pin'' AND contract = $1 AND owner = $2
                        AND namespace = $3 AND name = $4)', '__grizzle_' || r.owner) USING x.contract, r.owner, r.namespace, r.name INTO published;
      IF NOT published THEN kind := 'wrong-owner'; END IF;
    END IF;
    IF kind IS NULL THEN
      IF NOT coalesce(r.version = ANY (x.generations), false) THEN kind := 'not-live';
      ELSE
        -- released at the pinned generation: its own view, live while the generation is
        view := to_regclass(format('%I.%I', r.owner || '_' || r.namespace, r.name || '_g' || r.version));
        IF view IS NULL OR NOT has_table_privilege(login, view, 'SELECT') THEN kind := 'not-released';
        ELSE
          EXECUTE format('SELECT digest FROM %I.binding_manifest WHERE fact = ''pin'' AND contract = $1 AND owner = $2
                            AND namespace = $3 AND name = $4 AND version = $5', '__grizzle_' || r.owner)
            USING x.contract, r.owner, r.namespace, r.name, r.version INTO d;
          IF d IS DISTINCT FROM r.digest THEN kind := 'definition-differs'; END IF;
        END IF;
      END IF;
    END IF;
    IF kind IS NOT NULL AND (ranks ->> kind)::int > best THEN
      best := (ranks ->> kind)::int; bestKind := kind; bestPin := ARRAY[r.owner, r.name];
    END IF;
  END LOOP;
  IF best > 0 THEN
    RAISE EXCEPTION 'binding refused' USING ERRCODE = 'GZ801', DETAIL = bestPin::text, HINT = bestKind;
  END IF;
END $f$;

-- check_verified (reference body; PLAN-VERIFY owns it): the image is one the contract's manifest records with the
-- digest of exactly the contract's cases (its case set complete), the case set is not empty, the server's plan-advice
-- mode (read from the server's preload settings, which no session sets) is the installation's, and each case at that
-- mode has its verdict; else GZ801 HINT unverified, DETAIL the fingerprint.
CREATE FUNCTION :"internals".check_verified(contract bytea, fingerprint text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog AS $f$
DECLARE
  me text := '@KEY@'; mode int; i record; image bytea; cases int; unmatched int; expected bytea;
BEGIN
  SELECT CASE WHEN EXISTS (SELECT FROM pg_settings WHERE name IN ('shared_preload_libraries', 'session_preload_libraries')
                             AND setting ~ '(^|[ ,])pg_plan_advice($|[ ,])') THEN 1 ELSE 0 END INTO mode;
  EXECUTE format('SELECT * FROM %I.installation', '__grizzle_' || me) INTO i;
  EXECUTE format('SELECT digest FROM %I.binding_manifest WHERE fact = ''image'' AND contract = $1 AND owner = $2
                    AND namespace = ''image'' AND name = $3 AND version = $4', '__grizzle_' || me)
    USING contract, me, fingerprint, mode INTO image;
  EXECUTE format('SELECT count(*), sha256(convert_to(coalesce(string_agg(namespace || '' '' || name || '' '' || encode(digest, ''hex''), '',''
                    ORDER BY namespace, name), ''''), ''UTF8''))
                    FROM %I.binding_manifest WHERE fact = ''case'' AND contract = $1 AND owner = $2 AND version = $3', '__grizzle_' || me)
    USING contract, me, mode INTO cases, expected;
  EXECUTE format('SELECT count(*) FROM %1$I.binding_manifest c WHERE c.fact = ''case'' AND c.contract = $1 AND c.version = $2
                    AND NOT EXISTS (SELECT FROM %1$I.binding_manifest v WHERE v.fact = ''verdict'' AND v.contract = c.contract
                      AND (v.owner, v.namespace, v.name, v.version, v.digest) = (c.owner, c.namespace, c.name, c.version, c.digest))',
                 '__grizzle_' || me) USING contract, mode INTO unmatched;
  IF i.advice_mode IS DISTINCT FROM mode OR image IS NULL OR image IS DISTINCT FROM expected OR cases = 0 OR unmatched > 0 THEN
    RAISE EXCEPTION 'binding unverified' USING ERRCODE = 'GZ801', DETAIL = fingerprint, HINT = 'unverified';
  END IF;
END $f$;

-- lease_binding: an image's lease, after check_pins as the session's login and check_verified, in one round trip.
CREATE FUNCTION :"internals".lease_binding(contract bytea, fingerprint text) RETURNS bool LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog AS $f$
DECLARE me text := '@KEY@';
BEGIN
  EXECUTE format('SELECT %I.check_pins($1, $2)', '__grizzle_' || me) USING contract, session_user;
  EXECUTE format('SELECT %I.check_verified($1, $2)', '__grizzle_' || me) USING contract, fingerprint;
  EXECUTE format('INSERT INTO %I.binding_lease VALUES ($1, $2, statement_timestamp() + interval ''1 day'')
                  ON CONFLICT (contract, fingerprint) DO UPDATE SET leased_until = excluded.leased_until', '__grizzle_' || me)
    USING contract, fingerprint;
  RETURN true;
END $f$;

-- set_release: grant or revoke a consumer login's release role under this installation's row FOR UPDATE, so no
-- check_pins (FOR SHARE) commits a lease against a release changed under it.
CREATE FUNCTION :"internals".set_release(release name, login name, granted bool) RETURNS void LANGUAGE plpgsql
SET search_path = pg_catalog AS $f$
DECLARE me text := '@KEY@';
BEGIN
  EXECUTE format('SELECT %I.bounded()', '__grizzle_' || me);
  EXECUTE format('SELECT 1 FROM %I.installation FOR UPDATE', '__grizzle_' || me);
  IF granted THEN EXECUTE format('GRANT %I TO %I', release, login); ELSE EXECUTE format('REVOKE %I FROM %I', release, login); END IF;
END $f$;

-- retire: closes this installation's Transition [prev, prev + 1] in one transaction, only with the discharge
-- (Migrate.Retire.discharge) read from recorded rows after this installation's row FOR UPDATE (every binding creator
-- holds it FOR SHARE, so each fact read here is committed or waits, at most the caller's lock_timeout).
-- Installations are the "__grizzle_<key>" schemas holding an installation table (another schema is none; an
-- installation table with no row is unrecorded). For another installation: its current contract's imports of prev
-- (reader), its rollback targets' (rollback target), its live leases' (leased image) and its unended den roots'
-- (den work, read from every flow_root table of its layers in the catalog, never from a flag). For this installation:
-- its rollback targets only (its own images and den roots read its own tables, never its views of prev). A contract
-- named that the history does not hold is 'unrecorded', a record the caller cannot read 'unreadable'; both block.
-- It drops every view of prev the catalog holds in its layers, in one RESTRICT statement.
CREATE FUNCTION :"internals".retire(prev int) RETURNS void LANGUAGE plpgsql SET search_path = pg_catalog AS $f$
DECLARE
  me text := '@KEY@'; i record; c text; ci record; blockers text[] := '{}'; v record; views text; dens text; hit bool; recorded bool;
  imports constant text := 'SELECT EXISTS (SELECT FROM %I.binding_manifest WHERE fact = ''pin'' AND contract = $1 AND owner = $2 AND version = $3)';
BEGIN
  EXECUTE format('SELECT %I.bounded()', '__grizzle_' || me);
  EXECUTE format('SELECT * FROM %I.installation FOR UPDATE', '__grizzle_' || me) INTO i;
  IF i.generations IS DISTINCT FROM ARRAY[prev, prev + 1] THEN
    RAISE EXCEPTION 'no transition from generation %', prev USING ERRCODE = 'GZ803';
  END IF;
  FOR c IN SELECT substr(s.nspname, 11) FROM pg_namespace s JOIN pg_class t ON t.relnamespace = s.oid
           WHERE s.nspname LIKE '\_\_grizzle\_%' AND t.relname = 'installation' AND t.relkind = 'r' ORDER BY 1 LOOP
    BEGIN
      ci := NULL;
      EXECUTE format('SELECT * FROM %I.installation', '__grizzle_' || c) INTO ci;
      IF ci.key IS NULL THEN blockers := blockers || ('unrecorded:' || c || '.installation'); CONTINUE; END IF;
      SELECT string_agg(format('SELECT f.contract, f.root FROM %I.flow_root f WHERE NOT f.ended', s.nspname), ' UNION ALL ')
        INTO dens FROM pg_namespace s JOIN pg_class t ON t.relnamespace = s.oid
        WHERE s.nspname LIKE c || '\_%' AND t.relname = 'flow_root' AND t.relkind = 'r';
      FOR v IN EXECUTE format(
        'SELECT ''reader'' AS role, $1 AS contract, '''' AS item WHERE $3
         UNION ALL SELECT ''rollback'', r, encode(r, ''hex'') FROM unnest($2) r
         UNION ALL SELECT ''image'', l.contract, l.fingerprint FROM %1$I.binding_lease l WHERE $3 AND l.leased_until > statement_timestamp()
         UNION ALL SELECT ''den'', d.contract, d.root FROM (%2$s) d WHERE $3',
        '__grizzle_' || c, coalesce(dens, 'SELECT NULL::bytea AS contract, NULL::text AS root WHERE false'))
        USING ci.contract, ci.rollback, c <> me LOOP
        EXECUTE format('SELECT EXISTS (SELECT FROM %I.migration_history WHERE contract = $1)', '__grizzle_' || c) USING v.contract INTO recorded;
        IF NOT recorded THEN blockers := blockers || ('unrecorded:' || c || ' ' || v.role || ' ' || v.item); CONTINUE; END IF;
        EXECUTE format(imports, '__grizzle_' || c) USING v.contract, me, prev INTO hit;
        IF hit THEN blockers := blockers || (v.role || ':' || c || ' ' || v.item); END IF;
      END LOOP;
    EXCEPTION
      WHEN undefined_table OR invalid_schema_name OR undefined_column THEN blockers := blockers || ('unrecorded:' || c || ' ' || SQLERRM);
      WHEN insufficient_privilege THEN blockers := blockers || ('unreadable:' || c || ' ' || SQLERRM);
    END;
  END LOOP;
  IF cardinality(blockers) > 0 THEN
    RAISE EXCEPTION 'retirement of %.g% refused', me, prev USING ERRCODE = 'GZ803', DETAIL = array_to_string(blockers, ' | ');
  END IF;
  SELECT string_agg(format('%I.%I', s.nspname, t.relname), ', ' ORDER BY s.nspname, t.relname) INTO views
    FROM pg_class t JOIN pg_namespace s ON s.oid = t.relnamespace
    WHERE s.nspname LIKE me || '\_%' AND t.relkind = 'v' AND t.relname LIKE '%\_g' || prev;
  IF views IS NOT NULL THEN EXECUTE 'DROP VIEW ' || views || ' RESTRICT'; END IF;
  EXECUTE format('UPDATE %I.installation SET generations = ARRAY[$1]', '__grizzle_' || me) USING prev + 1;
END $f$;

REVOKE ALL ON ALL FUNCTIONS IN SCHEMA :"internals" FROM PUBLIC;
