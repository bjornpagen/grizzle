import { Effect, Layer, Record as Rec, Result, type Scope } from "effect"
import {
	connectionRole,
	faultAt,
	liveSourceSettings,
	type ParsedConnection,
	type SettingPath
} from "#adapter/connection/config.ts"
import { readHost } from "#adapter/engine.ts"
import { OpenError } from "#adapter/errors/execution.ts"
import type { SettingFault } from "#adapter/errors/failures.ts"
import { liveSourceKey } from "#adapter/live/layer.ts"
import { fanoutSource } from "#adapter/live/listen.ts"
import {
	type LiveRegistry,
	makeSubscriptions,
	unsourcedRegistry
} from "#adapter/live/subscriptions.ts"
import {
	configLayer,
	loginConnection,
	parsedConfig,
	readServedLogin,
	refusedConfig
} from "#adapter/pool/served.ts"
import type { LoginBase, LiveSourceConfigShape, LiveSourceService } from "#adapter/types/layer.ts"
import type { AnyLogin } from "#compiler/plan/common.ts"
import { armingSlotOf, liveSlotOf, slotCommand } from "#compiler/plan/runtime.ts"
import type { ServedLive, ServedSession } from "#compiler/plan/serve.ts"

/**
 * LiveSource.layer: an installation's live source for the process, one per installation, which every DbLayer of a
 * login of it that serves a read requires (types/layer.ts LiveOf). Its config is the connection of the installation's
 * decoder login, its `password` that login's credential over the network (over a Unix socket, the account the kernel
 * names is), and a served login of the installation, whose file carries the
 * installation's live source where the login serves a read. It is parsed once, where it is given; one no connection can
 * use fails the layer at stage config. Over a login that serves no read it holds no source: no layer that needs one
 * needs it, so a program may provide it wherever it provides a layer, and a read registered on it ends `failed`.
 *
 * Building the layer connects nothing: it builds the registry (live/subscriptions.ts) over the installation's fan-out
 * (live/listen.ts), whose listening session and candidacy for the installation's leader, both the decoder login's,
 * start at the first watch of any layer it serves and end with its scope.
 *
 * A LiveSource config parsed: its connection, and its installation's base, live source and sessions' texts.
 */
interface ParsedLive extends ParsedConnection {
	readonly base: string
	readonly source: ServedLive
	readonly session: ServedSession
}

/** The block a LiveSource config's settings sit in, as a refusal names their paths. */
const liveConfig: SettingPath = ["LiveSource"]

const loginRefused: SettingFault = faultAt(liveConfig, "login", { kind: "servedLogin" })

/**
 * The config's served login, read once at the boundary as DbLayer.make's is (pool/served.ts readServedLogin): its
 * base, its file's live source and its sessions' texts.
 */
const liveLogin = <L extends AnyLogin>(
	config: LiveSourceConfigShape<L>
): Result.Result<Pick<ParsedLive, "base" | "source" | "session">, SettingFault> =>
	readHost(loginRefused, () =>
		Result.map(readServedLogin(config.login, loginRefused), (read) => ({
			base: read.base,
			source: read.file.live,
			session: read.file.session
		}))
	)

/** A LiveSource config, parsed once (pool/served.ts parsedConfig); a refusal is OpenError{stage: "config"}. */
const parseLiveConfig = <L extends AnyLogin>(
	config: LiveSourceConfigShape<L>
): Result.Result<ParsedLive, OpenError> =>
	parsedConfig(config, liveConfig, liveSourceSettings, () => liveLogin(config))

/**
 * The live source in the layer's scope: over a login that serves a read, the decoder login's connection, its role the
 * live source's stem under the config's role space and its slot the stem's in the config's database (core/identity.ts
 * liveSlotOf), the fan-out's source over it with the candidacy each
 * process runs, and the registry over the source; over a login that serves none, the registry that holds no source
 * (live/subscriptions.ts unsourcedRegistry), which connects nothing and never reads the credential, so a generic program may
 * provide it where no layer needs it.
 */
const makeLiveSource = (
	parsed: ParsedLive
): Effect.Effect<LiveRegistry, OpenError, Scope.Scope> => {
	const source = parsed.source
	switch (source.kind) {
		case "none":
			return Effect.succeed(unsourcedRegistry)
		case "source":
			return Effect.gen(function* () {
				const decoder = yield* connectionRole(parsed, liveConfig, source.stem).pipe(
					Result.mapError(refusedConfig),
					Effect.fromResult
				)
				const slot = liveSlotOf(source.stem, parsed.database)
				const fanout = yield* fanoutSource({
					decoder: loginConnection(parsed, decoder),
					session: parsed.session,
					source,
					slot,
					armingSlot: armingSlotOf(slot),
					armSlot: slotCommand(source.arm.slot, armingSlotOf(slot)),
					alterSlot: slotCommand(source.alterSlot, slot),
					dropSlot: slotCommand(source.dropSlot, slot),
					start: slotCommand(source.start, slot),
					tables: new Map(Rec.toEntries(source.tables))
				})
				return yield* makeSubscriptions(fanout)
			})
	}
}

/**
 * The LiveSource layer of a config (see the header): the config parsed once, where LiveSource.layer is given it; then,
 * each time the layer is built, its refusal, the process environment its sessions would start in, then the source
 * built in the layer's scope, under its installation's base's key.
 */
export const liveSourceLayer = <const L extends AnyLogin>(
	config: LiveSourceConfigShape<L>
): Layer.Layer<LiveSourceService<LoginBase<L>>, OpenError> =>
	configLayer(parseLiveConfig(config), (parsed) =>
		Layer.effect(
			liveSourceKey<LiveSourceService<LoginBase<L>>>(parsed.base),
			makeLiveSource(parsed)
		)
	)
