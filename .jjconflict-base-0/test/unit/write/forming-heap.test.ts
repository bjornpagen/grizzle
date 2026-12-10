/**
 * A call's forming on the host holds at most one copy of its wire bytes beyond its caller's facts (adapter/apply/run.ts
 * fitWrite): its facts admitted as columns of the caller's own values (codec/facts.ts NormalFacts), with no record,
 * identity or map entry of any one fact, and its write measured off those columns, each placeholder's array its
 * column's values and their lengths, so forming a call of millions of facts fits the host's heap wherever its wire
 * does. Where the admission held a record, an identity of texts and two map entries of every fact, and each measured
 * array a copy of its column, a Timeback metadata write of 850,000 items (qti-pie packages/timeback/src/logins.ts
 * itemsMetadataWrite, the most its route takes) ran out of Node's heap at 3.8 GB before any SQL was sent.
 *
 * A counted family whose owner the call inserts fresh is filled on the host the same way: its members are read off
 * their slots' columns by row and ordered by group and key as one permutation (runtime/write/fresh.ts), each owner's
 * members built for its fill and kept by none, and the columns the fill draws written as they are sent, so the fill
 * holds no member either. Where it held a record, a cells array and a row object of every member until the flight's
 * arrays were written, the same call still ran out of the heap.
 *
 * The bounds, from first principles: the wire carries each value once, in its column's array (codec/binary.ts), so its
 * bytes are at least a value's bytes for every value; forming holds a slot of a column for each value, the caller's
 * value itself where its carrier keeps it as the caller stated it, and the measure of each array, so it holds no more
 * than the bytes it sends; and it holds a column a field, never an object a fact, so the objects it holds are fewer
 * than its facts, whatever their number. The forming is measured where it is widest, its admission and its measured
 * write held together, as the fit holds them before it writes them.
 *
 * Property, per case: a call of a Timeback-shaped write (forming-heap.fixtures.ts Items) of thousands of items formed in
 * a child, held by one object, and V8's heap snapshot read for what that object retains (forming-heap.child.ts): within
 * the bytes of every parameter its flight sends, and fewer objects than its facts. What an object retains is a fact of
 * the heap's graph, so the verdict cannot depend on when a collection ran. Oracle: specification, the bounds stated
 * above. Kills: the admission keeps each fact as an object of its own beside its columns, a record, its identity's texts
 * and a map entry, as it did before; the fresh fill keeps each member's drawn cells beside its columns.
 *
 * Features: none required.
 */

import { assert } from "@bjornpagen/testing/assert"
import { Checkout } from "@bjornpagen/testing/checkout"
import { finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import { jsonText, trustedJson } from "#compiler/core/trusted.ts"
import { hardenedNode, run } from "#test/support/process.ts"
import {
	type FormingReport,
	factsOf,
	formingCaseGen
} from "#test/unit/write/forming-heap.fixtures.ts"

/** A call's forming holds at most its wire bytes beyond its caller's facts, and no object of any one fact. */
export const aCallsFormingHoldsAtMostItsWireBytesBeyondItsCallersFactsAndNoObjectOfAnyOneFact =
	property.exhaust(finite(formingCaseGen), {
		box: "two and four thousand items, each of one or of ten metadata strings",
		needs: { checkout: Checkout.dir },
		situations: [],
		check: (resources) => (c) =>
			Effect.flatMap(resources.checkout, (checkout) =>
				Effect.gen(function* () {
					const ran = yield* run(
						process.execPath,
						[...hardenedNode, `${checkout}/test/unit/write/forming-heap.child.ts`, jsonText(c)],
						{ cwd: checkout, env: {} }
					)
					assert.equal(ran.status, 0, `the child formed the call:\n${ran.stderr}`)
					const report = trustedJson<FormingReport>(ran.stdout)
					assert.ok(
						report.held <= report.encoded,
						`${c.keys} items of ${c.strings} strings: the forming holds ${report.held} bytes, past its wire's ${report.encoded}`
					)
					assert.ok(
						report.objects < factsOf(c),
						`${c.keys} items of ${c.strings} strings: the forming holds ${report.objects} objects of V8's heap for ${factsOf(c)} facts, an object of some fact`
					)
				})
			),
		oracle: {
			kind: "specification",
			name: "one copy of the wire bytes at most, and fewer objects than facts"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/codec/facts.ts",
				original:
					"): NormalFacts => normalOf({ count, identity: identityColumns(fields, columns), columns })",
				replacement:
					"): NormalFacts => ((n) => ({ ...n, byIdentity: new Map(Array.from({ length: n.count }, (_, row) => { const texts = n.identity.map((c) => c.field.text(c.values[row])); return [texts.join(String.fromCharCode(0)), { fact: factAt(n, row), texts }] })) }))(normalOf({ count, identity: identityColumns(fields, columns), columns }))",
				why: "The admission keeps each fact as an object of its own beside its columns, its record, its identity's texts and a map entry by them, as it did before its facts were columns."
			},
			{
				file: "packages/engine/src/runtime/write/fresh.ts",
				original: "\t\t\t\tconst cells = drawn(k)\n",
				replacement:
					'\t\t\t\tconst cells = drawn(k)\n\t\t\t\tReflect.set(rows, "member " + String(start + k), cells)\n',
				why: "The fresh fill keeps each member's drawn cells beside its columns, as it kept each filled member until the flight's arrays were written."
			}
		]
	})
