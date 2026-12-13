/**
 * The generic plans of a load file's statements as a session's first apply plans them (adapter/load/run.ts): on a
 * session of the test's own, the session tables its statements name made by the load file's own commands
 * (ServedLoadStatement `tables`), each once, empty and never analysed, as a load's session holds them when it plans its first statement, then
 * EXPLAIN (GENERIC_PLAN, FORMAT JSON) of each guard, its parameters bound NULL on the extended protocol (a generic plan
 * reads none of them), its json answer parsed by the driver,, stratum, refill and check, the cut and the truncate: each
 * statement's parameters left unbound, as a generic plan leaves them. A load whose installation pins no advice
 * (ServedLoad `advise` absent) plans them so; the caller asserts its law over each tree.
 */
import { defined } from "@bjornpagen/testing/assert"
import { Array as Arr, Effect, Option, String as Str } from "effect"
import type { ServedLoadForm, ServedLoadStatement } from "#compiler/plan/load.ts"
import { trusted } from "#compiler/core/trusted.ts"
import type { SqlError } from "#test/support/pg.ts"
import type { RawSession } from "#test/support/substrate/session.ts"

/** A node of EXPLAIN (FORMAT JSON)'s plan, the fields a law over it reads; PostgreSQL states the rest beside them. */
export interface PlanNode {
	readonly "Node Type": string
	readonly Strategy?: string
	readonly "Group Key"?: ReadonlyArray<string>
	readonly "Relation Name"?: string
	readonly "Schema"?: string
	readonly "Parent Relationship"?: string
	readonly "Subplan Name"?: string
	readonly Plans?: ReadonlyArray<PlanNode>
}

/** One statement of a load file and its generic plan. */
export interface LoadPlan {
	readonly text: string
	readonly plan: PlanNode
}

/** Every statement of `form` a load plans: its guards, strata, refills, checks, cut and truncate, in that order. */
const loadStatements = (form: ServedLoadForm): ReadonlyArray<ServedLoadStatement> => [
	...form.guards,
	...Arr.flatten(form.strata),
	...form.refills,
	...form.checks,
	...(form.cut.kind === "query" ? [form.cut] : []),
	form.truncate
]

/** The carrier settings (sql/naming.ts carrierPrefix) a statement reads, which an earlier statement of its flight sets. */
const carrierPattern = "grizzle.__carrier_"

/**
 * Each carrier setting `text` reads by name, `grizzle.__carrier_<k>_c<n>`: set, empty, in the transaction it is planned
 * in, as a flight sets it before the statement that reads it, so planning a read of it finds it.
 */
const carriersOf = (text: string): ReadonlyArray<string> =>
	Arr.map(Arr.drop(Str.split(text, carrierPattern), 1), (rest) => {
		const named = Arr.takeWhile(Arr.fromIterable(rest), nameCharacter)
		return `${carrierPattern}${Arr.join(named, "")}`
	})

/** A character of a carrier's name past its prefix: a lowercase letter, a digit or `_`. */
const nameCharacter = (ch: string): boolean => (ch >= "a" && ch <= "z") || (ch >= "0" && ch <= "9") || ch === "_"

/**
 * The commands of a session table's command text, one each: a stage's is one simple Query of its fence, its CREATE and
 * its GRANT, joined by `;\n` as sql/print.ts printStageCreate joins them, which this test's session, on the extended
 * protocol alone, sends one at a time, inside a transaction, as the fence's LOCK takes one.
 */
const commandsOf = (text: string): ReadonlyArray<string> => Str.split(text, ";\n")

/** The generic plan of every statement of `form`, on `session`, which makes the form's session tables first. */
export const loadPlans = (
	session: RawSession,
	form: ServedLoadForm
): Effect.Effect<ReadonlyArray<LoadPlan>, SqlError> =>
	Effect.gen(function* () {
		const statements = loadStatements(form)
		const made = new Set<string>()
		yield* session.begin
		for (const table of Arr.flatMap(statements, (statement) => statement.tables)) {
			if (!made.has(table[0])) {
				made.add(table[0])
				for (const command of Arr.flatMap(table, commandsOf)) {
					yield* session.query(command, [])
				}
			}
		}
		yield* Effect.orDie(session.commit)
		yield* session.begin
		for (const carrier of Arr.dedupe(Arr.flatMap(statements, (statement) => carriersOf(statement.text.sql)))) {
			yield* session.query("SELECT pg_catalog.set_config($1::text, '{}', true)", [carrier])
		}
		const plans = yield* Effect.forEach(statements, ({ text }) =>
			Effect.map(
				session.values(
					`EXPLAIN (GENERIC_PLAN, FORMAT JSON) ${text.sql}`,
					Array.from({ length: text.types.length }, () => null)
				),
				(rows): LoadPlan => {
					const [explained] = trusted<ReadonlyArray<{ readonly Plan: PlanNode }>>(rows[0]?.[0])
					return { text: text.sql, plan: defined(explained, "EXPLAIN (FORMAT JSON)'s one plan").Plan }
				}
			)
		)
		yield* session.rollback
		return plans
	})

/** Every relation a plan node's subtree scans. */
export const scannedOf = (node: PlanNode): ReadonlyArray<string> => [
	...(node["Relation Name"] === undefined ? [] : [node["Relation Name"]]),
	...Arr.flatMap(node.Plans ?? [], scannedOf)
]

/** A session table of a load: its stages and added tables, each `grizzle_` in the session's temporary schema. */
export const sessional = (relation: string): boolean => Str.startsWith("grizzle_")(relation)

/** Every node of a plan, itself first. */
export const nodesOf = (node: PlanNode): ReadonlyArray<PlanNode> => [node, ...Arr.flatMap(node.Plans ?? [], nodesOf)]

/**
 * Whether a plan node yields at most one row whatever its inputs hold: an Aggregate of the Plain strategy with no
 * group key, which answers one row over any input, or a Result with no input, one row of constants. The outer side of
 * a Nested Loop that is one runs its inner side once.
 */
export const atMostOneRow = (node: PlanNode): boolean =>
	(node["Node Type"] === "Aggregate" && node.Strategy === "Plain" && node["Group Key"] === undefined) ||
	(node["Node Type"] === "Result" && (node.Plans ?? []).length === 0)

/**
 * Every Nested Loop of a plan that reads a session table once a row of its outer side: its inner side scans a session
 * table (`sessional`), and its outer side is no node of at most one row (`atMostOneRow`), so the inner side runs once
 * for each of its rows, a read of the session table whose cost grows with both. Each is named by its two sides' scans.
 */
export const perRowSessionReadsOf = (node: PlanNode): ReadonlyArray<string> => {
	const outer = Arr.findFirst(node.Plans ?? [], (side) => side["Parent Relationship"] === "Outer")
	const inner = Arr.findFirst(node.Plans ?? [], (side) => side["Parent Relationship"] === "Inner")
	const here =
		node["Node Type"] === "Nested Loop" &&
		Option.isSome(outer) &&
		Option.isSome(inner) &&
		!atMostOneRow(outer.value) &&
		Arr.some(scannedOf(inner.value), sessional)
			? [`${Arr.join(scannedOf(outer.value), "+")} x ${Arr.join(scannedOf(inner.value), "+")}`]
			: []
	return [...here, ...Arr.flatMap(node.Plans ?? [], perRowSessionReadsOf)]
}
