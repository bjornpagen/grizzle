/**
 * The v1 importer (packages/oracle/src/import) is test-only oracle tooling, deleted at cutover with the v1 format's migration: no
 * v1 reader reaches what ships (Bjorn, CUTOVER-3: no v1 parser, replay, dual-format or compatibility logic in next after
 * cutover).
 *
 * - Property: for every shipped package (cli, edge, engine, pg, run, schema, text) and the compiler, no manifest
 *   depends on the oracle and no source names it (its package name, its `#oracle/` imports, or its path). Oracle: the
 *   specification, the cutover rule, read over each package's manifest and every source file as the checkout holds
 *   them.
 *
 * Features: none.
 */

import { assert } from "@bjornpagen/testing/assert"
import { Checkout } from "@bjornpagen/testing/checkout"
import { finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, String as Str } from "effect"
import { directoryEntries, fileText, isDirectory, joinPath } from "#test/support/files.ts"

/** What ships: every package but the oracle, and the compiler. */
const shipped = [
	"packages/cli",
	"packages/edge",
	"packages/engine",
	"packages/pg",
	"packages/run",
	"packages/schema",
	"packages/text",
	"compiler"
] as const

/** The specifiers by which a file could import the oracle: its package, its `#oracle/` imports, a path into it. */
const oracleNames = [
	"@bjornpagen/grizzle-oracle",
	"#oracle/",
	"../oracle/",
	"packages/oracle/src"
] as const

/** The files of a shipped directory whose text could name a dependency: manifests and sources. */
const readable = (path: string): boolean =>
	!Str.includes("node_modules/")(path) &&
	!Str.includes("/build/")(path) &&
	(Str.endsWith("package.json")(path) ||
		Str.endsWith(".ts")(path) ||
		Str.endsWith(".mts")(path) ||
		Str.endsWith(".js")(path) ||
		Str.endsWith(".idr")(path) ||
		Str.endsWith(".ipkg")(path))

/** No shipped package or the compiler names the oracle, whose importer reads v1. */
export const nothingShippedReachesTheV1Importer = property.exhaust(
	finite(
		(source) => shipped[source.draw((s) => s.choose(0, shipped.length - 1))] ?? "packages/cli"
	),
	{
		box: "every shipped package and the compiler, each file read whole",
		needs: { checkout: Checkout.dir },
		situations: [],
		check: (resources) => (directory: string) =>
			Effect.gen(function* () {
				const checkout = yield* resources.checkout
				const root = joinPath(checkout, directory)
				const present = yield* isDirectory(root)
				if (!present) {
					return
				}
				const entries = yield* directoryEntries(root)
				const files = Arr.filter(entries, readable)
				const named: Array<string> = []
				for (const file of files) {
					const text = yield* fileText(joinPath(root, file))
					for (const name of oracleNames) {
						if (Str.includes(name)(text)) {
							named.push(`${directory}/${file} names ${name}`)
						}
					}
				}
				assert.deepEqual(named, [], Arr.join(named, "\n"))
			}),
		oracle: { kind: "specification", name: "CUTOVER-3: no v1 reader in what ships" },
		show: (directory) => directory,
		kept: [],
		kills: [
			{
				file: "packages/run/package.json",
				original: '\t"name": "@bjornpagen/grizzle-run",',
				replacement:
					'\t"name": "@bjornpagen/grizzle-run",\n\t"oracle": "@bjornpagen/grizzle-oracle",',
				why: "A shipped package's manifest reaches the oracle, so the v1 importer ships."
			}
		]
	}
)
