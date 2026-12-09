/**
 * A member's isolation facts are plain data (analysis/isolation/facts.ts, program/isolation/extract.ts memberFacts):
 * once extracted they hold no walk of a statement's bodies (Walk), no statement's extraction state (Statement, whose
 * instances keep every walk of its query CTEs and whose queries are keyed by its AST's nodes), and no node of the
 * statements' ASTs, so a member's facts cost what certification compares and the walk that read them is dropped when
 * it returns. On edullm's qti at hub 74dc1011f, 48 s into certification, 15,452 walks held 601 MB of the heap
 * (perf/perf-phys/qti-cert-holders-tip.md), the extraction of one statement in flight.
 *
 * Two properties, one for each way an extraction's state could outlive it:
 * - held by what it returns: the facts reach no Walk, no Statement and no node of the statements, read off the objects
 *   the facts reach, over extract.test.ts's members (test/unit/program/isolation/extract.fixtures.ts caseGen), one to
 *   three statements of DML, query CTEs, probes, arbitrations and met rows, at either level;
 * - held by anything else (a module's state, a cache): no Statement of the extraction is alive after it, read off the
 *   heap (a census of the heap, @bjornpagen/testing/census, after a full collection), over a box of its own, a member whose one statement reads a
 *   query CTE (extract.fixtures.ts cteStoredGen, each relation it draws), alone or sent twice. Every Walk holds its
 *   statement's Statement (extract.ts Walk), so no Statement alive is no Walk alive. A case's own are the Statements
 *   alive after the extraction beyond those alive just before it: both counts follow a full collection, and the
 *   extraction between them is synchronous (memberFacts returns its facts, awaiting nothing), so no other code runs
 *   between the two counts and the difference is exactly what this extraction left alive, where other work in the
 *   worker may hold its own (two Walks of other work in trunk's worker reddened it at 7adcb4b34 and c2e208938). Both
 *   counts are read in an isolate of the case's own (facts-retention.isolate.fixtures.ts), whose heap holds the
 *   extraction and its statements alone.
 *
 * The heap is read only over the finite box because each read is a full collection, about 240 ms of CPU on this
 * machine where the extraction it judges takes under one: over extract.test.ts's box, which the rotating stream runs
 * to its bound, the property ran past fifteen minutes and never returned (lane BORROW-TESTS). The box holds the
 * members that walk a query CTE's instance, the extraction state the 601 MB was; a holder only some other shape
 * reaches is caught where that shape joins this box.
 *
 * Features (the drawn property): a member whose statements read a query CTE; a member of several statements.
 */

import { assert } from "@bjornpagen/testing/assert"
import { type Reached } from "@bjornpagen/testing/features"
import { boolean, finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Record as Rec } from "effect"
import { isRecord } from "#compiler/core/record.ts"
import { memberFacts, Statement, Walk } from "#compiler/program/isolation/extract.ts"
import {
	buildStatement,
	caseGen,
	cteStoredGen,
	NAMES,
	slotFill
} from "#test/unit/program/isolation/extract.fixtures.ts"
import {
	extracted,
	factsRetention
} from "#test/unit/program/isolation/facts-retention.isolate.fixtures.ts"

type Situation = "a member whose statements read a query CTE" | "a member of several statements"

/** Every object `value` reaches through its properties and elements, itself included. */
const objectsOf = (value: unknown): ReadonlySet<object> => {
	const seen = new Set<object>()
	const pending: Array<unknown> = [value]
	for (let at = pending.pop(); at !== undefined; at = pending.pop()) {
		if (typeof at !== "object" || at === null || seen.has(at)) {
			continue
		}
		seen.add(at)
		if (at instanceof Map) {
			for (const [k, v] of at) {
				pending.push(k, v)
			}
		} else if (at instanceof Set) {
			for (const v of at) {
				pending.push(v)
			}
		} else if (Arr.isArray(at)) {
			for (const v of at) {
				pending.push(v)
			}
		} else if (isRecord(at)) {
			for (const v of Rec.values(at)) {
				pending.push(v)
			}
		}
	}
	return seen
}

/** A member's facts reach no walk, no statement's extraction state and no node of its statements. */
export const aMembersFactsReachNoWalkNoStatementsExtractionStateAndNoNodeOfItsStatements =
	property.explore(caseGen, {
		needs: {},
		budget: { floor: 10, steered: 20 },
		situations: [
			"a member whose statements read a query CTE",
			"a member of several statements"
		] satisfies ReadonlyArray<Reached<Situation>>,
		check: (_, c: Case<Situation>) => (drawn) =>
			Effect.sync(() => {
				const statements = Arr.map(drawn.statements, buildStatement)
				const facts = memberFacts("member", statements, NAMES, (_s, n) => slotFill(n))
				const reached = [...objectsOf(facts)]
				assert.equal(
					Arr.filter(reached, (o) => o instanceof Walk).length,
					0,
					"the facts reach no walk"
				)
				assert.equal(
					Arr.filter(reached, (o) => o instanceof Statement).length,
					0,
					"the facts reach no statement's extraction state"
				)
				const nodes = objectsOf(statements)
				assert.equal(
					Arr.filter(reached, (o) => nodes.has(o)).length,
					0,
					"the facts hold no node of the member's statements"
				)
				if (Arr.some(facts.statements, (s) => s.ctes.length > 0)) {
					c.note("a member whose statements read a query CTE")
				}
				if (statements.length > 1) {
					c.note("a member of several statements")
				}
			}),
		oracle: {
			kind: "universal",
			name: "plain facts: the facts reach no Walk or Statement and share no object with the statements"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/program/isolation/extract.ts",
				original: "\t\treads: [...reads.map((r) => r.read), ...arbitrations],\n",
				replacement: "\t\treads: [...reads.map((r) => r.read), ...arbitrations],\n\t\twalk,\n",
				why: "A statement's facts keep its walk, and through it the statement's extraction state, every walk of its query CTEs and the queries they are keyed by: the facts reach a Walk, and the property fails."
			},
			{
				file: "packages/engine/src/program/isolation/extract.ts",
				original: "\t\tconst { value, type } = structuredClone({ value: e.value, type: e.type })\n",
				replacement: "\t\tconst { value, type } = e\n",
				why: "A constant's binding holds its literal's own value and type objects: an INSERT of VALUES (1) binds W's column to the literal's nodes, and the property fails (red on main since a constant became a KeySource, d0ee5806e)."
			}
		]
	})

/** No Statement of an extraction, and so no Walk, is alive once it returns. */
export const noStatementOfAnExtractionAndSoNoWalkOutlivesIt = property.exhaust(
	finite((s) => {
		const member = s.draw(cteStoredGen)
		return s.draw(boolean)
			? { statements: Arr.appendAll(member.statements, member.statements) }
			: member
	}),
	{
		box: "a member whose one statement reads a query CTE at each relation pair cteStoredGen draws, alone or sent twice",
		needs: { isolate: factsRetention.need },
		situations: [],
		check:
			({ isolate }) =>
			(drawn) =>
				Effect.gen(function* () {
					const asked = yield* (yield* isolate).run(extracted, drawn)
					assert.equal(asked.after - asked.before, 0, "no statement's extraction state outlives it")
					assert.equal(
						asked.facts,
						asked.statements,
						"the facts, alive at the count, of each statement"
					)
				}),
		oracle: {
			kind: "universal",
			name: "no Statement alive after an extraction beyond those alive before it, so no Walk"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/program/isolation/extract.ts",
				original:
					"\t\t\tconst statement = new Statement(names, (n) => slots(i, n), new Map(settings), new Set(empty))\n",
				replacement:
					"\t\t\tconst statement = new Statement(names, (n) => slots(i, n), new Map(settings), new Set(empty))\n\t\t\t;((globalThis as { held?: Array<Statement> }).held ??= []).push(statement)\n",
				why: "A module's state keeps each statement's extraction state, as a cache of the walks would: a Statement outlives the extraction, its walks with it, and the property fails."
			}
		]
	}
)
