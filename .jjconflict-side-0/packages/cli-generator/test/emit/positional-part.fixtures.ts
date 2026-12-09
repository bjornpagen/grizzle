/**
 * What the property of positional-part.test.ts reads: a 3.2 multipart body whose part `pages` nests its files by
 * position (one `application/pdf` position, with or without an item rule), its flag renamed by the author config or
 * not; and the api and cli modules generated for it.
 */

import type { Json } from "@bjornpagen/grizzle-text/utf8"
import { boolean, finite, type FiniteSpace } from "@bjornpagen/testing/gen"
import { Array as Arr, Effect, Option, String as Str } from "effect"
import { emitApi } from "#emit/api.ts"
import { emitCli } from "#emit/cli.ts"
import { planNames } from "#names/index.ts"
import { authorConfigOf, configUri, documentAt, normalizedAt } from "#test/support/normalizing.ts"

/** One case: whether the author config renames the part's flag, and whether its nested level has an item rule. */
export type PositionalCase = Readonly<{ renamed: boolean; item: boolean }>

export const positionalSpace: FiniteSpace<PositionalCase> = finite((source) => ({
	renamed: source.draw(boolean),
	item: source.draw(boolean)
}))

const documentOf = (c: PositionalCase): Json =>
	documentAt("3.2", {
		paths: {
			"/docs": {
				post: {
					operationId: "upload",
					requestBody: {
						content: {
							"multipart/form-data": {
								encoding: {
									pages: {
										contentType: "multipart/mixed",
										prefixEncoding: [{ contentType: "application/pdf" }],
										...(c.item ? { itemEncoding: { contentType: "image/png" } } : {})
									}
								},
								schema: {
									properties: {
										pages: {
											items: { contentMediaType: "application/pdf", type: "string" },
											type: "array"
										}
									},
									type: "object"
								}
							}
						}
					},
					responses: { "204": { description: "done" } }
				}
			}
		}
	})

/** The flag the part takes: its own name, or the author config's. */
export const flagOf = (c: PositionalCase): string => (c.renamed ? "scan" : "pages")

const configOf = (c: PositionalCase): Readonly<Record<string, Json>> =>
	c.renamed
		? { naming: { operations: { upload: { fields: { "/pages": { flag: "scan" } } } } } }
		: {}

/** The generated api modules' text and the cli modules', by path. */
export type Generated = Readonly<{
	api: ReadonlyArray<readonly [path: string, content: string]>
	cli: ReadonlyArray<readonly [path: string, content: string]>
}>

export const generatedOf = (c: PositionalCase) =>
	Effect.gen(function* () {
		const extra = configOf(c)
		const { api, diagnostics } = yield* normalizedAt("3.2", documentOf(c), extra)
		const config = yield* authorConfigOf(extra)
		const plan = yield* planNames(api, { config, configDocument: configUri, strict: false })
		const cli = yield* emitCli({
			api,
			config,
			diagnostics: [...diagnostics, ...plan.diagnostics],
			plan,
			validationEdits: []
		})
		const files = yield* emitApi({
			api,
			boundOrigins: () => [],
			plan,
			refused: Arr.map(cli.refusals, (refusal) => refusal.operation)
		})
		const generated: Generated = {
			api: Arr.map(
				Arr.filter(files, (file) => Str.startsWith("src/api/")(file.path)),
				(file) => [file.path, file.content] as const
			),
			cli: Arr.map(cli.files, (file) => [file.path, file.content] as const)
		}
		return generated
	})

/** The cli module that holds the upload command. */
export const commandModule = (generated: Generated): Option.Option<string> =>
	Option.map(
		Arr.findFirst(generated.cli, ([, content]) => Str.includes('"upload"')(content)),
		([, content]) => content
	)

export type PositionalFeature = "flag renamed" | "flag its own" | "positions bounded" | "item rule"

export const positionalFeatures = (c: PositionalCase): ReadonlyArray<PositionalFeature> => [
	c.renamed ? "flag renamed" : "flag its own",
	c.item ? "item rule" : "positions bounded"
]
