/**
 * A read ordered by a key it joins to a later relation takes its order from the outer index. A column a read reads at
 * a step PostgreSQL reads first and copies into a later step it reads per row behind a fence (an OFFSET 0 LATERAL) is
 * spelled by the first step's column wherever its type's equality is identity: a driven semi-join's left column paired
 * with a right-side key by the key set's (lower/shapes/semi-join drivenSemiJoin), and a region's variable by the first
 * step of its chain that binds its class (conservative/match-region RegionParts targetsIn). So the ORDER BY reads the
 * column the outer index scan delivers in order, never the fenced step's copy, whose equality PostgreSQL cannot see
 * through the OFFSET and so sorts rows the index already gave in order (qti-pie's pantry filesOf, ORDER BY the
 * lateral's copy of media.path). The bound: no Sort; the order is the outer index scan's.
 *
 * - **Property:** B(k, y, b) keyed (k, y), mutable in k, and A, x and y a text of up to eight code points, ordered by
 *   its collation (pg_c_utf8). Driven semi-joins: A(k, x)
 *   keyed (k, x), mutable in k, a read of one k's x matched in A and bound to B's y in place (`match(B, { k, y: x })`)
 *   or apart by an equality (`where(eq(y, x))`), delivering x alone or with B's b (filesOf's shape). A region's chain:
 *   A(x, a) keyed x, mutable in x, matched first, its x bound to B's y, the read of one k's x, a and b, whose chain
 *   reads B first, at k, then A per row. Served as a served Db of its world compiles it (test/support/advice.ts
 *   servedRead), each read states no order, so it is ordered by its key, x. In each pg_class state
 *   (test/pg/physical/serving.ts inEveryState), B filled with 2^14 rows over 64 k, 256 to a k, and A with each y's x,
 *   it plans the statement under the advice it carries (plannedScope).
 * - **Oracle:** PostgreSQL 19's plan of the served statement under its advice: the plan laws hold over it and it holds
 *   no Sort or Incremental Sort node.
 * - **Features:** a semi-join's x bound in place and apart, alone and beside a field of B; a region's chain.
 * - **Kills:** the semi-join's paired columns read from the fenced LATERAL again; the region's targets read at their
 *   placement's first binding again, the fenced step's: in each the ORDER BY reads the copy and PostgreSQL sorts.
 */

import { assert } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { element, finite, type Gen } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Formatter } from "effect"
import type { BenchSession } from "#bench/harness/session.ts"
import { quoteIdent } from "#compiler/core/text.ts"
import { Logic } from "#compiler/public/compute.ts"
import { int4 } from "#compiler/public/fields.ts"
import { param, query, v } from "#compiler/public/query.ts"
import { mutable, relation, schema, unit } from "#compiler/public/schema.ts"
import { str } from "#compiler/public/text.ts"
import { printObjectName } from "#compiler/sql/print.ts"
import { inEveryState } from "#test/pg/physical/serving.ts"
import {
	type LawNode,
	lawNodes,
	lawsOver,
	plannedScope,
	servedRead,
	type StateLoad
} from "#test/support/advice.ts"
import { ordinarySession } from "#test/support/ambient.ts"
import { type Installed, installGenerated } from "#test/support/install-migrate.ts"
import { Substrate, baseSubstrate } from "#test/support/substrate/substrate.ts"
import { fullWorld } from "#test/support/worlds.ts"

type JoinedKeyFeature =
	| "a semi-join's x bound in place"
	| "a semi-join's x bound apart by an equality"
	| "a semi-join's x alone"
	| "a semi-join's x beside a field of B"
	| "a region's chain"

/** How a read reads x: through a driven semi-join, bound in place or apart, delivering x alone or with b; or a chain. */
type Form =
	| {
			readonly kind: "semi-join"
			readonly bound: "in place" | "apart"
			readonly delivers: "x" | "x and b"
	  }
	| { readonly kind: "chain" }

/** A case: the read's form. */
interface JoinedKeyCase {
	readonly form: Form
}

const caseGen: Gen<JoinedKeyCase> = (source) => ({
	form: source.draw(
		element<Form>([
			{ kind: "semi-join", bound: "in place", delivers: "x" },
			{ kind: "semi-join", bound: "in place", delivers: "x and b" },
			{ kind: "semi-join", bound: "apart", delivers: "x" },
			{ kind: "semi-join", bound: "apart", delivers: "x and b" },
			{ kind: "chain" }
		])
	)
})

/** A text of one to eight code points. */
const Word = str.regex("^.{1,8}$", "su")

/** The schema of a driven semi-join's case under `name`, and its read of one k's x. */
const semiJoinOver = (form: Extract<Form, { kind: "semi-join" }>, name: string) => {
	const A = relation("A", { k: int4, x: Word }, ["k", "x"])
	const B = relation("B", { k: int4, y: Word, b: int4 }, ["k", "y"])
	const s = schema(name, [A, B], [unit("Ks", { k: int4 }, "keyed"), mutable(A), mutable(B)])
	const k = param("k", int4)
	const read =
		form.bound === "in place"
			? form.delivers === "x"
				? query(s).rule((r) => {
						const { x } = v(A, "a")
						return r.match(A, { k, x }).match(B, { k, y: x }).find({ x })
					})
				: query(s).rule((r) => {
						const { x } = v(A, "a")
						const { b } = v(B, "b")
						return r.match(A, { k, x }).match(B, { k, y: x, b }).find({ x, b })
					})
			: form.delivers === "x"
				? query(s).rule((r) => {
						const { x } = v(A, "a")
						const { y } = v(B, "b")
						return r.match(A, { k, x }).match(B, { k, y }).where(Logic.eq(y, x)).find({ x })
					})
				: query(s).rule((r) => {
						const { x } = v(A, "a")
						const { y, b } = v(B, "b")
						return r.match(A, { k, x }).match(B, { k, y, b }).where(Logic.eq(y, x)).find({ x, b })
					})
	return { schema: s, programs: { read } }
}

/**
 * The schema of a region's chain under `name`, and its read of one k's x, a and b: A matched
 * first, so its x is the placement's first binding, B's k fixed, so the chain reads B first.
 */
const chainOver = (name: string) => {
	const A = relation("A", { x: Word, a: int4 }, ["x"])
	const B = relation("B", { k: int4, y: Word, b: int4 }, ["k", "y"])
	const s = schema(
		name,
		[A, B],
		[unit("Ks", { k: int4 }, "keyed"), unit("Xs", { x: Word }, "keyed"), mutable(A), mutable(B)]
	)
	const read = query(s).rule((r) => {
		const { x, a } = v(A, "a")
		const { b } = v(B, "b")
		return r
			.match(A, { x, a })
			.match(B, { k: param("k", int4), y: x, b })
			.find({ x, a, b })
	})
	return { schema: s, programs: { read } }
}

/** The schema of a case under `name`. */
const schemaOf = (c: JoinedKeyCase) => (name: string) => {
	const form = c.form
	return form.kind === "chain" ? chainOver(name) : semiJoinOver(form, name)
}

/**
 * B filled with `rows` rows over the series `g` from 0: k = g / 256, y the text of g % 256, b g; and A with each
 * k's x, y's values (a semi-join's), or each x once (a chain's).
 */
const joinedLoad = (
	session: BenchSession,
	installed: Installed,
	c: JoinedKeyCase,
	rows: number
): StateLoad => {
	const a = printObjectName(installed.names.relation("A"))
	const b = printObjectName(installed.names.relation("B"))
	const column = (relation: string, f: string) => quoteIdent(installed.names.column(relation, f))
	const x = "'x' || pg_catalog.lpad((g % 256)::pg_catalog.text, 3, '0')"
	return {
		tables: [a, b],
		units: rows,
		load: (from, to) =>
			Effect.gen(function* () {
				const series = `FROM pg_catalog.generate_series(${from - 1}, ${to - 1}) AS g`
				yield* session.values(
					c.form.kind === "chain"
						? `INSERT INTO ${a} (${column("A", "x")}, ${column("A", "a")}) SELECT ${x}, g ${series} WHERE g < 256`
						: `INSERT INTO ${a} (${column("A", "k")}, ${column("A", "x")}) SELECT g / 256, ${x} ${series}`,
					[]
				)
				yield* session.values(
					`INSERT INTO ${b} (${column("B", "k")}, ${column("B", "y")}, ${column("B", "b")}) SELECT g / 256, ${x}, g ${series}`,
					[]
				)
			})
	}
}

/** A plan's nodes by their types, outermost first. */
const shownOf = (plan: LawNode): string =>
	Arr.join(
		Arr.map([...lawNodes(plan)], (n) => n.nodeType),
		" > "
	)

/** A read ordered by a key it joins to a later relation takes its order from the outer index: its plan sorts nothing. */
export const aReadOrderedByAKeyItJoinsToALaterRelationSortsNothing = property.exhaust(
	finite(caseGen),
	{
		needs: { substrate: Substrate.fresh(baseSubstrate) },
		situations: [
			"a semi-join's x bound in place",
			"a semi-join's x bound apart by an equality",
			"a semi-join's x alone",
			"a semi-join's x beside a field of B",
			"a region's chain"
		] satisfies ReadonlyArray<Reached<JoinedKeyFeature>>,
		check:
			({ substrate }, notes: Case<JoinedKeyFeature>) =>
			(c: JoinedKeyCase) =>
				Effect.provideServiceEffect(
					Effect.gen(function* () {
						const form = c.form
						if (form.kind === "chain") {
							notes.note("a region's chain")
						} else {
							notes.note(
								form.bound === "in place"
									? "a semi-join's x bound in place"
									: "a semi-join's x bound apart by an equality"
							)
							notes.note(
								form.delivers === "x"
									? "a semi-join's x alone"
									: "a semi-join's x beside a field of B"
							)
						}
						const generated = yield* installGenerated(
							(name: string) => {
								const built = schemaOf(c)(name)
								return {
									schema: built.schema,
									logins: [fullWorld(built.schema, built.programs, []).server]
								}
							},
							{ label: "joined_key_order", ambient: ordinarySession }
						)
						const installed = generated.installed
						const built = schemaOf(c)(installed.declared)
						const read = yield* servedRead(
							installed,
							fullWorld(built.schema, built.programs, []).server.roles.app,
							built.programs.read,
							"the read of one k's x"
						)
						const problems = yield* inEveryState(
							(session) => joinedLoad(session, installed, c, 16384),
							(session) =>
								Effect.gen(function* () {
									const planned = yield* plannedScope(session, read.scope)
									const found = [...lawsOver(read.scope, planned)]
									for (const { plan } of planned.statements) {
										if (
											Arr.some(
												[...lawNodes(plan.root)],
												(n) => n.nodeType === "Sort" || n.nodeType === "Incremental Sort"
											)
										) {
											found.push(
												`the read sorts rows the outer index orders: ${shownOf(plan.root)}`
											)
										}
									}
									return found
								})
						)
						assert.deepEqual(
							problems,
							[],
							"the read of one k's x takes its order from the outer index"
						)
					}).pipe(Effect.scoped),
					Substrate,
					Effect.map(substrate, (taken) => taken.substrate)
				),
		oracle: {
			kind: "postgresql",
			name: "PostgreSQL 19's plan of the served statement under the advice it carries, in every pg_class state: the plan laws, and no Sort or Incremental Sort"
		},
		box: "each form of the read, a driven semi-join's binding and delivery or a region's chain",
		show: Formatter.format,
		kept: [],
		kills: [
			{
				file: "packages/engine/src/lower/shapes/semi-join/index.ts",
				original: "headingTargets(node.heading, new Map([...read.map, ...driving]))",
				replacement: "headingTargets(node.heading, read.map)",
				why: "The semi-join's paired columns read from the fenced LATERAL again: the ORDER BY reads its copy of x, whose equality to A's x PostgreSQL cannot see through the OFFSET, so it sorts the rows A's index scan delivers in order."
			},
			{
				file: "packages/engine/src/lower/shapes/region/index.ts",
				original: "\t\tconst targets = parts.targetsIn(chained.map((c) => c.part.alias))\n",
				replacement: "\t\tconst targets = parts.targets\n",
				why: "The region's targets read at the placement's first binding again, A's x behind the chain's fence: the ORDER BY reads it, and PostgreSQL sorts the rows B's index scan delivers in order."
			}
		]
	}
)
