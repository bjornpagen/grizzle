/**
 * A pool keeps every session it opened, warm, for its layer's life: an application that builds a login's layer once
 * and opens a Db per request, as one Vercel Fluid instance serves its requests, pays a session's connection and its
 * first plan of each statement once, never again after a pause between requests (packages/grizzle/src/adapter/wire/
 * pool.ts makePool, its pg Pool built with an idle timeout of 0, pg's "never").
 *
 * Each case: a fresh clone of one mutable relation, whose login serves a put and a read; the clone's backends counting
 * every statement's plans (pg_stat_statements, for the database alone); the login's layer built once, a pool of two
 * sessions over a transport that counts its sockets; then bursts of requests, one at a time, two at once, two after
 * one or one after two, each burst after a pause at least the least delay a Node timer waits, every request a Db.open of
 * its own on the layer and one call of the case's program.
 *
 * Oracle: the sockets the transport opened and closed, and PostgreSQL's pg_stat_statements: no session closes while the
 * layer lives; a burst opens sessions only past those open, never past the pool's two; it plans exactly its new
 * sessions times a session's first call, so a request on a session that ran the program before plans nothing; and no
 * statement is planned more often than the sessions the layer opened, each prepared once a session.
 */

import type { Reached } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect, Formatter } from "effect"
import {
	type IdleCloseFeature,
	idleCloseGen,
	type ReapFeature,
	reapGen,
	runIdleClose,
	runReap,
	runShare,
	runVisits,
	type ShareFeature,
	shareGen,
	visitsGen,
	type WarmFeature,
	warmTemplate
} from "#test/pg/adapter/warm-pool.fixtures.ts"
import { bounded } from "#test/support/deadline.ts"
import { Substrate } from "#test/support/substrate/substrate.ts"

/**
 * Db.open per request on one layer, with pauses between requests, opens no session it opened before, closes none, and
 * plans each program once per session.
 */
export const dbOpenPerRequestWithPausesOpensNoSessionTwiceClosesNoneAndPlansEachProgramOncePerSession =
	property.exhaust(finite(visitsGen), {
		needs: { fixture: Substrate.fresh(warmTemplate) },
		situations: [
			"put one at a time",
			"put two at once",
			"put two after one",
			"put one after two",
			"read one at a time",
			"read two at once",
			"read two after one",
			"read one after two",
			"a burst after a pause opened no session",
			"a burst past the open sessions opened only the ones it lacked"
		] satisfies ReadonlyArray<Reached<WarmFeature>>,
		check:
			({ fixture }, c: Case<WarmFeature>) =>
			(visits) =>
				fixture.pipe(
					Effect.flatMap((taken) => runVisits(taken, visits, c)),
					Effect.scoped,
					bounded
				),
		oracle: {
			kind: "postgresql",
			name: "the sockets the layer's transport opened and closed, and pg_stat_statements' plans of the clone's statements around each burst"
		},
		box: "a put or a read, called by bursts one at a time, two at once, two after one and one after two, each after a pause, every request a Db.open of its own on one layer with a pool of two",
		show: Formatter.format,
		kept: [],
		kills: [
			{
				file: "packages/grizzle/src/adapter/wire/pool.ts",
				original: "\t\t\tidleTimeoutMillis: 0\n",
				replacement: "\t\t\tidleTimeoutMillis: 1\n",
				why: "The pool closes a session idle for a millisecond, as it closed one idle past the caller's idleTimeoutMs: the request after a pause opens a new session and plans its program again."
			},
			{
				file: "packages/grizzle/src/adapter/wire/pool.ts",
				original: '\t\t\t\tgiveBack(client, session.state() !== "open")\n',
				replacement: "\t\t\t\tgiveBack(client, true)\n",
				why: "Every release closes its session: each request opens a connection of its own and plans its program again, as a pool per request would."
			},
			{
				file: "packages/grizzle/src/adapter/wire/session.ts",
				original: "\tname: query.text.name,\n",
				replacement: "",
				why: "A served statement runs as the unnamed statement: no session keeps it, so every call plans it again."
			}
		]
	})

/**
 * A pooled session its server ended while its client heard nothing, as a frozen instance hears nothing, is replaced
 * before a call's first statement: the pool probes a session silent past its reap window, finds it dead before anything
 * of the call is sent, and opens another, so the call answers neither commitUnknown nor transport; and a warm call
 * sends no probe (wire/pool.ts makePool, its header's Reap). A pooled session its server ended while it sat idle and
 * its client heard it, as PlanetScale closes a connection after 24 hours, is replaced alike: pg's Pool drops the closed
 * client, whose `error` the pool hears and wants nothing of, and the pool opens another.
 *
 * Each case: a fresh clone whose sessions each get a reap window of 2,000 ms, the login's layer over a proxy that plays
 * the frozen client (warm-pool.fixtures.ts FreezingProxy), and a put or a read called on a new session, at once again,
 * then once more after its backend was terminated: unheard, the proxy froze the session's link and the window passed
 * first; heard, the backend's FATAL and close reached the client, which closed its end.
 *
 * Oracle: the call's own answer, pg_stat_statements' calls of the reap window's read, the backends pg_stat_activity
 * lists for the login, and the connections the proxy opened and reset.
 */
export const aPooledSessionItsServerEndedHeardOrUnheardIsReplacedBeforeACallsFirstStatementAndAWarmCallSendsNoProbe =
	property.exhaust(finite(reapGen), {
		needs: { fixture: Substrate.fresh(warmTemplate) },
		situations: [
			"put after its session's server ended it unheard",
			"read after its session's server ended it unheard",
			"put after its session's server ended it heard",
			"read after its session's server ended it heard"
		] satisfies ReadonlyArray<Reached<ReapFeature>>,
		check:
			({ fixture }, c: Case<ReapFeature>) =>
			(reap) =>
				fixture.pipe(
					Effect.flatMap((taken) => runReap(taken, reap, c)),
					Effect.scoped,
					bounded
				),
		oracle: {
			kind: "postgresql",
			name: "the third call's answer, pg_stat_statements' calls of the reap window's read, the login's backends and the proxy's connections"
		},
		box: "a put and a read, each called on a new session, again at once, and once more after its server ended it, unheard past its reap window or heard as it sat idle",
		show: Formatter.format,
		kept: [],
		kills: [
			{
				file: "packages/grizzle/src/adapter/wire/pool.ts",
				original:
					"\t\t\t\t\tconst due = known === undefined || silentBetween(known.taken, taken) >= known.window\n",
				replacement: "\t\t\t\t\tconst due = known === undefined\n",
				why: "No session is probed after its first lease: the call after its server ended it unheard goes out on the dead session, its COMMIT with it, and answers commitUnknown, a read transport."
			},
			{
				file: "packages/grizzle/src/adapter/wire/pool.ts",
				original:
					"\t\t\t\t\tconst due = known === undefined || silentBetween(known.taken, taken) >= known.window\n",
				replacement: "\t\t\t\t\tconst due = true\n",
				why: "Every lease probes its session: the warm call sends the window's read again, a round trip a warm call never pays."
			}
		]
	})

/**
 * A layer's pool opens at most its share of the login's connections, which its served file carries and the server holds
 * as the login's CONNECTION LIMIT, whatever the caller's burst: a kept pool, one of `instances` processes,
 * ⌊connections ÷ instances⌋; a closing pool, one (adapter/pool/served.ts sessionBounds, wire/pool.ts boundOf). No client
 * states a number of its own: a burst past the share waits for a session, and every call answers.
 *
 * Each case: a fresh clone, the login's CONNECTION LIMIT read from pg_roles beside its served file's connections, the
 * login's layer built with a kept pool of 1,000, 500, 300 or 250 instances (shares of one, two, three and four sessions) or a
 * closing pool, over a transport that counts its sockets, and one burst of puts two past the share (three for a closing
 * pool), each a Db.open of its own, at once.
 *
 * Oracle: pg_roles' rolconnlimit for the login, the burst's answers, and the sockets the layer's transport opened.
 */
export const aLayersPoolOpensExactlyItsShareOfTheConnectionsItsServedFileCarriesAndABurstPastItWaits =
	property.exhaust(finite(shareGen), {
		needs: { fixture: Substrate.fresh(warmTemplate) },
		situations: [
			"a kept pool of one session",
			"a kept pool of two sessions",
			"a kept pool of three sessions",
			"a kept pool of four sessions",
			"a closing pool"
		] satisfies ReadonlyArray<Reached<ShareFeature>>,
		check:
			({ fixture }, c: Case<ShareFeature>) =>
			(share) =>
				fixture.pipe(
					Effect.flatMap((taken) => runShare(taken, share, c)),
					Effect.scoped,
					bounded
				),
		oracle: {
			kind: "postgresql",
			name: "pg_roles' connection limit of the login, the burst's answers and the sockets the layer's transport opened"
		},
		box: "a kept pool of 1,000, 500, 300 or 250 instances over a login of 1,000 connections, or a closing pool, and one burst of puts past its share",
		show: Formatter.format,
		kept: [],
		kills: [
			{
				file: "packages/grizzle/src/adapter/pool/served.ts",
				original:
					'\t\t\t\t? Result.succeed({ kind: "kept", max: Math.floor(connections / pool.instances) })\n',
				replacement: '\t\t\t\t? Result.succeed({ kind: "kept", max: connections })\n',
				why: "A kept pool ignores its instances and takes the login's whole limit: a burst past its share opens a session for each request, as a pool of the caller's own size did past the login's limit."
			},
			{
				file: "packages/grizzle/src/adapter/pool/served.ts",
				original:
					'\t\t\t\t? Result.succeed({ kind: "kept", max: Math.floor(connections / pool.instances) })\n',
				replacement:
					'\t\t\t\t? Result.succeed({ kind: "kept", max: Math.ceil(connections / pool.instances) })\n',
				why: "A kept pool's share is rounded up: 300 instances of a login of 1,000 connections each open four, together 1,200 sessions the login does not admit."
			},
			{
				file: "packages/grizzle/src/adapter/wire/pool.ts",
				original: '\t\tcase "closing":\n\t\t\treturn 1\n',
				replacement: '\t\tcase "closing":\n\t\t\treturn 1000\n',
				why: "A closing pool opens a session for each concurrent call of its instance, so one instance's burst holds sessions every other instance of the login needs."
			}
		]
	})

/**
 * A closing pool's idle session is closed within its idleSessionTimeout of its instance's last call, whether its
 * instance runs or is frozen, and a call after is answered on a new session (types/layer.ts ClosingPool): each session
 * starts with idle_session_timeout at the pool's idleSessionTimeout (wire/pool.ts startupOf), so its server ends a
 * frozen instance's session, which its TCP keepalive would hold for 7,875 s at Linux's defaults, and pg's Pool is told
 * the session's reap window, at most that timeout, as its idle timeout, what Vercel's attachDatabasePool keeps a running
 * instance up for. So the login's CONNECTION LIMIT serves every instance that made a call within the timeout, never one
 * idle or frozen past it.
 *
 * Each case: a fresh clone, the login's layer with a closing pool of 1,000 ms over a proxy that plays the instance
 * (warm-pool.fixtures.ts FreezingProxy), a put, the session idle with the instance running or frozen, then a put again.
 *
 * Oracle: pg_stat_activity's backends of the login at every look, the proxy's links and its server's ends, the idle
 * timeout pg's Pool was told, and the puts' answers.
 */
export const aClosingPoolsIdleSessionEndsWithinItsIdleSessionTimeoutRunningOrFrozenAndTheNextCallReconnects =
	property.exhaust(finite(idleCloseGen), {
		needs: { fixture: Substrate.fresh(warmTemplate) },
		situations: [
			"a running instance's idle session closed",
			"a frozen instance's idle session ended by its server"
		] satisfies ReadonlyArray<Reached<IdleCloseFeature>>,
		check:
			({ fixture }, c: Case<IdleCloseFeature>) =>
			(instance) =>
				fixture.pipe(
					Effect.flatMap((taken) => runIdleClose(taken, instance, c)),
					Effect.scoped,
					bounded
				),
		oracle: {
			kind: "postgresql",
			name: "pg_stat_activity's backends of the login, the proxy's links and its server's ends, pg's idle timeout and the puts' answers"
		},
		box: "a closing pool of 1,000 ms, a put, its session idle with its instance running or frozen, then a put again",
		show: Formatter.format,
		kept: [],
		kills: [
			{
				file: "packages/grizzle/src/adapter/wire/pool.ts",
				original: `\t\t\treturn \`\${options} -c idle_session_timeout=\${bounds.idleSessionTimeout}\`\n`,
				replacement: "\t\t\treturn options\n",
				why: "A closing pool's sessions start with no idle_session_timeout: a frozen instance's session stands on its server for its keepalive's 7,875 s, a session of the login's CONNECTION LIMIT no other instance can take."
			},
			{
				file: "packages/grizzle/src/adapter/wire/pool.ts",
				original: "\t\t\t\t\t\tnative.options.idleTimeoutMillis = opened.value.window\n",
				replacement: "",
				why: "pg's Pool is never told the session's window: a running instance never closes its idle session, and its platform's hook holds the process for no idle time."
			}
		]
	})
