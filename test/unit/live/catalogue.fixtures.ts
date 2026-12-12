/**
 * What catalogue.test.ts reads: the served file of mcp.fixtures.ts's agent login served through a door, as `grizzle
 * generate` compiles it, with its catalogue's text; and a door's declaration over that login drawn valid, each part
 * one of the ways a door may state it (each write's effect, its resources none or listed, its prose), read by mcp.
 */

import { defined } from "@bjornpagen/grizzle-text/base/invariant"
import { constant, element, type Gen, uniqueArray } from "@bjornpagen/testing/gen"
import type { Need } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Record as Rec } from "effect"
import type { LoginFile } from "#adapter/served/compile.ts"
import type { Json } from "#compiler/core/canonical.ts"
import { trusted } from "#compiler/core/trusted.ts"
import type { WireSchema } from "#compiler/live/wire.ts"
import { type ParsedMcp, parseMcpLogin } from "#compiler/program/workload/mcp.ts"
import { query, v } from "#compiler/public/query.ts"
import { answered, mcp } from "#compiler/public/workload.ts"
import type { ServedFile } from "#compiler/served/forms.ts"
import { fixtureNeedBudget } from "#test/support/budgets.ts"
import * as W from "#test/support/fixtures/api/work.ts"
import { compiledLogin } from "#test/support/served-login.ts"
import { firstCodes } from "#test/support/unit/live/openapi.fixtures.ts"
import { agentLogin, validTools } from "#test/unit/workload/mcp.fixtures.ts"

/** A write's effect as drawn: the insert-only write's either, the write that puts and deletes final alone. */
type Effects = { readonly addNote: "additive" | "final" }

/** A door's declaration drawn valid: its title, its writes' effects and its resources' names, none or some. */
export interface DrawnDoor {
	readonly title: string
	readonly effects: Effects
	readonly resources: ReadonlyArray<string>
}

/** The names a drawn resource takes. */
const resourceNames = ["SKILL.md", "notes", "test-administration.md"] as const

export const drawnDoorGen: Gen<DrawnDoor> = (source) => ({
	title: source.draw(element(["Work agent", "The metis blueprint builder"] as const)),
	effects: { addNote: source.draw(element(["additive", "final"] as const)) },
	resources: source.draw(uniqueArray(element(resourceNames), constant, { min: 0, max: 3 }))
})

/**
 * The admission every door states: each account's id, read answered, a read of another wire than any tool's, so a
 * catalogue that pairs the admission with a tool's wire is told apart.
 */
const admitted = answered(
	query(W.Work).rule((r) => {
		const { id } = v(W.Account, "account")
		return r.match(W.Account, { id }).find({ id })
	})
)

/** The declaration a drawn door states, its admission each account's id (admitted). */
export const doorDeclaration = (door: DrawnDoor) => ({
	title: door.title,
	instructions: "Do only what your person asked.",
	resources: Arr.isReadonlyArrayNonEmpty(door.resources)
		? {
				kind: "listed" as const,
				items: Arr.map(door.resources, (name) => ({
					name,
					title: `The ${name}`,
					description: "How the work is done.",
					mimeType: "text/markdown",
					text: `# ${name}`
				}))
			}
		: { kind: "none" as const },
	resource: {
		uri: "https://work.example/m/mcp",
		authorizationServers: ["https://clerk.work.example"] as const,
		scopes: ["profile"] as const
	},
	admission: admitted,
	tools: {
		accounts: validTools.accounts,
		addNote: { ...validTools.addNote, effect: door.effects.addNote },
		switchToManual: validTools.switchToManual
	}
})

/** The door a drawn declaration states over the agent login, as mcp(login, declaration) read it. */
export const doorOf = (door: DrawnDoor): ParsedMcp =>
	defined(parseMcpLogin(mcp(agentLogin, doorDeclaration(door))), "a door mcp made").mcp

/** The door every case's served file is compiled for: no resources, its writes as the valid declaration states. */
const servedDoor: DrawnDoor = {
	title: "Work agent",
	effects: { addNote: "additive" },
	resources: []
}

/** The agent login's served file, served through a door, and the catalogue generate writes beside it. */
interface GeneratedDoor {
	readonly file: ServedFile
	readonly catalogue: LoginFile
	readonly door: ParsedMcp
}

/** The agent login served through `servedDoor`, compiled as generate compiles it, once for every case. */
export const generatedDoor = {
	key: "test/unit/live/catalogue.fixtures.ts generatedDoor",
	budget: fixtureNeedBudget,
	runNeeds: [],
	open: compiledLogin(mcp(agentLogin, doorDeclaration(servedDoor)), firstCodes).pipe(
		Effect.orDie,
		Effect.map((generated) =>
			Effect.succeed<GeneratedDoor>({
				file: generated.back,
				catalogue: generated.entry.mcp,
				door: doorOf(servedDoor)
			})
		)
	)
} as const satisfies Need<GeneratedDoor>

/** Every `$ref` a JSON value holds, at any depth. */
export const referencesOf = (value: unknown): ReadonlyArray<string> => {
	if (typeof value !== "object" || value === null) {
		return []
	}
	if (Arr.isArray(value)) {
		return Arr.flatMap(value, referencesOf)
	}
	return Arr.flatMap(
		Rec.toEntries(trusted<Readonly<Record<string, unknown>>>(value)),
		([key, member]) =>
			key === "$ref" && typeof member === "string" ? [member] : referencesOf(member)
	)
}

/** The names a schema defines under its own `$defs`, none where it holds none. */
export const definedNames = (schema: WireSchema): ReadonlyArray<string> => {
	const defs = schema["$defs"]
	return typeof defs === "object" && !Arr.isArray(defs)
		? Rec.keys(trusted<Readonly<Record<string, Json>>>(defs))
		: []
}
