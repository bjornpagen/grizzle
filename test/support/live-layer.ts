import { Effect, Layer, type Redacted, Ref, Scope } from "effect"
import { CredentialRefused } from "#adapter/errors/credential.ts"
import type { OpenError } from "#adapter/errors/execution.ts"
import { DbLayer, LiveSource } from "#adapter/public/layer.ts"
import type {
	ConnectionPassword,
	DbConfigShape,
	DbConnection,
	DbLayerOf,
	LiveOf,
	LiveSourceService,
	LoginBase,
	ServedClock,
	ServedDecoder,
	ServedLogin
} from "#adapter/types/layer.ts"
import type { AnyLogin } from "#compiler/public/schema.ts"
import type { Installed } from "#test/support/install-migrate.ts"
import type { SubstrateShape } from "#test/support/substrate/substrate.ts"

/**
 * The live source every DbLayer of a test or a bench is given (adapter types/layer.ts LiveOf): LiveSource.layer over the
 * layer's own connection (its driver, its transport, its database and its role prefix) as the
 * installation's decoder login, built beside the login's layer. A login whose served file holds no live source gets
 * the source of no source, which connects nothing and never reads its credential, so every site gives one alike; a
 * site whose layer reads through a tap (test/support/wire-tap.ts) so reads its source's sessions too.
 */

/**
 * A login's DbLayer, of a file of the clock C, with its installation's live source given: what it still requires, none
 * for a known login.
 */
export type SourcedLayer<L, C extends ServedClock> = Layer.Layer<
	DbLayerOf<L, C>,
	OpenError,
	Exclude<LiveOf<L>, LiveSourceService<LoginBase<L>>>
>

/** The decoder credential of a file that holds no live source: never asked for, and the defect of asking. */
const noDecoder =
	(name: string): ConnectionPassword =>
	() =>
		Effect.die(new Error(`login ${name}'s installation holds no live source, so no decoder`))

/**
 * DbLayer.make of `config`, given the LiveSource.layer of its login over its own connection as the decoder login,
 * whose credential over the network `decoder` gives, read only when the source first connects, at its process's first
 * watch; over a Unix socket or a WebSocket the decoder signs in as the account at the socket's end, with no password.
 */
const sourced = <const L extends AnyLogin, const C extends ServedClock>(
	config: DbConfigShape<NoInfer<L>> & { readonly login: ServedLogin<L, C> },
	decoder: ConnectionPassword
): SourcedLayer<L, C> => {
	const target = {
		driver: config.driver,
		database: config.database,
		...(config.rolePrefix === undefined ? {} : { rolePrefix: config.rolePrefix })
	}
	const transport = config.transport
	const connection = ((): DbConnection => {
		switch (transport.kind) {
			case "directTls":
				return { ...target, transport, password: decoder }
			case "webSocket":
				return { ...target, transport }
			case "unixSocket":
				return { ...target, transport }
		}
	})()
	return Layer.provide(
		DbLayer.make(config),
		LiveSource.layer({ ...connection, login: config.login })
	)
}

/**
 * The DbLayer of `config`'s login over `installed`, given its installation's live source, the decoder's credential read
 * off the installation (install-migrate.ts Installed decoder) only when the source first connects, so a login whose
 * served file names no decoder (ServedLogin decoder) never asks for it: what a test serves a login of an installed
 * schema with.
 */
export const sourcedDbLayer = <const L extends AnyLogin, const C extends ServedClock>(
	installed: Installed,
	config: DbConfigShape<NoInfer<L>> & { readonly login: ServedLogin<L, C> }
): SourcedLayer<L, C> => {
	const decoder: ServedDecoder = config.login.decoder
	return sourced(
		config,
		decoder.kind === "none"
			? noDecoder(config.login.name)
			: () => Effect.sync(() => installed.decoder().password)
	)
}

/**
 * The decoders of a site that holds the substrate but no Installed: each decoder login's credential issued by the
 * substrate the first time a layer asks for it, in `scope`, the installation's, and held for every later layer, since
 * each issue sets the role a new password and its finalizer drops the role.
 */
export const decodersIn = (
	substrate: SubstrateShape,
	scope: Scope.Scope
): Effect.Effect<ConnectionPassword> =>
	Effect.map(
		Ref.make<ReadonlyMap<string, Redacted.Redacted>>(new Map()),
		(issued) => (role) =>
			Effect.gen(function* () {
				const held = (yield* Ref.get(issued)).get(role)
				if (held !== undefined) {
					return held
				}
				const credentials = yield* substrate.login(role).pipe(
					Scope.provide(scope),
					Effect.mapError((cause) => new CredentialRefused({ cause }))
				)
				yield* Ref.update(issued, (all) => new Map([...all, [role, credentials.password]]))
				return credentials.password
			})
	)

/**
 * The DbLayer of `config`'s login, given the live source of the installation its served file names: its decoder login,
 * the served login's `decoder`, its credential `decoderOf`'s for the role grizzle signs it in as, asked for only when
 * the source first connects; a login that serves no read names no
 * decoder, and its source never asks.
 */
export const servedSourcedLayer = <const L extends AnyLogin, const C extends ServedClock>(
	decoderOf: ConnectionPassword,
	config: DbConfigShape<NoInfer<L>> & { readonly login: ServedLogin<L, C> }
): SourcedLayer<L, C> => {
	const decoder: ServedDecoder = config.login.decoder
	return sourced(config, decoder.kind === "none" ? noDecoder(config.login.name) : decoderOf)
}

/**
 * The decoders of a layer built offline, by a unit test that never connects: its live source never asks a decoder's
 * credential, and asking is the defect.
 */
export const offlineDecoders: ConnectionPassword = () =>
	Effect.die(
		new Error("a layer built offline connects nothing, so its live source asks no decoder")
	)
