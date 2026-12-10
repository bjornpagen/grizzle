import { defined } from "@bjornpagen/grizzle-text/base/invariant"
import { RoleName } from "#compiler/core/ids.ts"
import { isLevelFor, type ParsedRole } from "#compiler/program/input.ts"
import type { ParsedWorkload, WorkloadProgram } from "#compiler/program/workload/value.ts"
import type { OwnedLogin, OwnedRole } from "#compiler/schema/own.ts"

/**
 * The owned role of `owned`, a login owned, of the name of `role`, one of the login's roles, where its login is
 * compiled. The role was parsed where its login was read (program/input.ts parseRole, roleOfDesc), so no step of the
 * compile reads a role value, and the login was owned from the Description its roles were read with, which names each.
 */
export const loginRole = (role: ParsedRole, owned: OwnedLogin): OwnedRole =>
	defined(
		owned.roles.find((r) => RoleName(r.name) === role.desc.name),
		`role ${role.desc.name} of login ${owned.name}, which its Description names`
	)

/**
 * Whether a login's workload runs on a role: a workload over a level of the role (program/input.ts isLevelFor) runs on
 * it, and on no other one, each of its programs over the role's world (schema/scope.ts): a workload over the role
 * itself, which is one level with it (schema/levels.ts sameRoleLevel), and a workload over the base or a level of it on
 * a role that holds every relation of it whole, whose levels hold the base.
 */
export const runsOn = (role: ParsedRole, workload: ParsedWorkload): boolean =>
	isLevelFor(workload.schema, role)

/**
 * The programs of a login's workloads, as the login admitted them (program/workload/login.ts loginWorkloads), that run
 * on a role (runsOn), in the workloads' order, each one's programs in its record's order.
 */
export const programsOn = (
	role: ParsedRole,
	workloads: ReadonlyArray<ParsedWorkload>
): ReadonlyArray<WorkloadProgram> =>
	workloads.flatMap((workload) => (runsOn(role, workload) ? workload.programs : []))
