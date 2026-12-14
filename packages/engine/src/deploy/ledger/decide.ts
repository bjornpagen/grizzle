import { defined } from "@bjornpagen/grizzle-text/base/invariant"
import type { SchemaFingerprint } from "#compiler/core/ids.ts"
import type {
	CompleteFolder,
	FormerLedger,
	LedgerState,
	PartialFolder
} from "#compiler/deploy/ledger/ledger.ts"
import { compareOrdinals, type FolderOrdinal } from "#compiler/deploy/ledger/ordinal.ts"
import {
	draftedWhole,
	metaSource,
	metaTarget,
	type ReadMeta,
	type RecordedStanding
} from "#compiler/deploy/render/folder.ts"

/**
 * A pending folder as `grizzle migrate` read it, decided before any statement runs: its name and the ordinal it starts
 * with, its meta.json as read and the SHA-256 of its text, and its SQL files in ordinal order, each with how it stands
 * against the meta.json, read once of its statements where its text was read (RecordedStanding).
 */
export interface FolderToApply {
	readonly name: string
	readonly ordinal: FolderOrdinal
	readonly meta: ReadMeta
	readonly metaDigest: string
	readonly files: ReadonlyArray<{
		readonly ordinal: number
		readonly name: string
		readonly standing: RecordedStanding
	}>
}

/**
 * Why a pending folder cannot continue the ledger's chain: the ledger recorded it with other fingerprints than its
 * meta.json names (`moved`); it was started with another number of files than it holds now (`resized`); its files that
 * completed are no longer its first files, in its order, by ordinal and name (`reordered`, naming the completed file
 * and the folder's file at its place, or none past its last); it was redrafted
 * after it started, and its meta.json does not record a file that completed as it ran (`redrafted`), or the folder
 * stopped within a no-transaction file, some of whose statements may have committed under the draft that ran them
 * (`redraftUnverifiable`, naming the file it would resume at); it stopped within a no-transaction file that holds a
 * statement a person wrote, which may have committed, and which a rerun of the file from its first statement would run
 * again (`personStoppedWithin`, naming the file); another folder is partially applied, and resumes first
 * (`partialFirst`); its ordinal is not past the latest applied folder's (`sortsBefore`); or it starts from another snapshot than the database's latest applied target
 * (`source`).
 */
export type FolderRefusal =
	| {
			readonly kind: "moved"
			readonly source: SchemaFingerprint
			readonly target: SchemaFingerprint
	  }
	| { readonly kind: "resized"; readonly started: number; readonly holds: number }
	| { readonly kind: "reordered"; readonly completed: string; readonly holds: string }
	| { readonly kind: "redrafted"; readonly file: string }
	| { readonly kind: "redraftUnverifiable"; readonly file: string }
	| { readonly kind: "personStoppedWithin"; readonly file: string }
	| { readonly kind: "partialFirst"; readonly partial: string }
	| { readonly kind: "sortsBefore"; readonly applied: string }
	| {
			readonly kind: "source"
			readonly source: SchemaFingerprint
			readonly latest: SchemaFingerprint
	  }
	| { readonly kind: "formerUncrossed"; readonly former: FormerLedger }

/**
 * How a pending folder continues the ledger's chain: already applied; started, every file; the partial folder resumed
 * at the files `run` it has not completed, under the draft that started it (`resume`) or under a redraft (`redraft`),
 * whose target and meta.json the folder's row takes in the first transaction of it that commits, as every transaction
 * of a file sets them to the draft that runs it (ledger.ts enterFile); or refused.
 */
export type FolderDecision =
	| { readonly kind: "applied" }
	| { readonly kind: "start" }
	| { readonly kind: "resume"; readonly run: ReadonlyArray<number> }
	| { readonly kind: "redraft"; readonly run: ReadonlyArray<number> }
	| { readonly kind: "refused"; readonly refusal: FolderRefusal }

const refused = (refusal: FolderRefusal): FolderDecision => ({ kind: "refused", refusal })

/** A recorded folder's row, complete or partial, names fingerprints other than the ones its meta.json names. */
const moved = (recorded: CompleteFolder | PartialFolder): FolderDecision =>
	refused({ kind: "moved", source: recorded.source, target: recorded.target })

/**
 * How the partial folder resumes. Its identity for a resume is its source and the files that completed, each by the
 * digest of the text that ran, which the apply's `edited` stage has compared with the folder's files already
 * (adapter/migrate/plan.ts appliedEdits), so every completed file is the one that ran. Then:
 *
 * - a folder of another source, or of another number of files, is refused;
 * - so is one whose completed files are not its first files, by ordinal and name: the runner runs a folder's files in
 *   their order and records each as it completes, so the completed files are always the first of the folder that
 *   started, and a reviewer who renamed an unfinished file to sort before a completed one asks the folder to run in
 *   another order than it did. With the completed files its first `k`, the folder resumes at its file `k`, the rest
 *   run in their order, and the head's count of the files recorded (ledger.ts recordHead) and the ledger's count
 *   (ledgerState) read one fact;
 * - one whose meta.json is the one the ledger records resumes under the draft that started it, except where it
 *   stopped within a no-transaction file (PartialFolder `stopped`) that holds a statement a person wrote, a custom
 *   migration's file or a reviewer's statement beside a draft's (render/folder.ts draftedWhole): the runner reruns the
 *   file from its first statement, and the ledger cannot tell which of its statements committed, so a person's
 *   statement, which states no fact that makes it safe to run twice, would run again. That folder is refused, naming
 *   the file, for the operator to settle;
 * - one whose meta.json is another, a redraft, resumes under the redraft exactly when its meta.json records every
 *   completed file as it ran (RecordedStanding `asWritten`) and the folder stopped between two files, and the ledger
 *   then takes the redraft's meta.json digest and target in the first transaction of it that commits (ledger.ts
 *   enterFile). A file that records no such completed file is refused, naming the first one. So is a folder that
 *   stopped within a no-transaction file (PartialFolder `stopped`): the runner entered the file in a transaction of
 *   its own before its statements ran alone, each committing, so some of the statements the ledger's draft wrote of it
 *   may have run. Under that draft the file reruns from its first statement, which only its drafted statements make safe;
 *   under a redraft the statements that ran are another draft's, so the operator decides: finish the folder under the
 *   draft the ledger names, or settle the catalog by hand. What the redraft's own file runs in, a transaction or none,
 *   decides nothing: what ran is the ledger's fact.
 */
const resumed = (partial: PartialFolder, folder: FolderToApply): FolderDecision => {
	if (partial.source !== metaSource(folder.meta)) {
		return moved(partial)
	}
	if (partial.files !== folder.files.length) {
		return refused({ kind: "resized", started: partial.files, holds: folder.files.length })
	}
	/** The folder's first files, one for each completed, which a partial folder holds more of (ledgerState), so its
	 * same count of files holds each. */
	const done = folder.files.slice(0, partial.completed.length)
	const misplaced = partial.completed.findIndex((r, i) => {
		const f = done[i]
		return f === undefined || f.ordinal !== r.ordinal || f.name !== r.file
	})
	if (misplaced !== -1) {
		return refused({
			kind: "reordered",
			completed: defined(partial.completed[misplaced], "a completed file").file,
			holds: defined(done[misplaced], "the folder's file at a completed file's place").name
		})
	}
	const rest = folder.files.slice(partial.completed.length)
	const run = rest.map((f) => f.ordinal)
	/** The file the folder resumes at, the one it stopped within where it stopped within one. */
	const next = defined(rest[0], "the file a partial folder resumes at")
	if (partial.meta === folder.metaDigest) {
		if (partial.target !== metaTarget(folder.meta)) {
			return moved(partial)
		}
		switch (partial.stopped) {
			case "betweenFiles":
				return { kind: "resume", run }
			case "withinFile":
				return draftedWhole(next.standing)
					? { kind: "resume", run }
					: refused({ kind: "personStoppedWithin", file: next.name })
		}
	}
	const unrecorded = done.find((f) => f.standing.kind !== "asWritten")
	if (unrecorded !== undefined) {
		return refused({ kind: "redrafted", file: unrecorded.name })
	}
	switch (partial.stopped) {
		case "betweenFiles":
			return { kind: "redraft", run }
		case "withinFile":
			return refused({ kind: "redraftUnverifiable", file: next.name })
	}
}

/**
 * How a pending folder continues the chain the ledger's state `state` records: a complete folder is applied when its
 * row names its meta.json's fingerprints; the partial folder resumes (resumed); a new folder starts when no folder is
 * partial, when its ordinal is past every recorded folder's, and when its source is the latest target.
 */
export const decideFolder = (state: LedgerState, folder: FolderToApply): FolderDecision => {
	const complete = state.complete.find((f) => f.folder === folder.name)
	if (complete !== undefined) {
		return complete.source === metaSource(folder.meta) &&
			complete.target === metaTarget(folder.meta)
			? { kind: "applied" }
			: moved(complete)
	}
	if (state.kind === "partial") {
		return state.partial.folder === folder.name
			? resumed(state.partial, folder)
			: refused({ kind: "partialFirst", partial: state.partial.folder })
	}
	/** Folders apply in ordinal order, which is their chain's order: the latest target and the partial folder are both
	 * read in it (ledger.ts ledgerState), so a new folder whose ordinal is not past a recorded one's is out of order, one
	 * of a recorded ordinal a fork of the chain. */
	const last = state.complete.at(-1)
	if (last !== undefined && compareOrdinals(folder.ordinal, last.ordinal) <= 0) {
		return refused({ kind: "sortsBefore", applied: last.folder })
	}
	if (metaSource(folder.meta) !== state.latest) {
		return refused({ kind: "source", source: metaSource(folder.meta), latest: state.latest })
	}
	return { kind: "start" }
}

/**
 * A folder of the committed history as the identity check reads it: its name and the fingerprints its meta.json names.
 */
export interface HistoryFolder {
	readonly name: string
	readonly source: SchemaFingerprint
	readonly target: SchemaFingerprint
}

/**
 * Why the ledger of an installation's internals schema is not the committed history's, so nothing is appended to it
 * (historyFault): its first folder starts from another installation's empty snapshot, since an empty snapshot's
 * fingerprint is its key's alone (deploy/snapshot/read.ts emptyFingerprint), so the ledger records another key
 * (`otherKey`); its first folder is not the committed history's first as the ledger recorded it (`otherHistory`, the
 * committed one `none` where the history commits no folder), by name or by fingerprints, so another installation's
 * history under the same key is refused here, a typed key collision; or it records a folder the committed history does not hold with the fingerprints it
 * recorded, an applied head the history no longer reaches (`unknownApplied`).
 */
export type HistoryFault =
	| { readonly kind: "otherKey"; readonly folder: string; readonly source: SchemaFingerprint }
	| {
			readonly kind: "otherHistory"
			readonly recorded: string
			readonly committed:
				| { readonly kind: "none" }
				| { readonly kind: "folder"; readonly name: string }
	  }
	| { readonly kind: "unknownApplied"; readonly folder: string }

/**
 * Whether the ledger recorded `folder` as the committed history holds it: under its name, from its source to its
 * target. A folder of another history under one key (a key collision: two installations' histories, each starting at
 * the key's one empty snapshot) shares a name and differs here, never in name alone.
 */
const recordedAs = (folder: HistoryFolder, recorded: CompleteFolder | PartialFolder): boolean =>
	folder.name === recorded.folder &&
	folder.source === recorded.source &&
	folder.target === recorded.target

/** Whether the ledger `state` is the committed history `committed`, in ordinal order, of the installation whose empty
 * snapshot's fingerprint is `empty`: the identity check every apply makes under its apply lock before it appends
 * anything (adapter/migrate/apply.ts), so an installation's history is verified whole, head included, and never forked
 * from a reordered root or a key another history holds. `none` where it is, its first fault where it is not. */
export const historyFault = (
	state: LedgerState,
	empty: SchemaFingerprint,
	committed: ReadonlyArray<HistoryFolder>
): { readonly kind: "none" } | { readonly kind: "fault"; readonly fault: HistoryFault } => {
	const recorded = state.kind === "partial" ? [...state.complete, state.partial] : state.complete
	const [first] = recorded
	if (first === undefined) {
		return { kind: "none" }
	}
	const fault = (f: HistoryFault) => ({ kind: "fault", fault: f }) as const
	if (first.source !== empty) {
		return fault({ kind: "otherKey", folder: first.folder, source: first.source })
	}
	const [committedFirst] = committed
	if (committedFirst === undefined || !recordedAs(committedFirst, first)) {
		return fault({
			kind: "otherHistory",
			recorded: first.folder,
			committed:
				committedFirst === undefined
					? { kind: "none" }
					: { kind: "folder", name: committedFirst.name }
		})
	}
	const byName = new Map(committed.map((f) => [f.name, f] as const))
	const unknown = recorded.find((r) => {
		const c = byName.get(r.folder)
		return c === undefined || !recordedAs(c, r)
	})
	return unknown === undefined
		? { kind: "none" }
		: fault({ kind: "unknownApplied", folder: unknown.folder })
}
