/**
 * Transition and update guards, held by the type checker: `u.guard` and `t.guard` accept relational atoms, semijoins,
 * antijoins, guard-local variables, `g.transactionTimestamp`, `g.added`, and nested compositions; each
 * `@ts-expect-error` states an invalid guard tsc must refuse.
 */

import * as g from "@bjornpagen/grizzle-schema"

const ActorId = g.int8
const DocId = g.int8
const Standing = g.relation("Standing", { actor: ActorId, active: g.bool, level: g.int8 }, (s) => [
	s.actor
])
const Frozen = g.relation("Frozen", { doc: DocId }, (f) => [f.doc])
const DocGroup = g.lockGroup("DocGroup", { doc: DocId }, g.anyFirstInsert, g.keyed, g.kept)
const Doc = g.mutable(DocGroup, "Doc", { doc: DocId, rev: g.natural }, (d) => [d.doc])
const Audit = g.relation("Audit", { doc: DocId, actor: ActorId }, (a) => [a.doc, a.actor])
const L = g.schema("GuardTypes", [Standing, Frozen, Doc, Audit], [DocGroup])

const Other = g.relation("Other", { id: g.int8 }, (o) => [o.id])
const Elsewhere = g.schema("Elsewhere", [Other], [])

type LNames = (typeof L)["relationNames"][number]
type DocParams = { readonly actor: typeof ActorId; readonly doc: typeof DocId }

const requireActive: g.GuardBody<LNames, DocParams, never> = (r, p) =>
	r.atom(Standing, { actor: p.actor, active: g.bool.of(true) })

// @ts-expect-error GuardBody's default B (string) and R (never) name no guard a builder returns: state B, and R where it reads
export const refusedDefaultedGuardBody: g.GuardBody<LNames, DocParams> = requireActive

const requireActiveRule = (
	r: g.GuardRule<LNames, never, never, false>,
	actor: g.Param<typeof ActorId.ty>
) => r.atom(Standing, { actor, active: g.bool.of(true) })

const writeDoc = (
	u: g.Update<LNames, DocParams>,
	doc: g.Param<typeof DocId.ty>
): g.GuardedChange<LNames, typeof Doc.heading> =>
	u.put(Doc, (r) => r.project({ doc, rev: g.natural.of(1n) }))

export const guardedSingleStratum = g
	.transition(L)
	.params({ actor: ActorId, doc: DocId })
	.changes((u, p) => {
		const active = u.guard(requireActive)
		const writable = active.guard((r) => {
			const { s } = r.vars({ s: Standing })
			return r
				.atom(Standing, { actor: p.actor, level: s.level })
				.select(g.ge(s.level, g.int8.of(1n)))
				.select(r.antijoin(Frozen, { doc: p.doc }))
		})
		return [
			writeDoc(writable, p.doc),
			writable.insert(Audit, (r) => r.project({ doc: p.doc, actor: p.actor }))
		]
	})

export const guardedMultiStratum = g
	.sequential(
		g
			.transition(L)
			.params({ actor: ActorId, doc: DocId })
			.changes((u, p) => [u.put(Doc, (r) => r.project({ doc: p.doc, rev: g.natural.of(1n) }))]),
		g
			.transition(L)
			.params({ actor: ActorId, doc: DocId })
			.changes((u, p) => [
				u.insert(Audit, (r) => {
					const { d } = r.vars({ d: g.added(Doc) })
					return r.atom(g.added(Doc), { doc: d.doc }).project({ doc: d.doc, actor: p.actor })
				})
			])
	)
	.guard((r, p) => requireActiveRule(r, p.actor).select(r.antijoin(Frozen, { doc: p.doc })))
	.guard((r, p) =>
		r
			.select(g.ge(g.epochMillis(g.transactionTimestamp), g.int8.of(0n)))
			.select(r.semijoin(Standing, { actor: p.actor }))
	)

export const refusedEmptyUpdateGuard = g
	.transition(L)
	.params({ doc: DocId })
	.changes((u, p) => {
		// @ts-expect-error a guard needs at least one atom or selection
		const bad = u.guard((r) => r)
		return [bad.put(Doc, (r) => r.project({ doc: p.doc, rev: g.natural.of(1n) }))]
	})

export const refusedEmptyTransitionGuard = g
	.transition(L)
	.params({ doc: DocId })
	.changes((u, p) => [u.put(Doc, (r) => r.project({ doc: p.doc, rev: g.natural.of(1n) }))])
	// @ts-expect-error a transition guard needs at least one atom or selection
	.guard((r) => r)

export const refusedUnboundGuardVar = g
	.transition(L)
	.params({ actor: ActorId, doc: DocId })
	.changes((u, p) => {
		// @ts-expect-error s.level is read in selection without any atom binding it
		const bad = u.guard((r) => {
			const { s } = r.vars({ s: Standing })
			return r.select(g.ge(s.level, g.int8.of(1n)))
		})
		return [bad.put(Doc, (r) => r.project({ doc: p.doc, rev: g.natural.of(1n) }))]
	})

export const refusedForeignRelationInGuard = g
	.transition(L)
	.params({ doc: DocId })
	.changes((u, p) => [u.put(Doc, (r) => r.project({ doc: p.doc, rev: g.natural.of(1n) }))])
	.guard((r) =>
		// @ts-expect-error Other belongs to Elsewhere, not GuardTypes
		r.atom(Other, { id: g.int8.of(1n) })
	)

export const refusedUnknownParamInGuard = g
	.transition(L)
	.params({ doc: DocId })
	.changes((u, p) => [u.put(Doc, (r) => r.project({ doc: p.doc, rev: g.natural.of(1n) }))])
	.guard((r, p) =>
		// @ts-expect-error actor is not a parameter of this transition
		r.atom(Standing, { actor: p.actor })
	)

export const elsewhereExport = Elsewhere
