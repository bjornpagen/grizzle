/**
 * What the property of answers.test.ts reads: a desk's schema of members and notes, built under its installed name, and
 * its login of one role reading a token's `person` claim, served through an MCP door whose admission reads the person's
 * membership and which lists one resource; its generated template; and the space of its cases: the stored members and
 * notes, the person the token names, and one JSON-RPC message, with the model of each answer.
 */

import { element, type Gen, int, shuffled } from "@bjornpagen/testing/gen"
import { Array as Arr, Order } from "effect"
import { ChangeSet } from "#compiler/public/changeset.ts"
import { Logic } from "#compiler/public/compute.ts"
import { int4 } from "#compiler/public/fields.ts"
import { param, query, v } from "#compiler/public/query.ts"
import { context, login, relation, role, schema } from "#compiler/public/schema.ts"
import { answered, mcp, workload } from "#compiler/public/workload.ts"
import { ordinarySession } from "#test/support/ambient.ts"
import { generatedTemplate } from "#test/support/install-migrate.ts"
import { tokenOf } from "#test/support/worlds.ts"

const Member = relation("Member", { id: int4 }, ["id"])
const Note = relation("Note", { id: int4, body: int4 }, ["id"])

/** The person a token's `person` claim names. */
const Person = context.claim("Person", "person", { sub: int4 })

/** The door's protected resource, its metadata path RFC 9728's, and the one server that issues its tokens. */
export const resource = "https://desk.example/m/mcp"
const issuer = "https://clerk.desk.example"

/** The resource the door lists, which read_resource and resources/read read by its name and its URI. */
export const skill = {
	name: "SKILL.md",
	title: "The desk's skill",
	description: "How an agent keeps the desk's notes.",
	mimeType: "text/markdown",
	text: "# Desk\n\nAdd a note only when your person asks.\n"
} as const

/** The desk under `name`: its schema, its login and the door that serves it, built once per call as a template builds it. */
export const deskAt = (name: string) => {
	const desk = schema(name, [Member, Note], [])
	const agent = role(
		desk,
		"agent",
		{ Member, Note },
		{ writes: { Note: "insert" }, contexts: [Person], scope: {} }
	)
	const notes = query(desk).rule((r) => {
		const { id, body } = v(Note, "note")
		return r.match(Note, { id, body }).find({ id, body })
	})
	const notesFrom = query(desk).rule((r) => {
		const { id, body } = v(Note, "note")
		return r
			.match(Note, { id, body })
			.where(Logic.ge(id, param("from", int4)))
			.find({ id, body })
	})
	const admitted = answered(
		query(desk).rule((r) => {
			const { id } = v(Member, "member")
			return r.match(Member, { id }).match(Person, { sub: id }).find({ id })
		})
	)
	const deskLogin = login(desk, "desk_app", [agent], {
		connections: 4,
		sla: { millis: 600_000 },
		workload: [
			workload(agent, {
				notes: answered(notes),
				notesFrom: answered(notesFrom),
				addNotes: ChangeSet.empty(desk).insert(Note, [])
			})
		]
	})
	const door = mcp(deskLogin, {
		title: "Desk agent",
		instructions: "Do only what your person asked.",
		resources: { kind: "listed", items: [skill] },
		resource: { uri: resource, authorizationServers: [issuer], scopes: ["profile"] },
		admission: admitted,
		tools: {
			notes: { title: "Notes", description: "Every note." },
			notesFrom: { title: "Notes from", description: "Every note from an id on." },
			addNotes: { title: "Add notes", description: "Adds notes.", effect: "additive" }
		}
	})
	return { schema: desk, login: deskLogin, door }
}

/** The desk's installation as `grizzle generate` drafts and serves it, its door's catalogue among its files. */
export const deskTemplate = generatedTemplate({
	declaredIn: import.meta,
	name: "an MCP door's answers",
	content: { schema: "desk", logins: ["desk_app: one agent, served through an MCP door"] },
	build: (name) => {
		const d = deskAt(name)
		return { schema: d.schema, logins: [d.door] }
	},
	ambient: ordinarySession
})

/** A note as stored and as a call states it. */
type NoteFact = Readonly<{ id: number; body: number }>

/** The revisions the door speaks, and one it does not, which `initialize` may ask for. */
const asked = ["2025-11-25", "2025-06-18", "2024-11-05"] as const

/** One JSON-RPC message a case posts once admitted. */
export type Message =
	| { readonly kind: "initialize"; readonly revision: (typeof asked)[number] }
	| { readonly kind: "ping" }
	| { readonly kind: "tools/list" }
	| { readonly kind: "notes" }
	| { readonly kind: "notesFrom"; readonly from: number }
	| { readonly kind: "addNotes"; readonly notes: ReadonlyArray<NoteFact> }
	| { readonly kind: "input fault" }
	| { readonly kind: "unknown tool" }
	| { readonly kind: "resources/list" }
	| { readonly kind: "resources/read"; readonly known: boolean }
	| { readonly kind: "read_resource" }
	| { readonly kind: "notification" }
	| { readonly kind: "unknown method" }

/** A case: the members and notes stored, the person the token names, and the message posted. */
export interface DoorCase {
	readonly members: ReadonlyArray<number>
	readonly notes: ReadonlyArray<NoteFact>
	readonly person: number
	readonly message: Message
}

export type Feature =
	| "initialize at a revision the door speaks"
	| "initialize at another"
	| "ping"
	| "tools/list"
	| "a read with no argument"
	| "a read of an argument"
	| "a write accepted"
	| "a write unchanged"
	| "a write refused"
	| "an input fault"
	| "an unknown tool"
	| "resources/list"
	| "resources/read"
	| "resources/read of an unknown resource"
	| "read_resource"
	| "a notification"
	| "an unknown method"
	| "a person not admitted"

const people = Object.freeze(Arr.range(1, 3))
const ids = Object.freeze(Arr.range(1, 5))

/** Notes of distinct ids among `ids`, each with a body. */
const notesGen =
	(min: number, max: number): Gen<ReadonlyArray<NoteFact>> =>
	(source) =>
		Arr.map(source.draw(shuffled(ids, { min, max })), (id) => ({
			id,
			body: source.draw(int(0, 2))
		}))

const kinds = [
	"initialize",
	"ping",
	"tools/list",
	"notes",
	"notesFrom",
	"addNotes",
	"input fault",
	"unknown tool",
	"resources/list",
	"resources/read",
	"read_resource",
	"notification",
	"unknown method"
] as const

/** A message of `kind`, its values drawn, a write's notes among the stored ones and others. */
const messageGen =
	(kind: (typeof kinds)[number], stored: ReadonlyArray<NoteFact>): Gen<Message> =>
	(source) => {
		switch (kind) {
			case "initialize":
				return { kind, revision: source.draw(element(asked)) }
			case "notesFrom":
				return { kind, from: source.draw(int(0, 6)) }
			case "addNotes": {
				const fresh = source.draw(notesGen(1, 3))
				const repeated = source.draw(shuffled(stored, { min: 0, max: stored.length }))
				const notes = Arr.dedupeWith([...repeated, ...fresh], (a, b) => a.id === b.id)
				return { kind, notes }
			}
			case "resources/read":
				return { kind, known: source.draw(element([true, false] as const)) }
			case "ping":
			case "tools/list":
			case "notes":
			case "input fault":
			case "unknown tool":
			case "resources/list":
			case "read_resource":
			case "notification":
			case "unknown method":
				return { kind }
		}
	}

/** A case whose person is `admittedAs` (a member, or none), its message drawn by `message`. */
const caseOf =
	(
		admittedAs: "member" | "drawn",
		message: (stored: ReadonlyArray<NoteFact>) => Gen<Message>,
		storedMin: number
	): Gen<DoorCase> =>
	(source) => {
		const members = source.draw(shuffled(people, { min: admittedAs === "member" ? 1 : 0, max: 3 }))
		const person =
			admittedAs === "member" && Arr.isReadonlyArrayNonEmpty(members)
				? source.draw(element(members))
				: source.draw(element(people))
		const notes = source.draw(notesGen(storedMin, 4))
		return { members, notes, person, message: source.draw(message(notes)) }
	}

export const caseGen: Gen<DoorCase> = caseOf(
	"drawn",
	(stored) => (source) => source.draw(messageGen(source.draw(element(kinds)), stored)),
	0
)

/** The write's verdict on `stored`: refused where a note's id holds another body, unchanged where every note is stored. */
export const writeVerdict = (
	stored: ReadonlyArray<NoteFact>,
	notes: ReadonlyArray<NoteFact>
): "accepted" | "unchanged" | "refused" =>
	Arr.some(notes, (n) => Arr.some(stored, (s) => s.id === n.id && s.body !== n.body))
		? "refused"
		: Arr.every(notes, (n) => Arr.some(stored, (s) => s.id === n.id))
			? "unchanged"
			: "accepted"

/** The feature an admitted case's message exercises. */
export const featureOf = (c: DoorCase): Feature => {
	const m = c.message
	switch (m.kind) {
		case "initialize":
			return m.revision === "2024-11-05"
				? "initialize at another"
				: "initialize at a revision the door speaks"
		case "notes":
			return "a read with no argument"
		case "notesFrom":
			return "a read of an argument"
		case "addNotes":
			return `a write ${writeVerdict(c.notes, m.notes)}`
		case "input fault":
			return "an input fault"
		case "unknown tool":
			return "an unknown tool"
		case "resources/read":
			return m.known ? "resources/read" : "resources/read of an unknown resource"
		case "notification":
			return "a notification"
		case "unknown method":
			return "an unknown method"
		case "ping":
		case "tools/list":
		case "resources/list":
		case "read_resource":
			return m.kind
	}
}

/** The features a message of one kind reaches whatever its values, with that kind. */
const plain: ReadonlyArray<readonly [Feature, (typeof kinds)[number]]> = [
	["ping", "ping"],
	["tools/list", "tools/list"],
	["a read with no argument", "notes"],
	["a read of an argument", "notesFrom"],
	["an input fault", "input fault"],
	["an unknown tool", "unknown tool"],
	["resources/list", "resources/list"],
	["read_resource", "read_resource"],
	["a notification", "notification"],
	["an unknown method", "unknown method"]
]

/** Each feature with a case constructed to reach it, its person a member but where it aims at one who is none. */
export const aims: ReadonlyArray<readonly [Feature, Gen<DoorCase>]> = [
	...Arr.map(
		plain,
		([feature, kind]) =>
			[feature, caseOf("member", (stored) => messageGen(kind, stored), 0)] as const
	),
	[
		"initialize at a revision the door speaks",
		caseOf(
			"member",
			() => (source) => ({
				kind: "initialize",
				revision: source.draw(element(["2025-11-25", "2025-06-18"] as const))
			}),
			0
		)
	],
	[
		"initialize at another",
		caseOf("member", () => () => ({ kind: "initialize", revision: "2024-11-05" }), 0)
	],
	["resources/read", caseOf("member", () => () => ({ kind: "resources/read", known: true }), 0)],
	[
		"resources/read of an unknown resource",
		caseOf("member", () => () => ({ kind: "resources/read", known: false }), 0)
	],
	[
		"a write accepted",
		caseOf(
			"member",
			(stored) => (source) => {
				const free = Arr.filter(ids, (id) => !Arr.some(stored, (n) => n.id === id))
				const id = source.draw(element(Arr.isReadonlyArrayNonEmpty(free) ? free : ids))
				return { kind: "addNotes", notes: [{ id, body: source.draw(int(0, 2)) }] }
			},
			0
		)
	],
	[
		"a write unchanged",
		caseOf("member", (stored) => () => ({ kind: "addNotes", notes: Arr.take(stored, 2) }), 1)
	],
	[
		"a write refused",
		caseOf(
			"member",
			(stored) => () => ({
				kind: "addNotes",
				notes: Arr.map(Arr.take(stored, 1), (n) => ({ id: n.id, body: (n.body + 1) % 3 }))
			}),
			1
		)
	],
	[
		"a person not admitted",
		(source) => {
			const c = source.draw(caseGen)
			return { ...c, members: Arr.filter(c.members, (m) => m !== c.person) }
		}
	]
]

/** The notes a read answers: those of an id at least `from`, in key order. */
export const notesAt = (stored: ReadonlyArray<NoteFact>, from: number): ReadonlyArray<NoteFact> =>
	Arr.sort(
		Arr.filter(stored, (n) => n.id >= from),
		Order.mapInput(Order.Number, (n: NoteFact) => n.id)
	)

/** The token of a person the door admits by its claims: issued for the resource, unexpired, holding its scope. */
export const tokenFor = (person: number): string =>
	tokenOf({
		iss: issuer,
		aud: [resource],
		exp: 4_102_444_800,
		scope: "profile",
		person: { sub: person }
	})
