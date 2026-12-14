import * as Arr from "effect/Array"
import * as Context from "effect/Context"
import * as Effect from "effect/Effect"
import * as Layer from "effect/Layer"
import * as Option from "effect/Option"
import * as Predicate from "effect/Predicate"
import * as RcRef from "effect/RcRef"
import * as Result from "effect/Result"
import type * as Scope from "effect/Scope"
import {
	type BlockSettings,
	faultAt,
	type ParsedConnection,
	parseConnection,
	parsePool,
	type SettingPath,
	servedLoginSettings
} from "#adapter/connection/config.ts"
import { startupVariableSet } from "#adapter/connection/environment.ts"
import { readHost } from "#adapter/engine.ts"
import { OpenError } from "#adapter/errors/execution.ts"
import {
	ConnectionEnvironmentRefused,
	DbConfigRefused,
	RoleOutsideLayers,
	type SettingFault
} from "#adapter/errors/failures.ts"
import type { HeadUnread } from "#adapter/errors/failures.ts"
import { liveSourceOf } from "#adapter/live/layer.ts"
import { type HeadWatch, watchOf } from "#adapter/pool/head.ts"
import { type Subscriptions, unsourced } from "#adapter/live/subscriptions.ts"
import { type LoadedLogin, type LoadedRole, loadServed } from "#adapter/served/load.ts"
import { type ServedLoginRead, servedLoginRead } from "#adapter/served/served.ts"
import type {
	DbConfigShape,
	DbConnection,
	DbLayerOf,
	DbLayerService,
	LiveOf,
	PoolBounds,
	ServedClock,
	ServedLogin,
	Verify
} from "#adapter/types/layer.ts"
import { boundOf, makePool, type SessionBounds, type SessionPool } from "#adapter/wire/pool.ts"
import type { LoginConnection } from "#adapter/wire/session.ts"
import type { AnyLogin, Invariant } from "#compiler/plan/common.ts"
import {
	SourceLoc,
	malformedDescription,
	nominal,
	readCaller,
	tokenReadingOf
} from "#compiler/plan/runtime.ts"

/**
 * The DbLayer service: one served login's workload, loaded, its verify, and its one session pool.
 *
 * DbLayer.make(config) builds this service once per instance, for the served login the config names, and loads there,
 * once, what every Db of the login reads: its served file, read and rebuilt (served/load.ts loadServed), every
 * program's codecs, readers and decoders, each role's refusal classifier and contexts, the prologue's texts and the
 * fingerprint it guards with, under the codebook of the file's own rosters; and the login's one session pool. Nothing
 * is compiled and no schema is evaluated: the file is `grizzle generate`'s, which `grizzle check` holds to the compile.
 * Every session of the pool logs in as the login's role (the role roleNameOf names), which no Db outlives: each of a
 * Db's transactions enters the Db's own role by its prologue (wire/batch.ts runFramed), two statements run as the
 * login. So one pool serves every role of the login. The pool lives as long as the layer, in its scope, never on
 * globalThis. A file of another login than the one its served module names fails the layer at stage config.
 *
 * One key per login and clock. The requirement DbLayer<R, C> names the role and its file's clock only as types;
 * Db.open(Web.roles.member) resolves it through the token's login and clock, whose layer is stored under that login's
 * key and its file's clock, so a program may provide the layers of several logins and each Db.open finds its own. A
 * login whose layer is not provided is OpenError{stage: "role"} (RoleOutsideLayers). Two layers of one login and one
 * clock share a key, and the later one wins, as Effect's context does for any service; a moved file's layer and a
 * production file's of one login are two.
 *
 * The config's verify is given exactly when a role of the login declares a token's context, which the type states and
 * the layer checks for a JavaScript caller (DbConfigRefused): left out beside such a role, or given where no role reads
 * a token, it is refused. So every role that reads a token holds the layer's verify, and no verify stands unread.
 *
 * A DbConfig's verify as its parse reads it: the verify it gives, or none, for a login that states its roles read no
 * token (types/layer.ts DbConfigShape).
 */
type VerifySetting =
	| { readonly kind: "verifier"; readonly verify: Verify }
	| { readonly kind: "tokenless" }

/**
 * How the Dbs of a role turn their token into claims, fixed when the layer is built from the role's reading
 * (ir/token.ts TokenReading): by the layer's verify, for a role that reads a token's context; not at all, for a
 * tokenless role, whose Db opens with no token.
 */
export type RoleToken =
	| { readonly kind: "token"; readonly verify: Verify }
	| { readonly kind: "tokenless" }

/** A role of the layer's login as the layer serves it: as its served file loaded it, and how its Dbs take a token. */
export interface SessionRole {
	readonly role: LoadedRole
	readonly token: RoleToken
}

/** The layer's service, provided as DbLayer<R, C> for each role R of its login, C its file's clock: what every Db of the login shares. */
export interface ServedSessions {
	/** The served login, loaded. */
	readonly login: LoadedLogin
	/** The one pool of the login's role. */
	readonly pool: SessionPool
	/** Each role of the login, with how its Dbs take a token, in the served file's order. */
	readonly roles: ReadonlyArray<SessionRole>
	/** The layer's live reads' registry, which every watch of its Dbs registers on (live/subscriptions.ts). */
	readonly subscriptions: Subscriptions
	/** The layer's head watch, which every wait for its ledger's head shares (HeadWatching, pool/head.ts). */
	readonly head: HeadWatching
}

/**
 * A layer's head watch (pool/head.ts), by its pool's kind (types/layer.ts PoolBounds): a watched pool's `watched`, made
 * when a wait finds none and ended when its last wait leaves (RcRef), its one session the one its pool's share leaves it
 * (sessionBounds); a kept or a closing pool's `unwatched`, its whole share its pool's, a closing pool's process frozen
 * between requests besides, where no session listens across a wait.
 */
export type HeadWatching =
	| { readonly kind: "watched"; readonly watch: RcRef.RcRef<HeadWatch, HeadUnread> }
	| { readonly kind: "unwatched" }

const keyPrefix = "@bjornpagen/grizzle/ServedLayer/"

/**
 * The service key of the layer of a login, by its base's declared name, its own and its file's clock (ServedClock), under
 * the identifier the reader of the key names: the layer's ServedSessions. A moved file's layer and a production file's
 * of one login are two keys, so a Db opened for one clock finds no layer of the other.
 */
const sessionsKey = <I>(
	base: string,
	login: string,
	clock: ServedClock
): Context.Service<I, ServedSessions> =>
	Context.Service<I, ServedSessions>(`${keyPrefix}${clock}/${base}/${login}`)

declare const roleAddressBrand: unique symbol

/**
 * The role a Db.open or Db.openMoved names, read once off its token (readServedRole): its login's base and the login by
 * their declared names, its own name in the login, plain strings, and its file's clock, the key its layer is found by.
 * Only readServedRole mints one, so a lookup is never handed the caller's token, which it would read again; R, the
 * role, is a phantom.
 */
export interface RoleAddress<R, C extends ServedClock> extends RoleNames {
	readonly clock: C
	readonly [roleAddressBrand]: Invariant<R>
}

/** The names of a role's address, as its token's read copy holds them. */
export interface RoleNames {
	readonly base: string
	readonly login: string
	readonly role: string
	readonly clock: ServedClock
}

/** A role as its login's layer serves it (SessionRole), beside the layer: what a Db of the role opens on. */
export interface HeldRole extends SessionRole {
	readonly sessions: ServedSessions
}

/**
 * What opens a role of a file of each clock, and the token it takes (readServedRole): Db.open a production file's role,
 * Db.openMoved a moved file's.
 */
const openers: {
	readonly [C in ServedClock]: { readonly opener: string; readonly token: string }
} = {
	transaction: {
		opener: "Db.open",
		token:
			"a role reached through its served login, of a file of the transaction's clock (a served module's, or compileServed's): Db.open(Web.roles.member, ...)"
	},
	moved: {
		opener: "Db.openMoved",
		token:
			"a role reached through a served login compileServedMoved compiled for a moved clock: Db.openMoved(Moved.roles.member, ...)"
	}
}

/** The refusal of a value handed the opener of a file of `clock` that is no token of such a file's role, at stage schema. */
const noToken = (clock: ServedClock): OpenError =>
	new OpenError({
		reason: malformedDescription(SourceLoc(openers[clock].opener, []), openers[clock].token)
	})

/** No key of a role's token is left unread: every own property is copied. */
const tokenKeys: ReadonlySet<string> = new Set()

/**
 * The address of the role a JavaScript caller hands the opener of a file of `clock` (Db.open, Db.openMoved), read once
 * at the boundary (core/host.ts readCaller): an object that is no list, its every own property data, whose kind is a
 * served role's, whose base, login and role are strings, and whose clock is `clock`, which a served login's tokens of a
 * file of that clock alone hold. A value that is none, a production file's role handed Db.openMoved and a moved file's
 * handed Db.open among them, or whose reading throws (a proxy's trap, a getter), is no token, refused at stage schema
 * with no verify call, never escaping as a defect; every later read is of the copy.
 */
export const readServedRole = <R, C extends ServedClock>(
	value: unknown,
	clock: C
): Result.Result<RoleAddress<R, C>, OpenError> => {
	if (typeof value !== "object" || value === null || Arr.isArray(value)) {
		return Result.fail(noToken(clock))
	}
	const read = readCaller(value, tokenKeys)
	if (!read.ok) {
		return Result.fail(noToken(clock))
	}
	const data = read.value.data
	const { kind, base, login, role } = data
	if (
		kind !== "servedRole" ||
		typeof base !== "string" ||
		typeof login !== "string" ||
		typeof role !== "string" ||
		data["clock"] !== clock
	) {
		return Result.fail(noToken(clock))
	}
	return Result.succeed(
		nominal<RoleNames & { readonly clock: C }, RoleAddress<R, C>>()({ base, login, role, clock })
	)
}

/** A read of the sessions of a login's layer from a context of layers, by the layer's key (sessionsKey). */
export type SessionsLookup = (
	key: Context.Key<never, ServedSessions>
) => Option.Option<ServedSessions>

/**
 * The role `names` names, among the layers `lookup` reads, as its login's layer loaded it (see the header): a login
 * whose layer `lookup` does not read, or whose layer holds no role of the name, is RoleOutsideLayers.
 */
export const heldRole = (
	lookup: SessionsLookup,
	names: RoleNames
): Result.Result<HeldRole, RoleOutsideLayers> =>
	lookup(sessionsKey<never>(names.base, names.login, names.clock)).pipe(
		Option.flatMap((sessions) =>
			Option.map(
				Arr.findFirst(sessions.roles, (r) => r.role.name === names.role),
				(served) => ({ sessions, ...served })
			)
		),
		Result.fromOption(() => new RoleOutsideLayers({ role: names.role, login: names.login }))
	)

/**
 * The role at `address`, among the layers the context holds, as its login's layer loaded it (heldRole): one outside
 * them is an OpenError at stage `role`.
 */
export const servedSessions = <R, C extends ServedClock>(
	address: RoleAddress<R, C>
): Effect.Effect<HeldRole, OpenError, DbLayerService<R, C>> =>
	Effect.flatMap(Effect.context<DbLayerService<R, C>>(), (context) =>
		heldRole((key) => Context.getOption(context, key), address).pipe(
			Result.mapError((reason) => new OpenError({ reason })),
			Effect.fromResult
		)
	)

/**
 * A DbConfig parsed: the served login it names, its file as its served login read it and its name, its connection, its pool's
 * bounds and its token check.
 */
interface ParsedDbConfig extends ParsedConnection {
	readonly login: ServedLoginRead
	readonly pool: PoolBounds
	readonly verify: VerifySetting
}

/** A layer config's refusal of `fault`: OpenError{stage: "config"}. */
export const refusedConfig = (fault: SettingFault): OpenError =>
	new OpenError({ reason: new DbConfigRefused(fault) })

/**
 * A layer's config, a DbConfig or a LiveSource config, parsed once where it is given: its connection, the block at
 * `where` with its own `extras` (connection/config.ts parseConnection), then its own settings, `own`; a refusal is
 * OpenError{stage: "config"}.
 */
export const parsedConfig = <E, O>(
	block: DbConnection,
	where: SettingPath,
	extras: BlockSettings<E>,
	own: () => Result.Result<O, SettingFault>
): Result.Result<ParsedConnection & E & O, OpenError> =>
	parseConnection(block, where, extras).pipe(
		Result.flatMap((parsed) => Result.map(own(), (settings) => ({ ...parsed, ...settings }))),
		Result.mapError(refusedConfig)
	)

/**
 * The layer of a config parsed once (parsedConfig), where its layer is given it, so a layer built again never reads the
 * caller's config again: each time it is built, the config's refusal, the process environment its sessions would start
 * in (loginEnvironment), then `layerOf` the parsed config.
 */
export const configLayer = <P, A, E, R>(
	read: Result.Result<P, OpenError>,
	layerOf: (parsed: P) => Layer.Layer<A, E, R>
): Layer.Layer<A, OpenError | E, R> =>
	Layer.unwrap(
		Effect.gen(function* () {
			const parsed = yield* Effect.fromResult(read)
			yield* loginEnvironment
			return layerOf(parsed)
		})
	)

/** Where a login's sessions connect as `role`: the parsed connection's driver, its transport and its database. */
export const loginConnection = (parsed: ParsedConnection, role: string): LoginConnection => ({
	driver: parsed.driver,
	transport: parsed.transport,
	database: parsed.database,
	role
})

/** The block a DbConfig's settings sit in, as a refusal names their paths. */
const dbConfig: SettingPath = ["DbConfig"]

const loginRefused: SettingFault = faultAt(dbConfig, "login", { kind: "servedLogin" })

/**
 * A served login a block names, read once at the boundary: the login served built (served/served.ts servedLoginRead), its
 * name, its base's, its file's clock and its file as served read them; any other value, a copy of one or a forgery whose file is any
 * value among them, is `refused`.
 */
export const readServedLogin = <L>(
	login: ServedLogin<L, ServedClock>,
	refused: SettingFault
): Result.Result<ServedLoginRead, SettingFault> => {
	const built = servedLoginRead(login)
	return built === undefined ? Result.fail(refused) : Result.succeed(built)
}

/** Whether `value` is a verify: a function, which the layer calls with each Db's token, so every function is one. */
const isVerify = (value: unknown): value is Verify => Predicate.isFunction(value)

/**
 * The config's own settings, read once at the boundary as the connection's are (core/host.ts readCaller): the served
 * login, read once off the typed config (served/served.ts servedLoginRead), and the verify, the config's own data
 * property alone, so neither a getter nor an inherited value is read: a function, or none where the config holds no
 * `verify`; any other value is refused. Nothing after reads the config or the login again. Whether the login's roles
 * read the verify is the layer's to judge once it has loaded them (sessionRoles). The pool's bounds, a closing pool's
 * `attach` among them, are read once with the connection (connection/config.ts servedLoginSettings).
 */
const ownSettings = <L extends AnyLogin>(
	config: DbConfigShape<L>
): Result.Result<Pick<ParsedDbConfig, "login" | "verify">, SettingFault> =>
	readHost({ setting: dbConfig, rule: { kind: "data" } }, () => {
		const read = readServedLogin(config.login, loginRefused)
		if (Result.isFailure(read)) {
			return Result.fail(read.failure)
		}
		const own = Object.getOwnPropertyDescriptor(config, "verify")
		const given: unknown = own?.value
		const verify: Result.Result<VerifySetting, SettingFault> =
			own === undefined
				? Result.succeed({ kind: "tokenless" })
				: isVerify(given)
					? Result.succeed({ kind: "verifier", verify: given })
					: Result.fail(faultAt(dbConfig, "verify", { kind: "function" }))
		return Result.map(verify, (setting) => ({ login: read.success, verify: setting }))
	})

/**
 * Each role of `login` with how its Dbs take a token (RoleToken), by its reading (ir/token.ts tokenReadingOf) and
 * the config's verify: a role that reads a token takes the verify, refused where the config gives none; a verify no
 * role reads is refused, so the layer holds no verify it never calls.
 */
const sessionRoles = (
	login: LoadedLogin,
	verify: VerifySetting
): Result.Result<ReadonlyArray<SessionRole>, SettingFault> =>
	Result.flatMap(
		Result.all(
			Arr.map(login.roles, (role): Result.Result<SessionRole, SettingFault> => {
				switch (tokenReadingOf(role.contexts).kind) {
					case "tokenless":
						return Result.succeed({ role, token: { kind: "tokenless" } })
					case "token":
						switch (verify.kind) {
							case "verifier":
								return Result.succeed({ role, token: { kind: "token", verify: verify.verify } })
							case "tokenless":
								return Result.fail(
									faultAt(dbConfig, "verify", {
										kind: "verifier",
										role: role.name,
										login: login.login
									})
								)
						}
				}
			})
		),
		(roles) =>
			verify.kind === "verifier" && Arr.every(roles, (r) => r.token.kind === "tokenless")
				? Result.fail(faultAt(dbConfig, "verify", { kind: "tokenless", login: login.login }))
				: Result.succeed(roles)
	)

/** The DbConfig given to DbLayer.make, parsed once (parsedConfig); a refusal is OpenError{stage: "config"}. */
export const parseServedConfig = <L extends AnyLogin>(
	config: DbConfigShape<L>
): Result.Result<ParsedDbConfig, OpenError> =>
	parsedConfig(config, dbConfig, servedLoginSettings, () => ownSettings(config))

/**
 * The pool's bounds, derived from the login's `connections` its served file carries and the config's pool, so no
 * number of the caller's can disagree with the server's CONNECTION LIMIT: a kept pool, one of `instances` processes,
 * opens at most ⌊connections ÷ instances⌋ sessions, so the processes together open at most `connections`, refused where
 * that is none (instances past connections); a watched pool holds as many, its head watch's one (pool/head.ts) and its
 * pool's the rest, ⌊connections ÷ instances⌋ − 1, refused where that is none (instances past half the connections); a
 * closing pool, on a platform that states no most instances, one (wire/pool.ts boundOf), so the login's limit serves as
 * many instances as it admits sessions, a watched closing one alike, its watch's session beside it while a wait stands
 * (types/layer.ts WatchedClosingPool). poolMax states the same bound to a caller.
 */
const sessionBounds = (
	login: Pick<LoadedLogin, "login" | "connections">,
	pool: PoolBounds
): Result.Result<SessionBounds, SettingFault> => {
	const connections = login.connections.count
	switch (pool.kind) {
		case "kept":
			return pool.instances <= connections
				? Result.succeed({ kind: "kept", max: Math.floor(connections / pool.instances) })
				: Result.fail(
						faultAt([...dbConfig, "pool"], "instances", {
							kind: "instances",
							login: login.login,
							connections,
							watched: false
						})
					)
		case "watched":
			return 2 * pool.instances <= connections
				? Result.succeed({ kind: "kept", max: Math.floor(connections / pool.instances) - 1 })
				: Result.fail(
						faultAt([...dbConfig, "pool"], "instances", {
							kind: "instances",
							login: login.login,
							connections,
							watched: true
						})
					)
		case "closing":
		case "watchedClosing":
			return Result.succeed({ kind: "closing", attach: pool.attach })
	}
}

/** Where poolMax reads its pool, as a refusal names it. */
const poolMaxPool: SettingPath = ["poolMax", "pool"]

/**
 * poolMax(login, pool): the most sessions the pool of a layer of `login`, a served login, with `pool`, its DbConfig's
 * pool, opens at once, the one bound the layer derives (sessionBounds, wire/pool.ts boundOf), so a caller that sizes its
 * own concurrency by it computes nothing of its own: a kept pool's ⌊connections ÷ instances⌋, a watched pool's one
 * fewer, its head watch's session apart, a closing or a watched closing pool's one. A login no served call built, or a pool DbLayer.make
 * would refuse, is refused as it would refuse it (OpenError{stage: "config"}).
 */
export const poolMax = <L extends AnyLogin>(
	login: ServedLogin<L, ServedClock>,
	pool: PoolBounds
): Result.Result<number, OpenError> =>
	readServedLogin(login, loginRefused).pipe(
		Result.flatMap((read) =>
			Result.flatMap(parsePool(pool, poolMaxPool), (parsed) => sessionBounds(read.file, parsed))
		),
		Result.map(boundOf),
		Result.mapError(refusedConfig)
	)

/**
 * Builds the service in the current scope (the layer's) from a parsed config: the served login loaded (see the header),
 * each role with how its Dbs take a token (sessionRoles), then the login's pool.
 */
const makeServedSessions = Effect.fn("makeServedSessions")(function* <L>(
	config: ParsedDbConfig
): Effect.fn.Return<ServedSessions, OpenError, Scope.Scope | LiveOf<L>> {
	const login = yield* Effect.fromResult(
		loadServed(config.login.file, config.login.name, config.roles)
	)
	const roles = yield* sessionRoles(login, config.verify).pipe(
		Result.mapError(refusedConfig),
		Effect.fromResult
	)
	const bounds = yield* sessionBounds(login, config.pool).pipe(
		Result.mapError(refusedConfig),
		Effect.fromResult
	)
	const pool = yield* makePool({
		connection: loginConnection(config, login.role),
		startup: login.startup,
		controls: login.controls,
		bounds,
		seal: login.prologue.seal,
		sla: login.sla
	})
	const subscriptions = yield* liveSubscriptions<L>(login)
	const head = yield* headWatching(config, login)
	return { login, pool, roles, subscriptions, head }
})

/**
 * The layer's head watch (HeadWatching) by its pool's kind: a watched or a watched closing pool's, a session of the
 * login under its own startup, made when a wait finds none and ended once no wait holds it (RcRef, its idle time none),
 * so no watch session outlives the waits of its process; a kept or a closing pool's none.
 */
const headWatching = (
	config: ParsedDbConfig,
	login: LoadedLogin
): Effect.Effect<HeadWatching, never, Scope.Scope> => {
	switch (config.pool.kind) {
		case "closing":
		case "kept":
			return Effect.succeed({ kind: "unwatched" })
		case "watched":
		case "watchedClosing":
			return Effect.map(
				RcRef.make({
					acquire: watchOf({
						session: {
							...loginConnection(config, login.role),
							startup: { kind: "login", options: login.startup },
							controls: login.controls
						},
						head: login.prologue.head,
						fingerprint: login.fingerprint
					})
				}),
				(watch): HeadWatching => ({ kind: "watched", watch })
			)
	}
}

/**
 * The registrations the layer's routed reads' watches register through: the layer's own, taken in its scope from its
 * installation's live source (live/subscriptions.ts LiveRegistry `layer`), so the layer's release ends every live read
 * registered through it, which the layer requires where its login serves a read (types/layer.ts LiveOf) and finds by
 * its base (live/layer.ts liveSourceOf). A login whose served file holds no live source has no watched read (served/forms.ts ServedLive
 * `none`: no read, or reads called once alone), so its layer holds the registry of no source (live/subscriptions.ts
 * unsourced), which none of its calls reaches.
 */
const liveSubscriptions = <L>(
	login: LoadedLogin
): Effect.Effect<Subscriptions, OpenError, LiveOf<L> | Scope.Scope> => {
	switch (login.live.kind) {
		case "none":
			return Effect.succeed(unsourced)
		case "source":
			return Effect.flatMap(liveSourceOf<LiveOf<L>>(login.base), (registry) => registry.layer)
	}
}

/**
 * The process environment the layer's sessions would start in, read where pg reads it, which sets no startup variable
 * that reaches a login's session (connection/environment.ts): one it sets is OpenError{stage: "config"}.
 */
const loginEnvironment: Effect.Effect<void, OpenError> = Effect.flatMap(
	Effect.sync(() => startupVariableSet()),
	Option.match({
		onNone: () => Effect.void,
		onSome: (variable) =>
			Effect.fail(new OpenError({ reason: new ConnectionEnvironmentRefused({ variable }) }))
	})
)

/**
 * The DbLayer of a DbConfig: the config parsed once, where DbLayer.make is given it, so a layer built again never reads
 * the caller's config again; then, each time the layer is built, its refusal, the process environment its sessions
 * would start in (loginEnvironment), then the service built in the layer's scope, stored under its login's key. Either
 * refusal is OpenError{stage: "config"}. The key is the file's base, the login's name, which loading holds to the
 * file's, and the clock its served login was built for (served/served.ts ServedLoginRead).
 */
export const servedLayer = <const L extends AnyLogin, const C extends ServedClock>(
	config: DbConfigShape<L> & { readonly login: ServedLogin<L, C> }
): Layer.Layer<DbLayerOf<L, C>, OpenError, LiveOf<L>> =>
	configLayer(parseServedConfig(config), (parsed) =>
		Layer.effect(
			sessionsKey<DbLayerOf<L, C>>(parsed.login.base, parsed.login.name, parsed.login.clock),
			makeServedSessions<L>(parsed)
		)
	)
