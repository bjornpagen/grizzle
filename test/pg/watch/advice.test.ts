/**
 * A watched relation's writes plan as their advice says, on stock PostgreSQL 19 under pg_plan_advice: two installations
 * of the TypeScript API, each a relation Items(k key, x) written by an insert (add), a keyed update (bump) and a keyed
 * delete (drop), whose keyed changes are statements of fences (their q_s and q_t), one of them watched by x (so every
 * write of its Items appends in the CTE its statement becomes) and one not, drafted, generated and migrated together by
 * the built engine under planAdvice "on", each write called as its principal's read role with
 * pg_plan_advice.feedback_warnings on:
 *
<<<<<<< 537d4cc755565a5df2e40be62878332ab78a4c3c
 * - every advice item each write's statements carry is fully matched, watched and unwatched alike (no feedback
 *   warning), the watched write's under the CTE its statement became (`@q__n`);
=======
 * - the appends cost the advice nothing: each watched write's advice items that are not fully matched are exactly its
 *   unwatched twin's, an item under the CTE its write became (`@q__n`) standing for the same item outermost, and the
 *   watched insert's advice stands under that CTE (its twin's outermost). On PostgreSQL 19 under the planner as it is,
 *   both twins' write functions leave items unmatched (the insert's NO_GATHER of its source, the keyed changes' join
 *   and index-scan items under q_t, reported to the planner's lane): this holds the appends to adding none, and is
 *   tightened to none at all when the planner's write advice matches;
>>>>>>> 58730ba2ab61ee1553d9feacaf814429e94ea39c
 * - each watched write appends its changed routes once, under its own transaction: add (1, 10), (2, 20) appends 10 and
 *   20, bump of 1 to 30 its old 10 and its new 30, drop of 2 its 20.
 *
 * Oracle: pg_plan_advice's own feedback (PostgreSQL 19.0 contrib/pg_plan_advice pgpa_planner_feedback_warning: one
 * detail line for every item not fully matched), the unwatched twin as the baseline, and Watch.Append's header.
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
	name: "watch-advice",
	content: "an empty database",
	from: Template.cluster,
	budget: templateBudgetMillis,
	build: () => Effect.void
})

/** An installation `root`: Items keyed by k under its lock group, its three writes, and, `watched`, a watch by x. */
const inputOf = (checkoutRoot: string, root: string, watched: boolean): string => {
	const Keys = g.lockGroup("Keys", { k: g.int8 }, g.anyFirstInsert, g.keyed, g.kept)
	const Items = g.mutable(Keys, "Items", { k: g.int8, x: g.int8 }, (t) => [t.k])
	const layer = g.schema(root, [Items], [Keys])
	const writes = (name: string, change: "insert" | "update") =>
		g.updateProgram(
			name,
			layer,
			g.call,
			g
				.transition(layer)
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
		layer,
		g.call,
		g
			.transition(layer)
			.params({ keys: g.keysOf(Items) })
			.changes((u, p) => [u.delete(Items, p.keys)]),
		[],
		[],
		() => []
	)
	const byX = g
		.query("byX", layer)
		.params({ x: g.int8 })
		.rule((r, p) => {
			const { i } = r.vars({ i: Items })
			return r.atom(Items, { k: i.k, x: i.x }).select(g.eq(i.x, p.x)).project({ k: i.k })
		})
	const user = g.principal(
		"user",
		layer,
		[],
		[byX],
		[add, bump, drop],
		[],
		[],
		[g.policy(Items, g.allTuples)],
		[],
		[]
	)
	const app = g.loginRole("app", layer, [user], 4, 1_000)
	const module = `${root}.schema.ts`
	const described = descOf(checkoutRoot, [
		{ module, export: root, value: layer },
		{ module, export: "Keys", value: Keys },
		{ module, export: "add", value: add },
		{ module, export: "bump", value: bump },
		{ module, export: "drop", value: drop },
		{ module, export: "byX", value: byX },
		...(watched ? [{ module, export: "byXWatch", value: g.watch("byXWatch", byX, 1000) }] : []),
		{ module, export: "user", value: user },
		{ module, export: "app", value: app }
	])
	assert.ok(described.kind === "described", `${root} is described`)
	const [input] = described.inputs
	const written = encodeInput(defined(input, "one installation"))
	return written.kind === "text" ? written.text : assert.fail(written.refusal.message)
}

/** The write function of `root` whose source changes its Items by `verb`: its schema-qualified name. */
const writeOf = (admin: Pg.Client, root: string, verb: string) =>
	Effect.map(
		query(
			admin,
			`SELECT format('%I.%I', n.nspname, p.proname) FROM pg_catalog.pg_proc p JOIN pg_catalog.pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname = '__grizzle__${root}' AND p.proname LIKE 'w\\_\\_%' AND p.prosrc LIKE '%${verb} "${root}"."Items"%'`
		),
		(names) => {
			assert.equal(names.length, 1, `one write function of ${root} ${verb}s Items`)
			return defined(Arr.head(names).pipe(Option.getOrUndefined), verb)
		}
	)

/** The text of a function's source. */
const sourceOf = (admin: Pg.Client, fn: string) =>
	Effect.map(
		query(admin, `SELECT prosrc FROM pg_catalog.pg_proc WHERE oid = '${fn}'::regproc`),
		(rows) => defined(Arr.head(rows).pipe(Option.getOrUndefined), fn)
	)

/** A subplan suffix's digits dropped: `@q__12 ...` read as ` ...`. */
const withoutSubplans = (item: string): string => {
	const [first, ...rest] = Str.split(item, "@q__")
	return Arr.join(
		[
			first,
			...Arr.map(rest, (part) =>
				Arr.join(
					Arr.dropWhile(Str.split(part, ""), (c) => c >= "0" && c <= "9"),
					""
				)
			)
		],
		""
	)
}

const prefix = "advice "
const middle = ' feedback is "'

/**
 * Each advice item a feedback warning's detail names as not fully matched, with its feedback: an item under a subplan
 * as itself outermost, and `root`'s schema as any root's, so a watched write's items compare with its twin's.
 */
const unmatched = (details: ReadonlyArray<string>, root: string): ReadonlyArray<string> =>
	Arr.sort(
		Arr.flatMap(details, (d) =>
			Arr.flatMap(Str.split(d, "\n"), (line) =>
				Option.match(Str.indexOf(middle)(line), {
					onNone: () => [],
					onSome: (at) =>
						Str.startsWith(prefix)(line)
							? [
									Str.replaceAll(
										`"${root}".`,
										'"<root>".'
									)(withoutSubplans(Str.slice(prefix.length, at)(line))) +
										Str.slice(at + middle.length - 1)(line)
								]
							: []
				})
			)
		),
		Str.Order
	)

const verbs = [
	["add", "INSERT INTO", "ARRAY[1, 2]::int8[], ARRAY[10, 20]::int8[]"],
	["bump", "UPDATE", "ARRAY[1]::int8[], ARRAY[30]::int8[]"],
	["drop", "DELETE FROM", "ARRAY[2]::int8[]"]
] as const

const run = (checkoutRoot: string, member: PgMember, database: string) =>
	Effect.gen(function* () {
		const fs = yield* FileSystem.FileSystem
		const { dir, descs } = yield* projectOf(checkoutRoot, [
			["Watched", inputOf(checkoutRoot, "Watched", true)],
			["Plain", inputOf(checkoutRoot, "Plain", false)]
		])
		const config = `${dir}/grizzle.config.ts`
		const text = yield* fs.readFileString(config)
		yield* fs.writeFileString(config, Str.replace('planAdvice: "off"', 'planAdvice: "on"')(text))
		const admin = yield* client(member, database)
		yield* query(
			admin,
			`ALTER DATABASE "${database}" SET session_preload_libraries = 'pg_plan_advice'`
		)
		yield* installed(checkoutRoot, dir, descs, member, database)

		/** A call of `root`'s write `verb` in a transaction of its own, under feedback warnings: its id and its details. */
		const called = (root: string, verb: string, args: string) =>
			Effect.gen(function* () {
				const role = yield* readRole(admin, root)
				const fn = yield* writeOf(admin, root, verb)
				const session = yield* client(member, database)
				const details: Array<string> = []
				session.on("notice", (n) => {
					details.push(n.detail ?? "")
				})
				yield* begin(session, role)
				yield* query(session, "SET LOCAL pg_plan_advice.feedback_warnings = on")
				const [xact] = yield* query(session, "SELECT pg_catalog.pg_current_xact_id()::text")
				yield* query(session, `SELECT ${fn}(${args})`)
				yield* query(session, "COMMIT")
				return {
					xact: xact ?? "",
					unmatched: unmatched(details, root),
					source: yield* sourceOf(admin, fn)
				}
			})

		const xacts: Array<string> = []
		for (const [name, verb, args] of verbs) {
			const plain = yield* called("Plain", verb, args)
			const watched = yield* called("Watched", verb, args)
			assert.deepEqual(
<<<<<<< 537d4cc755565a5df2e40be62878332ab78a4c3c
				plain.unmatched,
				[],
				`${name}: every advice item of the unwatched write matched`
			)
			assert.deepEqual(
				watched.unmatched,
				[],
				`${name}: every advice item of the watched write matched`
			)
			assert.ok(
				Str.includes("@q__")(watched.source),
				`${name}: the watched write's advice stands under the CTEs its statement is`
=======
				watched.unmatched,
				plain.unmatched,
				`${name}: the appends add no advice item that is not matched, and leave every other matched as before`
			)
			assert.ok(
				Str.includes("@q__")(watched.source) &&
					!Str.includes("@q__")(plain.source) === (name === "add"),
				`${name}: its advice under the CTE its write became, where the watched write's change is a CTE of its own`
>>>>>>> 58730ba2ab61ee1553d9feacaf814429e94ea39c
			)
			xacts.push(watched.xact)
		}
		const [x1, x2, x3] = xacts
		assert.deepEqual(
			yield* query(
				admin,
				`SELECT __xact::text, x FROM "__grizzle__Watched"."ch__Watched__Items" ORDER BY __xact, x`
			),
			[`${x1 ?? ""}|10`, `${x1 ?? ""}|20`, `${x2 ?? ""}|10`, `${x2 ?? ""}|30`, `${x3 ?? ""}|20`],
			"each write appends its changed routes once under its own transaction: an update its old and its new"
		)
	})

/** A watched relation's writes against its unwatched twin, on stock PostgreSQL 19 under pg_plan_advice. */
export const aWatchedWritesAdviceMatchesItsTwins = property.exhaust(
	finite((source) => source.draw(element(["add, bump and drop, watched and not"] as const))),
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
						const dropBoth = Effect.andThen(
							dropRoles(clone.member, clone.name, "Watched"),
							dropRoles(clone.member, clone.name, "Plain")
						)
						yield* dropBoth
<<<<<<< 537d4cc755565a5df2e40be62878332ab78a4c3c
						yield* Effect.scoped(run(checkoutRoot, clone.member, clone.name)).pipe(
							Effect.ensuring(dropBoth)
						)
=======
						yield* run(checkoutRoot, clone.member, clone.name).pipe(Effect.ensuring(dropBoth))
>>>>>>> 58730ba2ab61ee1553d9feacaf814429e94ea39c
					})
				),
		oracle: {
			kind: "specification",
			name: "pg_plan_advice's feedback warnings, the unwatched twin, and Watch.Append's header"
		},
		box: "Items(k, x) written by an insert, a keyed update and a keyed delete, watched by x and not, under planAdvice on",
		kept: [],
		kills: []
	}
)
