/**
 * Probes of rows gained through two nested antijoins (`A ▷ (B ▷ T)`) on stock PostgreSQL 19, through
 * `grizzle migrate new`, `grizzle generate` and the installed write functions: an insert into `T` unblocks rows of
 * `A` whose every `B` row now has a `T` row, and is admitted exactly when every law over the derived relation holds
 * over the post-write state, naming a broken law and its violating rows otherwise.
 *
 * Two installations hold the same relations, programs and laws:
 * - `NestedNamed` states the middle relation `Middle = Hold ▷ Lift` as a named derived relation (`AtomDerived`).
 * - `NestedInline` states the middle relation `middle = Hold ▷ Lift` as a bound query expanded inline (`DJoin DAnti`).
 *
 * Both installations enforce four laws over the two-antijoin derived relations:
 * - `ActiveInTarget`: inclusion with the derived relation as child (`Active(k) ⊆ Target(k)`).
 * - `RequiredInActive`: inclusion with the derived relation as parent (`Required(k) ⊆ Active(k)`).
 * - `Standing__pkey`: derived key on `Standing(k, role)` (arms over `Middle`, `Item ▷ Middle`, and `Other ▷ Middle`).
 * - `ActiveWantPos`: tuple constraint on `Active` (`want > 0`).
 *
 * Every probe helper advises index seeks and no `SEQ_SCAN`, and every call runs under `pg_plan_advice` with
 * `feedback_warnings = on`: PostgreSQL warns of no advice it did not enforce, verifying O(k log n) index probes on
 * PostgreSQL 19. One class of warning is set aside by name (`SELF_PAIR_WARNING`): a derived key pairs each arm's
 * arrivals with every arm, its own included, and the pair of an arm with itself differs by a constant contradiction
 * (`NOT 0::int4 = 0::int4`), which PostgreSQL folds to an empty result before any advised scan is planned. That
 * probe reads no row, so it can neither miss nor report a violation.
 *
 * Oracle: an independent JavaScript relational model evaluating `Active` and `Standing` directly over the store, and
 * agreement between the named and inline installations.
 */

import { member as memberAt } from "@bjornpagen/grizzle-oracle/json"
import * as g from "@bjornpagen/grizzle-schema"
import { descOf } from "@bjornpagen/grizzle-schema/desc-of"
import { encodeInput } from "@bjornpagen/grizzle-schema/wire"
import { assert, defined } from "@bjornpagen/testing/assert"
import {
	aimed,
	element,
	type Gen,
	int,
	shuffled,
	type Weight,
	type Weighted,
	weighted
} from "@bjornpagen/testing/gen"
import { assertThat, multisetOf } from "@bjornpagen/testing/matcher"
import { type Case, property } from "@bjornpagen/testing/property"
import { Database, Template, type TemplateDatabase } from "@bjornpagen/testing/resources"
import { regex } from "arkregex"
import { Array as Arr, Effect, FileSystem, Option, Order, String as Str } from "effect"
import * as Pg from "pg"
import { primaryKeyName } from "#scripts/codemod/physical-names.ts"
import {
	asSuperuser,
	begin,
	client,
	grizzleDescribed,
	node,
	printedJson,
	projectOf,
	query,
	readRole,
	rowArraySql
} from "#test/pg/cli/cli.fixtures.ts"
import { repoRoot } from "#test/support/files.ts"

/**
 * The CPU one template build of both nested-antijoin installations may take.
 *
 * @limitKind provisional
 * @owner the derived-law-nested-antijoin test (test/pg/cli)
 * @unit milliseconds of CPU
 * @scope one template build: both forms described, drafted, generated and installed on one member
 * @guards a build that hangs holds a worker without bound
 */
const templateBudgetMillis = 120_000

/** How an installation states the middle antijoin relation: a named derived relation or an inline bound query. */
type Form = "named" | "inline"

const forms: ReadonlyArray<Form> = ["named", "inline"]

/** The root of the installation stating the middle antijoin in `form`. */
const rootOf = (form: Form): string => (form === "named" ? "NestedNamed" : "NestedInline")

/** The generated primary-key constraint name of `Standing`. */
const standingKey = primaryKeyName("Standing")

/** A law enforced by both installations. */
type Law = "ActiveInTarget" | "RequiredInActive" | "StandingKey" | "ActiveWantPos"

/** The PostgreSQL constraint name reported when `law` is violated. */
const constraintOf = (law: Law): string => (law === "StandingKey" ? standingKey : law)

/** A write program of both installations. */
type Program = "seed" | "addLift" | "addHoldAndLift"

const programs: ReadonlyArray<Program> = ["seed", "addLift", "addHoldAndLift"]

const CREATE_ROLE = regex('^CREATE ROLE "([^"]+)"')
const SQL_FILE = regex("^\\d+\\.sql$")
const WRITE_FUNCTION = regex('FROM ("__grizzle__[A-Za-z]+"\\.w__[a-z0-9]+)\\(')
const PROBE_HELPER = regex('("__grizzle__[A-Za-z]+"\\.j__[a-z0-9]+)\\(', "g")
const HELPER_ADVICE = regex("SET LOCAL pg_plan_advice\\.advice = E'([^']+)';")
const HELPER_STMT = regex(
	"\t((?:WITH [\\s\\S]+? )?SELECT coalesce\\([\\s\\S]+?\\) INTO __keys FROM [\\s\\S]+?);"
)
const SELF_CONTRADICTION = regex("AND NOT (\\d+)::int4 = \\1::int4")
const SELF_PAIR_WARNING = regex("NOT (\\d+)::int4 = \\1::int4")

/** Makes `CREATE ROLE` idempotent so standing cluster-wide roles never fail a template rebuild. */
const installable = (sql: string): string =>
	Arr.join(
		Arr.map(Str.split(sql, "\n"), (line) => {
			const role = CREATE_ROLE.exec(line)?.[1]
			return role === undefined
				? line
				: `DO $role$ BEGIN IF NOT EXISTS (SELECT FROM pg_catalog.pg_roles WHERE rolname = '${role}') THEN ${line} END IF; END $role$;`
		}),
		"\n"
	)

/**
 * The compile input of the installation stating the middle antijoin in `form`: `Hold(k, c)` blocks `Item(k, want)`
 * and `Other(k)` until every `Hold` for `k` has a corresponding `Lift(k, c)`.
 */
const nestedInput = (form: Form): string => {
	const root = rootOf(form)
	const baseRoot = `${root}Base`
	const Item = g.relation("Item", { k: g.int8, want: g.int4 }, (t) => [t.k])
	const Other = g.relation("Other", { k: g.int8 }, (t) => [t.k])
	const Hold = g.relation("Hold", { k: g.int8, c: g.int8 }, (t) => [t.k, t.c])
	const Lift = g.relation("Lift", { k: g.int8, c: g.int8 }, (t) => [t.k, t.c])
	const Target = g.relation("Target", { k: g.int8 }, (t) => [t.k])
	const Required = g.relation("Required", { k: g.int8 }, (t) => [t.k])

	const Base = g.schema(baseRoot, [Item, Other, Hold, Lift, Target, Required], [])

	const middleQuery = g.query("middle", Base).rule((r) => {
		const { k, c } = r.vars({ h: Hold }).h
		return r.atom(Hold, { k, c }).select(r.antijoin(Lift, { k, c })).project({ k })
	})

	const MiddleRel = g.derivedRelationKeyed(
		"Middle",
		(r) => {
			const { k, c } = r.vars({ h: Hold }).h
			return r.atom(Hold, { k, c }).select(r.antijoin(Lift, { k, c })).project({ k })
		},
		(r) => [r.k]
	)

	const Active =
		form === "named"
			? g.derivedRelationKeyed(
					"Active",
					(r) => {
						const { k, want } = r.vars({ i: Item }).i
						return r
							.atom(Item, { k, want })
							.select(r.antijoin(MiddleRel, { k }))
							.project({ k, want })
					},
					(r) => [r.k]
				)
			: g.derivedRelationKeyed(
					"Active",
					(r) => {
						const { k, want } = r.vars({ i: Item }).i
						return r
							.atom(Item, { k, want })
							.select(r.antijoin(middleQuery.bind({}), { k }))
							.project({ k, want })
					},
					(r) => [r.k]
				)

	const Standing =
		form === "named"
			? g
					.derivedRelationKeyed(
						"Standing",
						(r) => {
							const { k } = r.vars({ m: MiddleRel }).m
							return r.atom(MiddleRel, { k }).project({ k, role: g.int4.of(0n) })
						},
						(r) => [r.k]
					)
					.rule((r) => {
						const { k } = r.vars({ i: Item }).i
						return r
							.atom(Item, { k })
							.select(r.antijoin(MiddleRel, { k }))
							.project({ k, role: g.int4.of(1n) })
					})
					.rule((r) => {
						const { k } = r.vars({ o: Other }).o
						return r
							.atom(Other, { k })
							.select(r.antijoin(MiddleRel, { k }))
							.project({ k, role: g.int4.of(2n) })
					})
			: g
					.derivedRelationKeyed(
						"Standing",
						(r) => {
							const m = middleQuery.bind({})
							const { k } = r.vars({ m }).m
							return r.atom(m, { k }).project({ k, role: g.int4.of(0n) })
						},
						(r) => [r.k]
					)
					.rule((r) => {
						const { k } = r.vars({ i: Item }).i
						return r
							.atom(Item, { k })
							.select(r.antijoin(middleQuery.bind({}), { k }))
							.project({ k, role: g.int4.of(1n) })
					})
					.rule((r) => {
						const { k } = r.vars({ o: Other }).o
						return r
							.atom(Other, { k })
							.select(r.antijoin(middleQuery.bind({}), { k }))
							.project({ k, role: g.int4.of(2n) })
					})

	const ActiveInTarget = g.inclusion(
		"ActiveInTarget",
		g.hidden,
		g.on(Active, (a) => [a.k]),
		g.on(Target, (t) => [t.k])
	)
	const RequiredInActive = g.inclusion(
		"RequiredInActive",
		g.hidden,
		g.on(Required, (r) => [r.k]),
		g.on(Active, (a) => [a.k])
	)
	const ActiveWantPos = g.tupleConstraint("ActiveWantPos", g.hidden, Active, (a) =>
		g.gt(a.want, g.int4.of(0n))
	)

	const Laws = g.layer(
		root,
		[Base],
		form === "named" ? [MiddleRel, Active, Standing] : [Active, Standing],
		[ActiveInTarget, RequiredInActive, ActiveWantPos]
	)

	const seed = g.updateProgram(
		"seed",
		Laws,
		g.call,
		g
			.transition(Laws)
			.params({
				items: g.tuplesOf(Item),
				others: g.tuplesOf(Other),
				holds: g.tuplesOf(Hold),
				lifts: g.tuplesOf(Lift),
				targets: g.tuplesOf(Target),
				requireds: g.tuplesOf(Required)
			})
			.changes((u, p) => [
				u.insert(Item, p.items),
				u.insert(Other, p.others),
				u.insert(Hold, p.holds),
				u.insert(Lift, p.lifts),
				u.insert(Target, p.targets),
				u.insert(Required, p.requireds)
			]),
		[],
		[],
		() => []
	)

	const addLift = g.updateProgram(
		"addLift",
		Laws,
		g.call,
		g
			.transition(Laws)
			.params({ lifts: g.tuplesOf(Lift) })
			.changes((u, p) => [u.insert(Lift, p.lifts)]),
		[],
		[],
		() => []
	)

	const addHoldAndLift = g.updateProgram(
		"addHoldAndLift",
		Laws,
		g.call,
		g
			.transition(Laws)
			.params({ holds: g.tuplesOf(Hold), lifts: g.tuplesOf(Lift) })
			.changes((u, p) => [u.insert(Hold, p.holds), u.insert(Lift, p.lifts)]),
		[],
		[],
		() => []
	)

	const writer = g.principal(
		"writer",
		Laws,
		[],
		[],
		[seed, addLift, addHoldAndLift],
		[],
		[],
		[
			g.policy(Item, g.allTuples),
			g.policy(Other, g.allTuples),
			g.policy(Hold, g.allTuples),
			g.policy(Lift, g.allTuples),
			g.policy(Target, g.allTuples),
			g.policy(Required, g.allTuples)
		],
		[],
		[]
	)
	const app = g.loginRole("app", Laws, [writer], 4, 10_000)

	const module = `${root}.schema.ts`
	const described = descOf(repoRoot, [
		{ module, export: "Base", value: Base },
		...(form === "inline" ? [{ module, export: "middle", value: middleQuery }] : []),
		{ module, export: root, value: Laws },
		{ module, export: "seed", value: seed },
		{ module, export: "addLift", value: addLift },
		{ module, export: "addHoldAndLift", value: addHoldAndLift },
		{ module, export: "writer", value: writer },
		{ module, export: "app", value: app }
	])
	assert.ok(described.kind === "described", `${root} describes cleanly`)
	const [input] = described.inputs
	const written = encodeInput(defined(input, "one installation"))
	return written.kind === "text" ? written.text : assert.fail(written.refusal.message)
}

/** The module `./<root>.schema.g.js` imported, each named program's statement text printed as one JSON line. */
const statementsPrinter = (root: string): string =>
	Arr.join(
		[
			`import * as m from "./${root}.schema.g.js"`,
			`console.log(JSON.stringify(Object.fromEntries(process.argv.slice(1).map((n) => [n, m[n].calls.writer.statement.text]))))`
		],
		"\n"
	)

/**
 * Both installations in one database with `pg_plan_advice` enabled, and `public.nested_program` recording each
 * program's write function and confirming zero `SEQ_SCAN(` in its source.
 */
const nestedTemplate = Template.database({
	declaredIn: import.meta,
	name: "derived-law-nested-antijoin",
	content:
		"NestedNamed and NestedInline installed with pg_plan_advice on: two-antijoin derived laws across named and inline forms",
	from: Template.cluster,
	budget: templateBudgetMillis,
	build: (target: TemplateDatabase) =>
		Effect.gen(function* () {
			const fs = yield* FileSystem.FileSystem
			const { dir, descs } = yield* projectOf(
				repoRoot,
				Arr.map(forms, (form) => [rootOf(form), nestedInput(form)] as const)
			)
			const configPath = `${dir}/grizzle.config.ts`
			const configText = yield* fs.readFileString(configPath)
			yield* fs.writeFileString(
				configPath,
				Str.replace('planAdvice: "off"', 'planAdvice: "on"')(configText)
			)
			for (const argv of [
				["migrate", "new", "grizzle.config.ts", "init"],
				["generate", "grizzle.config.ts"]
			]) {
				const ran = yield* grizzleDescribed(repoRoot, dir, descs, argv, target.member, target.name)
				assert.equal(ran.status, 0, `grizzle ${Arr.join(argv, " ")}: ${Arr.join(ran.lines, "; ")}`)
			}
			const admin = yield* client(target.member, target.name)
			yield* query(
				admin,
				`ALTER DATABASE "${target.name}" SET session_preload_libraries = 'pg_plan_advice'`
			)
			const explainConn = yield* client(target.member, target.name)
			yield* query(
				admin,
				"CREATE TABLE public.nested_program (root text NOT NULL, program text NOT NULL, fn text NOT NULL, PRIMARY KEY (root, program))"
			)
			for (const form of forms) {
				const root = rootOf(form)
				const initDir = `${dir}/migrations/${root}/1_init`
				const files = Arr.sort(
					Arr.filter(yield* fs.readDirectory(initDir), (name) => SQL_FILE.test(name)),
					Order.String
				)
				for (const file of files) {
					const sql = yield* fs.readFileString(`${initDir}/${file}`)
					yield* Effect.promise(() => admin.query(installable(sql)))
				}
				const printed = yield* node(
					dir,
					statementsPrinter(root),
					programs,
					target.member,
					target.name,
					asSuperuser
				)
				assert.equal(
					printed.status,
					0,
					`importing ${root}'s generated module: ${Arr.join(printed.lines, "; ")}`
				)
				const statements = printedJson(printed)
				for (const program of programs) {
					const text = memberAt(statements, program).pipe(
						Option.filter((v): v is string => typeof v === "string"),
						Option.getOrElse(() => assert.fail(`${root}'s ${program} has no statement text`))
					)
					const fn = defined(
						WRITE_FUNCTION.exec(text)?.[1],
						`${root}'s ${program} calls a write function: ${text}`
					)
					const prosrcRows = yield* query(
						admin,
						`SELECT prosrc FROM pg_catalog.pg_proc WHERE oid = '${fn}'::pg_catalog.regproc`
					)
					const prosrc = defined(Arr.head(prosrcRows).pipe(Option.getOrUndefined), fn)
					assert.ok(
						!Str.includes("SEQ_SCAN(")(prosrc),
						`${root}.${program} advises no SEQ_SCAN:\n${prosrc}`
					)
					const helpers = Arr.dedupe(
						Arr.map(Arr.fromIterable(Str.matchAll(PROBE_HELPER)(prosrc)), (m) =>
							defined(m[1], "probe helper name")
						)
					)
					if (program === "addLift" || program === "addHoldAndLift") {
						assert.ok(
							Arr.isReadonlyArrayNonEmpty(helpers),
							`${root}.${program} calls commit-time probe helpers:\n${prosrc}`
						)
					}
					for (const helper of helpers) {
						const helperRows = yield* query(
							admin,
							`SELECT p.prosrc, pg_catalog.format_type(p.proargtypes[0], NULL) FROM pg_catalog.pg_proc AS p WHERE p.oid = '${helper}'::pg_catalog.regproc`
						)
						const [helperSrc, argType = ""] = Str.split(
							defined(Arr.head(helperRows).pipe(Option.getOrUndefined), helper),
							"|"
						)
						assert.ok(
							!Str.includes("SEQ_SCAN(")(helperSrc),
							`${root}.${program} probe helper ${helper} advises no SEQ_SCAN:\n${helperSrc}`
						)
						assert.ok(
							Str.includes("INDEX_SCAN(")(helperSrc) || Str.includes("INDEX_ONLY_SCAN(")(helperSrc),
							`${root}.${program} probe helper ${helper} advises index seeks:\n${helperSrc}`
						)
						if (
							(program !== "addLift" && program !== "addHoldAndLift") ||
							SELF_CONTRADICTION.test(helperSrc)
						) {
							continue
						}
						const advice = defined(
							HELPER_ADVICE.exec(helperSrc)?.[1],
							`${helper} sets pg_plan_advice`
						)
						const rawStmt = defined(
							HELPER_STMT.exec(helperSrc)?.[1],
							`${helper} has probe SELECT:\n${helperSrc}`
						)
						const probeSql = Str.replace(" INTO __keys ", " ")(rawStmt)
						yield* query(explainConn, "BEGIN")
						yield* Effect.promise(() =>
							explainConn.query("SELECT pg_catalog.set_config('pg_plan_advice.advice', $1, true)", [
								advice
							])
						)
						yield* query(explainConn, `PREPARE probe_plan(${argType}) AS ${probeSql}`)
						const planLines = yield* query(
							explainConn,
							"EXPLAIN (COSTS OFF, GENERIC_PLAN, PLAN_ADVICE) EXECUTE probe_plan(NULL)"
						)
						yield* query(explainConn, "DEALLOCATE probe_plan")
						yield* query(explainConn, "ROLLBACK")
						const planText = Arr.join(planLines, "\n")
						assert.ok(
							!Str.includes("Seq Scan")(planText),
							`${root}.${program} ${helper} PG19 plan must contain 0 Seq Scans:\n${planText}`
						)
						assert.ok(
							Str.includes("Index Scan")(planText) || Str.includes("Index Only Scan")(planText),
							`${root}.${program} ${helper} PG19 plan must use Index Scan / Index Only Scan:\n${planText}`
						)
						assert.ok(
							!Str.includes("matched, failed")(planText) && !Str.includes("not matched")(planText),
							`${root}.${program} ${helper} PG19 plan advice must match 100%:\n${planText}`
						)
					}
					yield* Effect.promise(() =>
						admin.query(
							"INSERT INTO public.nested_program (root, program, fn) VALUES ($1, $2, $3)",
							[root, program, fn]
						)
					)
				}
			}
		}).pipe(Effect.scoped, Effect.orDie)
})

/** A tuple of `Item`. */
interface Item {
	readonly k: number
	readonly want: number
}

/** A tuple of `Hold` or `Lift`. */
interface HoldKey {
	readonly k: number
	readonly c: number
}

/** What both installations hold, as the relational model keeps it. */
interface Store {
	readonly items: ReadonlyArray<Item>
	readonly others: ReadonlyArray<number>
	readonly holds: ReadonlyArray<HoldKey>
	readonly lifts: ReadonlyArray<HoldKey>
	readonly targets: ReadonlyArray<number>
	readonly requireds: ReadonlyArray<number>
}

const emptyStore: Store = {
	items: [],
	others: [],
	holds: [],
	lifts: [],
	targets: [],
	requireds: []
}

/** One call of a write program. */
type Op =
	| {
			readonly kind: "seed"
			readonly items: ReadonlyArray<Item>
			readonly others: ReadonlyArray<number>
			readonly holds: ReadonlyArray<HoldKey>
			readonly lifts: ReadonlyArray<HoldKey>
			readonly targets: ReadonlyArray<number>
			readonly requireds: ReadonlyArray<number>
	  }
	| { readonly kind: "addLift"; readonly lifts: ReadonlyArray<HoldKey> }
	| {
			readonly kind: "addHoldAndLift"
			readonly holds: ReadonlyArray<HoldKey>
			readonly lifts: ReadonlyArray<HoldKey>
	  }

const sameHoldKey = (a: HoldKey, b: HoldKey): boolean => a.k === b.k && a.c === b.c

const hasHoldKey = (xs: ReadonlyArray<HoldKey>, key: HoldKey): boolean =>
	Arr.some(xs, (x) => sameHoldKey(x, key))

const hasNum = (xs: ReadonlyArray<number>, n: number): boolean => Arr.some(xs, (x) => x === n)

const applied = (store: Store, op: Op): Store => {
	switch (op.kind) {
		case "seed":
			return {
				items: [...store.items, ...op.items],
				others: [...store.others, ...op.others],
				holds: [...store.holds, ...op.holds],
				lifts: [...store.lifts, ...op.lifts],
				targets: [...store.targets, ...op.targets],
				requireds: [...store.requireds, ...op.requireds]
			}
		case "addLift":
			return { ...store, lifts: [...store.lifts, ...op.lifts] }
		case "addHoldAndLift":
			return {
				...store,
				holds: [...store.holds, ...op.holds],
				lifts: [...store.lifts, ...op.lifts]
			}
	}
}

/** Independent relational evaluation of `Middle(k) = Hold(k, c) ▷ Lift(k, c)`. */
const middleOf = (store: Store): ReadonlyArray<number> =>
	Arr.dedupe(
		Arr.map(
			Arr.filter(store.holds, (h) => !hasHoldKey(store.lifts, h)),
			(h) => h.k
		)
	)

/** Independent relational evaluation of `Active(k, want) = Item(k, want) ▷ Middle(k)`. */
const activeOf = (store: Store): ReadonlyArray<Item> => {
	const mid = middleOf(store)
	return Arr.filter(store.items, (item) => !hasNum(mid, item.k))
}

/** Independent relational evaluation of `Standing(k, role)`. */
const standingOf = (store: Store): ReadonlyArray<{ readonly k: number; readonly role: number }> => {
	const mid = middleOf(store)
	return [
		...Arr.map(mid, (k) => ({ k, role: 0 })),
		...Arr.map(
			Arr.filter(store.items, (item) => !hasNum(mid, item.k)),
			(item) => ({ k: item.k, role: 1 })
		),
		...Arr.map(
			Arr.filter(store.others, (k) => !hasNum(mid, k)),
			(k) => ({ k, role: 2 })
		)
	]
}

/** A law broken by a store, with its violating key texts sorted. */
interface Broken {
	readonly law: Law
	readonly rows: ReadonlyArray<string>
}

const keyText = (k: number): string => `(${k})`

/** Every law broken by `store`, evaluated from first principles over the definitions. */
const brokenOf = (store: Store): ReadonlyArray<Broken> => {
	const active = activeOf(store)
	const activeKeys = Arr.map(active, (a) => a.k)
	const standing = standingOf(store)
	const dupStandingKeys = Arr.dedupe(
		Arr.map(
			Arr.filter(standing, (a) => Arr.some(standing, (b) => b.k === a.k && b.role !== a.role)),
			(a) => keyText(a.k)
		)
	)
	const laws: ReadonlyArray<Broken> = [
		{
			law: "ActiveInTarget",
			rows: Arr.map(
				Arr.filter(active, (a) => !hasNum(store.targets, a.k)),
				(a) => keyText(a.k)
			)
		},
		{
			law: "RequiredInActive",
			rows: Arr.map(
				Arr.filter(store.requireds, (k) => !hasNum(activeKeys, k)),
				keyText
			)
		},
		{
			law: "StandingKey",
			rows: dupStandingKeys
		},
		{
			law: "ActiveWantPos",
			rows: Arr.map(
				Arr.filter(active, (a) => a.want <= 0),
				(a) => keyText(a.k)
			)
		}
	]
	return Arr.filter(
		Arr.map(laws, (b): Broken => ({ law: b.law, rows: Arr.sort(b.rows, Order.String) })),
		(b) => Arr.isReadonlyArrayNonEmpty(b.rows)
	)
}

const after = (store: Store, op: Op): Store => {
	const left = applied(store, op)
	return Arr.isReadonlyArrayNonEmpty(brokenOf(left)) ? store : left
}

type Feature =
	| "lift gained row legal"
	| "lift gained row violates ActiveInTarget"
	| "lift gained row violates StandingKey"
	| "lift gained row violates ActiveWantPos"
	| "lift gained no row"
	| "lift with derived parent held"
	| "hold and lift together admitted"
	| "hold and lift together refused by RequiredInActive"
	| "hold and lift together refused by ActiveInTarget"

/** The semantic outcomes reached by running `op` on `store`, classified by the model alone. */
const reachedBy = (store: Store, op: Op): ReadonlyArray<Feature> => {
	const next = applied(store, op)
	const broken = brokenOf(next)
	const refused = Arr.isReadonlyArrayNonEmpty(broken)
	const beforeActive = Arr.map(activeOf(store), (a) => a.k)
	const afterActive = Arr.map(activeOf(next), (a) => a.k)
	const gainedActive = Arr.some(afterActive, (k) => !hasNum(beforeActive, k))
	const hasLaw = (law: Law): boolean => Arr.some(broken, (b) => b.law === law)
	switch (op.kind) {
		case "seed":
			return []
		case "addLift":
			return [
				...(!refused && gainedActive ? (["lift gained row legal"] as const) : []),
				...(!refused && !gainedActive ? (["lift gained no row"] as const) : []),
				...(!refused && Arr.isReadonlyArrayNonEmpty(store.requireds)
					? (["lift with derived parent held"] as const)
					: []),
				...(gainedActive && hasLaw("ActiveInTarget")
					? (["lift gained row violates ActiveInTarget"] as const)
					: []),
				...(hasLaw("StandingKey") ? (["lift gained row violates StandingKey"] as const) : []),
				...(gainedActive && hasLaw("ActiveWantPos")
					? (["lift gained row violates ActiveWantPos"] as const)
					: [])
			]
		case "addHoldAndLift":
			return [
				...(!refused ? (["hold and lift together admitted"] as const) : []),
				...(hasLaw("RequiredInActive")
					? (["hold and lift together refused by RequiredInActive"] as const)
					: []),
				...(gainedActive && hasLaw("ActiveInTarget")
					? (["hold and lift together refused by ActiveInTarget"] as const)
					: [])
			]
	}
}

const ks = [1, 2, 3, 4] as const
const cs = [1, 2] as const
const wants = [0, 1] as const

const allHoldKeys: ReadonlyArray<HoldKey> = Arr.flatMap(ks, (k) => Arr.map(cs, (c) => ({ k, c })))

const someOf = <A>(values: ReadonlyArray<A>): Gen<ReadonlyArray<A>> =>
	shuffled(values, { min: 1, max: Math.min(2, values.length) })

const subsetOf =
	<A>(values: ReadonlyArray<A>, max: number): Gen<ReadonlyArray<A>> =>
	(s) => {
		const count = s.draw(int(0, Math.min(max, values.length)))
		return count === 0 ? [] : s.draw(shuffled(values, { min: count, max: count }))
	}

/** A random lawful initial state (seed) plus follow-up `addLift` / `addHoldAndLift` batches. */
const opOf =
	(store: Store): Gen<Op> =>
	(s) => {
		const freeItems = Arr.filter(ks, (k) => !Arr.some(store.items, (i) => i.k === k))
		const freeOthers = Arr.filter(ks, (k) => !hasNum(store.others, k))
		const freeTargets = Arr.filter(ks, (k) => !hasNum(store.targets, k))
		const freeRequireds = Arr.filter(ks, (k) => !hasNum(store.requireds, k))
		const freeHolds = Arr.filter(allHoldKeys, (h) => !hasHoldKey(store.holds, h))
		const freeLifts = Arr.filter(allHoldKeys, (l) => !hasHoldKey(store.lifts, l))

		const seedGen: Gen<Op> = (d) => {
			const items = Arr.map(d.draw(subsetOf(freeItems, 2)), (k) => ({
				k,
				want: d.draw(element(wants))
			}))
			const others = d.draw(subsetOf(freeOthers, 2))
			const holds = d.draw(subsetOf(freeHolds, 3))
			const lifts = d.draw(subsetOf(freeLifts, 2))
			const targets = d.draw(subsetOf(freeTargets, 2))
			const candidateRequireds = Arr.filter(freeRequireds, (k) =>
				Arr.some([...store.items, ...items], (i) => i.k === k)
			)
			const requireds = d.draw(subsetOf(candidateRequireds, 1))
			return { kind: "seed", items, others, holds, lifts, targets, requireds }
		}

		const arms: ReadonlyArray<readonly [Weight, ReadonlyArray<unknown>, Gen<Op>]> = [
			[4, [...freeItems, ...freeHolds], seedGen],
			[6, freeLifts, (d) => ({ kind: "addLift", lifts: d.draw(someOf(freeLifts)) })],
			[
				4,
				Arr.isReadonlyArrayNonEmpty(freeHolds) && Arr.isReadonlyArrayNonEmpty(freeLifts)
					? freeLifts
					: [],
				(d) => ({
					kind: "addHoldAndLift",
					holds: d.draw(someOf(freeHolds)),
					lifts: d.draw(someOf(freeLifts))
				})
			]
		]
		const choices: ReadonlyArray<Weighted<Op>> = Arr.flatMap(arms, ([w, needed, gen]) =>
			Arr.isReadonlyArrayNonEmpty(needed) ? ([[w, gen]] as const) : []
		)
		return Arr.isReadonlyArrayNonEmpty(choices)
			? s.draw(weighted(choices))
			: { kind: "addLift", lifts: [] }
	}

const opsGen: Gen<ReadonlyArray<Op>> = (s) => {
	const length = s.draw(int(2, 6))
	const ops: Array<Op> = []
	let store = emptyStore
	for (let i = 0; i < length; i += 1) {
		const op = s.draw(opOf(store))
		ops.push(op)
		store = after(store, op)
	}
	return ops
}

const seedOp = (parts: Partial<Omit<Extract<Op, { readonly kind: "seed" }>, "kind">>): Op => ({
	kind: "seed",
	items: parts.items ?? [],
	others: parts.others ?? [],
	holds: parts.holds ?? [],
	lifts: parts.lifts ?? [],
	targets: parts.targets ?? [],
	requireds: parts.requireds ?? []
})

const aimedOps = aimed<ReadonlyArray<Op>, Feature>(opsGen, {
	"lift gained row legal": (s) => {
		const k = s.draw(element(ks))
		const c = s.draw(element(cs))
		return [
			seedOp({ items: [{ k, want: 1 }], holds: [{ k, c }], targets: [k] }),
			{ kind: "addLift", lifts: [{ k, c }] }
		]
	},
	"lift gained row violates ActiveInTarget": (s) => {
		const k = s.draw(element(ks))
		const c = s.draw(element(cs))
		return [
			seedOp({ items: [{ k, want: 1 }], holds: [{ k, c }] }),
			{ kind: "addLift", lifts: [{ k, c }] }
		]
	},
	"lift gained row violates StandingKey": (s) => {
		const k = s.draw(element(ks))
		const c = s.draw(element(cs))
		return [
			seedOp({ items: [{ k, want: 1 }], others: [k], holds: [{ k, c }], targets: [k] }),
			{ kind: "addLift", lifts: [{ k, c }] }
		]
	},
	"lift gained row violates ActiveWantPos": (s) => {
		const k = s.draw(element(ks))
		const c = s.draw(element(cs))
		return [
			seedOp({ items: [{ k, want: 0 }], holds: [{ k, c }], targets: [k] }),
			{ kind: "addLift", lifts: [{ k, c }] }
		]
	},
	"lift gained no row": (s) => {
		const k = s.draw(element(ks))
		return [
			seedOp({
				items: [{ k, want: 1 }],
				holds: [
					{ k, c: 1 },
					{ k, c: 2 }
				]
			}),
			{ kind: "addLift", lifts: [{ k, c: 1 }] }
		]
	},
	"lift with derived parent held": (s) => {
		const [k1, k2] = s.draw(shuffled(ks, { min: 2, max: 2 }))
		const a = defined(k1, "first key")
		const b = defined(k2, "second key")
		return [
			seedOp({
				items: [
					{ k: a, want: 1 },
					{ k: b, want: 1 }
				],
				holds: [{ k: b, c: 1 }],
				targets: [a, b],
				requireds: [a]
			}),
			{ kind: "addLift", lifts: [{ k: b, c: 1 }] }
		]
	},
	"hold and lift together admitted": (s) => {
		const [k1, k2] = s.draw(shuffled(ks, { min: 2, max: 2 }))
		const a = defined(k1, "first key")
		const b = defined(k2, "second key")
		return [
			seedOp({
				items: [
					{ k: a, want: 1 },
					{ k: b, want: 1 }
				],
				holds: [{ k: b, c: 1 }],
				targets: [a, b],
				requireds: [a]
			}),
			{
				kind: "addHoldAndLift",
				holds: [{ k: a, c: 1 }],
				lifts: [
					{ k: a, c: 1 },
					{ k: b, c: 1 }
				]
			}
		]
	},
	"hold and lift together refused by RequiredInActive": (s) => {
		const [k1, k2] = s.draw(shuffled(ks, { min: 2, max: 2 }))
		const a = defined(k1, "first key")
		const b = defined(k2, "second key")
		return [
			seedOp({
				items: [
					{ k: a, want: 1 },
					{ k: b, want: 1 }
				],
				holds: [{ k: b, c: 1 }],
				targets: [a, b],
				requireds: [a]
			}),
			{ kind: "addHoldAndLift", holds: [{ k: a, c: 1 }], lifts: [{ k: b, c: 1 }] }
		]
	},
	"hold and lift together refused by ActiveInTarget": (s) => {
		const [k1, k2] = s.draw(shuffled(ks, { min: 2, max: 2 }))
		const a = defined(k1, "first key")
		const b = defined(k2, "second key")
		return [
			seedOp({
				items: [
					{ k: a, want: 1 },
					{ k: b, want: 1 }
				],
				holds: [{ k: b, c: 1 }],
				targets: [a]
			}),
			{ kind: "addHoldAndLift", holds: [{ k: a, c: 1 }], lifts: [{ k: b, c: 1 }] }
		]
	}
})

/** One parameter of a write function: whose it is, and its ROW-ABI composite array type. */
interface Param {
	readonly root: string
	readonly program: string
	readonly fn: string
	readonly arrayType: string
	readonly elemType: string
	readonly attributes: ReadonlyArray<string>
	readonly ord: number
}

const paramsOf = (pg: Pg.Client) =>
	Effect.map(
		query(
			pg,
			`SELECT l.root, l.program, l.fn, pg_catalog.format_type(t.oid, NULL), pg_catalog.format_type(e.oid, NULL), (SELECT string_agg(a.attname, ',' ORDER BY a.attnum) FROM pg_catalog.pg_attribute AS a WHERE a.attrelid = e.typrelid AND a.attnum > 0 AND NOT a.attisdropped), u.ord FROM public.nested_program AS l JOIN pg_catalog.pg_proc AS p ON p.oid = l.fn::pg_catalog.regproc, LATERAL pg_catalog.unnest(p.proargtypes::oid[]) WITH ORDINALITY AS u(arg_oid, ord) JOIN pg_catalog.pg_type AS t ON t.oid = u.arg_oid JOIN pg_catalog.pg_type AS e ON e.oid = t.typelem ORDER BY l.root, l.program, u.ord`
		),
		(found) =>
			Arr.map(found, (row): Param => {
				const [
					root,
					program = "",
					fn = "",
					arrayType = "",
					elemType = "",
					attrs = "",
					ordText = "0"
				] = Str.split(row, "|")
				return {
					root,
					program,
					fn,
					arrayType,
					elemType,
					attributes: Str.split(attrs, ","),
					ord: Number(ordText)
				}
			})
	)

const int8 = (n: number): string => `${n}::int8`

const int4 = (n: number): string => `${n}::int4`

const kRow = (k: number): Readonly<Record<string, string>> => ({ k: int8(k) })

const holdRow = (h: HoldKey): Readonly<Record<string, string>> => ({
	k: int8(h.k),
	c: int8(h.c)
})

const rowsOf = (op: Op, paramIndex: number): ReadonlyArray<Readonly<Record<string, string>>> => {
	switch (op.kind) {
		case "seed":
			switch (paramIndex) {
				case 0:
					return Arr.map(op.holds, holdRow)
				case 1:
					return Arr.map(op.items, (item) => ({ k: int8(item.k), want: int4(item.want) }))
				case 2:
					return Arr.map(op.lifts, holdRow)
				case 3:
					return Arr.map(op.others, kRow)
				case 4:
					return Arr.map(op.requireds, kRow)
				default:
					return Arr.map(op.targets, kRow)
			}
		case "addLift":
			return Arr.map(op.lifts, holdRow)
		case "addHoldAndLift":
			return paramIndex === 0 ? Arr.map(op.holds, holdRow) : Arr.map(op.lifts, holdRow)
	}
}

const callOf = (params: ReadonlyArray<Param>, root: string, op: Op): string => {
	const mine = Arr.filter(params, (p) => p.root === root && p.program === op.kind)
	const fn = defined(Arr.head(mine).pipe(Option.getOrUndefined), `${root}'s ${op.kind}`).fn
	return `SELECT ${fn}(${Arr.join(
		Arr.map(mine, (p, idx) => rowArraySql(p, rowsOf(op, idx))),
		", "
	)})`
}

type Verdict =
	| { readonly kind: "admitted" }
	| {
			readonly kind: "refused"
			readonly sqlstate: string
			readonly constraint: string
			readonly rows: ReadonlyArray<string>
	  }

const verdictOf = (pg: Pg.Client, role: string, call: string) =>
	Effect.gen(function* () {
		yield* begin(pg, role)
		yield* query(pg, "SET LOCAL pg_plan_advice.feedback_warnings = on")
		const refusal = yield* Effect.promise(() =>
			pg.query(call).then(
				() => Option.none<{ sqlstate: string; constraint: string; detail: string }>(),
				(e: unknown) =>
					e instanceof Pg.DatabaseError
						? Option.some({
								sqlstate: String(e.code),
								constraint: e.constraint ?? "",
								detail: e.detail ?? ""
							})
						: Option.some({ sqlstate: "no server error", constraint: "", detail: String(e) })
			)
		)
		if (Option.isNone(refusal)) {
			yield* query(pg, "COMMIT")
			const admitted: Verdict = { kind: "admitted" }
			return admitted
		}
		yield* query(pg, "ROLLBACK")
		const { sqlstate, constraint, detail } = refusal.value
		const reported =
			sqlstate === "23514" || sqlstate === "23505"
				? yield* Effect.promise(() =>
						pg.query({
							text: "SELECT u FROM pg_catalog.unnest($1::text[]) AS u",
							values: [detail],
							rowMode: "array"
						})
					)
				: { rows: [[detail]] }
		const refused: Verdict = {
			kind: "refused",
			sqlstate,
			constraint,
			rows: Arr.sort(
				Arr.map(reported.rows, (row: ReadonlyArray<unknown>) =>
					Arr.join(Arr.map(row, String), "|")
				),
				Order.String
			)
		}
		return refused
	})

/** Verifies `verdict` against the relational model's `broken` laws: admitted iff none broken; refused with 23514, a broken law's name, and a non-empty subset of its violating rows. */
const assertMatchesModel = (
	verdict: Verdict,
	broken: ReadonlyArray<Broken>,
	context: string
): void => {
	if (!Arr.isReadonlyArrayNonEmpty(broken)) {
		assert.deepEqual(verdict, { kind: "admitted" }, `${context}: expected admitted`)
		return
	}
	assert.equal(verdict.kind, "refused", `${context}: expected refused`)
	if (verdict.kind !== "refused") {
		return
	}
	assert.equal(verdict.sqlstate, "23514", `${context}: expected SQLSTATE 23514`)
	const law = defined(
		Arr.findFirst(broken, (b) => constraintOf(b.law) === verdict.constraint).pipe(
			Option.getOrUndefined
		),
		`${context}: a law the write breaks (${Arr.join(
			Arr.map(broken, (b) => constraintOf(b.law)),
			", "
		)}), not ${verdict.constraint}`
	)
	assert.ok(
		Arr.isReadonlyArrayNonEmpty(verdict.rows),
		`${context}: refused ${verdict.constraint} reports at least one violating row`
	)
	for (const row of verdict.rows) {
		assert.ok(
			Arr.contains(law.rows, row),
			`${context}: reported violating row ${row} is among ${verdict.constraint}'s true violations (${Arr.join(law.rows, ", ")})`
		)
	}
}

const tablesOf = (
	store: Store
): ReadonlyArray<readonly [string, string, ReadonlyArray<string>]> => [
	["Item", "k, want", Arr.map(store.items, (i) => `${i.k}|${i.want}`)],
	["Other", "k", Arr.map(store.others, String)],
	["Hold", "k, c", Arr.map(store.holds, (h) => `${h.k}|${h.c}`)],
	["Lift", "k, c", Arr.map(store.lifts, (l) => `${l.k}|${l.c}`)],
	["Target", "k", Arr.map(store.targets, String)],
	["Required", "k", Arr.map(store.requireds, String)]
]

/**
 * Both named and inline two-antijoin derived laws answer every write batch over `A`, `B`, `T` alike and as the
 * relational model does, and PostgreSQL warns of no unenforced `pg_plan_advice` advice in any call, the constant
 * self-pair probes of the derived key aside (`SELF_PAIR_WARNING`).
 */
export const nestedAntijoinLawsAgreeWithRelationalModel = property.explore(aimedOps, {
	needs: { db: Database.fresh(nestedTemplate) },
	check:
		({ db }, c: Case<Feature>) =>
		(ops: ReadonlyArray<Op>) =>
			Effect.scoped(
				Effect.gen(function* () {
					const clone = yield* db
					const pg = yield* client(clone.member, clone.name)
					const warnings: Array<string> = []
					pg.on("notice", (notice) => {
						warnings.push(
							`${notice.message ?? ""}: ${notice.detail ?? ""} in ${notice.where ?? ""}`
						)
					})
					const params = yield* paramsOf(pg)
					const namedRole = yield* readRole(pg, rootOf("named"))
					const inlineRole = yield* readRole(pg, rootOf("inline"))
					let store = emptyStore
					for (const [index, op] of ops.entries()) {
						for (const feature of reachedBy(store, op)) {
							c.note(feature)
						}
						const broken = brokenOf(applied(store, op))
						const named = yield* verdictOf(pg, namedRole, callOf(params, rootOf("named"), op))
						const inline = yield* verdictOf(pg, inlineRole, callOf(params, rootOf("inline"), op))
						assert.deepEqual(
							named,
							inline,
							`call ${index} (${op.kind}): named and inline nested-antijoin installations agree`
						)
						assertMatchesModel(named, broken, `call ${index} (${op.kind})`)
						store = after(store, op)
					}
					assert.deepEqual(
						Arr.filter(warnings, (warning) => !SELF_PAIR_WARNING.test(warning)),
						[],
						"PostgreSQL enforces every advice of every probe the calls ran"
					)
					for (const form of forms) {
						const baseSchema = `${rootOf(form)}Base`
						for (const [table, columns, tuples] of tablesOf(store)) {
							assertThat(
								yield* query(pg, `SELECT ${columns} FROM "${baseSchema}"."${table}"`),
								multisetOf(tuples),
								`${baseSchema}.${table} holds the model's tuples`
							)
						}
					}
				})
			),
	oracle: {
		kind: "second-implementation",
		name: "relational model of A ▷ (B ▷ T) over the store, agreement between named and inline forms, and pg_plan_advice feedback"
	},
	kept: [],
	kills: []
})
