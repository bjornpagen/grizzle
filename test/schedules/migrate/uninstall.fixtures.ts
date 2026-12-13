/** What uninstall.test.ts reads: the installation each case races, the turns of its two sessions and its schedules. */

import { assert, defined } from "@bjornpagen/testing/assert"
import { element, type Gen, int } from "@bjornpagen/testing/gen"
import { Effect, Exit, Fiber, Option, Queue, type Scope } from "effect"
import { ConnectionLost, ServerError, unsaid } from "#adapter/errors/failures.ts"
import { applyOnSession, checkDriftOf } from "#adapter/migrate/apply.ts"
import type { MigrateError } from "#adapter/migrate/errors.ts"
import type { MigrationTarget } from "#adapter/migrate/input.ts"
import type { MigrationSession } from "#adapter/migrate/session.ts"
import { installationRoles, uninstallOnSession } from "#adapter/migrate/uninstall.ts"
import { identifierOf, identity, internalsSchema } from "#compiler/core/identity.ts"
import { sqlstates } from "#compiler/core/sqlstate.ts"
import { int4 } from "#compiler/public/fields.ts"
import { login, relation, role, schema } from "#compiler/public/schema.ts"
import { ordinarySession, ambientOwner } from "#test/support/ambient.ts"
import { Id } from "#test/support/ids.ts"
import { generatedDraft, noPlaceholders } from "#test/support/install-migrate.ts"
import { parsedSchemaName } from "#test/support/kernel/naming.ts"
import { fromEmpty, noDeclarations } from "#test/support/migrate/kit.ts"
import { noLockWait } from "#test/support/migrate/lock-wait.ts"
import {
	migrationConnection,
	openMigrator,
	committedOf,
	parsedTarget
} from "#test/support/pg/migrate/support.ts"
import { Substrate } from "#test/support/substrate/substrate.ts"

/** The two commands a case races: `grizzle migrate`'s first install of the installation, and `grizzle uninstall` of it. */
type Actor = "migrate" | "uninstall"

/**
 * The steps each command takes when nothing refuses it, each one flight (adapter/migrate/session.ts): the migrate's
 * survey, its files' transactions (the first install's drafted folder, uninstallRace's), its logins' sign-in (one
 * transaction on its copying session, adapter/migrate/sign-in.ts applySignIns), its drift check's three flights, the
 * record of its proofs, its statement of the sizes of the tables counted empty (adapter/migrate/apply.ts sizesUnknown)
 * and the release of its apply lock; the uninstall's first step (its apply lock, the
 * cluster's roles and the publications), its read of the schemas, its transaction, which it sends only where the
 * installation holds something to drop, and the release of its lock. A case asserts that a command that ran unrefused
 * took exactly its steps, the uninstall at most, so the box stays every interleaving as the runner changes.
 */
const stepsOf: { readonly [A in Actor]: number } = { migrate: 11, uninstall: 4 }

/**
 * An order of the two commands' steps, as the decisions a drawn schedule makes: at each step where both commands have
 * a step left, 0 for the migrate's, 1 for the uninstall's. Each interleaving of stepsOf's steps is one value, so an
 * exhaustion runs each once.
 */
export const schedules: Gen<ReadonlyArray<number>> = (source) => {
	let migrate = stepsOf.migrate
	let uninstall = stepsOf.uninstall
	const decisions: Array<number> = []
	while (migrate > 0 && uninstall > 0) {
		const at = source.draw(int(0, 1))
		decisions.push(at)
		if (at === 0) {
			migrate--
		} else {
			uninstall--
		}
	}
	return decisions
}

/** A command's turns: it says it has a step to take, or that it ended, and waits for its go before each step. */
interface Turns {
	readonly ready: Queue.Queue<"step" | "done">
	readonly go: Queue.Queue<void>
}

/**
 * `m`, each of whose steps waits for its turn first (`turns`): one step per call, a flight or, for the drift check's
 * transaction over two flights, the call's two, so no step of another command runs inside one.
 */
const gated = (m: MigrationSession, turns: Turns): MigrationSession => {
	const turn = Effect.andThen(Queue.offer(turns.ready, "step"), Queue.take(turns.go))
	return {
		installation: m.installation,
		signIns: {
			signIn: m.signIns.signIn,
			copying: Effect.map(m.signIns.copying, (copying) => ({
				transaction: (steps) => Effect.andThen(turn, copying.transaction(steps))
			}))
		},
		apart: (statements) => Effect.andThen(turn, m.apart(statements)),
		alongside: (apart, first, then, transaction) =>
			Effect.andThen(turn, m.alongside(apart, first, then, transaction)),
		transaction: (statements) => Effect.andThen(turn, m.transaction(statements))
	}
}

/** What a command did: its exit, and how many steps it took. */
interface Ran<A> {
	readonly exit: Exit.Exit<A, MigrateError>
	readonly steps: number
}

/** What a case's race did: each command's run, and which of them ended last. */
interface Race {
	readonly migrate: Ran<unknown>
	readonly uninstall: Ran<unknown>
	readonly last: Actor
}

/**
 * Runs `programs` on their gated sessions under `decisions`: each command runs until it waits for its turn; at each
 * point where both wait, the next decision says whose step runs (0 the migrate's), and once one has ended, or the
 * decisions are spent, the other runs on. A step runs alone: the next turn is given only once it ended.
 */
const race = (
	sessions: { readonly [A in Actor]: MigrationSession },
	programs: {
		readonly [A in Actor]: (
			s: MigrationSession
		) => Effect.Effect<unknown, MigrateError, Scope.Scope>
	},
	decisions: ReadonlyArray<number>
): Effect.Effect<Race, never, Scope.Scope> =>
	Effect.gen(function* () {
		const actors: ReadonlyArray<Actor> = ["migrate", "uninstall"]
		const turns = yield* Effect.forEach(actors, () =>
			Effect.map(
				Effect.all([Queue.unbounded<"step" | "done">(), Queue.unbounded<void>()]),
				([ready, go]): Turns => ({ ready, go })
			)
		)
		const turnsOf = (a: Actor): Turns => defined(turns[actors.indexOf(a)], `${a}'s turns`)
		const fibers = yield* Effect.forEach(actors, (a) =>
			programs[a](gated(sessions[a], turnsOf(a))).pipe(
				Effect.scoped,
				Effect.ensuring(Queue.offer(turnsOf(a).ready, "done")),
				Effect.exit,
				Effect.forkScoped
			)
		)
		const state = {
			migrate: yield* Queue.take(turnsOf("migrate").ready),
			uninstall: yield* Queue.take(turnsOf("uninstall").ready)
		}
		const steps = { migrate: 0, uninstall: 0 }
		let last: Actor = "migrate"
		const step = (a: Actor) =>
			Effect.gen(function* () {
				steps[a]++
				yield* Queue.offer(turnsOf(a).go, undefined)
				state[a] = yield* Queue.take(turnsOf(a).ready)
				if (state[a] === "done") {
					last = a
				}
			})
		let next = 0
		while (state.migrate === "step" || state.uninstall === "step") {
			const a: Actor =
				state.migrate !== "step"
					? "uninstall"
					: state.uninstall !== "step"
						? "migrate"
						: (decisions[next++] ?? 0) === 0
							? "migrate"
							: "uninstall"
			yield* step(a)
		}
		const [migrated, uninstalled] = yield* Effect.forEach(fibers, Fiber.join)
		return {
			migrate: { exit: defined(migrated, "the migrate's exit"), steps: steps.migrate },
			uninstall: { exit: defined(uninstalled, "the uninstall's exit"), steps: steps.uninstall },
			last
		}
	})

const Note = relation("Note", { id: Id, n: int4 }, ["id"])

/** The installation under `name`: Note, and the login `desk` with its roles `scribe`, which writes the notes, and `reader`. */
const versionOf = (name: string) => {
	const base = schema(name, [Note], [])
	const scribe = role(
		base,
		"scribe",
		{ Note },
		{ writes: { Note: "insert" }, contexts: [], scope: {} }
	)
	const reader = role(base, "reader", { Note }, { writes: {}, contexts: [], scope: {} })
	return {
		schema: base,
		logins: [
			login(base, "desk", [scribe, reader], {
				connections: 1000,
				sla: { millis: 600_000 },
				workload: []
			})
		]
	}
}

/** Where a case's race left the installation: wholly installed, or wholly gone. */
type Left = "installed" | "gone"

/** What a case reached. */
export type RaceFeature =
	| "the uninstall refused as busy"
	| "the migrate refused as busy"
	| "the uninstall before the migrate"
	| "the migrate before the uninstall"

/**
 * A case: drafts the installation's first install under a name of its own, then races `grizzle migrate` of it against
 * `grizzle uninstall` of it, each on a session of its own as the migration identity, under `decisions` (race). The
 * oracle: each command applies or is refused as busy (ApplyBusy) and nothing else, never both refused; each that ran
 * unrefused took its stepsOf steps; and the installation is left whole or gone, as the commands' outcomes say: gone
 * where the migrate was refused, installed where the uninstall was, else as the one that ended last left it. Whole is
 * the drift check of the snapshot admitting the catalog; gone is no role of the installation in the cluster and none
 * of its schemas in the database.
 */
export const uninstallRace = (decisions: ReadonlyArray<number>) =>
	Effect.gen(function* () {
		const substrate = yield* Substrate
		const name = yield* substrate.schema({ create: false, label: "uninstall_race" })
		const root = identifierOf(identity.schema(parsedSchemaName(name)))
		const drafted = yield* Effect.orDie(
			generatedDraft(
				{ ...versionOf(name), declarations: noDeclarations },
				{ installation: identity.schema(parsedSchemaName(name)), previous: fromEmpty, step: 0 },
				noPlaceholders
			)
		)
		const texts = { snapshot: drafted.snapshot, folders: [drafted.folder] }
		const target = committedOf(texts)
		const installed: MigrationTarget = parsedTarget(texts)
		const owner = yield* ambientOwner(ordinarySession, [root])
		const sessions = {
			migrate: yield* openMigrator(substrate, owner.credentials),
			uninstall: yield* openMigrator(substrate, owner.credentials)
		}
		const raced = yield* race(
			sessions,
			{
				migrate: (s) => applyOnSession(s, [target], noLockWait),
				uninstall: (s) => uninstallOnSession(s, [installed])
			},
			decisions
		)
		const busy = (exit: Exit.Exit<unknown, MigrateError>): boolean =>
			exit.pipe(
				Exit.findErrorOption,
				Option.exists((e) => e.reason._tag === "ApplyBusy")
			)
		for (const a of ["migrate", "uninstall"] as const) {
			const ran = raced[a]
			assert.ok(
				Exit.isSuccess(ran.exit) || busy(ran.exit),
				`the ${a} applies or is refused as busy: ${ran.exit.pipe(Exit.findErrorOption, Option.match({ onNone: () => "", onSome: (e) => e.message }))}`
			)
			if (Exit.isSuccess(ran.exit)) {
				assert.ok(
					a === "migrate" ? ran.steps === stepsOf[a] : ran.steps <= stepsOf[a],
					`the ${a}, unrefused, took its steps: ${ran.steps} of ${stepsOf[a]}`
				)
			}
		}
		assert.ok(!(busy(raced.migrate.exit) && busy(raced.uninstall.exit)), "never both refused")
		const expected: Left = busy(raced.migrate.exit)
			? "gone"
			: busy(raced.uninstall.exit)
				? "installed"
				: raced.last === "uninstall"
					? "gone"
					: "installed"
		/** What a command's run was, as a refusal names it. */
		const described = (ran: Ran<unknown>): string =>
			`${ran.exit.pipe(Exit.findErrorOption, Option.match({ onNone: () => "applied", onSome: (e) => e.reason._tag }))} in ${ran.steps} steps`
		const connection = migrationConnection(substrate, owner.credentials)
		const roles = yield* installationRoles({ connection, targets: [installed] })
		const [standing] = yield* substrate.admin.queryValues(
			"SELECT count(*)::int4 FROM pg_catalog.pg_namespace WHERE nspname = ANY($1::text[])",
			[[root, internalsSchema(root), identifierOf(identity.wholeSchema(root))]]
		)
		const schemas = Number(defined(standing, "the installation's schemas")[0])
		if (expected === "gone") {
			assert.deepEqual(
				[roles, schemas],
				[[], 0],
				"the installation is gone: no role of it in the cluster, none of its schemas in the database"
			)
		} else {
			const drift = yield* Effect.exit(checkDriftOf({ connection, targets: [target] }))
			assert.ok(
				Exit.isSuccess(drift),
				`the installation stands whole, its drift check admitting the catalog (the migrate ${described(raced.migrate)}, the uninstall ${described(raced.uninstall)}): ${drift.pipe(Exit.findErrorOption, Option.match({ onNone: () => "", onSome: (e) => e.message }))}`
			)
		}
		const reached: RaceFeature = busy(raced.uninstall.exit)
			? "the uninstall refused as busy"
			: busy(raced.migrate.exit)
				? "the migrate refused as busy"
				: raced.last === "uninstall"
					? "the migrate before the uninstall"
					: "the uninstall before the migrate"
		return reached
	})

/** How an uninstall's first step loses its connection: its transport fails, or the server ends the session. */
export type LostFeature = "the transport failed" | "the server ended the session"

/** Each way the first step loses its connection, a value of ConnectionLost's `ended` each. */
export const lostWays: Gen<LostFeature> = element<LostFeature>([
	"the transport failed",
	"the server ended the session"
])

/** The connection's loss `way` names. */
const lossOf = (way: LostFeature): ConnectionLost =>
	new ConnectionLost({
		ended:
			way === "the transport failed"
				? { by: "transport" }
				: {
						by: "server",
						error: new ServerError({
							sqlstate: sqlstates.adminShutdown,
							message: "terminating connection due to administrator command",
							routine: unsaid,
							constraint: unsaid,
							schema: unsaid,
							table: unsaid,
							column: unsaid,
							dataType: unsaid,
							detail: unsaid,
							hint: unsaid
						})
					}
	})

/**
 * A case: drafts and migrates the installation under a name of its own, then runs `grizzle uninstall` of it on a
 * session whose first step, the one that tries the apply locks and reads the cluster's roles and the publications
 * under them (apply-lock.ts lockedStep), loses its connection. The oracle: the uninstall is refused as LocksUnread, the
 * step's own reason (no lock's take answered, no role was read), never as an unread namespace; and the installation
 * stands whole, its drift check admitting the catalog.
 */
export const uninstallFirstStepLost = (way: LostFeature) =>
	Effect.gen(function* () {
		const substrate = yield* Substrate
		const name = yield* substrate.schema({ create: false, label: "uninstall_lost" })
		const root = identifierOf(identity.schema(parsedSchemaName(name)))
		const drafted = yield* Effect.orDie(
			generatedDraft(
				{ ...versionOf(name), declarations: noDeclarations },
				{ installation: identity.schema(parsedSchemaName(name)), previous: fromEmpty, step: 0 },
				noPlaceholders
			)
		)
		const texts = { snapshot: drafted.snapshot, folders: [drafted.folder] }
		const target = committedOf(texts)
		const installed: MigrationTarget = parsedTarget(texts)
		const owner = yield* ambientOwner(ordinarySession, [root])
		const migrator = yield* openMigrator(substrate, owner.credentials)
		yield* applyOnSession(migrator, [target], noLockWait).pipe(Effect.scoped, Effect.orDie)
		const session = yield* openMigrator(substrate, owner.credentials)
		const lost: MigrationSession = {
			...session,
			apart: () => Effect.fail(lossOf(way))
		}
		const refused = yield* uninstallOnSession(lost, [installed]).pipe(Effect.scoped, Effect.flip)
		assert.equal(
			refused.reason._tag,
			"LocksUnread",
			`the uninstall whose first step lost its connection is refused by that step's reason: ${refused.message}`
		)
		const connection = migrationConnection(substrate, owner.credentials)
		const drift = yield* Effect.exit(checkDriftOf({ connection, targets: [target] }))
		assert.ok(
			Exit.isSuccess(drift),
			"the installation stands whole, its drift check admitting the catalog"
		)
		return way
	})
