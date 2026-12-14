-- The cross-installation protocol of grizzle Next on PostgreSQL 19 (lane GENERATIONS; SPINE 16.1, 16.1a b; GRZ-2349).
-- Every installation K holds exactly the private tables installation, migration_history, binding_manifest and
-- binding_lease in "__grizzle_K" (names locked 14 Dec), its layers in "K_<layer>", its roles "K_<login>".
-- This file is the database side Migrate.Generation and Migrate.Retire decide over; C-DDL prints it (Ddl.Functions).
-- Installed per installation with psql -v key=K -v internals=__grizzle_K, @KEY@ replaced by K (function bodies).

-- A converted installation's schema already exists (the v1 lane moved its history into it): IF NOT EXISTS.
CREATE SCHEMA IF NOT EXISTS :"internals";
-- One row: the declared key, the first folder of its history, the contract it serves, the contracts it can roll back
-- to (each still has its manifest), its live interface generations (one settled, or prev and next), and the layer
-- holding its den roots ('none' when it runs no den flow).
CREATE TABLE :"internals".installation (
  key text PRIMARY KEY CHECK (key = :'key'),
  first_folder text NOT NULL,
  state text NOT NULL CHECK (state IN ('serving', 'migrating')),
  contract bytea NOT NULL,
  rollback bytea[] NOT NULL,
  generations int[] NOT NULL CHECK (cardinality(generations) = 1
    OR (cardinality(generations) = 2 AND generations[2] = generations[1] + 1)),
  den text NOT NULL
);
CREATE TABLE :"internals".migration_history (
  ordinal int PRIMARY KEY,
  folder text NOT NULL UNIQUE,
  snapshot bytea NOT NULL,
  contract bytea NOT NULL,
  applied_at timestamptz NOT NULL DEFAULT statement_timestamp()
);
-- What a contract binds: its own exports per live generation (owner = this key) and its imports (owner = the
-- exporter's key); owner and layer apart.
CREATE TABLE :"internals".binding_manifest (
  contract bytea NOT NULL,
  -- 'pin': an import (owner the exporter) or a published export (owner this key) at a generation, its definition's
  -- digest; 'case': an expected plan case of the contract (layer the read role, relation the statement's content
  -- name, generation the advice mode, 0 off or 1 on, definition the statement's digest), written by migrate;
  -- 'verdict': the same key, written by grizzle verify only for a passing case, definition the digest it read back
  fact text NOT NULL CHECK (fact IN ('pin', 'case', 'verdict')),
  owner text NOT NULL,
  layer text NOT NULL,
  relation text NOT NULL,
  generation int NOT NULL,
  definition bytea NOT NULL,
  PRIMARY KEY (contract, fact, owner, layer, relation, generation)
);
CREATE TABLE :"internals".binding_lease (
  contract bytea NOT NULL,
  fingerprint text NOT NULL,
  leased_until timestamptz NOT NULL,
  PRIMARY KEY (contract, fingerprint)
);

-- Every function addresses only its own installation's tables ('@KEY@'), reads with search_path pg_catalog, and treats a
-- missing row as a refusal (IS DISTINCT FROM, NOT FOUND), never as a pass. A contract is recorded exactly when a
-- migration_history row holds it; its manifest may hold no row (a contract that imports and exports nothing).

-- The append check (Migrate.Generation.checkAppend) as the runner's statement, under the history's lock and this
-- installation's row FOR UPDATE (which serializes it with retire and with every check_pins of a consumer): refuses
-- another declared key, another history, a replay of any applied folder, and a moved head (folder or snapshot).
CREATE FUNCTION :"internals".append(declared text, first text, predecessor text, predecessor_snapshot bytea,
                                    folder text, snapshot bytea, contract bytea)
RETURNS int LANGUAGE plpgsql SET search_path = pg_catalog AS $f$
DECLARE me text := '@KEY@'; i record; head record; applied bool;
BEGIN
  IF declared IS DISTINCT FROM me THEN
    RAISE EXCEPTION 'foreign history' USING ERRCODE = 'GZ802', DETAIL = format('recorded %s declared %s', me, declared);
  END IF;
  EXECUTE format('LOCK TABLE %I.migration_history IN EXCLUSIVE MODE NOWAIT', '__grizzle_' || me);
  EXECUTE format('SELECT * FROM %I.installation FOR UPDATE', '__grizzle_' || me) INTO i;
  IF i.key IS DISTINCT FROM declared THEN
    RAISE EXCEPTION 'foreign history' USING ERRCODE = 'GZ802', DETAIL = format('recorded %s declared %s', i.key, declared);
  END IF;
  IF i.first_folder IS DISTINCT FROM first THEN
    RAISE EXCEPTION 'other history' USING ERRCODE = 'GZ802', DETAIL = format('recorded %s committed %s', i.first_folder, first);
  END IF;
  -- the contract the installation serves must be one its history holds: a contract changed outside migrate is drift
  EXECUTE format('SELECT EXISTS (SELECT FROM %I.migration_history WHERE contract = $1)', '__grizzle_' || me) USING i.contract INTO applied;
  IF NOT applied THEN
    RAISE EXCEPTION 'contract drift' USING ERRCODE = 'GZ802', DETAIL = format('installation serves %s, which no applied folder holds', encode(i.contract, 'hex'));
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
  RETURN head.ordinal + 1;
END $f$;

-- check_pins: every import the contract's manifest pins is live at its owner, published by that owner at the same
-- definition, and released to the login (GZ801, HINT one of five kinds; DETAIL the contract's hex for unrecorded,
-- else {owner,relation}). Pins are scanned in (owner, relation) order and the refusal is the highest kind
-- (wrong-owner > not-released > not-live > definition-differs) at its first pin, so one state gives one refusal.
-- Locks: this installation's row FOR SHARE (a migrate moving the head or closing rollback takes FOR UPDATE), and each
-- owner's row FOR SHARE in owner order (the owner's retire, migrate and set_release take FOR UPDATE): whichever
-- commits second sees the first. Every binding creator calls it in its own transaction: a consumer's migrate after
-- writing the contract's manifest, lease_binding before each lease and renewal, den before admitting a root.
CREATE FUNCTION :"internals".check_pins(contract bytea, login name) RETURNS void LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog AS $f$
DECLARE
  me text := '@KEY@'; i record; x record; r record; d bytea; view regclass; kind text; recorded bool; published bool;
  best int := 0; bestKind text; bestPin text[];
  ranks constant jsonb := '{"wrong-owner": 4, "not-released": 3, "not-live": 2, "definition-differs": 1}';
BEGIN
  EXECUTE format('SELECT * FROM %I.installation FOR SHARE', '__grizzle_' || me) INTO i;
  EXECUTE format('SELECT EXISTS (SELECT FROM %I.migration_history WHERE contract = $1)', '__grizzle_' || me) USING contract INTO recorded;
  IF i.key IS NULL OR contract IS NULL OR NOT recorded
     OR NOT coalesce(contract = i.contract OR contract = ANY (i.rollback), false) THEN
    RAISE EXCEPTION 'binding unrecorded' USING ERRCODE = 'GZ801', DETAIL = coalesce(encode(contract, 'hex'), ''), HINT = 'unrecorded';
  END IF;
  -- a login of another installation is never released here
  IF split_part(login, '_', 1) IS DISTINCT FROM me THEN
    RAISE EXCEPTION 'binding refused' USING ERRCODE = 'GZ801', DETAIL = ARRAY[me, login::text]::text, HINT = 'not-released';
  END IF;
  FOR r IN EXECUTE format('SELECT * FROM %I.binding_manifest WHERE fact = ''pin'' AND contract = $1 AND owner <> $2 ORDER BY owner, relation, layer, generation',
                          '__grizzle_' || me) USING contract, me LOOP
    kind := NULL; x := NULL; d := NULL; view := NULL;
    BEGIN
      EXECUTE format('SELECT * FROM %I.installation FOR SHARE', '__grizzle_' || r.owner) INTO x;
      IF x.key IS NULL THEN kind := 'wrong-owner'; END IF;
    EXCEPTION WHEN undefined_table OR invalid_schema_name THEN kind := 'wrong-owner';
    END;
    IF kind IS NULL THEN
      EXECUTE format('SELECT EXISTS (SELECT FROM %I.binding_manifest WHERE fact = ''pin'' AND contract = $1 AND owner = $2 AND layer = $3 AND relation = $4)',
                     '__grizzle_' || r.owner) USING x.contract, r.owner, r.layer, r.relation INTO published;
      IF NOT published THEN kind := 'wrong-owner'; END IF;
    END IF;
    IF kind IS NULL THEN
      -- released: the owner's newest live view of the relation, so a revocation reads as not-released before not-live
      view := to_regclass(format('%I.%I', r.owner || '_' || r.layer, r.relation || '_g' || x.generations[cardinality(x.generations)]));
      IF view IS NULL OR NOT has_table_privilege(login, view, 'SELECT') THEN kind := 'not-released';
      ELSIF NOT coalesce(r.generation = ANY (x.generations), false) THEN kind := 'not-live';
      ELSE
        EXECUTE format('SELECT definition FROM %I.binding_manifest WHERE fact = ''pin'' AND contract = $1 AND owner = $2 AND layer = $3 AND relation = $4 AND generation = $5',
                       '__grizzle_' || r.owner) USING x.contract, r.owner, r.layer, r.relation, r.generation INTO d;
        IF d IS DISTINCT FROM r.definition THEN kind := 'definition-differs'; END IF;
      END IF;
    END IF;
    IF kind IS NOT NULL AND (ranks ->> kind)::int > best THEN
      best := (ranks ->> kind)::int; bestKind := kind; bestPin := ARRAY[r.owner, r.relation];
    END IF;
  END LOOP;
  IF best > 0 THEN
    RAISE EXCEPTION 'binding refused' USING ERRCODE = 'GZ801', DETAIL = bestPin::text, HINT = bestKind;
  END IF;
END $f$;

-- check_verified (reference body; PLAN-VERIFY owns it): at the server's plan-advice mode, every 'case' the contract's
-- manifest expects has a 'verdict' of the same key whose digest matches the case's; else GZ801 HINT unverified, DETAIL
-- the fingerprint. A contract with no case expects none. A missing verdict is a refusal, never a pass.
CREATE FUNCTION :"internals".check_verified(contract bytea, fingerprint text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog AS $f$
DECLARE me text := '@KEY@'; mode int := CASE WHEN current_setting('pg_plan_advice.advice', true) IS NULL THEN 0 ELSE 1 END; missing bool;
BEGIN
  EXECUTE format('SELECT EXISTS (SELECT FROM %1$I.binding_manifest c WHERE c.fact = ''case'' AND c.contract = $1 AND c.generation = $2
                    AND NOT EXISTS (SELECT FROM %1$I.binding_manifest v WHERE v.fact = ''verdict'' AND v.contract = c.contract
                      AND (v.owner, v.layer, v.relation, v.generation) = (c.owner, c.layer, c.relation, c.generation)
                      AND v.definition = c.definition))', '__grizzle_' || me) USING contract, mode INTO missing;
  IF missing THEN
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
  EXECUTE format('SELECT 1 FROM %I.installation FOR UPDATE', '__grizzle_' || me);
  IF granted THEN EXECUTE format('GRANT %I TO %I', release, login); ELSE EXECUTE format('REVOKE %I FROM %I', release, login); END IF;
END $f$;

-- retire: closes this installation's Transition [prev, prev + 1] in one READ COMMITTED transaction, only with the
-- discharge (Migrate.Retire.discharge) read from recorded rows after this installation's row FOR UPDATE (every
-- binding creator holds it FOR SHARE, so each fact read here is committed or waits). Consumers are every installation
-- of the database (each "__grizzle_<key>" schema), this one included for its rollback targets, never discovered by
-- grants: a revoked grant, a nested role or pg_read_all_data hides no pin. Per installation: its current contract's
-- imports of prev (reader), its rollback contracts' (rollback target), its live leases' (leased image) and its unended
-- den roots' (den work); a contract any of those name that migration_history does not record is 'unrecorded', a
-- record the caller cannot read 'unreadable'; both block. It drops exactly the views its manifest publishes at prev,
-- in one RESTRICT statement, and leaves every manifest as written (a contract's meaning is fixed).
CREATE FUNCTION :"internals".retire(prev int) RETURNS void LANGUAGE plpgsql SET search_path = pg_catalog AS $f$
DECLARE
  me text := '@KEY@'; i record; c text; ci record; blockers text[] := '{}'; v record; views text;
  imports constant text := 'SELECT EXISTS (SELECT FROM %I.binding_manifest WHERE fact = ''pin'' AND contract = $1 AND owner = $2 AND generation = $3)';
  inuse constant text := 'SELECT ''reader'' AS role, $1 AS contract, '''' AS item WHERE $3
    UNION ALL SELECT ''rollback'', r, encode(r, ''hex'') FROM unnest($2) r
    UNION ALL SELECT ''image'', l.contract, l.fingerprint FROM %1$I.binding_lease l WHERE l.leased_until > statement_timestamp()
    UNION ALL SELECT ''den'', f.contract, f.root FROM %2$s f WHERE NOT f.ended';
  hit bool; recorded bool;
BEGIN
  IF current_setting('transaction_isolation') <> 'read committed' THEN
    RAISE EXCEPTION 'retire runs in read committed' USING ERRCODE = 'GZ803';
  END IF;
  EXECUTE format('SELECT * FROM %I.installation FOR UPDATE', '__grizzle_' || me) INTO i;
  IF i.generations IS DISTINCT FROM ARRAY[prev, prev + 1] THEN
    RAISE EXCEPTION 'no transition from generation %', prev USING ERRCODE = 'GZ803';
  END IF;
  FOR c IN SELECT substr(nspname, 11) FROM pg_namespace WHERE nspname LIKE '\_\_grizzle\_%' ORDER BY 1 LOOP
    BEGIN
      ci := NULL;
      EXECUTE format('SELECT * FROM %I.installation', '__grizzle_' || c) INTO ci;
      IF ci.key IS NULL THEN blockers := blockers || ('unrecorded:' || c || '.installation'); CONTINUE; END IF;
      -- every contract the installation may serve: its current one (an exporter's own publishes prev, so not its
      -- own), its rollback targets, its live leases', its unended den roots'
      FOR v IN EXECUTE format(inuse, '__grizzle_' || c,
                              CASE WHEN ci.den = 'none' THEN '(SELECT NULL::bytea AS contract, NULL::text AS root, true AS ended)'
                                   ELSE format('%I.flow_root', c || '_' || ci.den) END)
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
  EXECUTE format('SELECT string_agg(format(''%%I.%%I'', $1 || ''_'' || layer, relation || ''_g'' || generation), '', '' ORDER BY layer, relation)
                  FROM %I.binding_manifest WHERE fact = ''pin'' AND contract = $2 AND owner = $1 AND generation = $3', '__grizzle_' || me)
    USING me, i.contract, prev INTO views;
  IF views IS NOT NULL THEN EXECUTE 'DROP VIEW ' || views || ' RESTRICT'; END IF;
  EXECUTE format('UPDATE %I.installation SET generations = ARRAY[$1]', '__grizzle_' || me) USING prev + 1;
END $f$;

-- install: a fresh installation's first history rows (Migrate.Generation First, origin Fresh): its row and its first
-- folder. adopt: the Next-native baseline of a converted installation (origin Converted): history row 0 holds the v1 head
-- the one-shot conversion (outside Next) left, by folder and fingerprint, as a Next history row and nothing more; row 1 is
-- the native baseline built from the desired catalog, whose predecessor is that head. Next reads no v1 file: the head
-- is two values the conversion hands over, with the predecessor digest it computed under the fence (SHA-256 of the head,
-- the v1 manifest digest and the frozen catalog, grants and row counts), held as row 0's contract: the one fact proving
-- the adopted catalog and rows are the frozen ones, and never presentable by a Next binding (check_pins admits only
-- the current contract and rollback targets). Each refuses an existing history.
CREATE FUNCTION :"internals".install(declared text, folder text, snapshot bytea, contract bytea, den text)
RETURNS void LANGUAGE plpgsql SET search_path = pg_catalog AS $f$
DECLARE me text := '@KEY@'; n int;
BEGIN
  IF declared IS DISTINCT FROM me THEN
    RAISE EXCEPTION 'foreign history' USING ERRCODE = 'GZ802', DETAIL = format('recorded %s declared %s', me, declared);
  END IF;
  EXECUTE format('LOCK TABLE %1$I.installation, %1$I.migration_history IN EXCLUSIVE MODE NOWAIT', '__grizzle_' || me);
  EXECUTE format('SELECT (SELECT count(*) FROM %1$I.installation) + (SELECT count(*) FROM %1$I.migration_history)', '__grizzle_' || me) INTO n;
  IF n > 0 THEN RAISE EXCEPTION 'fresh over history' USING ERRCODE = 'GZ802', DETAIL = me; END IF;
  EXECUTE format('INSERT INTO %I.installation VALUES ($1, $2, ''serving'', $3, ''{}'', ''{1}'', $4)', '__grizzle_' || me) USING me, folder, contract, den;
  EXECUTE format('INSERT INTO %I.migration_history (ordinal, folder, snapshot, contract) VALUES (0, $1, $2, $3)', '__grizzle_' || me) USING folder, snapshot, contract;
END $f$;

CREATE FUNCTION :"internals".adopt(declared text, head_folder text, head_fingerprint bytea, predecessor bytea,
                                   folder text, snapshot bytea, contract bytea, den text)
RETURNS void LANGUAGE plpgsql SET search_path = pg_catalog AS $f$
DECLARE me text := '@KEY@'; n int;
BEGIN
  IF declared IS DISTINCT FROM me THEN
    RAISE EXCEPTION 'foreign history' USING ERRCODE = 'GZ802', DETAIL = format('recorded %s declared %s', me, declared);
  END IF;
  IF length(head_fingerprint) IS DISTINCT FROM 32 OR length(predecessor) IS DISTINCT FROM 32 THEN
    RAISE EXCEPTION 'head fingerprint or predecessor is not a SHA-256 digest' USING ERRCODE = 'GZ802';
  END IF;
  EXECUTE format('LOCK TABLE %1$I.installation, %1$I.migration_history IN EXCLUSIVE MODE NOWAIT', '__grizzle_' || me);
  EXECUTE format('SELECT (SELECT count(*) FROM %1$I.installation) + (SELECT count(*) FROM %1$I.migration_history)', '__grizzle_' || me) INTO n;
  IF n > 0 THEN RAISE EXCEPTION 'fresh over history' USING ERRCODE = 'GZ802', DETAIL = me; END IF;
  EXECUTE format('INSERT INTO %I.installation VALUES ($1, $2, ''serving'', $3, ''{}'', ''{1}'', $4)', '__grizzle_' || me) USING me, head_folder, contract, den;
  EXECUTE format('INSERT INTO %I.migration_history (ordinal, folder, snapshot, contract) VALUES (0, $1, $2, $6), (1, $4, $5, $3)', '__grizzle_' || me)
    USING head_folder, head_fingerprint, contract, folder, snapshot, predecessor;
END $f$;
