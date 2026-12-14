import * as Result from "@bjornpagen/grizzle-text/base/result"
import { defined } from "@bjornpagen/testing/assert"
import { Effect } from "effect"
import { fromEngine } from "#adapter/engine.ts"
import { compileServed } from "#adapter/public/compile.ts"
import { atPlace, planRefusal, type ServedRefusal } from "#adapter/served/compile.ts"
import {
	artifactsOver,
	type BuiltLogin,
	builtLogin,
	loginPrograms,
	ownLoginOver
} from "#adapter/served/login.ts"
import type { ServedLogin } from "#adapter/types/layer.ts"
import { CompileError } from "#compiler/core/errors.ts"
import { silentPhases } from "#compiler/core/phase.ts"
import {
	derivedOf,
	finishSnapshot,
	targetState,
	writeRuntimeSnapshot
} from "#compiler/deploy/snapshot/build.ts"
import type { DeploySnapshot } from "#compiler/deploy/snapshot/types.ts"
import { lawChecks } from "#compiler/deploy/snapshot/violation.ts"
import { transactionClock } from "#compiler/ir/clock.ts"
import { type Codebook, firstCodebook } from "#compiler/ir/codes.ts"
import type { WorkloadAccess } from "#compiler/ir/products.ts"
import { servedWorkloadExtension } from "#compiler/physical/access/extension.ts"
import { completeInstallOptions } from "#compiler/physical/complete.ts"
import { namedLogin } from "#compiler/physical/ddl/names.ts"
import type { Installation } from "#compiler/physical/install/compile.ts"
import { type InstallBasis, installBasis, unserved } from "#compiler/physical/install/plan.ts"
import { installationOver } from "#compiler/program/install.ts"
import { RoleViews } from "#compiler/program/workload/change.ts"
import {
	planWorkload,
	type ServedWorkloadPlan,
	servedWorkload
} from "#compiler/program/workload/compile.ts"
import { RoleReaders } from "#compiler/program/workload/reads.ts"
import { type Owned, type OwnedLogin, rostersOf } from "#compiler/schema/own.ts"
import { servedReachOf } from "#compiler/schema/reach.ts"
import type { AccessIndexRequest } from "#compiler/sql/requests.ts"
import type { AnyLogin } from "#compiler/types/schema/world.ts"
import { succeeded } from "#test/support/assert.ts"
import { jsonOf } from "#test/support/chunked.ts"
import { testKey } from "#test/support/kernel/key.ts"
import type { CompileOver } from "#test/support/migrate/kit.ts"
import { fullWorld } from "#test/support/worlds.ts"

/**
 * The served workload `grizzle generate` plans for `owned`, `login`'s base, serving `login`, under the codes `codes`, with
 * no database (cli/generate.ts plannedLogins): the login owned over its base, the basis the installation compiles over,
 * and the plan of the login's workload, whose extension (physical/access/extension.ts servedWorkloadExtension) asks the
 * installation an index for every read its programs' bound statements make.
 */
const servedPlan = (
	login: BuiltLogin,
	owned: Owned,
	codes: Codebook
): Effect.Effect<
	{
		readonly ownedLogin: OwnedLogin
		readonly basis: InstallBasis
		readonly plan: ServedWorkloadPlan
	},
	ServedRefusal
> =>
	Effect.gen(function* () {
		const ownedLogin = succeeded(ownLoginOver(login, owned), "the login over its base")
		const basis = succeeded(
			installBasis(owned, codes, servedReachOf(owned, loginPrograms({ login, owned: ownedLogin }))),
			"the base's basis"
		)
		const checking = succeeded(
			artifactsOver(basis, unserved, "pinned", testKey),
			"the base's artifacts"
		)
		const options = { artifacts: checking }
		const readers = new RoleReaders()
		const { plan: workload, frontends } = yield* Effect.mapError(
			fromEngine(
				planWorkload(
					[
						{
							login: ownedLogin,
							workloads: login.workload,
							artifacts: checking
						}
					],
					login.base,
					options,
					silentPhases
				)
			),
			(refused) => planRefusal({ login, owned: ownedLogin }, refused)
		)
		const artifacts = yield* Effect.mapError(
			fromEngine(
				artifactsOver(basis, { kind: "planned", types: workload.params }, "pinned", testKey)
			),
			atLogin
		)
		const named = yield* Effect.mapError(
			fromEngine(namedLogin(ownedLogin, artifacts.names.levelSchemas)),
			atLogin
		)
		const plan = yield* Effect.mapError(
			fromEngine(
				servedWorkload(
					workload,
					[
						{
							name: ownedLogin.name,
							roles: login.roles,
							workload: login.workload,
							named,
							artifacts,
							clock: transactionClock,
							planned: frontends,
							views: new RoleViews(artifacts)
						}
					],
					options,
					readers,
					silentPhases
				)
			),
			(refused) => (refused.kind === "workload" ? atLogin(refused.error) : atPlace(refused.refused))
		)
		return { ownedLogin, basis, plan }
	})

/**
 * The installation `grizzle generate` drafts for `owned`, `login`'s base, serving `login`, under the codes `codes`, with
 * no database, beside the plan of the login's workload it serves (compiledSnapshot, which writes its snapshot.json).
 */
export const compiledInstallation = (
	login: BuiltLogin,
	owned: Owned,
	codes: Codebook
): Effect.Effect<
	{ readonly installation: Installation; readonly plan: ServedWorkloadPlan },
	ServedRefusal
> =>
	Effect.gen(function* () {
		const { ownedLogin, basis, plan } = yield* servedPlan(login, owned, codes)
		const installation = yield* Effect.mapError(
			fromEngine(
				installationOver(
					basis,
					completeInstallOptions(
						owned,
						testKey,
						[ownedLogin],
						[servedWorkloadExtension(plan)],
						codes,
						"pinned"
					),
					silentPhases
				)
			),
			atLogin
		)
		return { installation, plan }
	})

/**
 * The JSON value of the snapshot.json `grizzle generate` writes for an installation of `owned`, `login`'s base, serving
 * `login`, under the codes `codes`, as an import of the file yields it, compiled with no database as generate drafts it
 * (cli/generate.ts draftInput, plannedLogins): one basis (physical/install/plan.ts installBasis), the login's workloads
 * planned over its artifacts (program/workload/compile.ts compileWorkload), its ChangeSets compiled over the artifacts
 * that cast its programs' parameters to the types the plan declares (servedWorkload), the installation compiled over
 * that basis
 * with the plan's extension (physical/access/extension.ts servedWorkloadExtension), and the snapshot written with the
 * plan's access, access paths and live plan. So a file compiled over it is the one generate writes, its live source
 * included, and a workload generate refuses is its ServedRefusal, a ChangeSet's at its role: one whose access paths
 * the installation cannot index among them (an access index's UnrepresentableKey), as generate's draft refuses it. Codes are history: a fresh installation's are its rosters' first codes, and a roster that lost a handle
 * holds a hole there.
 */
export const compiledSnapshot = (
	login: BuiltLogin,
	owned: Owned,
	codes: Codebook
): Effect.Effect<unknown, ServedRefusal> =>
	Effect.map(compiledSnapshots(login, owned, codes), (compiled) => compiled.json)

/**
 * The snapshot generate reaches for an installation of `owned`, `login`'s base, serving `login`, under the codes
 * `codes`, as a test holds it (`snapshot`), beside the JSON value of the snapshot.json it writes for it
 * (compiledSnapshot, `json`).
 */
export const compiledSnapshots = (
	login: BuiltLogin,
	owned: Owned,
	codes: Codebook
): Effect.Effect<{ readonly snapshot: DeploySnapshot; readonly json: unknown }, ServedRefusal> =>
	Effect.gen(function* () {
		const { installation } = yield* compiledInstallation(login, owned, codes)
		const snapshot = succeeded(
			finishSnapshot(
				succeeded(
					targetState({
						installation,
						checks: lawChecks(installation)
					}),
					"the base's target state"
				)
			),
			"the base's snapshot"
		)
		return {
			snapshot,
			json: jsonOf(
				succeeded(
					writeRuntimeSnapshot({ snapshot, derived: derivedOf(installation) }),
					"the base's snapshot.json"
				)
			)
		}
	})

/** A refusal of the login's compile itself, at the login (adapter/served/compile.ts ServedRefusal). */
const atLogin = (error: CompileError): ServedRefusal => ({ place: { kind: "login" }, error })

/**
 * The served login `login` with its own workloads, as its generated served module serves the committed
 * `served/<login>.json`, compiled with no database: the snapshot.json generate writes for its base serving it
 * (compiledSnapshot), and the login's file compiled over that snapshot by the one compile generate commits
 * (adapter/public/compile.ts compileServed), typed as `login`. What a test serves when it needs a login's real file and
 * no installation; its `file` is the file read.
 */
export const compiledServed = <L extends AnyLogin>(login: L): ServedLogin<L, "transaction"> => {
	const built = defined(builtLogin(login), "a login built by login(...)")
	const owned = succeeded(built.base.content.owned(), "the login's base")
	return compiledSnapshot(built, owned, firstCodebook(rostersOf(owned))).pipe(
		Effect.flatMap((snapshot) => compileServed(login, snapshot, login.workload)),
		Effect.runSync
	)
}

/** An installation that serves a workload, with the access its snapshot records (physical/install/compile.ts Installation
 * served). */
export interface ServedInstallation {
	readonly installation: Installation
	readonly access: WorkloadAccess
	readonly requests: ReadonlyArray<AccessIndexRequest>
}

/**
 * The installation `grizzle generate` drafts for `base` serving one workload of `programs` through its full world's
 * login, `server`, whose one role holds and writes every relation whole (test/support/worlds.ts fullWorld,
 * `compiledInstallation`), under its rosters' first codes, with the access its snapshot records: every program compiled
 * for the role, and every read its statements make asked an index for; or the compile's refusal.
 */
export const servedInstallation = (
	base: Parameters<typeof fullWorld>[0],
	programs: Readonly<Record<string, unknown>>
): Result.Result<ServedInstallation, CompileError> => {
	const built = defined(builtLogin(fullWorld(base, programs, []).server), "the full world's login")
	const owned = succeeded(built.base.content.owned(), "the served workload's base")
	return compiledInstallation(built, owned, firstCodebook(rostersOf(owned))).pipe(
		Effect.match({
			onFailure: (refusal): Result.Result<ServedInstallation, CompileError> => {
				if (!(refusal.error instanceof CompileError)) {
					throw new Error(`a compile refused by a CompileError, not ${refusal.error._tag}`)
				}
				return Result.err(refusal.error)
			},
			onSuccess: ({ installation }): Result.Result<ServedInstallation, CompileError> =>
				Result.ok({ installation, ...installation.served })
		}),
		Effect.runSync
	)
}

/**
 * What a draft's compile serves for one workload of `programs` over `base` (migrate/kit.ts CompileOver): its full world's
 * login, `server`, and its served workload's extension, planned as generate plans it under a fresh installation's codes
 * (`servedInstallation`), so the draft asks an index for every read its programs' bound statements make.
 */
export const servedOver = (
	base: Parameters<typeof fullWorld>[0],
	programs: Readonly<Record<string, unknown>>
): Pick<CompileOver, "logins" | "extensions"> => {
	const built = defined(builtLogin(fullWorld(base, programs, []).server), "the full world's login")
	const owned = succeeded(built.base.content.owned(), "the served workload's base")
	const { ownedLogin, plan } = Effect.runSync(
		servedPlan(built, owned, firstCodebook(rostersOf(owned)))
	)
	return { logins: [ownedLogin], extensions: [servedWorkloadExtension(plan)] }
}
