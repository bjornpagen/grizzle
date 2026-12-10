/**
 * The CLI emitter's own refusals, by planted faults. A generated document gains one operation holding exactly one
 * construct the CLI emitter cannot express, from a named family; generation keeps the rest of the package and reports
 * that operation once, at its pointer, as `EMT-1/<reason>` for the family's reason, with no command named for it and
 * no `api/` builder (no api module states its pointer), and the same run under `--strict` writes nothing and is
 * refused as strict. The families: a boolean path parameter, a
 * path array before another positional, a path parameter written by content, form content in a query parameter (each
 * `unsupported-parameter`), and an event-stream request body, alone or beside an NDJSON or a text alternative
 * (`unsupported-body`).
 */
import { assert } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { type Case, property, ReplayToken } from "@bjornpagen/testing/property"
import { Scratch } from "@bjornpagen/testing/resources"
import { Array as Arr, Cause, Effect, Exit, FileSystem, Option, Path, String as Str } from "effect"
import { Digest } from "effect/crypto"
import { caseGen, type Family, generated, pointerOf } from "#test/emit/refusals.fixtures.ts"
import { digestService } from "#test/support/digest.ts"

/**
 * An operation holding one construct the CLI emitter cannot express is refused once at its pointer, and strict writes
 * nothing. Its budget is the count its suite stated before the conversion: 40 independent cases, and up to 100 steered
 * while a situation is unreached.
 */
export const emitRefusals = property.explore(caseGen, {
	needs: { dir: Scratch.dir, digest: digestService },
	situations: [
		"a boolean path parameter",
		"a path array before another positional",
		"a path parameter by content",
		"form content in a query parameter",
		"an event-stream request body",
		"an event-stream alternative beside others"
	] satisfies ReadonlyArray<Reached<Family>>,
	check:
		({ dir, digest }, k: Case<Family>) =>
		(drawnCase) =>
			Effect.gen(function* () {
				k.note(drawnCase.plant.family)
				const root = yield* dir
				const service = yield* digest
				const pointer = pointerOf(drawnCase.plant)
				const lenient = yield* Effect.provideService(
					generated(root, drawnCase, false),
					Digest.Digest,
					service
				)
				const strict = yield* Effect.provideService(
					generated(root, drawnCase, true),
					Digest.Digest,
					service
				)
				const result = yield* lenient.exit
				const fs = yield* FileSystem.FileSystem
				const paths = yield* Path.Path
				const apiDir = paths.join(root, "lenient", "out", "src", "api")
				const apiFiles = yield* fs.readDirectory(apiDir)
				const stating = yield* Effect.filter(apiFiles, (file) =>
					Effect.map(fs.readFileString(paths.join(apiDir, file)), (text) =>
						Str.includes(`pointer: "${pointer}"`)(text)
					)
				)
				assert.deepEqual(
					{
						refusals: Arr.map(
							Arr.filter(result.diagnostics, (diagnostic) => diagnostic.pointer === pointer),
							(diagnostic) => diagnostic.code
						),
						commands: Arr.filter(
							result.report.commandNames,
							(command) => command.pointer === pointer
						).length,
						builders: stating,
						strict: Exit.match(strict.exit, {
							onSuccess: () => Option.none<string>(),
							onFailure: (cause) =>
								cause.pipe(
									Cause.findErrorOption,
									Option.map((error) =>
										error._tag === "GenerateRefused" ? error.reason._tag : error._tag
									)
								)
						}),
						strictWrote: strict.written
					},
					{
						refusals: [`EMT-1/${drawnCase.plant.reason}`],
						commands: 0,
						builders: [],
						strict: Option.some("StrictRefused"),
						strictWrote: false
					}
				)
			}),
	oracle: {
		kind: "specification",
		name: "each planted family's EMT-1 reason, once at its pointer, and nothing written under --strict"
	},
	kept: [
		{
			token: ReplayToken(
				"packages/cli-generator/test/emit/refusals.test.ts#emitRefusals:3f.0:0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0"
			),
			reason:
				"a 3.0 document whose one planted operation cli/ refuses: api/ still emitted its builder, Input, Media, Security and Meta, which no command calls, since emitApi ran before emitCli and filtered on buildsParameter alone (neon-r2 cg-emit#1)",
			since: "2026-12-09"
		}
	],
	budget: { floor: 10, steered: 100 },
	kills: [
		{
			file: "packages/cli-generator/src/emit/api.ts",
			original: "\t\t!Arr.some(\n\t\t\trefused,",
			replacement: "\t\t!Arr.some(\n\t\t\trefused.slice(0, 0),",
			why: "api/ keeps the builders of the operations cli/ refused, which no command calls; the property fails on its kept case."
		},
		{
			file: "packages/cli-generator/src/normalize/operations.ts",
			original: "(operation) => !refusedByCheck(operation)",
			replacement: "(operation) => refusedByCheck(operation)",
			why: "Generation keeps only the operations an operation-scope refusal names and drops every other, so the package loses its commands and the refused one is emitted; the property fails (CATCH's evidence, mutant f7c533c2b1)."
		},
		{
			file: "packages/cli-generator/src/emit/cli.ts",
			original: "\t\t\treturn yield* refuseOperation(\n\t\t\t\tnew UnsupportedParameter(),\n",
			replacement: "\t\t\treturn yield* refuseOperation(\n\t\t\t\tnew UnsupportedBody(),\n",
			why: "An operation with a parameter the api layer does not build, a path parameter by content or form content in a query parameter, is refused as unsupported-body; the property fails."
		},
		{
			file: "packages/cli-generator/src/emit/cli.ts",
			original:
				'\t\tEffect.catchTag("OperationRefusal", ({ reason, subject }): Effect.Effect<OperationOutcome> =>\n\t\t\tEffect.succeed({\n\t\t\t\t_tag: "Refused",\n\t\t\t\trefusal: {\n\t\t\t\t\toperation: operation.key,\n\t\t\t\t\treason: operationRules[reason._tag],\n\t\t\t\t\tscope: "operation",\n\t\t\t\t\tsubject\n\t\t\t\t}\n\t\t\t})\n\t\t)',
			replacement:
				'\t\tEffect.catchTag("OperationRefusal", (): Effect.Effect<OperationOutcome, CliEmitError> =>\n\t\t\tEffect.fail(refuse(new UnknownPrimary(), command.name))\n\t\t)',
			why: "An operation refusal is not caught at its operation, so a boolean path parameter or an event-stream body fails the whole generation where it refused one operation; the property fails."
		}
	]
})
