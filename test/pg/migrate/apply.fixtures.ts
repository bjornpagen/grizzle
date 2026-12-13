/** What the property of apply.test.ts reads: its case, the walk it stops, and the state a stop leaves. */

import { indices } from "@bjornpagen/grizzle-text/base/array"
import { ChunkView } from "@bjornpagen/grizzle-text/chunks"
import {
	assert,
	assertVariant,
	defined,
	nonEmpty,
	unorderedEqual
} from "@bjornpagen/testing/assert"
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
import {
	Array as Arr,
	Effect,
	Formatter,
	Number as Num,
	Option,
	String as Str,
	Struct
} from "effect"
import type { DriftMismatch } from "#adapter/admission/drift.ts"
import { applyLockKey } from "#adapter/migrate/apply-lock.ts"
import type { AppliedEdit, MigrateError } from "#adapter/migrate/errors.ts"
import type { FolderTexts } from "#adapter/migrate/input.ts"
import { identifierOf, identity, internalsSchema } from "#compiler/core/identity.ts"
import { sha256ChunksHex } from "#compiler/core/sha256.ts"
import { sqlstates } from "#compiler/core/sqlstate.ts"
import { quoteIdent } from "#compiler/core/text.ts"
import { trusted } from "#compiler/core/trusted.ts"
import { type AbandonedSchema, draftedStatements } from "#compiler/deploy/diff/plan.ts"
import type { LedgerState } from "#compiler/deploy/ledger/ledger.ts"
import { folderName, metaFileName } from "#compiler/deploy/render/folder.ts"
import { customMigration, type GenerateResult } from "#compiler/deploy/render/generate.ts"
import { findMarkers, isNoTransaction } from "#compiler/deploy/render/markers.ts"
import { emptyFingerprint } from "#compiler/deploy/snapshot/read.ts"
import type { DeploySnapshot } from "#compiler/deploy/snapshot/types.ts"
import { lawsOfConstraint } from "#compiler/ir/products.ts"
import { catalogExpr, commandsOf } from "#compiler/sql/print.ts"
import { succeeded } from "#test/support/assert.ts"
import { type Catalog, readCatalog } from "#test/support/catalog/read.ts"
import { chunked, joined } from "#test/support/chunked.ts"
import { firstCodes } from "#test/support/compile.ts"
import { atName, parsedSchemaName } from "#test/support/kernel/naming.ts"
import {
	draftChain,
	draftedAt,
	fromEmpty,
	fromEmptyBeside,
	generate,
	noDeclarations,
	parsedMigrationName,
	parsedOrdinal
} from "#test/support/migrate/kit.ts"
import type { PgConnection } from "#test/support/pg.ts"
import {
	containedFieldDraw,
	declarationsAlong,
	fieldAddedDraw,
	judgedContainmentBreak,
	judgedContainmentDraw,
	keyAddedDraw,
	lawfulWalkDrawGen,
	type RenamedDraw,
	type RenamedPath,
	versionsOf
} from "#test/support/pg/migrate-gen/support.ts"
import {
	expectGuard,
	runOf,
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

/**
 * The folder a case resumes its stopped migration with: as drafted and reviewed, or with its meta.json edited, a
 * redraft of the folder under its name, which a partial folder resumes under only where its started draft stopped
 * before a file running outside a transaction (deploy/ledger/decide.ts decideFolder `withinFile`), the ledger recording
 * it, so every later directory holds it so.
 */
type Resume = "as drafted" | "its meta.json edited"

const resumes = ["as drafted", "its meta.json edited"] as const satisfies ReadonlyArray<Resume>

/** The range a case's point is drawn over (PointPick `share`), its last the folder's last point. */
const pointRange = 64

/** Where in its folder a case stops: at a share of its points, out of `pointRange`, its last the folder's last point; or
 * at its first point of a kind (stops.ts Point `at`), which an aim pairs with a walk whose folder holds one. */
type PointPick =
	| { readonly kind: "share"; readonly share: number }
	| { readonly kind: "first"; readonly at: Point["at"] }

/** The folder's last point. */
const lastPoint: PointPick = { kind: "share", share: pointRange - 1 }

/** The point `pick` names among `points`. */
const pointAt = (points: ReadonlyArray<Point>, pick: PointPick): Point => {
	switch (pick.kind) {
		case "share":
			return defined(
				points[Math.floor((pick.share * points.length) / pointRange)],
				"a point of the folder"
			)
		case "first":
			return defined(
				Option.getOrUndefined(Arr.findFirst(points, (x) => x.at === pick.at)),
				`a point ${pick.at} a file of the folder`
			)
	}
}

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
 * schema; the folder's first transactional file ending its own transaction; the applied folders against another
 * schema's snapshot; the stopped migration's folder as drafted, unreviewed; or, after the applied folders, a custom data
 * step that breaks a law the installation holds at the COMMIT (judgedContainmentBreak, aimed with the walk whose
 * version it breaks, judgedContainmentDraw).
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
				| "the stopped folder unreviewed"
				| "a data step breaking a deferred law"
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
			"another schema's snapshot",
			"the stopped folder unreviewed"
		] as const),
		(kind) => ({ kind })
	)
])

/** How the custom folder a case applies after its walk ends ends: every file of it run, or its last file failing. */
type Ending = "every file runs" | "the last file fails"

/**
 * The hand edits a reviewer may make of the custom folder, each with its documented outcome: one that reaches the
 * snapshot's state by another route (a comment, a statement with no effect, a scratch index built and dropped) is
 * admitted; one that changes it is refused at `drift` after its files committed, by the mismatch drift names it
 * (adapter/admission/drift.ts DriftMismatch): an index the snapshot does not hold, `unexpected`; a privilege the
 * snapshot grants revoked, on a table or a function's EXECUTE, `missing`; and an object the snapshot holds stated anew
 * under its name, `differs`: an index rebuilt over one column more, a CHECK's predicate rewritten, a validated
 * constraint added again NOT VALID. A reviewer edits a custom folder's statements, so none is a drafted file's slot
 * rewritten (render/folder.ts recordedStanding), which `input` refuses before drift is reached.
 */
const handEditOutcomes = {
	"a comment": "admitted",
	"a statement with no effect": "admitted",
	"a scratch index built and dropped": "admitted",
	"an extra index": "unexpected",
	"a grant narrowed": "missing",
	"an EXECUTE grant deleted": "missing",
	"an index widened": "differs",
	"a CHECK rewritten": "differs",
	"a constraint left NOT VALID": "differs"
} as const satisfies Readonly<Record<string, "admitted" | DriftMismatch["kind"]>>

type HandEditKind = keyof typeof handEditOutcomes

/** The outcome of every custom folder's edit, none admitted as the folder is. */
const outcomes = { none: "admitted", ...handEditOutcomes } as const

const handEdits = Struct.keys(handEditOutcomes)

/** The kinds every walk's catalog can make: an index no constraint backs, which "an index widened" rebuilds, is only a
 * walk's holding a foreign key no key leads, which its aim draws (containedFieldDraw). */
const everyWalkMakes = nonEmpty(
	Arr.filter(handEdits, (kind) => kind !== "an index widened"),
	"a kind every walk makes"
)

/** A reviewer's hand edit of the custom folder (handEditOutcomes), appended to the file `file` picks, over the object
 * `object` picks among the catalog's of its kind and its part `part` picks (handEditText); or none. */
type HandEdit =
	| { readonly kind: "none" }
	| {
			readonly kind: HandEditKind
			readonly file: number
			readonly object: number
			readonly part: number
	  }

const handEditOf =
	(kind: Gen<HandEditKind>): Gen<HandEdit> =>
	(s) => ({
		kind: s.draw(kind),
		file: s.draw(pickGen),
		object: s.draw(pickGen),
		part: s.draw(pickGen)
	})

const handEditGen: Gen<HandEdit> = oneOf<HandEdit>([
	constant({ kind: "none" }),
	handEditOf(element(everyWalkMakes))
])

/** The feature a hand edit reaches: admitted where it reaches the snapshot's state, refused where it changes it. */
const handEditFeature = (kind: HandEditKind) =>
	`${kind} ${handEditOutcomes[kind] === "admitted" ? "admitted" : "refused"}` as const

type HandEditFeature = ReturnType<typeof handEditFeature>

/**
 * The custom folder a case applies over its walk's last snapshot once every migration of it is applied: the ordinals of
 * its files, strictly increasing, as a reviewer may number them (`NN-<words>.sql`, render/folder.ts, skipping some),
 * how it ends, and a reviewer's hand edit of it.
 */
interface CustomFolder {
	readonly ordinals: Arr.NonEmptyReadonlyArray<number>
	readonly ending: Ending
	readonly edit: HandEdit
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
	ending: s.draw(boolean) ? "the last file fails" : "every file runs",
	edit: s.draw(handEditGen)
})

/**
 * How a case's first install runs: as drafted, or stopped at a reviewer's file after its drafted ones, every drafted
 * file of it recorded, Publish's statements of several commands among them, and resumed redrafted, its meta.json
 * edited, a folder every later directory holds so (firstHeld). A drawn case runs it as drafted, which draws nothing, so
 * the tapes kept before the stop stand; the aim at a redraft resumed past a statement of several commands stops it.
 */
type FirstInstall = "as drafted" | "stopped past its drafted files"

/**
 * A case: a walk of two to five migrations whose writes are lawful along it, so each migration applies unstopped
 * (lawfulWalkDrawGen), which of its migrations that draft a folder it stops (StepPick), the apply it first makes there
 * that runs nothing (Refusal), how the migration stops, and where in its folder, among its points (stops.ts pointsOf),
 * as a share of them: the pick out of `pointRange`, its last the folder's last point, so every pick names a step and a
 * point; which file the ledger recorded of the folder it stops it edits by hand once the stop leaves the folder partial
 * (`recorded`, a pick among them); how it resumes the folder (Resume); and the custom folder it applies at its end
 * (CustomFolder).
 */
interface ApplyCase {
	readonly draw: RenamedDraw
	readonly step: StepPick
	readonly refusal: Refusal
	readonly stop: Stop
	readonly point: PointPick
	readonly recorded: number
	readonly resume: Resume
	readonly custom: CustomFolder
	readonly first: FirstInstall
}

/** The case aimed at a hand edit of `kind`: its custom folder edited so, every file of it run, at the walk of a contained
 * field, whose catalog holds an object every kind edits, an index no constraint backs among them (everyWalkMakes). */
const handEditAimed =
	(kind: HandEditKind) =>
	(c: ApplyCase, source: Parameters<Gen<ApplyCase>>[0]): ApplyCase => ({
		...c,
		draw: containedFieldDraw,
		custom: {
			...c.custom,
			ending: "every file runs",
			edit: source.draw(handEditOf(constant(kind)))
		}
	})

/** Where a point stands, as a note reads it. */
const pointWhere = {
	before: "before a file",
	within: "inside a no-transaction file",
	after: "after a no-transaction file"
} as const satisfies Readonly<Record<Point["at"], string>>

/** The note of a stop at a point: how it stops, and where. */
const stoppedFeature = (stop: Stop, at: Point["at"]) => `${stop} ${pointWhere[at]}` as const

type StoppedFeature = ReturnType<typeof stoppedFeature>

/** The case aimed at each stop at each kind of point: the stop, at the first point of that kind, a point before a file
 * at any walk's, one inside or after a no-transaction file at the walk whose migration builds an index concurrently. */
const stoppedAt =
	(stop: Stop, at: Point["at"]) =>
	(c: ApplyCase): ApplyCase => ({
		...c,
		stop,
		point: { kind: "first", at },
		...(at === "before" ? {} : { draw: keyAddedDraw, step: { from: "first", offset: 0 } })
	})

const stoppedAims = {
	"interrupted before a file": stoppedAt("interrupted", "before"),
	"interrupted inside a no-transaction file": stoppedAt("interrupted", "within"),
	"interrupted after a no-transaction file": stoppedAt("interrupted", "after"),
	"failed before a file": stoppedAt("failed", "before"),
	"failed inside a no-transaction file": stoppedAt("failed", "within"),
	"failed after a no-transaction file": stoppedAt("failed", "after")
} as const satisfies { readonly [F in StoppedFeature]: (c: ApplyCase) => ApplyCase }

/**
 * The case aimed at each required situation, from a drawn one: a stop of the aimed kind; the folder's last point, past
 * every file but its last, for a resume past a recorded file and the partial folder's absence; the walk's last drafting
 * migration and the first version's directory, which every folder of an earlier drafting migration is missing from; the
 * stopped step's own directory, which holds every applied folder; its folder left out of its own directory, short of
 * its snapshot, and, at the first drafting migration, of a later one's, a gap; the stopped folder unreviewed at the walk
 * whose first migration adds a field to a populated relation, a placeholder, or adds a relation alone, no marker; the
 * data step at the walk whose first version holds the law it breaks; each other refusal by its kind; each hand edit of
 * the custom folder, every file of it run; and the first install unreviewed beside an abandoned schema, a loss, which
 * every case makes.
 */
const aims = {
	"resumed past a recorded file": (c) => ({ ...c, point: lastPoint }),
	"the partial folder missing refused": (c) => ({ ...c, point: lastPoint }),
	"a recorded file of the partial folder edited refused": (c) => ({ ...c, point: lastPoint }),
	"a redraft resumed past a recorded file": (c) => ({
		...c,
		draw: fieldAddedDraw,
		step: { from: "first", offset: 0 },
		point: lastPoint,
		resume: "its meta.json edited"
	}),
	"a redraft of a folder stopped within a no-transaction file refused": (c) => ({
		...c,
		draw: keyAddedDraw,
		step: { from: "first", offset: 0 },
		point: { kind: "first", at: "after" },
		resume: "its meta.json edited"
	}),
	...stoppedAims,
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
			ending: "every file runs",
			edit: { kind: "none" }
		}
	}),
	"a folder whose ordinals skip some, recorded whole": (c, source) => ({
		...c,
		custom: {
			ordinals: source.draw(skipping(int(1, 3))),
			ending: "every file runs",
			edit: { kind: "none" }
		}
	}),
	"a folder whose ordinals skip some, stopped at its last file": (c, source) => ({
		...c,
		custom: {
			ordinals: source.draw(skipping(int(2, 3))),
			ending: "the last file fails",
			edit: { kind: "none" }
		}
	}),
	"apply unreviewed": (c) => ({
		...c,
		draw: fieldAddedDraw,
		step: { from: "first", offset: 0 },
		refusal: { kind: "the stopped folder unreviewed" }
	}),
	"apply unreviewed without markers": (c) => ({
		...c,
		draw: judgedContainmentDraw,
		step: { from: "first", offset: 0 },
		refusal: { kind: "the stopped folder unreviewed" }
	}),
	"apply unreviewed with a loss undecided": (c) => c,
	"a redraft resumed past a completed statement of several commands": (c) => ({
		...c,
		first: "stopped past its drafted files"
	}),
	"commit refused": (c) => ({
		...c,
		draw: judgedContainmentDraw,
		step: { from: "first", offset: 0 },
		refusal: { kind: "a data step breaking a deferred law" }
	}),
	"a comment admitted": handEditAimed("a comment"),
	"a statement with no effect admitted": handEditAimed("a statement with no effect"),
	"a scratch index built and dropped admitted": handEditAimed("a scratch index built and dropped"),
	"an extra index refused": handEditAimed("an extra index"),
	"a grant narrowed refused": handEditAimed("a grant narrowed"),
	"an EXECUTE grant deleted refused": handEditAimed("an EXECUTE grant deleted"),
	"an index widened refused": handEditAimed("an index widened"),
	"a CHECK rewritten refused": handEditAimed("a CHECK rewritten"),
	"a constraint left NOT VALID refused": handEditAimed("a constraint left NOT VALID")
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
		point: { kind: "share", share: source.draw(int(0, pointRange - 1)) },
		recorded: source.draw(pickGen),
		resume: source.draw(element(resumes)),
		custom: source.draw(customFolderGen),
		first: "as drafted"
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
	| StoppedFeature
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
	| "a recorded file of the partial folder edited refused"
	| "a redraft resumed past a recorded file"
	| "a redraft of a folder stopped within a no-transaction file refused"
	| "a folder whose ordinals run from 1 without a gap, recorded whole"
	| "a folder whose ordinals skip some, recorded whole"
	| "a folder whose ordinals skip some, stopped at its last file"
	| "apply unreviewed"
	| "apply unreviewed without markers"
	| "apply unreviewed with a loss undecided"
	| "commit refused"
	| "a redraft resumed past a completed statement of several commands"
	| HandEditFeature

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

/** A loss's place: the folder and the file that record it. */
type Place = Readonly<{ folder: string; file: string }>

/** The markers a drafted folder's files hold, and the losses of stored data its meta.json records, each drafted
 * commented, so unreviewed every one is unresolved. */
const unreviewedOf = (g: GenerateResult) => ({
	markers: Arr.flatMap(g.folder.files, (f) =>
		Arr.map(findMarkers(new ChunkView(f.text)), (mk) => ({
			folder: g.folder.name,
			file: f.name,
			kind: mk.kind,
			line: mk.line
		}))
	),
	losses: Arr.flatMap(g.folder.meta.files, (f) =>
		Arr.flatMap(f.steps, (s): ReadonlyArray<Place> =>
			s.kind === "loss" ? [{ folder: g.folder.name, file: f.name }] : []
		)
	)
})

/** A folder's texts as a comparison reads them: its meta.json's and each file's, by name. */
const textsOf = (f: FolderTexts) => ({
	meta: joined(f.metaText),
	files: Arr.map(f.files, (x) => ({ name: x.name, text: joined(x.text) }))
})

/** A fault of an unreviewed folder as the case names it: a marker left, a loss undecided, or any other fault, which an
 * unreviewed draft holds none of. */
type Unreviewed =
	| {
			readonly kind: "marker"
			readonly folder: string
			readonly file: string
			readonly marker: string
			readonly line: number
	  }
	| { readonly kind: "loss"; readonly folder: string; readonly file: string }
	| { readonly kind: "other"; readonly fault: string }

/**
 * The apply of `target`, a directory whose last folder is `g`'s as drafted, unreviewed, in place of `reviewed`, the
 * same folder as its reviewer left it: where its files hold a marker or its meta.json records a loss, refused at
 * `input`, as `grizzle check` reports it, naming every marker and every loss undecided, one fault each and no other, as
 * a set, running nothing. A folder of neither is its reviewed one, text for text, so the apply of the reviewed folder
 * the case makes is the unreviewed one's.
 */
const unreviewedApplied = (
	m: MigrationSession,
	schema: string,
	g: GenerateResult,
	reviewed: FolderTexts,
	target: TextTarget,
	notes: Case<Feature>
) =>
	Effect.gen(function* () {
		const { markers, losses } = unreviewedOf(g)
		if (!Arr.isReadonlyArrayNonEmpty(markers) && !Arr.isReadonlyArrayNonEmpty(losses)) {
			notes.note("apply unreviewed without markers")
			assert.deepEqual(
				textsOf(writtenTexts(g.folder)),
				textsOf(reviewed),
				"a folder of no marker and no loss is its reviewed texts"
			)
			return
		}
		notes.note(
			Arr.isReadonlyArrayNonEmpty(markers)
				? "apply unreviewed"
				: "apply unreviewed with a loss undecided"
		)
		const { refused } = yield* ranNothing(m, schema, apply(m, target, noFurther))
		assert.equal(refused.stage, "input", refused.message)
		const reason = refused.reason
		assert.ok(reason._tag === "InputRefused", refused.message)
		unorderedEqual(
			Arr.map(reason.faults, (f): Unreviewed =>
				f.kind === "marker"
					? { kind: "marker", folder: f.folder, file: f.file, marker: f.marker, line: f.line }
					: f.kind === "loss"
						? { kind: "loss", folder: f.folder, file: f.file }
						: { kind: "other", fault: f.kind }
			),
			[
				...Arr.map(markers, (mk): Unreviewed => ({
					kind: "marker",
					folder: mk.folder,
					file: mk.file,
					marker: mk.kind,
					line: mk.line
				})),
				...Arr.map(losses, (l): Unreviewed => ({ kind: "loss", ...l }))
			],
			"every marker and every loss undecided named, one fault each, and no other"
		)
	})

/** A row of a stored relation of the snapshot as an INSERT: a value for every field its caller writes, each table and
 * column named as the snapshot records it. */
const insertOf = (
	snapshot: DeploySnapshot,
	schema: string,
	relation: string,
	values: Readonly<Record<string, string>>
): string => {
	const stored = snapshot.theory.relations[relation]
	assert.ok(stored?.kind === "relation", `${relation} is a stored relation of the snapshot`)
	const fields = Arr.filter(stored.fields, (x) => x.writing.kind === "caller")
	const literals = Arr.map(fields, (x) =>
		defined(values[x.name], `a value for ${relation}.${x.name}`)
	)
	return `INSERT INTO ${quoteIdent(schema)}.${quoteIdent(stored.ident)} (${Arr.join(
		Arr.map(fields, (x) => quoteIdent(x.column)),
		", "
	)}) VALUES (${Arr.join(literals, ", ")});\n`
}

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
				const early = succeeded(
					folderName(parsedOrdinal("1"), parsedMigrationName("early")),
					"the early folder's name"
				)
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
			case "the stopped folder unreviewed": {
				const g = defined(w.steps[k + 1], "the stopped migration's step").generated
				yield* unreviewedApplied(
					m,
					schema,
					g,
					next,
					{ ...target, folders: [...applied.folders, writtenTexts(g.folder)] },
					notes
				)
				return
			}
			case "a data step breaking a deferred law": {
				notes.note("commit refused")
				const snapshot = applied.snapshot
				const step = {
					...succeeded(
						customMigration({
							snapshot,
							name: parsedMigrationName("data_step"),
							ordinal: draftedAt(k + 2)
						})
					),
					files: [
						{
							name: "01-data.sql",
							text: chunked(
								insertOf(
									snapshot,
									schema,
									judgedContainmentBreak.relation,
									judgedContainmentBreak.values
								)
							)
						}
					]
				}
				const refused = yield* refusedAt("commit", m, {
					snapshot,
					folders: [...applied.folders, writtenTexts(step)]
				})
				const server = refused.server
				if (server.by !== "server") {
					return assert.fail(`the server refused the COMMIT: ${refused.message}`)
				}
				const { sqlstate, constraint } = server.error
				assert.equal(
					sqlstate,
					sqlstates.foreignKeyViolation,
					`the COMMIT's SQLSTATE: ${refused.message}`
				)
				const relation = snapshot.theory.relations[judgedContainmentBreak.relation]
				assert.ok(relation?.kind === "relation", "the broken relation is stored")
				const named =
					constraint._tag === "Unnamed"
						? []
						: (lawsOfConstraint(
								snapshot.constraintToLaw,
								{ kind: "table", name: relation.ident },
								constraint.name
							) ?? [])
				/** How the snapshot holds each law the refusal names, held at COMMIT: by a deferred native, or by the judge. */
				const held = Arr.map(named, (law) => snapshot.theory.laws[law]?.kind)
				assert.ok(
					Arr.isReadonlyArrayNonEmpty(held) &&
						Arr.every(held, (kind) => kind === "native" || kind === "trigger"),
					`every law the COMMIT's refusal names is held at COMMIT, by a deferred foreign key or the judge, not ${Formatter.format(held)}`
				)
				return
			}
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
				ordinal: parsedOrdinal("1")
			})
		)
		const e = yield* refusal(
			apply(m, { ...first, folders: [writtenTexts(early), ...first.folders] }, noFurther)
		)
		assert.equal(e.stage, "record", e.message)
		const catalog = yield* readCatalog(substrate.admin, [w.schema])
		assert.equal(catalog.kind, "absent", "the schema the first file created rolled back")
	})

/** The schema a walk's first install is drafted beside once more: a directory of the migrations directory of a schema
 * the configuration no longer lists, as a schema renamed in code leaves one, so starting the walk's schema beside it is
 * a loss only the reviewer decides. */
const abandoned: AbandonedSchema = { schema: "store", directory: "migrations/store" }

/** The walk's first install drafted again beside an abandoned schema and applied as drafted, unreviewed, before any
 * install: refused for the loss its meta.json records, running nothing (unreviewedApplied). */
const unreviewedFirstInstall = (
	w: DraftedWalk,
	schema: string,
	m: MigrationSession,
	notes: Case<Feature>
) => {
	const first = versionsOf(w.path)[0]
	const g = succeeded(
		generate({
			previous: fromEmptyBeside([abandoned]),
			installation: defined(w.steps[0], "the first install").installation,
			name: "step_1",
			ordinal: draftedAt(1),
			declared: declarationsAlong(first, first, false)
		})
	)
	return unreviewedApplied(
		m,
		schema,
		g,
		defined(directory(w.steps, 0).folders[0], "the first install's folder"),
		{ snapshot: g.snapshot, folders: [writtenTexts(g.folder)] },
		notes
	)
}

/** The `pick`-th of `list`, taken modulo its length; an empty list is a defect of the walk, which holds no `what`. */
const nth = <A>(list: ReadonlyArray<A>, pick: number, what: string): A =>
	defined(list[pick % list.length], `the walk's catalog holds ${what}`)

/** A constraint a hand edit states anew under its name, by the statement that alters what it lies on: a table's, or a
 * domain's. */
interface Restated {
	readonly on: "TABLE" | "DOMAIN"
	readonly object: string
	readonly name: string
	readonly definition: string
}

/** Every validated constraint of the catalog a statement of a file may add again: a table's CHECK or foreign key, or a
 * domain's CHECK. */
const restatable = (catalog: Catalog): ReadonlyArray<Restated & { readonly kind: "c" | "f" }> => [
	...Arr.flatMap(catalog.tables, (t) =>
		Arr.flatMap(t.constraints, (x) =>
			(x.type === "c" || x.type === "f") && x.validated
				? [
						{
							on: "TABLE",
							object: t.name,
							name: x.name,
							definition: x.definition,
							kind: x.type
						} as const
					]
				: []
		)
	),
	...Arr.flatMap(catalog.domains, (d) =>
		Arr.flatMap(d.constraints, (x) =>
			x.validated && Str.startsWith("CHECK (")(x.definition)
				? [
						{
							on: "DOMAIN",
							object: d.name,
							name: x.name,
							definition: x.definition,
							kind: "c"
						} as const
					]
				: []
		)
	)
]

/** `r` dropped and added again as `definition`, on its object in the schema `schemaOf` places it in. */
const restatedAs = (schemaOf: SchemaOf, r: Restated, definition: string): string => {
	const alter = `ALTER ${r.on} ${quoteIdent(schemaOf(r.object))}.${quoteIdent(r.object)}`
	return `${alter} DROP CONSTRAINT ${quoteIdent(r.name)};\n${alter} ADD CONSTRAINT ${quoteIdent(r.name)} ${definition};`
}

/**
 * The statements the hand edit `edit` appends, each object in the schema `schemaOf` places it in, over the objects `catalog` holds, the snapshot's state at
 * the walk's end: an index on a picked table's picked column; a picked privilege a role of the installation holds on a
 * table, or EXECUTE on a function, revoked; a picked btree index no constraint backs, not unique and total, rebuilt
 * under its name over a picked column of its table more; a picked CHECK, a table's or a domain's, added again with its
 * predicate rewritten (`AND true`, which every row it held still meets); or a picked validated CHECK or foreign key added
 * again NOT VALID.
 */
const handEditText = (
	edit: Exclude<HandEdit, { readonly kind: "none" }>,
	schemaOf: SchemaOf,
	catalog: Catalog
): string => {
	/** `name` in the schema that holds the relation `of`: a relation's own, or an index's beside its table. */
	const qualified = (name: string, of: string) => `${quoteIdent(schemaOf(of))}.${quoteIdent(name)}`
	const roles = new Set(Arr.map(catalog.roles, (r) => r.name))
	const table = nth(catalog.tables, edit.object, "a table")
	const on = `${qualified(table.name, table.name)} (${quoteIdent(nth(table.columns, edit.part, `a column of ${table.name}`).name)})`
	switch (edit.kind) {
		case "a comment":
			return "-- reviewed"
		case "a statement with no effect":
			return "SELECT 1;"
		case "a scratch index built and dropped":
			return `CREATE INDEX "scratch" ON ${on};\nDROP INDEX ${qualified("scratch", table.name)};`
		case "an extra index":
			return `CREATE INDEX "extra" ON ${on};`
		case "a grant narrowed": {
			const g = nth(
				Arr.flatMap(catalog.tables, (t) =>
					Arr.flatMap(t.grants, (x) => (roles.has(x.grantee) ? [{ table: t.name, ...x }] : []))
				),
				edit.object,
				"a privilege a role holds on a table"
			)
			return `REVOKE ${g.privilege} ON TABLE ${qualified(g.table, g.table)} FROM ${quoteIdent(g.grantee)};`
		}
		case "an EXECUTE grant deleted": {
			const g = nth(
				Arr.flatMap(catalog.functions, (f) =>
					Arr.flatMap(f.grants, (x) =>
						roles.has(x.grantee) && x.privilege === "EXECUTE" ? [{ f, grantee: x.grantee }] : []
					)
				),
				edit.object,
				"EXECUTE a role holds on a function"
			)
			return `REVOKE EXECUTE ON FUNCTION ${quoteIdent(g.f.schema)}.${quoteIdent(g.f.name)}(${g.f.args}) FROM ${quoteIdent(g.grantee)};`
		}
		case "an index widened": {
			const widened = nth(
				Arr.flatMap(catalog.indexes, (i) => {
					const extra = Arr.filter(
						Arr.flatMap(catalog.tables, (t) => (t.name === i.table ? t.columns : [])),
						(x) => !i.columns.includes(x.name)
					)
					return Option.isNone(i.constraint) &&
						Option.isNone(i.predicate) &&
						!i.unique &&
						i.method === "btree" &&
						Arr.isReadonlyArrayNonEmpty(extra)
						? [{ i, extra }]
						: []
				}),
				edit.object,
				"a btree index no constraint backs, not unique and total, beside a column of its table outside it"
			)
			const columns = [
				...widened.i.columns,
				nth(widened.extra, edit.part, "a column outside it").name
			]
			return `DROP INDEX ${qualified(widened.i.name, widened.i.name)};\nCREATE INDEX ${quoteIdent(widened.i.name)} ON ${qualified(widened.i.table, widened.i.table)} (${Arr.join(Arr.map(columns, quoteIdent), ", ")});`
		}
		case "a CHECK rewritten": {
			const r = nth(
				Arr.filter(restatable(catalog), (x) => x.kind === "c"),
				edit.object,
				"a validated CHECK"
			)
			return restatedAs(schemaOf, r, `CHECK (${Str.slice("CHECK ".length)(r.definition)} AND true)`)
		}
		case "a constraint left NOT VALID": {
			const r = nth(restatable(catalog), edit.object, "a validated CHECK or foreign key")
			return restatedAs(schemaOf, r, `${r.definition} NOT VALID`)
		}
	}
}

/** `files` with the hand edit `edit` appended to the one it picks, over the objects of `catalog` (handEditText). */
const handEdited = (
	files: Arr.NonEmptyReadonlyArray<FolderTexts["files"][number]>,
	edit: HandEdit,
	schemaOf: SchemaOf,
	catalog: Catalog
): FolderTexts["files"] => {
	if (edit.kind === "none") {
		return files
	}
	const at = edit.file % files.length
	return Arr.map(files, (f, i) =>
		i === at
			? { ...f, text: chunked(`${joined(f.text)}\n${handEditText(edit, schemaOf, catalog)}\n`) }
			: f
	)
}

/** The schema a relation or domain of an installation stands in, by its name. */
type SchemaOf = (name: string) => string

/**
 * Where each relation and domain of the installation rooted at `schema` stands, as the cluster's superuser reads the
 * root's relations: a relation the root holds in the root, anything else in its internals schema (core/identity.ts
 * internalsSchema), which holds every domain and every table no client binds.
 */
const schemaOfIn = (admin: PgConnection, schema: string) =>
	Effect.map(
		admin.queryValues(
			"SELECT c.relname::text FROM pg_catalog.pg_class AS c JOIN pg_catalog.pg_namespace AS n ON n.oid = c.relnamespace WHERE n.nspname = $1::text",
			[schema]
		),
		(rows): SchemaOf => {
			const rooted = new Set(
				Arr.map(trusted<ReadonlyArray<ReadonlyArray<string>>>(rows), (r) => String(r[0]))
			)
			return (name) => (rooted.has(name) ? schema : internalsSchema(schema))
		}
	)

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
	ended: TextTarget,
	m: MigrationSession,
	c: CustomFolder,
	another: string,
	notes: Case<Feature>
) =>
	Effect.gen(function* () {
		const last = Arr.lastNonEmpty(c.ordinals)
		const stops = c.ending === "the last file fails"
		const custom = succeeded(
			customMigration({
				snapshot: ended.snapshot,
				name: parsedMigrationName("ordinals"),
				ordinal: draftedAt(w.steps.length + 1)
			})
		)
		/** The installation's catalog at the walk's end, the snapshot's state, whose objects the hand edit picks from. */
		const admin = (yield* Substrate).admin
		const installed = yield* readCatalog(admin, [w.schema])
		assertVariant(installed, "kind", "present", "the walk's installation")
		const schemaOf = yield* schemaOfIn(admin, w.schema)
		const folder: FolderTexts = {
			name: custom.name,
			metaText: custom.metaText,
			files: handEdited(
				Arr.map(c.ordinals, (n) => ({
					name: stepName(n),
					text: chunked(stops && n === last ? `${failingStatement};\n` : "SELECT 1;\n")
				})),
				c.edit,
				schemaOf,
				installed.catalog
			)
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
		} else if (outcomes[c.edit.kind] === "admitted") {
			yield* apply(m, target, noFurther)
		} else {
			const e = yield* refusal(apply(m, target, noFurther))
			assert.equal(e.stage, "drift", e.message)
			const reason = e.reason
			assert.ok(
				reason._tag === "Drifted" &&
					Arr.some(reason.mismatches, (x) => x.kind === outcomes[c.edit.kind]),
				`refused for the mismatch ${outcomes[c.edit.kind]}: ${e.message}`
			)
		}
		if (!stops && c.edit.kind !== "none") {
			notes.note(handEditFeature(c.edit.kind))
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
			another,
			runOf(ledger, target.folders)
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

/** The reviewer's file a first install stopped past its drafted files holds after them, its text `text`. */
const trailingFile = (w: DraftedWalk, text: string): FolderTexts["files"][number] => ({
	name: stepName(defined(w.steps[0], "the first install").files.length + 1),
	text: chunked(text)
})

/** `w` with its first install's folder as the case holds it (FirstInstall): as drafted, or with the reviewer's file
 * after its drafted ones, `SELECT 1`, and its meta.json edited, the redraft it resumed under. */
const firstHeld = (w: DraftedWalk, first: FirstInstall): DraftedWalk => {
	switch (first) {
		case "as drafted":
			return w
		case "stopped past its drafted files": {
			const [step, ...rest] = w.steps
			const installed = defined(step, "the first install")
			const folder = redrafted({
				name: installed.generated.folder.name,
				metaText: installed.generated.folder.metaText,
				files: installed.files
			})
			return {
				...w,
				steps: [
					{
						...installed,
						generated: {
							...installed.generated,
							folder: { ...installed.generated.folder, metaText: folder.metaText }
						},
						files: [...installed.files, trailingFile(w, "SELECT 1;\n")]
					},
					...rest
				]
			}
		}
	}
}

/**
 * The first install of `drafted`, `held` the walk as the case holds it (firstHeld): applied as drafted; or stopped at
 * the reviewer's file after its drafted ones, refused there (22012) with every drafted file of it recorded, the ledger
 * holding the folder partial and the guard refusing every Db, then resumed under its redraft, every later directory
 * holding it so. Publish's GRANTs on the schema, each behind the database lock (sql/print.ts commandsOf), are a recorded
 * file's statements of several commands, which the redraft's meta.json records as the file splits them.
 */
const firstInstalled = (
	drafted: DraftedWalk,
	held: DraftedWalk,
	first: FirstInstall,
	m: MigrationSession,
	notes: Case<Feature>
) =>
	Effect.gen(function* () {
		const target = directory(held.steps, 0)
		switch (first) {
			case "as drafted":
				return yield* apply(m, target, noFurther)
			case "stopped past its drafted files": {
				const installed = defined(drafted.steps[0], "the first install")
				const folder = Arr.lastNonEmpty(
					nonEmpty(directory(drafted.steps, 0).folders, "the first install's folder")
				)
				const failing = trailingFile(drafted, `${failingStatement};\n`)
				const e = yield* refusal(
					apply(
						m,
						{ ...target, folders: [{ ...folder, files: [...folder.files, failing] }] },
						noFurther
					)
				)
				assert.ok(
					e.stage === "statement" &&
						(e.place.kind === "file" || e.place.kind === "statement") &&
						e.place.file === failing.name,
					`refused at the reviewer's file after the drafted ones: ${e.message}`
				)
				const ledger = yield* observedLedger(m, drafted.schema)
				assert.deepEqual(
					partialOf(ledger),
					{ kind: "partial", folder: folder.name, done: Arr.map(folder.files, (_, i) => i + 1) },
					"the first install partial, every drafted file of it recorded"
				)
				yield* apply(m, target, noFurther)
				if (
					Arr.some(installed.generated.files, ({ file }) =>
						Arr.some(Arr.flatMap(file.drafts, draftedStatements), (st) => commandsOf(st).length > 1)
					)
				) {
					notes.note("a redraft resumed past a completed statement of several commands")
				}
				return
			}
		}
	})

/** `t` with its folder of `held`'s name as `held` holds it: the folder a redraft the ledger recorded left. */
const holding = (t: TextTarget, held: FolderTexts): TextTarget => ({
	...t,
	folders: Arr.map(t.folders, (f) => (f.name === held.name ? held : f))
})

/** `folder` with its meta.json edited: a redraft of it under its name. */
const redrafted = (folder: FolderTexts): FolderTexts => ({
	...folder,
	metaText: chunked(`${joined(folder.metaText)}\n`)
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
			const drafted = yield* draftedWalk(p, allocated)
			const w = firstHeld(drafted, c.first)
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
					yield* expectGuard(schema, { kind: "at", latest }, another, runOf(ledger, target.folders))
				})
			/** Migration `j` applied in order, the directory holding each folder of `held` as it holds it. */
			const migrated = (j: number, held: ReadonlyArray<FolderTexts>) =>
				Effect.gen(function* () {
					notes.note("apply in order")
					const at = Arr.reduce(held, directory(w.steps, j + 1), holding)
					yield* writeAt(w, j)
					yield* apply(m, at, noFurther)
					yield* reached(at)
					yield* fixturesAt(w, j + 1)
					yield* heldAtStep(w, j, m)
				})
			const ended = directory(w.steps, w.steps.length - 1)
			yield* recordedBeforeTheLedger(w, m, notes)
			yield* unreviewedFirstInstall(w, schema, m, notes)
			yield* firstInstalled(drafted, w, c.first, m, notes)
			yield* reached(directory(w.steps, 0))
			yield* fixturesAt(w, 0)
			if (!Arr.isReadonlyArrayNonEmpty(drafting)) {
				for (const j of p.successors.keys()) {
					yield* migrated(j, [])
				}
				yield* customApplied(w, ended, m, c.custom, another, notes)
				return
			}
			const offset = c.step.offset % drafting.length
			const k = defined(
				drafting[c.step.from === "first" ? offset : drafting.length - 1 - offset],
				"the picked migration"
			)
			for (const j of indices(k)) {
				yield* migrated(j, [])
			}
			yield* writeAt(w, k)
			yield* refusedThere(w, k, c.refusal, drafting, m, { holder, intruder, foreign }, notes)
			const target = directory(w.steps, k + 1)
			const folder = Arr.lastNonEmpty(
				Arr.isReadonlyArrayNonEmpty(target.folders)
					? target.folders
					: assert.fail("the stopped migration's directory holds its folder")
			)
			const point = pointAt(pointsOf(folder), c.point)
			notes.note(stoppedFeature(c.stop, point.at))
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
				another,
				runOf(after, stopping.folders)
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
			if (state.kind === "partial" && state.files > 0) {
				notes.note("a recorded file of the partial folder edited refused")
				const edited = editedFolder(folder, c.recorded % state.files, "edited")
				const { refused } = yield* ranNothing(
					m,
					schema,
					apply(
						m,
						{
							...target,
							folders: [...Arr.dropRight(target.folders, 1), ...Option.toArray(edited.folder)]
						},
						noFurther
					)
				)
				assert.equal(refused.stage, "edited", refused.message)
				const reason = refused.reason
				assert.ok(reason._tag === "AppliedEdited", refused.message)
				assert.deepEqual<ReadonlyArray<AppliedEdit>>(
					reason.edits,
					edited.edits,
					"the recorded file named edited"
				)
			}
			/** The file the stop began and left unrecorded where it runs outside a transaction, so some of its statements may
			 * have committed: the runner enters such a file before its statements. */
			const begun =
				state.kind === "partial"
					? Option.filter(Arr.get(folder.files, state.files), (f) =>
							isNoTransaction(new ChunkView(f.text))
						)
					: Option.none()
			const redraft = c.resume === "its meta.json edited" && state.kind === "partial"
			if (redraft && Option.isSome(begun)) {
				notes.note("a redraft of a folder stopped within a no-transaction file refused")
				const { refused } = yield* ranNothing(
					m,
					schema,
					apply(m, holding(target, redrafted(folder)), noFurther)
				)
				assert.equal(refused.stage, "order", refused.message)
				const reason = refused.reason
				assert.ok(
					reason._tag === "FolderRefused" &&
						reason.refusal.kind === "redraftUnverifiable" &&
						reason.refusal.file === begun.value.name,
					`refused naming the no-transaction file it would resume at: ${refused.message}`
				)
			}
			/** The folder the case resumes with: redrafted where its case says and its stop allows, as drafted otherwise. */
			const resumedWith =
				c.resume === "its meta.json edited" && Option.isNone(begun) ? redrafted(folder) : folder
			if (redraft && Option.isNone(begun) && state.files > 0) {
				notes.note("a redraft resumed past a recorded file")
			}
			const report = yield* apply(m, holding(target, resumedWith), noFurther)
			const resumed = state.kind === "partial"
			notes.note(
				resumed ? "resumed a partial folder" : "resumed a folder no file of which committed"
			)
			if (state.kind === "partial" && state.files > 0) {
				notes.note("resumed past a recorded file")
			}
			assert.deepEqual(
				Arr.map(report.applied, ({ folder, files, resumed }) => ({ folder, files, resumed })),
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
			const ledger = yield* observedLedger(m, schema)
			assert.equal(
				Option.getOrUndefined(Arr.findFirst(ledger.complete, (f) => f.folder === folder.name))
					?.meta,
				sha256ChunksHex(resumedWith.metaText),
				"the ledger records the meta.json the folder resumed under"
			)
			yield* fixturesAt(w, k + 1)
			yield* heldAtStep(w, k, m)
			for (const j of Arr.filter([...p.successors.keys()], (j) => j > k)) {
				notes.note("a later migration after the resumed one")
				yield* migrated(j, [resumedWith])
			}
			yield* customApplied(w, holding(ended, resumedWith), m, c.custom, another, notes)
		})
	)
