/**
 * What catalogue.test.ts reads: the served file of mcp.fixtures.ts's agent login served through a door, as `grizzle
 * generate` compiles it, with its catalogue's text; and a door's declaration over that login drawn valid, each part
 * one of the ways a door may state it (each write's effect, its resources none or listed, texts or an app, its read's
 * view, its prose), read by mcp.
 */

import { defined } from "@bjornpagen/grizzle-text/base/invariant"
import { constant, element, type Gen, uniqueArray } from "@bjornpagen/testing/gen"
import type { Need } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Record as Rec } from "effect"
import type { LoginFile } from "#adapter/served/compile.ts"
import { workloadRepeats } from "#adapter/served/project.ts"
import type { Json } from "#compiler/core/canonical.ts"
import type { McpConfirm, McpVisibility } from "#compiler/core/door.ts"
import { trusted } from "#compiler/core/trusted.ts"
import type { WireSchema } from "#compiler/live/wire.ts"
import type { Repeat } from "#compiler/plan/change.ts"
import { type ParsedMcp, parseMcpLogin } from "#compiler/program/workload/mcp.ts"
import { ChangeSet } from "#compiler/public/changeset.ts"
import { drawn, int4, int8, natural, place } from "#compiler/public/fields.ts"
import { param, query, v } from "#compiler/public/query.ts"
import {
	contained,
	counted,
	fin,
	login,
	mutable,
	on,
	relation,
	role,
	schema,
	unit,
	wholeEntriesOf
} from "#compiler/public/schema.ts"
import { answered, clocked, mcp, workload } from "#compiler/public/workload.ts"
import type { ServedFile } from "#compiler/served/forms.ts"
import type { McpToolUi } from "#compiler/types/db/mcp.ts"
import { fixtureNeedBudget } from "#test/support/budgets.ts"
import * as W from "#test/support/fixtures/api/work.ts"
import { compiledLogin } from "#test/support/served-login.ts"
import { firstCodes } from "#test/support/unit/live/openapi.fixtures.ts"
import { agentLogin, formFields, validTools } from "#test/unit/workload/mcp.fixtures.ts"

/** A write's effect as drawn: the insert-only write's either, the write that puts and deletes final alone. */
type Effects = { readonly addNote: "additive" | "final" }

/**
 * A door's declaration drawn valid: its title, its writes' effects, its resources' names, none or some, the app
 * resource `appName` among them an app and every other a text, the view of its read `accounts`: none, viewless, or
 * the app where the door serves it, and the confirmation of its write `addNote`: none, or the form of every field's kind.
 */
export interface DrawnDoor {
	readonly title: string
	readonly effects: Effects
	readonly confirm: McpConfirm
	readonly resources: ReadonlyArray<string>
	readonly view: McpToolUi
}

/** The name of the one app resource a drawn door may serve. */
export const appName = "test-view"

/** The names a drawn resource takes. */
const resourceNames = ["SKILL.md", "notes", appName] as const

/** The visibilities a tool's view takes (MCP Apps `visibility`). */
const visibilities: ReadonlyArray<McpVisibility> = [["model", "app"], ["model"], ["app"]]

export const drawnDoorGen: Gen<DrawnDoor> = (source) => {
	const resources = source.draw(uniqueArray(element(resourceNames), constant, { min: 0, max: 3 }))
	return {
		title: source.draw(element(["Work agent", "The metis blueprint builder"] as const)),
		effects: { addNote: source.draw(element(["additive", "final"] as const)) },
		confirm: source.draw(
			element<McpConfirm>([
				{ kind: "none" },
				{ kind: "elicit", message: "Add this note?", fields: formFields }
			])
		),
		resources,
		view: source.draw(
			element<McpToolUi>([
				{ kind: "none" },
				{ kind: "viewless", visibility: ["model"] },
				{ kind: "viewless", visibility: ["app"] },
				...(Arr.contains(resources, appName)
					? Arr.map(visibilities, (visibility) => ({
							kind: "app" as const,
							resource: appName,
							visibility
						}))
					: [])
			])
		)
	}
}

/** The setting the app's media origin is bound by, and the origin a handler binds it to. */
export const mediaBinding = {
	setting: "mediaOrigin",
	origin: "https://media.work.example"
} as const

/**
 * The app every drawn door serves as `appName`: its CSP's connections over https and wss, a subdomain wildcard and the
 * media setting among its resources, no frames, its base URI one origin; asking for the clipboard; preferring its
 * host's border.
 */
const appDeclaration = {
	kind: "app",
	name: appName,
	title: "The test",
	description: "Steps an adult through a test.",
	html: "<!DOCTYPE html><html><head><title>Test</title></head><body></body></html>",
	csp: {
		connectDomains: [
			{ kind: "origin", origin: "https://api.work.example" },
			{ kind: "origin", origin: "wss://live.work.example:8443" }
		],
		resourceDomains: [
			{ kind: "origin", origin: "https://*.cdn.work.example" },
			{ kind: "setting", name: mediaBinding.setting }
		],
		frameDomains: [],
		baseUriDomains: [{ kind: "origin", origin: "https://work.example" }]
	},
	permissions: ["clipboardWrite"],
	prefersBorder: true
} as const

/** The app's CSP sources, as its declaration states them and its catalogue holds them. */
export const appSources = appDeclaration.csp

/**
 * The app's `_meta.ui` as MCP Apps (SEP-1865, `UIResourceMeta`) states it for appDeclaration, its media setting bound
 * (mediaBinding): its CSP's lists that name an origin, each permission holding `{}`, its border preference.
 */
export const appSpecMeta = {
	csp: {
		connectDomains: ["https://api.work.example", "wss://live.work.example:8443"],
		resourceDomains: ["https://*.cdn.work.example", "https://media.work.example"],
		baseUriDomains: ["https://work.example"]
	},
	permissions: { clipboardWrite: {} },
	prefersBorder: true
} as const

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
	apps: "readsAndWrites" as const,
	resources: Arr.isReadonlyArrayNonEmpty(door.resources)
		? {
				kind: "listed" as const,
				items: Arr.map(door.resources, (name) =>
					name === appName
						? appDeclaration
						: {
								kind: "text" as const,
								name,
								title: `The ${name}`,
								description: "How the work is done.",
								mimeType: "text/markdown",
								text: `# ${name}`
							}
				)
			}
		: { kind: "none" as const },
	resource: {
		uri: "https://work.example/m/mcp",
		authorizationServers: ["https://clerk.work.example"] as const,
		scopes: ["profile"] as const
	},
	admission: admitted,
	tools: {
		accounts: { ...validTools.accounts, ui: door.view },
		addNote: { ...validTools.addNote, effect: door.effects.addNote, confirm: door.confirm },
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
	confirm: { kind: "none" },
	resources: [],
	view: { kind: "none" }
}

/** The agent login's served file, served through a door, the catalogue generate writes beside it, and what its compile
 * read of each write's repeat. */
interface GeneratedDoor {
	readonly file: ServedFile
	readonly catalogue: LoginFile
	readonly door: ParsedMcp
	readonly repeats: ReadonlyMap<string, Repeat>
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
				door: doorOf(servedDoor),
				repeats: workloadRepeats(generated.compiled.roles)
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

const Ledger = {
	/** A sheet's numbered line: its place, which an insert stamps one past its sheet's greatest. */
	Line: relation("Line", { sheet: int4, line: place, body: int4 }, ["sheet", "line"]),
	Mark: relation("Mark", { id: int4, body: int4 }, ["id"]),
	/** A lease, until an instant its insert computes from the call's reading of the database's clock. */
	Lease: relation("Lease", { id: int4, until: int8 }, ["id"]),
	Copy: relation("Copy", { id: int4, body: int4 }, ["id"]),
	/** A blueprint's numbered version, counting its frameworks, which reference its place. */
	Version: relation("Version", { blueprint: int4, version: place, frameworks: drawn(natural) }, [
		"blueprint",
		"version"
	]),
	VersionFramework: relation(
		"VersionFramework",
		{ blueprint: int4, version: place, framework: int4 },
		["blueprint", "version", "framework"]
	)
} as const

/**
 * The ways a write's call is repeated, each a program of the ledger's door: what a repeat does is the module header's
 * rule in write/program/repeat.ts, each way a cause of it, or a write whose repeat changes nothing.
 */
export const repeatWays = [
	"an insert of facts",
	"a put of facts",
	"a delete of facts",
	"a delete of a selection",
	"an insert stamping a place",
	"an insert and an insert stamping a place",
	"an owner stamping a place, its members referencing it",
	"a clocked insert",
	"an insert of a query's rows"
] as const

export type RepeatWay = (typeof repeatWays)[number]

/** What a repeat of each way's call does, by the rule: nothing, or more for its cause. */
export const repeatOfWay: { readonly [W in RepeatWay]: "unchanged" | "clock" | "stamp" | "reads" } =
	{
		"an insert of facts": "unchanged",
		"a put of facts": "unchanged",
		"a delete of facts": "unchanged",
		"a delete of a selection": "unchanged",
		"an insert stamping a place": "stamp",
		"an insert and an insert stamping a place": "stamp",
		"an owner stamping a place, its members referencing it": "stamp",
		"a clocked insert": "clock",
		"an insert of a query's rows": "reads"
	}

const ledger = schema(
	"Ledger",
	[Ledger.Line, Ledger.Mark, Ledger.Lease, Ledger.Copy, Ledger.Version, Ledger.VersionFramework],
	[
		mutable(Ledger.Mark),
		unit("Marked", { id: int4 }, "keyed"),
		unit("Blueprint", { blueprint: int4 }, "keyed"),
		counted(on(Ledger.VersionFramework, "blueprint", "version"), fin(Ledger.Version, "frameworks")),
		contained(
			on(Ledger.VersionFramework, "blueprint", "version"),
			on(Ledger.Version, "blueprint", "version")
		)
	]
)

/** The program of each way, a tool's name. */
export const repeatProgram = {
	"an insert of facts": "insertFacts",
	"a put of facts": "putFacts",
	"a delete of facts": "deleteFacts",
	"a delete of a selection": "deleteSelection",
	"an insert stamping a place": "insertPlace",
	"an insert and an insert stamping a place": "insertBoth",
	"an owner stamping a place, its members referencing it": "insertVersion",
	"a clocked insert": "insertClocked",
	"an insert of a query's rows": "insertQueried"
} as const satisfies { readonly [W in RepeatWay]: string }

const empty = ChangeSet.empty(ledger)

const ledgerPrograms = Object.freeze({
	insertFacts: empty.insert(Ledger.Mark, []),
	putFacts: empty.put(Ledger.Mark, []),
	deleteFacts: empty.delete(Ledger.Mark, []),
	deleteSelection: empty.deleteWhere({ Mark: { id: param("id", int4) } }),
	insertPlace: empty.insert(Ledger.Line, []),
	insertBoth: empty.insert(Ledger.Mark, []).insert(Ledger.Line, []),
	insertVersion: empty.insert(Ledger.Version, []).insert(Ledger.VersionFramework, []),
	insertClocked: clocked(empty.insertAllComputed({ Lease: [] }, { until: param("now", int8) }), {
		now: "micros"
	}),
	insertQueried: empty.insert(
		Ledger.Copy,
		query(ledger).rule((r) => {
			const { body } = v(Ledger.Mark, "mark")
			return r
				.match(Ledger.Mark, { id: param("id", int4), body })
				.find({ id: param("id", int4), body })
		})
	)
})

const ledgerLogin = login(
	ledger,
	"ledger_app",
	[
		role(ledger, "clerk", wholeEntriesOf(ledger), {
			writes: {
				Line: "insert",
				Mark: "write",
				Lease: "insert",
				Copy: "insert",
				Version: "insert",
				VersionFramework: "insert"
			},
			contexts: [],
			scope: {}
		})
	],
	{ connections: 4, sla: { millis: 600_000 }, workload: [workload(ledger, ledgerPrograms)] }
)

/** A write tool of a way: its prose, its effect, final where it puts or deletes, and no view. */
const toolOf = (way: RepeatWay, effect: "additive" | "final") => ({
	title: way,
	description: `A write: ${way}.`,
	effect,
	confirm: { kind: "none" } as const,
	ui: { kind: "none" } as const
})

/** The ledger's door: each way's program a write tool. */
const ledgerDoor = mcp(ledgerLogin, {
	title: "Ledger",
	instructions: "Keep the ledger.",
	apps: "readsAndWrites",
	resources: { kind: "none" },
	resource: {
		uri: "https://ledger.example/m/mcp",
		authorizationServers: ["https://clerk.ledger.example"],
		scopes: ["profile"]
	},
	admission: answered(
		query(ledger).rule((r) => {
			const { id, body } = v(Ledger.Mark, "mark")
			return r.match(Ledger.Mark, { id, body }).find({ id })
		})
	),
	tools: {
		insertFacts: toolOf("an insert of facts", "additive"),
		putFacts: toolOf("a put of facts", "final"),
		deleteFacts: toolOf("a delete of facts", "final"),
		deleteSelection: toolOf("a delete of a selection", "final"),
		insertPlace: toolOf("an insert stamping a place", "additive"),
		insertBoth: toolOf("an insert and an insert stamping a place", "additive"),
		insertVersion: toolOf("an owner stamping a place, its members referencing it", "additive"),
		insertClocked: toolOf("a clocked insert", "additive"),
		insertQueried: toolOf("an insert of a query's rows", "additive")
	}
})

/** The ledger's door compiled as generate compiles it: its catalogue, and what its compile read of each write's repeat. */
export const generatedLedger = {
	key: "test/unit/live/catalogue.fixtures.ts generatedLedger",
	budget: fixtureNeedBudget,
	runNeeds: [],
	open: compiledLogin(ledgerDoor, firstCodes).pipe(
		Effect.orDie,
		Effect.map((generated) =>
			Effect.succeed({
				catalogue: generated.entry.mcp,
				repeats: workloadRepeats(generated.compiled.roles)
			})
		)
	)
} as const satisfies Need<{
	readonly catalogue: LoginFile
	readonly repeats: ReadonlyMap<string, Repeat>
}>
