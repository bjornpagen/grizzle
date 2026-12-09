import type { TextChunks } from "@bjornpagen/grizzle-text/chunks"
import { Result } from "effect"
import { toResult } from "#adapter/engine.ts"
import type { CompileError } from "#compiler/plan/common.ts"
import {
	decodeFormat,
	formatKey,
	formatRefused,
	isFormatOf,
	isRecord,
	malformedArtifact,
	metaSeal,
	readDecodedMeta,
	trusted
} from "#compiler/plan/migrate.ts"
import type { MigrationMeta, ReadMeta } from "#compiler/plan/migration.ts"

/** The refusal of a meta.json grizzle did not write as it stands. */
const unsealed = (): CompileError =>
	malformedArtifact(
		"meta",
		[],
		"a migration's meta.json whose recorded seal is its meta's: this one was edited by hand"
	)

/** The meta a revived meta.json holds: `{ format, meta, seal }`, refused at its format where it records another than
 * this grizzle's, or none (core/format.ts formatOf), then the meta trusted once the recorded seal is its own
 * (render/folder.ts metaSeal), which is total over any value. Anything else is refused before its meta is read. */
const sealedMeta = (file: unknown): Result.Result<MigrationMeta, CompileError> => {
	if (!isRecord(file)) {
		return Result.fail(unsealed())
	}
	if (!isFormatOf("meta", file[formatKey])) {
		return Result.fail(formatRefused("meta", file[formatKey]))
	}
	const meta = file["meta"]
	const computed = metaSeal(meta)
	return computed.ok && computed.value === file["seal"]
		? Result.succeed(trusted<MigrationMeta>(meta))
		: Result.fail(unsealed())
}

/** A folder's meta.json as writeMeta writes it: its JSON parsed and its canonical tags revived (`decodeFormat`), then its meta trusted once its format is this grizzle's and its seal holds.
 * A meta.json of another format, or edited or corrupted outside grizzle, is refused before anything reads its meta. */
export const decodeMeta = (text: TextChunks): Result.Result<MigrationMeta, CompileError> =>
	Result.flatMap(toResult(decodeFormat(text)), sealedMeta)

/** Reads a folder's meta.json: its meta trusted once (decodeMeta), then what the meta alone does not say (the engine's
 * readDecodedMeta). */
export const readMeta = (text: TextChunks): Result.Result<ReadMeta, CompileError> =>
	Result.flatMap(decodeMeta(text), (meta) => toResult(readDecodedMeta(meta)))
