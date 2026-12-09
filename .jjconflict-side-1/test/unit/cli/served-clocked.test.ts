/**
 * A member that binds a parameter to the database's clock (workload clocked) is its program served with that one input
 * read by the server: generated logins over the clock box, each drawn program served twice, once with the call's `now`
 * and once with the clock's, compiled by the one draft `grizzle generate` and `grizzle check` run (draftSchema, then
 * eachServedFile).
 *
 * Properties, each against the plain compile of the same programs, the served file's where generate serves both:
 *
 * - Proofs: each change member's proof, its borrows and every fault, is the plain compile's, and generate serves the
 *   clocked draft exactly where it serves the plain one, refusing it by the same member and faults where it does not.
 *   The extractor reads a reading as the parameter it stands for (program/isolation/extract.ts), so LEASE's reclaim, a
 *   positive whole-key read of an insert-only Claim filtered by `at + ttl < now`, is proved clocked exactly as with the
 *   host's `now`, and a range read of what is due is refused alike.
 * - Statements: the clocked file reads the clock by transaction_timestamp() alone, never statement_timestamp() or
 *   clock_timestamp(), and binds no placeholder of `now`, a stamp's borrow of its instant's unit among its statements;
 *   the plain file reads none.
 * - Liveness: a clocked read is served as an instant read, with no footprint, and the snapshot's live plan holds a
 *   relation exactly where a read served live reads it.
 */
import { assert, containsText, defined, lacksText } from "@bjornpagen/testing/assert"
import { type Reached } from "@bjornpagen/testing/features"
import { type Case as CaseOf, property } from "@bjornpagen/testing/property"
import { Effect, Record as Rec } from "effect"
import { joined, jsonOf } from "#test/support/chunked.ts"
import {
	caseGen,
	compiled,
	type Feature,
	membersOf,
	placeholdersOf
} from "#test/unit/cli/served-clocked.fixtures.ts"

/**
 * A member bound to the database's clock is proved as its program with the call's now, reads the clock by
 * transaction_timestamp() alone, and a clocked read is served at its call's instant, never live.
 *
 * Budget: its suite's count before the conversion (unit/cli/served-clocked: 24 independent cases and 0 steered, Vitest
 * at grizzle 4ca3036a); its steered phase keeps the runner's cap of 200, which it stops short of once every situation
 * is reached, a clocked read of Wanted beside no live read of it served only where no member reads what is due.
 */
export const aMemberBoundToTheDatabasesClockIsProvedAsItsProgramWithTheCallsNowReadsTheClockByTransactionTimestampAloneAndAClockedReadIsServedAtItsCallsInstantNeverLive =
	property.explore(caseGen, {
		needs: {},
		situations: [
			"a member that borrows a lock",
			"a member that borrows none",
			"a member the borrow rules refuse",
			"the reclaim, clocked",
			"a key bound to the reading",
			"a range read of what is due",
			"a whole key read by the reading",
			"a clocked read of a relation no live read reads",
			"a clocked read beside a live read of its relation"
		] satisfies ReadonlyArray<Reached<Feature>>,
		check: (_, notes: CaseOf<Feature>) => (c) =>
			Effect.gen(function* () {
				const plain = yield* compiled(c, false)
				const clocked = yield* compiled(c, true)
				if (c.changes.includes("reclaim")) {
					notes.note("the reclaim, clocked")
				}
				if (c.changes.includes("stamp")) {
					notes.note("a key bound to the reading")
				}
				if (c.changes.includes("due")) {
					notes.note("a range read of what is due")
				}
				if (c.changes.includes("fromStamp")) {
					notes.note("a whole key read by the reading")
				}
				for (const [name, proof] of Rec.toEntries(plain.proofs)) {
					notes.note(
						proof.faults.length > 0
							? "a member the borrow rules refuse"
							: proof.borrows.length > 0
								? "a member that borrows a lock"
								: "a member that borrows none"
					)
					assert.deepEqual(
						clocked.proofs[name],
						proof,
						`member ${name}: its proof clocked is its proof with the call's now`
					)
				}
				if (plain.draft.kind === "refused" || clocked.draft.kind === "refused") {
					assert.equal(
						clocked.draft.kind === "refused" ? clocked.draft.message : "served",
						plain.draft.kind === "refused" ? plain.draft.message : "served",
						"generate refuses the clocked draft exactly as the plain one"
					)
					return
				}
				const plainServed = plain.draft
				const clockedServed = clocked.draft
				containsText(
					joined(clockedServed.text),
					"transaction_timestamp",
					"the clocked file reads the clock by transaction_timestamp()"
				)
				for (const clock of ["statement_timestamp", "clock_timestamp"]) {
					lacksText(joined(clockedServed.text), clock, `the clocked file reads no ${clock}()`)
				}
				for (const clock of ["transaction_timestamp", "statement_timestamp", "clock_timestamp"]) {
					lacksText(
						joined(plainServed.text),
						clock,
						`the plain file reads no clock, ${clock}() among them`
					)
				}
				assert.equal(
					placeholdersOf(jsonOf(clockedServed.text), "now"),
					0,
					"no statement of the clocked file binds a placeholder of now, which no call supplies: each reads the clock"
				)
				const members = membersOf(clockedServed.file)
				for (const name of c.reads) {
					const member = defined(members.get(name), `the served member ${name}`)
					assert.equal(
						member.kind === "read" && member.read.live.kind === "answered"
							? "answered"
							: member.kind,
						name === "dueNow" ? "answered" : "read",
						`member ${name}: a clocked read is answered at its call's instant, any other read live`
					)
				}
				const liveWanted = c.reads.includes("wanted")
				if (c.reads.includes("dueNow")) {
					notes.note(
						liveWanted
							? "a clocked read beside a live read of its relation"
							: "a clocked read of a relation no live read reads"
					)
					assert.ok(plainServed.live.has("Wanted"), "a plain read of what is due is live")
				}
				assert.equal(
					clockedServed.live.has("Wanted"),
					liveWanted,
					"the live plan holds Wanted exactly where a live read reads it"
				)
				assert.equal(
					clockedServed.live.has("Stamp"),
					c.reads.includes("stamps"),
					"the live plan holds Stamp exactly where a live read reads it"
				)
			}),
		oracle: {
			kind: "second-implementation",
			name: "the same programs compiled with the call's now: their proofs, statements and live plan"
		},
		budget: { floor: 6, steered: 200 },
		kept: [],
		kills: [
			{
				file: "packages/engine/src/program/isolation/extract.ts",
				original: `\treturn e.kind === "clock" && e.of.kind === "param"\n\t\t? { kind: "param", name: e.of.param }\n\t\t: undefined`,
				replacement: "\treturn undefined",
				why: "The extractor reads a clock reading as an expression no parameter carries, so a key bound to it is bound by no value; the proofs' property fails."
			},
			{
				file: "packages/engine/src/write/borrow/plan.ts",
				original: "\t\t\t\t\treturn cx.scalarValue(p, p.type, cx.baseTypeRef(p.type))\n",
				replacement: "\t\t\t\t\treturn cx.params.scalar(p.id, p.type, cx.baseTypeRef(p.type))\n",
				why: "A borrow's key bound to a clocked parameter reads its placeholder, not the clock: the stamp's lock at the instant binds a placeholder of now, which no clocked call supplies, and the statements' property fails."
			},
			{
				file: "packages/engine/src/sql/print.ts",
				original: `\t\t\treturn \`\${inCatalog("transaction_timestamp")}()\``,
				replacement: `\t\t\treturn \`\${inCatalog("statement_timestamp")}()\``,
				why: "The clock is read by statement_timestamp(); the statements' property fails."
			},
			{
				file: "packages/engine/src/program/workload/compile.ts",
				original: '\t\t\t\t\tcase "query":',
				replacement: '\t\t\t\t\tcase "query":\n\t\t\t\t\t\treturn plan',
				why: "A clocked read is served live, with its footprint; the liveness property fails."
			}
		]
	})
