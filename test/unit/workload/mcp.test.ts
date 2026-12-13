/**
 * A login served through an MCP door (packages/engine/src/program/workload/mcp.ts): the door's declaration read once,
 * where mcp(login, declaration) is called, into its tools, resources, protected resource and admission read.
 *
 * Property: over declarations drawn part by part (mcp.fixtures.ts doorSketchGen) over a login of one role over Work (an
 * answered read, an insert-only write and one that puts and deletes), or of two roles, or of a live read: each part as
 * the valid declaration states it or spoiled one way (a tool absent, of the other kind's members or a blank title, a
 * changing write declared additive, a tool naming no program, a blank title, a view naming no app resource, a text
 * resource or nothing, a view's visibility out of order or no view at all, resources named twice or `..`, a text
 * resource stating an app's media type, an app whose HTML is no document, whose CSP lists an origin with a path or a
 * setting of no setting's name, or that asks for a permission no host grants, a write's confirmation left out, of a
 * blank message, of a field named outside a tool's names or twice, a choice of one value twice or of no option, or a
 * field of no form's kind, a write a view may call where the door's
 * views call reads alone, apps neither "reads" nor "readsAndWrites", a resources
 * kind read by a getter that answers otherwise on its second read, a list whose own iterator yields items it does not
 * hold, a member beside the declaration's or a resource's own, a resource over http, an admission that writes, pages
 * or is live). The valid declaration is read, its tools one
 * per program in the login's order, each a read's or a write's by its program, its write's effects as declared, its
 * read's view as declared, its writes' confirmations as declared (none, or a form of its fields in order), its resources each of its kind, its metadata path RFC 9728's and its admission the answered read; every other is refused by the first rule it breaks in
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
			"refused: resourceName",
			"refused: appProfile",
			"refused: appHtml",
			"refused: appOrigin",
			"refused: toolApp",
			"refused: appWrite",
			"refused: confirmField"
		] satisfies ReadonlyArray<Reached<DoorFeature>>,
		check: (_, c: Case<DoorFeature>) => (sketch) =>
			Effect.sync(() => {
				const verdict = verdictOf(sketch)
				const build = () => readMcpDeclaration(loginOf(sketch), declarationOf(sketch))
				switch (verdict.kind) {
					case "valid": {
						const { tools, resource, resources, admission } = build()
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
						assert.deepEqual(
							Arr.map(tools, (tool): string =>
								tool.kind === "read"
									? "read"
									: tool.confirm.kind === "none"
										? "none"
										: `${tool.confirm.message} ${Arr.join(
												Arr.map(tool.confirm.fields, (f) =>
													f.kind === "choice"
														? `${f.name}:${Arr.join(
																Arr.map(f.options, (o) => o.value),
																"|"
															)}`
														: `${f.name}:${f.kind}`
												),
												","
											)}`
							),
							Arr.map(validToolNames, (name): string =>
								name === "accounts"
									? "read"
									: name === "switchToManual" || sketch.confirm === "none"
										? "none"
										: sketch.confirm === "plain"
											? "Add this note? "
											: "Add this note? sure:boolean,why:text,when:now|later"
							),
							"each write's confirmation as declared, its fields in their order"
						)
						assert.deepEqual(
							Arr.map(tools, (tool): string =>
								tool.ui.kind === "none"
									? "none"
									: tool.ui.kind === "app"
										? `${tool.ui.resource} ${Arr.join(tool.ui.visibility, ",")}`
										: `viewless ${Arr.join(tool.ui.visibility, ",")}`
							),
							Arr.map(validToolNames, (name): string =>
								name !== "accounts"
									? sketch.writeView === "none"
										? "none"
										: "viewless model"
									: sketch.view === "app"
										? "test-view model,app"
										: sketch.view === "viewless"
											? "viewless app"
											: "none"
							),
							"each tool's view as declared"
						)
						const declared: ReadonlyArray<string> =
							sketch.resources.kind === "listed"
								? Arr.map(sketch.resources.items, ({ name, way }) => `${name} ${way}`)
								: []
						const listed: ReadonlyArray<string> =
							resources.kind === "listed"
								? Arr.map(resources.items, (r) => `${r.name} ${r.kind}`)
								: []
						assert.deepEqual(listed, declared, "each resource of its kind, in the declared order")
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
		budget: { floor: 1000, steered: 0 },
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
				original:
					"\t\t\tif (!exactly(item, textResourceMembers) || !isProse(mimeType) || !isProse(text)) {",
				replacement: "\t\t\tif (!isProse(mimeType) || !isProse(text)) {",
				why: "A text resource stating a member beside its own is read, the member silently dropped."
			},
			{
				file: "packages/engine/src/program/workload/mcp.ts",
				original: "\t\t\t\t!exactly(item, appResourceMembers) ||\n",
				replacement: "",
				why: "An app stating a member beside its own is read, the member silently dropped."
			},
			{
				file: "packages/engine/src/program/workload/mcp.ts",
				original: '\t\tif (ui.kind === "app" && !apps.some((app) => app.name === ui.resource)) {',
				replacement: "\t\tif (false) {",
				why: "A tool names as its view a resource the door serves as no app, and the host renders nothing."
			},
			{
				file: "packages/engine/src/program/workload/mcp.ts",
				original: '\t\tseen.length === 2 && seen[0] === "model" && seen[1] === "app"',
				replacement: "\t\tseen.length === 2",
				why: "A visibility is read in any order, two spellings of one fact."
			},
			{
				file: "packages/engine/src/program/workload/mcp.ts",
				original: "\treturn read.length === texts.length ? read : undefined",
				replacement: "\treturn read",
				why: "An app asking for a permission no host grants is read with that permission silently dropped."
			},
			{
				file: "packages/engine/src/program/workload/mcp.ts",
				original:
					'\t\t\tsource.kind === "origin" ? isCspOrigin(source.origin, field) : isSettingName(source.name)',
				replacement: '\t\t\tsource.kind === "origin" ? isCspOrigin(source.origin, field) : true',
				why: "A setting of no setting's name is read, one no application can bind."
			},
			{
				file: "packages/engine/src/program/workload/mcp.ts",
				original: '\t\t\tif (apps === "reads" && appWrite !== undefined) {',
				replacement: "\t\t\tif (false) {",
				why: "A door whose views call reads alone serves a write a view may call, so a view's script changes rows."
			},
			{
				file: "packages/engine/src/program/workload/mcp.ts",
				original:
					'const writeToolMembers = ["title", "description", "effect", "confirm", "ui"] as const',
				replacement: 'const writeToolMembers = ["title", "description", "effect", "ui"] as const',
				why: "A write's tool may leave its confirmation out, so a write its author meant confirmed commits unasked."
			},
			{
				file: "packages/engine/src/program/workload/mcp.ts",
				original: "\t\tconst why = !isToolName(field.name)",
				replacement: "\t\tconst why = false",
				why: "A form's field is named as no form member may be, which a client's form cannot answer."
			},
			{
				file: "packages/engine/src/program/workload/mcp.ts",
				original: "\t\t\t: read.some((other) => other.name === field.name)",
				replacement: "\t\t\t: false",
				why: "A form names two fields alike, one of which its answer cannot hold."
			},
			{
				file: "packages/engine/src/program/workload/mcp.ts",
				original: "new Set(field.options.map((o) => o.value)).size !== field.options.length",
				replacement: "false",
				why: "A choice states one value twice, two titles the person cannot tell apart in the answer."
			},
			{
				file: "packages/engine/src/program/workload/mcp.ts",
				original: "\treturn isNonEmpty(read) ? read : undefined",
				replacement: "\treturn read",
				why: "A choice of no option is read, a form the person can only cancel."
			},
			{
				file: "packages/engine/src/core/door.ts",
				original: '\t\tArray.from(last).some((c) => c >= "a" && c <= "z")',
				replacement: "\t\ttrue",
				why: "An app's CSP lists an address as an origin, which CSP reads as no host source."
			},
			{
				file: "packages/engine/src/core/door.ts",
				original: '\treturn first === "*" ? rest.length >= 2 && isHost(rest) : isHost(labels)',
				replacement: "\treturn true",
				why: "An app's CSP lists an origin with a path, which a host reads as some other source or none."
			},
			{
				file: "packages/engine/src/program/workload/mcp.ts",
				original: "\t\t\tif (!isHtmlDocument(html)) {",
				replacement: "\t\t\tif (false) {",
				why: "An app whose HTML is no document is served, which a host renders in quirks mode or refuses."
			},
			{
				file: "packages/engine/src/program/workload/mcp.ts",
				original: "\t\t\treturn statesAppProfile(mimeType)",
				replacement: "\t\t\treturn false",
				why: "A text resource is served as an app's media type, a view with no CSP or permissions stated."
			}
		]
	}
)
