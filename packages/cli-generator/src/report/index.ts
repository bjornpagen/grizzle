import type { Json } from "@bjornpagen/grizzle-text/utf8"
import { Array as Arr, Order } from "effect"
import { printJson } from "#emit/printer.ts"
import type { DocumentUri } from "#model/brands.ts"
import { diagnosticJson, isRefusal, pointerOrder } from "#model/diagnostic.ts"
import type { Diagnostic } from "#model/diagnostic.ts"
import type { Sha256Hex } from "#model/digest.ts"
import { bodyAlternatives } from "#model/entities.ts"
import type { Operation, SecurityScheme } from "#model/entities.ts"
import type { NonStandardChoice, NonStandardUse } from "#model/non-standard.ts"
import { markedUses, nonStandardUses } from "#model/non-standard.ts"
import type { JsonPointer } from "#model/pointer.ts"
import { documentLabel } from "#model/uri.ts"
import type { CommandNameSource, GroupNameSource } from "#names/plan.ts"

/**
 * What a command is to its operation: its primary command, or an alias by its index in the author-config `aliases` or
 * else in `x-forge-aliases`.
 */
type CommandNameRole = Readonly<{ _tag: "primary" }> | Readonly<{ _tag: "alias"; index: number }>

/**
 * One emitted command (design 8.1 `commandNames`): its visible path (group names, then the
 * command), the operation's use site, the source of each name, and its role.
 */
export type CommandName = {
	readonly command: CommandNameSource
	readonly document: DocumentUri
	readonly group: GroupNameSource
	readonly path: ReadonlyArray<string>
	readonly pointer: JsonPointer
	readonly role: CommandNameRole
}

/**
 * One element the author config made non-standard (design 8.1 `nonStandard`, 6.1): the choice and
 * the config key that made it, the element's use site, and the row it departs from.
 */
type NonStandardEntry = {
	readonly choice: NonStandardChoice
	readonly configKey: `nonStandard.${NonStandardChoice}`
	readonly document: DocumentUri
	readonly pointer: JsonPointer
	readonly row: "PRM-27"
}

/**
 * One operation the author config skipped (design 8.2): a recorded choice, not a refusal, so it has no command and
 * coverage counts it and its subtree as accounted for. The config names it by its operationId
 * (`naming.operations[<id>].skip`), or keys it by its pointer (`naming.byPointer`) where it declares none.
 */
type SkippedOperation =
	| Readonly<{
			_tag: "named"
			document: DocumentUri
			operationId: string
			pointer: JsonPointer
			reason: "config-skip"
	  }>
	| Readonly<{ _tag: "keyed"; document: DocumentUri; pointer: JsonPointer; reason: "config-skip" }>

/**
 * `generation-report.json` (design 8.1, 3.7): what one run refused, noticed, renamed and accepted,
 * and the digests of its inputs, each a digest the generator computed (Sha256Hex). There is no
 * timestamp, so equal inputs give equal bytes. Fields are alphabetical; the order that matters is
 * carried by arrays. It is JSON as it stands, so printing it cannot fail.
 */
export type GenerationReport = {
	readonly acceptedServers: ReadonlyArray<string>
	/** The schemes the author config added (D-OQ3 (b)), each with the key that added it; none when it adds none. */
	readonly authorSuppliedSchemes: ReadonlyArray<{ readonly key: string; readonly name: string }>
	readonly commandNames: ReadonlyArray<CommandName>
	readonly generator: { readonly version: string }
	readonly inputs: ReadonlyArray<{ readonly document: DocumentUri; readonly sha256: Sha256Hex }>
	/** Always present, empty unless the author config switched a non-standard choice on. */
	readonly nonStandard: ReadonlyArray<NonStandardEntry>
	readonly notices: ReadonlyArray<Diagnostic>
	readonly refusals: ReadonlyArray<Diagnostic>
	readonly renames: ReadonlyArray<{
		readonly from: string
		readonly pointer: JsonPointer
		readonly to: string
	}>
	/** Always present, empty unless the author config skipped an operation. */
	readonly skipped: ReadonlyArray<SkippedOperation>
}

/**
 * What one run knows. `diagnostics` arrive already in diagnostic order (design 3.7), `inputs` in
 * document order and `commandNames` in command order; the report keeps each order.
 */
export interface GenerationReportInput {
	readonly acceptedServers: GenerationReport["acceptedServers"]
	/** The emitted commands in command order. */
	readonly commandNames: GenerationReport["commandNames"]
	readonly diagnostics: readonly Diagnostic[]
	readonly inputs: GenerationReport["inputs"]
	/** The non-standard elements in diagnostic order. */
	readonly nonStandard: GenerationReport["nonStandard"]
	readonly renames: GenerationReport["renames"]
	readonly schemes: readonly SecurityScheme[]
	/** The author-skipped operations in diagnostic order. */
	readonly skipped: GenerationReport["skipped"]
	readonly version: string
}

/** Diagnostic order (design 3.7) over use sites: document index, then pointer. */
interface UseSite {
	readonly document: string
	readonly pointer: string
}

const useSiteOrder = (documents: readonly string[]): Order.Order<UseSite> =>
	Order.combine(
		Order.mapInput(Order.Number, (entry: UseSite) => {
			const index = documents.indexOf(entry.document)

			return index === -1 ? documents.length : index
		}),
		Order.mapInput(pointerOrder, (entry: UseSite) => entry.pointer)
	)

const entryAt = ({ choice, origin }: NonStandardUse): NonStandardEntry => ({
	choice,
	configKey: `nonStandard.${choice}`,
	document: origin.document,
	pointer: origin.pointer,
	row: "PRM-27"
})

/**
 * The elements of the emitted operations that carry the non-standard marker (design 6.1): query
 * parameters, and form Encoding entries of bodies and of `querystring` form content, that the
 * author config sends in the bracket convention (`deepObjectBrackets`) or whose scalar value it
 * sends as `name=value` (`deepObjectScalars`). The markers are read as the model holds them, never
 * inferred; a model with none lists none. An element both switches mark is listed once per
 * choice. Entries are in diagnostic order over `documents`, then by choice.
 */
export const nonStandardEntries = (
	operations: readonly Operation[],
	documents: readonly string[]
): GenerationReport["nonStandard"] => {
	const marked = Arr.flatMap(operations, (operation) => [
		...Arr.flatMap(operation.parameters, ({ serialization }) => nonStandardUses(serialization)),
		...Arr.flatMap(bodyAlternatives(operation), (alternative) =>
			Arr.flatMap(alternative.encoding, markedUses)
		)
	])

	return Arr.sort(
		Arr.map(marked, entryAt),
		Order.combine(
			useSiteOrder(documents),
			Order.mapInput(Order.String, (entry: NonStandardEntry) => entry.choice)
		)
	)
}

/**
 * The report entries for the operations the author config skipped, in diagnostic order over
 * `documents`. Which operations are skipped is the names plan's rule; the caller passes them.
 */
export const skippedEntries = (
	operations: readonly Operation[],
	documents: readonly string[]
): GenerationReport["skipped"] =>
	Arr.sort(
		Arr.map(operations, ({ name, origin }): SkippedOperation => {
			switch (name._tag) {
				case "Route":
					return {
						_tag: "keyed",
						document: origin.document,
						pointer: origin.pointer,
						reason: "config-skip"
					}
				case "OperationId":
					return {
						_tag: "named",
						document: origin.document,
						operationId: name.operationId,
						pointer: origin.pointer,
						reason: "config-skip"
					}
			}
		}),
		useSiteOrder(documents)
	)

/**
 * Splits the diagnostics by severity into the report value, keeping their order.
 */
export const makeGenerationReport = (input: GenerationReportInput): GenerationReport => ({
	acceptedServers: input.acceptedServers,
	authorSuppliedSchemes: Arr.map(
		Arr.filter(input.schemes, (scheme) => scheme.source === "author-supplied"),
		(scheme) => ({ key: `security.add.schemes.${scheme.name}`, name: scheme.name })
	),
	commandNames: input.commandNames,
	generator: { version: input.version },
	inputs: input.inputs,
	nonStandard: input.nonStandard,
	notices: Arr.filter(input.diagnostics, (diagnostic) => !isRefusal(diagnostic)),
	refusals: Arr.filter(input.diagnostics, isRefusal),
	renames: input.renames,
	skipped: input.skipped
})

/** A value naming a document, the document written as its label: what the report file holds in its place. */
type Labelled<A extends Readonly<{ document: DocumentUri }>> = Omit<A, "document"> &
	Readonly<{ document: string }>

/** Writes a value's document as its label against the entry (model/uri.ts documentLabel). */
const labelledBy =
	(entry: DocumentUri) =>
	<A extends Readonly<{ document: DocumentUri }>>(value: A): Labelled<A> => ({
		...value,
		document: documentLabel(entry, value.document)
	})

/** A command name as the report file holds it: an alias's index as `alias`, a primary command's as no member. */
const commandNameJson = (name: CommandName, label: (document: DocumentUri) => string): Json => {
	const written = {
		command: name.command,
		document: label(name.document),
		group: name.group,
		path: name.path,
		pointer: name.pointer
	}

	switch (name.role._tag) {
		case "primary":
			return written
		case "alias":
			return { ...written, alias: name.role.index }
	}
}

/** A skipped operation as the report file holds it: a named one's operationId, a keyed one's pointer alone. */
const skippedJson = (skipped: SkippedOperation, label: (document: DocumentUri) => string): Json => {
	switch (skipped._tag) {
		case "named":
			return {
				document: label(skipped.document),
				operationId: skipped.operationId,
				pointer: skipped.pointer,
				reason: skipped.reason
			}
		case "keyed":
			return { document: label(skipped.document), pointer: skipped.pointer, reason: skipped.reason }
	}
}

/**
 * The report as its file holds it: every document it names (an input, a command, a non-standard element, a skipped
 * operation, a diagnostic and its related origins) written as its label against the entry, so the file names no host
 * path and two runs over the same inputs from different directories write the same bytes. Each field that names a
 * document is labelled by its type; no member is rewritten by its name.
 */
const reportFile = (report: GenerationReport, entry: DocumentUri): Json => {
	const label = (document: DocumentUri): string => documentLabel(entry, document)

	return {
		acceptedServers: report.acceptedServers,
		...(Arr.isReadonlyArrayNonEmpty(report.authorSuppliedSchemes)
			? { authorSuppliedSchemes: report.authorSuppliedSchemes }
			: {}),
		commandNames: Arr.map(report.commandNames, (name) => commandNameJson(name, label)),
		generator: report.generator,
		inputs: Arr.map(report.inputs, ({ document, sha256 }) => ({
			document: label(document),
			sha256
		})),
		nonStandard: Arr.map(report.nonStandard, labelledBy(entry)),
		notices: Arr.map(report.notices, (diagnostic) => diagnosticJson(diagnostic, label)),
		refusals: Arr.map(report.refusals, (diagnostic) => diagnosticJson(diagnostic, label)),
		renames: report.renames,
		skipped: Arr.map(report.skipped, (skipped) => skippedJson(skipped, label))
	}
}

/**
 * Prints the report file, its documents labelled against the run's entry document (`reportFile`), in
 * the `docs/printer.md` JSON layout, with sorted keys and a final newline.
 */
export const printGenerationReport = (report: GenerationReport, entry: DocumentUri): string =>
	printJson(reportFile(report, entry))
