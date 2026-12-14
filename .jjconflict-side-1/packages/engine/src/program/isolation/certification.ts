import { isNonEmpty, type NonEmptyReadonlyArray } from "@bjornpagen/grizzle-text/base/nonempty"
import * as Result from "@bjornpagen/grizzle-text/base/result"
import { installationOrder, sweepFaults } from "#compiler/analysis/isolation/borrows.ts"
import { catchRefusal, unwrap } from "#compiler/core/canonical.ts"
import type {
	Borrow,
	BorrowsAt,
	LockClasses,
	LockOrder,
	MemberAt,
	RefusedMember
} from "#compiler/core/certificate.ts"
import { CompileError } from "#compiler/core/errors.ts"
/**
 * The borrow certification of an installation's served writes (docs/schema.md "Units"): every change member of every
 * login compiles at READ COMMITTED with the borrows the borrow rules prove its flight needs (write/program/compile.ts
 * LockProof), and here generate finds every member with a site they do not prove, which it refuses all at once
 * (core/errors.ts BorrowRefused), orders
 * every lock kind the members and the judge borrow into one order (analysis/isolation/borrows.ts lockOrder), refusing
 * an order that cycles (LockOrderCycle), and ranks every served write under it (write/borrow/plan.ts lockRanks). No
 * write runs SERIALIZABLE, so no write is lowered again and no role has a level.
 */
import type { LoginName, RoleName } from "#compiler/core/ids.ts"
import { SourceLoc } from "#compiler/core/loc.ts"
import type { LawModel } from "#compiler/laws/model/model.ts"
import type { LockRank } from "#compiler/lower/conservative/types.ts"
import type { ParamSource } from "#compiler/physical/install/plan.ts"
import { derivedUnitRelations } from "#compiler/program/isolation/input.ts"
import {
	type RoleMembers,
	rolesEntries,
	type ServableRole,
	variantsEntries
} from "#compiler/program/workload/change.ts"
import { lockRanks } from "#compiler/write/borrow/plan.ts"
import type { LockProof } from "#compiler/write/program/compile.ts"

/**
 * The served writes of every login, by login and then role, as certified: every write ranked under the installation's
 * lock order, over `members`, every served write's borrows, which the installation orders its judge's locks over too
 * (physical/install/extension.ts InstallExtension `borrows`); and `refused`, every member, in login, role and member
 * order, with a site no borrow proves, which generate refuses all at once (borrowRefused) once it compiled every read
 * of every login over the rest, so one run reports every refused member beside every internal compiler error.
 */
export interface Certification<S extends ParamSource = ParamSource> {
	readonly served: ReadonlyMap<LoginName, ReadonlyMap<RoleName, ServableRole<S>>>
	readonly members: ReadonlyArray<BorrowsAt>
	readonly refused: ReadonlyArray<RefusedMember>
}

/** Where generate refuses the members of its served writes (borrowRefused). */
export const servedWrites = "the installation's served writes"

/**
 * Every member of `entries`, in their order, with a site no borrow proves, each with every such site of it: a fault of
 * its proof, or a read of a sealed unit at no key where a member of `entries` that founds the unit reads a relation it
 * writes (analysis/isolation/borrows.ts sweepFaults, judged once over them all). What certification refuses over every
 * served member and a login's compile over its own (borrowRefused).
 */
export const refusedMembers = (
	entries: ReadonlyArray<{ readonly at: MemberAt; readonly facts: LockProof }>
): Array<RefusedMember> => {
	const sweeps = sweepFaults(entries)
	return entries.flatMap(({ at, facts }, i) => {
		const faults = [...facts.faults, ...(sweeps[i] ?? [])]
		return isNonEmpty(faults) ? [{ member: at, faults }] : []
	})
}

/**
 * The certification of `changes`, every login's roles with their change members compiled (program/workload/change.ts
 * servableChanges), by login then role, over the law model `laws`: every member, in login, role and member order, with
 * a site no borrow proves, each with every such site of it (Certification `refused`); the lock order of every member's
 * borrows and the judge's (installationOrder), its classes drafted from `locks`, the installation's history
 * (ir/codes.ts History `locks`), and every served write ranked under it. An order that does not stand,
 * or a write it does not rank, beside a refused member is the refused members' refusal (borrowRefused): an order over
 * a borrow its rules do not prove orders no served write.
 */
export const certification = <S extends ParamSource>(
	laws: LawModel,
	locks: LockClasses,
	changes: ReadonlyMap<LoginName, ReadonlyMap<RoleName, ServableRole<S>>>
): Result.Result<Certification<S>, CompileError> => {
	const entries = [...changes].flatMap(([login, roles]) =>
		[...roles].flatMap(([role, served]) =>
			[...served.members].flatMap(([member, variants]) =>
				variantsEntries(variants).map((entry) => ({
					at: { login, role, member: { kind: "workload", name: member } } satisfies MemberAt,
					facts: entry.compiled.locks
				}))
			)
		)
	)
	const refused = refusedMembers(entries)
	const members = entries.map(({ at, facts }): BorrowsAt => ({ at, borrows: facts.borrows }))
	return Result.mapError(
		Result.flatMap(installationOrder(laws, members, derivedUnitRelations(laws), locks), (order) =>
			catchRefusal((): Certification<S> => ({ ...certified(changes, members, order), refused }))
		),
		(error) => (isNonEmpty(refused) ? borrowRefused(refused, servedWrites) : error)
	)
}

/** The one refusal of every member of `refused` (BorrowRefused), each with a site no borrow proves, located at `where`. */
export const borrowRefused = (
	refused: NonEmptyReadonlyArray<RefusedMember>,
	where: string
): CompileError =>
	CompileError.make({
		_tag: "BorrowRefused",
		at: SourceLoc(where, []),
		refused
	})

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
	roles: ReadonlyMap<RoleName, RoleMembers<S, E>>,
	order: LockOrder
): Result.Result<ReadonlyMap<RoleName, RoleMembers<S, E>>, CompileError> =>
	catchRefusal(
		() =>
			new Map(
				[...roles].map(
					([name, role]) =>
						[
							name,
							rolesEntries(role, (entry): E => ({
								...entry,
								compiled: {
									...entry.compiled,
									ranks: unwrap(lockRanks(entry.compiled.locks.borrows, order))
								}
							}))
						] as const
				)
			)
	)

/** `changes` with every served write ranked under `order` (rankedRoles), beside `members`. */
const certified = <S extends ParamSource>(
	changes: ReadonlyMap<LoginName, ReadonlyMap<RoleName, ServableRole<S>>>,
	members: ReadonlyArray<BorrowsAt>,
	order: LockOrder
): Omit<Certification<S>, "refused"> => {
	const served = new Map<LoginName, ReadonlyMap<RoleName, ServableRole<S>>>()
	for (const [login, roles] of changes) {
		served.set(login, unwrap(rankedRoles(roles, order)))
	}
	return { members, served }
}
