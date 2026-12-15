/**
 * Every write plans as its advice says, on stock PostgreSQL 19 under pg_plan_advice: an installation of the TypeScript
 * API whose relation Items(k key, x) is written by an insert (add), a keyed update (bump) and a keyed delete (drop),
 * drafted, generated and migrated by the built engine under planAdvice "on" and called as its principal's read role
 * with pg_plan_advice.feedback_warnings on:
 *
 * - every advice item each write's statements carry is matched, none failed (no feedback warning): an insert's ordered
 *   source, a keyed change's key checks and a read the function wraps (`__c`, `__v`) state the plan names PostgreSQL
 *   plans them under, and no statement or PL/pgSQL expression after an advised statement is planned under its advice
 *   (each advice is cleared, by SET LOCAL, right after its statement: the insert's two advised statements show it),
 *   on a session's first call and on its next, which runs the generic plans the first cached;
 * - the keyed writes carry index-scan advice, so the check is not vacuous;
 * - the writes change Items as called: add (1, 10), (2, 20) twice, bump of 1 to 30 twice, drop of 2 leave (1, 30).
 *
 * Oracle: pg_plan_advice's own feedback (PostgreSQL 19.0 contrib/pg_plan_advice pgpa_planner_feedback_warning: a warning
 * for every item not fully matched).
 */

import * as g from "@bjornpagen/grizzle-schema"
import { descOf } from "@bjornpagen/grizzle-schema/desc-of"
import { encodeInput } from "@bjornpagen/grizzle-schema/wire"
import { assert, defined } from "@bjornpagen/testing/assert"
import { Checkout } from "@bjornpagen/testing/checkout"
import { element, finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Database, type PgMember, Template } from "@bjornpagen/testing/resources"
import { Array as Arr, Effect, FileSystem, Option, String as Str } from "effect"
import type * as Pg from "pg"
import {
	begin,
	client,
	dropRoles,
	installed,
	projectOf,
	query,
	readRole
} from "#test/pg/cli/cli.fixtures.ts"

/**
 * The CPU one template build of an empty database may take.
 *
 * @limitKind measured
 * @evidence the empty template of test/pg/cli/apply.test.ts, built under the same budget.
 * @scope one template build of an empty database on one member
 */
const templateBudgetMillis = 30_000

const empty = Template.database({
	declaredIn: import.meta,
	name: "write-advice",
	content: "an empty database",
	from: Template.cluster,
	budget: templateBudgetMillis,
	build: () => Effect.void
})

const root = "Advised"

/** The schema: Items keyed by k under its lock group, and its three writes. */
const advisedInput = (checkoutRoot: string): string => {
	const Keys = g.lockGroup("Keys", { k: g.int8 }, g.anyFirstInsert, g.keyed, g.kept)
	const Items = g.mutable(Keys, "Items", { k: g.int8, x: g.int8 }, (t) => [t.k])
	const Advised = g.schema(root, [Items], [Keys])
	const writes = (name: string, change: "insert" | "update") =>
		g.updateProgram(
			name,
			Advised,
			g.call,
			g
				.transition(Advised)
				.params({ items: g.tuplesOf(Items) })
				.changes((u, p) => [
					change === "insert" ? u.insert(Items, p.items) : u.update(Items, p.items)
				]),
			[],
			[],
			() => []
		)
	const add = writes("add", "insert")
	const bump = writes("bump", "update")
	const drop = g.updateProgram(
		"drop",
		Advised,
		g.call,
		g
			.transition(Advised)
			.params({ keys: g.keysOf(Items) })
			.changes((u, p) => [u.delete(Items, p.keys)]),
		[],
		[],
		() => []
	)
	const user = g.principal(
		"user",
		Advised,
		[],
		[],
		[add, bump, drop],
		[],
		[],
		[g.policy(Items, g.allTuples)],
		[],
		[]
	)
	const app = g.loginRole("app", Advised, [user], 4, 1_000)
	const module = `${root}.schema.ts`
	const described = descOf(checkoutRoot, [
		{ module, export: root, value: Advised },
		{ module, export: "Keys", value: Keys },
		{ module, export: "add", value: add },
		{ module, export: "bump", value: bump },
		{ module, export: "drop", value: drop },
		{ module, export: "user", value: user },
		{ module, export: "app", value: app }
	])
	assert.ok(described.kind === "described", "the advised schema is described")
	const [input] = described.inputs
	const written = encodeInput(defined(input, "one installation"))
	return written.kind === "text" ? written.text : assert.fail(written.refusal.message)
}

/** The write function whose source changes Items by `verb`: its schema-qualified name. */
const writeOf = (admin: Pg.Client, verb: string) =>
	Effect.map(
		query(
			admin,
			`SELECT format('%I.%I', n.nspname, p.proname) FROM pg_catalog.pg_proc p JOIN pg_catalog.pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname = '__grizzle__${root}' AND p.proname LIKE 'w\\_\\_%' AND p.prosrc LIKE '%${verb} "${root}"."Items"%'`
		),
		(names) => {
			assert.equal(names.length, 1, `one write function ${verb}s Items`)
			return defined(Arr.head(names).pipe(Option.getOrUndefined), verb)
		}
	)

<<<<<<< 60de2421193d6abcb91077c81923bc8b88e699db
<<<<<<< 537d4cc755565a5df2e40be62878332ab78a4c3c
/** A function source's line that sets the advice in force, up to the advice's text, which ends the line in `';`. */
const adviceSet = "SET LOCAL pg_plan_advice.advice = E'"

=======
>>>>>>> 58730ba2ab61ee1553d9feacaf814429e94ea39c
=======
>>>>>>> da0fb6baac62ab82a6212d525dbbaa3b8d8d18d5
/** The text of a function's source. */
const sourceOf = (admin: Pg.Client, fn: string) =>
	Effect.map(
		query(admin, `SELECT prosrc FROM pg_catalog.pg_proc WHERE oid = '${fn}'::regproc`),
		(rows) => defined(Arr.head(rows).pipe(Option.getOrUndefined), fn)
	)

const run = (checkoutRoot: string, member: PgMember, database: string) =>
	Effect.gen(function* () {
		const fs = yield* FileSystem.FileSystem
		const { dir, descs } = yield* projectOf(checkoutRoot, [[root, advisedInput(checkoutRoot)]])
		const config = `${dir}/grizzle.config.ts`
		const text = yield* fs.readFileString(config)
		yield* fs.writeFileString(config, Str.replace('planAdvice: "off"', 'planAdvice: "on"')(text))
		const admin = yield* client(member, database)
		yield* query(
			admin,
			`ALTER DATABASE "${database}" SET session_preload_libraries = 'pg_plan_advice'`
		)
		yield* installed(checkoutRoot, dir, descs, member, database)
		const role = yield* readRole(admin, root)
		const add = yield* writeOf(admin, "INSERT INTO")
		const bump = yield* writeOf(admin, "UPDATE")
		const drop = yield* writeOf(admin, "DELETE FROM")
		for (const keyed of [bump, drop]) {
			assert.ok(
				Str.includes("INDEX_SCAN(")(yield* sourceOf(admin, keyed)),
				`${keyed} plans its keyed change under index-scan advice`
			)
		}

<<<<<<< 60de2421193d6abcb91077c81923bc8b88e699db
<<<<<<< 537d4cc755565a5df2e40be62878332ab78a4c3c
		/**
		 * The insert's source, which states two advised statements (its insert and its key check): each one's advice is
		 * cleared right after it, before any other advice is set, so no advice is in force past its statement.
		 */
		const addSource = yield* sourceOf(admin, add)
		/** Each advice the source sets, in order, its text between the setting's quotes. */
		const settings = Arr.flatMap(Arr.map(Str.split(addSource, "\n"), Str.trim), (l) =>
			Str.startsWith(adviceSet)(l) && Str.endsWith("';")(l)
				? [Str.slice(adviceSet.length, l.length - 2)(l)]
				: []
		)
=======
=======
>>>>>>> da0fb6baac62ab82a6212d525dbbaa3b8d8d18d5
		// The insert states two advised statements (its insert and its key check): each one's advice is cleared right
		// after it, before any other advice is set, so no advice is in force past its statement.
		const addSource = yield* sourceOf(admin, add)
		const set = /^\s*SET LOCAL pg_plan_advice\.advice = E'(.*)';$/
		const settings = Arr.flatMap(Str.split(addSource, "\n"), (l) => {
			const m = set.exec(l)
			return m === null ? [] : [m[1] ?? ""]
		})
<<<<<<< 60de2421193d6abcb91077c81923bc8b88e699db
>>>>>>> 58730ba2ab61ee1553d9feacaf814429e94ea39c
=======
>>>>>>> da0fb6baac62ab82a6212d525dbbaa3b8d8d18d5
		assert.ok(
			Arr.filter(settings, (s) => s !== "").length >= 2,
			`${add} states two advised statements:\n${addSource}`
		)
		Arr.forEach(settings, (s, i) => {
			if (s !== "") {
				assert.equal(
					settings[i + 1],
					"",
					`${add}: the advice ${s} is cleared before any other is set`
				)
			}
		})

		/**
		 * Calls in one session, each in a transaction of its own under feedback warnings (the later ones run the generic
		 * plans the first cached, planned under the advice then in force), every warning raised refused with its source.
		 */
		const called = (fn: string, calls: ReadonlyArray<string>) =>
			Effect.gen(function* () {
				const session = yield* client(member, database)
				const warnings: Array<string> = []
				session.on("notice", (n) => {
					warnings.push(`${n.message ?? ""}: ${n.detail ?? ""}`)
				})
				for (const args of calls) {
					yield* begin(session, role)
					yield* query(session, "SET LOCAL pg_plan_advice.feedback_warnings = on")
					yield* query(session, `SELECT ${fn}(${args})`)
					yield* query(session, "COMMIT")
				}
				assert.deepEqual(
					warnings,
					[],
					`${fn}: every advice item matched; its source:\n${yield* sourceOf(admin, fn)}`
				)
			})

		const added = "ARRAY[1, 2]::int8[], ARRAY[10, 20]::int8[]"
		const bumped = "ARRAY[1]::int8[], ARRAY[30]::int8[]"
		yield* called(add, [added, added])
		yield* called(bump, [bumped, bumped])
		yield* called(drop, ["ARRAY[2]::int8[]"])
		assert.deepEqual(
			yield* query(admin, `SELECT k, x FROM "${root}"."Items" ORDER BY k`),
			["1|30"],
			"the writes change Items as called"
		)
	})

/** A relation's insert, keyed update and keyed delete on a fresh database of stock PostgreSQL 19, under pg_plan_advice. */
export const everyWriteAdviceItemMatches = property.exhaust(
	finite((source) => source.draw(element(["add, bump and drop of Items"] as const))),
	{
		needs: { db: Database.fresh(empty), checkout: Checkout.dir },
		situations: [],
		check:
			({ db, checkout }) =>
			() =>
				Effect.scoped(
					Effect.gen(function* () {
						const checkoutRoot = yield* checkout
						const clone = yield* db
						yield* dropRoles(clone.member, clone.name, root)
						yield* run(checkoutRoot, clone.member, clone.name).pipe(
							Effect.ensuring(dropRoles(clone.member, clone.name, root))
						)
					})
				),
		oracle: { kind: "specification", name: "pg_plan_advice's feedback warnings" },
		box: "Items(k, x), its insert, keyed update and keyed delete under planAdvice on",
		kept: [],
		kills: []
	}
)
