import { jsonText } from "@bjornpagen/grizzle-text/utf8"
import { Data, Effect, FileSystem, Path, Predicate } from "effect"
import { parse, stringify } from "yaml"

/**
 * grizzle's workspace root, whose `pnpm-workspace.yaml` states the catalog and whose installed dependencies a `linked`
 * build resolves.
 */
export const workspaceRoot = new URL("../../../..", import.meta.url).pathname

/** grizzle's `pnpm-workspace.yaml` states no catalog the scratch workspace can carry: not a mapping, or none in it. */
export class CatalogUnreadable extends Data.TaggedError("CatalogUnreadable")<{
	readonly path: string
}> {}

/** grizzle's own catalog, read from its `pnpm-workspace.yaml`: each package's version, by name. */
export const grizzleCatalog = Effect.fn("grizzleCatalog")(function* () {
	const fs = yield* FileSystem.FileSystem
	const path = yield* Path.Path
	const source = path.join(workspaceRoot, "pnpm-workspace.yaml")
	const text = yield* fs.readFileString(source)
	const workspace: unknown = parse(text)
	const catalog: unknown = Predicate.isObject(workspace) ? workspace["catalog"] : undefined
	return Predicate.isObject(catalog) ? catalog : yield* new CatalogUnreadable({ path: source })
})

/**
 * Makes `dir`, a generated package, the root of a workspace of its own, as a consumer's workspace holds it: its
 * `pnpm-workspace.yaml` carries grizzle's own catalog (grizzleCatalog), strict as grizzle's is, so each `catalog:`
 * dependency the package names resolves to the version grizzle runs on, and `pnpm install` writes the package's
 * lockfile. A name the catalog does not hold fails the install, as it would in a consumer's workspace.
 */
export const catalogWorkspace = Effect.fn("catalogWorkspace")(function* (dir: string) {
	const fs = yield* FileSystem.FileSystem
	const path = yield* Path.Path
	const catalog = yield* grizzleCatalog()
	yield* fs.writeFileString(
		path.join(dir, "pnpm-workspace.yaml"),
		stringify({ catalogMode: "strict", catalog })
	)
})

/**
 * Writes `<dir>/tsconfig.json`, the base a generated package in `dir` extends by the `../tsconfig.json` its author config
 * names, as a consumer's workspace holds its own: grizzle's root config, so the package is checked under grizzle's
 * compiler options and its Effect language service plugin, exactly as grizzle's own code is.
 */
export const consumerTsconfig = Effect.fn("consumerTsconfig")(function* (dir: string) {
	const fs = yield* FileSystem.FileSystem
	const path = yield* Path.Path
	yield* fs.writeFileString(
		path.join(dir, "tsconfig.json"),
		jsonText({ extends: path.join(workspaceRoot, "tsconfig.json") })
	)
})
