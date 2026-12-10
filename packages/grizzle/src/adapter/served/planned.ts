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
	mapNonEmpty,
	sortNonEmpty
} from "@bjornpagen/grizzle-text/base/nonempty"
import { Array as Arr, Order } from "effect"
import type { SnapshotCompiled } from "#adapter/served/compile.ts"
import {
	type ServableEntry,
	type ServableVariants,
	servableRoles,
	variantsEntries
} from "#compiler/plan/change.ts"
import type { SqlStatement } from "#compiler/plan/common.ts"
import {
	enterQuery,
	type CallOf,
	type PlannedCall,
	type PlannedEntries,
	type PlannedQueries,
	type PlannedRealization,
	type PlannedSession,
	pageVariants,
	plannedQueries,
	type RealizedEntries,
	realizedQueries,
	readCall,
	sealQuery,
	writeCall
} from "#compiler/plan/migration.ts"
import type { CompiledTemplate } from "#compiler/plan/read.ts"

export type { PlannedQueries } from "#compiler/plan/migration.ts"

/** Each role of a login, by its name, each member of its workload by its name with its bound (PlannedQueries). */
export type PlannedLogin = ReadonlyMap<string, ReadonlyMap<string, PlannedQueries>>

/** A read template's statement. */
const statementOf = (compiled: CompiledTemplate): SqlStatement =>
	compiled.template.run.statement.ast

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

/** The greater of two bounds, each form's and outcome's apart (PlannedQueries `first`, `warm`, PlannedOutcomes, `most`):
 * a declared function's on either side, every such function of both, is no bound. */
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
		}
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
					return { kind: "read", call: readCall([statementOf(form.form.compiled)]) }
				case "paged": {
					const requests = form.form.page.template.artifact.requests
					return {
						kind: "read",
						call: readCall(mapNonEmpty(pageVariants, (v) => requests[v].program.statement.ast))
					}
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
			session: { seal: sealQuery(schema), prologue: enterQuery(schema) },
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

/** The variant of `variants` a Db whose claims hold a fact of each context of `claims` runs. */
const variantOn = (variants: ServableVariants, claims: ReadonlySet<string>): ServableEntry => {
	switch (variants.kind) {
		case "form":
			return variants.entry
		case "split":
			return variantOn(claims.has(variants.context) ? variants.holding : variants.lacking, claims)
	}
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
												writeCall(variantOn(member.variants, claims).compiled),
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
