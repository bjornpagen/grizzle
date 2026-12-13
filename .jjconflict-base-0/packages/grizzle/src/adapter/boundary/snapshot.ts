import { Result } from "effect"
import { readHost, toResult } from "#adapter/engine.ts"
import type { CompileError } from "#compiler/plan/common.ts"
import {
	crossSnapshot,
	malformedArtifact,
	openSnapshot,
	servedSnapshot
} from "#compiler/plan/migrate.ts"
import type {
	CommittedSnapshot,
	DraftedFrom,
	ServedSnapshot,
	SnapshotFiles
} from "#compiler/plan/serve.ts"

/** The refusal of a snapshot value whose reading throws: a snapshot is read as data, as an import of snapshot.json yields it. */
export const snapshotUnread = (): CompileError =>
	malformedArtifact(
		"snapshot",
		[],
		"a snapshot read as data, as an import of snapshot.json yields it"
	)

/** Parses the snapshot DbLayer.make is given, the value JSON.parse or a JSON import of snapshot.json yields, into what
 * the layer over its level `level` and its Dbs read of it (served.ts servedSnapshot): its recorded fingerprint, the one
 * every Db's prologue guards the database's ledger with, trusted as `grizzle generate` wrote it; and its levels' schemas,
 * the laws of the levels above `level`, its constraint-to-law map and its rosters' codes, their canonical tags revived.
 * Nothing else of it is read or revived, and manifest.json is never read. It is read once at the boundary (readHost), so
 * a getter or a proxy that throws refuses it, and nothing after it reads the caller's value. Whether its content is that
 * fingerprint's is checked where the files are read to draft, check, drift or migrate (readSnapshot), never when an
 * application starts. */
export const parseSnapshot = (
	json: unknown,
	level: number
): Result.Result<ServedSnapshot, CompileError> =>
	readHost(snapshotUnread(), () => toResult(servedSnapshot(json, level)))

/** Reads a snapshot's two files' texts as the engine opens them (read.ts openSnapshot): snapshot.json refused at its
 * format before any tag of it is revived, then both files trusted once the seal holds over both as read, each whole. */
export const readSnapshot = (
	files: SnapshotFiles
): Result.Result<CommittedSnapshot, CompileError> => toResult(openSnapshot(files))

/** Reads a snapshot's two files' texts as `grizzle generate` drafts from them (read.ts crossSnapshot): at this grizzle's
 * format as readSnapshot reads them, at a format a crossing reads stepped to this grizzle's, any other refused. */
export const readDraftedFrom = (files: SnapshotFiles): Result.Result<DraftedFrom, CompileError> =>
	toResult(crossSnapshot(files))
