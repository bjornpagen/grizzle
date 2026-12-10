/** What the property of apply.test.ts reads: its case, the walk it stops, and the state a stop leaves. */

import { indices } from "@bjornpagen/grizzle-text/base/array"
import { ChunkView } from "@bjornpagen/grizzle-text/chunks"
import { assert, defined } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { element, int, type Steered } from "@bjornpagen/testing/gen"
import type { Case } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Number as Num, Option } from "effect"
import type { FolderTexts } from "#adapter/migrate/input.ts"
import { identifierOf, identity } from "#compiler/core/identity.ts"
import type { LedgerState } from "#compiler/deploy/ledger/ledger.ts"
import { isNoTransaction } from "#compiler/deploy/render/markers.ts"
import { emptyFingerprint } from "#compiler/deploy/snapshot/read.ts"
import { parsedSchemaName } from "#test/support/kernel/naming.ts"
import {
	type RenamedDraw,
	type RenamedPath,
	lawfulWalkDrawGen
} from "#test/support/pg/migrate-gen/support.ts"
import { expectGuard, observedLedger } from "#test/support/pg/migrate/ledger-reads.ts"
import {
	failingStatement,
	interruptedApply,
	type Point,
	pointsOf,
	stoppedFolder,
	waitingStatement
} from "#test/support/pg/migrate/stops.ts"
import {
	apply,
	directory,
	noFurther,
	openMigrator,
	refusal,
	type TextTarget
} from "#test/support/pg/migrate/support.ts"
import { draftedWalk, fixturesAt, heldAtStep, writeAt } from "#test/support/pg/migrate/walk.ts"
import { ownerSession, Substrate } from "#test/support/substrate/substrate.ts"

/** How a case stops its migration: interrupted at a lock wait its folder's file holds, or refused by a statement there. */
type Stop = "interrupted" | "failed"

/** The stops, each a situation. */
export const stops = ["interrupted", "failed"] as const satisfies ReadonlyArray<Stop>

/** The range a case's point is drawn over (ApplyCase `point`), its last the folder's last point. */
const pointRange = 64

/**
 * A case: a walk of two to five migrations whose writes are lawful along it, so each migration applies unstopped
 * (lawfulWalkDrawGen), how one of its migrations stops, which one, among the steps that
 * draft a folder (taken modulo what the drafted walk holds), and where in its folder, among its points (stops.ts
 * pointsOf), as a share of them: the pick out of `pointRange`, its last the folder's last point, so every pick names a
 * step and a point.
 */
interface ApplyCase {
	readonly draw: RenamedDraw
	readonly stop: Stop
	readonly step: number
	readonly point: number
}

/**
 * A case under its steering: a case of the stop the steering aims at while it is pending, else of a drawn stop; its walk
 * and its picks drawn either way.
 */
export const caseSteered: Steered<ApplyCase, Feature>["under"] = (steering) => (source) => {
	/** A resume past a recorded file is aimed at the folder's last point, after every file but its last. */
	const aimed = (situation: Reached<Feature>): boolean =>
		Option.exists(steering, (pending) => pending.aimed(situation))
	const stop: Stop = aimed("interrupted")
		? "interrupted"
		: aimed("failed")
			? "failed"
			: source.draw(element(stops))
	return {
		draw: source.draw(lawfulWalkDrawGen),
		stop,
		step: source.draw(int(0, 4)),
		point: aimed("resumed past a recorded file")
			? pointRange - 1
			: source.draw(int(0, pointRange - 1))
	}
}

export type Feature =
	| Stop
	| "stopped before a file"
	| "stopped inside a no-transaction file"
	| "stopped after a no-transaction file"
	| "resumed a partial folder"
	| "resumed past a recorded file"
	| "resumed a folder no file of which committed"
	| "a later migration after the resumed one"

/**
 * What a stop leaves of the ledger (see stops.ts): the folder unfinished, with the files before the point recorded,
 * where a file of it was recorded or a no-transaction file of it began (`partial`); otherwise every folder as it stood
 * (`clean`), the folder no row of the ledger's.
 */
type ApplyState =
	| { readonly kind: "clean" }
	| { readonly kind: "partial"; readonly folder: string; readonly files: number }

/** The state a stop at `point` of `folder` leaves (ApplyState). */
const stateAfter = (folder: FolderTexts, point: Point): ApplyState => {
	const file = defined(folder.files[point.ordinal - 1], "the stopped file")
	return point.ordinal > 1 || isNoTransaction(new ChunkView(file.text))
		? { kind: "partial", folder: folder.name, files: point.ordinal - 1 }
		: { kind: "clean" }
}

/** The ledger's partial folder as ApplyState reads it: its name and the ordinals it recorded; none where it holds none. */
const partialOf = (state: LedgerState) =>
	state.kind === "partial"
		? {
				kind: "partial" as const,
				folder: state.partial.folder,
				done: Arr.map(state.partial.completed, (f) => f.ordinal)
			}
		: { kind: "clean" as const }

/** What ApplyState claims the ledger reads as (partialOf). */
const claimed = (state: ApplyState) => {
	switch (state.kind) {
		case "clean":
			return { kind: "clean" as const }
		case "partial":
			return {
				kind: "partial" as const,
				folder: state.folder,
				done: Arr.map(indices(state.files), Num.increment)
			}
	}
}

/** The note of where a point stands. */
const pointFeature = (point: Point): Feature => {
	switch (point.at) {
		case "before":
			return "stopped before a file"
		case "within":
			return "stopped inside a no-transaction file"
		case "after":
			return "stopped after a no-transaction file"
	}
}

/**
 * One case: the walk drafted into a schema of its own, its first version installed, then each migration as an
 * application deploys it (walk.ts), the facts written before it and the step held to its oracle after it (heldAtStep),
 * until the picked one, which is stopped as the case says at its picked point (stops.ts): interrupted while its waiting
 * statement waits on a holder's lock, the apply ending as its interruption alone with nothing of it left running and its
 * lock free (interruptedApply); or refused at the failing statement, StatementFailed at that file with its SQLSTATE.
 * Then the ledger is read as the runner reads it, and holds the state the stop leaves (ApplyState), its latest target
 * unchanged; the same migration, unstopped, resumes it, running the folder's files from its first unrecorded one, and
 * its end is an unstopped migration's: the step held to its oracle. The walk's later migrations follow, each held.
 */
export const applyCase = (p: RenamedPath, c: ApplyCase, notes: Case<Feature>) =>
	Effect.scoped(
		Effect.gen(function* () {
			const substrate = yield* Substrate
			const allocated = yield* substrate.schema({ create: false, label: "apply" })
			const schema = identifierOf(identity.schema(parsedSchemaName(allocated)))
			const w = yield* draftedWalk(p, allocated)
			const m = yield* openMigrator(substrate, substrate.owner)
			const holder = yield* substrate.session({ ...ownerSession(), label: "apply lock holder" })
			/** The migrations that draft a folder of a file at least, a point to stop at, by the index of their step: a folder
			 * of none (the ledger's alone, render/folder.ts) runs no statement. */
			const drafting = Arr.filter([...p.successors.keys()], (k) => {
				const step = defined(w.steps[k + 1], "a drafted step")
				const folders = directory(w.steps, k + 1).folders
				return (
					step.generated.change !== "none" &&
					Arr.isReadonlyArrayNonEmpty(folders) &&
					Arr.isReadonlyArrayNonEmpty(pointsOf(Arr.lastNonEmpty(folders)))
				)
			})
			/** A fingerprint the ledger never reaches, at which the guard refuses every Db. */
			const another = emptyFingerprint(schema)
			/** The ledger read back, its rows strictly, holds `target` complete, and the guard admits a Db there alone. */
			const reached = (target: TextTarget) =>
				Effect.gen(function* () {
					const ledger = yield* observedLedger(m, schema)
					const latest = target.snapshot.fingerprint
					assert.deepEqual(
						{ kind: ledger.kind, latest: ledger.latest },
						{ kind: "complete", latest },
						"the ledger records the target complete"
					)
					yield* expectGuard(schema, { kind: "at", latest }, another)
				})
			const migrated = (j: number) =>
				Effect.gen(function* () {
					yield* writeAt(w, j)
					yield* apply(m, directory(w.steps, j + 1), noFurther)
					yield* reached(directory(w.steps, j + 1))
					yield* fixturesAt(w, j + 1)
					yield* heldAtStep(w, j, m)
				})
			yield* apply(m, directory(w.steps, 0), noFurther)
			yield* reached(directory(w.steps, 0))
			yield* fixturesAt(w, 0)
			if (!Arr.isReadonlyArrayNonEmpty(drafting)) {
				for (const j of p.successors.keys()) {
					yield* migrated(j)
				}
				return
			}
			const k = defined(drafting[c.step % drafting.length], "the picked migration")
			for (const j of indices(k)) {
				yield* migrated(j)
			}
			yield* writeAt(w, k)
			const target = directory(w.steps, k + 1)
			const folder = Arr.lastNonEmpty(
				Arr.isReadonlyArrayNonEmpty(target.folders)
					? target.folders
					: assert.fail("the stopped migration's directory holds its folder")
			)
			const points = pointsOf(folder)
			const point = defined(
				points[Math.floor((c.point * points.length) / pointRange)],
				"a point of the folder"
			)
			notes.note(pointFeature(point))
			const stopped = stoppedFolder(
				folder,
				point,
				c.stop === "interrupted" ? waitingStatement : failingStatement
			)
			const stopping: TextTarget = {
				...target,
				folders: [...Arr.dropRight(target.folders, 1), stopped.folder]
			}
			const before = yield* observedLedger(m, schema)
			notes.note(c.stop)
			if (c.stop === "interrupted") {
				yield* interruptedApply(holder, substrate.owner, schema, stopping, Effect.void)
			} else {
				const e = yield* refusal(apply(m, stopping, noFurther))
				assert.equal(e.stage, "statement", e.message)
				const place = e.place
				assert.ok(
					(place.kind === "file" || place.kind === "statement") && place.file === stopped.file,
					`refused at the stopped file ${stopped.file}: ${e.message}`
				)
				assert.ok(
					e.server.by === "server" && e.server.error.sqlstate === "22012",
					`refused by the failing statement: ${e.message}`
				)
			}
			const state = stateAfter(folder, point)
			const after = yield* observedLedger(m, schema)
			assert.equal(after.latest, before.latest, "the stop leaves the ledger's latest target")
			assert.deepEqual(
				partialOf(after),
				claimed(state),
				"the ledger holds the state the stop leaves"
			)
			yield* expectGuard(
				schema,
				{ kind: state.kind === "partial" ? "migrating" : "at", latest: before.latest },
				another
			)
			const report = yield* apply(m, target, noFurther)
			const resumed = state.kind === "partial"
			notes.note(
				resumed ? "resumed a partial folder" : "resumed a folder no file of which committed"
			)
			if (state.kind === "partial" && state.files > 0) {
				notes.note("resumed past a recorded file")
			}
			assert.deepEqual(
				report.applied,
				[
					{
						folder: folder.name,
						files: Arr.map(Arr.drop(folder.files, resumed ? state.files : 0), (f) => f.name),
						resumed
					}
				],
				"the rerun runs the folder from its first unrecorded file"
			)
			yield* reached(target)
			yield* fixturesAt(w, k + 1)
			yield* heldAtStep(w, k, m)
			for (const j of Arr.filter([...p.successors.keys()], (j) => j > k)) {
				notes.note("a later migration after the resumed one")
				yield* migrated(j)
			}
		})
	)
