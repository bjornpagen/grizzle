/**
 * `grizzle generate` writes the MCP catalogue of each login a configuration lists through its door, `mcp/<login>.json`,
 * and no other login's, and `grizzle check` holds each to the compile: a door's login with no catalogue, or one of
 * other bytes, and a catalogue of a login listed plainly, are each a finding of their own, and a file of no catalogue's
 * name in the mcp directory refuses the directory; generate writes a missing or stale catalogue again and removes one
 * of a login no longer served through a door.
 *
 * Property: exhaustively, over each way a schema's mcp directory may stand after generate over a configuration listing the agent
 * login of mcp.fixtures.ts through a door (as generated, its catalogue removed, its bytes edited, the login then listed
 * plainly, a stray file beside it, the catalogue unreadable), check's findings are exactly the way's, an unreadable
 * catalogue failing the check as TreeUnread, generate after it brings the directory to
 * the configuration's, and check then finds nothing.
 * Oracle: specification, the catalogue each listed login's surface gives (cli/files.ts loginFiles `mcp`).
 *
 * Features: each way.
 */

import { assert, unorderedEqual } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { element, finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, FileSystem } from "effect"
import { check } from "#cli/check.ts"
import type { refusalText } from "#cli/refusals.ts"
import { silentPhases } from "#compiler/core/phase.ts"
import { trustedJson } from "#compiler/core/trusted.ts"
import { readMcpCatalogue } from "#compiler/live/catalogue.ts"
import { type AnyMcpLogin, mcp } from "#compiler/public/workload.ts"
import type { AnyLogin } from "#compiler/types/schema/world.ts"
import { defineConfig } from "#index.ts"
import { succeeded } from "#test/support/assert.ts"
import * as W from "#test/support/fixtures/api/work.ts"
import {
	cliOver,
	configName,
	offlineOwner,
	resolvedConfig,
	workspace
} from "#test/support/pg/cli/support.ts"
import { doorDeclaration, type DrawnDoor } from "#test/unit/live/catalogue.fixtures.ts"
import { agentLogin, formFields } from "#test/unit/workload/mcp.fixtures.ts"

/** How the mcp directory stands when check runs. */
const ways = [
	"generated",
	"removed",
	"edited",
	"listed plainly",
	"stray file",
	"unreadable"
] as const

type Way = (typeof ways)[number]

/** A configuration over Work listing its agent login as `login` lists it. */
const configOf = (login: AnyLogin | AnyMcpLogin) =>
	defineConfig({
		installations: { t: () => Promise.resolve({ schema: W.Work, logins: [login] }) },
		migrations: "migrations",
		rolePrefixBytes: 0,
		planAdvice: "pinned",
		connection: Effect.succeed(offlineOwner)
	})

/**
 * The findings check reports for each way, by kind: the login listed plainly serves no admission read, so its served
 * file and OpenAPI document, and the access its workload plans, move with its catalogue.
 */
const findingsOf: { readonly [W in Way]: ReadonlyArray<keyof typeof refusalText> } = {
	generated: [],
	removed: ["catalogueMissing"],
	edited: ["catalogueStale"],
	"listed plainly": ["workloadAccess", "servedStale", "documentStale", "catalogueExtra"],
	"stray file": ["strayEntry"],
	unreadable: []
}

/**
 * The door every way's configuration lists the login through: resources listed, its insert-only write additive and
 * confirmed by its person's form.
 */
const door: DrawnDoor = {
	title: "Work agent",
	effects: { addNote: "additive" },
	confirm: { kind: "elicit", message: "Add this note?", fields: formFields },
	resources: ["SKILL.md", "test-view"],
	view: { kind: "app", resource: "test-view", visibility: ["model", "app"] }
}

/** The findings `grizzle check` reports of the workspace `ws` over `config`, by kind. */
const findings = (ws: string, config: unknown) =>
	Effect.gen(function* () {
		const read = yield* resolvedConfig(config, `${ws}/${configName}`)
		const resolved = succeeded(read)
		const checked = yield* check(resolved, ws, silentPhases)
		return Arr.flatMap(checked, (schema) => Arr.map(schema.findings, (f) => f.kind))
	})

/** The catalogue generate writes is held by check, refreshed by generate, and removed with its door. */
export const generateWritesEachDoorsCatalogueAndCheckHoldsItToTheCompile = property.exhaust(
	finite((source) => source.draw(element(ways))),
	{
		needs: {},
		box: "each way the mcp directory of a door's login stands as check reads it",
		situations: [...ways] satisfies ReadonlyArray<Reached<Way>>,
		check: (_, c: Case<Way>) => (way) =>
			Effect.scoped(
				Effect.gen(function* () {
					const fs = yield* FileSystem.FileSystem
					const ws = yield* workspace("mcp-catalogue")
					const served = configOf(mcp(agentLogin, doorDeclaration(door)))
					const generated = yield* cliOver(ws, served, ["generate", configName, "--name", "init"])
					assert.equal(generated.code, 0, generated.stderr)
					const [installation] = yield* fs.readDirectory(`${ws}/migrations`)
					const directory = `${ws}/migrations/${installation}`
					const file = `${directory}/mcp/agent_app.json`
					const text = yield* fs.readFileString(file)
					const read = readMcpCatalogue(trustedJson<unknown>(text))
					assert.ok(read.ok && read.value.login === "agent_app", "the door's catalogue, read back")
					const plain = configOf(agentLogin)
					const config = way === "listed plainly" ? plain : served
					switch (way) {
						case "generated":
						case "listed plainly":
							break
						case "removed":
							yield* fs.remove(file)
							break
						case "edited":
							yield* fs.writeFileString(file, "{}\n")
							break
						case "stray file":
							yield* fs.writeFileString(`${directory}/mcp/notes.txt`, "")
							break
						case "unreadable":
							yield* fs.chmod(file, 0)
							break
					}
					if (way === "unreadable") {
						const report = (yield* cliOver(ws, config, ["check", configName])).report
						assert.ok(
							report.outcome === "refused" &&
								report.refusal._tag === "CliError" &&
								report.refusal.reason._tag === "TreeUnread" &&
								report.refusal.reason.directory === file,
							"check is refused as TreeUnread at the catalogue it cannot read, never a finding"
						)
						yield* fs.chmod(file, 0o644)
					} else {
						const found = yield* findings(ws, config)
						unorderedEqual(found, findingsOf[way], way)
					}
					if (way === "stray file") {
						yield* fs.remove(`${directory}/mcp/notes.txt`)
					}
					const again = yield* cliOver(ws, config, ["generate", configName])
					assert.equal(again.code, 0, again.stderr)
					const stands = yield* fs.exists(file)
					assert.equal(
						stands,
						way !== "listed plainly",
						"the catalogue stands exactly where its login is listed through a door"
					)
					const after = yield* findings(ws, config)
					unorderedEqual(after, [], "generate brought the directory to the compile")
					c.note(way)
				})
			),
		oracle: {
			kind: "specification",
			name: "the catalogue each listed login's surface gives (cli/files.ts loginFiles mcp)"
		},
		kept: [],
		kills: [
			{
				file: "packages/grizzle/src/cli/check.ts",
				original: "\t\treturn Effect.succeed(\n\t\t\tpath === undefined\n\t\t\t\t? []\n",
				replacement: "\t\treturn Effect.succeed(\n\t\t\ttrue\n\t\t\t\t? []\n",
				why: "check passes a catalogue of a login listed plainly."
			},
			{
				file: "packages/grizzle/src/cli/generate.ts",
				original:
					'\t\tconst held = new Set(Arr.flatMap(staged, (s) => (s.staged[kind] === "none" ? [] : [s.login])))',
				replacement: "\t\tconst held = new Set(Arr.map(staged, (s) => s.login))",
				why: "generate leaves the catalogue of a login no longer served through a door."
			}
		]
	}
)
