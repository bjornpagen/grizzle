### 1. grizzle owns the whole installation lifecycle: database, principals, cluster contract, programmatic migrate `[mA, mB]`

About 30 sites. Severity SEC (secrets interpolated into SQL, IAM wildcards, broad role grants, law triggers bypassed), WRONG and ERG.

**What it unifies.** grizzle creates roles, but leaves everything around them to each consumer's hand-written SQL:
- how roles sign in (password or `rds_iam`), and `CONNECT`/`TEMPORARY` grants;
- adopting or dropping leftover roles (42710 after a dropped database);
- the REPLICATION decoder login;
- the database itself (builtin C.UTF-8, TEMPLATE copies, DROP … FORCE);
- the cluster contract: `pg_plan_advice` preload, `GRANT SET ON PARAMETER`, `max_locks_per_transaction`, the owner role's `CREATEDB CREATEROLE REPLICATION`, the `vector_ext` schema its own init assumes.

There is also no Effect `migrate`/`drift`/`uninstall` API, so every consumer spawns the bin and passes the admission through an environment variable.

**Fix.** One `Installation` service in `@bjornpagen/grizzle/compile` (or `/deploy`):
- `migrate`, `drift`, `uninstall` and `provision` as Effects;
- a credential mode per login (`password(secretRef)` / `iam`), applied by migrate with bound parameters, never by string splice;
- create-or-adopt for roles;
- a `ClusterContract` value (settings, preloads, lock demand from `locks.migrationLocks`, locale, owner privileges), checked at sign-in and printable as one bootstrap script for operators.

V at hub/main:
- No migrate export: `packages/grizzle/package.json` has no deploy entry.
- docs/operations.md:17: "A password for each login role, which you set".

Members:
- metis:
  - `packages/database/src/postgres/installation.ts` :156/:166-210 (bin spawn plus `METIS_MIGRATION` env), :206 (RDS master IAM), :242/:274/:293/:318/:326/:336/:343-348/:398-420/:407/:437/:455/:470-518/:620-650/:655-670 (CREATE DATABASE, vector_ext, rds_iam, CONNECT, REVOKE PUBLIC, dropLeftRoles, ALTER ROLE PASSWORD);
  - `postgres/migrated.ts:80-89,104-137`;
  - `postgres/clusters.ts:26-46` (pg_plan_advice preload repeated) and `clusters.test.ts:51`;
  - `postgres/principals.ts:3-8,24` (C.UTF-8 assumed, `ROLE_PREFIX_BYTES=13`);
  - `src/logins.ts:86-110` (IAM `__live_*` wildcard, census pattern built by slicing a fake role name);
  - `installation.ts:322-331,360` (decoder logins found by the `__live_` prefix copied from 01-setup.sql);
  - `data-infrastructure/scripts/fresh-install.sh:49-84`;
  - `form-kit/src/validate.ts:387-451` (`ADMISSION_LOCKS="1280"`, `BOOTSTRAP_LINES`) and `:546` (23-byte prefix);
  - `oxlint.config.ts:233-243,266-275` (the `pg` door exists for this);
  - BP-MCP D42-D43 (per-editor logins).
- qti-pie:
  - `packages/pantry/scripts/db.sh:59-62,100,134-138,143,160-223` (psql lifecycle; `ALTER ROLE $login PASSWORD '$(cat file)'`, spliced);
  - `packages/plan-budget/src/database.ts:35-56`;
  - `packages/pantry/src/test/file-database.ts:4,71,202,205`, with `ledger/src/test/result-install.ts:53`;
  - `file-database.db.test.ts:56-533` and `ledger/src/result-install.db.test.ts:66-115`;
  - `pantry/src/db/connection.ts:199-215` (restates the role-prefix rules);
  - `AGENTS.md:74-81` (manual owner role and `GRANT SET ON PARAMETER`).
- edullm:
  - `packages/data/data-infrastructure/src/local-postgres/qti-migrate.ts:67-104,113-132,139-150,160` (raw pg client, `GRANT rds_iam`, spawned migrate, a hard-coded login list);
  - `packages/data/learning-commons/src/load.ts:363-380,397,433,447,458,473,495`, including ``ALTER ROLE "…" PASSWORD '${secret}'``, which is **SEC: a secret spliced into SQL**;
  - `data-infrastructure/scripts/db.ts:201-202,228,242` (reverse-engineers grizzle's SET-not-INHERIT grant from `pg_auth_members`).
- den: none. Its rule is grizzle-only, and it has no driver of its own.
- qti-pie, from its own audit:
  - [q#3] `plan-budget/src/install.ts:141-190,263-368`: superuser install; drops roles without DROP OWNED;
  - [q#12] `pantry/src/test/file-database.ts:66-258`: a per-file template copy, plus its `migrationClientOf` door;
  - [q#13] `pantry/src/test/run-database.ts:184-420`, train 2: an owner bootstrap made and swept as superuser, dropped WITH (FORCE) where db.sh avoids FORCE, so the suite follows two drop rules;
  - [q#16] `db.sh`: grizzle already grants its owner every role it makes (engine sql/ast.ts AdoptRole), so the self-grant is needed only for roles tests make;
  - [q#17] `plan-budget/src/database.ts`: 123 lines, plus 96 of tests.

  qti-pie estimates it deletes about 700 lines here. Its asks, which are the same as metis's root A: `grizzle database create|copy|drop`, `grizzle bootstrap` (printed grants), and migrate setting passwords from the config's credential.

### 21. Export what grizzle already has internally: the role-prefix rule, installation roles, uninstall, law names and ids, the served file `[q#10, q#14, q#15, q#23, q#11]`

About 12 sites. Severity WRONG: qti-pie's prefix rule is looser than grizzle's, so `create` can leave a database that migrate refuses; and hand drops miss slots and publications. Otherwise ERG. **This is the cheapest theme: each fix is an export, not a feature.** Both metis and qti-pie restate the prefix rule.

**Fix.** Export:
- `parseRolePrefix`, `RolePrefixFault`/`rolePrefixFaultText` and `maxRolePrefixBytes`, ideally as an Effect Schema of a role prefix (engine core/identity.ts:564, :482, :176, :666; only `roleNameOf` is public, and it throws);
- `installationRoles`, plus `uninstall` as Effects over a `MigrationConnection`, and an uninstall of a role space whose database is gone (roles, slots and publications by prefix) (adapter/migrate/uninstall.ts:162, :220-255);
- `namedLaws` (adapter/errors/failures.ts:823), `lawIdOf(schema)(law)` and `derivedLaw` (runtime/law-entry.ts:76,149);
- `servedFile` and the served member types (engine served/json.ts:780);
- `artifactFormat` (core/format.ts:16, V: unexported).

Members:
- qti-pie:
  - [q#15] `pantry/src/db/connection.ts:195-226`, `scripts/db.sh:59-60`, `src/test/file-database.ts:11-13` (the prefix rule restated 3 times, admitting `pg` and 44-63-byte names that grizzle refuses);
  - [q#14] `plan-budget/src/install.ts:189-195,347-352`, `scripts/db.sh:167,223`, `src/test/run-database.ts:384-418`, `file-database.db.test.ts:57` (`starts_with(rolname,'<db>__')` ×4);
  - [q#10] shell.ts/refusal.ts (theme 3);
  - [q#23] law-namer.ts (theme 2);
  - [q#11] served.ts (theme 2).
- metis: `postgres/principals.ts:24` and `form-kit/src/validate.ts:546` (two byte limits for one rule); `installation.ts:322-331,360,398-420,620-650` (prefix scans and leftover drops).
- den: `runtime/identity.ts:44-118` (artifactFormat).
- edullm: `qti-migrate.ts:160` (hard-coded login list), `learning-commons/src/load.ts:458` (`pg_roles` by prefix).

