/**
 * The SQL audit (test/support/oracle/verify/sql.ts) holds a deleteEach's cursor to the shape its lock and CURRENT OF
 * reach exactly one row of its table by (L2's item 206, the shape agreed by C, H and A), past what PostgreSQL refuses of
 * FOR UPDATE itself: its lock on the one item of its top level that reads the table, the table itself or a LATERAL
 * derived table fenced by OFFSET 0 reading it, and the table read once.
 *
 * Each case, H's deleteEach of S's rows probing T at its key in a fenced LATERAL (delete-each.test.ts), bound, then
 * audited as the function it stands in: as bound (`agreed`), its lock renamed to an alias its query has not
 * (`unread lock`), its probe's fence dropped, the probe joined across from S (`unfenced`), or T read again at the top
 * level (`read twice`).
 *
 * Oracle: the specification: `agreed` draws no deleteEach violation; every other case one.
 */
import { mapNonEmpty } from "@bjornpagen/grizzle-text/base/nonempty"
import { assert } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { element, finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import { noAdvice } from "#compiler/sql/advice.ts"
import type { FromItem, FromSource, PlBlock, PlStatement, SqlStatement } from "#compiler/sql/ast.ts"
import { bindBlock, keyedReads } from "#compiler/sql/bind.ts"
import { col, derived, eq, keyedSet, objectName, operandSelect, select, table, target } from "#compiler/sql/build.ts"
import { AdviceScope } from "#compiler/sql/naming.ts"
import { fenced } from "#compiler/sql/pull-up.ts"
import { auditStatementViolations } from "#test/support/oracle/verify/sql.ts"
import { catalog } from "#test/unit/sql/bind.fixtures.ts"

const situations = ["agreed", "unread lock", "unfenced", "read twice"] as const
type Situation = (typeof situations)[number]

type DeleteEach = Extract<PlStatement, { readonly kind: "deleteEach" }>

/** T's row at S's key, fenced, as a LATERAL derived table `p` (delete-each.test.ts). */
const probe = derived(
	fenced(
		operandSelect(keyedSet([target(col("t", "a"))], [table("app", "t", "t")], [eq(col("t", "a"), col("s", "k"))], "T at S's key")),
		"barrier"
	),
	"p",
	true
)

/** H's deleteEach, bound. */
const bound = (): DeleteEach => {
	const block: PlBlock = {
		declare: [],
		body: [
			{
				kind: "deleteEach",
				cursor: "c",
				query: select(
					keyedSet([target(col("s", "k")), target(col("p", "a"))], [table("app", "s", "s"), probe], [], "S beside its T row")
				),
				lockOf: "p",
				table: objectName("app", "t")
			}
		]
	}
	const [statement] = bindBlock(block, new AdviceScope(), catalog, keyedReads).block.body
	return statement.kind === "deleteEach" ? statement : assert.fail("the block's one statement, its deleteEach")
}

/** `s` with its query's top-level FROM items rewritten by `f`. */
const withFrom = (s: DeleteEach, f: (from: ReadonlyArray<FromItem>) => ReadonlyArray<FromItem>): DeleteEach => {
	const body = s.query.body
	return body.kind === "core" ? { ...s, query: { ...s.query, body: { ...body, from: f(body.from) } } } : assert.fail("a core")
}

/** Each case's deleteEach. */
const caseOf = (situation: Situation): DeleteEach => {
	const s = bound()
	switch (situation) {
		case "agreed":
			return s
		case "unread lock":
			return { ...s, lockOf: `${s.lockOf}_unread` }
		case "unfenced": {
			const unfence = (source: FromSource): FromSource =>
				source.kind === "derived" && source.alias === s.lockOf
					? { ...source, query: { ...source.query, fence: "none" } }
					: source
			return withFrom(s, (from) =>
				Arr.map(from, (item): FromItem =>
					item.kind === "joins"
						? { ...item, first: unfence(item.first), steps: mapNonEmpty(item.steps, (step) => ({ ...step, source: unfence(step.source) })) }
						: unfence(item)
				)
			)
		}
		case "read twice":
			return withFrom(s, (from) => [...from, table("app", "t", "r9")])
	}
}

/** The function a deleteEach stands in, as C's emission installs one. */
const functionOf = (s: DeleteEach): SqlStatement => ({
	kind: "createFunction",
	advice: noAdvice,
	language: "plpgsql",
	runsUnder: "closedPath",
	name: objectName("app", "tid_delete"),
	volatility: "VOLATILE",
	parallel: "UNSAFE",
	security: "DEFINER",
	returns: "void",
	params: [],
	body: { declare: [], body: [s] }
})

/** The audit admits a deleteEach of the agreed shape and refuses each departure from it. */
export const theAuditHoldsADeleteEachsCursorToOneLockedRowOfItsTable = property.exhaust(
	finite((source): Situation => source.draw(element(situations))),
	{
		needs: {},
		situations: situations satisfies ReadonlyArray<Reached<Situation>>,
		check: (_, c: Case<Situation>) => (situation) =>
			Effect.sync(() => {
				c.note(situation)
				const faults = Arr.filter(auditStatementViolations(functionOf(caseOf(situation))), (v) => v.rule === "deleteEach")
				if (situation === "agreed") {
					assert.deepEqual(faults, [], "the agreed shape draws no deleteEach violation")
					return
				}
				assert.ok(faults.length > 0, `${situation} draws a deleteEach violation`)
			}),
		oracle: {
			kind: "specification",
			name: "L2's item 206: a deleteEach's cursor locking the one fenced read of its table, read once"
		},
		box: "H's deleteEach of S probing T, bound, then departing from the agreed shape one way each",
		kept: [],
		kills: [
			{
				file: "test/support/oracle/verify/sql.ts",
				original: "\t\t\t\tfor (const fault of deleteEachFaults(statement)) {\n",
				replacement: "\t\t\t\tfor (const fault of deleteEachFaults(statement).slice(0, 0)) {\n",
				why: "The audit reads a deleteEach's query and holds nothing of its shape: a cursor whose lock reaches no row, or two, of its table is admitted."
			},
			{
				file: "test/support/oracle/verify/sql.ts",
				original: "item.lateral !== false && item.query.fence !== \"none\" && ",
				replacement: "item.lateral !== false && ",
				why: "An unfenced probe is admitted, which PostgreSQL may pull up and so plan the table's read unkeyed."
			},

			{
				file: "test/support/oracle/verify/sql.ts",
				original: "\t\t...(reads === 1 ? [] :",
				replacement: "\t\t...(reads >= 1 ? [] :",
				why: "A cursor reading its table twice is admitted: its rows are not the rows its lock and CURRENT OF delete."
			}
		]
	}
)
