/**
 * What door.test.ts reads: a login of one role reading a token's `person` claim, served through an MCP door whose
 * admission reads the person's membership, compiled as generate compiles it, its served login and its catalogue; a
 * layer over it whose every connection is refused at its password, so a request the door admits fails its admission read as the
 * database unavailable; and the door's requests, each with the answer the door's rules give it.
 */

import { Buffer } from "node:buffer"
import { defined } from "@bjornpagen/grizzle-text/base/invariant"
import { jsonText } from "@bjornpagen/grizzle-text/utf8"
import { Effect, Result } from "effect"
import pgDriver from "pg"
import { CredentialRefused } from "#adapter/errors/credential.ts"
import { TokenRefused, VerifierUnavailable } from "#adapter/errors/failures.ts"
import { served } from "#adapter/served/served.ts"
import type { DbConfigShape } from "#adapter/types/layer.ts"
import { once } from "#compiler/core/lazy.ts"
import { trustedJson } from "#compiler/core/trusted.ts"
import { ChangeSet } from "#compiler/public/changeset.ts"
import { int4 } from "#compiler/public/fields.ts"
import { query, v } from "#compiler/public/query.ts"
import { context, login, relation, role, schema } from "#compiler/public/schema.ts"
import { answered, mcp, workload } from "#compiler/public/workload.ts"
import { jsonOf } from "#test/support/chunked.ts"
import { memoryEndpoint, memoryTransport, tlsMaterial } from "#test/support/memory-tls.ts"
import { clusterPool } from "#test/support/pg.ts"
import { compiledLogin } from "#test/support/served-login.ts"
import { firstCodes } from "#test/support/unit/live/openapi.fixtures.ts"

const Member = relation("Member", { id: int4 }, ["id"])
const Note = relation("Note", { id: int4, body: int4 }, ["id"])
const Desk = schema("Desk", [Member, Note], [])

/** The person a token's `person` claim names. */
const Person = context.claim("Person", "person", { sub: int4 })

const agent = role(
	Desk,
	"agent",
	{ Member, Note },
	{
		writes: { Note: "insert" },
		contexts: [Person],
		scope: {}
	}
)

const notes = query(Desk).rule((r) => {
	const { id, body } = v(Note, "note")
	return r.match(Note, { id, body }).find({ id, body })
})

/** The admission: the token's person is a member. */
const admitted = answered(
	query(Desk).rule((r) => {
		const { id } = v(Member, "member")
		return r.match(Member, { id }).match(Person, { sub: id }).find({ id })
	})
)

const deskLogin = login(Desk, "desk_app", [agent], {
	connections: 4,
	sla: { millis: 600_000 },
	workload: [
		workload(agent, { notes: answered(notes), addNote: ChangeSet.empty(Desk).insert(Note, []) })
	]
})

/** The door's resource, its metadata path RFC 9728's. */
export const resource = "https://desk.example/m/mcp"
export const metadataPath = "/.well-known/oauth-protected-resource/m/mcp"
const issuer = "https://clerk.desk.example"

/** The setting the door's app takes its media origin from, which the handler's config binds. */
export const mediaSetting = "mediaOrigin"

const door = mcp(deskLogin, {
	title: "Desk agent",
	instructions: "Do only what your person asked.",
	apps: "readsAndWrites",
	resources: {
		kind: "listed",
		items: [
			{
				kind: "app",
				name: "desk-view",
				title: "The desk",
				description: "Shows the desk's notes.",
				html: "<!doctype html><html><body></body></html>",
				csp: {
					connectDomains: [],
					resourceDomains: [{ kind: "setting", name: mediaSetting }],
					frameDomains: [],
					baseUriDomains: []
				},
				permissions: [],
				prefersBorder: false
			}
		]
	},
	resource: { uri: resource, authorizationServers: [issuer], scopes: ["profile"] },
	admission: admitted,
	tools: {
		notes: { title: "Notes", description: "Every note.", ui: { kind: "none" } },
		addNote: {
			title: "Add a note",
			description: "Adds a note.",
			effect: "additive",
			confirm: { kind: "none" },
			ui: { kind: "none" }
		}
	}
})

/** The door's login compiled as generate compiles it: its served login and the catalogue's JSON. */
export const compiledDoor = once(() =>
	Effect.runSync(
		compiledLogin(door, firstCodes).pipe(
			Effect.orDie,
			Effect.map((generated) => {
				const file = served<typeof deskLogin, "transaction">(
					jsonOf(generated.entry.text),
					"desk_app",
					"transaction"
				)
				const catalogue = generated.entry.mcp
				return {
					login: Result.getOrThrow(file),
					catalogue: jsonOf(
						defined(catalogue.kind === "text" ? catalogue.text : undefined, "a door's catalogue")
					)
				}
			})
		)
	)
)

/** The token's text the verify accepts, refuses, or cannot judge. */
export const tokens = { good: "good", refused: "refused", down: "down" } as const

/** The claims a test states, by which one the token's payload breaks. */
export type Spoiled =
	| "none"
	| "iss"
	| "aud"
	| "audNoText"
	| "exp"
	| "nbf"
	| "scope"
	| "scopeNoText"
	| "person"

/** An instant long past, 2000-01-01, and one long to come, 2100-01-01, in seconds since the epoch: no case reads a clock. */
const past = 946_684_800
const future = 4_102_444_800

/** A payload the verify returns for the good token, its claims as `spoiled` breaks one. */
const payloadOf = (spoiled: Spoiled) => ({
	iss: spoiled === "iss" ? "https://other.example" : issuer,
	aud:
		spoiled === "aud"
			? ["https://other.example/m/mcp"]
			: spoiled === "audNoText"
				? [resource, 7]
				: [resource],
	exp: spoiled === "exp" ? past : future,
	...(spoiled === "nbf" ? { nbf: future } : {}),
	scope: spoiled === "scope" ? "email" : spoiled === "scopeNoText" ? ["profile"] : "profile email",
	person: spoiled === "person" ? "nobody" : { sub: 7 }
})

const material = tlsMaterial("door.grizzle.test")

/** PostgreSQL's AuthenticationCleartextPassword: `R`, its length, and the request's code, 3. */
const passwordRequest = (() => {
	const out = Buffer.alloc(9)
	out.write("R", 0, "latin1")
	out.writeInt32BE(8, 1)
	out.writeInt32BE(3, 5)
	return out
})()

/** A server that asks each connection for its password once its startup arrives, which the config's refuses. */
const asking = memoryEndpoint(material, (secure) => {
	secure.once("data", () => {
		secure.write(passwordRequest)
	})
	secure.on("error", () => undefined)
})

/** The layer's config: every connection refused at its password, and a verify judging the tokens by their text. */
export const doorConfig = (
	spoiled: Spoiled
): DbConfigShape<typeof deskLogin> & {
	readonly login: ReturnType<typeof compiledDoor>["login"]
} => ({
	driver: pgDriver,
	transport: {
		...memoryTransport(material, asking),
		credential: {
			kind: "password",
			password: () =>
				Effect.fail(new CredentialRefused({ cause: "the door's test connects nowhere" }))
		}
	},
	database: "door",
	roleSpace: { kind: "stems" },
	pool: clusterPool(compiledDoor().login),
	login: compiledDoor().login,
	verify: (token) =>
		token === tokens.good
			? Effect.succeed(trustedJson<unknown>(jsonText(payloadOf(spoiled))))
			: token === tokens.refused
				? Effect.fail(new TokenRefused({ cause: "refused" }))
				: Effect.fail(new VerifierUnavailable({ cause: "down" }))
})
