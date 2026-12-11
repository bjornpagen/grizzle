import { Array as Arr, Data, Effect, Result } from "effect"
import { changeCall } from "#adapter/apply/collect.ts"
import { fitWrite, hostRejection, inputApplyError, runWrite } from "#adapter/apply/run.ts"
import { dbChangeFrame, type ServedDbContext } from "#adapter/db/context.ts"
import { fromEngine } from "#adapter/engine.ts"
import { type ApplyError, ExecutionFailure, TransportFailure } from "#adapter/errors/execution.ts"
import { type SnapshotCompiled, snapshotCompiled } from "#adapter/served/compile.ts"
import { generationOver, type OwnFlight } from "#adapter/served/flights.ts"
import { boundReads, type CompiledEntry } from "#adapter/served/forms.ts"
import { builtLogin, type LayerRole, ownLoginOver } from "#adapter/served/login.ts"
import { installationWitness } from "#adapter/served/refusals.ts"
import type { RoleContext } from "#adapter/served/role.ts"
import { transactionFrameClock } from "#adapter/wire/batch.ts"
import { leaseRefused } from "#adapter/wire/pool.ts"
import { lawsAbove } from "#adapter/witness/keylaw.ts"
import { type CompileError, isCompileError } from "#compiler/core/errors.ts"
import type { WriteOutcome } from "#compiler/live/index.ts"
import { type ClockSource, codeNames, defect, Engine } from "#compiler/plan/common.ts"
import { type RowDecoder, transactionClock } from "#compiler/plan/common.ts"
import { ownCheck, templateFor } from "#compiler/plan/read.ts"
import { generationStatementsText } from "#compiler/sql/print.ts"
import type { AnyLoginRole } from "#compiler/types/schema/world.ts"
import { joined } from "#test/support/chunked.ts"
import { leaseOf, testDeadline } from "#test/support/deadline.ts"
import type { Installed } from "#test/support/install-migrate.ts"
import { TransactionRolledBack } from "#test/support/substrate/errors.ts"
import type { SqlError } from "#test/support/pg.ts"
import { snapshotValue } from "#test/support/snapshot-json.ts"
import { Substrate } from "#test/support/substrate/substrate.ts"

/**
 * A role's compilation context as the one compile `grizzle generate` commits reads it, for the suites that compile a
 * program at run time and run its compiled form on a served Db (the write oracle's optimized and conservative
 * realizations): what a served Db never holds, since it runs only the programs its served file carries.
 *
 * A role whose login no login(...) built, or that its login does not hold, is a defect of the suite's setup.
 */
export class RoleSetupError extends Data.TaggedError("RoleSetupError")<{ readonly what: string }> {}

/**
 * The compilation context of `role`, a role of the login `compiled` compiled under its snapshot alone, for programs a
 * test or a bench compiles through it at run time (adapter/served/role.ts RoleContext): its role and artifacts, a query compiled
 * against them (program/template.ts templateFor), its installation's witness decoding under the laws above the
 * snapshot's level, the bind context of its codes, `clock`, the resolver its reads reach through and the borrow facts a
 * ChangeSet compiled now is proved over and ranked under. A served compile's own programs need none of it, so none of it is the compile's.
 */
export const roleContextOf = (
	compiled: SnapshotCompiled,
	role: LayerRole,
	clock: ClockSource
): RoleContext => {
	const { schema, artifacts } = role
	const changes = compiled.changes.get(schema.desc.name)
	if (changes === undefined) {
		defect(`the change compile of role ${schema.desc.name}, a role of its login`)
	}
	return {
		schema,
		declared: schema.desc.base.name,
		role: schema.desc,
		artifacts,
		compile: (query, request) =>
			Engine.map(templateFor(query, schema, artifacts, request, ownCheck), (template) => ({
				compiled: template,
				artifacts
			})),
		witness: installationWitness(artifacts, lawsAbove(compiled.snapshot)),
		bind: { names: codeNames(artifacts.names.codes) },
		clock,
		resolve: role.resolve,
		borrows: {
			login: compiled.login.name,
			installation: compiled.installation,
			order: compiled.snapshot.derived.borrows.order,
			names: changes.names
		},
		flight: {
			installation: {
				root: compiled.snapshot.base[0],
				levels: [
					...compiled.snapshot.base,
					...Arr.map(compiled.snapshot.above, (level) => level.schema)
				],
				fingerprint: compiled.snapshot.fingerprint,
				grants: { kind: "inProcess" }
			},
			login: compiled.login.name,
			role: schema.desc.name,
			grantee: role.theory,
			planAdvice: compiled.snapshot.planAdvice
		}
	}
}

/**
 * `role` as the one compile `grizzle generate` commits reads it (adapter/served/compile.ts snapshotCompiled): its
 * login's base owned, the snapshot `installed` reached read over the base's level as that compile reads it, the
 * installation's artifacts planned from what the snapshot records over every relation (adapter/served/login.ts
 * artifactsUnder), its parameters cast to the types the snapshot records the installation installs (ParamSource
 * `recorded`), and the login's roles compiled over them, its own workload left out: that compile's own, of the login
 * with no workload. A program the suite compiles through the role
 * casts a parameter only to a type the installation installs, or is refused as UninstalledDomain where it compiles, so
 * the installation must plan the parameter types of every program the suite runs, as it does where its login serves
 * them as its workload (install-migrate.ts installGenerated).
 */
export const servedRoleContext = (
	installed: Installed,
	role: AnyLoginRole
): Effect.Effect<RoleContext, CompileError | RoleSetupError> =>
	Effect.gen(function* () {
		const login = builtLogin(role.login)
		if (login === undefined) {
			return yield* new RoleSetupError({ what: "a role of no login login(...) built" })
		}
		const base = yield* fromEngine(login.base.content.owned())
		const owned = yield* fromEngine(ownLoginOver(login, base))
		const compiled = yield* Effect.mapError(
			snapshotCompiled(
				{ login: { ...login, workload: [] }, owned },
				snapshotValue(installed.snapshot, installed.installation),
				transactionClock
			),
			(refused) =>
				isCompileError(refused.error)
					? refused.error
					: new RoleSetupError({ what: `the login's compile: ${refused.error._tag}` })
		)
		const found = Arr.findFirst(compiled.roles, (r) => r.schema.desc.name === role.role.name)
		return found._tag === "Some"
			? roleContextOf(compiled, found.value, transactionClock)
			: yield* new RoleSetupError({ what: `the login holds no role ${role.role.name}` })
	})

/**
 * One application of a compiled ChangeSet on a served Db's context, its read-backs decoded by `decoder`: its inputs
 * readied on the host, a same-key pair the host already refuses its InvariantRejected before any SQL, else its
 * one transaction on a session of the Db's pool, as a served change member's once runs its loaded entry
 * (adapter/db/handles.ts changeApplication). The write oracle runs its optimized and conservative realizations through
 * it, each compiled at run time.
 */
export const runEntry = <R>(
	ctx: ServedDbContext,
	entry: CompiledEntry,
	params: unknown,
	decoder: RowDecoder<R>
): Effect.Effect<WriteOutcome<R, string>, ApplyError> =>
	Effect.gen(function* () {
		const reads = boundReads(entry, decoder)
		if (Result.isFailure(reads)) {
			return yield* new ExecutionFailure({ reason: reads.failure })
		}
		const call = yield* Effect.mapError(
			changeCall("the suite's ChangeSet", entry, params),
			inputApplyError
		)
		const fitted = yield* fitWrite(
			dbChangeFrame(ctx, entry.program.immediate, entry.program.advice, transactionFrameClock),
			entry,
			call,
			reads.success,
			ctx.wire
		)
		if (fitted.kind === "rejected") {
			return yield* hostRejection(fitted)
		}
		return yield* leaseOf(ctx.pool).pipe(
			Effect.mapError(leaseRefused((reason) => new TransportFailure({ reason }))),
			Effect.flatMap((session) =>
				Effect.flatMap(testDeadline, (deadline) => runWrite(session, deadline, fitted))
			),
			Effect.scoped
		)
	})

/**
 * `flight`, a write compiled now as the one flight of a generation of its own (served/flights.ts OwnFlight), installed
 * in `installed` as `grizzle migrate` installs a generation, before a suite runs the write: its generation named again
 * with the writer's grants folded over the installation's statements (GenerationGrants `folded`), which no part of G
 * is, so it is the generation the call names (a defect otherwise); then, as the migration identity on one backend in one
 * transaction, under an advisory lock of G, its statements, where its schema `gf_<G>` stands not yet: so two writes
 * compiled alike, or one run again, install it once.
 */
export const installOwnFlight = (
	installed: Installed,
	flight: OwnFlight
): Effect.Effect<void, CompileError | SqlError | TransactionRolledBack, Substrate> =>
	Effect.gen(function* () {
		const generation = yield* fromEngine(
			generationOver(
				{
					...flight.installation,
					grants: { kind: "folded", statements: installed.installation.statements }
				},
				[{ flights: [flight.source] }]
			)
		)
		if (generation.schema !== flight.call.schema) {
			defect(
				`the generation installed for flight ${flight.call.fn} is the one its call names: ${generation.schema}, called as ${flight.call.schema}`
			)
		}
		const substrate = yield* Substrate
		yield* Effect.scoped(
			Effect.gen(function* () {
				const pinned = yield* substrate.admin.pin
				yield* pinned.query("BEGIN", [])
				yield* Effect.onError(
					Effect.gen(function* () {
						yield* pinned.query("SELECT pg_advisory_xact_lock(hashtextextended($1, 0))", [
							generation.generation
						])
						const standing = yield* pinned.query(
							"SELECT (to_regnamespace($1) IS NOT NULL)::text AS standing",
							[generation.schema]
						)
						if (standing.rows[0]?.["standing"] !== "true") {
							for (const statement of generation.statements) {
								yield* pinned.query(joined(generationStatementsText([statement])), [])
							}
						}
					}),
					() => Effect.ignore(pinned.query("ROLLBACK", []))
				)
				const committed = yield* pinned.query("COMMIT", [])
				if (committed.command !== "COMMIT") {
					return yield* new TransactionRolledBack({
						label: `the install of ${generation.schema}`,
						command: committed.command
					})
				}
			})
		)
	})
