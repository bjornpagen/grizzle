/**
 * The envelope of every file that records its format (core/format.ts FormattedFile): the one reader of a file's format,
 * which reads its format member before any other and refuses every format but this grizzle's, so no reader revives,
 * reads or refuses a member of a file of another format. Browser-safe (browser-core): the OpenAPI document's reader in
 * the browser client reads its wire through it as the engine's readers read theirs.
 */
import * as Result from "@bjornpagen/grizzle-text/base/result"
import { CompileError } from "#compiler/core/errors.ts"
import { formatOf } from "#compiler/core/format-version.ts"
import { type FormattedFile, formatKey, recordedFormat } from "#compiler/core/format.ts"
import { isPlainRecord } from "#compiler/core/record.ts"
import { trusted } from "#compiler/core/trusted.ts"

declare const formattedBrand: unique symbol

/**
 * The JSON value of a file of `F` that records this grizzle's format (core/format-version.ts formatOf), minted only by
 * its envelope (`formattedValue`): what the file's one reader reads, the proof that no file of another format reaches it.
 */
export type Formatted<F extends FormattedFile> = Readonly<Record<string, unknown>> & {
	readonly [formattedBrand]: F
}

/**
 * The envelope of a file of `F`, its JSON value as read: refused with its format's refusal (formatRefused, which names
 * the remedy) unless it is a record whose format member is this grizzle's format, a value that is no record recording
 * none. The format member is the one member it reads.
 */
export const formattedValue = <F extends FormattedFile>(
	file: F,
	value: unknown
): Result.Result<Formatted<F>, CompileError> => {
	const format = isPlainRecord(value) ? value[formatKey] : undefined
	return format === formatOf[file]
		? Result.ok(trusted<Formatted<F>>(value))
		: Result.err(formatRefused(file, format))
}

/**
 * A file grizzle reads back, `file`, refused for the format its format member records, `value` as read (undefined
 * where it records none): ArtifactFormat at that member.
 */
const formatRefused = (file: FormattedFile, value: unknown): CompileError =>
	new CompileError({
		_tag: "ArtifactFormat",
		artifact: file,
		at: [formatKey],
		recorded: recordedFormat(value),
		expected: formatOf[file]
	})
