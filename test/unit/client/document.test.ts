/**
 * A client over a login's OpenAPI document (client/client.ts clientCalls and clientOf), which reads the document once at
 * its boundary (packages/openapi document.ts documentWire):
 *
 * - Its login: opened under the document's own login, it holds each role's programs; opened under any other login's
 *   name, it is ClientDocumentRefused naming the login it was read as and the document's (DocumentOfAnotherLogin),
 *   before any call. The box is Desk's document under its own name and under every declared name the naming door
 *   admits. Oracle: the document's own login, whose name a call either names or not.
 * - Its format: a document whose root wire records this grizzle's format opens; one recording any other value, or none,
 *   is refused as DocumentOfAnotherFormat with what it records, and one whose wire holds no table of shared nodes, or a
 *   reference to no entry before it, as DocumentMalformed, before any member is trusted. Oracle: the format this grizzle
 *   writes (core/format.ts formatOf), compared with what the drawn document records.
 * - Its roles and tokens: the client holds every role of the document, one its login's workloads serve no program of
 *   among them, and each call sends the options' bearer token exactly where its role declares a context of a token's
 *   claims: a role reading none is sent no token, so a token it never reads is never handed to its programs (and never
 *   refused for them as expired). The box is every program of Desk's roles, each called once through a handler that
 *   records the request it was sent. Oracle: Desk's declaration, each role's contexts (document.fixtures.ts deskRoles).
 *
 * Features: the document opened under its own login, and refused under another; a document of this format opened, one
 * of another format refused, and one with no table or a dangling reference refused; a role whose calls send the token,
 * one whose calls send none, and one serving no program.
 */

import { assert } from "@bjornpagen/testing/assert"
import { word } from "@bjornpagen/testing/dictionary"
import type { Reached } from "@bjornpagen/testing/features"
import { codePoint, constant, finite, int, map, oneOf, string } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Option, Record as Rec, Redacted, Result } from "effect"
import { HttpClient } from "effect/http"
import { ClientDocumentRefused, clientCalls, clientOf } from "#client/client.ts"
import { handlerClient } from "#client/handler.ts"
import { formatOf } from "#compiler/core/format.ts"
import { isList, isPlainRecord } from "#compiler/core/record.ts"
import { jsonText } from "#compiler/core/trusted.ts"
import type { CallError } from "#compiler/live/events.ts"
import { openedNames, roleNames } from "#test/unit/client/document.dictionary.ts"
import { Desk, deskDocument, deskRoles } from "#test/unit/client/document.fixtures.ts"

type Opened = "opened under its own login" | "refused under another login"

const url = new URL("https://grizzle.invalid/")

/** A client opens a login's document under the login's own name alone, and refuses it under every other. */
export const aClientOpensALoginsDocumentUnderTheLoginsOwnNameAloneAndRefusesItUnderEveryOther =
	property.exhaust(finite(word(openedNames)), {
		needs: {},
		situations: [
			"opened under its own login",
			"refused under another login"
		] satisfies ReadonlyArray<Reached<Opened>>,
		check: (_, k: Case<Opened>) => (name) =>
			Effect.sync(() => {
				const calls = clientCalls(deskDocument, name, { url })
				if (name === Desk.name) {
					k.note("opened under its own login")
					assert.equal(calls._tag, "Success", "the document opens under its own login")
					assert.equal(
						clientOf<typeof Desk>(deskDocument, Desk.name, { url, token: Redacted.make("token") })
							._tag,
						"Success",
						"the typed client opens under its own login"
					)
					return
				}
				k.note("refused under another login")
				if (Result.isSuccess(calls)) {
					return assert.fail(`the document of ${Desk.name} opens as ${name}`)
				}
				const reason = calls.failure.reason
				assert.deepEqual(
					{
						refused: calls.failure instanceof ClientDocumentRefused,
						tag: reason._tag,
						login: reason._tag === "DocumentOfAnotherLogin" ? reason.login : undefined,
						document: reason._tag === "DocumentOfAnotherLogin" ? reason.document : undefined
					},
					{ refused: true, tag: "DocumentOfAnotherLogin", login: name, document: Desk.name },
					`the document of ${Desk.name} read as ${name}`
				)
			}),
		oracle: { kind: "specification", name: "the document's own login, which a call names or not" },
		box: "Desk's document under its own login's name and under every declared name the naming door admits",
		kept: [],
		kills: [
			{
				file: "packages/grizzle/src/client/client.ts",
				original: "\tif (login !== name) {",
				replacement: '\tif (login === "") {',
				why: "A document of another login is read as the login it was opened under, so every cell of another name is opened, never ClientDocumentRefused."
			}
		]
	})

/**
 * What a drawn document's root wire is made to hold: its format member set to a value, or left out; its table left
 * out; or a reference to an entry at or past its own place, which no writer writes.
 */
type Mangled =
	| { readonly kind: "format"; readonly value: string }
	| { readonly kind: "formatless" }
	| { readonly kind: "tableless" }
	| { readonly kind: "dangling"; readonly at: number }

type Read =
	| "a document of this format opened"
	| "a document of another format refused"
	| "a document with no table refused"
	| "a document with a dangling reference refused"

/** A mangling: this format's own text often, any other text, no format, no table, or a dangling reference. */
const mangledGen = oneOf<Mangled>([
	constant({ kind: "format", value: formatOf.openapi }),
	map(string(codePoint(0x20, 0x7e), { min: 0, max: 80 }), (value): Mangled => ({
		kind: "format",
		value
	})),
	constant({ kind: "formatless" }),
	constant({ kind: "tableless" }),
	map(int(0, 1_000), (at): Mangled => ({ kind: "dangling", at }))
])

/** Desk's document, its root wire mangled as `mangled` says (a fresh copy). */
const mangledDocument = (mangled: Mangled): unknown => {
	const copy = structuredClone(deskDocument)
	const wire = isPlainRecord(copy) ? copy["x-grizzle-wire"] : undefined
	if (!isPlainRecord(copy) || !isPlainRecord(wire)) {
		return assert.fail("Desk's document holds its wire")
	}
	const { format, shared, ...rest } = wire
	const table: ReadonlyArray<unknown> = isList(shared) ? shared : []
	switch (mangled.kind) {
		case "format":
			return { ...copy, "x-grizzle-wire": { ...rest, shared, format: mangled.value } }
		case "formatless":
			return { ...copy, "x-grizzle-wire": { ...rest, shared } }
		case "tableless":
			return { ...copy, "x-grizzle-wire": { ...rest, format } }
		case "dangling":
			return {
				...copy,
				"x-grizzle-wire": {
					...rest,
					format,
					shared: [...table, { $ref: `#/x-grizzle-wire/shared/${table.length + mangled.at}` }]
				}
			}
	}
}

/**
 * A document opens exactly when its wire records this grizzle's format, holds its table and references only entries
 * before each reference; any other is refused at the boundary, naming why.
 */
export const aDocumentOpensExactlyWhenItsWireRecordsThisGrizzlesFormatAndEveryOtherIsRefusedAtTheBoundary =
	property.explore(mangledGen, {
		needs: {},
		situations: [
			"a document of this format opened",
			"a document of another format refused",
			"a document with no table refused",
			"a document with a dangling reference refused"
		] satisfies ReadonlyArray<Reached<Read>>,
		check: (_, k: Case<Read>) => (mangled) =>
			Effect.sync(() => {
				const calls = clientCalls(mangledDocument(mangled), Desk.name, { url })
				const opens = mangled.kind === "format" && mangled.value === formatOf.openapi
				if (opens) {
					k.note("a document of this format opened")
					assert.equal(calls._tag, "Success", "a document of this grizzle's format opens")
					return
				}
				if (Result.isSuccess(calls)) {
					return assert.fail(`a document mangled as ${mangled.kind} opens`)
				}
				const reason = calls.failure.reason
				switch (mangled.kind) {
					case "format":
					case "formatless":
						k.note("a document of another format refused")
						assert.deepEqual(
							reason._tag === "DocumentOfAnotherFormat" &&
								reason.refused.reason._tag === "ArtifactFormat"
								? reason.refused.reason.recorded
								: reason._tag,
							mangled.kind === "format"
								? { kind: "recorded", text: jsonText(mangled.value) }
								: { kind: "none" },
							"a document of another format, or none, is refused with what it records"
						)
						return
					case "tableless":
						k.note("a document with no table refused")
						assert.equal(reason._tag, "DocumentMalformed", "a document with no table is malformed")
						return
					case "dangling":
						k.note("a document with a dangling reference refused")
						assert.equal(
							reason._tag,
							"DocumentMalformed",
							"a reference to no entry before it is malformed"
						)
				}
			}),
		oracle: {
			kind: "specification",
			name: "the format this grizzle writes (core/format.ts formatOf), against what the drawn document records"
		},
		kept: [],
		kills: [
			{
				file: "packages/openapi/src/document.ts",
				original: "\tif (!formatted.ok) {",
				replacement: "\tif (formatted.ok === undefined) {",
				why: "A document of any format, or none, is read as this grizzle's."
			},
			{
				file: "packages/openapi/src/document.ts",
				original: "at < table.length && ",
				replacement: "",
				why: "A reference past the entries read stands for no node, and the document is read with a hole in it."
			}
		]
	})

type Sent =
	| "a role whose calls send the token"
	| "a role whose calls send none"
	| "a role serving no program"

/** The Authorization header each request of a call carried, recorded by a handler that answers it with no stream. */
const sentAuthorization = (
	call: (client: HttpClient.HttpClient) => Effect.Effect<unknown, CallError>
): Effect.Effect<ReadonlyArray<string | null>> =>
	Effect.suspend(() => {
		const seen: Array<string | null> = []
		const client = handlerClient((request) => {
			seen.push(request.headers.get("authorization"))
			return Promise.resolve(new Response(null, { status: 503 }))
		})
		return call(client).pipe(Effect.exit, Effect.as(seen))
	})

/**
 * The client holds every role of its document, and each call sends the bearer token exactly where its role declares a
 * context of a token's claims.
 */
export const aClientHoldsEveryRoleAndSendsTheTokenExactlyWhereItsRoleReadsATokensClaims =
	property.exhaust(finite(word(roleNames)), {
		needs: {},
		situations: [
			"a role whose calls send the token",
			"a role whose calls send none",
			"a role serving no program"
		] satisfies ReadonlyArray<Reached<Sent>>,
		check: (_, k: Case<Sent>) => (name) =>
			Effect.gen(function* () {
				const found = Arr.findFirst(deskRoles, (r) => r.role === name)
				if (Option.isNone(found)) {
					return assert.fail(`Desk declares role ${name}`)
				}
				const declared = found.value
				const token = Redacted.make("token")
				const calls = clientCalls(deskDocument, Desk.name, { url, token })
				if (Result.isFailure(calls)) {
					return assert.fail(`Desk's document opens: ${calls.failure.message}`)
				}
				const programs = Option.fromUndefinedOr(calls.success[declared.role])
				if (Option.isNone(programs)) {
					return assert.fail(`the client holds role ${declared.role}`)
				}
				const shaped = Rec.values(programs.value)
				if (shaped.length === 0) {
					k.note("a role serving no program")
				}
				for (const program of shaped) {
					k.note(
						declared.token ? "a role whose calls send the token" : "a role whose calls send none"
					)
					const sent = yield* sentAuthorization((client) =>
						Effect.provideService(
							program.calls.once({ params: {}, facts: {} }),
							HttpClient.HttpClient,
							client
						)
					)
					assert.deepEqual(
						sent,
						[declared.token ? "Bearer token" : null],
						`role ${declared.role}'s call sends the bearer token exactly when it declares a context of a token's claims`
					)
				}
			}),
		oracle: { kind: "specification", name: "Desk's declaration: each role's contexts" },
		box: "every program of each of Desk's roles, one reading a context of a token's claims, one reading none, one serving none, each called once",
		kept: [],
		kills: [
			{
				file: "packages/grizzle/src/client/client.ts",
				original: "\t\t\t\t\t\t\trole.bearer ? token : Option.none()",
				replacement: "\t\t\t\t\t\t\ttoken",
				why: "The token is sent to every role's calls, one reading no context of a token's claims among them."
			},
			{
				file: "packages/openapi/src/openapi.ts",
				original: "\t\troles.push([",
				replacement: "\t\tif (own.length > 0) roles.push([",
				why: "A role its login's workloads serve no program of is left out of the document's wire, so the client holds no entry for it."
			},
			{
				file: "packages/openapi/src/openapi.ts",
				original: "\t\t\t\tbearer: readsContext(role),",
				replacement: "\t\t\t\tbearer: true,",
				why: "The document says every role's calls send the bearer token."
			}
		]
	})
