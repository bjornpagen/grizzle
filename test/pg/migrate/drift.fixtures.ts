/** What the drift property of drift.test.ts reads: its case, its features and the walk it hand changes into. */

import { assert } from "@bjornpagen/testing/assert"
import type { Pending, Reached } from "@bjornpagen/testing/features"
import type { Steered } from "@bjornpagen/testing/gen"
import type { Case } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Exit, Option } from "effect"
import type { MigrateError } from "#adapter/migrate/errors.ts"
import { ambientOwner, ordinarySession } from "#test/support/ambient.ts"
import {
	chosenChange,
	exactFaults,
	type Fate,
	type FateFile,
	fateOf,
	type HandChange,
	type HandChangeKind,
	changeFacts,
	handChangeKinds,
	changeStatements,
	handChangesOf,
	repairStatements
} from "#test/support/drift/hand-change.ts"
import { installedSchemas } from "#test/support/install-migrate.ts"
import { parsedKey } from "#test/support/kernel/naming.ts"
import { draftActions, draftFiles, reviewedStatements } from "#test/support/migrate/review.ts"
import {
	planOf,
	type RenamedDraw,
	type RenamedPath,
	versionsOf,
	lawfulWalkDrawGen
} from "#test/support/pg/migrate-gen/support.ts"
import { apply, directory, noFurther, openMigrator } from "#test/support/pg/migrate/support.ts"
import { draftedWalk, fixturesAt, heldAtStep, writeAt } from "#test/support/pg/migrate/walk.ts"
import { pickGen, pickIndex } from "#test/support/pick.ts"
import { Substrate } from "#test/support/substrate/substrate.ts"

/** What a migration did to a hand change: met it, healed it, or left it for the drift check to name. */
type FateKind = Fate["kind"]

export type DriftFeature =
	| `a ${HandChangeKind} ${FateKind}`
	| `a change ${FateKind}`
	| "a change named after two migrations"

/** The situations drift.test.ts requires: every arm surviving a migration, and a hand change met and one healed. */
export const driftSituations: ReadonlyArray<Reached<DriftFeature>> = [
	...Arr.map(handChangeKinds, (kind) => `a ${kind} survives` as const),
	"a change refused",
	"a change healed",
	"a change named after two migrations"
]

/** The fate a case aims its hand change at, from the situation its steering aims at; none, any hand change. */
type Aim = { readonly kind: "any" } | { readonly kind: "fate"; readonly fate: FateKind }

/**
 * A drift case: a walk whose every migration applies (lawfulWalkDrawGen), the step after whose installation the hand change is made (`at`, a pick among the
 * walk's migrations), the hand change's picks (its arm, its target, the role it names) and the fate it is aimed at.
 */
interface DriftCase {
	readonly draw: RenamedDraw
	readonly at: number
	readonly picks: readonly [number, number, number]
	readonly aim: Aim
}

/**
 * A drift case under its steering: while a hand change refused or healed is pending, the case aims its hand change at that fate
 * (chosenChange keeps the hand changes the walk's next migration gives it), else at none. The aim is the sketch, so a kept case
 * runs as drawn.
 */
export const driftCaseSteered: Steered<DriftCase, DriftFeature>["under"] =
	(steering) => (source) => {
		const aimed = (situation: Reached<DriftFeature>): boolean =>
			Option.exists(steering, (pending: Pending<DriftFeature>) => pending.aimed(situation))
		const draw = source.draw(lawfulWalkDrawGen)
		const at = source.draw(pickGen)
		const picks = [source.draw(pickGen), source.draw(pickGen), source.draw(pickGen)] as const
		const aim: Aim = aimed("a change refused")
			? { kind: "fate", fate: "refused" }
			: aimed("a change healed")
				? { kind: "fate", fate: "healed" }
				: { kind: "any" }
		return { draw, at, picks, aim }
	}

/**
 * The files step `k` of the walk's migrations runs, as its drafted plan holds them (planFiles), each with the statements
 * its reviewer leaves (draftActions, reviewedStatements); none where it changes nothing.
 */
const stepFiles = (
	w: Effect.Success<ReturnType<typeof draftedWalk>>,
	k: number
): ReadonlyArray<FateFile> => {
	const step = w.steps[k]
	assert.ok(step !== undefined, `the walk's step ${k}`)
	return Arr.map(draftFiles(step.generated), (file) => ({
		transaction: file.transaction,
		statements: Arr.flatMap(file.drafts, (d) => Arr.flatMap(draftActions(d), reviewedStatements))
	}))
}

/** The mismatches a migration refused at the stage drift names; any other end fails the case. */
const driftedBy = (exit: Exit.Exit<unknown, MigrateError>, what: string) => {
	assert.ok(
		Exit.isFailure(exit),
		`${what}: the migration is refused at the stage drift, not applied clean`
	)
	const failure = exit.pipe(Exit.findErrorOption, Option.getOrThrow)
	assert.equal(failure.reason._tag, "Drifted", `${what}: ${failure.message}`)
	return failure.reason._tag === "Drifted" ? failure.reason.mismatches : []
}

/**
 * A drift case on a walk `p`: the walk installed and migrated step by step as paths.fixtures.ts pathCase runs it; after
 * the installation of step `at`, a hand change drawn among what its schema holds (handChangesOf) is made by hand. From then on each
 * migration's fate for the hand change is predicted from its drafted statements (fateOf) and held exactly:
 *
 * - refused: the migration fails at the statement that meets the hand change, PostgreSQL's refusal of it (StatementFailed with
 *   the arm's SQLSTATE); the hand change repaired, the migration rerun applies, and the step holds its oracle.
 * - healed: the migration applies and its drift check admits the database, and the step holds its oracle.
 * - survives: the migration applies its files and is refused at the stage drift naming exactly the hand change's facts under
 *   the names the migration left it (exactFaults over changeFacts); the hand change persists into the next migration.
 *
 * A hand change that survives the last migration is repaired; the reapply then admits the database, and the last step holds
 * its oracle.
 */
export const driftCase = (p: RenamedPath, c: DriftCase, notes: Case<DriftFeature>) =>
	Effect.scoped(
		Effect.gen(function* () {
			const substrate = yield* Substrate
			const xName = yield* substrate.schema({ create: false, label: "drift_x" })
			const x = parsedKey(xName)
			const login = yield* ambientOwner(
				ordinarySession,
				Arr.dedupe(
					Arr.flatMap(versionsOf(p), (v) => installedSchemas(planOf(v.version, x).installation))
				)
			)
			const m = yield* openMigrator(substrate, login.credentials)
			const w = yield* draftedWalk(p, x)
			const migrations = p.successors.length
			const at = pickIndex(c.at, migrations)
			/** The statements of a hand change or its repair, run as the cluster's superuser; a refusal of one is the case's. */
			const run = (statements: ReadonlyArray<string>) =>
				Effect.forEach(
					statements,
					(s) =>
						substrate.admin.query(s, []).pipe(
							Effect.mapError((e) => new Error(`${s}: ${e.message}`)),
							Effect.orDie
						),
					{ discard: true }
				)
			yield* apply(m, directory(w.steps, 0), noFurther)
			yield* fixturesAt(w, 0)
			for (let k = 0; k < at; k++) {
				yield* writeAt(w, k)
				yield* apply(m, directory(w.steps, k + 1), noFurther)
				yield* fixturesAt(w, k + 1)
				yield* heldAtStep(w, k, m)
			}
			const aimed = (change: HandChange): boolean => {
				switch (c.aim.kind) {
					case "any":
						return true
					case "fate":
						return fateOf(change, stepFiles(w, at + 1)).kind === c.aim.fate
				}
			}
			const changes = yield* handChangesOf(x, w.schema, xName, c.picks[2])
			let made = chosenChange(changes, aimed, [c.picks[0], c.picks[1]])
			yield* run(changeStatements(made))
			for (let k = at; k < migrations; k++) {
				const what = `migration ${k + 1} over the hand change ${made.kind}`
				yield* writeAt(w, k)
				const fate = fateOf(made, stepFiles(w, k + 1))
				notes.note(`a ${made.kind} ${fate.kind}`)
				notes.note(`a change ${fate.kind}`)
				const exit = yield* Effect.exit(apply(m, directory(w.steps, k + 1), noFurther))
				switch (fate.kind) {
					case "refused": {
						assert.ok(
							Exit.isFailure(exit),
							`${what}: the migration meets the change and is refused`
						)
						const failure = exit.pipe(Exit.findErrorOption, Option.getOrThrow)
						const reason = failure.reason
						assert.ok(
							reason._tag === "StatementFailed" &&
								reason.failure._tag === "ServerError" &&
								reason.failure.sqlstate === fate.sqlstate,
							`${what}: refused by PostgreSQL's ${fate.sqlstate} at the statement that meets the change, not ${failure.message}`
						)
						yield* run(repairStatements(fate.change))
						yield* apply(m, directory(w.steps, k + 1), noFurther)
						yield* fixturesAt(w, k + 1)
						yield* heldAtStep(w, k, m)
						return
					}
					case "healed": {
						assert.ok(
							Exit.isSuccess(exit),
							`${what}: the migration heals the change and applies clean, not ${exit.pipe(
								Exit.findErrorOption,
								Option.match({ onNone: () => "a defect", onSome: (e) => e.message })
							)}`
						)
						yield* fixturesAt(w, k + 1)
						yield* heldAtStep(w, k, m)
						return
					}
					case "survives": {
						const faults = exactFaults(driftedBy(exit, what), changeFacts(fate.change))
						assert.deepEqual(faults, [], `${what}: the drift check names exactly the change`)
						yield* fixturesAt(w, k + 1)
						made = fate.change
						if (k > at) {
							notes.note("a change named after two migrations")
						}
					}
				}
			}
			yield* run(repairStatements(made))
			yield* apply(m, directory(w.steps, migrations), noFurther)
			yield* heldAtStep(w, migrations - 1, m)
		})
	)
