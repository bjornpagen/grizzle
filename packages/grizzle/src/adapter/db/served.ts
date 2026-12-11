import * as Arr from "effect/Array"
import * as Effect from "effect/Effect"
import * as Predicate from "effect/Predicate"
import * as Rec from "effect/Record"
import * as Result from "effect/Result"
import type * as Scope from "effect/Scope"
import { wireLimits } from "#adapter/apply/run.ts"
import {
	attestedFacts,
	type Claims,
	claimsOf,
	noExpiry,
	noFacts,
	type SourceFacts,
	type TypedContext,
	tokenFacts
} from "#adapter/db/claims.ts"
import { type DbClock, type ServedDbContext, transactionDbClock } from "#adapter/db/context.ts"
import { type RuntimeHandles, servedHandles, writeExplainHandles } from "#adapter/db/handles.ts"
import { anonymous, type Credential, parseToken, type Token } from "#adapter/db/token.ts"
import { loginSla } from "#adapter/deadline.ts"
import { OpenError } from "#adapter/errors/execution.ts"
import {
	type ClaimRefused,
	type ExpiryRefused,
	type PayloadRefused,
	TokenRefused,
	type TokenMismatch,
	TokenUnmatched,
	type VerifierUnavailable
} from "#adapter/errors/failures.ts"
import {
	type HeldRole,
	readServedRole,
	type RoleToken,
	servedSessions
} from "#adapter/pool/served.ts"
import type { WriterContext } from "#adapter/served/explain.ts"
import type { LoadedLogin } from "#adapter/served/load.ts"
import type {
	DbConstructor,
	DbOf,
	ExplainDbOf,
	ExplainHandles,
	OpenOptions,
	WorkloadHandles
} from "#adapter/types/db.ts"
import { makePool } from "#adapter/wire/pool.ts"
import type { LoginConnection } from "#adapter/wire/session.ts"
import type { DbLayerService, ServedClock, ServedRole, Verify } from "#adapter/types/layer.ts"
import { prologueOf } from "#adapter/wire/batch.ts"
import type { AnyRole } from "#compiler/plan/common.ts"
import { SourceLoc, defect, malformedDescription, readCaller, trusted } from "#compiler/plan/runtime.ts"

const openLoc = SourceLoc("Db.open", [])

const refusedOption = (capability: string): OpenError =>
	new OpenError({ reason: malformedDescription(openLoc, capability) })

/**
 * The one site of the fact that the record of handles Db.open builds (handles.ts servedHandles, RuntimeHandles: each
 * member's calls and explains typed by its shape), one under the name of each program the layer loaded for the role,
 * is WorkloadHandles<R, P>, a mapped type over P, the programs the login's type gives R. P has no runtime value, and a record built key by key is beyond what TypeScript checks against
 * a mapped type (packages/engine/src/schema/record.ts states the same of the engine's records), so the type is this
 * predicate's statement. Its check is the part of that statement a runtime can read, at the boundary that builds the
 * record: the record's own keys are exactly the programs' names. Each handle's records are its own program's decoder's.
 */
const isWorkloadOf = <R, P>(
	handles: RuntimeHandles,
	names: ReadonlyArray<string>
): handles is RuntimeHandles & WorkloadHandles<R, P> =>
	Reflect.ownKeys(handles).length === names.length &&
	Arr.every(names, (name) => Reflect.has(handles, name))

/**
 * The layer's verify of a token, called at the boundary: a verify that throws instead of returning its Effect has not
 * verified the token, so its throw refuses the token like a verify that refuses it (a TokenRefused whose cause is what
 * it threw), as every read of a JavaScript caller's value that throws refuses it. An Effect it returns keeps its own
 * semantics: TokenRefused where its verifier refused the token, VerifierUnavailable where none could judge it now.
 */
const verified = (
	verify: Verify,
	token: Token
): Effect.Effect<unknown, TokenRefused | VerifierUnavailable> =>
	Effect.flatten(
		Effect.try({ try: () => verify(token), catch: (thrown) => new TokenRefused({ cause: thrown }) })
	)

/**
 * The claims of a Db (claims.ts), from its opening matched to its role (roleOpening): its attested contexts' facts,
 * those the server attests, decoded first, on the host, so a refused attestation calls no verify; and its token's
 * contexts' facts, none for a tokenless role, else those of the payload the layer's verify returns for the token.
 */
const dbClaims = (
	contexts: ReadonlyArray<TypedContext>,
	opening: RoleOpening
): Effect.Effect<Claims, OpenError> =>
	attestedFacts(contexts, opening.attested).pipe(
		Effect.fromResult,
		Effect.flatMap((attested) => tokenClaims(contexts, opening.token, attested)),
		Effect.mapError((reason) => new OpenError({ reason }))
	)

/**
 * A Db's claims from its token's facts beside the attested ones: none for a tokenless role, else those of the payload
 * the layer's verify returns for the token, decoded through the role's contexts.
 */
const tokenClaims = (
	contexts: ReadonlyArray<TypedContext>,
	token: RoleOpening["token"],
	attested: SourceFacts
): Effect.Effect<
	Claims,
	TokenRefused | VerifierUnavailable | PayloadRefused | ClaimRefused | ExpiryRefused
> => {
	switch (token.kind) {
		case "tokenless":
			return Effect.succeed(claimsOf(contexts, noFacts, attested, noExpiry))
		case "token":
			return Effect.flatMap(verified(token.verify, token.token), (payload) =>
				tokenFacts(contexts, payload).pipe(
					Result.map(({ facts, expiry }) => claimsOf(contexts, facts, attested, expiry)),
					Effect.fromResult
				)
			)
	}
}

/**
 * What a Db opens with beside its role: the credential it presents, a bearer token parsed as every door parses one
 * (db/token.ts parseToken), or none; and the facts its server attests, a record by context name (claims.ts
 * attestedFacts), the empty record where it attests none.
 */
export interface Opening {
	readonly credential: Credential
	readonly attested: Readonly<Record<string, unknown>>
}

/**
 * A Db's opening matched to its role (roleOpening): the token with the layer's verify for a role that reads one, or
 * none for a tokenless role; and the facts its server attests, which claims.ts attestedFacts holds to the role's
 * attested contexts, every one it declares and no other.
 */
export interface RoleOpening {
	readonly token:
		| { readonly kind: "token"; readonly verify: Verify; readonly token: Token }
		| { readonly kind: "tokenless" }
	readonly attested: Readonly<Record<string, unknown>>
}

/** `opening` matched to the held role, once, before anything is verified, as Db.open opens it (roleToken). */
const roleOpening = (held: HeldRole, opening: Opening): Result.Result<RoleOpening, OpenError> =>
	Result.map(roleToken(held, opening.credential), (token) => ({
		token,
		attested: opening.attested
	}))

/**
 * The token a Db of the held role opens with, matched to the role, Db.open's and an HTTP call's alike, before any
 * verify runs: a role that reads a token (pool/served.ts RoleToken) takes the bearer token presented with the layer's
 * verify, refused where none is (TokenUnmatched `absent`); a tokenless role takes none, refused where one is presented
 * (`unread`), since no fact of its Db is read from it.
 */
export const roleToken = (
	held: HeldRole,
	given: Credential
): Result.Result<RoleOpening["token"], OpenError> =>
	Result.mapError(
		tokenMatched(held.token, given),
		(fault) => new OpenError({ reason: new TokenUnmatched({ role: held.role.name, fault }) })
	)

const tokenless: RoleOpening["token"] = Object.freeze({ kind: "tokenless" })

/** The token a role takes (RoleToken) matched to the credential presented, or how it does not match (TokenMismatch). */
const tokenMatched = (
	taken: RoleToken,
	given: Credential
): Result.Result<RoleOpening["token"], TokenMismatch> => {
	switch (taken.kind) {
		case "token":
			return given.kind === "bearer"
				? Result.succeed({ kind: "token", verify: taken.verify, token: given.token })
				: Result.fail("absent")
		case "tokenless":
			return given.kind === "anonymous" ? Result.succeed(tokenless) : Result.fail("unread")
	}
}

/** No key of Db.open's options is left unread: every own property is copied. */
const optionKeys: ReadonlySet<string> = new Set()

/** The keys Db.open's options hold: its token and its attested facts. */
const openKeys: ReadonlySet<string> = new Set(["token", "attested"])

/**
 * Db.open's options as a JavaScript caller passes them, read once at the boundary (core/host.ts readCaller): the token
 * they give, parsed as every door parses one (db/token.ts parseToken), a bearer credential, else none; and the facts
 * its server attests, a record, the empty one where they hold no `attested`. Whether the role takes a token is
 * roleOpening's to judge, and whether the facts are its attested contexts' attestedFacts'. The options are an object that is no list, every own property of which, at any depth, reads
 * as data, holding no key but `token` and `attested`, each their own property, read off the copy; no options, null, a
 * list, a value that is no object, one whose reading throws or that holds a getter or a setter, another key, a token
 * that is no string and attested facts that are no record are each refused at stage schema, and a string that is no
 * token68 at stage token (TokenMalformed), before any verify runs, as an HTTP call's is.
 */
export const openOptions = (options: unknown): Result.Result<Opening, OpenError> => {
	if (!Predicate.isObject(options)) {
		return Result.fail(
			refusedOption("Db.open's options: an object, { token, attested } as its role reads them")
		)
	}
	const read = readCaller(options, optionKeys)
	if (!read.ok) {
		return Result.fail(
			refusedOption(
				"an argument whose properties can be read as data: no getter, setter or refusing proxy"
			)
		)
	}
	const copy = read.value.data
	if (Arr.some(Rec.keys(copy), (key) => !openKeys.has(key))) {
		return Result.fail(
			refusedOption("Db.open's options: their token and attested facts, nothing else")
		)
	}
	const facts: unknown = copy["attested"]
	if (Rec.has(copy, "attested") && !Predicate.isObject(facts)) {
		return Result.fail(
			refusedOption(
				"Db.open's attested facts: a record of each attested context's fact, by its name"
			)
		)
	}
	const attested: Readonly<Record<string, unknown>> =
		Rec.has(copy, "attested") && Predicate.isObject(facts) ? facts : {}
	if (!Rec.has(copy, "token")) {
		return Result.succeed({ credential: anonymous, attested })
	}
	const token: unknown = copy["token"]
	if (typeof token === "string") {
		return Result.mapBoth(parseToken(token), {
			onFailure: (reason) => new OpenError({ reason }),
			onSuccess: (parsed) => ({ credential: { kind: "bearer", token: parsed }, attested })
		})
	}
	return Result.fail(refusedOption("Db.open's token: a string, the token the layer's verify reads"))
}

/**
 * An opened served Db, the one context every operation of it reads (context.ts), and its login's layer and the role as
 * it loaded, which the open found at the address it read off the token once.
 */
export interface OpenedServed<R, P> extends HeldRole {
	readonly db: DbOf<R, P>
	readonly ctx: ServedDbContext
}

/**
 * The context every operation of a Db of the held role reads, opened with `opening` matched to it (roleOpening, step 3
 * of openServed): the claims the layer's verify and the role's contexts give the token (dbClaims), and the prologue
 * each of its transactions begins with. Db.open and the HTTP handler both open through it, so a token means one thing
 * to either.
 */
export const servedContext = (
	held: HeldRole,
	opening: RoleOpening,
	clock: DbClock
): Effect.Effect<ServedDbContext, OpenError> =>
	Effect.map(dbClaims(held.role.contexts, opening), (claims) => {
		const login = held.sessions.login
		return {
			prologue: prologueOf(login.prologue, held.role.installed, claims, login.fingerprint),
			claims: claims.present,
			expiry: claims.expiry,
			subscriptions: held.sessions.subscriptions,
			pool: held.sessions.pool,
			wire: { limits: wireLimits, controls: login.session },
			sla: loginSla(login.sla),
			dbClock: clock,
			domain: held.role.domain
		}
	})

/**
 * Db.open(Web.roles.member, { token }), and the context the Db reads.
 *
 * Opening builds a database handle for a role reached through its served login, on the host alone: it contacts
 * nothing and checks nothing of the database, which is the one its snapshot was migrated to (grizzle migrate and grizzle
 * drift judge it), so a request's first call is its first round trip. Every transaction of the Db still takes the fence
 * first, the ledger's lock and the snapshot guard with the served file's fingerprint, and fails with StaleSnapshot at a
 * database another snapshot leads or a migration holds. It never installs or changes a schema. In order:
 *
 * 1. The role and the options, each read once at the boundary into a copy every later step reads (pool/served.ts
 *    readServedRole, openOptions). A value that is no role token of a served login (Web.roles.member) of the opener's
 *    clock, a moved file's role handed Db.open or a production file's handed Db.openMoved among them, is
 *    OpenError{stage: "schema"} whose reason is the CompileError, and so are options a JavaScript caller passes that are
 *    no object read as data, or whose token is no string; a token that is no token68 is OpenError{stage: "token"}
 *    whose reason is TokenMalformed (db/token.ts parseToken, the one reading of a token, an HTTP call's too).
 * 2. The layer. The requirement DbLayer<R, C> names the role and its file's clock only as types, so the layer of the token's login is resolved
 *    among the layers the context holds, at the address read off the token (pool/served.ts servedSessions): a login
 *    whose layer is not provided, or whose served file holds no role of the token's name, is OpenError{stage: "role"}.
 * 3. The token. The options are matched to the role first (roleOpening): a role that declares a token's context is
 *    opened with a token, a tokenless role with none, refused otherwise (TokenUnmatched at stage token); and the
 *    attested facts hold a fact of exactly each attested context the role declares (claims.ts attestedFacts), refused
 *    otherwise (AttestationRefused at stage schema). A
 *    token turns into claims once: the layer's verify runs on it, and the payload it returns is decoded through the
 *    contexts the role declares (claims.ts). A refusal is OpenError{stage: "token"} whose reason is verify's
 *    TokenRefused, VerifierUnavailable (its retry `safe`), or ClaimRefused for a payload that does not decode. A
 *    tokenless role's Db has no facts of a token's context. PostgreSQL judges a claim of a refined field where a
 *    statement reads it, by its field's domain.
 *
 * The Db's workload handles (`db.workload`) are built here over the programs the layer loaded for the role, each
 * ChangeSet's for the contexts the Db's claims hold a fact of, each explain naming its plans by the login's installed
 * tables.
 */
export const openServed = Effect.fn("openServed")(function* <R extends AnyRole, P>(
	role: ServedRole<R, P, "transaction">,
	options: OpenOptions<R>
): Effect.fn.Return<OpenedServed<R, P>, OpenError, DbLayerService<R, "transaction">> {
	return yield* openedWith<R, P, "transaction">(role, options, transactionDbClock)
})

/**
 * A Db of `role` opened with `options` as openServed opens one (steps 1 to 3), its calls reading `clock`: the
 * transaction's own, a served Db's, or a moved clock's (db/moved.ts), its role a token of a file of that clock, read so
 * (pool/served.ts readServedRole), and its layer one of that clock. Its workload handles are the record servedHandles
 * builds over its context and its held role.
 */
export const openedWith = <R extends AnyRole, P, C extends ServedClock>(
	role: ServedRole<R, P, C>,
	options: OpenOptions<R>,
	clock: Extract<DbClock, { readonly kind: C }>
): Effect.Effect<OpenedServed<R, P>, OpenError, DbLayerService<R, C>> =>
	Effect.gen(function* () {
		const reached: unknown = role
		const address = yield* Effect.fromResult(readServedRole<R, C>(reached, clock.kind))
		const opening = yield* Effect.fromResult(openOptions(options))
		const held = yield* servedSessions(address)
		const matched = yield* Effect.fromResult(roleOpening(held, opening))
		const ctx = yield* servedContext(held, matched, clock)
		const handles = servedHandles(ctx, held.role.members, held.sessions.login.tables)
		if (
			!isWorkloadOf<R, P>(
				handles,
				Arr.map(held.role.members, (m) => m.name)
			)
		) {
			return yield* Effect.sync(() =>
				defect(`the workload handles of role ${held.role.name}: one per program of its layer`)
			)
		}
		return { db: { workload: handles }, ctx, ...held }
	})

/**
 * The context a write of `login` is explained under (served/explain.ts WriterContext): the Db context `ctx`, its claims
 * and its prologue as its Db's, over a pool of its own of the installation owner's sessions at `owner`, scoped, sealed at
 * each first lease as a login's are, its prologue taking on the installation's writer. Its pool holds one session: an
 * explain runs its statements in one transaction of one session, and the owner's connections are the migration
 * identity's, which nothing else of an application holds.
 */
export const writerContextOver = (
	ctx: ServedDbContext,
	login: Pick<LoadedLogin, "session" | "prologue" | "writer">,
	owner: LoginConnection
): Effect.Effect<WriterContext, never, Scope.Scope> =>
	Effect.map(
		makePool({
			connection: owner,
			session: login.session,
			bounds: { kind: "kept", max: 1 },
			seal: login.prologue.seal
		}),
		(pool): WriterContext => ({
			kind: "writer",
			ctx: { ...ctx, pool, prologue: { ...ctx.prologue, role: login.writer } }
		})
	)

/**
 * An explaining Db of `role` opened with `options` (types/db.ts ExplainDbOf), as openServed opens a Db (steps 1 to 3:
 * the same role, options, layer and claims), its sessions the installation owner's at `owner`, in a pool of the
 * explain's own, scoped, sealed at each first lease as a login's are (wire/pool.ts makePool), and its prologue taking
 * on the installation's writer (flights.ts writerRole of the installation's schema) where a Db's takes on the theory
 * role: the role each flight function runs its statements as (writerContextOver). Its handles are each write member's
 * explain alone (handles.ts writeExplainHandles).
 */
export const openExplain = <R extends AnyRole, P>(
	role: ServedRole<R, P, "transaction">,
	options: OpenOptions<R>,
	owner: LoginConnection
): Effect.Effect<
	ExplainDbOf<R, P>,
	OpenError,
	DbLayerService<R, "transaction"> | Scope.Scope
> =>
	Effect.gen(function* () {
		const reached: unknown = role
		const address = yield* Effect.fromResult(readServedRole<R, "transaction">(reached, "transaction"))
		const opening = yield* Effect.fromResult(openOptions(options))
		const held = yield* servedSessions(address)
		const matched = yield* Effect.fromResult(roleOpening(held, opening))
		const ctx = yield* servedContext(held, matched, transactionDbClock)
		const login = held.sessions.login
		const writer = yield* writerContextOver(ctx, login, owner)
		const handles = writeExplainHandles(writer, held.role.members, login.tables)
		return { workload: trusted<ExplainHandles<R, P>>(handles) }
	})

/** Db.open: the Db openServed opens. The role is reached through its served login, whose layer provides the Effect. */
export const openDb: DbConstructor["open"] = (role, options) =>
	Effect.map(openServed(role, options), (opened) => opened.db)
