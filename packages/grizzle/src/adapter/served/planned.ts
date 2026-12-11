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
	servableRoles,
	variantOn,
	variantsEntries
} from "#compiler/plan/change.ts"
import {
	type CallOf,
	fenceQuery,
	type ColdPlans,
	coldPlans,
	type CompiledLocks,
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
	realizedQueries,
	readCall,
	sealQuery,
	writeCall
} from "#compiler/plan/migration.ts"
import { pageStatements, readStatements } from "#compiler/plan/read.ts"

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

/** A role of a login as the bound reads it: its name, its Db's own statements, and each member's calls by name. */
interface RoleCalls {
	readonly name: string
	readonly session: PlannedSession
	readonly members: ReadonlyArray<readonly [string, MemberCall]>
}

/** Each role of `compiled` with its members' calls (RoleCalls), in the compile's order. */
const rolesOf = (compiled: SnapshotCompiled): ReadonlyArray<RoleCalls> => {
	const changes = servableRoles(compiled.changes)
	return Arr.map(compiled.roles, (role): RoleCalls => {
		const schema = role.artifacts.names.schema
		const variants = changes.get(role.schema.desc.name)?.members
		const memberCall = (form: (typeof role.workload)[number]): MemberCall => {
			switch (form.kind) {
				case "read":
				case "key":
					return { kind: "read", call: readCall(readStatements(form.read.form.compiled.template)) }
				case "paged":
					return { kind: "read", call: readCall(pageStatements(form.page.template)) }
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
			members: Arr.map(role.workload, (form) => [form.name, memberCall(form)] as const)
		}
	})
}

/**
 * The bound of each program of `compiled`, a login compiled under its snapshot alone (served/compile.ts
 * snapshotCompiled), by role and member (`rolesOf`), a change member's greatest over its variants (`greater`).
 */
export const plannedLogin = (compiled: SnapshotCompiled): PlannedLogin => {
	const graph = compiled.snapshot.derived.planned
	const bound = (session: PlannedSession, member: MemberCall): PlannedQueries => {
		switch (member.kind) {
			case "read":
				return plannedQueries(graph, session, member.call)
			case "change": {
				const [first, ...rest] = variantsEntries(member.variants)
				const head = defined(first, "a variant of a change member")
				return Arr.reduce(
					rest,
					plannedQueries(graph, session, writeCall(head.compiled)),
					(greatest, entry) =>
						greater(greatest, plannedQueries(graph, session, writeCall(entry.compiled)))
				)
			}
		}
	}
	return new Map(
		Arr.map(rolesOf(compiled), (role) => [
			role.name,
			new Map(
				Arr.map(role.members, ([name, member]) => [name, bound(role.session, member)] as const)
			)
		])
	)
}

/** Each role of a login, by its name, each member of its workload by its name with the relations a call of it locks
 * (LockedRelations). */
export type LockedLogin = ReadonlyMap<string, ReadonlyMap<string, LockedRelations>>

/** What grizzle compiles of a call's locks (CompiledLocks), counted or partial alike. */
const compiledOf = (l: LockedRelations): CompiledLocks => {
	switch (l.kind) {
		case "counted":
			return l
		case "partial":
			return l.compiled
	}
}

/**
 * The more of two calls' locked relations: the compiled locks of the greater total, the first of two alike, partial
 * where either is, past every declared function of both.
 */
const moreLocked = (a: LockedRelations, b: LockedRelations): LockedRelations => {
	const compiled = compiledOf(b).total > compiledOf(a).total ? compiledOf(b) : compiledOf(a)
	const functions = [
		...(a.kind === "partial" ? a.functions : []),
		...(b.kind === "partial" ? b.functions : [])
	]
	const [first, ...rest] = Arr.sort(Arr.dedupe(functions), Order.String)
	return first === undefined
		? { kind: "counted", ...compiled }
		: { kind: "partial", compiled, functions: [first, ...rest] }
}

/**
 * The relations one call of each program of `compiled` locks (engine program/planned.ts lockedRelations), by role and
 * member (`rolesOf`), a change member's those of its variant that locks the most (`moreLocked`).
 */
export const lockedLogin = (compiled: SnapshotCompiled): LockedLogin => {
	const graph = compiled.snapshot.derived.planned
	const locked = (session: PlannedSession, member: MemberCall): LockedRelations => {
		switch (member.kind) {
			case "read":
				return lockedRelations(graph, session, member.call)
			case "change": {
				const [first, ...rest] = variantsEntries(member.variants)
				const head = defined(first, "a variant of a change member")
				return Arr.reduce(
					rest,
					lockedRelations(graph, session, writeCall(head.compiled)),
					(greatest, entry) =>
						moreLocked(greatest, lockedRelations(graph, session, writeCall(entry.compiled)))
				)
			}
		}
	}
	return new Map(
		Arr.map(rolesOf(compiled), (role) => [
			role.name,
			new Map(
				Arr.map(role.members, ([name, member]) => [name, locked(role.session, member)] as const)
			)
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
	const cold = (session: PlannedSession, member: MemberCall): ColdPlans => {
		switch (member.kind) {
			case "read":
				return coldPlans(graph, session, member.call)
			case "change": {
				const [first, ...rest] = variantsEntries(member.variants)
				const head = defined(first, "a variant of a change member")
				return Arr.reduce(
					rest,
					coldPlans(graph, session, writeCall(head.compiled)),
					(greatest, entry) =>
						moreCold(greatest, coldPlans(graph, session, writeCall(entry.compiled)))
				)
			}
		}
	}
	return new Map(
		Arr.map(rolesOf(compiled), (role) => [
			role.name,
			new Map(
				Arr.map(role.members, ([name, member]) => [name, cold(role.session, member)] as const)
			)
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
												writeCall(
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
