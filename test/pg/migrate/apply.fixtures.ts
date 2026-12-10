/** What the property of apply.test.ts reads: its case, the walk it stops, and the state a stop leaves. */

import { indices } from "@bjornpagen/grizzle-text/base/array"
import { ChunkView } from "@bjornpagen/grizzle-text/chunks"
import { assert, defined, unorderedEqual } from "@bjornpagen/testing/assert"
import {
	boolean,
	constant,
	element,
	type Gen,
	int,
	map,
	oneOf,
	type Steered
} from "@bjornpagen/testing/gen"
import type { Case } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Number as Num, Option, String as Str, Struct } from "effect"
import { applyLockKey } from "#adapter/migrate/apply-lock.ts"
import type { AppliedEdit, MigrateError } from "#adapter/migrate/errors.ts"
import type { FolderTexts } from "#adapter/migrate/input.ts"
import { identifierOf, identity } from "#compiler/core/identity.ts"
import type { LedgerState } from "#compiler/deploy/ledger/ledger.ts"
import { folderName, metaFileName } from "#compiler/deploy/render/folder.ts"
import { customMigration, type GenerateResult } from "#compiler/deploy/render/generate.ts"
import { isNoTransaction } from "#compiler/deploy/render/markers.ts"
import { emptyFingerprint } from "#compiler/deploy/snapshot/read.ts"
import { catalogExpr } from "#compiler/sql/print.ts"
import { succeeded } from "#test/support/assert.ts"
import { readCatalog } from "#test/support/catalog/read.ts"
import { chunked, joined } from "#test/support/chunked.ts"
import { firstCodes } from "#test/support/compile.ts"
import { atName, parsedSchemaName } from "#test/support/kernel/naming.ts"
import {
	draftChain,
	draftedAt,
	fromEmpty,
	noDeclarations,
	parsedMigrationName,
	parsedTimestamp
} from "#test/support/migrate/kit.ts"
import {
	type RenamedDraw,
	type RenamedPath,
	lawfulWalkDrawGen
} from "#test/support/pg/migrate-gen/support.ts"
import {
	expectGuard,
	observedLedger,
	observedState,
	ranNothing
} from "#test/support/pg/migrate/ledger-reads.ts"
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
	type TextTarget,
	writtenTexts
} from "#test/support/pg/migrate/support.ts"
import {
	type DraftedWalk,
	draftedWalk,
	fixturesAt,
	heldAtStep,
	writeAt
} from "#test/support/pg/migrate/walk.ts"
import type { RawSession } from "#test/support/substrate/session.ts"
import { ownerSession, Substrate } from "#test/support/substrate/substrate.ts"
import { books1 } from "#test/support/unit/deploy/schemas.ts"

/** How a case stops its migration: interrupted at a lock wait its folder's file holds, or refused by a statement there. */
type Stop = "interrupted" | "failed"

/** The stops, each a situation. */
const stops = ["interrupted", "failed"] as const satisfies ReadonlyArray<Stop>

/** The range a case's point is drawn over (ApplyCase `point`), its last the folder's last point. */
const pointRange = 64

/** Which migration of the walk a case stops: the `offset`-th of those that draft a folder, counted from the first or
 * from the last, modulo how many the drafted walk holds. */
interface StepPick {
	readonly from: "first" | "last"
	readonly offset: number
}

/** How a reviewer's hand may change an applied folder: a file's text, a file deleted, renamed or added, its meta.json
 * edited, or the folder gone. */
const appliedEdits = [
	"edited",
	"missing",
	"renamed",
	"added",
	"meta edited",
	"folder missing"
] as const

type AppliedEditKind = (typeof appliedEdits)[number]

/** The edits that change a file of the folder, so need one. */
const fileEdits: ReadonlyArray<AppliedEditKind> = ["edited", "missing", "renamed"]

/**
 * An apply a case makes at the installation the migrations before its stopped one left, which grizzle refuses before
 * any statement of it runs, or which finds nothing to run: the directory as of a step `back` steps before it (an applied
 * folder missing, or none and the apply up to date); the directory as of the stopped step or a later one drafting a
 * folder (`later`, 0 the stopped one) with the stopped migration's folder left out (short of its snapshot, or a gap); that
 * folder sorted before every applied one; an applied folder edited by hand (`folder`, `file` picks into the applied
 * folders and its files); the schema's apply lock held by another session; an apply by a role that does not own the
 * schema; the folder's first transactional file ending its own transaction; or the applied folders against another
 * schema's snapshot.
 */
type Refusal =
	| { readonly kind: "an earlier directory"; readonly back: number }
	| { readonly kind: "a pending folder left out"; readonly later: number }
	| {
			readonly kind: "an applied folder edited"
			readonly folder: number
			readonly file: number
			readonly edit: AppliedEditKind
	  }
	| {
			readonly kind:
				| "a pending folder sorted early"
				| "the apply lock held"
				| "another role"
				| "a file ending its transaction"
				| "another schema's snapshot"
	  }

/** The most migrations a walk holds (walkSketchGen): a step `back` this far reaches the first version's directory. */
const walkMigrations = 5

/** A pick into a list, taken modulo its length. */
const pickGen = int(0, 0xff)

const refusalGen: Gen<Refusal> = oneOf<Refusal>([
	map(int(0, walkMigrations), (back) => ({ kind: "an earlier directory", back })),
	map(int(0, walkMigrations), (later) => ({ kind: "a pending folder left out", later })),
	(source) => ({
		kind: "an applied folder edited",
		folder: source.draw(pickGen),
		file: source.draw(pickGen),
		edit: source.draw(element(appliedEdits))
	}),
	map(
		element([
			"a pending folder sorted early",
			"the apply lock held",
			"another role",
			"a file ending its transaction",
			"another schema's snapshot"
		] as const),
		(kind) => ({ kind })
	)
])

/** How the custom folder a case applies after its walk ends ends: every file of it run, or its last file failing. */
type Ending = "every file runs" | "the last file fails"

/**
 * The custom folder a case applies over its walk's last snapshot once every migration of it is applied: the ordinals of
 * its files, strictly increasing, as a reviewer may number them (`NN-<words>.sql`, render/folder.ts, skipping some), and
 * how it ends.
 */
interface CustomFolder {
	readonly ordinals: Arr.NonEmptyReadonlyArray<number>
	readonly ending: Ending
}

/** Ordinals strictly increasing, `count` of them: the first drawn by `first`, each after it `step` past the one before. */
const ordinalsOf =
	(
		first: Gen<number>,
		step: Gen<number>,
		count: Gen<number>
	): Gen<Arr.NonEmptyReadonlyArray<number>> =>
	(s) => {
		const out: [number, ...Array<number>] = [s.draw(first)]
		const n = s.draw(count)
		while (out.length < n) {
			out.push(Arr.lastNonEmpty(out) + s.draw(step))
		}
		return out
	}

/** Ordinals that skip some, `count` of them: the first past 1, or each after the first past the one before and one. */
const skipping =
	(count: Gen<number>): Gen<Arr.NonEmptyReadonlyArray<number>> =>
	(s) =>
		s.draw(boolean)
			? s.draw(ordinalsOf(int(2, 4), int(1, 3), count))
			: s.draw(ordinalsOf(constant(1), int(2, 4), count))

const customFolderGen: Gen<CustomFolder> = (s) => ({
	ordinals: s.draw(ordinalsOf(int(1, 3), int(1, 3), int(1, 4))),
	ending: s.draw(boolean) ? "the last file fails" : "every file runs"
})

/**
 * A case: a walk of two to five migrations whose writes are lawful along it, so each migration applies unstopped
 * (lawfulWalkDrawGen), which of its migrations that draft a folder it stops (StepPick), the apply it first makes there
 * that runs nothing (Refusal), how the migration stops, and where in its folder, among its points (stops.ts pointsOf),
 * as a share of them: the pick out of `pointRange`, its last the folder's last point, so every pick names a step and a
 * point; and the custom folder it applies at its end (CustomFolder).
 */
interface ApplyCase {
	readonly draw: RenamedDraw
	readonly step: StepPick
	readonly refusal: Refusal
	readonly stop: Stop
	readonly point: number
	readonly custom: CustomFolder
}

/**
 * The case aimed at each required situation, from a drawn one: a stop of the aimed kind; the folder's last point, past
 * every file but its last, for a resume past a recorded file and the partial folder's absence; the walk's last drafting
 * migration and the first version's directory, which every folder of an earlier drafting migration is missing from; the
 * stopped step's own directory, which holds every applied folder; its folder left out of its own directory, short of
 * its snapshot, and, at the first drafting migration, of a later one's, a gap; and each other refusal by its kind.
 */
const aims = {
	interrupted: (c) => ({ ...c, stop: "interrupted" }),
	failed: (c) => ({ ...c, stop: "failed" }),
	"resumed past a recorded file": (c) => ({ ...c, point: pointRange - 1 }),
	"the partial folder missing refused": (c) => ({ ...c, point: pointRange - 1 }),
	"apply missing an applied folder": (c) => ({
		...c,
		step: { from: "last", offset: 0 },
		refusal: { kind: "an earlier directory", back: walkMigrations }
	}),
	"apply up to date": (c) => ({ ...c, refusal: { kind: "an earlier directory", back: 0 } }),
	"apply short of the snapshot": (c) => ({
		...c,
		refusal: { kind: "a pending folder left out", later: 0 }
	}),
	"apply with a gap": (c) => ({
		...c,
		step: { from: "first", offset: 0 },
		refusal: { kind: "a pending folder left out", later: 1 }
	}),
	"a pending folder sorted before an applied one": (c) => ({
		...c,
		refusal: { kind: "a pending folder sorted early" }
	}),
	"edit an applied file": (c, source) => ({
		...c,
		refusal: {
			kind: "an applied folder edited",
			folder: source.draw(pickGen),
			file: source.draw(pickGen),
			edit: source.draw(element(appliedEdits))
		}
	}),
	busy: (c) => ({ ...c, refusal: { kind: "the apply lock held" } }),
	owner: (c) => ({ ...c, refusal: { kind: "another role" } }),
	"transaction control": (c) => ({ ...c, refusal: { kind: "a file ending its transaction" } }),
	"another schema's folders": (c) => ({ ...c, refusal: { kind: "another schema's snapshot" } }),
	"a folder whose ordinals run from 1 without a gap, recorded whole": (c, source) => ({
		...c,
		custom: {
			ordinals: source.draw(ordinalsOf(constant(1), constant(1), int(1, 3))),
			ending: "every file runs"
		}
	}),
	"a folder whose ordinals skip some, recorded whole": (c, source) => ({
		...c,
		custom: { ordinals: source.draw(skipping(int(1, 3))), ending: "every file runs" }
	}),
	"a folder whose ordinals skip some, stopped at its last file": (c, source) => ({
		...c,
		custom: { ordinals: source.draw(skipping(int(2, 3))), ending: "the last file fails" }
	})
} as const satisfies {
	readonly [F in Feature]?: (c: ApplyCase, source: Parameters<Gen<ApplyCase>>[0]) => ApplyCase
}

/** The situations a case is aimed at (aims), each required. */
export const aimedSituations = Struct.keys(aims)

/**
 * A case under its steering: drawn, then, while the steering aims at a situation, made the case aimed at it (aims).
 */
export const caseSteered: Steered<ApplyCase, Feature>["under"] = (steering) => (source) => {
	const drawn: ApplyCase = {
		draw: source.draw(lawfulWalkDrawGen),
		step: {
			from: source.draw(element(["first", "last"] as const)),
			offset: source.draw(int(0, 4))
		},
		refusal: source.draw(refusalGen),
		stop: source.draw(element(stops)),
		point: source.draw(int(0, pointRange - 1)),
		custom: source.draw(customFolderGen)
	}
	const aimed = Option.flatMap(steering, (pending) =>
		Arr.findFirst(aimedSituations, (situation) => pending.aimed(situation))
	)
	return Option.match(aimed, {
		onNone: () => drawn,
		onSome: (situation) => aims[situation](drawn, source)
	})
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
	| "apply in order"
	| "record before the ledger"
	| "apply missing an applied folder"
	| "apply up to date"
	| "apply short of the snapshot"
	| "apply with a gap"
	| "a pending folder sorted before an applied one"
	| "edit an applied file"
	| "busy"
	| "owner"
	| "transaction control"
	| "another schema's folders"
	| "the partial folder missing refused"
	| "a folder whose ordinals run from 1 without a gap, recorded whole"
	| "a folder whose ordinals skip some, recorded whole"
	| "a folder whose ordinals skip some, stopped at its last file"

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

/** The sessions and drafts a case's refusals use beside the migrator: the session holding the apply lock, a migrator
 * signed in as a role that does not own the schema, and another schema's drafted first folder, never applied. */
interface Others {
	readonly holder: RawSession
	readonly intruder: MigrationSession
	readonly foreign: GenerateResult
}

type MigrationSession = Parameters<typeof apply>[0]

/** `folder` as a reviewer's `edit` leaves it, and the edits grizzle names of it: none of the folder for "folder
 * missing". */
const editedFolder = (
	folder: FolderTexts,
	pick: number,
	edit: AppliedEditKind
): {
	readonly folder: Option.Option<FolderTexts>
	readonly edits: ReadonlyArray<AppliedEdit>
} => {
	/** The file an edit of one changes, picked among the folder's. */
	const target = () => defined(folder.files[pick % folder.files.length], "an applied file")
	const name = folder.name
	switch (edit) {
		case "edited": {
			const file = target()
			return {
				folder: Option.some({
					...folder,
					files: Arr.map(folder.files, (x) =>
						x === file ? { ...x, text: chunked(`${joined(x.text)}\n-- tuned\n`) } : x
					)
				}),
				edits: [{ folder: name, file: file.name, kind: "edited" }]
			}
		}
		case "missing": {
			const file = target()
			return {
				folder: Option.some({ ...folder, files: Arr.filter(folder.files, (x) => x !== file) }),
				edits: [{ folder: name, file: file.name, kind: "missing" }]
			}
		}
		case "renamed": {
			const file = target()
			const renamed = `${Str.slice(0, 3)(file.name)}renamed.sql`
			return {
				folder: Option.some({
					...folder,
					files: Arr.map(folder.files, (x) => (x === file ? { ...x, name: renamed } : x))
				}),
				edits: [
					{ folder: name, file: file.name, kind: "missing" },
					{ folder: name, file: renamed, kind: "added" }
				]
			}
		}
		case "added":
			return {
				folder: Option.some({
					...folder,
					files: [...folder.files, { name: "99-later.sql", text: chunked("SELECT 1;\n") }]
				}),
				edits: [{ folder: name, file: "99-later.sql", kind: "added" }]
			}
		case "meta edited":
			return {
				folder: Option.some({ ...folder, metaText: chunked(`${joined(folder.metaText)}\n`) }),
				edits: [{ folder: name, file: metaFileName, kind: "edited" }]
			}
		case "folder missing":
			return {
				folder: Option.none(),
				edits: [{ folder: name, file: metaFileName, kind: "missing" }]
			}
	}
}

/** Each folder of `folders` a directory of `names` lacks, named missing by its meta.json. */
const missingFrom = (folders: ReadonlyArray<FolderTexts>, names: ReadonlyArray<string>) =>
	Arr.flatMap(folders, (f): ReadonlyArray<AppliedEdit> =>
		names.includes(f.name) ? [] : [{ folder: f.name, file: metaFileName, kind: "missing" }]
	)

/**
 * The refusal `r` made at the walk's step `k`, its migrations up to it applied and its next one, which drafts a
 * folder, not yet begun, noted by what it reaches; each runs nothing (ledger-reads.ts ranNothing) and is refused at its
 * stage, naming what the documented domain says: the directory as of an earlier step is refused at `edited`, naming
 * each applied folder it lacks, or, lacking none, finds the installation up to date and runs nothing; the stopped
 * migration's folder left out of the directory as of its own step or a later one is refused at `order` (short of the
 * snapshot, or a gap); that folder sorted before an applied one at `order`; an applied folder edited at `edited`,
 * naming exactly its edits; the apply lock held at `busy`; another role at `owner`; a file ending its transaction at
 * `input`, at a statement of that file; and another schema's snapshot at `input`.
 */
const refusedThere = (
	w: DraftedWalk,
	k: number,
	r: Refusal,
	drafting: ReadonlyArray<number>,
	m: MigrationSession,
	others: Others,
	notes: Case<Feature>
) =>
	Effect.gen(function* () {
		const schema = w.schema
		const applied = directory(w.steps, k)
		const target = directory(w.steps, k + 1)
		const next = defined(target.folders.at(-1), "the stopped migration's folder")
		const refusedAt = (stage: MigrateError["stage"], by: MigrationSession, attempt: TextTarget) =>
			Effect.map(ranNothing(m, schema, apply(by, attempt, noFurther)), ({ refused }) => {
				assert.equal(refused.stage, stage, refused.message)
				return refused
			})
		const namedEdits = (refused: MigrateError, edits: ReadonlyArray<AppliedEdit>) => {
			const reason = refused.reason
			assert.ok(reason._tag === "AppliedEdited", refused.message)
			unorderedEqual(reason.edits, edits, "the edits named")
		}
		switch (r.kind) {
			case "an earlier directory": {
				const earlier = directory(w.steps, Math.max(0, k - r.back))
				const missing = missingFrom(
					applied.folders,
					Arr.map(earlier.folders, (f) => f.name)
				)
				if (Arr.isReadonlyArrayNonEmpty(missing)) {
					notes.note("apply missing an applied folder")
					const refused = yield* refusedAt("edited", m, earlier)
					namedEdits(refused, missing)
					return
				}
				notes.note("apply up to date")
				const before = yield* observedState(m, schema)
				const report = yield* apply(m, earlier, noFurther)
				assert.deepEqual(report.applied, [], "an apply up to date runs no folder")
				const after = yield* observedState(m, schema)
				assert.deepEqual(after, before, "an apply up to date runs nothing")
				return
			}
			case "a pending folder left out": {
				const later = Arr.filter(drafting, (d) => d > k)
				const at =
					r.later === 0 || !Arr.isReadonlyArrayNonEmpty(later)
						? k
						: defined(later[(r.later - 1) % later.length], "a later drafting migration")
				notes.note(at === k ? "apply short of the snapshot" : "apply with a gap")
				const reaching = directory(w.steps, at + 1)
				yield* refusedAt("order", m, {
					...reaching,
					folders: Arr.filter(reaching.folders, (f) => f.name !== next.name)
				})
				return
			}
			case "a pending folder sorted early": {
				notes.note("a pending folder sorted before an applied one")
				const early = folderName(parsedTimestamp("20000101000000"), parsedMigrationName("early"))
				yield* refusedAt("order", m, {
					...target,
					folders: [...applied.folders, { ...next, name: early }]
				})
				return
			}
			case "an applied folder edited": {
				notes.note("edit an applied file")
				/** The applied folders the edit can make: those holding a file, for an edit of one; a folder of none (the
				 * ledger's alone, render/folder.ts) has none to change. The first install's folder holds its files. */
				const editable = Arr.filter(
					applied.folders,
					(f) => !Arr.contains(fileEdits, r.edit) || Arr.isReadonlyArrayNonEmpty(f.files)
				)
				const folder = defined(editable[r.folder % editable.length], "an applied folder")
				const edited = editedFolder(folder, r.file, r.edit)
				const refused = yield* refusedAt("edited", m, {
					...applied,
					folders: Arr.flatMap(applied.folders, (f) =>
						f === folder ? Option.toArray(edited.folder) : [f]
					)
				})
				namedEdits(refused, edited.edits)
				return
			}
			case "the apply lock held": {
				notes.note("busy")
				const lock = catalogExpr(applyLockKey(schema)).text
				yield* others.holder.values(`SELECT pg_catalog.pg_advisory_lock(${lock})`, [])
				yield* Effect.ensuring(
					refusedAt("busy", m, target),
					Effect.ignore(others.holder.values(`SELECT pg_catalog.pg_advisory_unlock(${lock})`, []))
				)
				return
			}
			case "another role":
				notes.note("owner")
				yield* refusedAt("owner", others.intruder, target)
				return
			case "a file ending its transaction": {
				notes.note("transaction control")
				const file = defined(
					Option.getOrUndefined(
						Arr.findFirst(next.files, (f) => !isNoTransaction(new ChunkView(f.text)))
					),
					"a transactional file of the stopped migration's folder"
				)
				const refused = yield* refusedAt("input", m, {
					...target,
					folders: [
						...applied.folders,
						{
							...next,
							files: Arr.map(next.files, (x) =>
								x === file ? { ...x, text: chunked(`${joined(x.text)}\nCOMMIT;\n`) } : x
							)
						}
					]
				})
				const place = refused.place
				assert.ok(
					place.kind === "statement" && place.file === file.name,
					`refused at a statement of the file that ends its transaction: ${refused.message}`
				)
				return
			}
			case "another schema's snapshot":
				notes.note("another schema's folders")
				yield* refusedAt("input", m, {
					snapshot: others.foreign.snapshot,
					folders: applied.folders
				})
				return
		}
	})

/**
 * An apply of a custom folder sorted before the walk's first, over the empty snapshot, then the first folder: refused at
 * `record`, as the folder would record before the ledger exists, and the schema the first file created rolled back.
 */
const recordedBeforeTheLedger = (w: DraftedWalk, m: MigrationSession, notes: Case<Feature>) =>
	Effect.gen(function* () {
		notes.note("record before the ledger")
		const substrate = yield* Substrate
		const first = directory(w.steps, 0)
		const early = succeeded(
			customMigration({
				snapshot: { ...first.snapshot, fingerprint: emptyFingerprint(w.schema) },
				name: parsedMigrationName("too_early"),
				timestamp: parsedTimestamp("20000101000000")
			})
		)
		const e = yield* refusal(
			apply(m, { ...first, folders: [writtenTexts(early), ...first.folders] }, noFurther)
		)
		assert.equal(e.stage, "record", e.message)
		const catalog = yield* readCatalog(substrate.admin, [w.schema])
		assert.equal(catalog.kind, "absent", "the schema the first file created rolled back")
	})

/** A file's name of `ordinal`, as a reviewer adds one: `NN-step.sql`. */
const stepName = (ordinal: number): string => `${Str.padStart(2, "0")(String(ordinal))}-step.sql`

/**
 * The custom folder `c` over the walk's last snapshot, its files each `SELECT 1` but, where it fails, its last, the
 * failing statement, applied after every migration of the walk: refused at its last file where it fails. The head's
 * rule restated: a folder is complete once its last file is recorded, whichever ordinals its files take. Whole, the
 * ledger records it complete and the guard admits a Db at the target; stopped past its first file, the ledger holds it
 * partial with its files before the last recorded, and the guard refuses every Db; stopped at its one file, nothing of
 * it is recorded and the guard admits a Db at the target.
 */
const customApplied = (
	w: DraftedWalk,
	m: MigrationSession,
	c: CustomFolder,
	another: string,
	notes: Case<Feature>
) =>
	Effect.gen(function* () {
		const ended = directory(w.steps, w.steps.length - 1)
		const last = Arr.lastNonEmpty(c.ordinals)
		const stops = c.ending === "the last file fails"
		const custom = succeeded(
			customMigration({
				snapshot: ended.snapshot,
				name: parsedMigrationName("ordinals"),
				timestamp: draftedAt(w.steps.length + 1)
			})
		)
		const folder: FolderTexts = {
			name: custom.name,
			metaText: custom.metaText,
			files: Arr.map(c.ordinals, (n) => ({
				name: stepName(n),
				text: chunked(stops && n === last ? `${failingStatement};\n` : "SELECT 1;\n")
			}))
		}
		const target: TextTarget = { ...ended, folders: [...ended.folders, folder] }
		if (stops) {
			const e = yield* refusal(apply(m, target, noFurther))
			assert.ok(e.stage === "statement", e.message)
			const place = e.place
			assert.ok(
				(place.kind === "file" || place.kind === "statement") && place.file === stepName(last),
				"the failing file, the custom folder's last"
			)
		} else {
			yield* apply(m, target, noFurther)
		}
		const ledger = yield* observedLedger(m, w.schema)
		const recorded = stops ? c.ordinals.slice(0, -1) : c.ordinals
		const unfinished = stops && recorded.length > 0
		assert.equal(ledger.latest, ended.snapshot.fingerprint, "the ledger's latest target")
		assert.deepEqual(
			partialOf(ledger),
			unfinished
				? { kind: "partial", folder: folder.name, done: [...recorded] }
				: { kind: "clean" },
			"the ledger's partial folder: the custom folder stopped past its first file, its files before the last recorded"
		)
		assert.deepEqual(
			Arr.map(ledger.complete, (f) => f.folder),
			Arr.map(stops ? ended.folders : target.folders, (f) => f.name),
			"the folders the ledger records complete"
		)
		yield* expectGuard(
			w.schema,
			{ kind: unfinished ? "migrating" : "at", latest: ended.snapshot.fingerprint },
			another
		)
		const gapless = Arr.every(c.ordinals, (n, i) => n === i + 1)
		if (gapless && !stops) {
			notes.note("a folder whose ordinals run from 1 without a gap, recorded whole")
		}
		if (!gapless && !stops) {
			notes.note("a folder whose ordinals skip some, recorded whole")
		}
		if (!gapless && unfinished) {
			notes.note("a folder whose ordinals skip some, stopped at its last file")
		}
	})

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
			const elsewhere = yield* substrate.schema({ create: false, label: "apply_elsewhere" })
			const intruderRole = yield* substrate.role(elsewhere, "intruder")
			const intruder = yield* openMigrator(substrate, intruderRole)
			const foreignSchema = yield* substrate.schema({ create: false, label: "apply_other" })
			const foreign = defined(
				draftChain(
					[
						{
							desc: books1,
							options: {
								schema: atName(foreignSchema),
								logins: [],
								extensions: [],
								codes: firstCodes
							},
							declared: noDeclarations
						}
					],
					fromEmpty
				)[0],
				"another schema's first folder"
			)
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
					notes.note("apply in order")
					yield* writeAt(w, j)
					yield* apply(m, directory(w.steps, j + 1), noFurther)
					yield* reached(directory(w.steps, j + 1))
					yield* fixturesAt(w, j + 1)
					yield* heldAtStep(w, j, m)
				})
			yield* recordedBeforeTheLedger(w, m, notes)
			yield* apply(m, directory(w.steps, 0), noFurther)
			yield* reached(directory(w.steps, 0))
			yield* fixturesAt(w, 0)
			if (!Arr.isReadonlyArrayNonEmpty(drafting)) {
				for (const j of p.successors.keys()) {
					yield* migrated(j)
				}
				yield* customApplied(w, m, c.custom, another, notes)
				return
			}
			const offset = c.step.offset % drafting.length
			const k = defined(
				drafting[c.step.from === "first" ? offset : drafting.length - 1 - offset],
				"the picked migration"
			)
			for (const j of indices(k)) {
				yield* migrated(j)
			}
			yield* writeAt(w, k)
			yield* refusedThere(w, k, c.refusal, drafting, m, { holder, intruder, foreign }, notes)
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
			if (state.kind === "partial") {
				notes.note("the partial folder missing refused")
				const { refused } = yield* ranNothing(m, schema, apply(m, directory(w.steps, k), noFurther))
				assert.equal(refused.stage, "edited", refused.message)
				const reason = refused.reason
				assert.ok(reason._tag === "AppliedEdited", refused.message)
				assert.deepEqual(
					reason.edits,
					[{ folder: folder.name, file: metaFileName, kind: "missing" }],
					"the partial folder named missing"
				)
			}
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
			yield* customApplied(w, m, c.custom, another, notes)
		})
	)
