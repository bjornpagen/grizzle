/**
 * The borrow rules over compiled members whose unit key or whole key a row another read finds holds (RCCERT's P1 cases):
 * a learner's answer in a sitting, reading a package's documents at the package its stage's session holds, the session
 * a row of the learner's unit or a fact outside every unit; a learner's answer at its buddy's score, read at the child
 * the learner's Buddy row holds; the answer in the learner's current stage, its session read
 * at the stage the learner's Current row holds, a chain of two lookups; the answer in any of the learner's sessions,
 * the package read at each session its child holds, a set of the learner's rows (qti-pie's ledger reads Package content at a
 * package so learned); and metis's operator permission (MR-OPS-GAPS G5), a grant
 * read at the person the signed-in clerk's account holds and the constant program "assign". Each login compiles for
 * READ COMMITTED as generate compiles it, and each member's facts are read under the installation the IR alone gives
 * (program/isolation/borrows.ts borrowInstallationOf). Each answer inserts a relation no other statement of it writes,
 * so its statement returns its count (write/program/counted.ts), which reads its rows as returning them did.
 *
 * Oracle: each variant of the member proves exactly the borrows the rules restate over its case (borrow-sites.fixtures.ts
 * expectedOf), with no fault: the learner borrows Learner exclusively at its child and Package shared at its session's
 * package, held under Learner where the session sits in it and learned where it is a fact, its stage, in the current
 * stage, the column of the Current row held under Learner at the child (FoundKey), so its call takes Learner before
 * Package; at its buddy's score, Learner at its child and at the buddy its Buddy row holds, a lookup held under the very
 * unit it keys, which the one borrow statement takes at both and its guard reads again (write/borrow/plan.ts
 * guardedSites), where the plan once refused the order as a cycle of one; the operator's permission is an immutable
 * fact at a learned key and borrows nothing, its query read as a chain of LATERAL steps (b4412653db, SITKEY), each row
 * of its core one of theirs (program/isolation/extract.ts #source), so its read beneath the refusal's NOT EXISTS is the
 * positive read's again.
 */

import { assert } from "@bjornpagen/testing/assert"
import { finite } from "@bjornpagen/testing/gen"
import { property, ReplayToken } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import {
	caseGen,
	type Case,
	expectedOf,
	faultText,
	proofsOf
} from "#test/unit/program/isolation/borrow-sites.fixtures.ts"

/** A member whose key a row another read finds holds borrows at that row's field, learned or held, and faults nowhere. */
export const aMemberWhoseKeyARowAnotherReadFindsHoldsBorrowsAtThatRowsFieldLearnedOrHeldAndFaultsNowhere =
	property.exhaust(finite(caseGen), {
		box: "the learner's sitting, its session under Learner or outside every unit, the learner's current stage's sitting, any of its sessions' sitting, its buddy's score, and the operator's permission",
		needs: {},
		situations: [],
		check: () => (c: Case) =>
			Effect.sync(() => {
				const proofs = proofsOf(c)
				assert.ok(proofs.length > 0, "the member's flight sends a statement")
				for (const proof of proofs) {
					assert.deepEqual(Arr.dedupe(Arr.map(proof.faults, faultText)), [], "the member's faults")
					assert.deepEqual(proof.borrows, expectedOf(c), "the member's borrows")
				}
			}),
		oracle: {
			kind: "specification",
			name: "the borrows the rules restate over each case: Learner exclusive at the child, Package shared at the session's package held under Learner or learned, the session at the current stage the learner's Current row holds where it is read there, Learner at the buddy its Buddy row holds, none for the operator's permission"
		},
		kept: [
			{
				token: ReplayToken(
					"test/unit/program/isolation/borrow-sites.test.ts#aMemberWhoseKeyARowAnotherReadFindsHoldsBorrowsAtThatRowsFieldLearnedOrHeldAndFaultsNowhere:-:0.1"
				),
				reason:
					"The learner's sitting, its session outside every unit: the answer's counted insert (write/program/counted.ts) read its arm's count(*) as a count of its rows, the session's read at (child, stage) beneath it counted and negated, `direct TestSession` (red from 5433b88a to 7e2fd9b1)",
				since: "2026-12-11"
			}
		],
		kills: [
			{
				file: "packages/engine/src/program/isolation/extract.ts",
				original:
					'\t\tconst rows = ref.kind === "write" ? insertedRows(ref) : ref.kind === "query" ? ref : undefined\n',
				replacement: '\t\tconst rows = ref.kind === "query" ? ref : undefined\n',
				why: "A plain INSERT's rows are no reader's row source, as before: the counted verdict that reads the answer's inserted Attempt rows alone reaches no positive read of TestSession, so the gate's NOT EXISTS over the held requests composes a negated read of it and the sitting outside every unit faults `direct TestSession`."
			},
			{
				file: "packages/engine/src/program/isolation/extract.ts",
				original:
					"\t\t\t\t...parts.values.filter((v) => carrierFill(v) === undefined && !(output && countsItsRows(v)))\n",
				replacement: "\t\t\t\t...parts.values.filter((v) => carrierFill(v) === undefined)\n",
				why: "A counted insert's arm, count(*) of the statement's own output, counts its reads: the session read beneath it at (child, stage), outside every unit, is a count of a relation a role writes by direct SQL, a `direct TestSession` fault, though the arm that returned the same rows was admitted (the red at 5433b88a, HEAP-PEAK)."
			},
			{
				file: "packages/engine/src/program/isolation/extract.ts",
				original: '\t\t\t\treturn rows\n\t\t\t}\n\t\t\tcase "function":',
				replacement: '\t\t\t\treturn source.lateral ? [] : rows\n\t\t\t}\n\t\t\tcase "function":',
				why: "A LATERAL derived table's rows are no source of its core's rows: the grant's query, read as a chain of LATERAL steps (Account at the clerk, Grant at its person), grounds no positive read beneath the refusal's NOT EXISTS, so its reads there are absences outside every unit (MR-OPS-GAPS G5)."
			},
			{
				file: "packages/engine/src/program/isolation/extract.ts",
				original:
					'\t\treturn field === undefined ? undefined : { kind: "column", of: source, field, via: [] }\n',
				replacement: "\t\treturn undefined\n",
				why: "A derived table's column carries no stored table's column: the session's package, projected through the derived tables a match lowers to, binds the documents' read to the derived table's rows, one group per row."
			},
			{
				file: "packages/engine/src/analysis/isolation/borrows.ts",
				original: "\t\t!bound.every((b) => onceAt(at, reach, reads, b.by))\n",
				replacement: "\t\ttrue\n",
				why: "No read outside every unit is an immutable fact at a learned key: the grant read at the account's person is a read without a borrow (MR-OPS-GAPS G5)."
			},
			{
				file: "packages/engine/src/analysis/isolation/borrows.ts",
				original: "\t\t\tplace.fields.every((f) => key.includes(f.field))\n",
				replacement: "\t\t\tfalse\n",
				why: "No lookup is held: the learner's session, a row of the unit it borrows, keys no package, so the package's documents are read at no key."
			},
			{
				file: "packages/engine/src/analysis/isolation/borrows.ts",
				original: '\t\tread.base !== "positive"\n',
				replacement: '\t\tread.mode !== "positive"\n',
				why: "A learned lookup judged by its raw mode: the session read again beneath the insert's refusal probe keys no package, the documents' read beneath it is unsealed, the probe is no longer neutral and the session's read there an absence (the first draft of this landing, red on the session outside every unit)."
			},
			{
				file: "packages/engine/src/analysis/isolation/borrows.ts",
				original: "\t\t\treturn isNonEmpty(sites) ? [sites] : []\n",
				replacement:
					"\t\t\treturn isNonEmpty(sites) && !sites.some((site) => heldWithin(site).some((h) => sameLock(h.under, place.lock))) ? [sites] : []\n",
				why: "A key is learned at no lookup held under the unit it keys, the cycle of one the plan refused before one statement took every flight lock and a guard read the lookup again: the buddy's score is read at no key, a `key` fault at Score's child, and every call reading a row of its own unit at a key another row of it holds is refused again."
			},
			{
				file: "packages/engine/src/analysis/isolation/borrows.ts",
				original:
					"\t\t\tdeclared !== undefined && covers(declared) ? declared : covers(fields) ? fields : undefined\n",
				replacement: "\t\t\tdeclared !== undefined && covers(declared) ? declared : undefined\n",
				why: "A held lookup only at a whole declared key, never the set of a unit's rows at its key: the package each session of the learner's child holds is read at no key, though no other call writes those sessions while the call holds Learner there (qti-pie's ledger: Package content at the packages of a learner's item sessions found at its child and stage, about 70 reads)."
			},
			{
				file: "packages/engine/src/analysis/isolation/borrows.ts",
				original: "\t\t\t\tconst sought = sitesOf(field.lookup, [field.field])\n",
				replacement: '\t\t\t\tconst sought: Sought = { kind: "decided", sites: undefined }\n',
				why: "A lookup is a key site only at bindings the call holds, never at a column another lookup's row holds: the current stage's session, read at the stage the learner's Current row holds, is no lookup, so the documents are read at no key (qti-pie's ledger: 217 of its 320 unit reads binding no unit key, Package content at a package learned through a chain of the learner's rows)."
			}
		]
	})
