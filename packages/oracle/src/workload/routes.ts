import { Array as Arr, Effect, FileSystem, Option, Order, String as Str } from "effect"
import { isObject, itemsOf, type Json, jsonNull, member, parseJson } from "#oracle/json.ts"

/**
 * One route a login serves, as its OpenAPI document states it: `POST <path>`, the program's wire digest every call
 * names in its `grizzle-wire` header, its request body's schema, and the
 * document it is read against (its `$ref`s' root).
 */
export interface Route {
	readonly path: string
	readonly operation: string
	readonly wire: string
	readonly body: Json
	readonly document: Json
}

/** The `grizzle-wire` header's const among an operation's parameters, or the empty text where it names none. */
const wireOf = (operation: Json): string => {
	const parameters = member(operation, "parameters")
	const list = Option.match(parameters, { onNone: () => [], onSome: itemsOf })
	for (const parameter of list) {
		if (Option.contains(member(parameter, "name"), "grizzle-wire")) {
			const value = Option.flatMap(member(parameter, "schema"), (s) => member(s, "const"))
			if (Option.isSome(value) && typeof value.value === "string") {
				return value.value
			}
		}
	}
	return ""
}

/** The routes of one OpenAPI document, in path order. */
const routesOf = (document: Json): ReadonlyArray<Route> => {
	const paths = member(document, "paths")
	if (Option.isNone(paths) || !isObject(paths.value)) {
		return []
	}
	const table = paths.value
	const keys: ReadonlyArray<string> = [...table.members.keys()]
	return Arr.flatMap(Arr.sort(keys, Order.String), (path: string) => {
		const post = member(table.members.get(path) ?? jsonNull, "post")
		if (Option.isNone(post)) {
			return []
		}
		const operation = post.value
		const body = Option.flatMap(member(operation, "requestBody"), (b) =>
			Option.flatMap(member(b, "content"), (c) =>
				Option.flatMap(member(c, "application/json"), (j) => member(j, "schema"))
			)
		)
		const route: Route = {
			path,
			operation: Option.match(member(operation, "operationId"), {
				onNone: () => path,
				onSome: (id) => (typeof id === "string" ? id : path)
			}),
			wire: wireOf(operation),
			body: Option.getOrElse(body, (): Json => jsonNull),
			document
		}
		return [route]
	})
}

/**
 * Every route of every OpenAPI document a configuration's migrations directory holds (`<schema>/openapi/<login>.json`),
 * in path order: what a workload calls.
 */
export const routesIn = Effect.fn("routesIn")(function* (migrations: string) {
	const fs = yield* FileSystem.FileSystem
	if (!(yield* fs.exists(migrations))) {
		const none: ReadonlyArray<Route> = []
		return none
	}
	const files = (listed: ReadonlyArray<string>) =>
		Arr.sort(
			Arr.filter(
				listed,
				(path) => Str.includes("/openapi/")(`/${path}`) && Str.endsWith(".json")(path)
			),
			Order.String
		)
	const listed = yield* fs.readDirectory(migrations, { recursive: true })
	const documents = yield* Effect.forEach(files(listed), (file) =>
		Effect.map(fs.readFileString(`${migrations}/${file}`), parseJson)
	)
	return Arr.flatMap(documents, (document) =>
		Option.isSome(document) ? routesOf(document.value) : []
	)
})
