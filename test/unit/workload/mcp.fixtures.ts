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
	accounts: { title: "Accounts", description: "Every account.", ui: { kind: "none" } },
	addNote: {
		title: "Add a note",
		description: "Adds a note to a task.",
		effect: "additive",
		confirm: { kind: "none" },
		ui: { kind: "none" }
	},
	switchToManual: {
		title: "Switch to manual",
		description: "Moves a task to manual.",
		effect: "final",
		confirm: { kind: "none" },
		ui: { kind: "none" }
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
type ResourceName = "SKILL.md" | "test-view" | ".."

/**
 * A resource item as drawn: a text resource or an app as the valid declaration states them; a text resource stating an
 * app's media type; an app whose HTML is no document, whose CSP lists an origin with a path or a setting of no
 * setting's name, or that asks for a permission no host grants.
 */
type ItemWay =
	| "text"
	| "app"
	| "text as app"
	| "app html"
	| "app origin"
	| "app address"
	| "app setting"
	| "app permission"

/**
 * The resources drawn: none; listed, each item by its name and way; a list whose own iterator yields a valid item it
 * does not hold; or a kind read by a getter, `bogus` on its first read and `listed` after. The door runs neither the
 * iterator nor the getter, so it refuses both.
 */
type ResourcesWay =
	| { readonly kind: "none" }
	| {
			readonly kind: "listed"
			readonly items: ReadonlyArray<{ readonly name: ResourceName; readonly way: ItemWay }>
	  }
	| { readonly kind: "own iterator" }
	| { readonly kind: "getter" }

/**
 * The view the read `accounts` states: none; the app `test-view`, seen by the model and the view; the text resource
 * `SKILL.md` as an app; a name no resource takes; a visibility out of the spec's order; no view, the views alone
 * calling it; no view seen by both, which is none's; or no `ui` member at all.
 */
type ViewWay =
	| "none"
	| "app"
	| "viewless"
	| "text"
	| "ghost"
	| "visibility"
	| "viewless both"
	| "viewless model"
	| "absent"

/**
 * The confirmation the write `addNote` states: none; a form of a yes or no, a text and a choice; a form of no field; no
 * `confirm` member; a form of a blank message; a field named outside a tool's names, or named twice; a choice stating
 * one option's value twice, or no option; or a field of a kind no form takes.
 */
type ConfirmWay =
	| "none"
	| "form"
	| "plain"
	| "absent"
	| "blank message"
	| "field name"
	| "field twice"
	| "option twice"
	| "no option"
	| "field kind"

/** The fields of the valid form, in its order. */
export const formFields = [
	{ kind: "boolean", name: "sure", title: "Sure", description: "Whether the note is right." },
	{ kind: "text", name: "why", title: "Why", description: "Why the note is added." },
	{
		kind: "choice",
		name: "when",
		title: "When",
		description: "When it holds.",
		options: [
			{ value: "now", title: "Now" },
			{ value: "later", title: "Later" }
		]
	}
] as const

/** The `confirm` member a way states; absent states none. */
const confirmOf = (way: Exclude<ConfirmWay, "absent">) => {
	const form = (fields: ReadonlyArray<unknown>) => ({
		kind: "elicit",
		message: "Add this note?",
		fields
	})
	const [sure, why, when] = formFields
	switch (way) {
		case "none":
			return { kind: "none" }
		case "form":
			return form(formFields)
		case "plain":
			return form([])
		case "blank message":
			return { ...form(formFields), message: "\t" }
		case "field name":
			return form([sure, { ...why, name: "why not" }])
		case "field twice":
			return form([sure, { ...why, name: "sure" }])
		case "option twice":
			return form([{ ...when, options: [...when.options, { value: "now", title: "Again" }] }])
		case "no option":
			return form([{ ...when, options: [] }])
		case "field kind":
			return form([{ ...sure, kind: "number" }])
	}
}

/** The verdict of the confirmation a way states, where its tool is otherwise read. */
const confirmVerdict = (way: ConfirmWay): Verdict => {
	switch (way) {
		case "none":
		case "form":
		case "plain":
			return valid
		case "absent":
		case "blank message":
		case "no option":
		case "field kind":
			return malformedVerdict
		case "field name":
		case "field twice":
		case "option twice":
			return rule("confirmField")
	}
}

/** A declaration drawn part by part (see the module's header). */
interface DoorSketch {
	readonly login: LoginWay
	readonly title: "prose" | "blank"
	readonly tools: { readonly [K in ToolName]: EntryWay }
	readonly confirm: ConfirmWay
	readonly extraTool: boolean
	readonly apps: "reads" | "readsAndWrites" | "bogus"
	readonly view: ViewWay
	readonly writeView: "none" | "viewless model"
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
		[3, element(["absent", "blank title", "read", "additive", "final"] as const)]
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
	apps: source.draw(
		weighted<"reads" | "readsAndWrites" | "bogus">([
			[8, constant("readsAndWrites")],
			[3, constant("reads")],
			[1, constant("bogus")]
		])
	),
	writeView: source.draw(element(["none", "viewless model"] as const)),
	view: source.draw(
		weighted<ViewWay>([
			[6, constant("none")],
			[6, constant("app")],
			[3, constant("viewless")],
			[1, element(["text", "ghost", "visibility", "viewless both", "absent"] as const)]
		])
	),
	resources: source.draw(
		weighted<ResourcesWay>([
			[2, constant({ kind: "none" })],
			[
				6,
				(s) => ({
					kind: "listed",
					items: s.draw(
						array(
							(t) => ({
								name: t.draw(
									weighted<ResourceName>([
										[4, constant("SKILL.md")],
										[4, constant("test-view")],
										[1, constant("..")]
									])
								),
								way: t.draw(
									weighted<ItemWay>([
										[4, constant("text")],
										[4, constant("app")],
										[
											3,
											element([
												"text as app",
												"app html",
												"app origin",
												"app address",
												"app setting",
												"app permission"
											] as const)
										]
									])
								)
							}),
							{ min: 1, max: 2 }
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
	excess: source.draw(mostly<ExcessWay>("none", "declaration", "resource item")),
	confirm: source.draw(
		weighted<ConfirmWay>([
			[4, constant("none")],
			[3, constant("form")],
			[1, constant("plain")],
			[
				3,
				element([
					"absent",
					"blank message",
					"field name",
					"field twice",
					"option twice",
					"no option",
					"field kind"
				] as const)
			]
		])
	)
})

/** A text resource of `name`, the rest of it as the valid declaration states. */
const resourceOf = (name: string) => ({
	kind: "text",
	name,
	title: "The skill",
	description: "How the work is done.",
	mimeType: "text/markdown",
	text: "# Work"
})

/** An app resource of `name`, the rest of it as the valid declaration states. */
const appOf = (name: string) => ({
	kind: "app",
	name,
	title: "The test",
	description: "Steps through a test.",
	html: "\n<!DOCTYPE  html ><html><body>test</body></html>",
	csp: {
		connectDomains: [
			{ kind: "origin", origin: "https://api.work.example" },
			{ kind: "origin", origin: "wss://live.work.example:8443" }
		],
		resourceDomains: [
			{ kind: "origin", origin: "https://*.cdn.work.example" },
			{ kind: "setting", name: "mediaOrigin" }
		],
		frameDomains: [],
		baseUriDomains: []
	},
	permissions: ["clipboardWrite"],
	prefersBorder: true
})

/** A resource item as its way states it. */
const itemOf = (name: string, way: ItemWay) => {
	switch (way) {
		case "text":
			return resourceOf(name)
		case "app":
			return appOf(name)
		case "text as app":
			return { ...resourceOf(name), mimeType: 'text/html; charset=utf-8;\tprofile="mcp-app"' }
		case "app html":
			return { ...appOf(name), html: "<html><body>test</body></html>" }
		case "app address":
			return {
				...appOf(name),
				csp: {
					...appOf(name).csp,
					connectDomains: [{ kind: "origin", origin: "https://10.0.0.1" }]
				}
			}
		case "app origin":
			return {
				...appOf(name),
				csp: {
					...appOf(name).csp,
					resourceDomains: [{ kind: "origin", origin: "https://cdn.work.example/lib" }]
				}
			}
		case "app setting":
			return {
				...appOf(name),
				csp: { ...appOf(name).csp, frameDomains: [{ kind: "setting", name: "frame-origin" }] }
			}
		case "app permission":
			return { ...appOf(name), permissions: ["camera", "speaker"] }
	}
}

/** The `ui` member `accounts` states for a view's way; absent states none. */
const viewOf = (way: Exclude<ViewWay, "absent">) => {
	switch (way) {
		case "none":
			return { kind: "none" }
		case "app":
			return { kind: "app", resource: "test-view", visibility: ["model", "app"] }
		case "text":
			return { kind: "app", resource: "SKILL.md", visibility: ["model", "app"] }
		case "ghost":
			return { kind: "app", resource: "ghost", visibility: ["app"] }
		case "visibility":
			return { kind: "app", resource: "test-view", visibility: ["app", "model"] }
		case "viewless":
			return { kind: "viewless", visibility: ["app"] }
		case "viewless both":
			return { kind: "viewless", visibility: ["model", "app"] }
		case "viewless model":
			return { kind: "viewless", visibility: ["model"] }
	}
}

/** The name of the resource a view's way names as its app, where it names one. */
const viewNamed = (way: ViewWay): string | undefined =>
	way === "app" || way === "visibility"
		? "test-view"
		: way === "text"
			? "SKILL.md"
			: way === "ghost"
				? "ghost"
				: undefined

/**
 * A tool's entry as its way states it, its `ui` as `view` states it and a write's `confirm` as `confirm` states it;
 * absent is no entry at all.
 */
const entryOf = (
	name: ToolName,
	way: Exclude<EntryWay, "absent">,
	view: ViewWay,
	confirm: ConfirmWay
) => {
	const { title, description } = validTools[name]
	const ui = view === "absent" ? {} : { ui: viewOf(view) }
	const confirmed = confirm === "absent" ? {} : { confirm: confirmOf(confirm) }
	switch (way) {
		case "blank title":
			return { title: " ", description, ...ui }
		case "read":
			return { title, description, ...ui }
		case "additive":
		case "final":
			return { title, description, effect: way, ...confirmed, ...ui }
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
				items: Arr.map(way.items, ({ name, way: item }) =>
					excess === "resource item" ? { ...itemOf(name, item), size: 1 } : itemOf(name, item)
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
			tools[name] = entryOf(
				name,
				way,
				name === "accounts" ? sketch.view : sketch.writeView,
				name === "addNote" ? sketch.confirm : "none"
			)
		}
	}
	if (sketch.extraTool) {
		tools["nothing"] = validTools.accounts
	}
	return {
		title: sketch.title === "prose" ? "Work agent" : " ",
		instructions: "Do only what your person asked.",
		apps: sketch.apps,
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

/**
 * The verdict of a tool's entry `way` for the program `name`, its view `view`: valid where the door reads it as its
 * tool.
 */
const entryVerdict = (
	name: ToolName,
	way: EntryWay,
	view: ViewWay,
	live: boolean,
	confirm: ConfirmWay
): Verdict => {
	if (way === "absent") {
		return rule("toolMissing")
	}
	if (
		way === "blank title" ||
		view === "absent" ||
		view === "visibility" ||
		view === "viewless both"
	) {
		return malformedVerdict
	}
	if (name === "accounts") {
		return way !== "read" ? malformedVerdict : live ? rule("live") : valid
	}
	if (way === "read") {
		return malformedVerdict
	}
	const confirmed = confirmVerdict(confirm)
	if (confirmed.kind !== "valid") {
		return confirmed
	}
	return name === "switchToManual" && way === "additive" ? rule("additive") : valid
}

/** The verdict of one resource item's way, its name aside. */
const itemVerdict = (way: ItemWay): Verdict => {
	switch (way) {
		case "text":
		case "app":
			return valid
		case "text as app":
			return rule("appProfile")
		case "app html":
			return rule("appHtml")
		case "app origin":
		case "app address":
		case "app setting":
			return rule("appOrigin")
		case "app permission":
			return malformedVerdict
	}
}

/**
 * A sketch's verdict, by the rules in the order the door reads them: the login's roles; the declaration copied whole
 * (no getter) and of exactly its members, its title and what its views call; a tool naming no program; each program's
 * entry in the login's order, each tool's view a view's shape; a write a view may call where views call reads alone; the resources, read by index, each of exactly its kind's members and by its
 * kind's rules, named once and as a URI's segment may be; each view an app resource of the door; the protected
 * resource's URI; and the admission.
 */
export const verdictOf = (sketch: DoorSketch): Verdict => {
	if (sketch.login === "two roles") {
		return rule("roles")
	}
	if (
		sketch.resources.kind === "getter" ||
		sketch.excess === "declaration" ||
		sketch.title === "blank" ||
		sketch.apps === "bogus"
	) {
		return malformedVerdict
	}
	if (sketch.extraTool) {
		return rule("toolExtra")
	}
	for (const name of validToolNames) {
		const verdict = entryVerdict(
			name,
			sketch.tools[name],
			name === "accounts" ? sketch.view : sketch.writeView,
			sketch.login === "a live read",
			name === "addNote" ? sketch.confirm : "none"
		)
		if (verdict.kind !== "valid") {
			return verdict
		}
	}
	if (sketch.apps === "reads" && sketch.writeView === "none") {
		return rule("appWrite")
	}
	if (sketch.resources.kind === "own iterator") {
		return malformedVerdict
	}
	const apps: Array<string> = []
	if (sketch.resources.kind === "listed") {
		if (sketch.excess === "resource item") {
			return malformedVerdict
		}
		const seen: Array<string> = []
		for (const { name, way } of sketch.resources.items) {
			const verdict = itemVerdict(way)
			if (verdict.kind !== "valid") {
				return verdict
			}
			if (name === ".." || seen.includes(name)) {
				return rule("resourceName")
			}
			seen.push(name)
			if (way === "app") {
				apps.push(name)
			}
		}
	}
	const named = viewNamed(sketch.view)
	if (named !== undefined && !apps.includes(named)) {
		return rule("toolApp")
	}
	if (sketch.uri === "http") {
		return rule("resource")
	}
	return sketch.admission === "answered" ? valid : rule("admission")
}
