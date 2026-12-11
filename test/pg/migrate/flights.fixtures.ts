/** What the properties of flights.test.ts read: its spaces, models and helpers. */

import { assert, defined } from "@bjornpagen/testing/assert"
import { type Gen, int } from "@bjornpagen/testing/gen"
import { Array as Arr, Effect, Option } from "effect"
import {
	applyOnSession,
	checkDrift,
	checkTarget,
	type SchemaApplyReport
} from "#adapter/migrate/apply.ts"
import type { CommittedTarget } from "#adapter/migrate/input.ts"
import type { MigrationSession } from "#adapter/migrate/session.ts"
import { succeeded } from "#test/support/assert.ts"
import { noDeclarations } from "#test/support/migrate/kit.ts"
import { shopV1, shopV2, shopV3, shopV3Declared } from "#test/support/unit/deploy/schemas.ts"
import { backendCount, frameOf, type Tapped } from "#test/support/wire-tap.ts"

export const versions = [
	[shopV1, noDeclarations],
	[shopV2, noDeclarations],
	[shopV3, shopV3Declared]
] as const

/** A history of `versions` folders, applied first up to folder `split`, at least the first, then whole. */
interface History {
	readonly versions: number
	readonly split: number
}

/** Every history of one to three versions, each split at every folder from its first to its last. */
export const historyGen: Gen<History> = (source) => {
	const count = source.draw(int(1, versions.length))
	return { versions: count, split: source.draw(int(1, count)) }
}

export type FlightFeature =
	| "every folder in one apply"
	| "a no-transaction file"
	| "the rest of a history after its start"
	| "nothing pending"

/** Whether a schema's ledger exists when a step reads it: absent before its first folder is applied. */
type LedgerAt = "absent" | "installed"

/** The steps a read of the ledger takes: its catalog read, with the step it rides, and its rows' own step where the
 * ledger exists. */
const ledgerSteps = (ledger: LedgerAt): number => (ledger === "installed" ? 1 : 0)

/**
 * The phases of a drift check (adapter/migrate/apply.ts readDrift, driftAlongside), each made of the answers of the one
 * before it, so none can ride another's round trip, and each one flight, its statements pipelined: the catalog's reads
 * of whether the ledger and the proofs exist; the transaction's reads of the installed catalog, with the rows of the
 * ledger and the proofs the first phase found standing sent apart in front of them; and the replay of what no proof
 * proves, which those reads decide, with the transaction's ROLLBACK.
 */
const driftPhases = [
	"whether the ledger and the proofs exist",
	"the installed catalog, the standing ledger's and proofs' rows apart in front",
	"the replay the reads decide, and ROLLBACK"
] as const

/** The steps of a drift check: one round trip per phase (driftPhases), the law of a chain of dependent flights. */
const driftSteps = driftPhases.length

/**
 * The round trips of a transaction that commits (adapter/wire/batch.ts runCommitting): its statements' flight, then its
 * COMMIT alone, written once every answer of the first came and none refused.
 */
const committed = 2

/** The steps an apply ran, as its report says: the survey step, its ledger's rows where the ledger stood before it,
 * each applied folder's files (a transactional file one committed transaction; a no-transaction file one step per
 * statement and a committed transaction for its rows, and before them one for its entry, the folder recorded stopped
 * within it under the ledger's lock, so that no Db runs while its statements run alone and no redraft resumes over
 * them, its folder's row among it where the ledger does not hold the folder yet) or its row alone, a committed
 * transaction, the schema's drift check, the record of its proofs, a committed transaction, once a folder applied
 * changed what they prove, the statement apart that states the schema's tables and indexes counted empty of unknown
 * size (adapter/migrate/statistics.ts sizesUnknown), and the release of its apply lock. */
const stepsOf = (
	target: CommittedTarget,
	report: SchemaApplyReport,
	before: LedgerAt,
	c: { note: (f: FlightFeature) => void }
) => {
	let steps = 1
	for (const applied of report.applied) {
		const folder = defined(
			Option.getOrUndefined(Arr.findFirst(target.folders, (f) => f.name === applied.folder)),
			`the applied folder ${applied.folder}`
		)
		if (folder.files.length === 0) {
			steps += committed
		}
		for (const name of applied.files) {
			const file = defined(
				Option.getOrUndefined(Arr.findFirst(folder.files, (f) => f.name === name)),
				`the applied file ${name}`
			)
			if (file.standing.mode === "apart") {
				c.note("a no-transaction file")
			}
			steps +=
				file.standing.mode === "apart" ? committed + file.statements.length + committed : committed
		}
	}
	if (report.applied.length === 0) {
		c.note("nothing pending")
	}
	return (
		steps + ledgerSteps(before) + driftSteps + (report.applied.length === 0 ? 0 : committed) + 1 + 1
	)
}

/** The apply of `target` on the tapped session, its ledger `before` it as given: its round trips are exactly the steps
 * its report says it ran, and the server refuses none of its statements, an absent ledger read off the catalog. */
export const appliedIn = (
	tapped: Tapped,
	m: MigrationSession,
	target: CommittedTarget,
	before: LedgerAt,
	c: { note: (f: FlightFeature) => void }
) =>
	Effect.gen(function* () {
		const mark = tapped.mark()
		const [report] = yield* applyOnSession(m, [target])
		const window = tapped.since(mark)
		const ran = defined(report, "the schema's report")
		assert.equal(
			window.roundTrips,
			stepsOf(target, ran, before, c),
			`${target.schema}: round trips of the apply`
		)
		assert.equal(
			backendCount(window, "E"),
			0,
			`${target.schema}: no statement of the apply is refused`
		)
		return ran
	})

/** The drift check of `target`'s snapshot alone: its catalog reads, then its transaction's two round trips, framed by
 * its BEGIN and ROLLBACK, ending idle, the server refusing none of its statements. */
export const admittedAlone = (tapped: Tapped, m: MigrationSession, target: CommittedTarget) =>
	Effect.gen(function* () {
		const checked = succeeded(checkTarget(target, m.installation))
		const mark = tapped.mark()
		yield* checkDrift(m, checked, { kind: "read" })
		const window = tapped.since(mark)
		assert.equal(
			window.roundTrips,
			driftSteps,
			"the drift check is its catalog reads, then two round trips of one transaction"
		)
		assert.equal(backendCount(window, "E"), 0, "no statement of the drift check is refused")
		assert.deepEqual(
			frameOf(window),
			{
				kind: "framed",
				isolation: "REPEATABLE READ",
				access: "read write",
				deferrable: false,
				end: "rollback"
			},
			"the drift check's framing"
		)
		assert.deepEqual(
			window.backend.at(-1),
			{ type: "Z", status: "I", sqlstate: "", said: "", fields: new Map() },
			"the drift check ends idle"
		)
	})
