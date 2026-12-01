/**
 * The borrow certification of an installation's served writes (docs/schema.md "Units"): every change member of every
 * login compiles at READ COMMITTED with the borrows the borrow rules prove its flight needs (write/program/compile.ts
 * LockProof), and here generate refuses any member with a site they do not prove (core/errors.ts BorrowRefused), orders
 * every lock kind the members and the judge borrow into one order (analysis/isolation/borrows.ts lockOrder), refusing
 * an order that cycles (LockOrderCycle), and ranks every served write under it (write/borrow/plan.ts lockRanks). No
 * write runs SERIALIZABLE, so no write is lowered again and no role has a level.
 */
import { isNonEmpty } from "@bjornpagen/grizzle-text/base/nonempty"
import * as Result from "@bjornpagen/grizzle-text/base/result"
import { installationOrder } from "#compiler/analysis/isolation/borrows.ts"
import type { Borrow, BorrowsAt, LockOrder, MemberAt } from "#compiler/core/certificate.ts"
import { catchRefusal, unwrap } from "#compiler/core/canonical.ts"
import { CompileError } from "#compiler/core/errors.ts"
import { SourceLoc } from "#compiler/core/loc.ts"
import type { LawModel } from "#compiler/laws/model/model.ts"
import type { LockRank } from "#compiler/lower/conservative/types.ts"
import type { ParamSource } from "#compiler/physical/install/plan.ts"
import {
	type RoleMembers,
	rolesEntries,
	type ServableRole,
	variantsEntries
} from "#compiler/program/workload/change.ts"
import { lockRanks } from "#compiler/write/borrow/plan.ts"

/**
 * The served writes of every login, by login and then role, as certified: every write ranked under the installation's
 * lock order, over `members`, every served write's borrows, which the installation orders its judge's locks over too
 * (physical/install/extension.ts InstallExtension `borrows`).
 */
export interface Certification<S extends ParamSource = ParamSource> {
	readonly served: ReadonlyMap<string, ReadonlyMap<string, ServableRole<S>>>
	readonly members: ReadonlyArray<BorrowsAt>
}

/**
 * The certification of `changes`, every login's roles with their change members compiled (program/workload/change.ts
 * servableChanges), by login then role, over the law model `laws`: the first member, in login, role and member order,
 * with a site no borrow proves is refused (BorrowRefused, every such site of it); else the lock order of every member's
 * borrows and the judge's (installationOrder), and every served write ranked under it.
 */
export const certification = <S extends ParamSource>(
	laws: LawModel,
	changes: ReadonlyMap<string, ReadonlyMap<string, ServableRole<S>>>
): Result.Result<Certification<S>, CompileError> => {
	const members: Array<BorrowsAt> = []
	for (const [login, roles] of changes) {
		for (const [role, served] of roles) {
			for (const [member, variants] of served.members) {
				const at: MemberAt = { login, role, member }
				for (const entry of variantsEntries(variants)) {
					const faults = entry.compiled.locks.faults
					if (isNonEmpty(faults)) {
						return Result.err(
							CompileError.make({
								_tag: "BorrowRefused",
								at: SourceLoc("the installation's served writes", []),
								member: at,
								faults
							})
						)
					}
					members.push({ at, borrows: entry.compiled.locks.borrows })
				}
			}
		}
	}
	return Result.flatMap(installationOrder(laws, members), (order) =>
		catchRefusal(() => certified(changes, members, order))
	)
}

/**
 * `roles`, a login's roles with their change members compiled, every write ranked under `order` (write/borrow/plan.ts
 * lockRanks), or the first refusal of a kind `order` does not rank where it must (UnrankedLock): what generate serves
 * under the installation's order, and what a compile from the snapshot or a test's compile runs under the order it
 * reads.
 */
export const rankedRoles = <
	S extends ParamSource,
	E extends {
		readonly compiled: {
			readonly locks: { readonly borrows: ReadonlyArray<Borrow> }
			readonly ranks: ReadonlyArray<LockRank>
		}
	}
>(
	roles: ReadonlyMap<string, RoleMembers<S, E>>,
	order: LockOrder
): Result.Result<ReadonlyMap<string, RoleMembers<S, E>>, CompileError> =>
	catchRefusal(
		() =>
			new Map(
				[...roles].map(
					([name, role]) =>
						[
							name,
							rolesEntries(
								role,
								(entry): E => ({
									...entry,
									compiled: {
										...entry.compiled,
										ranks: unwrap(lockRanks(entry.compiled.locks.borrows, order))
									}
								})
							)
						] as const
				)
			)
	)

/** `changes` with every served write ranked under `order` (rankedRoles), beside `members`. */
const certified = <S extends ParamSource>(
	changes: ReadonlyMap<string, ReadonlyMap<string, ServableRole<S>>>,
	members: ReadonlyArray<BorrowsAt>,
	order: LockOrder
): Certification<S> => {
	const served = new Map<string, ReadonlyMap<string, ServableRole<S>>>()
	for (const [login, roles] of changes) {
		served.set(login, unwrap(rankedRoles(roles, order)))
	}
	return { members, served }
}
