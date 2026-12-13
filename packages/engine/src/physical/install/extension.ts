import * as Result from "@bjornpagen/grizzle-text/base/result"
import type { CheckedSchema } from "#compiler/analysis/schema.ts"
import type { InstalledWrite, BorrowsAt } from "#compiler/core/certificate.ts"
import type { LoadProgram } from "#compiler/load/compile.ts"
import type { CompileError } from "#compiler/core/errors.ts"
import type { LoginName, ProgramName, RoleName } from "#compiler/core/ids.ts"
import type { ProgramDesc } from "#compiler/ir/desc.ts"
import type { AskedIndexRequest } from "#compiler/ir/products.ts"
import type { LivePlan } from "#compiler/live/notify.ts"
import type { RoleWorldViews } from "#compiler/physical/access/world-views.ts"
import type { InstallBuilder } from "#compiler/physical/ddl/context.ts"
import { noServedTypes, type ServedTypes } from "#compiler/physical/ddl/domains.ts"
import type { ReadPlan } from "#compiler/sql/plan.ts"
import type { Reach } from "#compiler/sql/reach.ts"
import type { AccessIndexRequest } from "#compiler/sql/requests.ts"

/**
 * A served program whose statements the installation indexes by what they read: a login's read or ChangeSet, by the
 * login's name and the program's, with its Description (`desc`) and the plan of every statement each compile of it sends
 * (write/program/served.ts ServableWrite `plan`), every role's and every variant's, each read's request one the
 * installation asks an index for, asked by the program where its Description was written (ir/products.ts IndexAsker
 * `program`, ir/desc.ts programAt).
 */
export interface ServedProgram {
	readonly login: LoginName
	readonly program: ProgramName
	readonly desc: ProgramDesc
	readonly plans: ReadonlyArray<ReadPlan<AccessIndexRequest>>
}

/** What an extension contributes to the installation it runs in beyond the objects it adds to the builder: an
 * extension spreads `noContribution` and states what it contributes. Its index requests, and its served programs, each
 * of whose plans' requests the installation asks an index for (sql/plan.ts planRequests). */
export interface InstallContribution {
	readonly indexRequests: ReadonlyArray<AskedIndexRequest>
	readonly programs: ReadonlyArray<ServedProgram>
	/** Its loaded members (load/compile.ts LoadProgram), each compiled to its load after the judge. */
	readonly loads: ReadonlyArray<LoadProgram>
}

export const noContribution: InstallContribution = {
	indexRequests: [],
	programs: [],
	loads: []
}

/** What another package installs, plugged into an installation: the tables of stored derived relations and the
 * workload access paths. Each extension runs with the builder after the native objects and the range CHECKs and before
 * the indexes, so its objects join the one obligation graph and order, and its index requests join the one index
 * engine.
 *
 * `contribute` adds the extension's objects to the builder once the native objects exist, each after the objects it
 * reads, named by their handles. */
export interface InstallExtension {
	readonly contribute: (builder: InstallBuilder) => Result.Result<InstallContribution, CompileError>
	/**
	 * The types the programs it serves name (physical/ddl/domains.ts ServedTypes), over the installation's checked
	 * schema: each pattern parameter's own pattern domain, each domain a parameter is typed by and each text refinement
	 * the programs type a value by, which the installation reads before any name is chosen, and installs
	 * (program/install.ts installationOver), so it serves no statement that names a type it lacks: the
	 * workload's (physical/access/extension.ts workloadExtension), from its programs' checked IR
	 * (program/workload/compile.ts compileWorkload); every other extension's, none (`servesNoParams`).
	 */
	readonly params: (checked: CheckedSchema) => Result.Result<ServedTypes, CompileError>
	/**
	 * The borrows of the writes it serves and what its roles may write (ServedBorrows), which the installation orders its
	 * locks over, its judge's among them (physical/ddl/rules.ts), and records (deploy/snapshot/types.ts SnapshotDerived
	 * `borrows`): the served workload's (physical/access/extension.ts servedWorkloadExtension); every other extension's,
	 * none (`noBorrows`).
	 */
	readonly borrows: ServedBorrows
	/**
	 * Each role of its logins with what its served statements reach (RoleReach), which the installation grants EXECUTE on
	 * every constant of, through the CHECKs of the domains they coerce into (physical/ddl/roles.ts addWorlds): the served
	 * workload's, read off the statements it serves (program/workload/compile.ts servedWorkload); every other extension's,
	 * none (`noReaches`).
	 */
	readonly reaches: ReadonlyArray<RoleReach>
	/**
	 * The roles whose served programs reach a declared function (schema/function.ts fn), each with the function's name,
	 * which the installation grants EXECUTE on the function (physical/ddl/roles.ts addWorlds), and no role else: the
	 * served workload's, derived from the programs it serves (program/workload/compile.ts servedWorkload); every other
	 * extension's, none (`noCalls`).
	 */
	readonly calls: ReadonlyArray<RoleCall>
	/**
	 * The live plan of the programs it serves (live/notify.ts LivePlan), whose footprint tables the installation's live
	 * source publishes (physical/ddl/live.ts): the served workload's, derived from its read programs
	 * (program/workload/compile.ts servedWorkload); every other extension's, none (noLive).
	 */
	readonly live: LivePlan
	/**
	 * Each role's world views as its compile computed them (physical/access/world-views.ts roleWorldViews), which the
	 * installation creates from, lowering none of them again (physical/ddl/roles.ts addWorlds): the served workload's,
	 * from its roles' artifacts (program/workload/compile.ts servedWorldViews); every other extension's, none
	 * (`noWorldViews`), an installation computing a role's views where no extension hands them over.
	 */
	readonly worldViews: ReadonlyArray<RoleWorldViews>
}

/** No role's world views: what an extension that compiles no role states. */
export const noWorldViews: ReadonlyArray<RoleWorldViews> = []

/** No parameter type: what an extension that serves no program states. */
export const servesNoParams = (): Result.Result<ServedTypes, CompileError> =>
	Result.ok(noServedTypes)

/** A role of a login, by their declared names. */
export interface RoleOfLogin {
	readonly login: LoginName
	readonly role: RoleName
}

/**
 * The borrows of an extension's served writes: each write's, by the member it is a variant of
 * (core/certificate.ts BorrowsAt), and what every role of its logins may write, by relation (InstalledWrite).
 */
export interface ServedBorrows {
	readonly members: ReadonlyArray<BorrowsAt>
	readonly writes: ReadonlyArray<InstalledWrite>
}

/** No borrow: what an extension that compiles no served workload states. */
export const noBorrows: ServedBorrows = { members: [], writes: [] }

/** No role that sends a statement: what an extension that compiles no served workload states. */
export const noReaches: ReadonlyArray<RoleReach> = []

/**
 * A role of a login with what every statement its served programs may send reaches as PostgreSQL runs it (sql/reach.ts
 * Reach): each read's, each page window's, and each ChangeSet variant's, its carriers' fills, its read-backs and its
 * admission among them, read off each statement's AST (program/workload/compile.ts servedReaches). PostgreSQL checks
 * EXECUTE against the role on every function a statement runs, each a domain it coerces a value into calls in its CHECK
 * among them: a claim decoded into its field's type, a parameter, a carrier's column, a value written.
 */
export interface RoleReach extends RoleOfLogin {
	readonly reach: Reach
}

/** A role of a login whose served programs reach the declared function `function` (program/workload/compile.ts
 * servedCalls): call it, or read a relation whose definition calls it, at any depth. */
export interface RoleCall extends RoleOfLogin {
	readonly function: string
}

/** No role that reaches a declared function: what an extension that compiles no served workload states. */
export const noCalls: ReadonlyArray<RoleCall> = []
