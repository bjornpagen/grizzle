/**
 * A login served through an MCP door (packages/engine/src/program/workload/mcp.ts): the door's declaration read once,
 * where mcp(login, declaration) is called, into its tools, resources, protected resource and admission read.
 *
 * Property: over declarations drawn part by part (mcp.fixtures.ts doorSketchGen) over a login of one role over Work (an
 * answered read, an insert-only write and one that puts and deletes), or of two roles, or of a live read: each part as
 * the valid declaration states it or spoiled one way (a tool absent, of the other kind's members or a blank title, a
 * changing write declared additive, a tool naming no program, a blank title, resources named twice or `..`, a resources
 * kind read by a getter that answers otherwise on its second read, a list whose own iterator yields items it does not
 * hold, a member beside the declaration's or a resource's own, a resource over http, an admission that writes, pages
 * or is live). The valid declaration is read, its tools one
 * per program in the login's order, each a read's or a write's by its program, its write's effects as declared, its
 * metadata path RFC 9728's and its admission the answered read; every other is refused by the first rule it breaks in
 * the door's order, or as malformed. Oracle: verdictOf, the door's rules in their order over the parts drawn.
 *
 * Features: the valid declaration, each rule's refusal, a malformed declaration.
 */

import { assert } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import type { McpRule } from "#compiler/core/causes.ts"
import { readMcpDeclaration } from "#compiler/program/workload/mcp.ts"
import { throwsRefused } from "#test/support/assert.ts"
import {
	declarationOf,
	doorSketchGen,
	loginOf,
	validToolNames,
	verdictOf
} from "#test/unit/workload/mcp.fixtures.ts"

type DoorFeature = "valid" | "malformed" | `refused: ${McpRule["kind"]}`
/** Every drawn declaration is read or refused as the door's rules, in their order, say. */
export const everyDoorDeclarationIsReadOrRefusedByTheFirstRuleItBreaks = property.explore(
	doorSketchGen,
	{
		needs: {},
		situations: [
			"valid",
			"malformed",
			"refused: roles",
			"refused: live",
			"refused: toolMissing",
			"refused: toolExtra",
			"refused: additive",
			"refused: admission",
			"refused: resource",
			"refused: resourceName"
		] satisfies ReadonlyArray<Reached<DoorFeature>>,
		check: (_, c: Case<DoorFeature>) => (sketch) =>
			Effect.sync(() => {
				const verdict = verdictOf(sketch)
				const build = () => readMcpDeclaration(loginOf(sketch), declarationOf(sketch))
				switch (verdict.kind) {
					case "valid": {
						const { tools, resource, admission } = build()
						assert.deepEqual(
							Arr.map(tools, (tool): string => tool.name),
							[...validToolNames],
							"one tool per program, in the login's order"
						)
						assert.deepEqual(
							Arr.map(tools, (tool): string => (tool.kind === "write" ? tool.effect : tool.kind)),
							Arr.map(validToolNames, (name): string => sketch.tools[name]),
							"each tool a read's or a write's, its effect as declared"
						)
						assert.equal(
							resource.metadataPath,
							"/.well-known/oauth-protected-resource/m/mcp",
							"the metadata path, RFC 9728's"
						)
						assert.deepEqual(
							Arr.map(admission.programs, (program): string => `${program.name} ${program.kind}`),
							["admission query"],
							"the admission read, one query named admission"
						)
						c.note("valid")
						return
					}
					case "malformed":
						throwsRefused(build, "MalformedDescription", "a malformed declaration")
						c.note("malformed")
						return
					case "rule": {
						const e = throwsRefused(build, "LoginRefused", `refused by ${verdict.rule}`)
						const refusal = e.reason.rule
						assert.equal(
							refusal.kind === "mcp" ? refusal.rule.kind : refusal.kind,
							verdict.rule,
							"refused by the first rule it breaks"
						)
						c.note(`refused: ${verdict.rule}`)
					}
				}
			}),
		oracle: {
			kind: "specification",
			name: "verdictOf: the door's rules in their order over the parts drawn"
		},
		budget: { floor: 300, steered: 0 },
		kept: [],
		kills: [
			{
				file: "packages/engine/src/program/workload/mcp.ts",
				original:
					'\t\t\tif (effect === "additive" && changed !== undefined && mutating(changed.op)) {',
				replacement: "\t\t\tif (false) {",
				why: "A write that puts and deletes is admitted as additive, so its tool is shown as harmless."
			},
			{
				file: "packages/engine/src/program/workload/mcp.ts",
				original: "\t\t\tif (!exactly(entry, readToolMembers)) {",
				replacement: "\t\t\tif (false) {",
				why: "A read's tool may state an effect, a second source of a fact no read has."
			},
			{
				file: "packages/engine/src/program/workload/mcp.ts",
				original: '\t\t\tif (readCalled(program.desc) !== "answered") {',
				replacement: "\t\t\tif (false) {",
				why: "A live read admits calls, which the door runs as a watch it cannot serve."
			},
			{
				file: "packages/engine/src/program/workload/mcp.ts",
				original: "\tArray.from({ length: list.length }, (_, i) => list[i])",
				replacement: "\tlist",
				why: "A list's own iterator, copied with it, is run, so the door holds items the caller's list does not."
			},
			{
				file: "packages/engine/src/program/workload/mcp.ts",
				original: "\t\t\t\tkeys.length !== declarationMembers.length ||\n",
				replacement: "",
				why: "A declaration stating a member beside its own is read, the member silently dropped."
			},
			{
				file: "packages/engine/src/program/workload/mcp.ts",
				original: " || !exactly(item, resourceMembers)",
				replacement: "",
				why: "A resource stating a member beside its own is read, the member silently dropped."
			}
		]
	}
)
