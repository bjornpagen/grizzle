/**
 * A description's span files are paths from the project root (the directory of grizzle.config.ts), whichever package
 * of the workspace a module stands in: a module under the root by its path below it, a module of another package (a
 * bundle's config listing a sibling package's modules, metis analytics listing QTI's) by `..` segments first, the one
 * form the engine's project path admits (Desc.Ast's isProjectPath), never the absolute path the runtime names it by.
 *
 * Oracle: the specification, Desc.Ast's isProjectPath (`/`-separated non-empty segments, no `.`, `..` only first, a
 * plain last segment) and the CLI's module paths (path.relative from the project root).
 */

import * as g from "@bjornpagen/grizzle-schema"
import { descOf } from "@bjornpagen/grizzle-schema/desc-of"
import { assert } from "@bjornpagen/testing/assert"
import { element, finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { regex } from "arkregex"
import { Array as Arr, Effect, Option } from "effect"
import { repoRoot } from "#test/support/files.ts"

/** This module, as each case's project root names it. */
const here = "test/unit/schema/project-paths.test.ts"

const cases = ["the module under the root", "the module in a sibling package"] as const
type Case = (typeof cases)[number]

/** Each case's project root, and the path from it to this module (where every declaration below is built). */
const rootOf: Readonly<Record<Case, readonly [string, string]>> = {
	"the module under the root": [repoRoot, here],
	"the module in a sibling package": [`${repoRoot}/packages/cli`, `../../${here}`]
}

/** A path the engine admits as a project path: Desc.Ast's isProjectPath, as a pattern. */
const projectPath = regex("^(\\.\\./)*(?!\\.\\.?(/|$))[^/]+(/(?!\\.\\.?(/|$))[^/]+)*$", "u")

export const aSpanFileIsAPathFromTheProjectRoot = property.exhaust(
	finite((source) => source.draw(element(cases))),
	{
		needs: {},
		situations: [],
		check: () => (c: Case) =>
			Effect.sync(() => {
				const [root, expected] = rootOf[c]
				const R = g.relation("R", { k: g.int8 }, (r) => [r.k])
				const L = g.schema("Paths", [R], [])
				const described = descOf(root, [{ module: expected, export: "L", value: L }])
				assert.ok(described.kind !== "refused", `${c} is described`)
				const input = Option.getOrElse(Arr.head(described.inputs), () =>
					assert.fail("one installation")
				)
				assert.deepEqual(
					input.spans.files,
					[expected],
					"every span in this module, by its path from the root"
				)
				assert.ok(
					Arr.every(input.spans.files, (f) => projectPath.test(f)),
					"each a project path: `..` segments first, then plain ones"
				)
			}),
		oracle: { kind: "specification", name: "Desc.Ast's isProjectPath and the CLI's module paths" },
		box: "a module under the project root, and one in a sibling package of the workspace",
		kept: [],
		kills: [
			{
				file: "packages/schema/src/desc-of.ts",
				original: '[...r.slice(common).map(() => ".."), ...f.slice(common)].join("/")',
				replacement: 'f.slice(common).join("/")',
				why: "A module outside the root loses its `..` segments: its path names a file under the root."
			}
		]
	}
)
