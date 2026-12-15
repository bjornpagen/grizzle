/**
 * The surface guard at describe's boundary (packages/cli/src/describe.ts, packages/schema/src/surface.ts): a schema
 * module's call of the TypeScript API that lacks an argument (a v1-shaped call tsc would refuse, run by describe as
 * plain JavaScript) is refused where it is written, GZ0103 naming the function and each missing parameter, at import
 * (a principal of v1's seven arguments) and as describe runs a rule's body (an operator lacking its second operand),
 * never a TypeError.
 *
 * Oracle: the specification, surface.ts's JSDoc.
 */

import { assert } from "@bjornpagen/testing/assert"
import { element, finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, FileSystem, String as Str } from "effect"
import { describe } from "#cli/describe.ts"
import { diagnosticOf } from "#cli/errors.ts"
import { loadProject } from "#cli/project.ts"
import { joinPath, repoRoot } from "#test/support/files.ts"

const scratch = joinPath(repoRoot, ".turbo/grizzle-cli-tests")

const cases = [
	"a principal of seven arguments",
	"an update program of six arguments",
	"an operator lacking its operand"
] as const
type Case = (typeof cases)[number]

const moduleOf = (c: Case): string => `import * as g from "@bjornpagen/grizzle/schema"

const Item = g.relation("Item", { id: g.int8 }, (i) => [i.id])
export const L = g.schema("Guarded", [Item], [])
${
	c === "a principal of seven arguments"
		? `export const clerk = g.principal("clerk", L, [], [], [], [], [])`
		: c === "an update program of six arguments"
			? `export const add = g.updateProgram("add", L, g.call, g.transition(L).changes(() => []), [], [])`
			: `export const items = g.query("items", L).scans(Item).rule((r) => {
	const { i } = r.vars({ i: Item })
	return r.atom(Item, { id: i.id }).select(g.gt(i.id)).project({ id: i.id })
})`
}
`

const expected = (c: Case): string =>
	c === "an operator lacking its operand" ? "app.schema.ts:7:" : "app.schema.ts:5:"

export const aCallLackingAnArgumentIsRefusedWhereItIsWritten = property.exhaust(
	finite((source) => source.draw(element(cases))),
	{
		needs: {},
		situations: [],
		check: () => (c: Case) =>
			Effect.gen(function* () {
				const fs = yield* FileSystem.FileSystem
				yield* fs.makeDirectory(scratch, { recursive: true })
				const dir = yield* fs.makeTempDirectoryScoped({ directory: scratch, prefix: "surface-" })
				yield* fs.writeFileString(joinPath(dir, "app.schema.ts"), moduleOf(c))
				yield* fs.writeFileString(
					joinPath(dir, "grizzle.config.ts"),
					`export default { modules: ["app.schema.ts"], planAdvice: "off", installer: "bootstrapSuperuser", retirements: [] }\n`
				)
				const project = yield* loadProject(joinPath(dir, "grizzle.config.ts"))
				if (project.inputs.kind !== "modules") {
					return assert.fail("the project describes its modules")
				}
				const { reason } = yield* describe(project, project.inputs.modules).pipe(
					Effect.asVoid,
					Effect.flip
				)
				const { lines } = diagnosticOf(reason)
				const missing =
					c === "a principal of seven arguments"
						? "policies, scopes, opens are missing"
						: c === "an update program of six arguments"
							? "outcome is missing"
							: "is missing"
				assert.ok(
					lines.length === 1 &&
						Arr.every(
							lines,
							(l) =>
								Str.startsWith(expected(c))(l) &&
								Str.includes(" GZ0103 g.")(l) &&
								Str.includes(missing)(l)
						),
					`${c} is refused GZ0103 at its line, naming what it lacks: ${Arr.join(lines, " | ")}`
				)
			}).pipe(Effect.scoped, Effect.orDie),
		oracle: { kind: "specification", name: "surface.ts's JSDoc" },
		box: "a v1 principal and a v1 update program at import, and an operator missing its operand inside a rule describe runs",
		kept: [],
		kills: [
			{
				file: "packages/cli/src/describe.ts",
				original:
					"\t\t\tif (specifier === apiSpecifier && parent !== undefined && isSchemaModule(parent)) {",
				replacement: "\t\t\tif (false) {",
				why: "A schema module reads the unguarded API: its v1 call fails in the body, a TypeError, never a refusal."
			}
		]
	}
)
