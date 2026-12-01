/** What the properties of catalog-reads.test.ts read: the stray objects' situations, the reaches and the work counted. */

import { assert, defined } from "@bjornpagen/testing/assert"
import { assertThat, setOf } from "@bjornpagen/testing/matcher"
import { Array as Arr, Effect, Order, pipe, String as Str } from "effect"
import { descriptionAdvice, descriptions } from "#adapter/admission/drift.ts"
import { privilegesAdvice, privilegesQuery } from "#adapter/admission/roles.ts"
import { quoteIdent } from "#compiler/core/text.ts"
import type { PgConnection } from "#test/support/pg.ts"
import { freshSchema, Substrate } from "#test/support/substrate/substrate.ts"

/** The kinds of fact a reach decides: each object of a schema a description keys by its own name. */
const reachedKinds = ["relation", "type", "function", "statistics"] as const
type ReachedKind = (typeof reachedKinds)[number]

/** An object a situation makes in the schema read: its kind and its name, a function's without its arguments. */
interface Made {
	readonly kind: ReachedKind
	readonly name: string
}

/**
 * Who runs a situation's statements: the database's owner, as a migration does, or the cluster's superuser, a stray
 * session with every right, which alone may make a foreign-data wrapper or an extension of an untrusted kind.
 */
type Runner = "owner" | "superuser"

/**
 * A stray session's objects in the schema read `s`, the other schema `o` beside it: its statements, who runs them, and
 * what the schema then holds of its own, each reach's to find.
 */
interface Situation {
	readonly name: string
	readonly runner: Runner
	readonly statements: (s: string, o: string) => ReadonlyArray<string>
	readonly made: ReadonlyArray<Made>
}

const made = (kind: ReachedKind, ...names: ReadonlyArray<string>): ReadonlyArray<Made> =>
	Arr.map(names, (name) => ({ kind, name }))

/**
 * Every kind of object a description reads by its schema, each made by a stray session: every relation kind (an index
 * of a table and a partitioned one's among them, a sequence a column owns, a composite type's relation, a typed table),
 * every type kind (a domain, an enum, a range and its multirange, a composite, a superuser's shell type), every
 * routine kind and a statistics object; objects moved in from another schema and out to it; and an extension's
 * members, which neither reach describes, beside a table the extension takes as its own.
 */
export const situations = [
	{
		name: "a table, unlogged, a child by inheritance",
		runner: "owner",
		statements: (s) => [
			`CREATE TABLE ${s}.t (a int PRIMARY KEY, b text UNIQUE, CHECK (a > 0))`,
			`CREATE UNLOGGED TABLE ${s}.u (a int)`,
			`CREATE TABLE ${s}.ch (c int) INHERITS (${s}.t)`,
			`CREATE INDEX i ON ${s}.u (a)`
		],
		made: made("relation", "t", "t_pkey", "t_b_key", "u", "ch", "i")
	},
	{
		name: "a partitioned table, its partition and their indexes",
		runner: "owner",
		statements: (s) => [
			`CREATE TABLE ${s}.p (a int, PRIMARY KEY (a)) PARTITION BY RANGE (a)`,
			`CREATE TABLE ${s}.p1 PARTITION OF ${s}.p FOR VALUES FROM (0) TO (10)`,
			`CREATE INDEX pi ON ${s}.p (a)`
		],
		made: made("relation", "p", "p_pkey", "p1", "p1_pkey", "pi", "p1_a_idx")
	},
	{
		name: "a view and a materialized view with an index",
		runner: "owner",
		statements: (s) => [
			`CREATE VIEW ${s}.v AS SELECT 1 AS x`,
			`CREATE MATERIALIZED VIEW ${s}.m AS SELECT 1 AS x`,
			`CREATE INDEX mi ON ${s}.m (x)`
		],
		made: made("relation", "v", "m", "mi")
	},
	{
		name: "a sequence alone and one each column owns",
		runner: "owner",
		statements: (s) => [
			`CREATE SEQUENCE ${s}.q`,
			`CREATE TABLE ${s}.w (a int GENERATED ALWAYS AS IDENTITY, b serial)`
		],
		made: made("relation", "q", "w", "w_a_seq", "w_b_seq")
	},
	{
		name: "a foreign table",
		runner: "superuser",
		statements: (s, o) => [
			`CREATE FOREIGN DATA WRAPPER ${quoteIdent(`${unquoted(o)}_w`)}`,
			`CREATE SERVER ${quoteIdent(`${unquoted(o)}_v`)} FOREIGN DATA WRAPPER ${quoteIdent(`${unquoted(o)}_w`)}`,
			`CREATE FOREIGN TABLE ${s}.f (a int) SERVER ${quoteIdent(`${unquoted(o)}_v`)}`
		],
		made: made("relation", "f")
	},
	{
		name: "a composite type and a table typed by it",
		runner: "owner",
		statements: (s) => [`CREATE TYPE ${s}.c AS (a int)`, `CREATE TABLE ${s}.tc OF ${s}.c`],
		made: [...made("relation", "c", "tc"), ...made("type", "c")]
	},
	{
		name: "a domain, an enum, a range and its multirange",
		runner: "owner",
		statements: (s) => [
			`CREATE DOMAIN ${s}.d AS int CHECK (VALUE > 0)`,
			`CREATE TYPE ${s}.e AS ENUM ('a', 'b')`,
			`CREATE TYPE ${s}.r AS RANGE (subtype = int4)`
		],
		made: made("type", "d", "e", "r", "r_multirange")
	},
	{
		name: "a function, a procedure and an aggregate",
		runner: "owner",
		statements: (s) => [
			`CREATE FUNCTION ${s}.fn(int) RETURNS int LANGUAGE sql IMMUTABLE RETURN $1`,
			`CREATE FUNCTION ${s}.pl() RETURNS int LANGUAGE plpgsql AS $$BEGIN RETURN 1; END$$`,
			`CREATE PROCEDURE ${s}.pr() LANGUAGE sql BEGIN ATOMIC SELECT 1; END`,
			`CREATE AGGREGATE ${s}.ag(int) (sfunc = int4pl, stype = int)`
		],
		made: made("function", "fn", "pl", "pr", "ag")
	},
	{
		name: "a statistics object",
		runner: "owner",
		statements: (s) => [
			`CREATE TABLE ${s}.st (a int, b int)`,
			`CREATE STATISTICS ${s}.x ON a, b FROM ${s}.st`
		],
		made: [...made("relation", "st"), ...made("statistics", "x")]
	},
	{
		name: "objects a superuser session makes, a shell type among them",
		runner: "superuser",
		statements: (s) => [
			`CREATE TABLE ${s}.su (a int PRIMARY KEY)`,
			`CREATE FUNCTION ${s}.suf() RETURNS int LANGUAGE sql RETURN 1`,
			`CREATE TYPE ${s}.sue AS ENUM ('a')`,
			`CREATE TYPE ${s}.sh`
		],
		made: [
			...made("relation", "su", "su_pkey"),
			...made("type", "sue", "sh"),
			...made("function", "suf")
		]
	},
	{
		name: "objects moved in from another schema",
		runner: "owner",
		statements: (s, o) => [
			`CREATE TABLE ${o}.mt (a int PRIMARY KEY, b serial)`,
			`CREATE TYPE ${o}.mc AS (a int)`,
			`CREATE TYPE ${o}.me AS ENUM ('a')`,
			`CREATE FUNCTION ${o}.mf() RETURNS int LANGUAGE sql RETURN 1`,
			`CREATE SEQUENCE ${o}.mq`,
			`CREATE VIEW ${o}.mv AS SELECT 1 AS x`,
			`CREATE TABLE ${o}.ms (a int, b int)`,
			`CREATE STATISTICS ${o}.mx ON a, b FROM ${o}.ms`,
			`ALTER TABLE ${o}.mt SET SCHEMA ${s}`,
			`ALTER TYPE ${o}.mc SET SCHEMA ${s}`,
			`ALTER TYPE ${o}.me SET SCHEMA ${s}`,
			`ALTER FUNCTION ${o}.mf() SET SCHEMA ${s}`,
			`ALTER SEQUENCE ${o}.mq SET SCHEMA ${s}`,
			`ALTER VIEW ${o}.mv SET SCHEMA ${s}`,
			`ALTER STATISTICS ${o}.mx SET SCHEMA ${s}`
		],
		made: [
			...made("relation", "mt", "mt_pkey", "mt_b_seq", "mc", "mq", "mv"),
			...made("type", "mc", "me"),
			...made("function", "mf"),
			...made("statistics", "mx")
		]
	},
	{
		name: "objects moved out to another schema",
		runner: "owner",
		statements: (s, o) => [
			`CREATE TABLE ${s}.ot (a int PRIMARY KEY, b serial)`,
			`CREATE TYPE ${s}.oc AS (a int)`,
			`CREATE FUNCTION ${s}.of() RETURNS int LANGUAGE sql RETURN 1`,
			`CREATE TABLE ${s}.os (a int, b int)`,
			`CREATE STATISTICS ${s}.ox ON a, b FROM ${s}.os`,
			`CREATE TABLE ${s}.kept (a int)`,
			`ALTER TABLE ${s}.ot SET SCHEMA ${o}`,
			`ALTER TYPE ${s}.oc SET SCHEMA ${o}`,
			`ALTER FUNCTION ${s}.of() SET SCHEMA ${o}`,
			`ALTER STATISTICS ${s}.ox SET SCHEMA ${o}`
		],
		made: made("relation", "os", "kept")
	},
	{
		name: "an extension's members and a table it takes",
		runner: "superuser",
		statements: (s) => [
			`CREATE EXTENSION cube SCHEMA ${s}`,
			`CREATE TABLE ${s}.xt (a int)`,
			`CREATE TABLE ${s}.xm (a int)`,
			`ALTER EXTENSION cube ADD TABLE ${s}.xm`
		],
		made: made("relation", "xt")
	}
] as const satisfies ReadonlyArray<Situation>

export type SituationName = (typeof situations)[number]["name"]

export const situationNames: ReadonlyArray<SituationName> = Arr.map(situations, (x) => x.name)

/** A quoted identifier's name. */
const unquoted = (quoted: string): string =>
	pipe(quoted, Str.slice(1, -1), Str.replaceAll('""', '"'))

/**
 * The reach by namespace columns: every relation, type, function and statistics object whose namespace column names the
 * schema $1, as a description's key, kind and name. A relation of every kind a description describes, a type that is
 * neither a relation's row type nor an implicit array (no type's typarray), none an extension's member, as a
 * description leaves those out; read by scans of each catalog, as no index leads with a namespace.
 */
const columnReach = `SELECT k.key, k.kind, k.name FROM (
	SELECT 'relation ' || pg_catalog.quote_ident(n.nspname) || '.' || pg_catalog.quote_ident(c.relname), 'relation', c.relname::text
		FROM pg_catalog.pg_class AS c JOIN pg_catalog.pg_namespace AS n ON n.oid = c.relnamespace
		WHERE n.nspname = $1::text AND c.relkind IN ('r', 'p', 'm', 'v', 'S', 'f', 'c', 'i', 'I')
			AND NOT EXISTS (SELECT FROM pg_catalog.pg_depend AS x WHERE x.classid = 'pg_catalog.pg_class'::pg_catalog.regclass AND x.objid = c.oid AND x.deptype = 'e')
	UNION ALL
	SELECT 'type ' || pg_catalog.quote_ident(n.nspname) || '.' || pg_catalog.quote_ident(t.typname), 'type', t.typname::text
		FROM pg_catalog.pg_type AS t JOIN pg_catalog.pg_namespace AS n ON n.oid = t.typnamespace
		WHERE n.nspname = $1::text
			AND NOT EXISTS (SELECT FROM pg_catalog.pg_class AS r WHERE r.oid = t.typrelid AND r.relkind <> 'c')
			AND NOT EXISTS (SELECT FROM pg_catalog.pg_type AS e WHERE e.typarray = t.oid)
			AND NOT EXISTS (SELECT FROM pg_catalog.pg_depend AS x WHERE x.classid = 'pg_catalog.pg_type'::pg_catalog.regclass AND x.objid = t.oid AND x.deptype = 'e')
	UNION ALL
	SELECT 'function ' || pg_catalog.quote_ident(n.nspname) || '.' || pg_catalog.quote_ident(p.proname) || '(' || pg_catalog.pg_get_function_identity_arguments(p.oid) || ')', 'function', p.proname::text
		FROM pg_catalog.pg_proc AS p JOIN pg_catalog.pg_namespace AS n ON n.oid = p.pronamespace
		WHERE n.nspname = $1::text
			AND NOT EXISTS (SELECT FROM pg_catalog.pg_depend AS x WHERE x.classid = 'pg_catalog.pg_proc'::pg_catalog.regclass AND x.objid = p.oid AND x.deptype = 'e')
	UNION ALL
	SELECT 'statistics ' || pg_catalog.quote_ident(n.nspname) || '.' || pg_catalog.quote_ident(x.stxname), 'statistics', x.stxname::text
		FROM pg_catalog.pg_statistic_ext AS x JOIN pg_catalog.pg_namespace AS n ON n.oid = x.stxnamespace
		WHERE n.nspname = $1::text
) AS k (key, kind, name)`

const texts = (
	rows: ReadonlyArray<ReadonlyArray<unknown>>,
	column: number
): ReadonlyArray<string> =>
	Arr.map(rows, (row) => String(defined(row[column], `column ${String(column)}`)))

/** The keys of the facts a description of `schema` holds of each kind a reach decides. */
const describedKeys = (admin: PgConnection, schema: string) =>
	Effect.map(admin.queryValues(descriptions.sql, [schema, schema]), (rows) =>
		Arr.filter(texts(rows, 0), (key) =>
			Arr.some(reachedKinds, (kind) => Str.startsWith(`${kind} `)(key))
		)
	)

/**
 * One situation: its statements run in a schema of the case's own beside another, then the schema's description read
 * and its reach by namespace columns: the keys of each kind are the same, and the reach holds every object the
 * situation made in the schema.
 */
export const reachOf = (situation: Situation) =>
	Effect.gen(function* () {
		const substrate = yield* Substrate
		const name = situation.name
		const s = yield* substrate.schema(freshSchema)
		const o = yield* substrate.schema(freshSchema)
		for (const statement of situation.statements(quoteIdent(s), quoteIdent(o))) {
			yield* situation.runner === "owner"
				? Effect.asVoid(substrate.admin.query(statement, []))
				: substrate.superuser(statement)
		}
		const reach = yield* substrate.admin.queryValues(columnReach, [s])
		const described = yield* describedKeys(substrate.admin, s)
		assertThat(
			described,
			setOf(texts(reach, 0)),
			`${name}: the description's keys are the namespace columns' reach`
		)
		const held = new Set(Arr.zipWith(texts(reach, 1), texts(reach, 2), (k, n) => `${k} ${n}`))
		for (const m of situation.made) {
			assert.ok(held.has(`${m.kind} ${m.name}`), `${name}: the schema holds ${m.kind} ${m.name}`)
		}
	}).pipe(Effect.scoped)

/**
 * The schema read's objects, `units` of them: each a table with a key, a UNIQUE, a CHECK, a foreign key to the one
 * before, a default, a stored generated column, an index, a trigger, a view over it, a function and a statistics
 * object, a domain the schema's first, every kind a description and the privileges read describe.
 */
const schemaStatements = (s: string, units: number): ReadonlyArray<string> => [
	`CREATE DOMAIN ${s}.d AS int8 CHECK (VALUE >= 0)`,
	`CREATE FUNCTION ${s}.tf() RETURNS trigger LANGUAGE plpgsql AS $$BEGIN RETURN NEW; END$$`,
	...Arr.flatMap(
		Array.from({ length: units }, (_, k) => k + 1),
		(i) => [
			`CREATE TABLE ${s}.t${String(i)} (id int8 PRIMARY KEY, a ${s}.d NOT NULL, b text COLLATE "C" DEFAULT 'x', c int8 GENERATED ALWAYS AS (id + 1) STORED, p int8${i > 1 ? ` REFERENCES ${s}.t${String(i - 1)} (id)` : ""}, UNIQUE (a, b), CHECK (id > 0))`,
			`CREATE INDEX ON ${s}.t${String(i)} (b, c)`,
			`CREATE TRIGGER g BEFORE INSERT ON ${s}.t${String(i)} FOR EACH ROW EXECUTE FUNCTION ${s}.tf()`,
			`CREATE VIEW ${s}.v${String(i)} AS SELECT id, a FROM ${s}.t${String(i)}`,
			`CREATE FUNCTION ${s}.f${String(i)}(x int8) RETURNS int8 IMMUTABLE LANGUAGE sql RETURN x + ${String(i)}`,
			`CREATE STATISTICS ${s}.st${String(i)} ON a, b FROM ${s}.t${String(i)}`
		]
	)
]

/**
 * Objects no schema read holds, in public and in schemas of their own, until pg_class and pg_proc each hold at least
 * `times` the rows they held before, the names of the `ordinal`th growth its own: tables with keys, UNIQUEs, CHECKs,
 * indexes, defaults and identity sequences, views, composite types, statistics objects, collations, schemas and roles
 * while pg_class lags, functions while pg_proc lags, so every catalog a description or the privileges read reads holds
 * more rows, pg_proc's PostgreSQL's own thousands of functions among them, pg_attrdef's, pg_sequence's, pg_collation's,
 * pg_namespace's and pg_authid's too. Each role's name starts with `roles`, the case's schema's `<schema>__`, so the
 * schema's finalizer drops them (substrate.ts schema). The work is linear in the objects made: pg_class is counted
 * before the first round and after it, every round adds as many rows as the first, so the rounds are counted once, and
 * the functions pg_proc lags by are counted once, where a loop condition that counted each catalog at every round read
 * it whole per object made, quadratic in the database (the third doubling of a description's case, 3,452 relations and
 * 28,656 functions, took 66 s of a 60 s case's CPU; 2.8 s counted once, the same catalogs at every doubling).
 */
const grown = (times: number, ordinal: number, roles: string): string => {
	const o = String(ordinal)
	/** One round of the objects pg_class lags by, the i-th: a fixed count of rows of each catalog each round. */
	const round = `
		EXECUTE pg_catalog.format('CREATE TABLE public.%I (id int8 PRIMARY KEY, a int8 UNIQUE, b text DEFAULT ''x'', q int8 GENERATED BY DEFAULT AS IDENTITY, CHECK (id > 0))', 'u${o}_' || i);
		EXECUTE pg_catalog.format('CREATE COLLATION public.%I FROM "C"', 'uc${o}_' || i);
		EXECUTE pg_catalog.format('CREATE SCHEMA %I', 'un${o}_' || i);
		EXECUTE pg_catalog.format('CREATE ROLE %I NOLOGIN', '${roles}ur${o}_' || i);
		EXECUTE pg_catalog.format('CREATE INDEX ON public.%I (b)', 'u${o}_' || i);
		EXECUTE pg_catalog.format('CREATE VIEW public.%I AS SELECT id FROM public.%I', 'uv${o}_' || i, 'u${o}_' || i);
		EXECUTE pg_catalog.format('CREATE TYPE public.%I AS (x int)', 'ut${o}_' || i);
		EXECUTE pg_catalog.format('CREATE STATISTICS public.%I ON a, b FROM public.%I', 'us${o}_' || i, 'u${o}_' || i);`
	return `DO $grow$
DECLARE
	before int8 := (SELECT pg_catalog.count(*) FROM pg_catalog.pg_class);
	classes int8 := ${String(times)} * before;
	routines int8 := ${String(times)} * (SELECT pg_catalog.count(*) FROM pg_catalog.pg_proc);
	per int8;
	i int8 := 1;
BEGIN${round}
	per := (SELECT pg_catalog.count(*) FROM pg_catalog.pg_class) - before;
	FOR r IN 2 .. (classes - before + per - 1) / per LOOP
		i := r;${round}
	END LOOP;
	FOR f IN 1 .. routines - (SELECT pg_catalog.count(*) FROM pg_catalog.pg_proc) LOOP
		EXECUTE pg_catalog.format('CREATE FUNCTION public.%I() RETURNS int LANGUAGE sql RETURN 1', 'uf${o}_' || f);
	END LOOP;
END $grow$`
}

/** The read a case counts: the schema's description, or the owner's privileges on it (roles.ts privilegesQuery). */
type CountedRead = "description" | "privileges"

/**
 * The statistics a case's catalogs stand under as its database grows: as the template left them, never analyzed since
 * (`as grown`), or analyzed after each doubling (`analyzed`), as autovacuum leaves a database whose catalogs grew.
 */
type Statistics = "as grown" | "analyzed"

/**
 * A case of the work counted: a read over a schema of `units` units (schemaStatements), one and four, under each
 * statistics state.
 */
export const workCases = [
	{
		read: "description",
		units: 1,
		statistics: "as grown",
		feature: "description of 1 unit, as grown"
	},
	{
		read: "description",
		units: 4,
		statistics: "as grown",
		feature: "description of 4 units, as grown"
	},
	{
		read: "privileges",
		units: 1,
		statistics: "as grown",
		feature: "privileges of 1 unit, as grown"
	},
	{
		read: "privileges",
		units: 4,
		statistics: "as grown",
		feature: "privileges of 4 units, as grown"
	},
	{
		read: "description",
		units: 1,
		statistics: "analyzed",
		feature: "description of 1 unit, analyzed"
	},
	{
		read: "description",
		units: 4,
		statistics: "analyzed",
		feature: "description of 4 units, analyzed"
	},
	{
		read: "privileges",
		units: 1,
		statistics: "analyzed",
		feature: "privileges of 1 unit, analyzed"
	},
	{
		read: "privileges",
		units: 4,
		statistics: "analyzed",
		feature: "privileges of 4 units, analyzed"
	}
] as const satisfies ReadonlyArray<{
	read: CountedRead
	units: number
	statistics: Statistics
	feature: string
}>

/** Every catalog a description or the privileges read reads by a table's oid or a namespace's, analyzed. */
const analyzeCatalogs =
	"ANALYZE pg_catalog.pg_class, pg_catalog.pg_depend, pg_catalog.pg_type, pg_catalog.pg_proc, pg_catalog.pg_constraint, pg_catalog.pg_attribute, pg_catalog.pg_index, pg_catalog.pg_statistic_ext, pg_catalog.pg_trigger, pg_catalog.pg_rewrite, pg_catalog.pg_attrdef, pg_catalog.pg_policy, pg_catalog.pg_namespace"

export type WorkFeature = (typeof workCases)[number]["feature"]

export const workFeatures: ReadonlyArray<WorkFeature> = Arr.map(workCases, (w) => w.feature)

/**
 * The doublings a case grows its database by, each over the one before: the database at twice, four and eight times
 * its first size. The first takes the catalogs past the sizes at which the planner reads a small one whole, and changes
 * the plans the read starts from; each after it is held to adding no row.
 */
const doublings = [2, 2, 2] as const

/**
 * The oids of pg_catalog's tables and indexes, every relation a catalog read examines rows of, read before the counted
 * transaction.
 */
const catalogsRead = `SELECT pg_catalog.array_agg(c.oid)::text FROM pg_catalog.pg_class AS c WHERE c.relnamespace = 'pg_catalog'::pg_catalog.regnamespace AND c.relkind IN ('r', 'i')`

/**
 * The rows the backend examined in the relations $1 since its counts were last flushed: every row a sequential scan
 * returned and every index entry an index scan returned (pg_stat_get_xact_tuples_returned, a backend's pending counts,
 * which it flushes when idle at most once a second, or at its next idle after pg_stat_force_next_flush), whose
 * reading examines none. Rows, not blocks: a probe's blocks grow with its index's height, the logarithm of the
 * database's rows, which a read keyed by its schema's objects pays too; its rows do not.
 */
const examined = `SELECT pg_catalog.sum(pg_catalog.pg_stat_get_xact_tuples_returned(o))::text FROM pg_catalog.unnest($1::pg_catalog.oid[]) AS o`

/** The statement and parameters of `read` over the schema `s`, the owner `owner`'s privileges for the second. */
const readOf = (read: CountedRead, s: string, owner: string) =>
	read === "description"
		? { sql: descriptions.sql, advice: descriptionAdvice, params: [s, s] }
		: {
				sql: privilegesQuery.sql,
				advice: privilegesAdvice,
				params: [owner, `{${s}}`, "{}", "{}", "{}", "{}", "{}", "{}", "{}"]
			}

/**
 * What the drift check's transaction plans its reads under, local to it: generic plans, as an owner's session starts
 * (physical/ddl/startup.ts ownerStartupOptions), and the read's advice, $1, as the drift check sets it around the read
 * (adapter/admission/drift.ts advised).
 */
const drifting =
	"SELECT pg_catalog.set_config('plan_cache_mode', 'force_generic_plan', true), pg_catalog.set_config('pg_plan_advice.advice', $1, true)"

/**
 * The rows `read` examines over `s`, alone in a transaction of the pinned connection `pinned`, planned as the drift
 * check plans it (drifting), the backend's counts
 * flushed at the idle before it, so they count the transaction's alone, and its caches warmed by the read run once
 * before, so they count the read's own work: the growth's DDL resets a backend's catalog caches, whose reloading
 * probes catalog indexes a number of times no read decides.
 */
const rowsExamined = (
	pinned: PgConnection,
	catalogs: string,
	read: CountedRead,
	s: string,
	owner: string
) =>
	Effect.gen(function* () {
		const { sql, advice, params } = readOf(read, s, owner)
		const asDriftReads = Effect.gen(function* () {
			yield* pinned.query("BEGIN", [])
			yield* pinned.query(drifting, [advice])
			yield* pinned.queryValues(sql, params)
		})
		yield* asDriftReads
		yield* pinned.query("ROLLBACK", [])
		yield* pinned.query("SELECT pg_catalog.pg_stat_force_next_flush()", [])
		yield* asDriftReads
		const [row] = yield* pinned.queryValues(examined, [catalogs])
		yield* pinned.query("ROLLBACK", [])
		return BigInt(String(defined(defined(row, "a count")[0], "the count")))
	})

/**
 * One case: a schema of `units` units, then the database doubled three times by objects no schema read holds, its
 * catalogs analyzed after each where `statistics` says so, the read's examined rows counted after each: never more than at the doubling before, so the read examines its schema's
 * own rows and none of the database's others.
 */
export const workOf = (read: CountedRead, units: number, statistics: Statistics) =>
	Effect.gen(function* () {
		const substrate = yield* Substrate
		const s = yield* substrate.schema(freshSchema)
		const pinned = yield* substrate.admin.pin
		for (const statement of schemaStatements(quoteIdent(s), units)) {
			yield* pinned.query(statement, [])
		}
		const counted = Effect.flatMap(pinned.queryValues(catalogsRead, []), (rows) =>
			rowsExamined(
				pinned,
				String(defined(defined(rows[0], "a row")[0], "the oids")),
				read,
				s,
				substrate.owner.role
			)
		)
		const counts: Array<bigint> = []
		for (const [ordinal, times] of doublings.entries()) {
			yield* pinned.query(grown(times, ordinal, `${s}__`), [])
			if (statistics === "analyzed") {
				yield* substrate.superuser(analyzeCatalogs)
			}
			const count = yield* counted
			counts.push(count)
		}
		assert.deepEqual(
			Arr.map(counts, String),
			Arr.map(Arr.sort(counts, Order.flip(Order.BigInt)), String),
			`${read} of ${String(units)} units, ${statistics}: the rows examined at the database doubled, then doubled again, then again, never grow`
		)
	}).pipe(Effect.scoped)

/** The tags of plan advice that state a relation's scan, and whether each names an index after its target. */
const scanTags: Readonly<Record<string, boolean>> = {
	SEQ_SCAN: false,
	INDEX_SCAN: true,
	INDEX_ONLY_SCAN: true,
	BITMAP_HEAP_SCAN: false,
	TID_SCAN: false
}

/** Plan advice's words: its identifiers and tags, each parenthesis a word of its own, whitespace between none. */
const adviceWords = (advice: string): ReadonlyArray<string> =>
	Arr.filter(
		Str.split(
			pipe(
				advice,
				Str.replaceAll("(", " ( "),
				Str.replaceAll(")", " ) "),
				Str.replaceAll("\n", " "),
				Str.replaceAll("\t", " ")
			),
			" "
		),
		Str.isNonEmpty
	)

/**
 * Each scan plan advice states (contrib/pg_plan_advice/README, its section "Scan Method Advice"), one text each,
 * `<tag> <target>` and an index scan's index after it, the advice's own grouping of several targets under one tag
 * undone, in order and once. No scan tag's parentheses hold another's.
 */
const scanAtoms = (advice: string): ReadonlyArray<string> => {
	const words = adviceWords(advice)
	const atoms: Array<string> = []
	for (const [at, word] of words.entries()) {
		const indexed = scanTags[word]
		if (indexed === undefined || words[at + 1] !== "(") {
			continue
		}
		const close = words.indexOf(")", at + 2)
		const targets = words.slice(at + 2, close)
		const width = indexed ? 2 : 1
		for (let t = 0; t < targets.length; t += width) {
			atoms.push(Arr.join([word, ...targets.slice(t, t + width)], " "))
		}
	}
	return Arr.dedupe(Arr.sort(atoms, Order.String))
}

/** A case of the advice compared: a read over a schema of four units, the database doubled once, under each statistics state. */
export const adviceCases = [
	{ read: "description", statistics: "as grown", feature: "description, as grown" },
	{ read: "description", statistics: "analyzed", feature: "description, analyzed" },
	{ read: "privileges", statistics: "as grown", feature: "privileges, as grown" },
	{ read: "privileges", statistics: "analyzed", feature: "privileges, analyzed" }
] as const satisfies ReadonlyArray<{ read: CountedRead; statistics: Statistics; feature: string }>

export type AdviceFeature = (typeof adviceCases)[number]["feature"]

export const adviceFeatures: ReadonlyArray<AdviceFeature> = Arr.map(adviceCases, (c) => c.feature)

/**
 * One case: the generic plan of `read` over a schema of four units, the database doubled once and its catalogs analyzed
 * where `statistics` says so, planned under the read's advice as the drift check plans it (drifting), and the scans
 * the planner generated advice for (EXPLAIN's PLAN_ADVICE, the scans its plan performs, every level's): each one the
 * read's advice states, so no scan of a catalog is chosen by its statistics.
 */
export const adviceOf = (read: CountedRead, statistics: Statistics) =>
	Effect.gen(function* () {
		const substrate = yield* Substrate
		const s = yield* substrate.schema(freshSchema)
		const pinned = yield* substrate.admin.pin
		for (const statement of schemaStatements(quoteIdent(s), 4)) {
			yield* pinned.query(statement, [])
		}
		yield* pinned.query(grown(2, 0, `${s}__`), [])
		if (statistics === "analyzed") {
			yield* substrate.superuser(analyzeCatalogs)
		}
		const { sql, advice, params } = readOf(read, s, substrate.owner.role)
		yield* pinned.query("BEGIN", [])
		yield* pinned.query(drifting, [advice])
		const plan = yield* pinned.queryValues(
			`EXPLAIN (GENERIC_PLAN, COSTS OFF, PLAN_ADVICE) ${sql}`,
			params
		)
		yield* pinned.query("ROLLBACK", [])
		const text = Arr.join(
			Arr.map(plan, (row) => String(row[0])),
			"\n"
		)
		const [, generated] = Str.split(text, "Generated Plan Advice:")
		const stated = scanAtoms(advice)
		assert.deepEqual(
			Arr.filter(
				scanAtoms(defined(generated, "the plan's generated advice")),
				(atom) => !Arr.contains(stated, atom)
			),
			[],
			`${read}, ${statistics}: every scan its plan performs is one its advice states`
		)
	}).pipe(Effect.scoped)
