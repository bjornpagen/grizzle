import { Array as Arr, Data, Effect, Result } from "effect"
import { changeCall } from "#adapter/apply/collect.ts"
import { fitWrite, hostRejection, inputApplyError, runWrite } from "#adapter/apply/run.ts"
import { dbChangeFrame, type ServedDbContext } from "#adapter/db/context.ts"
import { fromEngine } from "#adapter/engine.ts"
import { type ApplyError, ExecutionFailure, TransportFailure } from "#adapter/errors/execution.ts"
import { type SnapshotCompiled, snapshotCompiled } from "#adapter/served/compile.ts"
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
import { fenceQuery } from "#compiler/plan/migration.ts"
import { ownCheck, templateFor } from "#compiler/plan/read.ts"
import type { AnyLoginRole } from "#compiler/types/schema/world.ts"
import { leaseOf, testDeadline } from "#test/support/deadline.ts"
import type { Installed } from "#test/support/install-migrate.ts"
import { snapshotValue } from "#test/support/snapshot-json.ts"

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
		fence: fenceQuery(artifacts.names.schema)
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
	roleContextOver(role, snapshotValue(installed.snapshot, installed.installation))

/**
 * `role` as the one compile `grizzle generate` commits reads it (`servedRoleContext`) where the installation's plan
 * advice is `absent` (core/advice.ts PlanAdvice): the snapshot `installed` reached stating no advice, so every
 * statement's shape carries its plan (core/advice.ts servedCarrierUnder), as PlanetScale's installations serve it.
 */
export const unadvisedRoleContext = (
	installed: Installed,
	role: AnyLoginRole
): Effect.Effect<RoleContext, CompileError | RoleSetupError> =>
	roleContextOver(
		role,
		snapshotValue({ ...installed.snapshot, planAdvice: "absent" }, installed.installation)
	)

/** `role` compiled as `servedRoleContext` compiles it, over the snapshot.json `snapshot`. */
const roleContextOver = (
	role: AnyLoginRole,
	snapshot: { readonly fingerprint: string }
): Effect.Effect<RoleContext, CompileError | RoleSetupError> =>
	Effect.gen(function* () {
		const login = builtLogin(role.login)
		if (login === undefined) {
			return yield* new RoleSetupError({ what: "a role of no login login(...) built" })
		}
		const base = yield* fromEngine(login.base.content.owned())
		const owned = yield* fromEngine(ownLoginOver(login, base))
		const compiled = yield* Effect.mapError(
			snapshotCompiled({ login: { ...login, workload: [] }, owned }, snapshot, transactionClock),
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
			dbChangeFrame(ctx, entry.program.immediate, transactionFrameClock),
			entry,
			call,
			reads.success,
			ctx.wire
		)
		if (fitted.kind === "rejected") {
			return yield* hostRejection(fitted)
		}
		return yield* leaseOf(ctx.pool).pipe(
			Effect.mapError(
				leaseRefused(ctx.prologue.snapshot, (reason) => new TransportFailure({ reason }))
			),
			Effect.flatMap((session) =>
				Effect.flatMap(testDeadline, (deadline) => runWrite(session, deadline, fitted))
			),
			Effect.scoped
		)
	})
