/**
 * A write's statements read their stages as PostgreSQL 19 plans them when every relation input is copied into its
 * session's stage (write/program/stages.ts): each stage a scan of its rows that drives its statement, read once, never
 * the inner side of a nested loop or a rescanned node above it, no index on it, and every stored relation the statement
 * reads probed through its index, at every size a stage holds from none to the widest call's.
 *
 * The write is Timeback's metadata write (staged-plans.fixtures.ts), its Change seeded and analyzed. Each case creates
 * the write's stages as a session makes them (each by its own creation text, never analyzed, as a session's stage
 * stands) and reads the write's staged form (test/support/advice.ts servedWrite, `staged`) at each of
 * `stageSizes`, in increasing or in decreasing order, then rolls back:
 *
 * - **Carried advice:** at each size the plan laws hold over the staged form (advice.ts lawsHold, Laws 1 to 3).
 * - **No advice** (planAdvice "absent", PlanetScale's, no advice in force), as an application's session runs it: logged
 *   in as the served login, no superuser, its stages made by it and granted to PUBLIC, the role it enters planning, generic as its
 *   login's plan_cache_mode states. Every statement is prepared at the order's first size, its generic plan fixed
 *   there, and the plan it then holds read at every size after (EXPLAIN EXECUTE), as a session's later calls reuse it,
 *   the login refilling the stages it owns between sizes and the entered role, granted INSERT and SELECT alone, planning:
 *   each stage a Seq Scan under no nested loop's inner side and no SubPlan; and, at every size up to `smallItems`, no
 *   stored relation scanned whole and every index scan of one with an index condition.
 *
 * Oracle: PostgreSQL's planner. Box: stages of 0, 1, 100, 20,000 and `mostItems` rows, in either order, under the
 * flight's advice or none.
 */

import { assert } from "@bjornpagen/testing/assert"
import { finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, String as Str } from "effect"
import { isRecord } from "#compiler/core/record.ts"
import { quoteIdent } from "#compiler/core/text.ts"
import { trustedJson } from "#compiler/core/trusted.ts"
import type { FlightStage } from "#compiler/runtime/write/flight.ts"
import {
	mostItems,
	type StagedCase,
	programsOf,
	stagedCaseGen,
	stagedTemplate,
	worldOf
} from "#test/pg/write/staged-plans/staged-plans.fixtures.ts"
import {
	heldTransaction,
	type HeldTransaction,
	lawsHold,
	servedWrite
} from "#test/support/advice.ts"
import { bounded } from "#test/support/deadline.ts"
import { member, withServedDb } from "#test/support/served-db.ts"
import type { RawSession } from "#test/support/substrate/session.ts"
import { ownerSession, roleSession, Substrate } from "#test/support/substrate/substrate.ts"

/** The sizes every stage is read at: none, one, a few, a size Bind carries, the widest call's. */
const stageSizes = [0, 1, 100, 20_000, mostItems] as const

/** The widest stage a small write reads, every stored relation of which it reads by probes. */
const smallItems = 20_000

/** A node of EXPLAIN (FORMAT JSON)'s plan: its fields by name. */
type JsonNode = Readonly<Record<string, unknown>>

/** A text field of a plan node, or none. */
const textOf = (n: JsonNode, field: string): string => {
	const value = n[field]
	return typeof value === "string" ? value : ""
}

/** A plan node's children. */
const childrenOf = (n: JsonNode): ReadonlyArray<JsonNode> => {
	const plans = n["Plans"]
	return Arr.isArray(plans)
		? Arr.filter(plans, (p): p is JsonNode => typeof p === "object" && p !== null)
		: []
}

/**
 * What a plan of no advice shows wrong with how it reads its stages and its stored relations (see the header), each
 * node read with whether a node above it is rescanned: the inner side of a nested loop, or a SubPlan.
 */
const shapeProblems = (label: string, size: number, root: JsonNode): ReadonlyArray<string> => {
	const problems: Array<string> = []
	const walk = (n: JsonNode, rescanned: boolean): void => {
		const relation = textOf(n, "Relation Name")
		const node = textOf(n, "Node Type")
		if (Str.startsWith("grizzle_s_")(relation)) {
			if (node !== "Seq Scan") {
				problems.push(`${label}: the stage ${relation} read by ${node}`)
			}
			if (rescanned) {
				problems.push(`${label}: the stage ${relation} read under a rescanned node`)
			}
		} else if (relation !== "" && size <= smallItems) {
			if (node === "Seq Scan") {
				problems.push(`${label}: the stored ${relation} scanned whole`)
			}
			if ((node === "Index Scan" || node === "Index Only Scan") && textOf(n, "Index Cond") === "") {
				problems.push(`${label}: the stored ${relation} read by ${node} with no index condition`)
			}
		}
		for (const child of childrenOf(n)) {
			const relationship = textOf(child, "Parent Relationship")
			walk(
				child,
				rescanned ||
					relationship === "SubPlan" ||
					(node === "Nested Loop" && relationship === "Inner")
			)
		}
	}
	walk(root, false)
	return problems
}

/** The plan EXPLAIN (FORMAT JSON) answers in its one cell. */
const planOf = (rows: ReadonlyArray<ReadonlyArray<unknown>>): JsonNode => {
	const cell = rows[0]?.[0]
	const json: unknown = typeof cell === "string" ? trustedJson<unknown>(cell) : cell
	const [top] = Arr.isArray(json) ? json : []
	const plan = isRecord(top) ? top["Plan"] : undefined
	return isRecord(plan) ? plan : assert.fail("EXPLAIN answers one plan")
}

/** A stage's rows, `rows` of them, each column a value of its type's category, cast to the column's type. */
const fillOf = (
	stage: string,
	columns: ReadonlyArray<ReadonlyArray<unknown>>,
	rows: number
): string => {
	const values = Arr.map(columns, ([name, category, base]) =>
		name === "o"
			? "g"
			: name === "load_document"
				? "0"
				: base === "bytea"
					? "pg_catalog.sha256(pg_catalog.convert_to(g::text, 'UTF8'))"
					: category === "B"
						? "(g % 2 = 1)"
						: category === "N"
							? "g"
							: "g::text"
	)
	return `INSERT INTO pg_temp.${quoteIdent(stage)} SELECT ${Arr.join(values, ", ")} FROM pg_catalog.generate_series(1, ${String(rows)}) AS g`
}

/** Each stage's rows emptied and `rows` of them written again, its oid and its file kept, as a session's next call finds it. */
const refill = (
	session: HeldTransaction,
	stages: ReadonlyArray<{
		readonly name: string
		readonly columns: ReadonlyArray<ReadonlyArray<unknown>>
	}>,
	rows: number
) =>
	Effect.forEach(
		stages,
		(stage) =>
			Effect.andThen(
				session.values(`DELETE FROM pg_temp.${quoteIdent(stage.name)}`, []),
				session.values(fillOf(stage.name, stage.columns, rows), [])
			),
		{ discard: true }
	)

/**
 * The write's stages as a session makes them, outside any other transaction: each its stage's own creation (sql/emit.ts
 * stageTexts `create`: the ledger's fence, its table, INSERT and SELECT granted to PUBLIC), sent by the login, its
 * commands in turn in one transaction as the simple Query a session sends runs them (sql/print.ts printStageCreate
 * joins them by `;` and a line), since this test's sessions speak the extended protocol alone; its columns'
 * categories read back to fill it.
 */
const madeStages = (session: RawSession, stages: ReadonlyMap<string, FlightStage>) =>
	Effect.forEach([...stages], ([name, stage]) =>
		Effect.gen(function* () {
			yield* session.values("BEGIN", [])
			for (const command of Str.split(";\n")(stage.texts.create)) {
				yield* session.values(command, [])
			}
			yield* session.values("COMMIT", [])
			const columns = yield* session.values(
				`SELECT a.attname::text, b.typcategory::text, b.typname::text FROM pg_catalog.pg_attribute AS a JOIN pg_catalog.pg_type AS t ON t.oid = a.atttypid JOIN pg_catalog.pg_type AS b ON b.oid = CASE WHEN t.typtype = 'd' THEN t.typbasetype ELSE t.oid END WHERE a.attrelid = $1::text::pg_catalog.regclass AND a.attnum > 0 ORDER BY a.attnum`,
				[`pg_temp.${quoteIdent(name)}`]
			)
			return { name, columns }
		})
	)

/** Every stage of a write drives its statements, read once, and every stored read of a small write is a probe. */
export const aWritesStagesDriveItsStatementsReadOnceAndEveryStoredReadIsAProbe = property.exhaust(
	finite(stagedCaseGen),
	{
		box: "stages of 0, 1, 100, 20,000 and the widest call's rows, in either order, under the flight's advice or none",
		needs: Substrate.oneOf({ staged: stagedTemplate }, Substrate.fresh),
		situations: [],
		check: (templates) => (c: StagedCase) =>
			Effect.scoped(
				Effect.gen(function* () {
					const taken = yield* templates.staged
					yield* Effect.provideService(
						Effect.gen(function* () {
							const installed = taken.value.installed
							const world = worldOf(installed.declared)
							const role = world.server.roles.app
							const programs = programsOf(installed.declared)
							const { advice, nothingRecorded, stages } = yield* withServedDb(
								installed,
								role,
								{},
								({ loadWithTables }) =>
									Effect.map(loadWithTables(programs), (loaded) => {
										const edit = member(loaded.members, "edit")
										return edit.kind === "change" && edit.variants.kind === "change"
											? edit.variants.change.entry.program
											: assert.fail("edit loads as one change")
									})
							)
							const scope = yield* servedWrite(
								installed,
								role,
								programs.edit,
								"edit, staged",
								advice.staged,
								"staged"
							)
							assert.ok(stages.size > 0, "the write reads a stage")
							const sizes = c.order === "ascending" ? stageSizes : Arr.reverse(stageSizes)
							const { session } = yield* Substrate
							switch (c.advice) {
								case "carried": {
									const owner = yield* session({
										...ownerSession(),
										label: "staged plans, carried"
									})
									const made = yield* madeStages(owner, stages)
									return yield* heldTransaction(owner, (held) =>
										Effect.gen(function* () {
											for (const size of sizes) {
												yield* refill(held, made, size)
												if (nothingRecorded.kind === "set") {
													yield* held.values(nothingRecorded.text, [])
												}
												yield* lawsHold(held, {
													...scope,
													label: `${scope.label} at ${String(size)} rows`
												})
											}
										})
									)
								}
								case "absent": {
									const writer = installed.world(role.role)
									const login = yield* session({
										...roleSession(writer.login),
										label: "staged plans, absent"
									})
									const made = yield* madeStages(login, stages)
									return yield* heldTransaction(login, (held) =>
										Effect.gen(function* () {
											const [mode] = yield* held.values("SHOW plan_cache_mode", [])
											assert.ok(mode?.[0] === "force_generic_plan", "the login plans generic plans")
											yield* held.values(
												"SELECT pg_catalog.set_config('pg_plan_advice.advice', '', true)",
												[]
											)
											yield* held.values(`SET LOCAL ROLE ${quoteIdent(writer.role)}`, [])
											if (nothingRecorded.kind === "set") {
												yield* held.values(nothingRecorded.text, [])
											}
											const [first] = sizes
											yield* held.values("RESET ROLE", [])
											yield* refill(held, made, first)
											yield* held.values(`SET LOCAL ROLE ${quoteIdent(writer.role)}`, [])
											for (const [at, statement] of scope.statements.entries()) {
												yield* held.values(`PREPARE staged_${String(at)} AS ${statement.sql}`, [])
											}
											for (const size of sizes) {
												yield* held.values("RESET ROLE", [])
												yield* refill(held, made, size)
												yield* held.values(`SET LOCAL ROLE ${quoteIdent(writer.role)}`, [])
												for (const [at, statement] of scope.statements.entries()) {
													const nulls = Arr.join(
														Array.from({ length: statement.params }, () => "NULL"),
														", "
													)
													const rows = yield* held.values(
														`EXPLAIN (FORMAT JSON) EXECUTE staged_${String(at)}${statement.params === 0 ? "" : `(${nulls})`}`,
														[]
													)
													assert.deepEqual(
														shapeProblems(
															`${statement.label}, planned at ${String(first)} rows, at ${String(size)}`,
															size,
															planOf(rows)
														),
														[],
														`${scope.label}: its generic plans read their stages once and probe the stored relations`
													)
												}
											}
										})
									)
								}
							}
						}),
						Substrate,
						taken.substrate
					)
				})
			).pipe(bounded),
		oracle: {
			kind: "postgresql",
			name: "PostgreSQL 19's planner, generic plans of the staged statements"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/sql/advice.ts",
				original: `\t\t\treturn [\`SEQ_SCAN(\${at})\`, ...stageGathers[level.parallelism](at)]\n`,
				replacement: "\t\t\treturn [...stageGathers[level.parallelism](at)]\n",
				why: "A staged flight's advice names no stage's scan, so PostgreSQL plans SEQ_SCAN(stage@rN) that grizzle does not carry: Law 1 refuses the staged form under the flight's advice."
			}
		]
	}
)
