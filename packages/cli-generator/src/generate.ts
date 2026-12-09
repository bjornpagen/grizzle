import type { Json } from "@bjornpagen/grizzle-text/utf8"
import { Array as Arr, Data, Effect, FileSystem, Option, Order } from "effect"
import type { Path, PlatformError, Stream, Types } from "effect"
import type { Digest } from "effect/crypto"
import { checkSpecText } from "#check/index.ts"
import { emitApi } from "#emit/api.ts"
import type { ApiEmitError } from "#emit/api.ts"
import { emitCli } from "#emit/cli.ts"
import type { CliEmitError, CliRefusal } from "#emit/cli.ts"
import { emitDomainSchemas } from "#emit/domain.ts"
import type { DomainEmitError } from "#emit/domain.ts"
import { stringLiteral } from "#emit/escape.ts"
import { emitScaffold } from "#emit/index.ts"
import type { EmittedFile } from "#emit/package.ts"
import type { PrinterError } from "#emit/printer.ts"
import type { DocumentSet } from "#load/document-set.ts"
import { loadBytes } from "#load/index.ts"
import type { LoadRefusal } from "#load/index.ts"
import { readOperatorFile, readStreamBytes } from "#load/read.ts"
import { decodeAuthorConfig } from "#model/author-config.ts"
import type { AuthorConfig } from "#model/author-config.ts"
import type { DocumentUri } from "#model/brands.ts"
import { isDocumentRefusal, isRefusal, makeDiagnostic, sortDiagnostics } from "#model/diagnostic.ts"
import type { Diagnostic } from "#model/diagnostic.ts"
import { sha256Hex } from "#model/digest.ts"
import type { Api, Operation } from "#model/entities.ts"
import { declaredOpenapi, specSectionUrl } from "#model/spec-section.ts"
import { planNames } from "#names/index.ts"
import type { NamePlan, PlannedCommand, PlannedGroup } from "#names/index.ts"
import { normalize } from "#normalize/index.ts"
import type { NormalizeError } from "#normalize/index.ts"
import { distinctDiagnostics } from "#normalize/operations.ts"
import type { SchemaImportDefect, ValidationCopy } from "#normalize/schemas.ts"
import { boundOrigins } from "#normalize/servers.ts"
import generatorManifest from "#package.json" with { type: "json" }
import {
	makeGenerationReport,
	nonStandardEntries,
	printGenerationReport,
	skippedEntries
} from "#report/index.ts"
import type { CommandName, GenerationReport } from "#report/index.ts"
import { resolve } from "#resolve/index.ts"
import type { Resolution, ResolveMember } from "#resolve/index.ts"
import { versionOf, versionRefusal } from "#validate/dispatch.ts"
import type { UnsupportedOpenApiVersion } from "#validate/dispatch.ts"
import { diagnoseDocument } from "#validate/index.ts"
import type { Diagnosis } from "#validate/index.ts"
import type { SchemaManifestError, ValidatorError } from "#validate/index.ts"
import type { InvalidInstanceLocation } from "#validate/locations.ts"
import { checkFiles, writeFiles } from "#write/index.ts"
import type { CheckDifference, WriteNotice, WriteRefused } from "#write/index.ts"
import type { RunLockHeld, RunLockUnavailable } from "#write/lock.ts"

/**
 * Where the specification's bytes come from: a file, or a byte stream such as stdin. Either is
 * read through the loader's byte limit.
 */
export type SpecSource =
	| { readonly _tag: "File"; readonly path: string }
	| {
			readonly _tag: "Stream"
			readonly stream: Stream.Stream<Uint8Array, PlatformError.PlatformError>
	  }

/**
 * One generator run: the specification, its retrieval URI, the other documents `$ref` may resolve
 * over, the output directory and `--strict`.
 */
export interface GenerateInput {
	readonly document: DocumentUri
	/** The document set beside the entry (`--document`, `--ref-root`; design 3.3), empty when the entry is alone. */
	readonly documents: DocumentSet
	readonly outDir: string
	readonly source: SpecSource
	readonly strict: boolean
}

/**
 * The author config file and the URI its diagnostics name.
 */
export interface GenerateConfig {
	readonly document: DocumentUri
	readonly path: string
}

/**
 * A written run: every diagnostic in diagnostic order, the paths written (sorted), the writer's
 * notices about previous-manifest files, and the report written as `generation-report.json`.
 */
/** One run's output before it is written or compared: its diagnostics, files and report. */
interface Generation {
	readonly diagnostics: readonly Diagnostic[]
	readonly files: readonly EmittedFile[]
	readonly report: GenerationReport
}

export interface GenerateResult {
	readonly diagnostics: readonly Diagnostic[]
	readonly files: readonly string[]
	readonly notices: readonly WriteNotice[]
	readonly report: GenerationReport
}

/** The author config cannot be used. */
class ConfigRefused extends Data.TaggedError("ConfigRefused") {
	override get message(): string {
		return "the author config cannot be used"
	}
}

/** The document is refused, at document scope. */
class DocumentRefused extends Data.TaggedError("DocumentRefused") {
	override get message(): string {
		return "the document is refused"
	}
}

/** `--strict` met a refusal. */
class StrictRefused extends Data.TaggedError("StrictRefused") {
	override get message(): string {
		return "--strict met a refusal"
	}
}

/** Why nothing was written, by its reason. */
export type RefusalReason = ConfigRefused | DocumentRefused | StrictRefused

/** The tags of the refusal reasons, for a reader of a reason written as its tag (the corpus run's). */
export const refusalTags = [
	"ConfigRefused",
	"DocumentRefused",
	"StrictRefused"
] as const satisfies ReadonlyArray<RefusalReason["_tag"]>

/** Each refusal reason by its tag, the one place a reason read back from its tag is made. */
export const refusalReasons: Readonly<Record<(typeof refusalTags)[number], () => RefusalReason>> = {
	ConfigRefused: () => new ConfigRefused(),
	DocumentRefused: () => new DocumentRefused(),
	StrictRefused: () => new StrictRefused()
}

/**
 * Nothing was written (design 8.1 exit 1), by its reason. `diagnostics` are the run's diagnostics so far.
 */
export class GenerateRefused extends Data.TaggedError("GenerateRefused")<{
	readonly diagnostics: ReadonlyArray<Diagnostic>
	readonly reason: RefusalReason
}> {}

/**
 * Every way `generate` can fail. Besides `GenerateRefused` and the writer's errors, the rest are
 * defects of earlier stages or of the generator's own data, kept typed so the caller decides.
 */
export type GenerateError =
	| ApiEmitError
	| CliEmitError
	| DomainEmitError
	| GenerateRefused
	| InvalidInstanceLocation
	| NormalizeError
	| PrinterError
	| RunLockHeld
	| RunLockUnavailable
	| SchemaImportDefect
	| SchemaManifestError
	| ValidatorError
	| WriteRefused

const reportPath = "generation-report.json"

const emitHints: Readonly<Record<CliRefusal["reason"], string | undefined>> = {
	"unsupported-body":
		"Text and form request bodies, and multipart bodies the runtime writer cannot send exactly, are not emitted yet.",
	"unsupported-flag": undefined,
	"unsupported-parameter": undefined
}

const refused =
	(reason: GenerateRefused["reason"]) =>
	(diagnostics: readonly Diagnostic[]): GenerateRefused =>
		new GenerateRefused({ diagnostics, reason })

export const readSpec = (
	input: Readonly<{ document: DocumentUri; source: SpecSource }>
): Effect.Effect<Uint8Array, LoadRefusal, FileSystem.FileSystem> =>
	input.source._tag === "File"
		? readOperatorFile(input.source.path, input.document)
		: readStreamBytes(input.source.stream, input.document)

const readConfig = (
	config: GenerateConfig
): Effect.Effect<
	{ readonly bytes: Uint8Array; readonly value: AuthorConfig },
	GenerateRefused,
	FileSystem.FileSystem
> =>
	Effect.gen(function* read() {
		const bytes = yield* readOperatorFile(config.path, config.document)
		const loaded = yield* loadBytes(bytes, { document: config.document })

		return { bytes, json: loaded.value }
	}).pipe(
		Effect.mapError((refusal) => refused(new ConfigRefused())([refusal.diagnostic])),
		Effect.flatMap(({ bytes, json }) =>
			decodeAuthorConfig(json, { document: config.document }).pipe(
				Effect.mapBoth({
					onFailure: (refusal) => refused(new ConfigRefused())(refusal.diagnostics),
					onSuccess: (value) => ({ bytes, value })
				})
			)
		)
	)

/** The set's documents, in set order, each with the hash of the bytes it parsed: the entry is never one of them. */
const memberInputs = (documents: DocumentSet) =>
	Arr.map([...documents.documents], ([document, member]) => ({ document, sha256: member.sha256 }))

/** The front end stopped at a document refusal: the diagnostics seen so far, not yet ordered. */
class FrontRefused extends Data.TaggedError("FrontRefused")<{
	readonly diagnostics: readonly Diagnostic[]
}> {}

/** Stops the front end with `diagnostics`. */
const stop = (diagnostics: readonly Diagnostic[]): Effect.Effect<never, FrontRefused> =>
	Effect.fail(new FrontRefused({ diagnostics }))

/** `DOC-02` for a document whose `openapi` names no supported line, as the front end's refusal. */
const versionRefusals =
	(document: DocumentUri) =>
	(error: UnsupportedOpenApiVersion): Effect.Effect<never, FrontRefused> =>
		Effect.flatMap(versionRefusal(error, document), (diagnostic) => stop([diagnostic]))

/**
 * A document of the set as the resolver reads it: an OpenAPI document, by the line its `openapi` declares, or a
 * fragment, which declares none and is read under the entry's line. A member whose `openapi` names no supported line is
 * refused (`DOC-02`), as the entry is, never read under another line.
 */
const memberOf = (document: DocumentUri, value: Json): Effect.Effect<ResolveMember, FrontRefused> =>
	Option.isNone(declaredOpenapi(value))
		? Effect.succeed({ document, kind: "fragment", value })
		: versionOf(value).pipe(
				Effect.map(({ line }): ResolveMember => ({ document, kind: "openapi", line, value })),
				Effect.catchTag("UnsupportedOpenApiVersion", versionRefusals(document))
			)

/** A document's validation verdicts, its notices and refusals in the order found. */
const validatedOf = (diagnosis: Diagnosis): readonly Diagnostic[] => [
	...diagnosis.notices,
	...Arr.map(diagnosis.refusals, (refusal) => refusal.diagnostic)
]

/**
 * What the front end (design 3, stages 1 to 4: load, validate, resolve and check over the document set) leaves: the
 * diagnostics so far in diagnostic order, and the resolution and its spec-text findings when no document refusal
 * stopped it. `generate` and `validate` both read it, so the two agree stage for stage.
 */
type FrontEnd =
	| Readonly<{ kind: "refused"; diagnostics: readonly Diagnostic[] }>
	| Readonly<{
			checked: readonly Diagnostic[]
			diagnostics: readonly Diagnostic[]
			kind: "resolved"
			resolution: Resolution
	  }>

/**
 * The front end over the entry's bytes and its document set: each member classified (memberOf), the entry and every
 * OpenAPI member validated, the set resolved and checked. Diagnostics are ordered over the entry, the members in set
 * order, then `trailing` (the author config, for a generation).
 */
export const frontEnd = (
	document: DocumentUri,
	bytes: Uint8Array,
	documents: DocumentSet,
	trailing: readonly DocumentUri[]
) => {
	const order = (diagnostics: readonly Diagnostic[]) =>
		sortDiagnostics(
			[document, ...documents.documents.keys(), ...trailing],
			distinctDiagnostics(diagnostics)
		)

	return Effect.gen(function* frontStages() {
		const members = yield* Effect.forEach([...documents.documents], ([uri, member]) =>
			memberOf(uri, member.value)
		)
		const loaded = yield* loadBytes(bytes, { document }).pipe(
			Effect.catchTag("LoadRefusal", (refusal) => stop([refusal.diagnostic]))
		)
		const entry = loaded.value
		const diagnosis = yield* diagnoseDocument(entry, document).pipe(
			Effect.catchTag("UnsupportedOpenApiVersion", versionRefusals(document))
		)
		const { line } = diagnosis.version
		const memberDiagnoses = yield* Effect.forEach(
			Arr.flatMap(members, (member) => (member.kind === "openapi" ? [member] : [])),
			(member) =>
				diagnoseDocument(member.value, member.document).pipe(
					Effect.catchTag("UnsupportedOpenApiVersion", versionRefusals(member.document))
				)
		)
		const diagnoses = [diagnosis, ...memberDiagnoses]
		const validated = Arr.flatMap(diagnoses, validatedOf)
		if (Arr.some(diagnoses, (each) => each.refusals.length > 0)) {
			return yield* stop(validated)
		}

		const resolution = yield* resolve({ document, line, members, value: entry }).pipe(
			Effect.catchTag("ResolveRefusal", (refusal) => stop([...validated, refusal.diagnostic]))
		)
		const checked = yield* checkSpecText(resolution)
		const outside = yield* otherDocumentPathItems(resolution)
		const early = order([...validated, ...resolution.diagnostics, ...checked, ...outside])
		if (Arr.some(early, isDocumentRefusal)) {
			return yield* stop(early)
		}

		const front: FrontEnd = { checked, diagnostics: early, kind: "resolved", resolution }

		return front
	}).pipe(
		Effect.catchTag("FrontRefused", (stopped) =>
			Effect.succeed<FrontEnd>({ diagnostics: order(stopped.diagnostics), kind: "refused" })
		)
	)
}

/**
 * Design 3.3, `PTH-10`: a Path Item under `paths` whose `$ref` ends in another document of the set
 * is refused at element scope. Assembly and the spec-text checks walk the entry's sites only, so
 * without this its operations would be left out with no diagnostic. The resolver records each such Path Item as its
 * walk meets it under `paths` (Resolution pathItemsElsewhere).
 */
const otherDocumentPathItems = (resolution: Resolution): Effect.Effect<readonly Diagnostic[]> =>
	Effect.forEach(resolution.pathItemsElsewhere, (reference) =>
		makeDiagnostic({
			code: "PTH-10/other-document",
			document: resolution.document,
			element: "Path Item",
			hint: "Path Items are read from the entry document only; move this one into it.",
			message:
				"The Path Item is a reference into another document of the set; its operations are not generated.",
			openapi: resolution.openapi,
			pointer: reference.site.pointer,
			related: [reference.target],
			scope: "element",
			severity: "refusal",
			specSection: specSectionUrl(resolution.line, "path-item-ref")
		})
	)

const sameKey = (operation: Operation, method: string, path: string): boolean =>
	operation.key.method === method && operation.key.path === path

/** The code-generation copy's roots (design 3.5): every schema a request parameter or body uses. */
const requestRoots = (api: Api): readonly string[] =>
	Arr.dedupe(
		Arr.flatMap(api.operations, (operation) => [
			...Arr.flatMap(operation.parameters, (parameter) => [
				parameter.schema.key,
				...(parameter.serialization.kind === "content" ? [parameter.serialization.schema.key] : [])
			]),
			...Arr.flatMap(operation.body?.alternatives ?? [], (alternative) => [
				...(alternative.schema === undefined ? [] : [alternative.schema.key]),
				...(alternative.itemSchema === undefined ? [] : [alternative.itemSchema.key])
			])
		])
	)

/**
 * The store keys of the schemas an SSE event's data is checked against (normalize/event-stream.ts dataOf): roots of the
 * domain module beside the request roots, so each event row can name its schema there.
 */
const eventRoots = (api: Api): readonly string[] =>
	Arr.dedupe(
		Arr.flatMap(api.operations, (operation) =>
			Arr.flatMap(operation.responses, (response) =>
				Arr.flatMap(response.alternatives, (alternative) =>
					Arr.flatMap(alternative.events?.events ?? [], (event) =>
						typeof event.data === "string" ? [] : [event.data.json]
					)
				)
			)
		)
	)

interface CommandAt {
	readonly command: PlannedCommand
	readonly path: readonly string[]
}

/**
 * Every planned command with its visible path, in the order `--describe` walks the tree (design
 * 8.3): top-level groups in plan order, each group's commands before its child groups, then the
 * root's commands.
 */
const commandOrder = (plan: NamePlan): readonly CommandAt[] => {
	const byTag = new Map(Arr.map(plan.groups, (group) => [group.tag, group] as const))
	const namesOf = (group: PlannedGroup): readonly string[] => {
		const parent = group.parent === undefined ? undefined : byTag.get(group.parent)

		return [...(parent === undefined ? [] : namesOf(parent)), group.name]
	}
	const walk = (group: PlannedGroup): readonly CommandAt[] => [
		...Arr.map(group.commands, (command) => ({ command, path: [...namesOf(group), command.name] })),
		...Arr.flatMap(
			Arr.filter(plan.groups, (child) => child.parent === group.tag),
			walk
		)
	]

	return [
		...Arr.flatMap(
			Arr.filter(plan.groups, (group) => group.parent === undefined),
			walk
		),
		...Arr.map(plan.root, (command) => ({ command, path: [command.name] }))
	]
}

const refusedBy = (refusals: readonly CliRefusal[], operation: Operation): boolean =>
	Arr.some(refusals, (refusal) =>
		sameKey(operation, refusal.operation.method, refusal.operation.path)
	)

const commandName = ({ command, path }: CommandAt): CommandName => {
	const name: Types.Mutable<CommandName> = {
		command: command.sources.command,
		document: command.operation.origin.document,
		group: command.sources.group,
		path,
		pointer: command.operation.origin.pointer
	}
	if (command.role._tag === "Alias") {
		name.alias = command.role.index
	}

	return name
}

/** Design 8.1 `commandNames`: the emitted commands, so none of a refused operation's names. */
const commandNames = (
	order: readonly CommandAt[],
	refusals: readonly CliRefusal[]
): GenerationReport["commandNames"] =>
	Arr.flatMap(order, (entry) =>
		refusedBy(refusals, entry.command.operation) ? [] : [commandName(entry)]
	)

/**
 * `emitCli` refuses each command of an operation alone, and an operation's commands share its
 * flags, so its primary and alias commands are refused for one reason: keep the first of each.
 */
const refusedOperations = (refusals: readonly CliRefusal[]): readonly CliRefusal[] =>
	Arr.dedupeWith(
		refusals,
		(left, right) =>
			left.operation.method === right.operation.method &&
			left.operation.path === right.operation.path &&
			left.reason === right.reason &&
			left.subject === right.subject
	)

/**
 * Design 8.4 `EMT-1`: one operation-scope refusal per operation `emitCli` could not express,
 * naming every command of the operation that is not generated.
 */
const emitRefusal = (
	api: Api,
	refusal: CliRefusal,
	order: readonly CommandAt[]
): Effect.Effect<Diagnostic> =>
	Effect.gen(function* map() {
		const found = Arr.findFirst(api.operations, (candidate) =>
			sameKey(candidate, refusal.operation.method, refusal.operation.path)
		)
		if (Option.isNone(found)) {
			return yield* Effect.die("emitCli refused an operation the model does not hold")
		}

		const operation = found.value
		const { method, path } = operation.key
		const names = Arr.flatMap(order, (entry) =>
			sameKey(entry.command.operation, method, path)
				? [stringLiteral(Arr.join(entry.path, " "))]
				: []
		)
		const needs = stringLiteral(refusal.subject)
		const message =
			names.length > 1
				? `The commands ${Arr.join(names, ", ")} are not generated: they need ${needs}.`
				: `The command is not generated: it needs ${needs}.`
		const key =
			operation.operationId === undefined
				? { method, path }
				: { method, operationId: operation.operationId, path }

		return yield* makeDiagnostic({
			code: `EMT-1/${refusal.reason}`,
			document: operation.origin.document,
			element: "Emitted command",
			hint: emitHints[refusal.reason],
			message,
			openapi: api.openapi,
			operation: key,
			pointer: operation.origin.pointer,
			scope: refusal.scope,
			severity: "refusal",
			specSection: specSectionUrl(api.line, "operation-object")
		})
	})

/** The accepted servers' templates in model order: root servers, then each operation's. */
const acceptedServers = (api: Api): readonly string[] => {
	const servers = [...api.servers, ...Arr.flatMap(api.operations, (operation) => operation.servers)]

	return Arr.dedupe(Arr.flatMap(servers, (server) => (server.accepted ? [server.template] : [])))
}

interface Analysis {
	readonly api: Api
	readonly diagnostics: readonly Diagnostic[]
	readonly order: readonly DocumentUri[]
	readonly validation: ValidationCopy
}

/**
 * Stages 1 to 6 (design 3): load, validate, resolve, check and normalize. A document-scope
 * refusal at any of them fails with every diagnostic seen so far.
 */
const analyze = (
	input: GenerateInput,
	bytes: Uint8Array,
	config: AuthorConfig,
	configDocument: DocumentUri
) =>
	Effect.gen(function* analyzeGen() {
		const { document } = input
		const front = yield* frontEnd(document, bytes, input.documents, [configDocument])
		if (front.kind === "refused") {
			return yield* refused(new DocumentRefused())(front.diagnostics)
		}

		const { checked, resolution } = front
		const documents = [document, ...input.documents.documents.keys(), configDocument]
		const order = (diagnostics: readonly Diagnostic[]) =>
			sortDiagnostics(documents, distinctDiagnostics(diagnostics))
		const early = front.diagnostics
		const normalized = yield* normalize(resolution, {
			checkFindings: checked,
			config,
			configDocument
		})
		const diagnostics = order([...early, ...normalized.diagnostics])
		if (Arr.some(diagnostics, isDocumentRefusal)) {
			return yield* refused(new DocumentRefused())(diagnostics)
		}

		const analysis: Analysis = {
			api: normalized.api,
			diagnostics,
			order: documents,
			validation: normalized.validation
		}

		return analysis
	})

/**
 * A CLI package's generation (design 3, D-AD14): load, validate, resolve over the document set,
 * check, normalize, plan names, emit `domain/`, `api/`, `cli/` and the scaffold, and print
 * `generation-report.json`; `generate` writes them and `checkGeneration` compares them with what
 * the output directory holds. A document-scope refusal stops before emission, so nothing is
 * written; an operation or element refusal leaves that element out and keeps the rest; under
 * `strict` any refusal stops the run. Each operation `emitCli` refuses becomes one `EMT-1`
 * diagnostic (design 8.4), so none of its commands is emitted and the report lists it; emitCli runs
 * first, so neither `api/` nor the domain module emits a builder or a schema root for it. The
 * report's `commandNames` lists every emitted command with the sources of its names (design 8.1).
 *
 * Each servers table binds the origins of its own level only (design 6.4), so a credential for one
 * operation never reaches a host accepted only for another or only at the root. The domain emitter
 * reads the validation copy normalize derived, and help reads the defaults its edits refused. Help's REFUSED line
 * reads every diagnostic so far, normalize's element and field refusals among them, which `emitCli` takes beside the
 * plan. The names plan reports renames as notices only, so the report carries no rename
 * pairs, and it emits no command for an operation the author config skips (design 8.2): the report's `skipped`
 * entries are the plan's.
 */
const generation = (
	input: GenerateInput,
	config: GenerateConfig
): Effect.Effect<
	Generation,
	Exclude<GenerateError, RunLockHeld | RunLockUnavailable | WriteRefused>,
	FileSystem.FileSystem | Path.Path | Digest.Digest
> =>
	Effect.gen(function* generateGen() {
		const { document } = input
		const configDocument = config.document
		const author = yield* readConfig(config)
		const bytes = yield* readSpec(input).pipe(
			Effect.mapError((refusal) => refused(new DocumentRefused())([refusal.diagnostic]))
		)
		const {
			api,
			diagnostics: analyzed,
			order,
			validation
		} = yield* analyze(input, bytes, author.value, configDocument)
		const serversContext = {
			config: author.value,
			configDocument,
			document,
			line: api.line,
			openapi: api.openapi
		}
		const bound = boundOrigins(api.servers, serversContext)
		const plan = yield* planNames(api, {
			config: author.value,
			configDocument,
			strict: input.strict
		})
		const planned = sortDiagnostics(
			order,
			distinctDiagnostics([...analyzed, ...bound.diagnostics, ...plan.diagnostics])
		)
		if (Arr.some(planned, isDocumentRefusal)) {
			return yield* refused(new DocumentRefused())(planned)
		}

		const cli = yield* emitCli({
			api,
			config: author.value,
			diagnostics: planned,
			plan,
			validationEdits: validation.edits
		})
		const refusedKeys = Arr.map(cli.refusals, (refusal) => refusal.operation)
		const emittedApi: Api = {
			...api,
			operations: Arr.filter(api.operations, (operation) => !refusedBy(cli.refusals, operation))
		}
		const domain = yield* emitDomainSchemas(
			validation.definitions,
			[...requestRoots(emittedApi), ...eventRoots(emittedApi)],
			plan.domain
		)
		const apiFiles = yield* emitApi({
			api,
			boundOrigins: (servers) => boundOrigins(servers, serversContext).origins,
			plan,
			refused: refusedKeys
		})
		const commands = commandOrder(plan)
		const emitted = yield* Effect.forEach(refusedOperations(cli.refusals), (refusal) =>
			emitRefusal(api, refusal, commands)
		)
		const diagnostics = sortDiagnostics(order, distinctDiagnostics([...planned, ...emitted]))
		if (input.strict && Arr.some(diagnostics, isRefusal)) {
			return yield* refused(new StrictRefused())(diagnostics)
		}

		const scaffold = yield* emitScaffold({
			api,
			config: author.value,
			diagnostics,
			plan,
			root: cli.root
		})
		const { version } = generatorManifest
		const documentSha256 = yield* sha256Hex(bytes)
		const configSha256 = yield* sha256Hex(author.bytes)
		const report = makeGenerationReport({
			acceptedServers: acceptedServers(api),
			commandNames: commandNames(commands, cli.refusals),
			diagnostics,
			inputs: [
				{ document, sha256: documentSha256 },
				...memberInputs(input.documents),
				{ document: configDocument, sha256: configSha256 }
			],
			nonStandard: nonStandardEntries(api, order),
			renames: [],
			schemes: api.securitySchemes,
			skipped: skippedEntries(plan.skipped, order),
			version
		})
		const files: readonly EmittedFile[] = [
			domain,
			...apiFiles,
			...cli.files,
			...scaffold,
			{ content: printGenerationReport(report, document), path: reportPath }
		]
		const made: Generation = { diagnostics, files, report }

		return made
	})

/**
 * Generates a CLI package (`generation`) and writes every file and `generation-report.json` into
 * `input.outDir` in one run (write/index.ts writeFiles).
 */
export const generate = (
	input: GenerateInput,
	config: GenerateConfig
): Effect.Effect<
	GenerateResult,
	GenerateError,
	FileSystem.FileSystem | Path.Path | Digest.Digest
> =>
	Effect.gen(function* writeGeneration() {
		const { diagnostics, files, report } = yield* generation(input, config)
		const notices = yield* writeFiles(input.outDir, files)

		return {
			diagnostics,
			files: Arr.sort(
				Arr.map(files, (file) => file.path),
				Order.String
			),
			notices,
			report
		}
	})

/**
 * `generate --check`: the same generation (`generation`), compared with `input.outDir` instead of
 * written there (write/index.ts checkFiles), so nothing is written and no lock is taken. The
 * differences come back in path order, every file the run writes included, its report and
 * manifest among them; none is a passing check.
 */
export const checkGeneration = (
	input: GenerateInput,
	config: GenerateConfig
): Effect.Effect<
	readonly CheckDifference[],
	Exclude<GenerateError, RunLockHeld | RunLockUnavailable>,
	FileSystem.FileSystem | Path.Path | Digest.Digest
> => Effect.flatMap(generation(input, config), ({ files }) => checkFiles(input.outDir, files))
