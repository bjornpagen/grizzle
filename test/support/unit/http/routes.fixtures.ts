/** What the properties of routes.test.ts read: its spaces, models and helpers. */

import * as gRuntime from "@bjornpagen/grizzle/runtime"
import { assert, defined } from "@bjornpagen/testing/assert"
import {
	characterOf,
	constant,
	element,
	type Gen,
	int,
	oneOf,
	string,
	weighted
} from "@bjornpagen/testing/gen"
import { assertThat, setOf } from "@bjornpagen/testing/matcher"
import { Array as Arr, Effect, Option, String as Str } from "effect"
import { isRecord } from "#compiler/core/record.ts"
import { trustedJson } from "#compiler/core/trusted.ts"
import { type CallErrorKind, callErrors } from "#compiler/live/index.ts"
import { tokenReadingOf } from "#compiler/plan/runtime.ts"
import type { ServedFile } from "#compiler/served/forms.ts"
import { type HttpHandler } from "#http/index.ts"
import { readStream, type StreamRead } from "#test/support/event-stream.ts"
import {
	caseSketchGen,
	orderedCaseSketchGen,
	resolveCase
} from "#test/support/oracle/public/generate.ts"
import { type LawLevel, lawLevelGen } from "#test/support/oracle/public/laws.ts"
import { pickFrom, pickGen, pickIndex } from "#test/support/pick.ts"
import {
	type DrawnSchema,
	drawnSchema,
	liveLoginGen,
	loginGen,
	pagedLoginGen,
	type RoleShape,
	tokenlessLoginGen,
	unpaged
} from "#test/support/served-login.ts"
import { upTo } from "#test/support/up-to.ts"

export type Feature =
	| "a route of a role reading a context"
	| "a route of a role reading none"
	| "a paged member's route"
	| "a change member's route"
	| "a route named with no wire digest"
	| "a route named with another wire digest"
	| "a route called with no bearer token"
	| "a route of a tokenless role called with a bearer token"
	| "a route called with a refused Authorization header"
	| "a route whose body is no JSON"
	| "a route whose bearer token's claims its role refuses"
	| "a line of another method"
	| "a line with a query"
	| "a line naming no member"
	| "a drawn line a member names"

/** One served route as its file holds it: its request line, its member's kind, its wire's digest, and its role. */
interface FileRoute {
	readonly line: string
	readonly kind: ServedFile["roles"][number]["members"][number]["kind"]
	readonly digest: string
	readonly readsToken: boolean
}

/** The routes a served file's members give, the oracle: one per member of each of its roles. */
export const fileRoutes = (file: ServedFile): ReadonlyArray<FileRoute> =>
	Arr.flatMap(file.roles, (role) =>
		Arr.map(role.members, (member) => ({
			line: `POST /${file.login}/${role.name}/${member.name}`,
			kind: member.kind,
			digest: member.wire.digest,
			readsToken: tokenReadingOf(role.contexts).kind === "token"
		}))
	)

/** How a probe of a served route names its member's wire, and how it authorizes. */
type Wire = "named" | "absent" | "other"

type Authorization = "bearer" | "none" | "basic"

/**
 * One request a case sends: a call of a served route, or a drawn request line no header names a wire for. Its route is
 * the place of one of the case's routes, which its space draws as a pick (test/support/pick.ts) before the case knows
 * them.
 */
type Probe =
	| {
			readonly kind: "route"
			readonly route: number
			readonly wire: Wire
			readonly authorization: Authorization
	  }
	| {
			readonly kind: "line"
			readonly method: string
			readonly target: Mutation
			readonly route: number
	  }

/** How a drawn request line's target differs from a route's. */
type Mutation =
	| { readonly kind: "same" }
	| { readonly kind: "query" }
	| { readonly kind: "trailing" }
	| { readonly kind: "renamed"; readonly segment: number; readonly name: string }
	| { readonly kind: "added"; readonly name: string }
	| { readonly kind: "dropped"; readonly segment: number }

/** A declared name's characters: ASCII letters, digits and underscores. */
const nameGen: Gen<string> = string(
	characterOf(["a", "b", "x", "_", "1", "p", "r", "o", "l", "e"]),
	{ min: 1, max: 6 }
)

/** A mutation of a target's path: a trailing slash, or a segment renamed, added or dropped. */
const pathMutationGen: Gen<Mutation> = (source) => {
	const kind = source.draw(element(["trailing", "renamed", "added", "dropped"] as const))
	switch (kind) {
		case "trailing":
			return { kind }
		case "renamed":
			return { kind, segment: source.draw(int(0, 2)), name: source.draw(nameGen) }
		case "added":
			return { kind, name: source.draw(nameGen) }
		case "dropped":
			return { kind, segment: source.draw(int(0, 2)) }
	}
}

/** Any mutation of a target: none, a query, or one of its path. */
const mutationGen: Gen<Mutation> = oneOf<Mutation>([
	constant({ kind: "same" }),
	constant({ kind: "query" }),
	pathMutationGen
])

/** The methods no route answers. */
const otherMethodGen: Gen<string> = element(["GET", "PUT", "DELETE", "PATCH", "OPTIONS"] as const)

/** A drawn request line: route `route`'s, under a method drawn by `method` and its target mutated as `target` draws. */
const lineGen =
	(route: number, method: Gen<string>, target: Gen<Mutation>): Gen<Probe> =>
	(source) => ({
		kind: "line",
		route,
		method: source.draw(method),
		target: source.draw(target)
	})

/**
 * One probe of a login, its route's pick drawn first: half of them a call of the route, and the rest a request line,
 * each kind of line constructed: the route's under a method no route answers, any target; its own target with a query;
 * its path mutated; and its own line, sent as a drawn line is, with no header naming its wire.
 */
const probeGen: Gen<Probe> = (source) => {
	const route = source.draw(pickGen)
	return source.draw(
		weighted<Probe>([
			[
				4,
				(s) => ({
					kind: "route",
					route,
					wire: s.draw(element(["named", "absent", "other"] as const)),
					authorization: s.draw(element(["bearer", "none", "basic"] as const))
				})
			],
			[1, lineGen(route, otherMethodGen, mutationGen)],
			[1, lineGen(route, constant("POST"), constant<Mutation>({ kind: "query" }))],
			[1, lineGen(route, constant("POST"), pathMutationGen)],
			[1, lineGen(route, constant("POST"), constant<Mutation>({ kind: "same" }))]
		])
	)
}

/** Between one and eight probes of a login, each route a pick. */
const probesGen: Gen<ReadonlyArray<Probe>> = (source) =>
	upTo(source.draw(int(1, 8)), () => source.draw(probeGen))

/** The requirement a drawn probe seldom meets, which a case whose turn aims at it is built to meet (see the header). */
export const noBearer: Feature = "a route called with no bearer token"

export const pagedRoute: Feature = "a paged member's route"

export const noJson: Feature = "a route whose body is no JSON"

export const tokenlessBearer: Feature = "a route of a tokenless role called with a bearer token"

/**
 * How a case draws its login and its probes: as drawn; aimed at a call with no bearer token; aimed at a paged member,
 * its case's every read ordered (generate.ts orderedCaseSketchGen) and its login's first role reading each paged
 * (served-login.ts pagedLoginGen); aimed at a call whose body is no JSON (see the header); or aimed at a call with a
 * bearer token of a route whose role reads no token's context.
 */
type Probing = "drawn" | "no bearer" | "paged" | "no JSON" | "tokenless bearer"

/**
 * A case: its schema, extended by its law level, how it draws its login and its probes, its login's roles, its probes
 * as planned before its login is compiled, and its handler's heartbeat.
 */
type RouteCase = Readonly<{
	schema: DrawnSchema
	level: LawLevel
	probing: Probing
	shapes: Arr.NonEmptyReadonlyArray<RoleShape>
	planned: PlannedProbes
	heartbeatMs: number
}>

/** The login of a case under each probing but paged's: a context-reading role's, a tokenless role's, or as drawn. */
const loginsOf = {
	drawn: loginGen,
	"no bearer": liveLoginGen,
	"no JSON": tokenlessLoginGen,
	"tokenless bearer": tokenlessLoginGen
} as const satisfies Readonly<Record<Exclude<Probing, "paged">, typeof loginGen>>

/**
 * A case whose schema, login and probes are drawn as `probing` says: its schema's sketch, its law level, the case the
 * sketch resolves to, its login's roles, its planned probes and its heartbeat, in that order.
 */
export const routeCaseGen =
	(probing: Probing): Gen<RouteCase> =>
	(source) => {
		const sketch = source.draw(probing === "paged" ? orderedCaseSketchGen : caseSketchGen)
		const level = source.draw(lawLevelGen)
		const schema = drawnSchema(source.draw(resolveCase(sketch)), level)
		const shapes =
			probing === "paged"
				? source.draw(pagedLoginGen(schema))
				: Arr.map(source.draw(loginsOf[probing](schema)), unpaged)
		return {
			schema,
			level,
			probing,
			shapes,
			planned: source.draw(probingProbesGen(probing)),
			heartbeatMs: source.draw(heartbeatGen)
		}
	}

/**
 * A case's probes as its space draws them, before its login is compiled: its drawn ones, each route a pick, and for a
 * case aimed at a situation, the pick of the route its aimed call makes.
 */
type PlannedProbes = Readonly<{ drawn: ReadonlyArray<Probe>; aimed: Option.Option<number> }>

/** The planned probes of a case under its probing: drawn, or drawn and then its aim's pick. */
const probingProbesGen =
	(probing: Probing): Gen<PlannedProbes> =>
	(source) => {
		const drawn = source.draw(probesGen)
		return {
			drawn,
			aimed: probing === "drawn" ? Option.none() : Option.some(source.draw(pickGen))
		}
	}

/**
 * The routes a case aimed under `probing` makes its aimed call of: a route whose role reads a context, for a call with
 * no bearer token; a paged member's route; and any route, for a call whose body is no JSON (see the header).
 */
const aimedOf = (probing: Exclude<Probing, "drawn">, route: FileRoute): boolean => {
	switch (probing) {
		case "no bearer":
			return route.readsToken
		case "paged":
			return route.kind === "paged"
		case "no JSON":
		case "tokenless bearer":
			return !route.readsToken
	}
}

/**
 * How an aimed call under `probing` of `route` authorizes: with no Authorization header for a call with no bearer
 * token, with a bearer token for one of a tokenless role, else as its role takes a token, a bearer token exactly where
 * it reads one.
 */
const aimedAuthorization = (
	probing: Exclude<Probing, "drawn">,
	route: FileRoute
): Authorization => {
	switch (probing) {
		case "no bearer":
			return "none"
		case "tokenless bearer":
			return "bearer"
		case "no JSON":
			return "none"
		case "paged":
			return route.readsToken ? "bearer" : "none"
	}
}

/**
 * The probes of a login of `routes` routes under its case's probing, each pick resolved among them: its drawn ones,
 * then, for a case aimed at a situation, a call naming its wire, authorized as its aim says, of a route its pick
 * chooses among those the aim holds of, where the login serves one.
 */
export const probesOf = (
	probing: Probing,
	planned: PlannedProbes,
	routes: Arr.NonEmptyReadonlyArray<FileRoute>
): ReadonlyArray<Probe> => {
	const drawn = Arr.map(planned.drawn, (probe): Probe => ({
		...probe,
		route: pickIndex(probe.route, routes.length)
	}))
	if (probing === "drawn" || Option.isNone(planned.aimed)) {
		return drawn
	}
	const pick = planned.aimed.value
	return Arr.match(
		Arr.flatMap(routes, (r, place) => (aimedOf(probing, r) ? [place] : [])),
		{
			onEmpty: () => drawn,
			onNonEmpty: (places): ReadonlyArray<Probe> => {
				const place = pickFrom(places, pick)
				return [
					...drawn,
					{
						kind: "route",
						route: place,
						wire: "named",
						authorization: aimedAuthorization(probing, Arr.getUnsafe(routes, place))
					}
				]
			}
		}
	)
}

/** What every route's request line starts with: its method and the space after it. */
const routeMethod = "POST "

/** The target of `line`, mutated. */
const mutated = (line: string, mutation: Mutation): string => {
	const target = Str.slice(routeMethod.length)(line)
	const segments = Str.split("/")(Str.slice(1)(target))
	switch (mutation.kind) {
		case "same":
			return target
		case "query":
			return `${target}?q=1`
		case "trailing":
			return `${target}/`
		case "renamed":
			return `/${Arr.join(
				Arr.map(segments, (segment, place) =>
					place === mutation.segment ? mutation.name : segment
				),
				"/"
			)}`
		case "added":
			return `${target}/${mutation.name}`
		case "dropped":
			return `/${Arr.join(Arr.remove(segments, mutation.segment), "/")}`
	}
}

/** The origin every probe's URL is read against: a name no host holds (RFC 2606). */
const origin = "http://grizzle.invalid"

/**
 * A probe as a Request; the error kind the oracle expects its answer to carry; whether the oracle expects the handler
 * to read its body, which it does only once the call's token is verified, so only a call refused for its body reads
 * one; and whether the handler read it, where the probe can tell (a route's call), else false.
 */
interface ProbeRequest {
	readonly request: Request
	readonly expected: CallErrorKind
	readonly bodyRead: boolean
	readonly read: () => boolean
}

/** A probe as a Request, and what the oracle expects of its answer (ProbeRequest), noting what it exercises. */
export const probeRequest = (
	routes: ReadonlyArray<FileRoute>,
	lines: ReadonlySet<string>,
	probe: Probe,
	note: (feature: Feature) => void
): ProbeRequest => {
	const route = defined(routes[probe.route], "the probe's route")
	if (probe.kind === "line") {
		const target = mutated(route.line, probe.target)
		const line = `${probe.method} ${target}`
		note(
			lines.has(line)
				? "a drawn line a member names"
				: probe.method !== "POST"
					? "a line of another method"
					: probe.target.kind === "query"
						? "a line with a query"
						: "a line naming no member"
		)
		return {
			request: new Request(`${origin}${target}`, {
				method: probe.method,
				...(probe.method === "GET" ? {} : { body: "{" })
			}),
			expected: lines.has(line) ? "input" : "route",
			bodyRead: false,
			read: () => false
		}
	}
	note(route.readsToken ? "a route of a role reading a context" : "a route of a role reading none")
	if (route.kind === "paged") {
		note("a paged member's route")
	}
	if (route.kind === "change") {
		note("a change member's route")
	}
	const headers = new Headers()
	if (probe.wire !== "absent") {
		headers.set("grizzle-wire", probe.wire === "named" ? route.digest : `${route.digest}0`)
	}
	if (probe.authorization !== "none") {
		headers.set("authorization", probe.authorization === "bearer" ? "Bearer e30" : "Basic e30=")
	}
	const expected = ((): CallErrorKind | "body" => {
		if (probe.wire === "absent") {
			note("a route named with no wire digest")
			return "input"
		}
		if (probe.wire === "other") {
			note("a route named with another wire digest")
			return "stale"
		}
		if (probe.authorization === "basic") {
			note("a route called with a refused Authorization header")
			return "tokenRefused"
		}
		if (probe.authorization === "none" && route.readsToken) {
			note("a route called with no bearer token")
			return "tokenRefused"
		}
		if (probe.authorization === "bearer" && !route.readsToken) {
			note("a route of a tokenless role called with a bearer token")
			return "tokenRefused"
		}
		if (probe.authorization === "bearer") {
			note("a route whose bearer token's claims its role refuses")
			return "tokenRefused"
		}
		note("a route whose body is no JSON")
		return "body"
	})()
	const body = watchedBody()
	return {
		request: new Request(`${origin}${Str.slice(routeMethod.length)(route.line)}`, {
			method: "POST",
			headers,
			body: body.stream,
			duplex: "half"
		}),
		expected: expected === "body" ? "input" : expected,
		bodyRead: expected === "body",
		read: body.read
	}
}

/**
 * A probe's body, `{`, no JSON, as a stream that notes whether the handler read it: its high-water mark 0, so nothing
 * of it is read before the handler pulls.
 */
const watchedBody = (): {
	readonly stream: ReadableStream<Uint8Array>
	readonly read: () => boolean
} => {
	let pulled = false
	return {
		stream: new ReadableStream<Uint8Array>(
			{
				pull: (controller) => {
					pulled = true
					controller.enqueue(new TextEncoder().encode("{"))
					controller.close()
				}
			},
			{ highWaterMark: 0 }
		),
		read: () => pulled
	}
}

/** That an answer is the stream of one `error` of kind `expected`, then `end`, as every refused call answers. */
export const refusedAs = (
	response: Response,
	read: StreamRead,
	expected: CallErrorKind,
	printed: () => string
): void => {
	assert.equal(response.status, 200, `every answer is 200\n${printed()}`)
	assert.deepEqual(
		[
			response.headers.get("content-type"),
			response.headers.get("cache-control"),
			response.headers.get("x-accel-buffering")
		],
		["text/event-stream", "no-cache", "no"],
		`every answer is an unbuffered event stream\n${printed()}`
	)
	assertThat(
		read.fields,
		setOf(["data", "event"]),
		`no event carries an id or a retry\n${printed()}`
	)
	assert.deepEqual(
		Arr.map(read.events, (e) => e.event),
		["error", "end"],
		`a refused call is its error, then its end\n${printed()}`
	)
	const [error, end] = read.events
	const data: unknown = trustedJson<unknown>(defined(error, "the error event").data)
	const carried = isRecord(data) && isRecord(data["error"]) ? data["error"] : {}
	assert.deepEqual(
		[carried["_tag"], carried["retry"]],
		[expected, callErrors[expected].retry],
		`the error is ${expected}, with its tag's retry\n${printed()}`
	)
	assert.equal(defined(end, "the end event").data, "{}", `end carries {}\n${printed()}`)
}

/** Every probe's answer, read whole: a refused call's stream ends. */
export const answered = (handler: HttpHandler, request: Request) =>
	Effect.gen(function* () {
		const response = yield* Effect.promise(() => handler(request))
		const body: ReadableStream<Uint8Array> | null = response.body
		if (body === null) {
			return assert.fail("every answer has a body")
		}
		return { response, read: yield* readStream(body, () => false) }
	})

/**
 * The heartbeat's interval a case's handler is built with: a Node timer's delay, from the least to the longest, its
 * range's ends or one between. A heartbeat is a comment line, so no answer's events depend on it.
 */
export const heartbeatGen: Gen<number> = oneOf<number>([
	constant(gRuntime.timerMinMs),
	constant(gRuntime.timerMaxMs),
	int(gRuntime.timerMinMs, gRuntime.timerMaxMs)
])
