import { Array as Arr, Data, Deferred, Effect, Exit, Option, Result, Stream } from "effect"
import { faultAt, timerDelay, timerRule } from "#adapter/connection/config.ts"
import { transactionDbClock } from "#adapter/db/context.ts"
import { memberCalls, type ServedCalls } from "#adapter/db/handles.ts"
import { roleToken, servedContext } from "#adapter/db/served.ts"
import { Deadline, isSla, type Sla } from "#adapter/deadline.ts"
import { readHost, toResult } from "#adapter/engine.ts"
import { OpenError } from "#adapter/errors/execution.ts"
import {
	AttestationRefused,
	type RoleOutsideLayers,
	type SettingFault,
	settingFaultText
} from "#adapter/errors/failures.ts"
import { doorRefusal, inputUnparsed, openCallError } from "#adapter/live/call-error.ts"
import {
	type HeldRole,
	heldRole,
	readServedLogin,
	type SessionsLookup
} from "#adapter/pool/served.ts"
import type { LoadedMember, LoadedRole } from "#adapter/served/load.ts"
import type { ServedLoginRead } from "#adapter/served/served.ts"
import { ownServices } from "#adapter/services.ts"
import type { DbLayerOf, ServedLogin } from "#adapter/types/layer.ts"
import type { FailureOf } from "#compiler/live/index.ts"
import type { AnyLogin, AttestedFactsOf, ReadsAttested, RolesOf } from "#compiler/plan/common.ts"
import {
	encodeRouteError,
	eventFrame,
	type HttpRoute,
	parseInput,
	readCaller,
	type SlotEncoders,
	slotEncoders,
	type WireFault
} from "#compiler/plan/runtime.ts"
import { refusedFrames } from "#http/events.ts"
import { authorizationCredential, bodyJson, requestLine, wireNamed } from "#http/request.ts"
import { type RouteOf, routeLine, routeTable } from "#http/routes.ts"
import { type SseEvent, sseHeaders, sseStream } from "#http/sse.ts"

/**
 * A fetch-style handler: a request in, its response out. Deno.serve, Bun.serve and a Worker's fetch take one as it is,
 * and nodeListener mounts one on node:http's or node:http2's server.
 */
export type HttpHandler = (request: Request) => Promise<Response>

/**
 * What the server attests of a request, for the contexts its served roles declare as attested (context.attested(...)): under
 * each one's name its one fact, or none, read from the request as the server's own deployment trusts it (an edge's
 * header of the address a request reached it from), never from its token or its body, which the client states.
 */
export type Attest<Ls extends ReadonlyArray<AnyLogin>> = (
	request: Request
) => AttestedFactsOf<RolesOf<Ls[number]>>

/**
 * A handler's config that attests nothing, as no served role reads an attested context: the served logins whose roles'
 * members it serves, each a served login, whose DbLayer the handler's Effect requires; the interval of the heartbeat
 * every answer carries, in milliseconds, an integer from 1 to 2,147,483,647: the caller's, since grizzle states no
 * interval of its own; and `sla`, the bound of each request's call and of each read a live read's watch runs
 * (adapter/deadline.ts), the caller's, parsed by Sla.parse, since grizzle states no bound of its own. It holds no
 * `attest`, so a config that gives one is no UnattestedConfig.
 */
export interface UnattestedConfig<Ls extends ReadonlyArray<AnyLogin>> {
	readonly logins: { readonly [K in keyof Ls]: ServedLogin<Ls[K], "transaction"> }
	readonly heartbeatMs: number
	readonly sla: Sla
}

/** A handler's config that attests its requests: an UnattestedConfig's, and `attest`, the facts the server attests of each (Attest). */
export interface AttestingConfig<Ls extends ReadonlyArray<AnyLogin>> extends UnattestedConfig<Ls> {
	readonly attest: Attest<Ls>
}

/**
 * httpHandler's config, one of two variants: one that attests each request (AttestingConfig), exactly when a served
 * role declares an attested context, or one that attests nothing (UnattestedConfig), exactly when none does; where the
 * logins' types do not say, either.
 */
export type HttpConfig<Ls extends ReadonlyArray<AnyLogin>> =
	unknown extends ReadsAttested<RolesOf<Ls[number]>>
		? AttestingConfig<Ls> | UnattestedConfig<Ls>
		: ReadsAttested<RolesOf<Ls[number]>> extends true
			? AttestingConfig<Ls>
			: UnattestedConfig<Ls>

/** A setting of httpHandler's config no handler can use, `fault` the setting and the rule it breaks (SettingFault). */
export class HttpSettingRefused extends Data.TaggedError("HttpSettingRefused")<{
	readonly fault: SettingFault
}> {
	override get message(): string {
		return settingFaultText(this.fault)
	}
}

/** Two of httpHandler's logins give one route, `route`, which they share a name for. */
export class RouteServedTwice extends Data.TaggedError("RouteServedTwice")<{
	readonly route: HttpRoute
}> {
	override get message(): string {
		return `two logins serve the route ${routeLine(this.route)}: serve each login of one name once`
	}
}

/**
 * Why httpHandler refused its config, when it was built: a setting no handler can use (a value that is no served login,
 * a heartbeat outside its range, a key it does not know), a role of a login whose layer the context does not hold
 * (RoleOutsideLayers), or two logins of one name, which give one route twice.
 */
export type HttpConfigReason = HttpSettingRefused | RoleOutsideLayers | RouteServedTwice

/** httpHandler's config, refused when the handler is built, for its `reason` (HttpConfigReason). */
export class HttpConfigRefused extends Data.TaggedError("HttpConfigRefused")<{
	readonly reason: HttpConfigReason
}> {
	override get message(): string {
		return this.reason.message
	}
}

/** The block a handler's settings sit in, as a refusal names their paths. */
const httpConfig = ["HttpConfig"] as const

/** The settings of a handler's config. */
const httpSettings: ReadonlyArray<string> = ["logins", "heartbeatMs", "sla", "attest"]

/** The settings a handler's config reads off its typed value, leaving them unread on the copy: its logins and attest. */
const typedSettings: ReadonlySet<string> = new Set(["logins", "attest"])

const refusedSetting = (fault: SettingFault): HttpConfigRefused =>
	new HttpConfigRefused({ reason: new HttpSettingRefused({ fault }) })

/**
 * What a handler's config attests of its requests: nothing, where it gives no attest; or the attest it gives, called
 * on each request for a role that declares an attested context.
 */
type ConfigAttesting =
	| { readonly kind: "unattested" }
	| { readonly kind: "attests"; readonly attest: (request: Request) => unknown }

/**
 * A handler's config read: its logins, each as a config reads a served login, its heartbeat's interval, and what it
 * attests of its requests (ConfigAttesting).
 */
interface ReadConfig {
	readonly logins: Arr.NonEmptyReadonlyArray<ServedLoginRead>
	readonly heartbeatMs: number
	readonly sla: Sla
	readonly attesting: ConfigAttesting
}

/**
 * A handler's config, read once at the boundary as a DbConfig is (core/host.ts readCaller): an object holding only its
 * settings, its logins a nonempty list of served logins, each read as DbLayer.make reads its login (pool/served.ts
 * readServedLogin), and its heartbeat a timer's delay. A JavaScript caller may pass any value, and every refusal names
 * the setting it refuses.
 */
const readConfig = <Ls extends ReadonlyArray<AnyLogin>>(
	config: HttpConfig<Ls>
): Result.Result<ReadConfig, SettingFault> =>
	readHost(faultAt(httpConfig, "logins", { kind: "data" }), () => {
		const passed: unknown = config
		if (typeof passed !== "object" || passed === null) {
			return Result.fail(faultAt(httpConfig, "logins", { kind: "object", settings: httpSettings }))
		}
		const read = readCaller(passed, typedSettings)
		if (!read.ok) {
			return Result.fail(faultAt(httpConfig, "logins", { kind: "data" }))
		}
		const unknown = Arr.findFirst(read.value.keys, (key) => !httpSettings.includes(key))
		if (Option.isSome(unknown)) {
			return Result.fail(
				faultAt(httpConfig, unknown.value, { kind: "known", settings: httpSettings })
			)
		}
		const heartbeatMs = read.value.data["heartbeatMs"]
		if (typeof heartbeatMs !== "number" || !timerDelay(heartbeatMs)) {
			return Result.fail(faultAt(httpConfig, "heartbeatMs", timerRule))
		}
		const sla = read.value.data["sla"]
		if (!isSla(sla)) {
			return Result.fail(faultAt(httpConfig, "sla", { kind: "sla" }))
		}
		const attest: unknown = "attest" in config ? config.attest : undefined
		if (attest !== undefined && typeof attest !== "function") {
			return Result.fail(faultAt(httpConfig, "attest", { kind: "function" }))
		}
		const attesting: ConfigAttesting =
			attest === undefined
				? { kind: "unattested" }
				: {
						kind: "attests",
						attest: (request: Request): unknown => Reflect.apply(attest, undefined, [request])
					}
		const typed: ReadonlyArray<ServedLogin<Ls[number], "transaction">> = config.logins
		const given: unknown = typed
		const loginRefused = faultAt(httpConfig, "logins", { kind: "servedLogin" })
		if (!Arr.isArray(given)) {
			return Result.fail(loginRefused)
		}
		const logins: Array<ServedLoginRead> = []
		for (const login of typed) {
			const served = readServedLogin(login, loginRefused)
			if (Result.isFailure(served)) {
				return Result.fail(served.failure)
			}
			logins.push(served.success)
		}
		return Arr.isReadonlyArrayNonEmpty(logins)
			? Result.succeed({ logins, heartbeatMs, sla, attesting })
			: Result.fail(loginRefused)
	})

/** A member the handler serves: its name, as its layer loaded it, and the encoders of its events' slots. */
interface ServedMember {
	readonly name: string
	readonly loaded: LoadedMember
	readonly slots: SlotEncoders
}

/**
 * What the handler attests of a request for a Db of one role, fixed when it is built: nothing, for a role that declares
 * no attested context; or the config's attest, the role's own attested contexts, and the attested contexts of every
 * role the handler serves (`names`), which an attest's answer names alone.
 */
type RoleAttesting =
	| { readonly kind: "none" }
	| {
			readonly kind: "attested"
			readonly attest: (request: Request) => unknown
			readonly own: Arr.NonEmptyReadonlyArray<string>
			readonly names: ReadonlySet<string>
	  }

/**
 * A role the handler serves: its name and members, as its login's layer loaded them, beside its layer, which holds how
 * its Db takes a token (pool/served.ts RoleToken), and what the handler attests of a request for it (RoleAttesting),
 * fixed when the handler is built.
 */
interface ServedRole {
	readonly name: string
	readonly members: ReadonlyArray<ServedMember>
	readonly held: HeldRole
	readonly attesting: RoleAttesting
}

/** A role as its login's layer loaded it, before the handler fixes what it attests for it (ServedRole). */
type LoadedServedRole = Omit<ServedRole, "attesting">

/** A route as the handler serves it: its role, held by its login's layer, and its member, loaded. */
type ServedRoute = RouteOf<ServedRole>

/**
 * The roles of a login as its layer among the layers `lookup` reads loaded them, by the names its served file gives them, each
 * member with its slots' encoders built from its wire: a role of a login whose layer the context does not hold is
 * refused as RoleOutsideLayers.
 */
const servedRoles = (
	lookup: SessionsLookup,
	login: ServedLoginRead
): Result.Result<ReadonlyArray<LoadedServedRole>, HttpConfigRefused> =>
	Result.mapError(
		Result.all(
			Arr.map(login.file.roles, (role) =>
				Result.map(
					heldRole(lookup, {
						base: login.base,
						login: login.name,
						role: role.name,
						clock: login.clock
					}),
					(held): LoadedServedRole => ({
						name: held.role.name,
						members: Arr.map(held.role.members, (loaded) => ({
							name: loaded.name,
							loaded,
							slots: slotEncoders(loaded.wire.member, held.role.wire.witness)
						})),
						held
					})
				)
			)
		),
		(reason) => new HttpConfigRefused({ reason })
	)

/** No key of an attest's answer is left unread: every own property is copied. */
const noTypedKeys: ReadonlySet<string> = new Set()

/**
 * The facts the server attests of `request` for a Db of a role (claims.ts attestedFacts), by what the handler attests
 * for it (RoleAttesting): the empty record where the role declares no attested context; else the members of what the config's
 * attest returns for the request that name the role's own attested contexts. Its answer is read once as data
 * (core/host.ts readCaller): no record, or a member naming no attested context of any role the handler serves
 * (`names`), is AttestationRefused, so a name no served role reads is never dropped unseen; a member of another role's
 * context is that role's, which this Db never reads.
 */
const openingAttested = (
	attesting: RoleAttesting,
	request: Request
): Result.Result<Readonly<Record<string, unknown>>, OpenError> => {
	if (attesting.kind === "none") {
		return Result.succeed({})
	}
	const own: ReadonlySet<string> = new Set(attesting.own)
	const refused = (context: string, fault: AttestationRefused["fault"]): OpenError =>
		new OpenError({ reason: new AttestationRefused({ context, fault }) })
	const answerRefused = refused(Arr.headNonEmpty(attesting.own), { kind: "notAnObject" })
	return readHost(answerRefused, () => {
		const answer = attesting.attest(request)
		if (typeof answer !== "object" || answer === null || Arr.isArray(answer)) {
			return Result.fail(answerRefused)
		}
		const read = readCaller(answer, noTypedKeys)
		if (!read.ok) {
			return Result.fail(answerRefused)
		}
		const facts: Record<string, unknown> = {}
		for (const name of read.value.keys) {
			if (!attesting.names.has(name)) {
				return Result.fail(refused(name, { kind: "undeclared" }))
			}
			if (own.has(name)) {
				facts[name] = read.value.data[name]
			}
		}
		return Result.succeed(facts)
	})
}

/**
 * A member's events as their frames, by the member's shape: a live read's, its watch, each read it runs bound by `sla`
 * from its start; an answered one's, at its call's instant alone, its answer, which ends after its ready and never
 * watches, so it holds no live source; or a write's, each of the two bound by `sla` from the call's start
 * (adapter/deadline.ts); each event framed as its shape's by its descriptor's payload (live/codec.ts eventFrame), its
 * slots encoded by the member's wire.
 */
const framed = (
	calls: ServedCalls,
	slots: SlotEncoders,
	input: unknown,
	sla: Sla
): Stream.Stream<SseEvent> => {
	switch (calls.shape) {
		case "list":
			return calls.watch(input).pipe(Deadline.perRead(sla), Stream.map(eventFrame("list", slots)))
		case "answeredList":
			return calls
				.answer(input)
				.pipe(Deadline.provideStream(sla), Stream.map(eventFrame("answeredList", slots)))
		case "write":
			return calls
				.watch(input)
				.pipe(Deadline.provideStream(sla), Stream.map(eventFrame("write", slots)))
	}
}

/** The refusal of a body its member's wire does not parse: the fault, at its path in the body. */
const inputRefused = (fault: WireFault): FailureOf<"door"> =>
	inputUnparsed(
		fault,
		`the body does not parse as the program's input: ${fault.kind} at ${Arr.join(
			Arr.map(fault.at, (step) => `${step}`),
			"."
		)}`
	)

/**
 * One call of `route`: the wire the request names held to its member's (request.ts wireNamed), the request's token, the
 * Db of the route's role opened with the token (db/served.ts servedContext, as Db.open opens one: the token verified
 * and its claims read), then its body's JSON, which only an opened Db's context reads (request.ts bodyJson), so a
 * request whose token is refused is answered before a byte of its body is read; the body parsed as the member's input
 * by its wire, then the member's watch (db/handles.ts memberCalls), framed, whose stream ends with its own terminal
 * event. A refusal before the watch is the call's CallError.
 */
const routeCall = (
	route: ServedRoute,
	request: Request,
	sla: Sla
): Effect.Effect<Stream.Stream<SseEvent>, FailureOf<"door" | "open">> =>
	Effect.gen(function* () {
		yield* Effect.fromResult(wireNamed(request, route.member.loaded.wire.digest))
		const given = yield* Effect.fromResult(authorizationCredential(request))
		const token = yield* roleToken(route.role.held, given).pipe(
			Result.mapError(openCallError),
			Effect.fromResult
		)
		const attested = yield* openingAttested(route.role.attesting, request).pipe(
			Effect.fromResult,
			Effect.mapError(openCallError)
		)
		const opened = yield* Effect.mapError(
			servedContext(route.role.held, { token, attested }, transactionDbClock),
			openCallError
		)
		const { ctx, json } = yield* bodyJson(opened, request)
		const member = route.member
		const input = yield* toResult(parseInput(member.loaded.wire.member.input, json)).pipe(
			Result.mapError(inputRefused),
			Effect.fromResult
		)
		return framed(memberCalls(ctx, member.loaded), member.slots, input, sla)
	})

/**
 * One request's answer (httpAnswers): its response, and how far the handler has come between its member's call and the
 * response's body, as values. `written` counts the frames written to the body so far, each counted as it joins the
 * body's stream, before the heartbeat is merged in and whatever the client has read. `pending(taken)` resolves once the
 * handler has taken at least `taken` events from its member's call and its read of the next one is pending, or once the
 * call has ended, when no read of it is pending again. One fiber takes each event and writes its frame, and it asks the
 * call for more only once it has written the frame of every event it took, so at that ask `written` counts them all: a
 * handler that held its call's events back from the body would ask with fewer written. A request that no route serves,
 * or that is refused before its member runs, takes no event from a call: its frames are the refusal's.
 */
export interface HttpAnswer {
	readonly response: Response
	readonly written: Effect.Effect<number>
	readonly pending: (taken: number) => Effect.Effect<void>
}

/**
 * Where the handler's read of its member's call stands: not asked yet; asked for the event after the `taken` it had
 * taken at its latest ask; ended, the call's stream done or the answer stopped; or refused, the request answered by its
 * refusal before any member ran, so no call is read at all.
 */
type CallRead =
	| { readonly kind: "unasked" }
	| { readonly kind: "asked"; readonly taken: number }
	| { readonly kind: "ended" }
	| { readonly kind: "refused" }

/** Whether `read` has come as far as `pending(taken)` waits for (HttpAnswer). */
const readReached = (read: CallRead, taken: number): boolean => {
	switch (read.kind) {
		case "unasked":
			return false
		case "asked":
			return read.taken >= taken
		case "ended":
		case "refused":
			return true
	}
}

/** An answer's progress as its handler records it (HttpAnswer), with the stages that count it. */
interface AnswerProgress extends Pick<HttpAnswer, "written" | "pending"> {
	/** The member's call's events: each counted as the handler takes it, and each ask for more noted as it is made. */
	readonly reading: (events: Stream.Stream<SseEvent>) => Stream.Stream<SseEvent>
	/** A refusal's frames, before any member ran: the answer noted refused as they are asked for, no call read. */
	readonly refusing: (frames: ReadonlyArray<SseEvent>) => Stream.Stream<SseEvent>
	/** The answer's frames, each counted as it joins the body. */
	readonly writing: (frames: Stream.Stream<SseEvent>) => Stream.Stream<SseEvent>
}

/**
 * A fresh answer's progress: no event taken, no frame written, its call not asked yet. `moved` is completed, and
 * replaced, at each step of the call's read.
 */
const answerProgress = (): AnswerProgress => {
	let taken = 0
	let written = 0
	let read: CallRead = { kind: "unasked" }
	let moved = Deferred.makeUnsafe<void>()
	const step = (next: CallRead): void => {
		read = next
		const done = moved
		moved = Deferred.makeUnsafe<void>()
		Deferred.doneUnsafe(done, Effect.void)
	}
	const pending = (count: number): Effect.Effect<void> =>
		Effect.suspend(() => {
			const next = moved
			return readReached(read, count)
				? Effect.void
				: next.pipe(Deferred.await, Effect.andThen(pending(count)))
		})
	return {
		reading: (events) =>
			Stream.transformPull(events, (pull) =>
				Effect.succeed(
					Effect.suspend(() => {
						step({ kind: "asked", taken })
						return Effect.onExit(pull, (exit) =>
							Effect.sync(() =>
								Exit.match(exit, {
									onSuccess: (chunk) => {
										taken += chunk.length
									},
									onFailure: () => step({ kind: "ended" })
								})
							)
						)
					})
				)
			),
		refusing: (frames) =>
			Stream.unwrap(
				Effect.sync(() => {
					step({ kind: "refused" })
					return Stream.fromIterable(frames)
				})
			),
		writing: (frames) =>
			Stream.mapArray(frames, (chunk) => {
				written += chunk.length
				return chunk
			}),
		written: Effect.sync(() => written),
		pending
	}
}

/**
 * The events answering `request`: the call of the route its request line names (routeCall), its events read through the
 * answer's progress (AnswerProgress reading), or, for a line no route serves and a call refused before its member ran,
 * its refusal, through the progress too (AnswerProgress refusing). Every refusal is the call's error, then its end, so
 * the stream never fails.
 */
const answerEvents = (
	table: ReadonlyMap<string, ServedRoute>,
	request: Request,
	progress: AnswerProgress,
	sla: Sla
): Stream.Stream<SseEvent> => {
	const line = requestLine(request)
	return Option.match(Option.fromNullishOr(table.get(line)), {
		onNone: () =>
			progress.refusing(
				refusedFrames(
					(error) => encodeRouteError(error),
					doorRefusal("RouteUnserved", `no served program answers ${line}`)
				)
			),
		onSome: (route) =>
			routeCall(route, request, sla).pipe(
				Effect.map(progress.reading),
				Effect.match({
					onFailure: (error) => progress.refusing(refusedFrames(route.member.slots.error, error)),
					onSuccess: (events) => events
				}),
				Stream.unwrap
			)
	})
}

/** The names of the contexts a role declares as attested by its server. */
const attestedOf = (role: LoadedRole): ReadonlyArray<string> =>
	Arr.flatMap(role.contexts, (context) =>
		context.source.kind === "attested" ? [context.name] : []
	)

/**
 * Each served role with what the handler attests of a request for it (RoleAttesting), fixed once, when the handler is
 * built: the config's attest beside the role's own
 * attested contexts and every served role's. A config that gives no attest beside a served role declaring an attested
 * context is refused, naming the role; one that gives an attest no served role reads is refused too.
 */
const openingOf = (
	read: ReadConfig,
	logins: ReadonlyArray<{ readonly login: string; readonly roles: ReadonlyArray<LoadedServedRole> }>
): Result.Result<
	ReadonlyArray<{ readonly login: string; readonly roles: ReadonlyArray<ServedRole> }>,
	HttpConfigRefused
> => {
	const names: ReadonlySet<string> = new Set(
		Arr.flatMap(logins, ({ roles }) => Arr.flatMap(roles, (role) => attestedOf(role.held.role)))
	)
	if (names.size === 0 && read.attesting.kind === "attests") {
		return Result.fail(refusedSetting(faultAt(httpConfig, "attest", { kind: "unattested" })))
	}
	return Result.all(
		Arr.map(logins, ({ login, roles }) =>
			Result.map(
				Result.all(
					Arr.map(roles, (role): Result.Result<ServedRole, HttpConfigRefused> => {
						const own = attestedOf(role.held.role)
						if (!Arr.isReadonlyArrayNonEmpty(own)) {
							return Result.succeed({ ...role, attesting: { kind: "none" } })
						}
						switch (read.attesting.kind) {
							case "unattested":
								return Result.fail(
									refusedSetting(
										faultAt(httpConfig, "attest", { kind: "attester", role: role.name, login })
									)
								)
							case "attests":
								return Result.succeed({
									...role,
									attesting: { kind: "attested", attest: read.attesting.attest, own, names }
								})
						}
					})
				),
				(served) => ({ login, roles: served })
			)
		)
	)
}

/**
 * The answers httpHandler serves, each request's with its progress (HttpAnswer): its config read and its route table
 * built as httpHandler's are, once, and each answer's body its events framed (sse.ts sseStream), their frames counted as
 * they join it. Each request comes from outside any fiber and runs under the handler's own services
 * (services.ts ownServices), its layers among them, never under the trace the handler was built in.
 */
export const httpAnswers = <const Ls extends readonly [AnyLogin, ...Array<AnyLogin>]>(
	config: HttpConfig<Ls>
): Effect.Effect<
	(request: Request) => HttpAnswer,
	HttpConfigRefused,
	DbLayerOf<Ls[number], "transaction">
> =>
	Effect.gen(function* () {
		const read = yield* readConfig(config).pipe(Result.mapError(refusedSetting), Effect.fromResult)
		const context = yield* ownServices<DbLayerOf<Ls[number], "transaction">>()
		const loaded = yield* Effect.fromResult(
			Result.all(
				Arr.map(read.logins, (login) =>
					Result.map(servedRoles(context.lookup, login), (roles) => ({ login: login.name, roles }))
				)
			)
		)
		const logins = yield* Effect.fromResult(openingOf(read, loaded))
		const table = yield* routeTable(logins).pipe(
			Result.mapError(
				(route) => new HttpConfigRefused({ reason: new RouteServedTwice({ route }) })
			),
			Effect.fromResult
		)
		return (request: Request): HttpAnswer => {
			const progress = answerProgress()
			return {
				response: new Response(
					context.readableStream(
						sseStream(
							progress.writing(answerEvents(table, request, progress, read.sla)),
							read.heartbeatMs
						),
						{ signal: request.signal }
					),
					{ status: 200, headers: sseHeaders }
				),
				written: progress.written,
				pending: progress.pending
			}
		}
	})

/**
 * httpHandler(config): a fetch-style handler serving every member of every role of the config's served logins, one
 * route each, `POST /<login>/<role>/<program>` (routes.ts), built in an Effect that requires each login's DbLayer and
 * captures the context it runs in once, the trace it runs in left behind (services.ts ownServices), so the handler lives
 * as long as the caller's runtime or layer scope, grizzle builds no runtime of its own, and no request is traced under
 * the handler's build.
 *
 * Every request is answered 200 with a text/event-stream body (sse.ts) carrying its call's events (db/handles.ts
 * memberCalls): a live read's watch, reset, upserts, ready and the live changes; an answered read's answer, at its
 * call's instant alone (an answered(...) or a clocked member's), reset, upserts, ready then end, which never watches; a
 * write's outcome then end. A handler whose logins' reads are all answered serves with no live source: its layers
 * require none (types/layer.ts LiveOf).
 * Every failure is one `error` event carrying its CallError, then `end`: a request line no route serves; a request
 * naming no `grizzle-wire` digest, or one naming another form of the member than the one served (`stale`, so a client
 * never decodes by a form the server no longer serves); a token refused, or missing where the role declares a context; a
 * body, read only once the token is verified, that is longer than the longest message PostgreSQL reads, is not JSON, or is
 * not the member's input; and any failure of the call itself. The Db is opened as Db.open opens one (db/served.ts servedContext), with the bearer token of the
 * Authorization header, through the layer's own verify and the role's contexts, so a token means one thing to either.
 *
 * The response body pulls the call's stream: an event is read only as the client reads, and a client that goes away
 * (the request's signal aborting, or the body cancelled) interrupts the call, which releases what it holds. A heartbeat
 * comment every `heartbeatMs` keeps a quiet stream open. No event carries an id: a reconnect is a new call.
 *
 * The config is read once, when the handler is built (readConfig), and the route table is built then from the logins
 * as their layers loaded them: a refusal is HttpConfigRefused. Each request's response is its answer's (httpAnswers).
 */
export const httpHandler = <const Ls extends readonly [AnyLogin, ...Array<AnyLogin>]>(
	config: HttpConfig<Ls>
): Effect.Effect<HttpHandler, HttpConfigRefused, DbLayerOf<Ls[number], "transaction">> =>
	Effect.map(
		httpAnswers(config),
		(answer) =>
			(request: Request): Promise<Response> =>
				Promise.resolve(answer(request).response)
	)
