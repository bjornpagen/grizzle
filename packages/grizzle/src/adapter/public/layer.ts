import type * as Layer from "effect/Layer"
import type { OpenError } from "#adapter/errors/execution.ts"
import { liveSourceLayer } from "#adapter/pool/live.ts"
import { servedLayer } from "#adapter/pool/served.ts"
export { poolMax } from "#adapter/pool/served.ts"
import type {
	LoginBase,
	DbConfigShape,
	DbLayerConstructor,
	DbLayerOf,
	DbLayerService,
	LiveOf,
	LiveSourceConfigShape,
	LiveSourceConstructor,
	LiveSourceService,
	ServedClock,
	ServedLogin
} from "#adapter/types/layer.ts"
import type { AnyLogin } from "#compiler/plan/common.ts"

/**
 * Public barrel: servedLogin, DbLayer and DbConfig, a login's served workload and the connection of it with its driver,
 * transport, credentials, pool and verify, and the Token verify is handed.
 *
 * A login's served workload is its generated served module's default export, `migrations/<schema>/served/<login>.ts`,
 * which `grizzle generate` writes beside the login's served file and `grizzle check` holds to the compile: the module
 * serves the file under the login's name (servedLogin), typed as the configuration's login of that name, the
 * configuration's type imported with `import type`, so no schema module is evaluated, and the file by a computed
 * specifier, so no program parses the served file's JSON. DbLayer.make(config) is the one
 * integration input: the served login, the driver the caller imports, the transport and its verify-full TLS, the
 * credentials, the pool's bounds, and the verify that turns a Db's token into its claims. grizzle states no number of
 * its own: every bound is the caller's, and none it does not name exists (no retry, no connect, statement or
 * acquisition deadline, no idle timeout). The config is parsed once, where it is given: one no connection can use fails
 * the layer with OpenError{stage: "config"}, as does an environment that sets a connection option grizzle cannot
 * override (connection/environment.ts) and a served file of another login than its name. Build the layer once per
 * process, on the process's one runtime, never per request: building it reads the served file once and rebuilds what
 * runs its programs, compiling nothing, and creates the login's session pool, which lives as long as the layer, serves
 * every role of the login, and keeps every session it opens for that life, so a session's connection and its first plan
 * of each statement are paid once, whatever the pauses between requests. A framework that evaluates a module once per
 * bundle in one process builds it on the runtime the first bundle made. Closing the layer's scope destroys every
 * connection of its pool at once, awaiting nothing from the network.
 *
 * The Effect service Db.open (C `transaction`) and Db.openMoved (C `moved`) require, a layer serving exactly that role
 * from a file of that clock (adapter/types/layer.ts ServedClock). An alias, not an interface of its own: an
 * instantiation compares with the opener's requirement through the one interface's variance.
 */
export type DbLayer<R, C extends ServedClock> = DbLayerService<R, C>

/** The connection configuration DbLayer.make takes for the login L. */
export type DbConfig<L> = DbConfigShape<L>

export type { Token } from "#adapter/db/token.ts"
export type { AttachedPool, PgDriver, PgSocket, PgWebSocket } from "#adapter/types/driver.ts"
export {
	type FetchUpgradedWebSocket,
	type FetchWebSocketOptions,
	fetchWebSocket
} from "#adapter/wire/fetch-websocket.ts"
export type {
	ConfiguredLoginOf,
	ConnectionCredential,
	DbConnection,
	DbLayerOf,
	DecoderLogin,
	DecoderOf,
	LiveOf,
	LiveSourceConfigShape,
	LiveSourceService,
	LoginBase,
	LoginNamed,
	NoDecoder,
	PoolBounds,
	KeptPool,
	WatchedPool,
	ClosingPool,
	WatchedClosingPool,
	RoleSecret,
	Routing,
	DirectTlsTransport,
	ServedClock,
	ServedDecoder,
	ServedLogin,
	ServedRole,
	ServedRoles,
	Transport,
	UnixSocketTransport,
	Verify,
	WebSocketTransport
} from "#adapter/types/layer.ts"
export { timerMaxMs, timerMinMs } from "#adapter/connection/config.ts"
export { startupUserFor } from "#adapter/connection/routing.ts"
export { readServedFile, rolePrefixOf, servedLogin } from "#adapter/served/served.ts"
export {
	maxRolePrefixBytes,
	type RolePrefix,
	type RolePrefixFault,
	rolePrefixFaultText,
	type RoleSpace
} from "#compiler/plan/runtime.ts"
export type {
	ServedChange,
	ServedFile,
	ServedMember,
	ServedRead,
	ServedVariants
} from "#compiler/plan/serve.ts"

export const DbLayer: DbLayerConstructor = {
	make: <const L extends AnyLogin, const C extends ServedClock>(
		config: DbConfig<L> & { readonly login: ServedLogin<L, C> }
	): Layer.Layer<DbLayerOf<L, C>, OpenError, LiveOf<L>> => servedLayer(config)
}

/**
 * LiveSource.layer(config): an installation's live source for the process, built once per process per installation and
 * provided to every DbLayer of a login of it that serves a read, which requires it (LiveOf): the connection of the
 * installation's decoder login, the served login's `decoder`, whose PostgreSQL role `roleNameOf(login.decoder,
 * connection)` names and whose `password`, called with that role, is its credential, and a served login of the installation that serves a
 * read. It connects nothing until a Db's first watch; from then on, for its scope, it holds one listening session of
 * the decoder login and the process's candidacy for the installation's live leader, which every layer it serves shares.
 */
export const LiveSource: LiveSourceConstructor = {
	layer: <const L extends AnyLogin>(
		config: LiveSourceConfigShape<L>
	): Layer.Layer<LiveSourceService<LoginBase<L>>, OpenError> => liveSourceLayer(config)
}
