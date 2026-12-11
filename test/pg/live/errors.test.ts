/**
 * Every failure class grizzle produces on a live call arrives as its CallError event, with the retry its meaning
 * gives it: `never` where the same call meets the same answer, so sending it again changes nothing; `safe` where the
 * call changed nothing and the failure was not its own, so sending it again once the fault is gone succeeds.
 *
 * The fixture is a notebook (built here): a context `Session` of one claim `sub`, a mutable relation `Note` of an id,
 * an author and a body, a mutable relation `Badge` of an id, an author and a code, its code a candidate key, and a role
 * `writer` holding `MyNote`, the notes whose author is the session's `sub`, which it reads (`notes`, and `tagged`, each
 * note with a parameter `tag` of the pattern ^[a-z]{1,8}$) and inserts into (`add`), and `MyBadge`, the session's
 * badges, which it puts (`move`); beside it a direct SQL writer holding both relations whole. It is
 * installed as generate drafts it, and each case sends one drawn failing call, over HTTP (the handler, a request the
 * case writes) or in process (a Db opened with the case's token):
 *
 * - a path no program serves, and a method other than POST: `route`;
 * - a body that is no JSON, and a fact whose field is of another type: `input`, the server's parse's refusal of the body
 *   and the client's of a value it cannot encode, before any request;
 * - a watch of `tagged` whose `tag` is outside its pattern: `paramRejected`, PostgreSQL's refusal as it binds the
 *   parameter, and the answer's one event before its end: an input refused never opens an answer, so no `reset` comes
 *   before it (adapter/reader/stream.ts);
 * - an Authorization header that is no bearer token, no token for a role that reads a context, and claims that do not
 *   decode: `tokenRefused`;
 * - a note whose id a stored note holds: `refused`, by the primary key;
 * - a note whose author is not the session's `sub`: `outsideWorld`;
 * - a put of a badge a direct writer is adding at its id, of another code, beside a stored badge it moves too: the code
 *   is a candidate key, so the put moves it, its displacing deletion then its insert half (write/put/choose.ts uniqueSplit or deleteThenInsert),
 *   its INSERT waiting on the writer's uncommitted badge at its key until the writer commits: `transient`,
 *   PutTargetConflict, a concurrent commit at the key after the put's deletion. A put that sets a field of a relation
 *   with no candidate key is the ON CONFLICT DO UPDATE, which waits likewise and then updates the committed row in
 *   place: it succeeds, the writer's commit then the put, so it provokes no failure.
 *
 * Properties: the call's answer is exactly its one error event and its end (no item before it); the error's kind is
 * the class's; its retry is the classification's (live/events.ts callErrors); and the retry holds operationally: a
 * `never` call sent again meets the same kind, and a `safe` call changed nothing (the stored badges are as the writer left
 * them) and, sent again once its fault is gone, succeeds, the stored badge its own.
 *
 * The oracle is the specification of each failure's meaning, which the drawn fault states, and the database's own
 * state; the scripted classes (transport, unavailable, stale, commitUnknown, failed) are test/unit/live/flights.test.ts's.
 *
 * Features: each class above, each surface, a watch refused by its parameter's pattern.
 */

import { assert, defined } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { type Case, property, ReplayToken } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Fiber, Formatter, Result } from "effect"
import { served } from "#adapter/served/served.ts"
import type { DbLayerOf } from "#adapter/types/layer.ts"
import { jsonText } from "#compiler/core/trusted.ts"
import { type CallErrorKind, callErrors } from "#compiler/live/index.ts"
import type { AnyLogin } from "#compiler/public/schema.ts"
import {
	classOf,
	emptyBody,
	expectBadges,
	type Feature,
	Misclassified,
	notebook,
	outcomeKind,
	provokedGen,
	rawError,
	watched
} from "#test/pg/live/errors.fixtures.ts"
import { ordinarySession } from "#test/support/ambient.ts"
import { installGenerated } from "#test/support/install-migrate.ts"
import { sourcedDbLayer } from "#test/support/live-layer.ts"
import { liveSurfaces, wireOf } from "#test/support/live/calls.ts"
import { commitDirectly, insertRow, selectRows } from "#test/support/live/direct.ts"
import { clusterConnection, clusterPool } from "#test/support/pg.ts"
import { blockedBefore } from "#test/support/substrate/barrier.ts"
import {
	baseSubstrate,
	claimsOfNoFact,
	Substrate,
	worldSession
} from "#test/support/substrate/substrate.ts"
import { withLayer } from "#test/support/with-layer.ts"
import { tokenOf, servedConfigOf } from "#test/support/worlds.ts"

/**
 * A failing live call ends with its class's CallError, whose retry holds when the call is sent again, over drawn failures.
 */
export const aFailingLiveCallEndsWithItsClasssCallErrorWhoseRetryHoldsWhenTheCallIsSentAgainOverCasesDrawnFailures =
	property.explore(provokedGen, {
		needs: { substrate2: Substrate.fresh(baseSubstrate) },
		situations: [
			"route",
			"input",
			"paramRejected",
			"tokenRefused",
			"refused",
			"outsideWorld",
			"transient",
			"over HTTP",
			"in process",
			"a watch refused by its parameter's pattern"
		] satisfies ReadonlyArray<Reached<Feature>>,
		check:
			({ substrate2 }, notes: Case<Feature>) =>
			(p) =>
				Effect.provideServiceEffect(
					Effect.gen(function* () {
						const substrate = yield* Substrate
						const generated = yield* installGenerated(
							(name) => {
								const book = notebook(name)
								return { schema: book.schema, logins: [book.app, book.psql] }
							},
							{ label: "live_errors", ambient: ordinarySession }
						)
						const installed = generated.installed
						const built = notebook(installed.declared)
						const file = Result.getOrThrow(
							served(
								defined(generated.served.get("app"), "app's served file"),
								"app",
								"transaction"
							)
						)
						const layerOf = sourcedDbLayer(
							installed,
							servedConfigOf(
								{
									...clusterConnection(
										installed.cluster,
										installed.database,
										installed.as(built.app).password
									),
									pool: clusterPool
								},
								file
							)
						)
						const directWriter = yield* substrate.session(
							worldSession(installed.world(built.direct), claimsOfNoFact)
						)
						yield* commitDirectly(directWriter, [
							insertRow(installed.plan, "Note", { id: p.id, author: p.sub, body: p.body })
						])
						const expected = classOf(p.fault)
						notes.note(expected)
						notes.note(p.overHttp ? "over HTTP" : "in process")
						yield* Effect.gen(function* () {
							const token =
								p.fault === "claims that do not decode"
									? tokenOf({ sub: "not a number" })
									: tokenOf({ sub: p.sub })
							const surfaces = yield* liveSurfaces(file, "writer", token)
							/** The served layer's context the in-process watch opens its Db in, as the surfaces do. */
							const dbContext = yield* Effect.context<DbLayerOf<AnyLogin, "transaction">>()
							/** The notes member's wire digest, which a call to it names to be read at all. */
							const wire = wireOf(file, "writer", "notes")
							const note = (author: number) => ({ id: p.id, author, body: p.body + 1 })
							/** The badge the direct writer adds, and the call's put of it at its id with another code; and a badge
							 * stored before the call, which the call's put moves too, so its failure has a write to undo. */
							const added = { id: p.id, author: p.sub, code: p.body + 100 }
							const moved = { ...added, code: p.body + 1 }
							const kept = { id: p.id + 10, author: p.sub, code: p.body + 200 }
							const keptMoved = { ...kept, code: p.body + 201 }
							/** Every stored badge, as the direct writer reads the relation whole. */
							const storedBadges = directWriter.values(
								selectRows(installed.plan, "Badge", ["id", "author", "code"]),
								[]
							)
							const call = (): Effect.Effect<CallErrorKind | "succeeded"> => {
								switch (p.fault) {
									case "a path no program serves":
										return Effect.map(
											surfaces.raw({
												method: "POST",
												path: "/app/writer/nothing",
												headers: {},
												body: "{}"
											}),
											(events) => rawError(events).kind
										)
									case "a method other than POST":
										return Effect.map(
											surfaces.raw({
												method: "GET",
												path: "/app/writer/notes",
												headers: {},
												body: "{}"
											}),
											(events) => rawError(events).kind
										)
									case "a body that is no JSON":
										return Effect.map(
											surfaces.raw({
												method: "POST",
												path: "/app/writer/notes",
												headers: {
													authorization: `Bearer ${tokenOf({ sub: p.sub })}`,
													"grizzle-wire": wire
												},
												body: "{ not json"
											}),
											(events) => rawError(events).kind
										)
									case "a header that is no bearer token":
										return Effect.map(
											surfaces.raw({
												method: "POST",
												path: "/app/writer/notes",
												headers: { authorization: "Basic dXNlcjpwYXNz", "grizzle-wire": wire },
												body: emptyBody
											}),
											(events) => rawError(events).kind
										)
									case "no token":
										return Effect.map(
											surfaces.raw({
												method: "POST",
												path: "/app/writer/notes",
												headers: { "grizzle-wire": wire },
												body: emptyBody
											}),
											(events) => rawError(events).kind
										)
									case "claims that do not decode":
										return outcomeKind(
											(p.overHttp ? surfaces.http : surfaces.inProcess).once("notes", {
												params: {},
												facts: {}
											})
										)
									case "a fact of another type":
										return outcomeKind(
											(p.overHttp ? surfaces.http : surfaces.inProcess).write("add", {
												params: {},
												facts: {
													insert: { MyNote: [{ id: p.id + 10, author: p.sub, body: "a text" }] }
												}
											})
										)
									case "a parameter outside its pattern": {
										notes.note("a watch refused by its parameter's pattern")
										const input = { params: { tag: p.tag }, facts: {} }
										if (p.overHttp) {
											return Effect.map(
												surfaces.raw({
													method: "POST",
													path: "/app/writer/tagged",
													headers: {
														authorization: `Bearer ${token}`,
														"grizzle-wire": wireOf(file, "writer", "tagged")
													},
													body: jsonText(input)
												}),
												(events) => rawError(events).kind
											)
										}
										return watched(file, token, "tagged", input).pipe(
											Effect.provideContext(dbContext),
											Effect.map((events) => {
												const [only, ...more] = events
												assert.ok(
													only?._tag === "error" && more.length === 0,
													`a refused input's watch answers its one error, no reset before it: ${Formatter.format(Arr.map(events, (e) => e._tag))}`
												)
												return only.error._tag
											})
										)
									}
									case "a stored note's id":
										return outcomeKind(
											(p.overHttp ? surfaces.http : surfaces.inProcess).write("add", {
												params: {},
												facts: { insert: { MyNote: [note(p.sub)] } }
											})
										)
									case "a note of another author":
										return outcomeKind(
											(p.overHttp ? surfaces.http : surfaces.inProcess).write("add", {
												params: {},
												facts: { insert: { MyNote: [{ ...note(p.sub + 1), id: p.id + 10 }] } }
											})
										)
									case "a move of a badge a direct writer is adding":
										return outcomeKind(
											(p.overHttp ? surfaces.http : surfaces.inProcess).write("move", {
												params: {},
												facts: { put: { MyBadge: [moved, keptMoved] } }
											})
										)
								}
							}
							/** The class `kind` the call ended with, held to the expected class. */
							const judge = (kind: CallErrorKind | "succeeded") =>
								kind === expected
									? Effect.void
									: Effect.fail(
											new Misclassified({
												report: `${p.fault} ended as ${kind}, its meaning is ${expected} (retry ${callErrors[expected].retry})`
											})
										)
							/** The move raced against the direct writer's uncommitted badge at its id: the call waits behind the
							 * writer's transaction, ends once it commits, and leaves the writer's badge as it was. */
							const raced = Effect.gen(function* () {
								yield* commitDirectly(directWriter, [insertRow(installed.plan, "Badge", kept)])
								yield* directWriter.begin
								yield* directWriter.query(insertRow(installed.plan, "Badge", added), [])
								const move = yield* Effect.forkChild(call())
								yield* Effect.catchTag(
									blockedBefore(
										substrate.awaitBlockedBy(directWriter.pid, installed.as(built.app).role),
										move
									),
									"EndedUnblocked",
									(ended) =>
										new Misclassified({
											report: `${p.fault} ended before it waited behind the direct writer's transaction: ${ended.exit}`
										})
								)
								yield* directWriter.commit
								const kind = yield* Fiber.join(move)
								yield* judge(kind)
								yield* expectBadges(
									storedBadges,
									[added, kept],
									`a ${kind} changed nothing: the stored badges are as the writer left them`
								)
								return kind
							})
							const racing = p.fault === "a move of a badge a direct writer is adding"
							const kind = racing ? yield* raced : yield* Effect.tap(call(), judge)
							/** The call sent again, which the retry the classification gives its class says how to judge. */
							const again = yield* call()
							switch (callErrors[expected].retry) {
								case "never":
									if (again !== kind) {
										return yield* new Misclassified({
											report: `a ${kind}, retried never, sent again met ${again}`
										})
									}
									return
								case "safe":
									if (again !== "succeeded") {
										return yield* new Misclassified({
											report: `a ${kind}, retried safe, sent again once its fault was gone met ${again}`
										})
									}
									if (racing) {
										yield* expectBadges(
											storedBadges,
											[moved, keptMoved],
											`a ${kind} sent again stored its own badges`
										)
									}
									return
							}
						}).pipe(withLayer(layerOf))
					}).pipe(Effect.scoped),
					Substrate,
					Effect.map(substrate2, (taken) => taken.substrate)
				),
		oracle: {
			kind: "specification",
			name: "each failure's meaning (live/events.ts callErrors) and the database's own state"
		},
		kept: [
			{
				token: ReplayToken(
					"test/pg/live/errors.test.ts#aFailingLiveCallEndsWithItsClasssCallErrorWhoseRetryHoldsWhenTheCallIsSentAgainOverCasesDrawnFailures:0:7.1.0.0.0.0"
				),
				reason:
					"main at e805090b: claims that do not decode over HTTP, called by the suite's harness with the input of none as an argument to a read that takes no input, which the typed client refuses as `input` before its token is used (live/program.ts calledInput), where the case's one fault is its claims, `tokenRefused`",
				since: "2026-12-09"
			},
			{
				token: ReplayToken(
					"test/pg/live/errors.test.ts#aFailingLiveCallEndsWithItsClasssCallErrorWhoseRetryHoldsWhenTheCallIsSentAgainOverCasesDrawnFailures:3ff.9:a.0.0.0.0.0"
				),
				reason:
					"main at adcfdb01 (first bad 26dc2598): the transient fault was an edit of a Note a direct writer is adding, a put that became one ON CONFLICT DO UPDATE, which waits on the writer's uncommitted note, then updates the committed note in place and succeeds (the writer's commit, then the put): no failure to classify. The fault is now a put of a Badge, whose candidate key code splits the put, so its insert half meets the commit as PutTargetConflict, `transient`",
				since: "2026-12-11"
			}
		],
		kills: [
			{
				file: "packages/engine/src/live/events.ts",
				original:
					'\ttransient: { retry: "safe", payload: { message: "text", reason: "transientReason" } },\n',
				replacement:
					'\ttransient: { retry: "never", payload: { message: "text", reason: "transientReason" } },\n',
				why: "The classification tells a caller a transient failure is never worth sending again, where the call changed nothing and succeeds once its fault is gone: the property holds the retry the classification gives, so the move sent again meets success where `never` owes the same transient."
			},
			{
				file: "packages/grizzle/src/adapter/live/call-error.ts",
				original: '\tClaimRefused: "tokenRefused",\n',
				replacement: '\tClaimRefused: "input",\n',
				why: "Claims that do not decode through the role's contexts read as the caller's input, where they are a token its verify accepted that grizzle refuses, `tokenRefused`; the class's assertion fails."
			},
			{
				file: "packages/engine/src/write/insert/protocol.ts",
				original:
					'\tinsert.of === "put" ? "change" : insert.relation.inserts === "race" ? "met" : "conflict"\n',
				replacement:
					'\tinsert.of === "put" ? "conflict" : insert.relation.inserts === "race" ? "met" : "conflict"\n',
				why: "A put's insert half reads a fact a concurrent transaction committed at its key after the put's deletion as the key law's conflict witness, so a put of a badge a direct writer is adding, of another code, ends `refused` where it owes `transient`, PutTargetConflict; the class's assertion fails."
			},
			{
				file: "packages/grizzle/src/adapter/reader/stream.ts",
				original: "\tconst pending = [reset]\n",
				replacement: "\toffer(reset)\n\tconst pending: Array<E> = []\n",
				why: "A read offers its reset at once, before it has answered, so a watch whose parameter PostgreSQL refuses by its pattern answers a reset and then its error, telling the client a fresh answer began: the defect qti-pie's peer run met, which 5401c9c70 fixed and this property's fault \"a watch refused by its parameter's pattern\" holds."
			}
		]
	})
