/**
 * A stored generated column is a deterministic function of the columns it reads, so where every column it reads is
 * bound to a value the call holds, a condition equating it with its generation expression over those values binds it to
 * a value the call holds too (program/isolation/extract.ts computedBinding, facts.ts ReadBinding `computed`): PostgreSQL
 * holds a generation expression immutable (42P17). An insert's probe of a key over a generated column compares it with
 * its generation over the row it proposes (write/insert/statement.ts requestedValue), so the probe arbitrates that whole
 * key, which PostgreSQL's unique check decides. Before, the extractor bound only a parameter, a literal or a clock
 * reading, so the probe bound none of the generated column, arbitrated no whole key, and read as a read outside every
 * unit: den's clockRequestHourly, whose ClockHourlyKey key (at, memberDigest) is probed at
 * `member_digest = __text_digest(:clockHourlyKeyMember)`, was refused at its DenRoot unit (lane GREEN4).
 *
 * The box: R(b, a, p, h = Crypto.sha256(p)) keyed (b), with a key (a, h) or (h), and one role that inserts it, p a
 * parameter's or a relation input's rows', compiled as generate compiles it.
 *
 * Oracle: the specification: the insert's every site is proven, so its member has no fault.
 *
 * Features: each key over h, and each source of p.
 */

import { assert } from "@bjornpagen/testing/assert"
import { type Reached } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import { memberFacts } from "#compiler/program/isolation/extract.ts"
import { compiledMembers } from "#test/support/change-login.ts"
import {
	type Drawn,
	drawnGen,
	expectedOf,
	generatedLoginOf,
	SIDE_NAMES,
	type Side,
	sideGen,
	sideStatement,
	type PathSource,
	type Unique
} from "#test/unit/program/isolation/generated-bindings.fixtures.ts"

/** What a case reaches: each key over h, and each source of p. */
type Feature = Unique | PathSource

/** An insert's probe of a key over a generated column, at its generation over the proposed row, arbitrates that whole key. */
export const anInsertsProbeOfAKeyOverAGeneratedColumnArbitratesThatWholeKey = property.exhaust(
	finite(drawnGen),
	{
		box: "R(b, a, p, h = sha256(p)) keyed (b) and (a, h) or (h), inserted by one role from a parameter or a relation input",
		needs: {},
		situations: ["(a, h)", "(h)", "a parameter", "a relation input"] satisfies ReadonlyArray<
			Reached<Feature>
		>,
		check: (_, c: Case<Feature>) => (drawn: Drawn) =>
			Effect.sync(() => {
				c.note(drawn.unique)
				c.note(drawn.source)
				const faults = Arr.flatMap(
					compiledMembers(generatedLoginOf(drawn)),
					({ entry }) => entry.compiled.locks.faults
				)
				assert.deepEqual(
					faults,
					[],
					`R keyed (b) and ${drawn.unique}, p from ${drawn.source}: the insert's probe arbitrates its whole key`
				)
			}),
		oracle: {
			kind: "specification",
			name: "an insert's every site proven, its probe of a key over a generated column among them"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/program/isolation/extract.ts",
				original:
					"\t\t\treturn computedBinding(expr, generated, (input) => callOf(bindingOf({ expr: input, scope })))",
				replacement: "\t\t\treturn undefined",
				why: "The extractor binds no generated column to its generation, as before GREEN4: the probe binds a alone or nothing of its key, arbitrates no whole key, and faults; the property fails."
			}
		]
	}
)

/**
 * A condition equating a generated column with its generation over values the call holds binds the column to that
 * generation (ReadBinding `computed`), each column it reads once, by what it is bound to; a generation over the read's
 * own column, another function, the generation's shape over other arguments, or a copy's generation, which computes
 * nothing, binds nothing.
 */
export const aConditionEquatingAGeneratedColumnWithItsGenerationOverHeldValuesBindsIt =
	property.exhaust(finite(sideGen), {
		box: "SELECT 1 FROM app.w AS w WHERE w.c_g, w.c_h or w.c_i = <side>, c_g = app.f(c_a), c_h = app.f2(c_a, c_a) and c_i = c_a, each side drawn",
		needs: {},
		situations: [
			"f over a parameter",
			"f over a literal",
			"f over the read's own column",
			"another function over a parameter",
			"f over two arguments",
			"f2 over one parameter twice",
			"f2 over two parameters",
			"a copy over a function of a parameter"
		] satisfies ReadonlyArray<Reached<Side>>,
		check: (_, c: Case<Side>) => (side: Side) =>
			Effect.sync(() => {
				c.note(side)
				const facts = memberFacts("member", [sideStatement(side)], SIDE_NAMES, (_s, n) => ({
					kind: "param",
					name: `p${n}`
				}))
				const expected = expectedOf(side)
				assert.deepEqual(
					facts.statements[0].reads[0]?.group?.bound,
					expected === undefined ? undefined : [expected],
					`${side}: the read's group`
				)
			}),
		oracle: {
			kind: "second-implementation",
			name: "a model of each side: a generation over held values binds its column, every other side nothing"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/program/isolation/extract.ts",
				original: "\treturn printExpr(spelled) === printExpr(e) ? inputs : undefined",
				replacement: "\treturn inputs",
				why: "A node of the generation's kind stands for it whatever it holds: another function over a parameter, or f2 over two parameters, binds the column; the property fails."
			},
			{
				file: "packages/engine/src/program/isolation/extract.ts",
				original: "\t\tif (held.length === inputs.size) {",
				replacement: "\t\tif (held.length >= 0) {",
				why: "A generation over the read's own column, which the call holds no value of, binds the column; the property fails."
			},
			{
				file: "packages/engine/src/program/isolation/extract.ts",
				original: '\tif (pattern.kind === "column") {\n\t\treturn undefined\n\t}\n',
				replacement: "",
				why: "A copy's generation, one column, stands for all of the side it is compared with, so binding the side binds that side again, without end: c_i compared with a function of a parameter overflows the stack (test/pg/write/reinsert's kept case, a counted member whose generated g copies its v, died so); the property fails."
			}
		]
	})
