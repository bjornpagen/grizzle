/**
 * An HTTP handler's routes are exactly its served logins' members, and every request is answered as a stream of
 * events, 200, whatever it asks. Over generated public schemas (test/support/oracle/public), each extended by a drawn
 * law level, and logins drawn over them (test/support/served-login.ts: roles that read the case's queries, an ordered
 * one whole or paged, write relations through ChangeSets, and perhaps a query entry reading a context), each compiled
 * as `grizzle generate` compiles it, served as an application serves its committed file, its layer built with no
 * database, given a live source that connects nothing (test/support/live-layer.ts), and the handler over it
 * (http/handler.ts httpAnswers, httpHandler's answers):
 *
 * - The routes are the members: httpRoutes lists exactly `POST /<login>/<role>/<program>` for each member of each role
 *   the served file holds, and nothing else.
 * - The handler dispatches by them: a drawn request line, a route's mutated (another method, a query, a segment
 *   renamed, added or dropped, a trailing slash) or its own, answers `route` exactly when no member names it.
 * - A route's call is refused in its order, before any SQL: a request naming no wire digest is an `input`, one naming
 *   another form `stale`; an Authorization header that is no bearer token, none where the role reads a token's
 *   context, a bearer token where it reads none, or one whose claims its role refuses (every probe's token is `e30`,
 *   the claims `{}`, which hold no claim a role's context reads), is `tokenRefused`; a body that is no JSON is an
 *   `input`. The body is read only once the token is verified (http/request.ts bodyJson takes the opened Db's
 *   context), so a call's body is read exactly when it is refused for its body, and never otherwise.
 * - Every answer is 200, text/event-stream, no cache and no proxy buffering, and its stream, read as WHATWG HTML reads
 *   one (test/support/event-stream.ts), is one `error` event whose CallError has its kind's retry, then `end`, with no
 *   `id` and no `retry` field; and its progress (http/handler.ts httpAnswers HttpAnswer) has come as far as any
 *   `pending(n)` waits for, no member having run.
 *
 * The oracle is the served file itself, its roles' members and contexts, and the order of the call's checks.
 *
 * A drawn probe calls with no bearer token a route whose role reads a context only as one in nine calls of such a
 * route, and the streams the suite's label fixes held none, so a witness whose turn aims at it draws a sketch whose
 * case is constructed to (aimed, `no bearer`): its login's first role holds the query entry wherever a field may carry
 * a claim (served-login.ts liveLoginGen), and after its drawn probes it calls a route of a role reading a context,
 * naming the route's wire, with no Authorization header. A paged member's route is its aim's alone: every other case
 * reads each of its queries whole (served-login.ts unpaged), and a witness whose turn aims at a paged member draws a
 * case every read of which is ordered (oracle/public/generate.ts orderedCaseSketchGen), its login's first role reading
 * each of them paged (served-login.ts pagedLoginGen), and after its drawn probes it calls a paged member's route,
 * naming the route's wire, with a bearer token (routes.fixtures.ts probesOf), so a paged route is reached through
 * the aim by construction, never left to the tape. A call whose body is no JSON passes every check before the body's:
 * it names its route's wire, and its role reads no token's context and it holds no Authorization header (a bearer
 * token's claims `{}` are refused by any role reading one), which a drawn call of a route does one time in nine of
 * such a route's; a witness whose turn aims at it draws a login whose first role reads no context
 * (served-login.ts tokenlessLoginGen) and calls, after its drawn probes, a route of a role reading none, naming its
 * wire, with no Authorization header (aimed, `no JSON`). A drawn call of a route of
 * a role reading no token's context with a bearer token, refused, is one in nine of such a route's, and a witness whose
 * turn aims at it calls such a route, naming its wire, with a bearer token (aimed, `tokenless bearer`), where the login
 * serves one. Each aim takes one steered case.
 */

import { assert, unorderedEqual } from "@bjornpagen/testing/assert"
import { type Reached } from "@bjornpagen/testing/features"
import { steeredAtList } from "@bjornpagen/testing/gen"
import { type Case, property, ReplayToken } from "@bjornpagen/testing/property"
import { Result as Answered, Array as Arr, Effect, Formatter } from "effect"
import { served } from "#adapter/served/served.ts"
import type { AnyLogin } from "#compiler/public/schema.ts"
import { httpAnswers } from "#http/handler.ts"
import { httpRoutes } from "#http/index.ts"
import { offlineDecoders, servedSourcedLayer } from "#test/support/live-layer.ts"
import { printCase } from "#test/support/oracle/public/print.ts"
import { clusterPool } from "#test/support/pg.ts"
import { offlineConnection } from "#test/support/pg/cli/support.ts"
import { compiledLogin, drawnLogin } from "#test/support/served-login.ts"
import {
	answered,
	type Feature,
	fileRoutes,
	noBearer,
	noJson,
	pagedRoute,
	probeRequest,
	probesOf,
	refusedAs,
	routeCaseGen,
	tokenlessBearer
} from "#test/support/unit/http/routes.fixtures.ts"
import { withLayer } from "#test/support/with-layer.ts"
import { servedConfigOf } from "#test/support/worlds.ts"

/**
 * An HTTP handler's routes are exactly the served members, and every request is answered as one stream of events.
 *
 * @limitKind derived
 * @owner test/unit/http/routes.test.ts's property, its search
 * @unit cases: the floor stream's and the steered phase's most; the rotating stream runs to its bound
 * @scope one run of the property, on any run seed: its floor, its steered phase and its rotating stream
 * @derivation floor 15, a quarter of 60, its suite's count before the conversion (unit/http/routes, Vitest at grizzle
 *   4ca3036a); steered, one case per aim: each steered case reaches the situation its turn aims at by construction
 *   (routes.fixtures.ts sketchGen and probingProbesGen), and the runner's turns aim a window's cases at distinct
 *   pending situations (the toolchain's features.ts Turns), so no aimed situation is pending after as many steered
 *   cases as there are aims
 */
export const anHTTPHandlersRoutesAreExactlyTheServedMembersAndEveryRequestIsAnsweredAsOneStreamOfEvents =
	property.explore(
		steeredAtList(routeCaseGen("drawn"), [
			[noBearer, routeCaseGen("no bearer")],
			[pagedRoute, routeCaseGen("paged")],
			[noJson, routeCaseGen("no JSON")],
			[tokenlessBearer, routeCaseGen("tokenless bearer")]
		]),
		{
			needs: {},
			situations: [
				"a route of a role reading a context",
				"a route of a role reading none",
				"a paged member's route",
				"a change member's route",
				"a route named with no wire digest",
				"a route named with another wire digest",
				"a route called with no bearer token",
				"a route of a tokenless role called with a bearer token",
				"a route called with a refused Authorization header",
				"a route whose body is no JSON",
				"a route whose bearer token's claims its role refuses",
				"a line of another method",
				"a line with a query",
				"a line naming no member",
				"a drawn line a member names"
			] satisfies ReadonlyArray<Reached<Feature>>,
			check:
				(_, notes: Case<Feature>) =>
				({ schema, level, probing, shapes, planned, heartbeatMs }) =>
					Effect.gen(function* () {
						const compiled = yield* Effect.result(
							compiledLogin(drawnLogin(schema, shapes), schema.laws.codes)
						)
						if (Answered.isFailure(compiled)) {
							return
						}
						const { json, back } = compiled.success
						const printed = () =>
							`${printCase(schema.case)}\n${Formatter.format(level)}\n${Formatter.format(shapes)}`
						const login = Answered.getOrThrow(
							served<AnyLogin, "transaction">(json, back.login, "transaction")
						)
						const routes = fileRoutes(back)
						const lines = new Set(Arr.map(routes, (r) => r.line))
						const listed = httpRoutes([login])
						assert.ok(Answered.isSuccess(listed), `one login's routes are distinct\n${printed()}`)
						unorderedEqual(
							[...listed.success.keys()],
							[...lines],
							`the routes are exactly the served members\n${printed()}`
						)
						if (!Arr.isReadonlyArrayNonEmpty(routes)) {
							return
						}
						const probes = probesOf(probing, planned, routes)
						yield* Effect.gen(function* () {
							const answers = yield* httpAnswers({ logins: [login], heartbeatMs })
							for (const probe of probes) {
								const {
									request,
									expected,
									bodyRead,
									read: bodyWasRead
								} = probeRequest(routes, lines, probe, notes.note)
								const answer = answers(request)
								const { response, read } = yield* answered(
									() => Promise.resolve(answer.response),
									request
								)
								refusedAs(
									response,
									read,
									expected,
									() => `${printed()}\n${Formatter.format(probe)}`
								)
								yield* answer.pending(0)
								assert.equal(
									bodyWasRead(),
									bodyRead,
									`the body is read exactly when the call's token is verified and its body is reached\n${printed()}\n${Formatter.format(probe)}`
								)
							}
						}).pipe(
							withLayer(
								servedSourcedLayer(
									offlineDecoders,
									servedConfigOf(
										{
											...offlineConnection,
											pool: clusterPool
										},
										login
									)
								)
							),
							Effect.orDie
						)
					}).pipe(Effect.scoped),
			oracle: {
				kind: "specification",
				name: "the served file's members, their roles' contexts, and the order of a call's checks"
			},
			budget: { floor: 15, steered: 4 },
			kept: [
				{
					token: ReplayToken(
						"test/unit/http/routes.test.ts#anHTTPHandlersRoutesAreExactlyTheServedMembersAndEveryRequestIsAnsweredAsOneStreamOfEvents:7fff.0:3.1.0.1.0.1.0.0.1.0.0.1.0.1.0.1.2.1.0.1.0.1.0.1.0.0.0.0.0.1.0.0.1.0.0.1.0.1.0.0.1.0.1.0.0.0.1.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.1.0.0.0.0.0.1.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.1.0.0.0.0.0.0.0.0"
					),
					reason:
						"a bearer token whose claims its role refuses, answered input at main, its body read before the token was verified (neon-cutover r-http-client#own-1)",
					since: "2026-12-10"
				}
			],
			kills: [
				{
					file: "packages/grizzle/src/http/handler.ts",
					original: "\t\tconst opened = yield* Effect.mapError(",
					replacement:
						"\t\tyield* bodyJson(undefined, request)\n\t\tconst opened = yield* Effect.mapError(",
					why: "The body is read before the token is verified, as it was: a call whose token its role refuses reads its body, and is refused for it."
				},
				{
					file: "test/support/served-login.ts",
					original: "\t\t\t\t? [{ place, query: read.query, paged: true }]",
					replacement: "\t\t\t\t? [{ place, query: read.query, paged: false }]",
					why: "The paged aim's login reads its ordered queries whole, so no witness pages one; the property fails on its unreached paged member's route."
				},
				{
					file: "packages/grizzle/src/http/routes.ts",
					original: "\t\t\t\ttable.set(line, { route, role, member })",
					replacement: `\t\t\t\ttable.set(line, { route, role, member })\n\t\t\t\ttable.set(\`\${line}/\`, { route, role, member })`,
					why: "The table serves a route no member names, each route's line with a trailing slash: the routes are not the members."
				},
				{
					file: "packages/grizzle/src/http/handler.ts",
					original: "\t\t\t\t\t{ status: 200, headers: sseHeaders }",
					replacement:
						"\t\t\t\t\t{ status: table.has(requestLine(request)) ? 200 : 404, headers: sseHeaders }",
					why: "A request line no route serves is answered 404: the answer is not the stream."
				},
				{
					file: "packages/grizzle/src/http/handler.ts",
					original: "\t\tconst token = yield* roleToken(route.role.held, given).pipe(",
					replacement:
						"\t\tyield* bodyJson(undefined, request)\n\t\tconst token = yield* roleToken(route.role.held, given).pipe(",
					why: "A call's missing token is checked after its body's JSON, so a call with no bearer token and no JSON body is an `input`."
				},
				{
					file: "packages/grizzle/src/http/handler.ts",
					original:
						'\t\tcase "unasked":\n\t\t\treturn false\n\t\tcase "asked":\n\t\t\treturn read.taken >= taken\n\t\tcase "ended":\n\t\tcase "refused":\n\t\t\treturn true',
					replacement:
						'\t\tcase "unasked":\n\t\tcase "refused":\n\t\t\treturn false\n\t\tcase "asked":\n\t\t\treturn read.taken >= taken\n\t\tcase "ended":\n\t\t\treturn true',
					why: "An answer refused before its member ran never comes as far as any pending(n) waits for, as when no refusal was its own read: its pending(0) waits forever."
				}
			]
		}
	)
