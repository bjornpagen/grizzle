import * as Result from "@bjornpagen/grizzle-text/base/result"
import { readJson, type TextChunks } from "@bjornpagen/grizzle-text/chunks"
import { type CompileError, malformedArtifact } from "#compiler/core/errors.ts"
import { servedFile } from "#compiler/served/json.ts"
import { variantChanges } from "#compiler/served/variants.ts"

/**
 * The largest reserve of the served file `text` holds (runtime/write/flight.ts ServedWrite `reserve`): over every change
 * member of every role, each of its variants, the entries of the server's lock table one call's transaction holds
 * beside its borrows (program/planned.ts writeReserve), 0 where the login serves no change. The file is read as a layer
 * reads it (served/json.ts servedFile); a text no `grizzle generate` of this grizzle wrote is refused as it refuses it.
 */
export const servedReserve = (text: TextChunks): Result.Result<number, CompileError> =>
	Result.flatMap(
		Result.mapError(readJson(text), (unread) =>
			malformedArtifact("served", [], `JSON text: at ${unread.at}, ${unread.expected}`)
		),
		(json) =>
			Result.map(servedFile(json), (file) =>
				file.roles
					.flatMap((role) =>
						role.members.flatMap((member) =>
							member.kind === "change"
								? variantChanges(member.variants).map((change) => change.program.reserve)
								: []
						)
					)
					.reduce((most, reserve) => Math.max(most, reserve), 0)
			)
	)
