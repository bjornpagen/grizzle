/**
 * What mcp.test.ts reads: a login of one role over Work, and a door's declaration over it drawn part by part, each part
 * as the valid declaration states it or spoiled one way, with the verdict readMcpDeclaration's order of its rules
 * gives.
 */

import { array, constant, element, type Gen, weighted } from "@bjornpagen/testing/gen"
import { Array as Arr } from "effect"
import type { McpRule } from "#compiler/core/causes.ts"
import { ChangeSet } from "#compiler/public/changeset.ts"
import { query, v } from "#compiler/public/query.ts"
import { login, role, wholeEntriesOf } from "#compiler/public/schema.ts"
import { answered, paged, workload } from "#compiler/public/workload.ts"
import * as W from "#test/support/fixtures/api/work.ts"
import { switchToManualDescribed } from "#test/support/unit/workload/fixtures.ts"

/** A role named `name` writing every stored relation of Work but Account, reading no context: one per login. */
const writer = (name: string) =>
	role(W.Work, name, wholeEntriesOf(W.Work), {
		writes: { Task: "write", AutomaticTask: "write", ManualTask: "write", TaskNote: "write" },
		contexts: [],
		scope: {}
	})

/** Every account, read whole. */
const accounts = query(W.Work).rule((r) => {
	const { id, name } = v(W.Account, "account")
	return r.match(W.Account, { id, name }).find({ id, name })
})

/** A note added to a task: a write that only inserts. */
const addNote = ChangeSet.empty(W.Work).insert(W.TaskNote, [])

/** The door's programs: an answered read, an insert-only write and one that puts and deletes. */
const tools = workload(W.Work, {
	accounts: answered(accounts),
	addNote,
	switchToManual: switchToManualDescribed
})

/** The same programs with the read live, which no door serves. */
const liveTools = workload(W.Work, {
	accounts,
	addNote,
	switchToManual: switchToManualDescribed
})

const bounds = { connections: 4, sla: { millis: 600_000 } } as const

/** The login of one role whose programs the valid declaration's tools are. */
export const agentLogin = login(W.Work, "agent_app", [writer("agent")], {
	...bounds,
	workload: [tools]
})
const twoRoleLogin = login(W.Work, "two_app", [writer("two_one"), writer("two_other")], {
	...bounds,
	workload: [tools]
})
const liveLogin = login(W.Work, "live_app", [writer("live")], { ...bounds, workload: [liveTools] })

/** The tools of the valid declaration, in the login's order of its programs. */
export const validTools = {
	accounts: { title: "Accounts", description: "Every account." },
	addNote: { title: "Add a note", description: "Adds a note to a task.", effect: "additive" },
	switchToManual: {
		title: "Switch to manual",
		description: "Moves a task to manual.",
		effect: "final"
	}
} as const

/** The names of the valid declaration's tools, in the login's order of its programs. */
export const validToolNames = ["accounts", "addNote", "switchToManual"] as const

type ToolName = (typeof validToolNames)[number]

/** The login a door is drawn over: of one role, of two, or of one whose read is live. */
type LoginWay = "one role" | "two roles" | "a live read"

/**
 * A tool's entry as drawn: none, a blank title, a read's members, or a write's with either effect. Which of them a
 * program takes is its kind's: a read's members for a read, a write's for a write, and `final` for a write that changes
 * rows.
 */
type EntryWay = "absent" | "blank title" | "read" | "additive" | "final"

/** The admission drawn: the answered read, a write, a page, or the live read. */
type AdmissionWay = "answered" | "write" | "page" | "live"

/** A resource's name as drawn: the valid one, another valid one, or `..`, a dot segment. */
type ResourceName = "SKILL.md" | "notes" | ".."

/**
 * The resources drawn: none; listed by their names; a list whose own iterator yields a valid item it does not hold; or
 * a kind read by a getter, `bogus` on its first read and `listed` after. The door runs neither the iterator nor the
 * getter, so it refuses both.
 */
type ResourcesWay =
	| { readonly kind: "none" }
	| { readonly kind: "listed"; readonly names: ReadonlyArray<ResourceName> }
	| { readonly kind: "own iterator" }
	| { readonly kind: "getter" }

/** A declaration drawn part by part (see the module's header). */
interface DoorSketch {
	readonly login: LoginWay
	readonly title: "prose" | "blank"
	readonly tools: { readonly [K in ToolName]: EntryWay }
	readonly extraTool: boolean
	readonly resources: ResourcesWay
	readonly uri: "https" | "http"
	readonly admission: AdmissionWay
	readonly excess: ExcessWay
}

/**
 * A member no declaration states, where it is drawn: none; one beside the declaration's own; or one beside each listed
 * resource's, which counts only where the resources are listed.
 */
type ExcessWay = "none" | "declaration" | "resource item"

/** The valid way at weight 6 beside each spoiled way at weight 1. */
const mostly = <const A>(valid: A, ...spoiled: ReadonlyArray<A>): Gen<A> =>
	weighted<A>([[6, constant(valid)], ...Arr.map(spoiled, (way) => [1, constant(way)] as const)])

/** A tool's entry for a program whose valid entry is `valid`. */
const entryGen = (valid: EntryWay): Gen<EntryWay> =>
	weighted<EntryWay>([
		[12, constant(valid)],
		[1, element(["absent", "blank title", "read", "additive", "final"] as const)]
	])

export const doorSketchGen: Gen<DoorSketch> = (source) => ({
	login: source.draw(mostly<LoginWay>("one role", "two roles", "a live read")),
	title: source.draw(mostly<"prose" | "blank">("prose", "blank")),
	tools: {
		accounts: source.draw(entryGen("read")),
		addNote: source.draw(entryGen("additive")),
		switchToManual: source.draw(entryGen("final"))
	},
	extraTool: source.draw(mostly(false, true)),
	resources: source.draw(
		weighted<ResourcesWay>([
			[2, constant({ kind: "none" })],
			[
				6,
				(s) => ({
					kind: "listed",
					names: s.draw(
						array(
							weighted<ResourceName>([
								[6, constant("SKILL.md")],
								[2, constant("notes")],
								[1, constant("..")]
							]),
							{
								min: 1,
								max: 2
							}
						)
					)
				})
			],
			[1, constant({ kind: "own iterator" })],
			[1, constant({ kind: "getter" })]
		])
	),
	uri: source.draw(mostly<"https" | "http">("https", "http")),
	admission: source.draw(mostly<AdmissionWay>("answered", "write", "page", "live")),
	excess: source.draw(mostly<ExcessWay>("none", "declaration", "resource item"))
})

/** A resource of `name`, the rest of it as the valid declaration states. */
const resourceOf = (name: string) => ({
	name,
	title: "The skill",
	description: "How the work is done.",
	mimeType: "text/markdown",
	text: "# Work"
})

/** A tool's entry as its way states it; absent is no entry at all. */
const entryOf = (name: ToolName, way: Exclude<EntryWay, "absent">) => {
	const { title, description } = validTools[name]
	switch (way) {
		case "blank title":
			return { title: " ", description }
		case "read":
			return { title, description }
		case "additive":
		case "final":
			return { title, description, effect: way }
	}
}

/** The login a sketch's door is over. */
export const loginOf = (sketch: DoorSketch): unknown =>
	sketch.login === "one role" ? agentLogin : sketch.login === "two roles" ? twoRoleLogin : liveLogin

/** The resources a way states, as a JavaScript caller passes them. */
const resourcesOf = (way: ResourcesWay, excess: ExcessWay): unknown => {
	switch (way.kind) {
		case "none":
			return { kind: "none" }
		case "listed":
			return {
				kind: "listed",
				items: Arr.map(way.names, (name) =>
					excess === "resource item" ? { ...resourceOf(name), size: 1 } : resourceOf(name)
				)
			}
		case "own iterator":
			return {
				kind: "listed",
				items: Object.assign([123], {
					[Symbol.iterator]: () => [resourceOf("SKILL.md")][Symbol.iterator]()
				})
			}
		case "getter": {
			let reads = 0
			return {
				get kind() {
					reads += 1
					return reads === 1 ? "bogus" : "listed"
				},
				items: [resourceOf("SKILL.md")]
			}
		}
	}
}

/** The admission each way names. */
const admissions: { readonly [W in AdmissionWay]: unknown } = {
	answered: answered(accounts),
	write: addNote,
	page: answered(paged(accounts.orderBy(["id", "asc"]))),
	live: accounts
}

/** The declaration a sketch states, as a JavaScript caller passes it, its getter and its list's iterator among them. */
export const declarationOf = (sketch: DoorSketch): unknown => {
	const tools: Record<string, unknown> = {}
	for (const name of validToolNames) {
		const way = sketch.tools[name]
		if (way !== "absent") {
			tools[name] = entryOf(name, way)
		}
	}
	if (sketch.extraTool) {
		tools["nothing"] = validTools.accounts
	}
	return {
		title: sketch.title === "prose" ? "Work agent" : " ",
		instructions: "Do only what your person asked.",
		resources: resourcesOf(sketch.resources, sketch.excess),
		resource: {
			uri: `${sketch.uri}://work.example/m/mcp`,
			authorizationServers: ["https://clerk.work.example"],
			scopes: ["profile"]
		},
		admission: admissions[sketch.admission],
		tools,
		...(sketch.excess === "declaration" ? { version: "1" } : {})
	}
}

/** What a drawn declaration is read as: the door, refused by a rule of the door's, or a malformed declaration. */
type Verdict =
	| { readonly kind: "valid" }
	| { readonly kind: "rule"; readonly rule: McpRule["kind"] }
	| { readonly kind: "malformed" }

const rule = (kind: McpRule["kind"]): Verdict => ({ kind: "rule", rule: kind })
const malformedVerdict: Verdict = { kind: "malformed" }

const valid: Verdict = { kind: "valid" }

/** The verdict of a tool's entry `way` for the program `name`: valid where the door reads it as its tool. */
const entryVerdict = (name: ToolName, way: EntryWay, live: boolean): Verdict => {
	if (way === "absent") {
		return rule("toolMissing")
	}
	if (way === "blank title") {
		return malformedVerdict
	}
	if (name === "accounts") {
		return way !== "read" ? malformedVerdict : live ? rule("live") : valid
	}
	if (way === "read") {
		return malformedVerdict
	}
	return name === "switchToManual" && way === "additive" ? rule("additive") : valid
}

/**
 * A sketch's verdict, by the rules in the order the door reads them: the login's roles; the declaration copied whole
 * (no getter) and of exactly its members, and its title; a tool naming no program; each program's entry in the login's
 * order; the resources, read by index, each of exactly its members, named once and as a URI's segment may be; the
 * protected resource's URI; and the admission.
 */
export const verdictOf = (sketch: DoorSketch): Verdict => {
	if (sketch.login === "two roles") {
		return rule("roles")
	}
	if (
		sketch.resources.kind === "getter" ||
		sketch.excess === "declaration" ||
		sketch.title === "blank"
	) {
		return malformedVerdict
	}
	if (sketch.extraTool) {
		return rule("toolExtra")
	}
	for (const name of validToolNames) {
		const verdict = entryVerdict(name, sketch.tools[name], sketch.login === "a live read")
		if (verdict.kind !== "valid") {
			return verdict
		}
	}
	if (sketch.resources.kind === "own iterator") {
		return malformedVerdict
	}
	if (sketch.resources.kind === "listed") {
		const { names } = sketch.resources
		if (sketch.excess === "resource item") {
			return malformedVerdict
		}
		if (Arr.some(names, (name, at) => name === ".." || names.indexOf(name) !== at)) {
			return rule("resourceName")
		}
	}
	if (sketch.uri === "http") {
		return rule("resource")
	}
	return sketch.admission === "answered" ? valid : rule("admission")
}
