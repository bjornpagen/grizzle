/**
 * Parallel bare-heap crossing proofs on live PostgreSQL 19 (Grizzle.Migrate.Crossing and packages/cli/src/parallel-cross.ts):
 *
 * 1. Exact catalog SHA-256 parity against a fresh `1_init` installation (using packages/oracle/src/sql.ts's full
 *    13-facet catalog read across `pg_namespace`, `pg_class` including `reloptions`/`relrowsecurity`/`relforcerowsecurity`/`relacl`,
 *    `pg_attribute`, `pg_constraint` including `convalidated`, `pg_index` including `indisvalid`/`indisready`/`indisprimary`/`indisunique`,
 *    `pg_trigger`, `pg_policy`, `pg_proc`, `pg_type`, `pg_default_acl`, `pg_roles`, and `pg_auth_members`), scoped to the
 *    Next installation's user and internals schemas and roles:
 *    - over qti-pie's checks C4 installation extended with composite PKs, UNIQUE constraints, table CHECK and checked
 *      refinement CHECK constraints, FKs, secondary indexes on base and derived tables, a write-once founding table,
 *      RLS policies, and two-wave Stored derived tables (`GatedSubject` -> `GradeKGatedSubject`);
 *    - over QTI's history C4 installation (`DocumentChange`) extended with its clock head (`at: g.stamp(g.int8)`),
 *      generated column (`prior`), UNIQUE constraint, table CHECK and checked refinement CHECK constraints, secondary
 *      index, and a Stored derived table (`LiveDocumentChange`).
 *    Proves stripping PK/UNIQUE/CHECK/FK/indexes and setting `autovacuum_enabled = false` in Phase 0, then rebuilding,
 *    validating (`convalidated = true`), and `RESET (autovacuum_enabled)` in Phase 7 leaves zero catalog diff vs `1_init`.
 *
 * 2. Phase-6 192-bit multiset hash-aggregate verification corruption proof under pinned formatting GUCs
 *    (`bytea_output = 'hex'`, `extra_float_digits = 1`, `TimeZone = 'UTC'`, as `packages/cli/src/parallel-cross.ts`
 *    pins on every Phase-6 worker session) and exact 4-tuple
 *    `(count(*)::bigint, coalesce(bit_xor(hashtextextended(r, 0)), 0::bigint), coalesce(sum(hashtextextended(r, 0)), 0::numeric), coalesce(sum(hashtextextended(r, 1)), 0::numeric))`:
 *    - normalizes recoded enum columns (`CASE ... END::int2`), `int8` microsecond timestamps, and domain vs. base types so
 *      identical logical rows hash identically across v1 and Next;
 *    - refuses all 4 corruption classes on live PG 19 (single-bit flip in text and in bytea, missing row, extra row, and
 *      even-multiplicity duplicate pairs: `{A, B} -> {A, A}`, adding `{X, X}` where `h(X) XOR h(X) = 0`, and `{A, A}` vs
 *      `{B, B}` where both `count` and `bit_xor` match identically and only the two additive `sum` lanes catch the mismatch).
 *
 * 3. Multi-table parallel throughput and byte-identity proof on local PG 19 over 60,000 subjects (282,000 carried base
 *    rows + 45,000 Stored derived rows + 60,000 write-once founding rows = 387,000 rows with wide text and sha256 bytea
 *    payloads), measuring `grizzle migrate` wall-clock time against the throughput floor budget, verifying `pg_statistic`
 *    and `reltuples > 0` on every carried, derived, and founding table, and proving byte-identical read-back via exact
 *    bidirectional `EXCEPT ALL` across every table.
 */
import { assert, defined } from "@bjornpagen/testing/assert"
import { Checkout } from "@bjornpagen/testing/checkout"
import { element, finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Database, type PgMember } from "@bjornpagen/testing/resources"
import { Array as Arr, Clock, Config, Effect, FileSystem, pipe, String as Str } from "effect"
import type * as Pg from "pg"
import {
	bytea,
	codeOf,
	type Codes,
	crossingFiles,
	dropNext,
	dropOwnedRoles,
	holdClusterRoles,
	inBracket,
	installerIn,
	installerOf,
	inTransaction,
	jsonFile,
	makeInstaller,
	managedProjectAt,
	migrate,
	nextCodes,
	nextHeld,
	type NextRun,
	prefixOf,
	type QtiV1,
	shaOfText,
	sqlText,
	t1WorkspaceOf,
	timebackDir
} from "#test/pg/adopt/adopt.fixtures.ts"
import {
	bundleDir,
	crossArgv,
	empty,
	installV1,
	nextFixture,
	root,
	stored,
	type V1
} from "#test/pg/adopt/checks.fixtures.ts"
import {
	draftHistoryCrossing,
	historyFixture,
	historyRoot,
	historyStored,
	installQtiC4,
	seedChanges
} from "#test/pg/adopt/history.fixtures.ts"
import { client, dropRoles, query, rows } from "#test/pg/cli/cli.fixtures.ts"

/** An ACL's entries sorted in C locale, matching packages/oracle/src/sql.ts so grant order never perturbs catalog parity. */
const acl = (column: string): string =>
	`coalesce((select pg_catalog.string_agg(x::text, ',' order by x::text collate "C") from pg_catalog.unnest(${column}) x), '-')`

/** SQL predicate selecting every schema owned by the Next installation `installRoot` (authored schemas plus all `__grizzle__<root>` schemas). */
const installationSchemasPred = (
	authoredSchemas: Arr.NonEmptyReadonlyArray<string>,
	installRoot: string
): string => {
	const listed = Arr.join(Arr.map(authoredSchemas, sqlText), ", ")
	const internals = `__grizzle__${installRoot}`
	const internalsPrefix = `__grizzle__${installRoot}\\_\\_%`
	return `(n.nspname in (${listed}) or n.nspname = ${sqlText(internals)} or n.nspname like ${sqlText(internalsPrefix)})`
}

/** SQL predicate selecting every cluster role belonging to the Next installation `installRoot` or its `installer`. */
const installationRolePred = (column: string, installRoot: string, installer: string): string =>
	`(${column} like ${sqlText(`%${installRoot}%`)} or ${column} = ${sqlText(installer)})`

/**
 * Comprehensive normalized PostgreSQL 19 catalog query adapted from `packages/oracle/src/sql.ts` (`catalogSql`), scoped
 * to one Next installation's schemas and roles (so untouched v1 schemas and sibling workers' roles stay out of the diff).
 * Covers all 13 catalog facets: `pg_namespace`, `pg_class` (including `reloptions`, `relrowsecurity`, `relforcerowsecurity`,
 * `relowner`, `relacl`), `pg_attribute` (live + dropped), `pg_constraint` (including `contype` and `convalidated`),
 * `pg_index` (including `indisvalid`, `indisready`, `indisprimary`, `indisunique`), `pg_trigger`, `pg_policy`, `pg_proc`,
 * `pg_type`, `pg_default_acl`, `pg_roles`, and `pg_auth_members`.
 */
const scopedCatalogSql = (
	authoredSchemas: Arr.NonEmptyReadonlyArray<string>,
	installRoot: string,
	installer: string
): string => {
	const own = installationSchemasPred(authoredSchemas, installRoot)
	const ownRole = (col: string): string => installationRolePred(col, installRoot, installer)
	return `select pg_catalog.replace(line, E'\\n', '\\n') from (
select 'schema ' || n.nspname || ' owner=' || pg_catalog.pg_get_userbyid(n.nspowner) || ' acl=' || ${acl("n.nspacl")} as line from pg_catalog.pg_namespace n where ${own}
union all select 'relation ' || n.nspname || '.' || c.relname || ' ' || c.relkind::text || ' persistence=' || c.relpersistence::text || ' rls=' || c.relrowsecurity::text || ' forcerls=' || c.relforcerowsecurity::text || ' options=' || coalesce(pg_catalog.array_to_string(c.reloptions, ','), '-') || ' owner=' || pg_catalog.pg_get_userbyid(c.relowner) || ' acl=' || ${acl("c.relacl")} || case when c.relkind in ('v', 'm') then ' view=' || pg_catalog.pg_get_viewdef(c.oid) else '' end from pg_catalog.pg_class c join pg_catalog.pg_namespace n on n.oid = c.relnamespace where ${own}
union all select 'column ' || n.nspname || '.' || c.relname || ' ' || a.attnum || ' ' || a.attname || ' ' || pg_catalog.format_type(a.atttypid, a.atttypmod) || ' collation=' || coalesce((select co.collname from pg_catalog.pg_collation co where co.oid = a.attcollation), '-') || case when a.attnotnull then ' not null' else '' end || ' identity=' || a.attidentity::text || ' generated=' || a.attgenerated::text || coalesce(' default ' || pg_catalog.pg_get_expr(d.adbin, d.adrelid), '') || ' acl=' || ${acl("a.attacl")} from pg_catalog.pg_attribute a join pg_catalog.pg_class c on c.oid = a.attrelid join pg_catalog.pg_namespace n on n.oid = c.relnamespace left join pg_catalog.pg_attrdef d on d.adrelid = a.attrelid and d.adnum = a.attnum where ${own} and a.attnum > 0 and not a.attisdropped and c.relkind in ('r', 'p', 'v', 'm', 'c', 'f')
union all select 'dropped ' || n.nspname || '.' || c.relname || ' ' || a.attnum from pg_catalog.pg_attribute a join pg_catalog.pg_class c on c.oid = a.attrelid join pg_catalog.pg_namespace n on n.oid = c.relnamespace where ${own} and a.attnum > 0 and a.attisdropped
union all select 'constraint ' || n.nspname || '.' || co.conname || ' kind=' || co.contype::text || ' on ' || coalesce(c.relname, '-') || ' type ' || coalesce(pg_catalog.format_type(nullif(co.contypid, 0), null), '-') || ' ' || pg_catalog.pg_get_constraintdef(co.oid) || case when co.convalidated then '' else ' not valid' end from pg_catalog.pg_constraint co join pg_catalog.pg_namespace n on n.oid = co.connamespace left join pg_catalog.pg_class c on c.oid = co.conrelid where ${own}
union all select 'index ' || n.nspname || '.' || t.relname || ' ' || idx.relname || ' primary=' || i.indisprimary::text || ' unique=' || i.indisunique::text || ' ' || pg_catalog.pg_get_indexdef(i.indexrelid) || case when i.indisvalid then '' else ' invalid' end || case when i.indisready then '' else ' unready' end from pg_catalog.pg_index i join pg_catalog.pg_class idx on idx.oid = i.indexrelid join pg_catalog.pg_class t on t.oid = i.indrelid join pg_catalog.pg_namespace n on n.oid = idx.relnamespace where ${own}
union all select 'trigger ' || pg_catalog.pg_get_triggerdef(t.oid) || ' enabled=' || t.tgenabled::text from pg_catalog.pg_trigger t join pg_catalog.pg_class c on c.oid = t.tgrelid join pg_catalog.pg_namespace n on n.oid = c.relnamespace where ${own} and not t.tgisinternal
union all select 'policy ' || n.nspname || '.' || c.relname || ' ' || p.polname || ' permissive=' || p.polpermissive::text || ' ' || p.polcmd::text || ' to=' || coalesce((select pg_catalog.string_agg(case when r = 0 then 'public' else pg_catalog.pg_get_userbyid(r) end, ',' order by 1) from pg_catalog.unnest(p.polroles) r), '-') || ' using ' || coalesce(pg_catalog.pg_get_expr(p.polqual, p.polrelid), '-') || ' check ' || coalesce(pg_catalog.pg_get_expr(p.polwithcheck, p.polrelid), '-') from pg_catalog.pg_policy p join pg_catalog.pg_class c on c.oid = p.polrelid join pg_catalog.pg_namespace n on n.oid = c.relnamespace where ${own}
union all select 'function ' || case when p.prokind = 'a' then 'aggregate ' || p.oid::regprocedure::text else pg_catalog.pg_get_functiondef(p.oid) end || ' owner=' || pg_catalog.pg_get_userbyid(p.proowner) || ' acl=' || ${acl("p.proacl")} from pg_catalog.pg_proc p join pg_catalog.pg_namespace n on n.oid = p.pronamespace where ${own}
union all select 'type ' || n.nspname || '.' || t.typname || ' ' || t.typtype::text || ' ' || pg_catalog.format_type(t.typbasetype, t.typtypmod) || ' notnull=' || t.typnotnull::text || ' default=' || coalesce(t.typdefault, '-') || ' owner=' || pg_catalog.pg_get_userbyid(t.typowner) || ' acl=' || ${acl("t.typacl")} || coalesce(' labels=' || (select pg_catalog.string_agg(e.enumlabel, ',' order by e.enumsortorder) from pg_catalog.pg_enum e where e.enumtypid = t.oid), '') from pg_catalog.pg_type t join pg_catalog.pg_namespace n on n.oid = t.typnamespace where ${own} and t.typtype in ('d', 'e', 'c', 'r', 'm') and not exists (select from pg_catalog.pg_class c where c.oid = t.typrelid and c.relkind <> 'c')
union all select 'default privileges ' || pg_catalog.pg_get_userbyid(d.defaclrole) || ' in ' || coalesce(n.nspname, '-') || ' on ' || d.defaclobjtype::text || ' ' || ${acl("d.defaclacl")} from pg_catalog.pg_default_acl d left join pg_catalog.pg_namespace n on n.oid = d.defaclnamespace where (${own} or (d.defaclnamespace = 0 and ${ownRole("pg_catalog.pg_get_userbyid(d.defaclrole)")}))
union all select 'role ' || r.rolname || ' login=' || r.rolcanlogin::text || ' inherit=' || r.rolinherit::text || ' super=' || r.rolsuper::text || ' createdb=' || r.rolcreatedb::text || ' createrole=' || r.rolcreaterole::text || ' bypassrls=' || r.rolbypassrls::text || ' replication=' || r.rolreplication::text || ' connlimit=' || r.rolconnlimit || ' settings=' || coalesce((select pg_catalog.string_agg(x, ',' order by x collate "C") from pg_catalog.pg_db_role_setting s, pg_catalog.unnest(s.setconfig) x where s.setrole = r.oid and (s.setdatabase = 0 or s.setdatabase = (select oid from pg_catalog.pg_database where datname = pg_catalog.current_database()))), '-') from pg_catalog.pg_roles r where r.rolname not like 'pg\\_%' and r.rolname <> current_user and ${ownRole("r.rolname")}
union all select 'member ' || r.rolname || ' in ' || g.rolname || ' inherit=' || m.inherit_option || ' set=' || m.set_option || ' admin=' || m.admin_option from pg_catalog.pg_auth_members m join pg_catalog.pg_roles r on r.oid = m.member join pg_catalog.pg_roles g on g.oid = m.roleid where r.rolname not like 'pg\\_%' and g.rolname not like 'pg\\_%' and ${ownRole("r.rolname")} and ${ownRole("g.rolname")}
) facts order by line collate "C"`
}

/** A captured catalog snapshot: every normalized catalog line in C-locale order and its SHA-256 hex digest. */
interface CatalogSnapshot {
	readonly lines: ReadonlyArray<string>
	readonly sha256: string
}

const readCatalog = (
	member: PgMember,
	database: string,
	authoredSchemas: Arr.NonEmptyReadonlyArray<string>,
	installRoot: string,
	installer: string
): Effect.Effect<CatalogSnapshot> =>
	Effect.map(
		rows(member, database, scopedCatalogSql(authoredSchemas, installRoot, installer)),
		(lines) => ({
			lines,
			sha256: shaOfText(Arr.join(lines, "\n"))
		})
	)

/**
 * Installs a customized copy of `fixture` into `run.project`, applying `edit` before `migrate new init`, `generate`,
 * and `migrate`.
 */
const installEditedFixture = (
	run: NextRun,
	fixture: string,
	edit: (fs: FileSystem.FileSystem, project: string) => Effect.Effect<void>
) =>
	Effect.gen(function* () {
		const fs = yield* FileSystem.FileSystem
		yield* managedProjectAt(run.checkout, fixture, run.project)
		yield* edit(fs, run.project)
		yield* nextHeld(run, ["migrate", "new", "grizzle.config.ts", "init"])
		yield* nextHeld(run, ["generate", "grizzle.config.ts"])
		yield* nextHeld(run, migrate)
	})

/**
 * Extends `next-checks` with the full bare-heap parallel crossing surface:
 * - Checked refinement (`CheckedTestName`) emitting a predicate refinement CHECK on `Subject.test`,
 * - Write-once lock group (`SubjectUnit`) creating a founding table in `__grizzle__CheckPulls`,
 * - Two UNIQUE constraints (`Subject_test_registry_key`, `PullTest_digest_store_source_key`),
 * - Two table CHECK constraints (`Subject_ran_ge_gated`, `PullDone_tests_ge_refused`),
 * - Secondary indexes on base tables (`PullTest(digest)`, `Subject(registry)`, `PullDone(tests)`),
 * - Two-wave Stored derived tables (`GatedSubject` wave 0, `GradeKGatedSubject` wave 1) with their own secondary
 *   indexes driven by `.orderBy(...).take(10)` reads,
 * - Live RLS policies on every base relation (and automatically derived `StoredRows` policies on both Stored derived tables).
 */
const editFullChecksProject = (fs: FileSystem.FileSystem, project: string): Effect.Effect<void> =>
	Effect.gen(function* () {
		const checksPath = `${project}/checks/Checks.schema.ts`
		const pullsPath = `${project}/checks/CheckPulls.schema.ts`
		const checksSrc = yield* fs.readFileString(checksPath)
		const refinementsAndGroup = `const CheckedTestName = g.checkedRefinement(
\t"CheckedTestName",
\tg.str.matchingWithin(g.regexDotAll("^.*$"), 512),
\t(v) => g.ne(v, "")
)

const SubjectUnit = g.lockGroup("SubjectUnit", { digest: g.sha256 }, g.writeOnce, g.keyed, g.kept)
`
		const derivedDecls = `
/** Stored derived table (wave 0): gated subjects joined with their gate grade. */
export const GatedSubject = g.derivedRelationKeyed(
\t"GatedSubject",
\t(r) => {
\t\tconst { s, sg } = r.vars({ s: Subject, sg: SubjectGate })
\t\treturn r
\t\t\t.atom(Subject, {
\t\t\t\tdigest: s.digest,
\t\t\t\ttest: s.test,
\t\t\t\tregistry: s.registry,
\t\t\t\tran: s.ran
\t\t\t})
\t\t\t.atom(SubjectGate, { digest: s.digest, grade: sg.grade })
\t\t\t.project({
\t\t\t\tdigest: s.digest,
\t\t\t\ttest: s.test,
\t\t\t\tregistry: s.registry,
\t\t\t\tgrade: sg.grade,
\t\t\t\tran: s.ran
\t\t\t})
\t},
\t(x) => [x.digest]
)

/** Stored derived table (wave 1, reading wave 0 GatedSubject): grade-K gated subjects. */
export const GradeKGatedSubject = g.derivedRelationKeyed(
\t"GradeKGatedSubject",
\t(r) => {
\t\tconst { gs } = r.vars({ gs: GatedSubject })
\t\treturn r
\t\t\t.atom(GatedSubject, {
\t\t\t\tdigest: gs.digest,
\t\t\t\ttest: gs.test,
\t\t\t\tregistry: gs.registry,
\t\t\t\tgrade: gs.grade,
\t\t\t\tran: gs.ran
\t\t\t})
\t\t\t.select(g.eq(gs.grade, GateGrade.value.K))
\t\t\t.project({
\t\t\t\tdigest: gs.digest,
\t\t\t\ttest: gs.test,
\t\t\t\tregistry: gs.registry,
\t\t\t\tran: gs.ran
\t\t\t})
\t},
\t(x) => [x.digest]
)
`
		const editedChecks = pipe(
			checksSrc,
			Str.replace(
				`export const Subject = g.relation(\n\t"Subject",`,
				`${refinementsAndGroup}\nexport const Subject = g.relationUnder(\n\tSubjectUnit,\n\t"Subject",`
			),
			Str.replace(`\t\ttest: anyWithin(512),`, `\t\ttest: CheckedTestName,`),
			Str.replace(
				`\nexport const Checks = g.schema(`,
				`${derivedDecls}\nexport const Checks = g.schema(`
			),
			Str.replace(
				`[Pull, PullTest, PullDone, Subject, Ran, SubjectGate],`,
				`[Pull, PullTest, PullDone, Subject, Ran, SubjectGate, GatedSubject, GradeKGatedSubject],`
			),
			Str.replace(
				`\t[\n\t\tg.counted(\n\t\t\t"PullTests",`,
				`\t[\n\t\tSubjectUnit,\n\t\tg.key("Subject_test_registry_key", g.hidden, g.on(Subject, (s) => [s.test, s.registry])),\n\t\tg.key("PullTest_digest_store_source_key", g.hidden, g.on(PullTest, (t) => [t.digest, t.store, t.source])),\n\t\tg.tupleConstraint("Subject_ran_ge_gated", g.hidden, Subject, (s) => g.ge(s.ran, s.gated)),\n\t\tg.tupleConstraint("PullDone_tests_ge_refused", g.hidden, PullDone, (d) => g.ge(d.tests, d.refused)),\n\t\tg.counted(\n\t\t\t"PullTests",`
			)
		)
		assert.ok(
			Str.includes("CheckedTestName")(editedChecks) &&
				Str.includes("SubjectUnit")(editedChecks) &&
				Str.includes("Subject_test_registry_key")(editedChecks) &&
				Str.includes("Subject_ran_ge_gated")(editedChecks) &&
				Str.includes("GradeKGatedSubject")(editedChecks),
			"Checks.schema.ts holds checked refinement, write-once lock group, UNIQUEs, table CHECKs, and two-wave derived relations"
		)
		yield* fs.writeFileString(checksPath, editedChecks)

		const pullsSrc = yield* fs.readFileString(pullsPath)
		const extraQueries = `
export const pullTestsByDigest = g
\t.query("pullTestsByDigest", CheckPulls)
\t.params({ digest: g.sha256 })
\t.rule((r, p) => {
\t\tconst { t } = r.vars({ t: PullTest })
\t\treturn r
\t\t\t.atom(PullTest, { digest: p.digest, store: t.store, source: t.source, test: t.test })
\t\t\t.project({ store: t.store, source: t.source, test: t.test })
\t})

export const subjectsByRegistry = g
\t.query("subjectsByRegistry", CheckPulls)
\t.params({ registry: g.sha256 })
\t.rule((r, p) => {
\t\tconst { s } = r.vars({ s: Subject })
\t\treturn r
\t\t\t.atom(Subject, { registry: p.registry, digest: s.digest, test: s.test })
\t\t\t.project({ digest: s.digest, test: s.test })
\t})

export const pullDoneByTests = g
\t.query("pullDoneByTests", CheckPulls)
\t.params({ tests: g.natural })
\t.rule((r, p) => {
\t\tconst { d } = r.vars({ d: PullDone })
\t\treturn r
\t\t\t.atom(PullDone, { tests: p.tests, store: d.store, source: d.source })
\t\t\t.project({ store: d.store, source: d.source })
\t})

export const runsOfSubject = g
\t.query("runsOfSubject", CheckPulls)
\t.params({ digest: g.sha256 })
\t.rule((r, p) => {
\t\tconst { x } = r.vars({ x: Ran })
\t\treturn r
\t\t\t.atom(Ran, { digest: p.digest, check: x.check })
\t\t\t.project({ check: x.check })
\t})

export const gatedSubjectsByRegistry = g
\t.query("gatedSubjectsByRegistry", CheckPulls)
\t.params({ registry: g.sha256 })
\t.rule((r, p) => {
\t\tconst { gs } = r.vars({ gs: GatedSubject })
\t\treturn r
\t\t\t.atom(GatedSubject, {
\t\t\t\tregistry: p.registry,
\t\t\t\tdigest: gs.digest,
\t\t\t\ttest: gs.test,
\t\t\t\tran: gs.ran
\t\t\t})
\t\t\t.project({ digest: gs.digest, test: gs.test, ran: gs.ran })
\t})
\t.orderBy((h) => [g.asc(h.test)])
\t.take(10)

export const gradeKSubjectsByRegistry = g
\t.query("gradeKSubjectsByRegistry", CheckPulls)
\t.params({ registry: g.sha256 })
\t.rule((r, p) => {
\t\tconst { k } = r.vars({ k: GradeKGatedSubject })
\t\treturn r
\t\t\t.atom(GradeKGatedSubject, {
\t\t\t\tregistry: p.registry,
\t\t\t\tdigest: k.digest,
\t\t\t\ttest: k.test,
\t\t\t\tran: k.ran
\t\t\t})
\t\t\t.project({ digest: k.digest, test: k.test, ran: k.ran })
\t})
\t.orderBy((h) => [g.asc(h.test)])
\t.take(10)
`
		const editedPulls = pipe(
			pullsSrc,
			Str.replace(
				`import { Checks, Pull } from "./Checks.schema.ts"`,
				`import { Checks, GatedSubject, GradeKGatedSubject, Pull, PullDone, PullTest, Ran, Subject, SubjectGate } from "./Checks.schema.ts"`
			),
			Str.replace(
				`export const check_reader = g.principal(\n\t"check_reader",\n\tCheckPulls,\n\t[],\n\t[pullTestsOf],\n\t[],\n\t[],\n\t[],\n\t[g.policy(Pull, g.allTuples)],\n\t[],\n\t[]\n)`,
				`${extraQueries}\nexport const check_reader = g.principal(\n\t"check_reader",\n\tCheckPulls,\n\t[],\n\t[pullTestsOf, pullTestsByDigest, subjectsByRegistry, pullDoneByTests, runsOfSubject, gatedSubjectsByRegistry, gradeKSubjectsByRegistry],\n\t[],\n\t[],\n\t[],\n\t[\n\t\tg.policy(Pull, g.allTuples),\n\t\tg.policy(PullTest, g.allTuples),\n\t\tg.policy(PullDone, g.allTuples),\n\t\tg.policy(Subject, g.allTuples),\n\t\tg.policy(Ran, g.allTuples),\n\t\tg.policy(SubjectGate, g.allTuples)\n\t],\n\t[],\n\t[]\n)`
			)
		)
		assert.ok(
			Str.includes("gatedSubjectsByRegistry")(editedPulls) &&
				Str.includes("gradeKSubjectsByRegistry")(editedPulls),
			"CheckPulls.schema.ts declares secondary-index queries and ordered Stored derived reads"
		)
		yield* fs.writeFileString(pullsPath, editedPulls)
	}).pipe(Effect.orDie)

/**
 * Extends `next-history` (`DocumentChange` with its clock stamp `at` -> clock head `kh_*` and generated column `prior`)
 * with a checked refinement (`CheckedVersion`), a UNIQUE constraint (`DocumentChange_seq_key`), a table CHECK constraint
 * (`DocumentChange_updated_ge_created`), a secondary-index query (`changesByVersion`), and a Stored derived table
 * (`LiveDocumentChange`) read ordered by `at DESC`.
 */
const editFullHistoryProject = (fs: FileSystem.FileSystem, project: string): Effect.Effect<void> =>
	Effect.gen(function* () {
		const historyPath = `${project}/history/History.schema.ts`
		const changesPath = `${project}/history/Changes.schema.ts`
		const historySrc = yield* fs.readFileString(historyPath)
		const derivedHistory = `
/** Stored derived table filtering live document changes. */
export const LiveDocumentChange = g.derivedRelationKeyed(
\t"LiveDocumentChange",
\t(r) => {
\t\tconst { c } = r.vars({ c: DocumentChange })
\t\treturn r
\t\t\t.atom(DocumentChange, {
\t\t\t\tidentifier: c.identifier,
\t\t\t\tkind: c.kind,
\t\t\t\tat: c.at,
\t\t\t\tseq: c.seq,
\t\t\t\tstanding: c.standing,
\t\t\t\tversion: c.version
\t\t\t})
\t\t\t.select(g.eq(c.standing, Standing.value.live))
\t\t\t.project({
\t\t\t\tidentifier: c.identifier,
\t\t\t\tkind: c.kind,
\t\t\t\tat: c.at,
\t\t\t\tseq: c.seq,
\t\t\t\tversion: c.version
\t\t\t})
\t},
\t(h) => [h.at, h.identifier, h.kind]
)
`
		const editedHistory = pipe(
			historySrc,
			Str.replace(
				`const identifierText = g.str.matchingWithin(g.regexDotAll("^.*$"), 512)`,
				`const identifierText = g.str.matchingWithin(g.regexDotAll("^.*$"), 512)\nexport const CheckedVersion = g.checkedRefinement("CheckedVersion", g.natural, (v) => g.le(v, 1_000_000n))`
			),
			Str.replace(`\t\t\tversion: g.natural`, `\t\t\tversion: CheckedVersion`),
			Str.replace(
				`export const History = g.schema("History", [DocumentChange], [])`,
				`${derivedHistory}\nexport const History = g.schema(\n\t"History",\n\t[DocumentChange, LiveDocumentChange],\n\t[\n\t\tg.key("DocumentChange_seq_key", g.hidden, g.on(DocumentChange, (c) => [c.identifier, c.kind, c.seq])),\n\t\tg.tupleConstraint("DocumentChange_updated_ge_created", g.hidden, DocumentChange, (c) => g.ge(c.updatedAt, c.createdAt))\n\t]\n)`
			)
		)
		assert.ok(
			Str.includes("CheckedVersion")(editedHistory) &&
				Str.includes("DocumentChange_seq_key")(editedHistory) &&
				Str.includes("DocumentChange_updated_ge_created")(editedHistory) &&
				Str.includes("LiveDocumentChange")(editedHistory),
			"History.schema.ts holds checked refinement, UNIQUE, table CHECK, clock stamp, and LiveDocumentChange"
		)
		yield* fs.writeFileString(historyPath, editedHistory)

		const changesSrc = yield* fs.readFileString(changesPath)
		const extraHistoryQueries = `
export const changesByVersion = g
\t.query("changesByVersion", Changes)
\t.params({ version: CheckedVersion })
\t.rule((r, p) => {
\t\tconst { c } = r.vars({ c: DocumentChange })
\t\treturn r
\t\t\t.atom(DocumentChange, {
\t\t\t\tidentifier: c.identifier,
\t\t\t\tkind: c.kind,
\t\t\t\tat: c.at,
\t\t\t\tversion: p.version
\t\t\t})
\t\t\t.project({ identifier: c.identifier, kind: c.kind, at: c.at })
\t})

export const recentLiveChanges = g
\t.query("recentLiveChanges", Changes)
\t.params({ identifier: g.str.matchingWithin(g.regexDotAll("^.*$"), 512) })
\t.rule((r, p) => {
\t\tconst { d } = r.vars({ d: LiveDocumentChange })
\t\treturn r
\t\t\t.atom(LiveDocumentChange, {
\t\t\t\tidentifier: p.identifier,
\t\t\t\tkind: d.kind,
\t\t\t\tat: d.at,
\t\t\t\tseq: d.seq,
\t\t\t\tversion: d.version
\t\t\t})
\t\t\t.project({ kind: d.kind, at: d.at, seq: d.seq, version: d.version })
\t})
\t.orderBy((h) => [g.desc(h.at)])
\t.take(10)
`
		const editedChanges = pipe(
			changesSrc,
			Str.replace(
				`import { DocumentChange, History } from "./History.schema.ts"`,
				`import { CheckedVersion, DocumentChange, History, LiveDocumentChange } from "./History.schema.ts"`
			),
			Str.replace(
				`\t[DocumentChange],`,
				`\t[DocumentChange, changesByVersion, recentLiveChanges],`
			),
			Str.replace(`export const historian =`, `${extraHistoryQueries}\nexport const historian =`)
		)
		assert.ok(
			Str.includes("changesByVersion")(editedChanges) &&
				Str.includes("recentLiveChanges")(editedChanges),
			"Changes.schema.ts declares secondary-index query and ordered Stored derived read"
		)
		yield* fs.writeFileString(changesPath, editedChanges)
	}).pipe(Effect.orDie)

/** How many subjects each synthetic pull reads in the seeded C4 checks corpus. */
const subjectsPerPull = 10

/** Distinct registries cycled across synthetic pulls and subjects so secondary indexes hold 64 populated groups. */
const registriesCount = 64

/**
 * Seeds `subjectCount` lawful subjects (`subjectCount` a positive multiple of `subjectsPerPull`) and `subjectCount /
 * subjectsPerPull` closed pulls into v1's `checks_checks` tables inside v1's data-step bracket, with wide text (`store`
 * 54 bytes matching C4's `[a-z][-0-9a-z]{0,62}` domain, `test` ~247 bytes matching C4's `<= 256`-byte identifier domain)
 * and 32-byte sha256 `bytea` (`digest`, `registry`) payloads.
 */
const seedChecksCorpusSql = (codes: Codes, subjectCount: number): string => {
	const pullCount = subjectCount / subjectsPerPull
	const storeExpr = `'store-' || pg_catalog.repeat('0123456789abcdef', 3)`
	const pullRegistry = `pg_catalog.sha256(pg_catalog.int8send((j % ${String(registriesCount)})::int8))`
	const subjectRegistry = `pg_catalog.sha256(pg_catalog.int8send((((i - 1) / ${String(subjectsPerPull)}) % ${String(registriesCount)})::int8))`
	const digestExpr = `pg_catalog.sha256(pg_catalog.int8send(i::int8))`
	const testExpr = `'t' || i || '-' || pg_catalog.repeat('abcdefghij', 24)`
	const pulls = `pg_catalog.generate_series(0, ${String(pullCount - 1)}) AS j`
	const subjects = `pg_catalog.generate_series(1, ${String(subjectCount)}) AS i`
	const planCode = codeOf(codes, "PullKind", "plan")
	const subsetCode = codeOf(codes, "PullKind", "subset-reading")
	const wholeCode = codeOf(codes, "PullKind", "whole-reading")
	const checkReadable = codeOf(codes, "Check", "record-readable")
	const checkModes = codeOf(codes, "Check", "gate-part-modes")
	const gradeK = codeOf(codes, "GateGrade", "K")
	const grade1 = codeOf(codes, "GateGrade", "1")
	return Arr.join(
		[
			inBracket(
				"checks_checks.pull",
				`INSERT INTO checks_checks.pull (kind, registry, source, store) SELECT CASE j % 3 WHEN 0 THEN ${planCode} WHEN 1 THEN ${subsetCode} ELSE ${wholeCode} END, ${pullRegistry}, j, ${storeExpr} FROM ${pulls}`
			),
			inBracket(
				"checks_checks.subject",
				`INSERT INTO checks_checks.subject (digest, gated, ran, refusals, registry, test) SELECT ${digestExpr}, i % 2, 2, 0, ${subjectRegistry}, ${testExpr} FROM ${subjects}`
			),
			inBracket(
				"checks_checks.pull_test",
				`INSERT INTO checks_checks.pull_test (digest, registry, source, store, test) SELECT ${digestExpr}, ${subjectRegistry}, (i - 1) / ${String(subjectsPerPull)}, ${storeExpr}, ${testExpr} FROM ${subjects}`
			),
			inBracket(
				"checks_checks.pull_done",
				`INSERT INTO checks_checks.pull_done (refused, source, store, tests) SELECT 0, j, ${storeExpr}, ${String(subjectsPerPull)} FROM ${pulls}`
			),
			inBracket(
				"checks_checks.ran",
				`INSERT INTO checks_checks.ran ("check", digest) SELECT c, ${digestExpr} FROM ${subjects} CROSS JOIN (VALUES (${checkReadable}), (${checkModes})) AS r(c)`
			),
			inBracket(
				"checks_checks.subject_gate",
				`INSERT INTO checks_checks.subject_gate (digest, grade) SELECT ${digestExpr}, CASE WHEN i % 4 = 1 THEN ${gradeK} ELSE ${grade1} END FROM ${subjects} WHERE i % 2 = 1`
			)
		],
		";\n"
	)
}

const v1ChecksTables = Arr.map(
	["pull", "pull_test", "pull_done", "subject", "ran", "subject_gate"],
	(t) => `checks_checks.${t}`
)

/** Asserts that `crossed` and `fresh` hold identical normalized PG 19 catalogs (exact SHA-256 and line-for-line equality). */
const assertCatalogParity = (
	label: string,
	crossed: CatalogSnapshot,
	fresh: CatalogSnapshot
): void => {
	assert.equal(
		crossed.sha256,
		fresh.sha256,
		`${label}: crossed catalog SHA-256 ${crossed.sha256} differs from fresh 1_init ${fresh.sha256}`
	)
	assert.deepEqual(
		crossed.lines,
		fresh.lines,
		`${label}: crossed catalog lines differ from fresh 1_init`
	)
}

/**
 * Requirement 1 (Part A): exact PG 19 catalog SHA-256 parity after parallel bare-heap crossing vs fresh `1_init`, over
 * C4 `checks` extended with composite PKs, UNIQUE constraints, table CHECK + checked refinement CHECK constraints, FKs,
 * secondary indexes on base and derived tables, a write-once founding table, RLS policies, and two-wave Stored derived
 * tables.
 */
export const checksCatalogParityAfterParallelCrossing = property.exhaust(
	finite((s) =>
		s.draw(
			element([
				"C4 checks with PK/UNIQUE/CHECK/refinement/FK/secondary indexes/write-once founding/2-wave Stored derived tables matches fresh 1_init catalog SHA-256"
			] as const)
		)
	),
	{
		needs: { crossed: Database.fresh(empty), fresh: Database.fresh(empty), checkout: Checkout.dir },
		situations: [],
		check:
			({ crossed, fresh, checkout }) =>
			() =>
				Effect.scoped(
					Effect.gen(function* () {
						const checkoutRoot = yield* checkout
						const a = yield* crossed
						const b = yield* fresh
						const fs = yield* FileSystem.FileSystem
						const home = yield* Config.String("HOME").pipe(Effect.orDie)
						const bundle = yield* bundleDir
						yield* holdClusterRoles(a.member, [root])
						yield* Effect.addFinalizer(() =>
							dropOwnedRoles(a.member, [a.name, b.name], {
								prefixes: [prefixOf(a.name), "checks__"],
								roots: [root]
							})
						)
						const scratch = yield* Effect.orDie(
							fs.makeTempDirectoryScoped({ prefix: "grizzle-parity-checks-v1-" })
						)
						const v1: V1 = { member: a.member, database: a.name, scratch, home, bundle }
						const codes = yield* installV1(v1)
						yield* inTransaction(a.member, a.name, "superuser", seedChecksCorpusSql(codes, 200))
						yield* rows(a.member, a.name, `VACUUM ANALYZE ${Arr.join(v1ChecksTables, ", ")}`)
						yield* dropRoles(a.member, a.name, root)
						const installer = installerOf(a.name)
						yield* makeInstaller(a.member, a.name, installer)
						const crossedRun: NextRun = {
							checkout: checkoutRoot,
							project: yield* Effect.orDie(
								fs.makeTempDirectoryScoped({ prefix: "grizzle-parity-checks-crossed-" })
							),
							member: a.member,
							database: a.name,
							installer
						}
						yield* installEditedFixture(crossedRun, nextFixture, editFullChecksProject)
						yield* nextHeld(crossedRun, crossArgv(v1))
						const folder = yield* crossingFiles(crossedRun, root)
						assert.ok(
							Str.startsWith("-- grizzle-crossing-parallel: 1\n")(folder.cross) &&
								Str.includes("-- grizzle-phase: prepare")(folder.cross) &&
								Str.includes("SET (autovacuum_enabled = false);")(folder.cross) &&
								Str.includes("-- grizzle-phase: copy")(folder.cross) &&
								Str.includes("-- grizzle-phase: indexes")(folder.cross) &&
								Str.includes("-- grizzle-phase: attach-keys")(folder.cross) &&
								Str.includes("-- grizzle-phase: attach-not-valid")(folder.cross) &&
								Str.includes("-- grizzle-phase: validate")(folder.cross) &&
								Str.includes("-- grizzle-phase: seeds")(folder.cross) &&
								Str.includes("-- grizzle-phase: refill-copy 0")(folder.cross) &&
								Str.includes("-- grizzle-phase: refill-copy 1")(folder.cross) &&
								Str.includes("RESET (autovacuum_enabled);")(folder.verify),
							"01-cross.sql and 02-verify.sql emit parallel phases, autovacuum toggle/reset, and 2-wave Stored derived refills"
						)
						yield* nextHeld(crossedRun, migrate)

						const crossedCatalog = yield* readCatalog(
							a.member,
							a.name,
							[stored, root],
							root,
							installer
						)
						assert.ok(
							!Arr.some(crossedCatalog.lines, Str.endsWith(" not valid")),
							"every constraint in crossed catalog has convalidated = true"
						)
						assert.ok(
							!Arr.some(
								crossedCatalog.lines,
								(l) => Str.endsWith(" invalid")(l) || Str.endsWith(" unready")(l)
							),
							"every index in crossed catalog has indisvalid = true and indisready = true"
						)
						assert.ok(
							!Arr.some(crossedCatalog.lines, Str.includes("autovacuum_enabled=false")),
							"Phase 7 RESET (autovacuum_enabled) restored default reloptions on every table"
						)
						for (const kind of ["p", "u", "c", "n", "f"] as const) {
							assert.ok(
								Arr.some(
									crossedCatalog.lines,
									(l) =>
										Str.startsWith(`constraint ${stored}.`)(l) && Str.includes(` kind=${kind} `)(l)
								),
								`crossed catalog contains validated constraints of contype '${kind}'`
							)
						}
						assert.ok(
							Arr.some(
								crossedCatalog.lines,
								(l) =>
									Str.startsWith(`index ${stored}.`)(l) &&
									Str.includes(" primary=false unique=false ")(l)
							),
							"crossed catalog contains rebuilt non-unique secondary indexes"
						)
						assert.ok(
							Arr.some(crossedCatalog.lines, Str.startsWith(`policy ${stored}.`)),
							"crossed catalog contains RLS policies"
						)
						assert.ok(
							Arr.some(
								crossedCatalog.lines,
								Str.startsWith(`relation ${stored}.GatedSubject r `)
							) &&
								Arr.some(
									crossedCatalog.lines,
									Str.startsWith(`relation ${stored}.GradeKGatedSubject r `)
								),
							"both GatedSubject and GradeKGatedSubject are physical Stored derived tables (relkind = 'r')"
						)
						assert.ok(
							Arr.some(crossedCatalog.lines, Str.startsWith(`relation __grizzle__${root}.fd_`)),
							"write-once founding table exists in internals schema"
						)
						const derivedCounts = yield* rows(
							a.member,
							a.name,
							`SELECT (SELECT count(*) FROM "${stored}"."GatedSubject")::text || '|' || (SELECT count(*) FROM "${stored}"."GradeKGatedSubject")::text`
						)
						assert.equal(
							Arr.join(derivedCounts, ""),
							"100|50",
							"2-wave Stored derived tables refilled exact rows during parallel crossing"
						)

						yield* dropNext(a.member, a.name, root, installer)
						yield* installerIn(a.member, a.name, installer)
						yield* installerIn(b.member, b.name, installer)
						const freshRun: NextRun = {
							checkout: checkoutRoot,
							project: yield* Effect.orDie(
								fs.makeTempDirectoryScoped({ prefix: "grizzle-parity-checks-fresh-" })
							),
							member: b.member,
							database: b.name,
							installer
						}
						yield* installEditedFixture(freshRun, nextFixture, editFullChecksProject)
						const freshCatalog = yield* readCatalog(
							b.member,
							b.name,
							[stored, root],
							root,
							installer
						)
						yield* dropNext(b.member, b.name, root, installer)
						assertCatalogParity(
							"checks parallel crossing vs fresh 1_init",
							crossedCatalog,
							freshCatalog
						)
					})
				),
		oracle: {
			kind: "second-implementation",
			name: "packages/oracle/src/sql.ts full 13-facet catalog SHA-256 of a fresh 1_init install of the exact same schema"
		},
		box: "C4 checks installation holding 200 subjects (940 base rows) crossed via parallel bare-heap crossing vs fresh 1_init on PostgreSQL 19",
		kept: [],
		kills: []
	}
)

/**
 * Requirement 1 (Part B): exact PG 19 catalog SHA-256 parity after parallel bare-heap crossing vs fresh `1_init`, over
 * QTI's C4 `DocumentChange` installation (`next-history`) with clock head (`kh_*`), generated column (`prior`), checked
 * refinement (`CheckedVersion`), UNIQUE constraint, table CHECK constraint, secondary index, and Stored derived table
 * (`LiveDocumentChange`).
 */
export const historyClockCatalogParityAfterParallelCrossing = property.exhaust(
	finite((s) =>
		s.draw(
			element([
				"C4 history DocumentChange with clock head, generated column, UNIQUE, CHECK, refinement, secondary index, and Stored derived table matches fresh 1_init catalog SHA-256"
			] as const)
		)
	),
	{
		needs: { crossed: Database.fresh(empty), fresh: Database.fresh(empty), checkout: Checkout.dir },
		situations: [],
		check:
			({ crossed, fresh, checkout }) =>
			() =>
				Effect.scoped(
					Effect.gen(function* () {
						const checkoutRoot = yield* checkout
						const a = yield* crossed
						const b = yield* fresh
						const fs = yield* FileSystem.FileSystem
						const home = yield* Config.String("HOME").pipe(Effect.orDie)
						yield* holdClusterRoles(a.member, ["v1:qti", historyRoot])
						yield* Effect.addFinalizer(() =>
							dropOwnedRoles(a.member, [a.name, b.name], {
								prefixes: [prefixOf(a.name), "qti__"],
								roots: [historyRoot]
							})
						)
						const q: QtiV1 = {
							member: a.member,
							database: a.name,
							timeback: yield* timebackDir,
							t1Workspace: yield* t1WorkspaceOf(home),
							prefix: prefixOf(a.name),
							scratch: yield* Effect.orDie(
								fs.makeTempDirectoryScoped({ prefix: "grizzle-parity-history-v1-" })
							),
							home
						}
						const codes = yield* installQtiC4(q)
						yield* seedChanges(a.member, a.name, codes, {
							from: 0,
							to: 25,
							changes: 4,
							at: "1700000000000000 + i * 1000 + seq"
						})
						yield* dropRoles(a.member, a.name, historyRoot)
						const installer = installerOf(a.name)
						yield* makeInstaller(a.member, a.name, installer)
						const crossedRun: NextRun = {
							checkout: checkoutRoot,
							project: yield* Effect.orDie(
								fs.makeTempDirectoryScoped({ prefix: "grizzle-parity-history-crossed-" })
							),
							member: a.member,
							database: a.name,
							installer
						}
						yield* installEditedFixture(crossedRun, historyFixture, editFullHistoryProject)
						yield* draftHistoryCrossing(crossedRun, q)
						yield* nextHeld(crossedRun, migrate)

						const crossedCatalog = yield* readCatalog(
							a.member,
							a.name,
							[historyStored, historyRoot],
							historyRoot,
							installer
						)
						assert.ok(
							!Arr.some(crossedCatalog.lines, Str.endsWith(" not valid")),
							"every constraint in crossed history catalog has convalidated = true"
						)
						assert.ok(
							!Arr.some(
								crossedCatalog.lines,
								(l) => Str.endsWith(" invalid")(l) || Str.endsWith(" unready")(l)
							),
							"every index in crossed history catalog has indisvalid = true and indisready = true"
						)
						assert.ok(
							!Arr.some(crossedCatalog.lines, Str.includes("autovacuum_enabled=false")),
							"Phase 7 RESET (autovacuum_enabled) restored default reloptions on history tables"
						)
						assert.ok(
							Arr.some(
								crossedCatalog.lines,
								Str.startsWith(`relation __grizzle__${historyRoot}.kh_`)
							),
							"clock head table exists in history internals schema"
						)
						assert.ok(
							Arr.some(
								crossedCatalog.lines,
								Str.startsWith(`relation ${historyStored}.LiveDocumentChange r `)
							),
							"LiveDocumentChange is a physical Stored derived table (relkind = 'r')"
						)
						const liveCount = yield* rows(
							a.member,
							a.name,
							`SELECT count(*) FROM "${historyStored}"."LiveDocumentChange"`
						)
						assert.equal(
							Arr.join(liveCount, ""),
							"100",
							"LiveDocumentChange refilled all 100 carried live document changes"
						)

						yield* dropNext(a.member, a.name, historyRoot, installer)
						yield* installerIn(a.member, a.name, installer)
						yield* installerIn(b.member, b.name, installer)
						const freshRun: NextRun = {
							checkout: checkoutRoot,
							project: yield* Effect.orDie(
								fs.makeTempDirectoryScoped({ prefix: "grizzle-parity-history-fresh-" })
							),
							member: b.member,
							database: b.name,
							installer
						}
						yield* installEditedFixture(freshRun, historyFixture, editFullHistoryProject)
						const freshCatalog = yield* readCatalog(
							b.member,
							b.name,
							[historyStored, historyRoot],
							historyRoot,
							installer
						)
						yield* dropNext(b.member, b.name, historyRoot, installer)
						assertCatalogParity(
							"history clock parallel crossing vs fresh 1_init",
							crossedCatalog,
							freshCatalog
						)
					})
				),
		oracle: {
			kind: "second-implementation",
			name: "packages/oracle/src/sql.ts full 13-facet catalog SHA-256 of a fresh 1_init install of the exact same history schema"
		},
		box: "QTI C4 DocumentChange holding 100 stamped changes across 25 documents crossed via parallel bare-heap crossing vs fresh 1_init on PostgreSQL 19",
		kept: [],
		kills: []
	}
)

/** Closed outcome of running one SQL script on a live PostgreSQL client. */
type SqlOutcome =
	| { readonly kind: "succeeded" }
	| { readonly kind: "failed"; readonly code: string; readonly message: string }

const runSqlOutcome = (c: Pg.Client, sql: string): Effect.Effect<SqlOutcome> =>
	Effect.promise(() =>
		c.query(sql).then(
			(): SqlOutcome => ({ kind: "succeeded" }),
			(err: unknown): SqlOutcome => ({
				kind: "failed",
				code:
					typeof err === "object" && err !== null && "code" in err ? String(err.code) : "unknown",
				message:
					typeof err === "object" && err !== null && "message" in err
						? String(err.message)
						: String(err)
			})
		)
	)

/** Exact 4-tuple Phase-6 multiset fingerprint matching `Grizzle.Migrate.Crossing.hashAgg`. */
interface MultisetFingerprint {
	readonly count: bigint
	readonly xor0: bigint
	readonly sum0: bigint
	readonly sum1: bigint
}

/** The first row of a non-empty PostgreSQL query answer, failing the case with `label` when empty. */
const firstRow = (lines: ReadonlyArray<string>, label: string): string =>
	Arr.isReadonlyArrayNonEmpty(lines) ? Arr.headNonEmpty(lines) : assert.fail(`missing ${label}`)

/** Pins the three formatting GUCs `parallel-cross.ts` sets on every Phase-6 verification session, one statement each. */
const pinFormattingGucs = (c: Pg.Client): Effect.Effect<void> =>
	Effect.gen(function* () {
		yield* query(c, "SET LOCAL bytea_output = 'hex'")
		yield* query(c, "SET LOCAL extra_float_digits = 1")
		yield* query(c, "SET LOCAL TimeZone = 'UTC'")
	})

/** Reads the exact Phase-6 4-tuple hash aggregate over `rowExpr` on `tableExpr` under pinned formatting GUCs. */
const readFingerprint = (
	c: Pg.Client,
	rowExpr: string,
	tableExpr: string
): Effect.Effect<MultisetFingerprint> =>
	Effect.gen(function* () {
		yield* pinFormattingGucs(c)
		const lines = yield* query(
			c,
			`SELECT pg_catalog.count(*)::bigint::text,
			        coalesce(pg_catalog.bit_xor(pg_catalog.hashtextextended(r, 0)), 0::bigint)::text,
			        coalesce(pg_catalog.sum(pg_catalog.hashtextextended(r, 0)), 0::numeric)::text,
			        coalesce(pg_catalog.sum(pg_catalog.hashtextextended(r, 1)), 0::numeric)::text
			   FROM (SELECT ROW(${rowExpr})::text AS r FROM ${tableExpr}) AS side`
		)
		const line = firstRow(lines, "hash aggregate row")
		const parts = Str.split(line, "|")
		return {
			count: BigInt(defined(parts[0], "count")),
			xor0: BigInt(defined(parts[1], "xor0")),
			sum0: BigInt(defined(parts[2], "sum0")),
			sum1: BigInt(defined(parts[3], "sum1"))
		}
	})

/** Drops all PRIMARY KEY and UNIQUE constraints on `regclassSql` (`CASCADE`) inside an active savepoint. */
const dropUniqueKeysSql = (regclassSql: string): string =>
	`DO $$ DECLARE cn name; BEGIN
	FOR cn IN SELECT conname FROM pg_catalog.pg_constraint WHERE conrelid = ${regclassSql}::pg_catalog.regclass AND contype IN ('p', 'u') LOOP
		EXECUTE pg_catalog.format('ALTER TABLE %s DROP CONSTRAINT %I CASCADE', ${regclassSql}::pg_catalog.regclass, cn);
	END LOOP;
END $$;`

/**
 * Requirement 2: Phase-6 192-bit multiset hash-aggregate verification corruption proof on live PG 19.
 *
 * Prepends `"aa-shifted"` to `PullKind` in Next so every v1 live enum code shifts (`0 -> 1`, `1 -> 2`, `2 -> 3`,
 * forcing `CASE "kind"::int2 WHEN 0 THEN 1 WHEN 1 THEN 2 WHEN 2 THEN 3 END::int2`), seeds real microsecond `int8`
 * timestamps in `Pull.source`, `sha256` `bytea` in `Pull.registry`, and `text` in `Pull.store`, and proves:
 * - untampered logical rows hash identically across v1 and Next across recoded enums, `int8` timestamps, and domain vs.
 *   base types under the pinned Phase-6 formatting GUCs;
 * - all 4 corruption classes (1a single-bit text flip, 1b single-bit bytea flip, 2 missing row, 3 extra row, and 4a/4b/4c
 *   even-multiplicity duplicate pairs including `{A, A}` vs `{B, B}` where both `count` and `bit_xor` match identically
 *   and only the two additive `sum` lanes catch the mismatch) are refused by `02-verify.sql` with `P0001`.
 */
export const hashAggregateVerificationCatchesAllCorruptionClasses = property.exhaust(
	finite((s) =>
		s.draw(
			element([
				"Phase-6 4-tuple hash aggregate normalizes recoded enums/int8 timestamps/domains and catches bit-flip, missing, extra, and even-multiplicity duplicate pairs"
			] as const)
		)
	),
	{
		needs: { db: Database.fresh(empty), checkout: Checkout.dir },
		situations: [],
		check:
			({ db, checkout }) =>
			() =>
				Effect.scoped(
					Effect.gen(function* () {
						const checkoutRoot = yield* checkout
						const a = yield* db
						const fs = yield* FileSystem.FileSystem
						const home = yield* Config.String("HOME").pipe(Effect.orDie)
						const bundle = yield* bundleDir
						yield* holdClusterRoles(a.member, [root])
						yield* Effect.addFinalizer(() =>
							dropOwnedRoles(a.member, [a.name], {
								prefixes: [prefixOf(a.name), "checks__"],
								roots: [root]
							})
						)
						const scratch = yield* Effect.orDie(
							fs.makeTempDirectoryScoped({ prefix: "grizzle-hash-verify-v1-" })
						)
						const v1: V1 = { member: a.member, database: a.name, scratch, home, bundle }
						const codes = yield* installV1(v1)
						const regClosed = shaOfText("reg-closed")
						const regA = shaOfText("reg-open-a")
						const regB = shaOfText("reg-open-b")
						const subj0 = shaOfText("subj-0")
						const tsClosed = "1700000000000000"
						const tsA = "1700000000000001"
						const tsB = "1700000000000002"
						yield* inTransaction(
							a.member,
							a.name,
							"owner",
							Arr.join(
								[
									`INSERT INTO checks_checks.pull (kind, registry, source, store) VALUES (${codeOf(codes, "PullKind", "plan")}, ${bytea(regClosed)}, ${tsClosed}, 'alpha');`,
									`INSERT INTO checks_checks.pull (kind, registry, source, store) VALUES (${codeOf(codes, "PullKind", "subset-reading")}, ${bytea(regA)}, ${tsA}, 'alpha');`,
									`INSERT INTO checks_checks.pull (kind, registry, source, store) VALUES (${codeOf(codes, "PullKind", "whole-reading")}, ${bytea(regB)}, ${tsB}, 'beta');`,
									`INSERT INTO checks_checks.subject (digest, gated, ran, refusals, registry, test) VALUES (${bytea(subj0)}, 1, 1, 0, ${bytea(regClosed)}, 't0');`,
									`INSERT INTO checks_checks.pull_test (digest, registry, source, store, test) VALUES (${bytea(subj0)}, ${bytea(regClosed)}, ${tsClosed}, 'alpha', 't0');`,
									`INSERT INTO checks_checks.pull_done (refused, source, store, tests) VALUES (0, ${tsClosed}, 'alpha', 1);`,
									`INSERT INTO checks_checks.ran ("check", digest) VALUES (${codeOf(codes, "Check", "record-readable")}, ${bytea(subj0)});`,
									`INSERT INTO checks_checks.subject_gate (digest, grade) VALUES (${bytea(subj0)}, ${codeOf(codes, "GateGrade", "K")});`
								],
								"\n"
							)
						)
						yield* dropRoles(a.member, a.name, root)
						const installer = installerOf(a.name)
						yield* makeInstaller(a.member, a.name, installer)
						const run: NextRun = {
							checkout: checkoutRoot,
							project: yield* Effect.orDie(
								fs.makeTempDirectoryScoped({ prefix: "grizzle-hash-verify-next-" })
							),
							member: a.member,
							database: a.name,
							installer
						}
						yield* installEditedFixture(run, nextFixture, (fileSys, project) =>
							Effect.gen(function* () {
								const checksPath = `${project}/checks/Checks.schema.ts`
								const src = yield* fileSys.readFileString(checksPath)
								const shifted = Str.replace(
									`const PullKind = g.unorderedEnumeration("PullKind", ["plan", "subset-reading", "whole-reading"])`,
									`const PullKind = g.unorderedEnumeration("PullKind", ["aa-shifted", "plan", "subset-reading", "whole-reading"])`
								)(src)
								assert.notEqual(shifted, src, "Next PullKind shifts all live v1 codes by +1")
								yield* fileSys.writeFileString(checksPath, shifted)
							}).pipe(Effect.orDie)
						)
						yield* nextHeld(run, crossArgv(v1))
						const folder = yield* crossingFiles(run, root)
						assert.ok(
							Str.includes("bit_xor(pg_catalog.hashtextextended(r, 0))")(folder.verify) &&
								Str.includes("sum(pg_catalog.hashtextextended(r, 0))")(folder.verify) &&
								Str.includes("sum(pg_catalog.hashtextextended(r, 1))")(folder.verify) &&
								Str.includes('CASE "kind"::int2 WHEN 0 THEN 1 WHEN 1 THEN 2 WHEN 2 THEN 3 END')(
									folder.verify
								),
							`02-verify.sql emits exact 4-tuple hash aggregate and CASE enum recode:\n${folder.verify}`
						)

						const nextPullRow = `"kind"::int2, "registry"::bytea, "source"::int8, "store"::text, "tests"::int8`
						const v1PullRow = `(CASE "kind"::int2 WHEN 0 THEN 1 WHEN 1 THEN 2 WHEN 2 THEN 3 END)::int2, "registry"::bytea, "source"::int8, "store"::text, coalesce((SELECT pg_catalog.count(*) FROM checks_checks.pull_test AS m WHERE m."store" = checks_checks.pull."store" AND m."source" = checks_checks.pull."source"), 0)::int8`

						yield* Effect.scoped(
							Effect.gen(function* () {
								const c = yield* client(a.member, a.name)
								yield* query(c, "BEGIN")
								yield* pinFormattingGucs(c)
								const crossRan = yield* runSqlOutcome(c, folder.cross)
								assert.equal(
									crossRan.kind,
									"succeeded",
									crossRan.kind === "failed"
										? `01-cross.sql failed: ${crossRan.code} ${crossRan.message}`
										: ""
								)

								yield* query(c, "SAVEPOINT sp_clean")
								const cleanVerify = yield* runSqlOutcome(c, folder.verify)
								assert.equal(
									cleanVerify.kind,
									"succeeded",
									cleanVerify.kind === "failed"
										? `untampered 02-verify.sql failed under pinned formatting GUCs: ${cleanVerify.code} ${cleanVerify.message}`
										: ""
								)
								const nextCleanFp = yield* readFingerprint(c, nextPullRow, `"${stored}"."Pull"`)
								const v1CleanFp = yield* readFingerprint(c, v1PullRow, "checks_checks.pull")
								assert.deepEqual(
									nextCleanFp,
									v1CleanFp,
									"untampered recoded enum + int8 timestamp + domain/base rows hash identically across v1 and Next"
								)
								assert.equal(nextCleanFp.count, 3n, "untampered Pull holds 3 rows")
								yield* query(c, "ROLLBACK TO SAVEPOINT sp_clean")

								const assertRefused = (
									name: string,
									tamperSql: string,
									expectedFragment: string,
									inspectLanes: (nextFp: MultisetFingerprint, v1Fp: MultisetFingerprint) => void
								) =>
									Effect.gen(function* () {
										yield* query(c, "SAVEPOINT sp_corrupt")
										const tampered = yield* runSqlOutcome(c, tamperSql)
										assert.equal(
											tampered.kind,
											"succeeded",
											tampered.kind === "failed"
												? `${name}: tamper SQL failed: ${tampered.code} ${tampered.message}`
												: ""
										)
										const nextFp = yield* readFingerprint(c, nextPullRow, `"${stored}"."Pull"`)
										const v1Fp = yield* readFingerprint(c, v1PullRow, "checks_checks.pull")
										inspectLanes(nextFp, v1Fp)
										const verified = yield* runSqlOutcome(c, folder.verify)
										yield* query(c, "ROLLBACK TO SAVEPOINT sp_corrupt")
										assert.ok(
											verified.kind === "failed" &&
												verified.code === "P0001" &&
												Str.includes(`${stored}.Pull`)(verified.message) &&
												Str.includes(expectedFragment)(verified.message),
											`${name}: expected P0001 naming ${stored}.Pull and "${expectedFragment}", got ${
												verified.kind === "failed"
													? `${verified.code}: ${verified.message}`
													: "succeeded"
											}`
										)
									})

								yield* assertRefused(
									"1a single-bit flip in text",
									`UPDATE "${stored}"."Pull" SET "store" = pg_catalog.chr(pg_catalog.ascii(pg_catalog.substr("store", 1, 1)) # 1) || pg_catalog.substr("store", 2) WHERE "source" = ${tsA}`,
									"only in Next:",
									(nFp, vFp) => {
										assert.equal(nFp.count, vFp.count, "1a preserves row count")
										assert.notEqual(nFp.xor0, vFp.xor0, "1a perturbs xor0")
										assert.notEqual(nFp.sum0, vFp.sum0, "1a perturbs sum0")
										assert.notEqual(nFp.sum1, vFp.sum1, "1a perturbs sum1")
									}
								)

								yield* assertRefused(
									"1b single-bit flip in bytea",
									`UPDATE "${stored}"."Pull" SET "registry" = pg_catalog.set_byte("registry", 0, pg_catalog.get_byte("registry", 0) # 1) WHERE "source" = ${tsA}`,
									"only in Next:",
									(nFp, vFp) => {
										assert.equal(nFp.count, vFp.count, "1b preserves row count")
										assert.notEqual(nFp.xor0, vFp.xor0, "1b perturbs xor0")
										assert.notEqual(nFp.sum0, vFp.sum0, "1b perturbs sum0")
										assert.notEqual(nFp.sum1, vFp.sum1, "1b perturbs sum1")
									}
								)

								yield* assertRefused(
									"2 missing row",
									`DELETE FROM "${stored}"."Pull" WHERE "source" = ${tsA}`,
									"only in v1:",
									(nFp, vFp) => {
										assert.equal(nFp.count, vFp.count - 1n, "2 drops row count by 1")
									}
								)

								yield* assertRefused(
									"3 extra row",
									`INSERT INTO "${stored}"."Pull" ("kind", "registry", "source", "store", "tests") VALUES (1, pg_catalog.sha256('extra'::bytea), 1700000000000999, 'gamma', 0)`,
									"only in Next:",
									(nFp, vFp) => {
										assert.equal(nFp.count, vFp.count + 1n, "3 raises row count by 1")
									}
								)

								yield* assertRefused(
									"4a replace {A, B} with {A, A}",
									Arr.join(
										[
											dropUniqueKeysSql(`'"${stored}"."Pull"'`),
											`DELETE FROM "${stored}"."Pull" WHERE "source" = ${tsB};`,
											`INSERT INTO "${stored}"."Pull" ("kind", "registry", "source", "store", "tests") SELECT "kind", "registry", "source", "store", "tests" FROM "${stored}"."Pull" WHERE "source" = ${tsA};`
										],
										"\n"
									),
									"only in Next:",
									(nFp, vFp) => {
										assert.equal(nFp.count, vFp.count, "4a preserves row count")
										assert.notEqual(nFp.sum0, vFp.sum0, "4a perturbs sum0")
										assert.notEqual(nFp.sum1, vFp.sum1, "4a perturbs sum1")
									}
								)

								yield* assertRefused(
									"4b add duplicate pair {X, X} (XOR-cancelling)",
									Arr.join(
										[
											dropUniqueKeysSql(`'"${stored}"."Pull"'`),
											`INSERT INTO "${stored}"."Pull" ("kind", "registry", "source", "store", "tests") VALUES (2, pg_catalog.sha256('dup-x'::bytea), 1700000000000777, 'dup', 0), (2, pg_catalog.sha256('dup-x'::bytea), 1700000000000777, 'dup', 0);`
										],
										"\n"
									),
									"only in Next:",
									(nFp, vFp) => {
										assert.equal(
											nFp.xor0,
											vFp.xor0,
											"4b proves bit_xor alone cancels h0(X) XOR h0(X) = 0"
										)
										assert.equal(nFp.count, vFp.count + 2n, "4b caught by count lane")
										assert.notEqual(
											nFp.sum0,
											vFp.sum0,
											"4b caught by sum(hashtextextended(r, 0)) lane"
										)
										assert.notEqual(
											nFp.sum1,
											vFp.sum1,
											"4b caught by sum(hashtextextended(r, 1)) lane"
										)
									}
								)

								yield* assertRefused(
									"4c {A, A} vs {B, B} (count-blind and XOR-blind; caught strictly by sum lanes)",
									Arr.join(
										[
											dropUniqueKeysSql(`'"${stored}"."Pull"'`),
											dropUniqueKeysSql(`'checks_checks.pull'`),
											`${inBracket(
												"checks_checks.pull",
												`DELETE FROM checks_checks.pull WHERE source = ${tsB}; INSERT INTO checks_checks.pull (kind, registry, source, store) SELECT kind, registry, source, store FROM checks_checks.pull WHERE source = ${tsA}`
											)};`,
											`DELETE FROM "${stored}"."Pull" WHERE "source" = ${tsA};`,
											`INSERT INTO "${stored}"."Pull" ("kind", "registry", "source", "store", "tests") SELECT "kind", "registry", "source", "store", "tests" FROM "${stored}"."Pull" WHERE "source" = ${tsB};`
										],
										"\n"
									),
									"only in Next:",
									(nFp, vFp) => {
										assert.equal(nFp.count, vFp.count, "4c holds identical count on both sides")
										assert.equal(nFp.xor0, vFp.xor0, "4c holds identical bit_xor on both sides")
										assert.notEqual(
											nFp.sum0,
											vFp.sum0,
											"4c caught strictly by sum(hashtextextended(r, 0)) lane"
										)
										assert.notEqual(
											nFp.sum1,
											vFp.sum1,
											"4c caught strictly by sum(hashtextextended(r, 1)) lane"
										)
									}
								)

								yield* query(c, "ROLLBACK")
							})
						)

						yield* nextHeld(run, migrate)
						const committed = yield* rows(
							a.member,
							a.name,
							`SELECT count(*) FROM "${stored}"."Pull"`
						)
						yield* dropNext(a.member, a.name, root, installer)
						assert.equal(
							Arr.join(committed, ""),
							"3",
							"untampered parallel crossing commits all 3 recoded Pull rows"
						)
					})
				),
		oracle: {
			kind: "specification",
			name: "Grizzle.Migrate.Crossing Phase-6 4-tuple hash aggregate with pinned formatting GUCs and EXCEPT ALL diagnostics"
		},
		box: "C4 checks installation crossed into shifted-PullKind next-checks on PostgreSQL 19, tested untampered under pinned formatting GUCs and against all 4 corruption classes",
		kept: [],
		kills: []
	}
)

/** Subjects seeded for the multi-table parallel throughput test: 282,000 carried base rows + 45,000 derived + 60,000 founding = 387,000 rows. */
const throughputSubjects = 60_000

/** Nanoseconds in one second, converting `Clock.monotonicTimeNanos` deltas to seconds. */
const nanosPerSecond = 1_000_000_000

/**
 * Minimum sustained end-to-end throughput of `grizzle migrate` running the parallel bare-heap crossing over the
 * multi-table wide-payload C4 checks corpus (282,000 carried base rows across 6 tables + 45,000 two-wave Stored derived
 * rows + 60,000 write-once founding rows, with PK/UNIQUE/CHECK/refinement/FK/secondary index rebuilds, ANALYZE, and
 * 192-bit hash-aggregate verification).
 *
 * @limitKind measured
 * @owner the parallel crossing throughput proof (test/pg/adopt/crossing-throughput.test.ts)
 * @unit carried base rows per second of wall-clock time (including CLI startup, TX #1/#2, indexes, refills, and verify)
 * @scope one full `grizzle migrate` parallel crossing of 60,000 subjects (282,000 carried base rows, 387,000 total rows)
 * @evidence `test/pg/adopt/crossing-budget.test.ts` measured single-threaded crossing CPU on metis-box
 *   (`~/.cache/grizzle/N-CROSS/budget-evidence/run6.log` and `final.log`, 200,000 subjects / 940,000 carried rows:
 *   copy 2.387 s + foreignKey 0.142 s + keyJoin 1.278 s + law 0.033 s = 3.84 s total single-thread CPU -> 244,791 rows/s,
 *   and 4x contention-adjusted single-thread ceiling 19.01 s -> 49,447 rows/s)
 * @observed 2026-12-15 00:50 to 01:40 CST
 * @environment metis-box (AWS Graviton Neoverse-V3, 64 arm64 CPUs, 494 GiB), load 13 to 22, PostgreSQL 19.0 test member
 *   (fsync off, shared_buffers 37 MB), Node 26
 * @workload 60,000 subjects / 6,000 pulls: 282,000 carried base rows (54 B store + ~247 B test + two 32 B sha256 bytea
 *   columns per row) + 45,000 Stored derived rows across 2 waves + 60,000 write-once founding rows, plus UNIQUE, table
 *   CHECK, refinement CHECK, 4 FKs, and 5 secondary indexes
 * @result baseline single-thread narrow crossing achieved 244,791 carried rows/s (49,447 rows/s at 4x contention headroom);
 *   parallel crossing divides work across workers while adding wider text payloads, secondary/UNIQUE indexes, 2-wave
 *   derived refills, and CLI process startup
 * @decision 15,000 carried base rows/s (<= 18.8 s wall-clock for 282,000 carried base rows / 387,000 total rows): keeps
 *   the CI run under 20 s while giving room for loaded-machine contention, wide payloads, and extra index/derived phases,
 *   and immediately catching any serialized stall or quadratic plan regression
 * @revalidate re-measure once observed parallel wall-clock sits well below this floor, or on PostgreSQL/machine changes
 */
const minCrossingRowsPerSecond = 15_000

/** Maps a v1 enumeration column's numeric codes to Next's numeric codes using each side's own codebook. */
const recodeCaseSql = (
	v1Codebook: Codes,
	nextCodebook: Codes,
	enumeration: string,
	handles: Arr.NonEmptyReadonlyArray<string>,
	columnSql: string
): string =>
	`(CASE ${columnSql}::int2 ${Arr.join(
		Arr.map(
			handles,
			(h) =>
				`WHEN ${codeOf(v1Codebook, enumeration, h)} THEN ${codeOf(nextCodebook, enumeration, h)}`
		),
		" "
	)} END)::int2`

/** Exact bidirectional `EXCEPT ALL` comparison of two SQL queries, asserting both count and byte-exact multiset identity. */
const assertExactTableParity = (
	member: PgMember,
	database: string,
	label: string,
	expectedRows: number,
	nextSelect: string,
	expectedSelect: string
): Effect.Effect<void> =>
	Effect.gen(function* () {
		const counts = yield* rows(
			member,
			database,
			`SELECT (SELECT pg_catalog.count(*) FROM (${nextSelect}) AS n)::text || '|' ||
			        (SELECT pg_catalog.count(*) FROM ((${nextSelect}) EXCEPT ALL (${expectedSelect})) AS d1)::text || '|' ||
			        (SELECT pg_catalog.count(*) FROM ((${expectedSelect}) EXCEPT ALL (${nextSelect})) AS d2)::text`
		)
		const line = firstRow(counts, `${label} parity counts`)
		const parts = Str.split(line, "|")
		const actualCount = Number(defined(parts[0], `${label} count`))
		const onlyInNext = Number(defined(parts[1], `${label} onlyInNext`))
		const onlyInExpected = Number(defined(parts[2], `${label} onlyInExpected`))
		assert.equal(
			actualCount,
			expectedRows,
			`${label}: row count matches expected ${String(expectedRows)}`
		)
		assert.equal(onlyInNext, 0, `${label}: zero extra or mutated rows in Next`)
		assert.equal(onlyInExpected, 0, `${label}: zero missing rows compared to v1`)
	})

/**
 * Requirement 3: multi-table parallel throughput, `pg_statistic` / `reltuples > 0`, and byte-identical read-back proof
 * on local PostgreSQL 19 over 60,000 subjects (282,000 carried base rows, 45,000 two-wave Stored derived rows, and
 * 60,000 write-once founding rows = 387,000 rows with wide text and sha256 bytea payloads).
 */
export const parallelCrossingMeetsThroughputBudgetAndByteParity = property.exhaust(
	finite((s) =>
		s.draw(
			element([
				`${String(throughputSubjects)} subjects (282,000 carried + 45,000 derived + 60,000 founding rows) crossed in parallel on PostgreSQL 19`
			] as const)
		)
	),
	{
		needs: { db: Database.fresh(empty), checkout: Checkout.dir },
		situations: [],
		check:
			({ db, checkout }) =>
			() =>
				Effect.scoped(
					Effect.gen(function* () {
						const checkoutRoot = yield* checkout
						const a = yield* db
						const fs = yield* FileSystem.FileSystem
						const home = yield* Config.String("HOME").pipe(Effect.orDie)
						const bundle = yield* bundleDir
						yield* holdClusterRoles(a.member, [root])
						yield* Effect.addFinalizer(() =>
							dropOwnedRoles(a.member, [a.name], {
								prefixes: [prefixOf(a.name), "checks__"],
								roots: [root]
							})
						)
						const scratch = yield* Effect.orDie(
							fs.makeTempDirectoryScoped({ prefix: "grizzle-throughput-v1-" })
						)
						const v1: V1 = { member: a.member, database: a.name, scratch, home, bundle }
						const codes = yield* installV1(v1)
						yield* inTransaction(
							a.member,
							a.name,
							"superuser",
							seedChecksCorpusSql(codes, throughputSubjects)
						)
						yield* rows(a.member, a.name, `VACUUM ANALYZE ${Arr.join(v1ChecksTables, ", ")}`)
						yield* dropRoles(a.member, a.name, root)
						const installer = installerOf(a.name)
						yield* makeInstaller(a.member, a.name, installer)
						const run: NextRun = {
							checkout: checkoutRoot,
							project: yield* Effect.orDie(
								fs.makeTempDirectoryScoped({ prefix: "grizzle-throughput-next-" })
							),
							member: a.member,
							database: a.name,
							installer
						}
						yield* installEditedFixture(run, nextFixture, editFullChecksProject)
						yield* nextHeld(run, crossArgv(v1))
						const folder = yield* crossingFiles(run, root)
						assert.ok(
							Str.startsWith("-- grizzle-crossing-parallel: 1\n")(folder.cross) &&
								Str.startsWith("-- grizzle-crossing-parallel: 1\n")(folder.verify),
							"throughput crossing exercises the parallel crossing executor"
						)

						const startedNanos = yield* Clock.monotonicTimeNanos
						yield* nextHeld(run, migrate)
						const elapsedNanos = (yield* Clock.monotonicTimeNanos) - startedNanos
						const elapsedSeconds = Math.max(Number(elapsedNanos), 1) / nanosPerSecond

						const pullRows = throughputSubjects / subjectsPerPull
						const pullTestRows = throughputSubjects
						const pullDoneRows = pullRows
						const subjectRows = throughputSubjects
						const ranRows = 2 * throughputSubjects
						const gateRows = throughputSubjects / 2
						const gradeKRows = throughputSubjects / 4
						const carriedBaseRows =
							pullRows + pullTestRows + pullDoneRows + subjectRows + ranRows + gateRows
						const derivedRows = gateRows + gradeKRows
						const totalRows = carriedBaseRows + derivedRows + subjectRows
						const carriedRowsPerSecond = carriedBaseRows / elapsedSeconds
						const totalRowsPerSecond = totalRows / elapsedSeconds

						const statRows = yield* rows(
							a.member,
							a.name,
							`SELECT n.nspname || '.' || c.relname || '|' || c.reltuples::text || '|' ||
							        (SELECT pg_catalog.count(*)::text
							           FROM pg_catalog.pg_stats st
							          WHERE st.schemaname = n.nspname AND st.tablename = c.relname)
							   FROM pg_catalog.pg_class c
							   JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
							  WHERE (n.nspname = ${sqlText(stored)} AND c.relkind = 'r')
							     OR (n.nspname = ${sqlText(`__grizzle__${root}`)} AND c.relkind = 'r' AND c.relname LIKE 'fd\\_%')
							  ORDER BY n.nspname COLLATE "C", c.relname COLLATE "C"`
						)
						const expectedAnalyzedTables = [
							`${stored}.GatedSubject`,
							`${stored}.GradeKGatedSubject`,
							`${stored}.Pull`,
							`${stored}.PullDone`,
							`${stored}.PullTest`,
							`${stored}.Ran`,
							`${stored}.Subject`,
							`${stored}.SubjectGate`
						] as const
						const seenTables: Array<string> = []
						let foundingAnalyzed = false
						for (const line of statRows) {
							const parts = Str.split(line, "|")
							const tableName = defined(parts[0], "analyzed table name")
							const reltuples = Number(defined(parts[1], `${tableName} reltuples`))
							const statsCols = Number(defined(parts[2], `${tableName} pg_stats columns`))
							assert.ok(
								reltuples > 0 && statsCols > 0,
								`${tableName}: expected reltuples > 0 and pg_stats > 0 after parallel crossing, got reltuples=${String(reltuples)}, pg_stats=${String(statsCols)}`
							)
							if (Str.startsWith(`__grizzle__${root}.fd_`)(tableName)) {
								foundingAnalyzed = true
							} else {
								seenTables.push(tableName)
							}
						}
						assert.deepEqual(
							seenTables,
							[...expectedAnalyzedTables],
							"every carried base table and every Stored derived table holds fresh pg_statistic rows and reltuples > 0"
						)
						assert.ok(
							foundingAnalyzed,
							"write-once founding table holds fresh pg_statistic rows and reltuples > 0"
						)

						const nextCodebook = nextCodes(
							yield* jsonFile(`${run.project}/migrations/${root}/1_init/snapshot.json`)
						)
						const pullKindRecode = recodeCaseSql(
							codes,
							nextCodebook,
							"PullKind",
							["plan", "subset-reading", "whole-reading"],
							"p.kind"
						)
						const ranCheckRecode = recodeCaseSql(
							codes,
							nextCodebook,
							"Check",
							["record-readable", "gate-part-modes"],
							'"check"'
						)
						const gateGradeRecode = recodeCaseSql(
							codes,
							nextCodebook,
							"GateGrade",
							["K", "1"],
							"grade"
						)
						const joinedGateGradeRecode = recodeCaseSql(
							codes,
							nextCodebook,
							"GateGrade",
							["K", "1"],
							"g.grade"
						)

						yield* assertExactTableParity(
							a.member,
							a.name,
							"Pull",
							pullRows,
							`SELECT "store"::text, "source"::int8, pg_catalog.encode("registry"::bytea, 'hex'), "kind"::int2, "tests"::int8 FROM "${stored}"."Pull"`,
							`SELECT p.store::text, p.source::int8, pg_catalog.encode(p.registry::bytea, 'hex'), ${pullKindRecode}, coalesce((SELECT pg_catalog.count(*) FROM checks_checks.pull_test m WHERE m.store = p.store AND m.source = p.source), 0)::int8 FROM checks_checks.pull p`
						)
						yield* assertExactTableParity(
							a.member,
							a.name,
							"PullTest",
							pullTestRows,
							`SELECT "store"::text, "source"::int8, "test"::text, pg_catalog.encode("digest"::bytea, 'hex'), pg_catalog.encode("registry"::bytea, 'hex') FROM "${stored}"."PullTest"`,
							`SELECT store::text, source::int8, test::text, pg_catalog.encode(digest::bytea, 'hex'), pg_catalog.encode(registry::bytea, 'hex') FROM checks_checks.pull_test`
						)
						yield* assertExactTableParity(
							a.member,
							a.name,
							"PullDone",
							pullDoneRows,
							`SELECT "store"::text, "source"::int8, "tests"::int8, "refused"::int8 FROM "${stored}"."PullDone"`,
							`SELECT store::text, source::int8, tests::int8, refused::int8 FROM checks_checks.pull_done`
						)
						yield* assertExactTableParity(
							a.member,
							a.name,
							"Subject",
							subjectRows,
							`SELECT pg_catalog.encode("digest"::bytea, 'hex'), pg_catalog.encode("registry"::bytea, 'hex'), "test"::text, "ran"::int8, "gated"::int8, "refusals"::int8, "runsHeld"::int8, "gatesHeld"::int8 FROM "${stored}"."Subject"`,
							`SELECT pg_catalog.encode(s.digest::bytea, 'hex'), pg_catalog.encode(s.registry::bytea, 'hex'), s.test::text, s.ran::int8, s.gated::int8, s.refusals::int8, coalesce((SELECT pg_catalog.count(*) FROM checks_checks.ran r WHERE r.digest = s.digest), 0)::int8, coalesce((SELECT pg_catalog.count(*) FROM checks_checks.subject_gate g WHERE g.digest = s.digest), 0)::int8 FROM checks_checks.subject s`
						)
						yield* assertExactTableParity(
							a.member,
							a.name,
							"Ran",
							ranRows,
							`SELECT pg_catalog.encode("digest"::bytea, 'hex'), "check"::int2 FROM "${stored}"."Ran"`,
							`SELECT pg_catalog.encode(digest::bytea, 'hex'), ${ranCheckRecode} FROM checks_checks.ran`
						)
						yield* assertExactTableParity(
							a.member,
							a.name,
							"SubjectGate",
							gateRows,
							`SELECT pg_catalog.encode("digest"::bytea, 'hex'), "grade"::int2 FROM "${stored}"."SubjectGate"`,
							`SELECT pg_catalog.encode(digest::bytea, 'hex'), ${gateGradeRecode} FROM checks_checks.subject_gate`
						)
						yield* assertExactTableParity(
							a.member,
							a.name,
							"GatedSubject (Stored derived wave 0)",
							gateRows,
							`SELECT pg_catalog.encode("digest"::bytea, 'hex'), "test"::text, pg_catalog.encode("registry"::bytea, 'hex'), "grade"::int2, "ran"::int8 FROM "${stored}"."GatedSubject"`,
							`SELECT pg_catalog.encode(s.digest::bytea, 'hex'), s.test::text, pg_catalog.encode(s.registry::bytea, 'hex'), ${joinedGateGradeRecode}, s.ran::int8 FROM checks_checks.subject s JOIN checks_checks.subject_gate g ON g.digest = s.digest`
						)
						yield* assertExactTableParity(
							a.member,
							a.name,
							"GradeKGatedSubject (Stored derived wave 1)",
							gradeKRows,
							`SELECT pg_catalog.encode("digest"::bytea, 'hex'), "test"::text, pg_catalog.encode("registry"::bytea, 'hex'), "ran"::int8 FROM "${stored}"."GradeKGatedSubject"`,
							`SELECT pg_catalog.encode(s.digest::bytea, 'hex'), s.test::text, pg_catalog.encode(s.registry::bytea, 'hex'), s.ran::int8 FROM checks_checks.subject s JOIN checks_checks.subject_gate g ON g.digest = s.digest WHERE g.grade = ${codeOf(codes, "GateGrade", "K")}`
						)
						const foundingNames = yield* rows(
							a.member,
							a.name,
							`SELECT pg_catalog.format('%I.%I', n.nspname, c.relname) FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = ${sqlText(`__grizzle__${root}`)} AND c.relkind = 'r' AND c.relname LIKE 'fd\\_%'`
						)
						const foundingTable = firstRow(foundingNames, "write-once founding table")
						yield* assertExactTableParity(
							a.member,
							a.name,
							"write-once founding table",
							subjectRows,
							`SELECT pg_catalog.encode("digest"::bytea, 'hex') FROM ${foundingTable}`,
							`SELECT pg_catalog.encode(digest::bytea, 'hex') FROM checks_checks.subject`
						)

						yield* dropNext(a.member, a.name, root, installer)

						assert.ok(
							carriedRowsPerSecond >= minCrossingRowsPerSecond,
							`parallel crossing throughput ${carriedRowsPerSecond.toFixed(0)} carried rows/s (${totalRowsPerSecond.toFixed(0)} total rows/s, ${elapsedSeconds.toFixed(2)} s wall-clock for ${String(carriedBaseRows)} carried / ${String(totalRows)} total rows) fell below floor ${String(minCrossingRowsPerSecond)} carried rows/s`
						)
					})
				),
		oracle: {
			kind: "specification",
			name: "parallel crossing meets throughput floor budget, populates pg_statistic with reltuples > 0, and preserves every carried, derived, and founding row byte-identically"
		},
		box: `C4 checks installation holding ${String(throughputSubjects)} subjects (282,000 carried base rows, 45,000 two-wave Stored derived rows, 60,000 founding rows) crossed in parallel on PostgreSQL 19`,
		kept: [],
		kills: []
	}
)
