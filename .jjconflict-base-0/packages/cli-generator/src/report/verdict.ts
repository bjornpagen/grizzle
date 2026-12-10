import { Array as Arr } from "effect"
import { printJson } from "#emit/printer.ts"
import { isRefusal, scopeName } from "#model/diagnostic.ts"
import type { Diagnostic, ScopeName } from "#model/diagnostic.ts"
import type { Verdict } from "#model/verdict.ts"
import type { CommandNameSource } from "#names/plan.ts"

type VerdictClass = Verdict["verdict"]

/**
 * What one corpus run knows about a pinned specification. `diagnostics` arrive already in
 * diagnostic order (design 3.7); the verdict keeps that order. `operations.refused` is derived, so
 * the three operation counts cannot disagree.
 */
interface VerdictInput {
	/** The report's `commandNames`, by the source of each command name. */
	readonly commandNames: readonly { readonly command: CommandNameSource }[]
	readonly corpusVersion: number
	readonly coverage: Verdict["coverage"]
	readonly diagnostics: readonly Diagnostic[]
	readonly generator: Verdict["generator"]
	readonly informational: number
	/** The report's `nonStandard` entries; only their choice, pointer and row reach the verdict. */
	readonly nonStandard: Verdict["nonStandard"]
	readonly operations: { readonly generated: number; readonly total: number }
	readonly spec: Verdict["spec"]
	readonly twinEquality: Verdict["twinEquality"]
}

type CommandSources = Verdict["commandSources"]

const sourceBucket: Readonly<Record<CommandNameSource, keyof CommandSources>> = {
	config: "config",
	operationId: "fold",
	route: "fold",
	"x-fern": "fern",
	"x-forge": "forge"
}

const countSources = (names: VerdictInput["commandNames"]): CommandSources => {
	const counts = { config: 0, fern: 0, fold: 0, forge: 0 }
	for (const { command } of names) {
		counts[sourceBucket[command]] += 1
	}

	return counts
}

const refusalsOfScope = (diagnostics: readonly Diagnostic[], scope: ScopeName): number =>
	Arr.filter(
		diagnostics,
		(diagnostic) => isRefusal(diagnostic) && scopeName(diagnostic.scope) === scope
	).length

/**
 * Design 8.2: `refused` when any document refusal exists, `partly-refused` when any other refusal
 * exists, an operation, element or field refusal (the CLI was emitted), otherwise `accepted`.
 * Notices never change the class.
 */
export const classifyVerdict = (diagnostics: readonly Diagnostic[]): VerdictClass => {
	if (refusalsOfScope(diagnostics, "document") > 0) {
		return "refused"
	}

	return Arr.some(diagnostics, isRefusal) ? "partly-refused" : "accepted"
}

/**
 * Builds the verdict value (design 8.2) from a diagnostic list: counts, the class, and every
 * refusal and notice listed in the order given. Non-standard entries are counted and listed but
 * never change the class.
 */
export const makeVerdict = (input: VerdictInput): Verdict => {
	const { diagnostics } = input
	const notices = Arr.filter(diagnostics, (diagnostic) => !isRefusal(diagnostic))

	return {
		commandSources: countSources(input.commandNames),
		corpusVersion: input.corpusVersion,
		counts: {
			informational: input.informational,
			nonStandard: input.nonStandard.length,
			notices: notices.length,
			operations: {
				generated: input.operations.generated,
				refused: input.operations.total - input.operations.generated,
				total: input.operations.total
			},
			refusals: {
				document: refusalsOfScope(diagnostics, "document"),
				element: refusalsOfScope(diagnostics, "element"),
				field: refusalsOfScope(diagnostics, "field"),
				operation: refusalsOfScope(diagnostics, "operation")
			}
		},
		coverage: input.coverage,
		generator: input.generator,
		nonStandard: Arr.map(input.nonStandard, ({ choice, pointer, row }) => ({
			choice,
			pointer,
			row
		})),
		notices: Arr.map(notices, ({ code, pointer, row }) => ({ code, pointer, row })),
		refusals: Arr.map(Arr.filter(diagnostics, isRefusal), ({ code, pointer, row, scope }) => ({
			code,
			pointer,
			row,
			scope: scopeName(scope)
		})),
		spec: input.spec,
		twinEquality: input.twinEquality,
		verdict: classifyVerdict(diagnostics)
	}
}

/**
 * Prints the verdict file in the `docs/printer.md` JSON layout, with sorted keys and a final newline. Its counts are
 * lengths and its digests the generator's own (Sha256Hex), so the value is the file.
 */
export const printVerdict = (verdict: Verdict): string => printJson(verdict)
