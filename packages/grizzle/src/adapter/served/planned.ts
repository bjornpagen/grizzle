/**
 * The bound of the pg_stat_statements entries one call of each program of a login makes, under the installation its
 * snapshot records (engine program/planned.ts): each role's read members by the statements a call sends one of, each
 * change member by the most entries a call of any of its variants makes, each user and level apart. A login's test reads it beside the served file its compile
 * projects (public/compile.ts plannedQueriesOf), as it reads the compile, never recomputing what generate planned.
 */
import { defined } from "@bjornpagen/grizzle-text/base/invariant"
import {
	dedupeNonEmpty,
	extendNonEmpty,
	sortNonEmpty
} from "@bjornpagen/grizzle-text/base/nonempty"
import { Array as Arr, Order } from "effect"
import type { SnapshotCompiled } from "#adapter/served/compile.ts"
import {
	type ServableVariants,
	type ServableWrite,
	servableRoles,
	variantOn,
	variantsEntries
} from "#compiler/plan/change.ts"
import {
	type CallOf,
	fenceQuery,
	type ColdPlans,
	coldPlans,
	eitherLocked,
	type LockedRelations,
	lockedRelations,
	type PlannedCall,
	type PlannedEntries,
	type PlannedQueries,
	type PlannedRealization,
	type PlannedSession,
	plannedEntry,
	plannedQueries,
	type RealizedEntries,
	type RealizedPlans,
	realizedColdPlans,
	realizedPlans,
	realizedQueries,
	readCall,
	sealQuery,
	servedPins,
	writeCall
} from "#compiler/plan/migration.ts"
import { pagePlans, pageStatements, readPlans, readStatements } from "#compiler/plan/read.ts"

export type { PlannedQueries } from "#compiler/plan/migration.ts"

/** Each role of a login, by its name, each member of its workload by its name with its bound (PlannedQueries). */
export type PlannedLogin = ReadonlyMap<string, ReadonlyMap<string, PlannedQueries>>

/**
 * The greater of two entries, each count apart: the most entries of either (`queries`), and the most of either by
 * each user and level (`by`), so each is an upper bound of both, a count of one at a user and level being no count of
 * the other's at another.
 */
const most = (a: PlannedEntries, b: PlannedEntries): PlannedEntries => {
	const levels = (user: keyof PlannedEntries["by"]) => ({
		top: Math.max(a.by[user].top, b.by[user].top),
		nested: Math.max(a.by[user].nested, b.by[user].nested)
	})
	return {
		queries: Math.max(a.queries, b.queries),
		by: { login: levels("login"), role: levels("role"), owner: levels("owner") }
	}
}

/** The greater of two bounds, each form's and outcome's apart (PlannedQueries `first`, `warm`, PlannedOutcomes, `most`),
 * and the more row probes (`probes`): a declared function's on either side, every such function of both, is no bound. */
export const greater = (a: PlannedQueries, b: PlannedQueries): PlannedQueries => {
	if (a.kind === "declared") {
		return b.kind === "declared"
			? {
					kind: "declared",
					functions: sortNonEmpty(
						dedupeNonEmpty(extendNonEmpty(a.functions, b.functions)),
						Order.String
					)
				}
			: a
	}
	if (b.kind === "declared") {
		return b
	}
	return {
		kind: "bounded",
		first: {
			succeeds: most(a.first.succeeds, b.first.succeeds),
			refused: most(a.first.refused, b.first.refused)
		},
		warm: {
			succeeds: most(a.warm.succeeds, b.warm.succeeds),
			refused: most(a.warm.refused, b.warm.refused)
		},
		probes: Math.max(a.probes, b.probes)
	}
}

/**
 * A member's calls as the bound reads them: a read's, which sends one of its statements (engine program/planned.ts
 * readCall), a read's or a key's one, a paged read's one window's; or a change member's, each variant's, its variants
 * split as the Db's claims decide them (program/workload/change.ts Variants).
 */
type MemberCall =
	| { readonly kind: "read"; readonly call: PlannedCall }
	| { readonly kind: "change"; readonly variants: ServableVariants }

/** A role of a login as the bound reads it: its name, its Db's own statements, each member's calls by name, and the
 * call of one of its writes (`writeCall`), its scans pinned by its plan as the role resolves it. */
interface RoleCalls {
	readonly name: string
	readonly session: PlannedSession
	readonly members: ReadonlyArray<readonly [string, MemberCall]>
	readonly writeCall: (write: ServableWrite) => PlannedCall
}

/** Each role of `compiled` with its members' calls (RoleCalls), in the compile's order. */
const rolesOf = (compiled: SnapshotCompiled): ReadonlyArray<RoleCalls> => {
	const changes = servableRoles(compiled.changes)
	return Arr.map(compiled.roles, (role): RoleCalls => {
		const schema = role.artifacts.names.schema
		const variants = changes.get(role.schema.desc.name)?.members
		const advice = compiled.snapshot.planAdvice
		const memberCall = (form: (typeof role.workload)[number]): MemberCall => {
			switch (form.kind) {
				case "read":
				case "key": {
					const template = form.read.form.compiled.template
					return {
						kind: "read",
						call: readCall(
							readStatements(template),
							servedPins(readPlans(template), role.resolve, advice)
						)
					}
				}
				case "paged":
					return {
						kind: "read",
						call: readCall(
							pageStatements(form.page.template),
							servedPins(pagePlans(form.page.template), role.resolve, advice)
						)
					}
				case "change":
					return {
						kind: "change",
						variants: defined(
							variants?.get(form.name),
							`the compiled variants of change member ${form.name}`
						)
					}
			}
		}
		return {
			name: role.schema.desc.name,
			session: {
				seal: sealQuery(schema),
				prologue: plannedEntry(schema, compiled.snapshot.planAdvice),
				fence: fenceQuery(schema)
			},
			members: Arr.map(role.workload, (form) => [form.name, memberCall(form)] as const),
			writeCall: (write) => writeCall(write, servedPins([write.plan], role.resolve, advice))
		}
	})
}

/**
 * The bound of each program of `compiled`, a login compiled under its snapshot alone (served/compile.ts
 * snapshotCompiled), by role and member (`rolesOf`), a change member's greatest over its variants (`greater`).
 */
export const plannedLogin = (compiled: SnapshotCompiled): PlannedLogin => {
	const graph = compiled.snapshot.derived.planned
	const bound = (role: RoleCalls, member: MemberCall): PlannedQueries => {
		switch (member.kind) {
			case "read":
				return plannedQueries(graph, role.session, member.call)
			case "change": {
				const [first, ...rest] = variantsEntries(member.variants)
				const head = defined(first, "a variant of a change member")
				return Arr.reduce(
					rest,
					plannedQueries(graph, role.session, role.writeCall(head.compiled)),
					(greatest, entry) =>
						greater(greatest, plannedQueries(graph, role.session, role.writeCall(entry.compiled)))
				)
			}
		}
	}
	return new Map(
		Arr.map(rolesOf(compiled), (role) => [
			role.name,
			new Map(Arr.map(role.members, ([name, member]) => [name, bound(role, member)] as const))
		])
	)
}

/** Each role of a login, by its name, each member of its workload by its name with the relations a call of it locks
 * (LockedRelations). */
export type LockedLogin = ReadonlyMap<string, ReadonlyMap<string, LockedRelations>>

/**
 * The relations one call of each program of `compiled` locks (engine program/planned.ts lockedRelations), by role and
 * member (`rolesOf`), a change member's those any of its variants locks, joined (engine eitherLocked), so each count
 * bounds a call of every variant.
 */
export const lockedLogin = (compiled: SnapshotCompiled): LockedLogin => {
	const graph = compiled.snapshot.derived.planned
	const locked = (role: RoleCalls, member: MemberCall): LockedRelations => {
		switch (member.kind) {
			case "read":
				return lockedRelations(graph, role.session, member.call)
			case "change": {
				const [first, ...rest] = variantsEntries(member.variants)
				const head = defined(first, "a variant of a change member")
				return Arr.reduce(
					rest,
					lockedRelations(graph, role.session, role.writeCall(head.compiled)),
					(greatest, entry) =>
						eitherLocked(
							greatest,
							lockedRelations(graph, role.session, role.writeCall(entry.compiled))
						)
				)
			}
		}
	}
	return new Map(
		Arr.map(rolesOf(compiled), (role) => [
			role.name,
			new Map(Arr.map(role.members, ([name, member]) => [name, locked(role, member)] as const))
		])
	)
}

/** Each role of a login, by its name, each member of its workload by its name with what its first call on a session
 * compiles and plans (ColdPlans). */
export type ColdLogin = ReadonlyMap<string, ReadonlyMap<string, ColdPlans>>

/**
 * The more of two calls' first plans: a declared function's on either side, every such function of both, counts none;
 * else each count the greater of the two, which no variant of the member passes.
 */
const moreCold = (a: ColdPlans, b: ColdPlans): ColdPlans => {
	if (a.kind === "declared") {
		return b.kind === "declared"
			? {
					kind: "declared",
					functions: sortNonEmpty(
						dedupeNonEmpty(extendNonEmpty(a.functions, b.functions)),
						Order.String
					)
				}
			: a
	}
	return b.kind === "declared"
		? b
		: {
				kind: "counted",
				plans: Math.max(a.plans, b.plans),
				compiles: Math.max(a.compiles, b.compiles)
			}
}

/**
 * What a session's first call of each program of `compiled` compiles and plans (engine program/planned.ts coldPlans),
 * by role and member (`rolesOf`), a change member's the most of each count any variant of it makes (`moreCold`).
 */
export const coldLogin = (compiled: SnapshotCompiled): ColdLogin => {
	const graph = compiled.snapshot.derived.planned
	const cold = (role: RoleCalls, member: MemberCall): ColdPlans => {
		switch (member.kind) {
			case "read":
				return coldPlans(graph, role.session, member.call)
			case "change": {
				const [first, ...rest] = variantsEntries(member.variants)
				const head = defined(first, "a variant of a change member")
				return Arr.reduce(
					rest,
					coldPlans(graph, role.session, role.writeCall(head.compiled)),
					(greatest, entry) =>
						moreCold(greatest, coldPlans(graph, role.session, role.writeCall(entry.compiled)))
				)
			}
		}
	}
	return new Map(
		Arr.map(rolesOf(compiled), (role) => [
			role.name,
			new Map(Arr.map(role.members, ([name, member]) => [name, cold(role, member)] as const))
		])
	)
}

/**
 * One call of a change member as it ran, counted (engine program/planned.ts realizedQueries): a session's first call or
 * a later one, and its outcome with the writes it made and the texts it sent (PlannedRealization). A read's count as
 * it ran is its bound (PlannedLogin).
 */
export type RealizedQueries = (of: CallOf, realization: PlannedRealization) => RealizedEntries

/**
 * Each role of a login, by its name, each change member of its workload by its name with its realized count
 * (RealizedQueries) of the variant a Db whose claims hold a fact of each context of `claims` runs (adapter db/handles.ts
 * variantOf), the one a call of it on that Db runs.
 */
export type RealizedLogin = ReadonlyMap<
	string,
	ReadonlyMap<string, (claims: ReadonlySet<string>) => RealizedQueries>
>

/**
 * One call of a session as it ran (`realizedPlansLogin`): its member, by its name in its role's workload, the claims of
 * the Db that made it, by which a change member runs one of its variants (adapter db/handles.ts variantOf), and its
 * realization (PlannedRealization), a read's that it succeeded.
 */
export interface MemberCallRun {
	readonly member: string
	readonly claims: ReadonlySet<string>
	readonly realization: PlannedRealization
}

/**
 * Each role of a login, by its name, with what the calls it is given, made in order on one session of it, leave the
 * session's backend holding of the bodies and plans grizzle compiles (engine program/planned.ts RealizedPlans).
 */
export type RealizedPlansLogin = ReadonlyMap<
	string,
	(calls: ReadonlyArray<MemberCallRun>) => RealizedPlans
>

/**
 * What a session's calls of each role of `compiled` leave its backend holding (RealizedPlansLogin), by role (`rolesOf`):
 * each read member's call and each change member's, of the variant its claims select (`realizedLogin`), walked in order
 * (engine program/planned.ts realizedPlans).
 */
export const realizedPlansLogin = (compiled: SnapshotCompiled): RealizedPlansLogin => {
	const graph = compiled.snapshot.derived.planned
	return new Map(
		Arr.map(rolesOf(compiled), (role) => {
			const members = new Map(role.members)
			return [
				role.name,
				(calls: ReadonlyArray<MemberCallRun>): RealizedPlans =>
					realizedPlans(
						graph,
						role.session,
						Arr.map(calls, (run) => {
							const member = defined(members.get(run.member), `the member ${run.member} of ${role.name}`)
							return {
								call:
									member.kind === "read"
										? member.call
										: role.writeCall(
												variantOn(member.variants, (context) => run.claims.has(context)).entry
													.compiled
											),
								realization: run.realization
							}
						})
					)
			] as const
		})
	)
}

/**
 * The realized count of each change member of `compiled` (RealizedLogin), by role and member (`rolesOf`): what a call
 * of it counts as it ran, which a test holds its measured entries equal to.
 */
export const realizedLogin = (compiled: SnapshotCompiled): RealizedLogin => {
	const graph = compiled.snapshot.derived.planned
	return new Map(
		Arr.map(rolesOf(compiled), (role) => [
			role.name,
			new Map(
				Arr.flatMap(role.members, ([name, member]) =>
					member.kind === "change"
						? [
								[
									name,
									(claims: ReadonlySet<string>): RealizedQueries =>
										(of, realization) =>
											realizedQueries(
												graph,
												role.session,
												role.writeCall(
													variantOn(member.variants, (context) => claims.has(context)).entry
														.compiled
												),
												of,
												realization
											)
								] as const
							]
						: []
				)
			)
		])
	)
}

/**
 * Each role of a login, by its name, each member of its workload by its name with what a session's first call of it
 * made PostgreSQL compile and plan as it ran (engine program/planned.ts realizedColdPlans), of the variant a Db whose
 * claims hold a fact of each context of `claims` runs, given its realization (PlannedRealization), a read's that it
 * succeeded.
 */
export type RealizedColdLogin = ReadonlyMap<
	string,
	ReadonlyMap<string, (claims: ReadonlySet<string>) => (realization: PlannedRealization) => ColdPlans>
>

/** What a session's first call of each member of `compiled` compiled and planned as it ran (RealizedColdLogin), by
 * role and member (`rolesOf`). */
export const realizedColdLogin = (compiled: SnapshotCompiled): RealizedColdLogin => {
	const graph = compiled.snapshot.derived.planned
	return new Map(
		Arr.map(rolesOf(compiled), (role) => [
			role.name,
			new Map(
				Arr.map(
					role.members,
					([name, member]) =>
						[
							name,
							(claims: ReadonlySet<string>) =>
								(realization: PlannedRealization): ColdPlans =>
									realizedColdPlans(
										graph,
										role.session,
										member.kind === "read"
											? member.call
											: role.writeCall(
													variantOn(member.variants, (context) => claims.has(context)).entry
														.compiled
												),
										realization
									)
						] as const
				)
			)
		])
	)
}
