import { utf8Text } from "@bjornpagen/grizzle-text/decode"
import { type Json } from "@bjornpagen/grizzle-text/utf8"
import { validate as validate04 } from "@hyperjump/json-schema/draft-04"
import { registerSchema, setShouldValidateFormat } from "@hyperjump/json-schema/draft-2020-12"
import type { SchemaObject } from "@hyperjump/json-schema/draft-2020-12"
import { validate as validate31 } from "@hyperjump/json-schema/openapi-3-1"
import { validate as validate32 } from "@hyperjump/json-schema/openapi-3-2"
import {
	Array as Arr,
	Data,
	Effect,
	FileSystem,
	Option,
	Path,
	Record,
	Result,
	String as Str
} from "effect"
import type { PlatformError } from "effect"
import type { Digest } from "effect/crypto"
import type { DocumentUri } from "#model/brands.ts"
import type { Diagnostic } from "#model/diagnostic.ts"
import { sha256Hex } from "#model/digest.ts"
import { isJson, isObject, type JsonObject } from "#model/json-tree.ts"
import type { SpecLine } from "#model/spec-section.ts"
import { parseJson } from "#runtime/json.ts"
import { readDocument, validatorCopy } from "#validate/dialect.ts"
import type { ValidatorInput } from "#validate/dialect.ts"
import {
	dialectRewrite,
	matchDisagreement,
	noticeFor,
	refusalFor
} from "#validate/disagreements.ts"
import type { Disagreement, Refusal, Where } from "#validate/disagreements.ts"
import { schemaUri, versionOf } from "#validate/dispatch.ts"
import type { DeclaredVersion, UnsupportedOpenApiVersion } from "#validate/dispatch.ts"
import { groupErrors } from "#validate/locations.ts"
import type { ErrorGroup, ErrorUnit, InvalidInstanceLocation } from "#validate/locations.ts"
import { manifest } from "#validate/schemas/manifest.ts"
import { surrogateRefusal } from "#validate/surrogates.ts"

/** A vendored schema file cannot be read; `cause` is the read's failure. */
export class Unreadable extends Data.TaggedError("Unreadable")<{
	readonly cause: PlatformError.PlatformError | PlatformError.BadArgument
}> {}

/** A vendored schema file's sha256 differs from the manifest's. */
export class Sha256Mismatch extends Data.TaggedError("Sha256Mismatch") {}

/** A vendored schema file's bytes are no UTF-8 JSON text of one object. */
export class NotJsonObject extends Data.TaggedError("NotJsonObject") {}

/**
 * A vendored schema file the validator cannot register, and why.
 */
export class SchemaManifestError extends Data.TaggedError("SchemaManifestError")<{
	readonly file: string
	readonly reason: Unreadable | Sha256Mismatch | NotJsonObject
}> {}

/**
 * The validator library failed to register, compile or run a schema; `cause` is what it threw.
 */
export class ValidatorError extends Data.TaggedError("ValidatorError")<{
	readonly cause: unknown
}> {}

/**
 * Reads the bytes of one vendored file.
 */
export type ReadSchema = (
	file: string
) => Effect.Effect<
	Uint8Array,
	PlatformError.PlatformError | PlatformError.BadArgument,
	FileSystem.FileSystem | Path.Path
>

const readVendored: ReadSchema = Effect.fnUntraced(function* readVendored(file: string) {
	const fs = yield* FileSystem.FileSystem
	const path = yield* Path.Path
	const target = yield* path.fromFileUrl(new URL(`schemas/${file}`, import.meta.url))

	return yield* fs.readFile(target)
})

/**
 * Reads every vendored file and checks its sha256 against the manifest, in registration order.
 * Returns the verified bytes in manifest order.
 */
export const checkManifest = (
	read: ReadSchema
): Effect.Effect<
	readonly Uint8Array[],
	SchemaManifestError,
	FileSystem.FileSystem | Path.Path | Digest.Digest
> =>
	Effect.forEach(manifest, (entry) =>
		read(entry.file).pipe(
			Effect.mapError(
				(cause) => new SchemaManifestError({ file: entry.file, reason: new Unreadable({ cause }) })
			),
			Effect.flatMap((bytes) =>
				sha256Hex(bytes).pipe(
					Effect.flatMap((hex) =>
						hex === entry.sha256
							? Effect.succeed(bytes)
							: Effect.fail(
									new SchemaManifestError({ file: entry.file, reason: new Sha256Mismatch() })
								)
					)
				)
			)
		)
	)

/**
 * A vendored schema's members: every one is UTF-8 JSON text of one object, or none where its bytes are not.
 */
const schemaMembersOf = (bytes: Uint8Array): Option.Option<JsonObject> =>
	Option.flatMap(Option.fromUndefinedOr(utf8Text(bytes)), (text) =>
		parseJson(text).pipe(Result.getSuccess, Option.filter(isJson), Option.filter(isObject))
	)

/**
 * A decoded schema object as the validator library's own mutable schema type.
 */
const schemaObjectOf = (members: JsonObject): SchemaObject => Record.map(members, validatorCopy)

/**
 * Registers every vendored schema with the validator library, format assertion off. Registration
 * is the library's global state, so `registered` runs it once per process.
 */
const register = checkManifest(readVendored).pipe(
	Effect.flatMap((files) =>
		Effect.forEach(Arr.zip(manifest, files), ([entry, bytes]) =>
			Option.match(schemaMembersOf(bytes), {
				onNone: () =>
					Effect.fail(new SchemaManifestError({ file: entry.file, reason: new NotJsonObject() })),
				onSome: (members) => Effect.succeed(schemaObjectOf(members))
			})
		)
	),
	Effect.flatMap((schemas) =>
		Effect.try({
			catch: (cause) => new ValidatorError({ cause }),
			try: () => {
				setShouldValidateFormat(false)
				Arr.forEach(schemas, (schema) => registerSchema(schema))
			}
		})
	)
)

const registered = register.pipe(Effect.cached, Effect.runSync)

/**
 * Each line compiles through the module that registers its dialect: draft-04 for the 3.0 schema,
 * and the OAS base vocabularies the vendored 3.1 and 3.2 meta-schemas require (design 3.2).
 */
const compilerOf: Readonly<Record<SpecLine, typeof validate32>> = {
	"3.0": validate04,
	"3.1": validate31,
	"3.2": validate32
}

/**
 * The schema errors of the validator's own copy of a document of `line`, against the official
 * schema of that line: BASIC output, format assertion off, no result cache; none for a valid
 * document, and at least one for an invalid one, whose output without errors is the library's
 * defect. The only Promise boundary is the compile (R7).
 */
const validateCopy = Effect.fn("validate.validateCopy")(function* validateCopy(
	copy: ValidatorInput,
	line: SpecLine
): Effect.fn.Return<
	readonly ErrorUnit[],
	SchemaManifestError | ValidatorError,
	FileSystem.FileSystem | Path.Path | Digest.Digest
> {
	yield* registered

	const validator = yield* Effect.tryPromise({
		catch: (cause) => new ValidatorError({ cause }),
		try: () => compilerOf[line](schemaUri[line])
	})
	const output = validator(copy, "BASIC")
	if (output.valid) {
		return []
	}

	const errors = output.errors ?? []
	if (!Arr.isReadonlyArrayNonEmpty(errors)) {
		return yield* new ValidatorError({ cause: output })
	}

	return Arr.map(errors, ({ absoluteKeywordLocation, instanceLocation, keyword }): ErrorUnit => ({
		absoluteKeywordLocation,
		instanceLocation,
		keyword
	}))
})

/**
 * The diagnostics of one document: schema disagreements the text overrules as notices, every other
 * schema error as a document refusal.
 */
export interface Diagnosis {
	readonly notices: readonly Diagnostic[]
	readonly refusals: readonly Refusal[]
	readonly version: DeclaredVersion
}

/**
 * The keyword with which the 3.2 schema bars the uppercase fixed method names as
 * `additionalOperations` keys. The text bars them in any capitalization (PTH-24), so the structure
 * check refuses every spelling alike.
 */
const fixedMethodKeyKeyword = "#/$defs/path-item/properties/additionalOperations/propertyNames/not"

const isFixedMethodKey = (group: ErrorGroup): boolean =>
	Arr.every(group.deepest, (unit) =>
		Str.endsWith(fixedMethodKeyKeyword)(unit.absoluteKeywordLocation)
	)

/**
 * An error group, explained by the known disagreement that accounts for it, or unexplained.
 */
type Matched =
	| { readonly entry: Disagreement; readonly group: ErrorGroup; readonly kind: "explained" }
	| { readonly group: ErrorGroup; readonly kind: "unexplained" }

/**
 * Validates a document (design 3.2) and sorts the verdict into notices and refusals, beside the
 * version it declares, parsed once here. One walk reads the document: a property name holding a
 * lone surrogate is refused before any schema reads it, and otherwise the copy it gives, with the
 * 3.1 text's dialect id rewritten, is validated; the input is never changed.
 */
export const diagnoseDocument = Effect.fn("validate.diagnoseDocument")(function* diagnoseDocument(
	document: Json,
	uri: DocumentUri
): Effect.fn.Return<
	Diagnosis,
	InvalidInstanceLocation | SchemaManifestError | UnsupportedOpenApiVersion | ValidatorError,
	FileSystem.FileSystem | Path.Path | Digest.Digest
> {
	const version = yield* versionOf(document)
	const where: Where = { document: uri, ...version }
	const reading = readDocument(document, version.line)

	if (Arr.isReadonlyArrayNonEmpty(reading.surrogates)) {
		const refusals = yield* Effect.forEach(reading.surrogates, (pointer) =>
			surrogateRefusal(where, pointer)
		)

		return { notices: [], refusals, version }
	}

	const errors = yield* validateCopy(reading.copy, version.line)
	const errorGroups = yield* groupErrors(errors)
	const groups = Arr.filter(errorGroups, (group) => !isFixedMethodKey(group))
	const rewriteNotices = yield* Effect.forEach(reading.occurrences, (pointer) =>
		noticeFor(dialectRewrite, where, pointer, "the schema pins the dated dialect id instead")
	)
	const { line } = version
	const matched = Arr.map(groups, (group) =>
		Option.match(matchDisagreement(line, group), {
			onNone: (): Matched => ({ group, kind: "unexplained" }),
			onSome: (entry): Matched => ({ entry, group, kind: "explained" })
		})
	)
	const tableNotices = yield* Effect.forEach(
		Arr.flatMap(matched, (one) => (one.kind === "explained" ? [one] : [])),
		({ entry, group }) =>
			noticeFor(
				entry,
				where,
				group.pointer,
				`the schema rejects it at ${Arr.headNonEmpty(group.deepest).absoluteKeywordLocation}`
			)
	)
	const refusals = yield* Effect.forEach(
		Arr.filter(matched, (one) => one.kind === "unexplained"),
		({ group }) => refusalFor(where, group)
	)

	return { notices: [...rewriteNotices, ...tableNotices], refusals, version }
})
