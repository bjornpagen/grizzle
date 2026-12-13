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

/** The text resource the door lists, which read_resource and resources/read read by its name and its URI. */
export const skill = {
	kind: "text",
	name: "SKILL.md",
	title: "The desk's skill",
	description: "How an agent keeps the desk's notes.",
	mimeType: "text/markdown",
	text: "# Desk\n\nAdd a note only when your person asks.\n"
} as const

/** The setting the view's media origin is bound by, and the origin the handler's config binds it to. */
export const deskSettings = { mediaOrigin: "https://media.desk.example" } as const

/**
 * The app the door lists, the view its read `notes` shows its rows in: it connects to the desk alone, and loads media
 * from the origin its setting `mediaOrigin` is bound to.
 */
export const deskView = {
	kind: "app",
	name: "desk-view",
	title: "The desk",
	description: "Shows the desk's notes.",
	html: "<!doctype html><html><head><title>Desk</title></head><body><main></main></body></html>",
	csp: {
		connectDomains: [{ kind: "origin", origin: "https://desk.example" }],
		resourceDomains: [{ kind: "setting", name: "mediaOrigin" }],
		frameDomains: [],
		baseUriDomains: []
	},
	permissions: [],
	prefersBorder: false
} as const

/**
 * The view's `_meta` as MCP Apps (SEP-1865, `UIResourceMeta`) states it for deskView under deskSettings, which its
 * listing and its read both carry: its two CSP lists that name an origin, its media setting bound, no permission, no
 * border.
 */
export const deskViewMeta = {
	ui: {
		csp: {
			connectDomains: ["https://desk.example"],
			resourceDomains: [deskSettings.mediaOrigin]
		},
		permissions: {},
		prefersBorder: false
	}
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
		apps: "readsAndWrites",
		resources: { kind: "listed", items: [skill, deskView] },
		resource: { uri: resource, authorizationServers: [issuer], scopes: ["profile"] },
		admission: admitted,
		tools: {
			notes: {
				title: "Notes",
				description: "Every note.",
				ui: { kind: "app", resource: deskView.name, visibility: ["model", "app"] }
			},
			notesFrom: {
				title: "Notes from",
				description: "Every note from an id on.",
				ui: { kind: "none" }
			},
			addNotes: {
				title: "Add notes",
				description: "Adds notes.",
				effect: "additive",
				ui: { kind: "none" }
			}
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

/** The legacy revisions the door speaks, and one it does not, which `initialize` may ask for. */
const asked = ["2025-11-25", "2025-06-18", "2024-11-05"] as const

/** The revision no era of the door speaks, which a request's header may state. */
export const unspoken = "2024-11-05"

/** The modern revision, which a modern request states in its header and its `_meta`. */
export const modern = "2026-07-28"

/** Every revision the door speaks, newest first, as an UnsupportedProtocolVersionError lists them. */
export const supported = [modern, "2025-11-25", "2025-06-18"] as const

/**
 * What a request's headers state: a legacy revision, or none, as an `initialize` sends; the modern revision, its other
 * headers stating what its body does, or one of them (its `_meta`'s revision, its Mcp-Method, its Mcp-Name, written
 * plain or in its Base64 sentinel) stating something else; or a revision the door does not speak.
 */
type Stated =
	| { readonly kind: "legacy"; readonly header: "none" | "2025-11-25" | "2025-06-18" }
	| {
			readonly kind: "modern"
			readonly headers: "matching" | "meta" | "method" | "name"
			readonly encoded: boolean
	  }
	| { readonly kind: "unsupported" }

/** The methods whose request names its target in an Mcp-Name header, by the message kinds that call them. */
const named: ReadonlySet<string> = new Set([
	"notes",
	"notesFrom",
	"addNotes",
	"input fault",
	"unknown tool",
	"read_resource",
	"resources/read"
])

/** What a request of `kind` states, drawn: an Mcp-Name mismatch only where its method names a target. */
const statedGen =
	(kind: (typeof kinds)[number]): Gen<Stated> =>
	(source) => {
		switch (source.draw(element(["legacy", "modern", "unsupported"] as const))) {
			case "legacy":
				return {
					kind: "legacy",
					header: source.draw(element(["none", "2025-11-25", "2025-06-18"] as const))
				}
			case "modern":
				return {
					kind: "modern",
					headers: source.draw(
						element(
							named.has(kind)
								? (["matching", "meta", "method", "name"] as const)
								: (["matching", "meta", "method"] as const)
						)
					),
					encoded: source.draw(element([true, false] as const))
				}
			case "unsupported":
				return { kind: "unsupported" }
		}
	}

/** One JSON-RPC message a case posts once admitted. */
export type Message =
	| { readonly kind: "initialize"; readonly revision: (typeof asked)[number] }
	| { readonly kind: "server/discover" }
	| { readonly kind: "ping" }
	| { readonly kind: "tools/list" }
	| { readonly kind: "notes" }
	| { readonly kind: "notesFrom"; readonly from: number }
	| { readonly kind: "addNotes"; readonly notes: ReadonlyArray<NoteFact> }
	| { readonly kind: "input fault" }
	| { readonly kind: "unknown tool" }
	| { readonly kind: "resources/list" }
	| { readonly kind: "resources/read"; readonly target: "skill" | "view" | "unknown" }
	| { readonly kind: "read_resource" }
	| { readonly kind: "notification" }
	| { readonly kind: "unknown method" }

/** A case: the members and notes stored, the person the token names, and the message posted. */
export interface DoorCase {
	readonly members: ReadonlyArray<number>
	readonly notes: ReadonlyArray<NoteFact>
	readonly person: number
	readonly stated: Stated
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
	| "resources/read of an app"
	| "resources/read of an unknown resource"
	| "read_resource"
	| "a notification"
	| "an unknown method"
	| "a person not admitted"
	| "server/discover"
	| "a legacy method under the modern revision"
	| "a legacy request"
	| "a modern request"
	| "a modern request's name in its Base64 sentinel"
	| "a revision the door does not speak"
	| "a _meta that states another revision than its header"
	| "an Mcp-Method that states another method"
	| "an Mcp-Name that states another target"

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
	"server/discover",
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
				return { kind, target: source.draw(element(["skill", "view", "unknown"] as const)) }
			case "ping":
			case "server/discover":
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

/** The message kind a message is of. */
const kindOf = (message: Message): (typeof kinds)[number] => message.kind

/**
 * A case whose person is `admittedAs` (a member, or none), its message drawn by `message`, and what its headers state by
 * `stated`, of the message's kind.
 */
const caseOf =
	(
		admittedAs: "member" | "drawn",
		message: (stored: ReadonlyArray<NoteFact>) => Gen<Message>,
		storedMin: number,
		stated: (kind: (typeof kinds)[number]) => Gen<Stated>
	): Gen<DoorCase> =>
	(source) => {
		const members = source.draw(shuffled(people, { min: admittedAs === "member" ? 1 : 0, max: 3 }))
		const person =
			admittedAs === "member" && Arr.isReadonlyArrayNonEmpty(members)
				? source.draw(element(members))
				: source.draw(element(people))
		const notes = source.draw(notesGen(storedMin, 4))
		const drawn = source.draw(message(notes))
		return { members, notes, person, stated: source.draw(stated(kindOf(drawn))), message: drawn }
	}

export const caseGen: Gen<DoorCase> = caseOf(
	"drawn",
	(stored) => (source) => source.draw(messageGen(source.draw(element(kinds)), stored)),
	0,
	statedGen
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

/** Whether a message is a notification, which no header's mismatch refuses. */
export const isNotification = (message: Message): boolean => message.kind === "notification"

/**
 * How the door answers a case's headers: in the legacy era, in the modern one, refused for a revision it does not
 * speak, or refused for a modern header that does not state the body; a notification of a spoken revision is accepted
 * whatever its other headers state.
 */
type Answering = "legacy" | "modern" | "unsupported" | "mismatched"

export const answeringOf = (c: DoorCase): Answering => {
	switch (c.stated.kind) {
		case "legacy":
			return "legacy"
		case "unsupported":
			return "unsupported"
		case "modern":
			return c.stated.headers === "matching" || isNotification(c.message) ? "modern" : "mismatched"
	}
}

/** The feature an answered message exercises, in its era. */
const messageFeature = (c: DoorCase, era: "legacy" | "modern"): Feature => {
	const m = c.message
	switch (m.kind) {
		case "initialize":
			return era === "modern"
				? "a legacy method under the modern revision"
				: m.revision === unspoken
					? "initialize at another"
					: "initialize at a revision the door speaks"
		case "ping":
			return era === "modern" ? "a legacy method under the modern revision" : "ping"
		case "server/discover":
			return era === "modern" ? "server/discover" : "an unknown method"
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
			return m.target === "skill"
				? "resources/read"
				: m.target === "view"
					? "resources/read of an app"
					: "resources/read of an unknown resource"
		case "notification":
			return "a notification"
		case "unknown method":
			return "an unknown method"
		case "tools/list":
		case "resources/list":
		case "read_resource":
			return m.kind
	}
}

/** The feature of each header of a modern request that does not state its body. */
const mismatchFeature = {
	meta: "a _meta that states another revision than its header",
	method: "an Mcp-Method that states another method",
	name: "an Mcp-Name that states another target"
} as const satisfies { readonly [H in "meta" | "method" | "name"]: Feature }

/** The features an admitted case exercises: its headers' answering, and its message's where it is answered. */
export const featuresOf = (c: DoorCase): ReadonlyArray<Feature> => {
	const stated = c.stated
	switch (stated.kind) {
		case "unsupported":
			return ["a revision the door does not speak"]
		case "legacy":
			return ["a legacy request", messageFeature(c, "legacy")]
		case "modern":
			return stated.headers !== "matching" && !isNotification(c.message)
				? [mismatchFeature[stated.headers]]
				: [
						"a modern request",
						messageFeature(c, "modern"),
						...(stated.encoded && named.has(c.message.kind)
							? (["a modern request's name in its Base64 sentinel"] as const)
							: [])
					]
	}
}

/** What a legacy request states, drawn among its headers. */
const legacyGen: Gen<Stated> = (source) => ({
	kind: "legacy",
	header: source.draw(element(["none", "2025-11-25", "2025-06-18"] as const))
})

/** What a modern request whose headers state its body states, its name drawn plain or in its sentinel. */
const matchingGen: Gen<Stated> = (source) => ({
	kind: "modern",
	headers: "matching",
	encoded: source.draw(element([true, false] as const))
})

/** A request answered in either era, its era drawn. */
const answeredGen = (): Gen<Stated> => (source) =>
	source.draw(source.draw(element([legacyGen, matchingGen])))

/** The features a message of one kind reaches in either era whatever its values, with that kind. */
const plain: ReadonlyArray<readonly [Feature, (typeof kinds)[number]]> = [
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

/** A member's case of a message drawn by `message`, its headers by `stated`. */
const aimed = (
	message: (stored: ReadonlyArray<NoteFact>) => Gen<Message>,
	stated: (kind: (typeof kinds)[number]) => Gen<Stated>,
	storedMin: number
): Gen<DoorCase> => caseOf("member", message, storedMin, stated)

/** Each feature with a case constructed to reach it, its person a member but where it aims at one who is none. */
export const aims: ReadonlyArray<readonly [Feature, Gen<DoorCase>]> = [
	...Arr.map(
		plain,
		([feature, kind]) =>
			[feature, aimed((stored) => messageGen(kind, stored), answeredGen, 0)] as const
	),
	[
		"ping",
		aimed(
			(stored) => messageGen("ping", stored),
			() => legacyGen,
			0
		)
	],
	[
		"server/discover",
		aimed(
			(stored) => messageGen("server/discover", stored),
			() => matchingGen,
			0
		)
	],
	[
		"a legacy method under the modern revision",
		aimed(
			(stored) => messageGen("ping", stored),
			() => matchingGen,
			0
		)
	],
	[
		"initialize at a revision the door speaks",
		aimed(
			() => (source) => ({
				kind: "initialize",
				revision: source.draw(element(["2025-11-25", "2025-06-18"] as const))
			}),
			() => legacyGen,
			0
		)
	],
	[
		"initialize at another",
		aimed(
			() => () => ({ kind: "initialize", revision: unspoken }),
			() => legacyGen,
			0
		)
	],
	[
		"resources/read",
		aimed(() => () => ({ kind: "resources/read", target: "skill" }), answeredGen, 0)
	],
	[
		"resources/read of an app",
		aimed(() => () => ({ kind: "resources/read", target: "view" }), answeredGen, 0)
	],
	[
		"resources/read of an unknown resource",
		aimed(() => () => ({ kind: "resources/read", target: "unknown" }), answeredGen, 0)
	],
	[
		"a write accepted",
		aimed(
			(stored) => (source) => {
				const free = Arr.filter(ids, (id) => !Arr.some(stored, (n) => n.id === id))
				const id = source.draw(element(Arr.isReadonlyArrayNonEmpty(free) ? free : ids))
				return { kind: "addNotes", notes: [{ id, body: source.draw(int(0, 2)) }] }
			},
			answeredGen,
			0
		)
	],
	[
		"a write unchanged",
		aimed((stored) => () => ({ kind: "addNotes", notes: Arr.take(stored, 2) }), answeredGen, 1)
	],
	[
		"a write refused",
		aimed(
			(stored) => () => ({
				kind: "addNotes",
				notes: Arr.map(Arr.take(stored, 1), (n) => ({ id: n.id, body: (n.body + 1) % 3 }))
			}),
			answeredGen,
			1
		)
	],
	[
		"a legacy request",
		aimed(
			(stored) => messageGen("tools/list", stored),
			() => legacyGen,
			0
		)
	],
	[
		"a modern request",
		aimed(
			(stored) => messageGen("tools/list", stored),
			() => matchingGen,
			0
		)
	],
	[
		"a modern request's name in its Base64 sentinel",
		aimed(
			(stored) => messageGen("read_resource", stored),
			() => () => ({ kind: "modern", headers: "matching", encoded: true }),
			0
		)
	],
	[
		"a revision the door does not speak",
		aimed(
			(stored) => (source) => source.draw(messageGen(source.draw(element(kinds)), stored)),
			() => () => ({ kind: "unsupported" }),
			0
		)
	],
	...Arr.map(
		["meta", "method", "name"] as const,
		(headers) =>
			[
				mismatchFeature[headers],
				aimed(
					(stored) => messageGen("notesFrom", stored),
					() => (source) => ({
						kind: "modern",
						headers,
						encoded: source.draw(element([true, false] as const))
					}),
					0
				)
			] as const
	),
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
