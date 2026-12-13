/**
 * A call's forming on the host holds at most one copy of its wire bytes beyond its caller's facts (adapter/apply/run.ts
 * fitWrite): its facts admitted as columns of the caller's own values (codec/facts.ts NormalFacts), with no record,
 * identity or map entry of any one fact, and its write measured off those columns, each stage column its values and
 * their lengths, so forming a call of millions of facts fits the host's heap wherever its wire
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
 * The bounds, from first principles: the wire carries each value once, in its stage's COPY (codec/binary.ts), so its
 * bytes are at least a value's bytes for every value; forming holds a slot of a column for each value, the caller's
 * value itself where its carrier keeps it as the caller stated it, and the measure of each array, so it holds no more
 * than the bytes it sends; and it holds a column a field, never an object a fact, so the objects it holds are fewer
 * than its facts, whatever their number. The forming is measured where it is widest, its admission and its measured
 * write held together, as the fit holds them before it writes them.
 *
 * The admission alone is the call's snapshot of its facts, each value as admission fixed it, which no reader reads the
 * caller's objects again for: it holds one tagged slot a value, 4 B (`taggedSlotBytes`), in an array of the read's own
 * sized to its facts' count where the caller's array states it, and each digest the host fills as its 32 bytes
 * (sha256Octets), in a buffer of its column's; and nothing a fact past them, whatever order the caller states its facts
 * in: facts out of order are sorted by their places, which are dropped once every column is put in their order where
 * it stands. So two calls of one shape, one of half the other's items, differ in what their admissions hold by at most
 * 4 B a slot and 32 B a digest of the items between them, the bytes the admission holds of its heading, its columns'
 * and its objects', the same in both.
 *
 * Property, per case: a call of a Timeback-shaped write (forming-heap.fixtures.ts Items) of thousands of items, stated
 * in canonical order or against it, formed in a child, held by one object, and V8's heap snapshot read for what that
 * object retains (forming-heap.child.ts): within the bytes its flight sends, every parameter and every stage's COPY,
 * and fewer objects than
 * its facts; and its admission alone, and a call of half its items', each held by one object and read so, apart by at
 * most 4 B a slot and 32 B a digest of the items between them. What an object retains is a fact of the heap's graph, so
 * the verdict cannot depend on when a collection ran; the child runs with no concurrent recompilation, since a
 * TurboFan job compiling in the background holds handles to what it compiles (a sort's comparator, the columns its
 * context reads) until it ends, which the snapshot reads as roots past the object. Oracle: specification, the bounds
 * stated above. Kills: the admission keeps each fact as an object of its own beside its columns; it keeps its sorted
 * places beside its columns once they are in order; it reads a caller's array of known length into arrays grown as
 * they are read, half again their values at most; the fresh fill keeps each member's drawn cells beside its columns.
 *
 * Features: none required.
 */

import { assert } from "@bjornpagen/testing/assert"
import { Checkout } from "@bjornpagen/testing/checkout"
import { finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import { sha256Octets } from "#compiler/core/digest.ts"
import { jsonText, trustedJson } from "#compiler/core/trusted.ts"
import { hardenedNode, run } from "#test/support/process.ts"
import {
	admittedSlotsOf,
	digestsOf,
	type FormingReport,
	factsOf,
	formingCaseGen,
	taggedSlotBytes
} from "#test/unit/write/forming-heap.fixtures.ts"

/**
 * A call's forming holds at most its wire bytes beyond its caller's facts, and no object of any one fact; its admission
 * one slot a value and a digest's bytes, and nothing a fact past them.
 */
export const aCallsFormingHoldsAtMostItsWireBytesBeyondItsCallersFactsNoObjectOfAnyOneFactAndItsAdmissionOneSlotAValue =
	property.exhaust(finite(formingCaseGen), {
		box: "two and four thousand items, each of one or of ten metadata strings, stated in canonical order or against it",
		needs: { checkout: Checkout.dir },
		situations: [],
		check: (resources) => (c) =>
			Effect.flatMap(resources.checkout, (checkout) =>
				Effect.gen(function* () {
					const ran = yield* run(
						process.execPath,
						[
							...hardenedNode,
							"--no-concurrent-recompilation",
							`${checkout}/test/unit/write/forming-heap.child.ts`,
							jsonText(c)
						],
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
					const half = { ...c, keys: c.keys / 2 }
					const slots = admittedSlotsOf(c) - admittedSlotsOf(half)
					const digests = digestsOf(c) - digestsOf(half)
					const bound = taggedSlotBytes * slots + sha256Octets * digests
					assert.ok(
						report.admitted.whole - report.admitted.half <= bound,
						`${c.keys} items of ${c.strings} strings, ${c.order}: the admission holds ${report.admitted.whole} bytes, ${report.admitted.half} at half its items, ${report.admitted.whole - report.admitted.half} for ${slots} slots and ${digests} digests, past their ${bound}`
					)
				})
			),
		oracle: {
			kind: "specification",
			name: "one copy of the wire bytes at most, fewer objects than facts, and an admission of a slot a value"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/codec/facts.ts",
				original: "\tconst { identity, texts } = identityColumns(fields, columns)\n",
				replacement:
					'\tconst { identity, texts } = identityColumns(fields, columns)\n\tReflect.set(columns, "records", Array.from({ length: count }, (_, row) => Object.fromEntries(Array.from(columns, ([name, column]) => [name, column[row]]))))\n',
				why: "The admission keeps each fact as an object of its own beside its columns, a record of its values, as it did before its facts were columns."
			},
			{
				file: "packages/engine/src/codec/facts.ts",
				original: "\treturn mintNormal(Object.freeze({ count: firsts.firsts, identity, columns }))",
				replacement:
					"\treturn mintNormal(Object.freeze({ count: firsts.firsts, identity, columns, places: firsts.places }))",
				why: "The admission keeps its sorted places beside its columns once they are in order, 4 B a fact its facts' own order would not hold."
			},
			{
				file: "packages/engine/src/codec/recordset.ts",
				original: "\t\ts.plan.entries.map(() => new Array<unknown>(size))",
				replacement: "\t\ts.plan.entries.map((): Array<unknown> => [])",
				why: "The admission reads a caller's array of known length into arrays grown as they are read, each up to half again its values' slots."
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
