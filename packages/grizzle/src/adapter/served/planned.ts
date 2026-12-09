/**
 * The bound of the pg_stat_statements entries one call of each program of a login makes, under the installation its
 * snapshot records (engine program/planned.ts): each role's read members by their statements' forms, each change member
 * by the most entries a call of any of its variants makes. A login's test reads it beside the served file its compile
 * projects (public/compile.ts plannedQueriesOf), as it reads the compile, never recomputing what generate planned.
 */
import { defined } from "@bjornpagen/grizzle-text/base/invariant"
import {
	dedupeNonEmpty,
	extendNonEmpty,
	type NonEmptyReadonlyArray,
	sortNonEmpty
} from "@bjornpagen/grizzle-text/base/nonempty"
import { Array as Arr, Order } from "effect"
import type { SnapshotCompiled } from "#adapter/served/compile.ts"
import { servableRoles, variantsEntries } from "#compiler/plan/change.ts"
import type { SqlStatement } from "#compiler/plan/common.ts"
import {
	enterQuery,
	type CallOf,
	type PlannedCall,
	type PlannedEntries,
	type PlannedGraph,
	type PlannedOutcomes,
	type PlannedQueries,
	type PlannedRealization,
	type PlannedSession,
	plannedQueries,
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

/** The greater of two bounds, each form's and outcome's apart (PlannedQueries `first`, `warm`, PlannedOutcomes): a declared function's on either side, every
 * such function of both, is no bound. */
const greater = (a: PlannedQueries, b: PlannedQueries): PlannedQueries => {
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
	const most = (x: PlannedEntries, y: PlannedEntries): PlannedEntries =>
		x.queries >= y.queries ? x : y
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
 * Each program of `compiled` as `of` reads its calls, by role and member: a read's one statement, each of its forms
 * reached; a paged read's bound and page statements, a call sending either; a change member's every variant, whose
 * greatest `of` reads (`greater`).
 */
const membersOf = <A>(
	compiled: SnapshotCompiled,
	of: (graph: PlannedGraph, session: PlannedSession, call: PlannedCall) => A,
	greatest: (a: A, b: A) => A
): ReadonlyMap<string, ReadonlyMap<string, A>> => {
	const graph = compiled.snapshot.derived.planned
	const changes = servableRoles(compiled.changes)
	return new Map(
		Arr.map(compiled.roles, (role) => {
			const schema = role.artifacts.names.schema
			const session = { seal: sealQuery(schema), prologue: enterQuery(schema) }
			const bound = (call: PlannedCall): A => of(graph, session, call)
			const members = changes.get(role.role.name)?.members
			const planned = Arr.map(role.workload, (form): readonly [string, A] => {
				switch (form.kind) {
					case "read":
					case "key":
						return [form.name, bound(readCall([statementOf(form.form.bound.compiled.compiled)], 1))]
					case "paged":
						return [
							form.name,
							bound(
								readCall(
									[
										statementOf(form.form.bound.compiled.compiled),
										statementOf(form.form.page.compiled)
									],
									2
								)
							)
						]
					case "change": {
						const variants = defined(
							members?.get(form.name),
							`the compiled variants of change member ${form.name}`
						)
						const [first, ...rest] = variantsEntries(variants)
						const head = defined(first, `a variant of change member ${form.name}`)
						return [
							form.name,
							Arr.reduce(rest, bound(writeCall(head.compiled)), (most, entry) =>
								greatest(most, bound(writeCall(entry.compiled)))
							)
						]
					}
				}
			})
			return [role.role.name, new Map(planned)] as const
		})
	)
}

/**
 * The bound of each program of `compiled`, a login compiled under its snapshot alone (served/compile.ts
 * snapshotCompiled), by role and member (`membersOf`), a change member's greatest over its variants.
 */
export const plannedLogin = (compiled: SnapshotCompiled): PlannedLogin =>
	membersOf(compiled, plannedQueries, greater)

/**
 * One call of a member as it ran, counted (engine program/planned.ts realizedQueries): a session's first call or a
 * later one, and the writes and texts it made; the declared functions it reaches where it reaches any.
 */
export type RealizedQueries = (
	of: CallOf,
	realization: PlannedRealization
) => PlannedOutcomes | NonEmptyReadonlyArray<string>

/** Each role of a login, by its name, each member of its workload by its name with its realized count. */
export type RealizedLogin = ReadonlyMap<string, ReadonlyMap<string, RealizedQueries>>

/** The greater of two realized counts, outcome by outcome: a declared function's on either side is no count. */
const greaterRealized =
	(a: RealizedQueries, b: RealizedQueries): RealizedQueries =>
	(of, realization) => {
		const x = a(of, realization)
		const y = b(of, realization)
		if (!("succeeds" in x)) {
			return x
		}
		if (!("succeeds" in y)) {
			return y
		}
		return {
			succeeds: x.succeeds.queries >= y.succeeds.queries ? x.succeeds : y.succeeds,
			refused: x.refused.queries >= y.refused.queries ? x.refused : y.refused
		}
	}

/**
 * The realized count of each program of `compiled` (RealizedQueries), by role and member (`membersOf`): what a call of
 * it counts as it ran, which a test holds its measured entries equal to.
 */
export const realizedLogin = (compiled: SnapshotCompiled): RealizedLogin =>
	membersOf(
		compiled,
		(graph, session, call): RealizedQueries =>
			(of, realization) =>
				realizedQueries(graph, session, call, of, realization),
		greaterRealized
	)
