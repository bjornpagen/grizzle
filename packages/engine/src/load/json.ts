/**
 * A load file's codec (load/served.ts ServedLoad): its text, which `grizzle generate` writes to
 * `<migrations>/<schema>/loads/<login>.<member>.json` (served/forms.ts loadPath) and `grizzle check` holds the committed file to, byte for byte, and
 * the ServedLoad a file's JSON value holds, which the installation owner's runner reads (adapter/load/run.ts). It is a
 * file of served values as a served file is, written and read by the one codec of them (served/json.ts rosteredText,
 * rosteredFile), under the load file's own format.
 *
 * @module
 */
import * as Result from "@bjornpagen/grizzle-text/base/result"
import type { TextChunks } from "@bjornpagen/grizzle-text/chunks"
import type { CompileError } from "#compiler/core/errors.ts"
import { trusted } from "#compiler/core/trusted.ts"
import type { ServedLoad } from "#compiler/load/served.ts"
import { rosteredFile, rosteredText } from "#compiler/served/json.ts"

/** The text of the load file of `load`, ending in a newline; refused where a form holds no served value. */
export const loadText = (load: ServedLoad): Result.Result<TextChunks, CompileError> =>
	rosteredText("load", load)

/**
 * The ServedLoad a load file's JSON value holds (what an import of the file, or JSON.parse of its text, yields), trusted
 * as the file `grizzle generate` wrote and `grizzle check` holds equal to the compile, as a served file is
 * (served/json.ts servedFile); one of another format, or whose frame is none the writer writes, refused.
 */
export const loadFile = (json: unknown): Result.Result<ServedLoad, CompileError> =>
	Result.map(rosteredFile("load", json), (read) => trusted<ServedLoad>(read))
