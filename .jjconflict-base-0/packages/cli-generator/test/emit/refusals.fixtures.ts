import type { Json } from "@bjornpagen/grizzle-text/utf8"
import { element, type Gen, oneOf, shuffled } from "@bjornpagen/testing/gen"
import { Array as Arr, Effect, FileSystem, JsonPointer, Option, Path, Record, Stream } from "effect"
import { generate } from "#generate.ts"
import { entryAlone } from "#load/document-set.ts"
import { fixedDocumentUri } from "#model/brands.ts"
import { isObject } from "#model/json-tree.ts"
import type { JsonObject } from "#model/json-tree.ts"
import { configGen, configOf, documentGen, documentOf, textOf } from "#test/support/openapi-gen.ts"
import type { ConfigSketch, DocumentSketch } from "#test/support/openapi-gen.ts"

export type Family =
	| "a boolean path parameter"
	| "a path array before another positional"
	| "a path parameter by content"
	| "form content in a query parameter"
	| "an event-stream request body"
	| "an event-stream alternative beside others"

/** One planted operation: its path, method and Operation Object, the family it belongs to and the reason it earns. */
type Plant = Readonly<{
	path: string
	method: string
	operation: Json
	family: Family
	reason: "unsupported-parameter" | "unsupported-body"
}>

const ok = { "200": { description: "ok" } } as const

const pathParameter = (name: string, schema: Json) => ({
	in: "path",
	name,
	required: true,
	schema
})

/** The alternatives an event-stream body may sit beside, which never make it sendable. */
const EVENT_STREAM_COMPANIONS: Arr.NonEmptyReadonlyArray<readonly [string, Json]> = [
	["application/x-ndjson", { schema: { type: "object" } }],
	["text/plain", { schema: { type: "string" } }]
]

const plantGen: Gen<Plant> = oneOf<Plant>([
	(s) => ({
		path: "/planted/{flag}",
		method: s.draw(element(["get", "post", "delete"])),
		operation: {
			operationId: "planted",
			parameters: [pathParameter("flag", { type: "boolean" })],
			responses: ok
		},
		family: "a boolean path parameter",
		reason: "unsupported-parameter"
	}),
	(s) => ({
		path: "/planted/{ids}/{id}",
		method: s.draw(element(["get", "put"])),
		operation: {
			operationId: "planted",
			parameters: [
				pathParameter("ids", { type: "array", items: { type: "string" } }),
				pathParameter("id", { type: "string" })
			],
			responses: ok
		},
		family: "a path array before another positional",
		reason: "unsupported-parameter"
	}),
	(s) => ({
		path: "/planted/{id}",
		method: s.draw(element(["get", "patch"])),
		operation: {
			operationId: "planted",
			parameters: [
				{
					in: "path",
					name: "id",
					required: true,
					content: { "application/json": { schema: { type: "object" } } }
				}
			],
			responses: ok
		},
		family: "a path parameter by content",
		reason: "unsupported-parameter"
	}),
	(s) => ({
		path: "/planted",
		method: s.draw(element(["get", "post"])),
		operation: {
			operationId: "planted",
			parameters: [
				{
					in: "query",
					name: "filter",
					content: {
						"application/x-www-form-urlencoded": {
							schema: { type: "object", properties: { a: { type: "string" } } }
						}
					}
				}
			],
			responses: ok
		},
		family: "form content in a query parameter",
		reason: "unsupported-parameter"
	}),
	(s) => ({
		path: "/planted",
		method: s.draw(element(["post", "put"])),
		operation: {
			operationId: "planted",
			requestBody: {
				required: true,
				content: { "text/event-stream": { schema: { type: "string" } } }
			},
			responses: ok
		},
		family: "an event-stream request body",
		reason: "unsupported-body"
	}),
	(s) => ({
		path: "/planted",
		method: s.draw(element(["post", "put"])),
		operation: {
			operationId: "planted",
			requestBody: {
				required: true,
				content: Record.fromEntries<readonly [string, Json]>([
					["text/event-stream", { schema: { type: "string" } }],
					...s.draw(shuffled(EVENT_STREAM_COMPANIONS, { min: 1, max: 2 }))
				])
			},
			responses: ok
		},
		family: "an event-stream alternative beside others",
		reason: "unsupported-body"
	})
])

/** A generated document, an author config that fits it, and the operation planted into it. */
type RefusalCase = Readonly<{ document: DocumentSketch; config: ConfigSketch; plant: Plant }>

export const caseGen: Gen<RefusalCase> = (s) => {
	const document = s.draw(documentGen)
	return { document, config: s.draw(configGen(document)), plant: s.draw(plantGen) }
}

/** The document with the planted operation at its own path. */
const plantedDocument = (drawnCase: RefusalCase): JsonObject => {
	const document = documentOf(drawnCase.document)
	const paths = Record.get<string, Json>(document, "paths").pipe(
		Option.filter(isObject),
		Option.getOrElse((): JsonObject => ({}))
	)
	const planted: JsonObject = { [drawnCase.plant.method]: drawnCase.plant.operation }
	return Record.set<string, Json, string, Json>(
		document,
		"paths",
		Record.set<string, Json, string, Json>(paths, drawnCase.plant.path, planted)
	)
}

export const pointerOf = (plant: Plant): string =>
	`/paths/${JsonPointer.escapeToken(plant.path)}/${plant.method}`

/**
 * Generates the case under `dir`, the case's own directory, into `strict` or `lenient` beside its author config, and
 * gives the run's exit and whether it wrote its output directory.
 */
export const generated = (dir: string, drawnCase: RefusalCase, strict: boolean) =>
	Effect.gen(function* () {
		const fs = yield* FileSystem.FileSystem
		const path = yield* Path.Path
		const runDir = path.join(dir, strict ? "strict" : "lenient")
		yield* fs.makeDirectory(runDir)
		const configPath = path.join(runDir, "author-config.json")
		yield* fs.writeFileString(configPath, textOf(configOf(drawnCase.config)))
		const outDir = path.join(runDir, "out")
		const exit = yield* Effect.exit(
			generate(
				{
					document: fixedDocumentUri("file:///refusal/openapi.json"),
					documents: entryAlone,
					outDir,
					source: {
						_tag: "Stream",
						stream: Stream.make(new TextEncoder().encode(textOf(plantedDocument(drawnCase))))
					},
					strict
				},
				{ document: fixedDocumentUri("file:///refusal/author-config.json"), path: configPath }
			)
		)
		return { exit, written: yield* fs.exists(outDir) }
	})
