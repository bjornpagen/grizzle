/**
 * Mutable relations exercised by `u.update(Rel, expr)` (expression-fed updates):
 * - `Doc`: CAS read-modify-write (`d.rev = p.expectedRev`), antijoin guard (`Frozen`), partial updates preserving
 *   unset columns while recomputing `digest` and restamping `updatedAt`, multi-row expression updates ordered by PK
 *   ascending, guarded updates (`u.guard`), unsplit single-row expression updates, stored derived relation
 *   (`ActiveDoc`) incremental maintenance, and commit-time denial (`DocOverCap`).
 * - `Ticket`: sum-typed state machine (`TicketState`) updated via `TicketState.arm` (`AtomsBuiltin`) so
 *   `Analysis.Catalogue` tracks columns read through sum-arm builtins under `RobustRC`.
 */
import * as g from "@bjornpagen/grizzle/schema"

const DocGroup = g.lockGroup("DocGroup", { doc: g.int8 }, g.anyFirstInsert, g.keyed, g.kept)
const TicketGroup = g.lockGroup("TicketGroup", { id: g.int8 }, g.anyFirstInsert, g.keyed, g.kept)

const NoteText = g.str.bytes(64)

export const Doc = g.mutable(
	DocGroup,
	"Doc",
	g.withComputed(
		{
			doc: g.int8,
			rev: g.natural,
			score: g.int8,
			note: NoteText,
			updatedAt: g.transactionTime(g.timestamp)
		},
		(r) => ({ digest: g.computed(g.sha256, g.sha256Of(r.note)) })
	),
	(d) => [d.doc]
)

export const Frozen = g.mutable(DocGroup, "Frozen", { doc: g.int8 }, (f) => [f.doc])

export const ScoreCap = g.relation("ScoreCap", { doc: g.int8, maxScore: g.int8 }, (c) => [c.doc])

export const ActiveDoc = g.derivedRelationKeyed(
	"ActiveDoc",
	(r) => {
		const { d } = r.vars({ d: Doc })
		return r
			.atom(Doc, { doc: d.doc, rev: d.rev, score: d.score, note: d.note })
			.select(r.antijoin(Frozen, { doc: d.doc }))
			.project({ doc: d.doc, rev: d.rev, score: d.score, note: d.note })
	},
	(a) => [a.doc]
)

const TicketKind = g.enumeration("TicketKind", ["open", "closed"])

export const TicketState = g.sum(
	"TicketState",
	TicketKind,
	{
		open: { tries: g.int4 },
		closed: { code: g.int4 }
	},
	{ open: g.noCheck, closed: g.noCheck }
)

export const Ticket = g.mutable(TicketGroup, "Ticket", { id: g.int8, state: TicketState }, (t) => [
	t.id
])

export const UpdateExpr = g.schema(
	"UpdateExpr",
	[Doc, Frozen, ScoreCap, ActiveDoc, Ticket],
	[
		DocGroup,
		TicketGroup,
		g.denialConstraint("DocOverCap", g.hidden, (r) => {
			const { d, c } = r.vars({ d: Doc, c: ScoreCap })
			return r
				.atom(Doc, { doc: d.doc, score: d.score })
				.atom(ScoreCap, { doc: d.doc, maxScore: c.maxScore })
				.select(g.gt(d.score, c.maxScore))
				.project({ doc: d.doc })
		})
	]
)

export const topActiveDocs = g
	.query("topActiveDocs", UpdateExpr)
	.rule((r) => {
		const { a } = r.vars({ a: ActiveDoc })
		return r
			.atom(ActiveDoc, { doc: a.doc, rev: a.rev, score: a.score, note: a.note })
			.project({ doc: a.doc, rev: a.rev, score: a.score, note: a.note })
	})
	.orderBy((h) => [g.asc(h.score), g.asc(h.doc)])
	.take(100)

export const readTicketState = g
	.query("readTicketState", UpdateExpr)
	.params({ id: g.int8 })
	.rule((r, p) => {
		const { t } = r.vars({ t: Ticket })
		return r.atom(Ticket, { id: p.id, state: t.state }).project({
			isOpen: TicketState.cases(t.state, {
				open: () => g.bool.of(true),
				closed: () => g.bool.of(false)
			}),
			val: TicketState.cases(t.state, {
				open: (o) => o.tries,
				closed: (c) => c.code
			})
		})
	})

export const seedDocs = g.updateProgram(
	"seedDocs",
	UpdateExpr,
	g.call,
	g
		.transition(UpdateExpr)
		.params({ rows: g.tuplesOf(Doc) })
		.changes((u, p) => [u.insert(Doc, p.rows)]),
	[],
	[],
	() => []
)

export const seedCaps = g.updateProgram(
	"seedCaps",
	UpdateExpr,
	g.call,
	g
		.transition(UpdateExpr)
		.params({ rows: g.tuplesOf(ScoreCap) })
		.changes((u, p) => [u.insert(ScoreCap, p.rows)]),
	[],
	[],
	() => []
)

export const casBump = g.updateProgram(
	"casBump",
	UpdateExpr,
	g.call,
	g
		.transition(UpdateExpr)
		.params({ doc: g.int8, expectedRev: g.natural, delta: g.int8, note: NoteText })
		.changes((u, p) => [
			u.update(Doc, (r) => {
				const { d } = r.vars({ d: Doc })
				return r
					.atom(Doc, { doc: p.doc, rev: d.rev, score: d.score })
					.select(g.eq(d.rev, p.expectedRev))
					.select(r.antijoin(Frozen, { doc: p.doc }))
					.project({
						doc: p.doc,
						rev: g.cast(g.natural, g.add(d.rev, 1n)),
						score: g.add(d.score, p.delta),
						note: p.note
					})
			}),
			u.readBack("doc", (q) =>
				q.rule((r) => {
					const { d } = r.vars({ d: Doc })
					return r
						.atom(Doc, { doc: p.doc, rev: d.rev, score: d.score, note: d.note })
						.project({ doc: p.doc, rev: d.rev, score: d.score, note: d.note })
				})
			)
		]),
	[],
	[],
	() => []
)

export const batchBumpExpr = g.updateProgram(
	"batchBumpExpr",
	UpdateExpr,
	g.call,
	g
		.transition(UpdateExpr)
		.params({ bumps: g.relationParam({ doc: g.int8, delta: g.int8 }) })
		.changes((u, p) => [
			u.update(Doc, (r) => {
				const { b, d } = r.vars({ b: p.bumps, d: Doc })
				return r
					.atom(p.bumps, { doc: b.doc, delta: b.delta })
					.atom(Doc, { doc: b.doc, rev: d.rev, score: d.score })
					.select(r.antijoin(Frozen, { doc: b.doc }))
					.project({
						doc: b.doc,
						rev: g.cast(g.natural, g.add(d.rev, 1n)),
						score: g.add(d.score, b.delta)
					})
			})
		]),
	[],
	[],
	() => []
)

export const guardedPatch = g.updateProgram(
	"guardedPatch",
	UpdateExpr,
	g.call,
	g
		.transition(UpdateExpr)
		.params({ doc: g.int8, note: NoteText })
		.changes((u, p) => {
			const unfrozen = u.guard((r) => r.select(r.antijoin(Frozen, { doc: p.doc })))
			return [unfrozen.update(Doc, (r) => r.project({ doc: p.doc, note: p.note }))]
		}),
	[],
	[],
	() => []
)

export const directScoreExpr = g.updateProgram(
	"directScoreExpr",
	UpdateExpr,
	g.call,
	g
		.transition(UpdateExpr)
		.params({ doc: g.int8, score: g.int8 })
		.changes((u, p) => [u.update(Doc, (r) => r.project({ doc: p.doc, score: p.score }))]),
	[],
	[],
	() => []
)

export const freezeDoc = g.updateProgram(
	"freezeDoc",
	UpdateExpr,
	g.call,
	g
		.transition(UpdateExpr)
		.params({ doc: g.int8 })
		.changes((u, p) => [u.insert(Frozen, (r) => r.project({ doc: p.doc }))]),
	[],
	[],
	() => []
)

export const unfreezeDoc = g.updateProgram(
	"unfreezeDoc",
	UpdateExpr,
	g.call,
	g
		.transition(UpdateExpr)
		.params({ doc: g.int8 })
		.changes((u, p) => [u.delete(Frozen, (r) => r.project({ doc: p.doc }))]),
	[],
	[],
	() => []
)

export const seedTicket = g.updateProgram(
	"seedTicket",
	UpdateExpr,
	g.call,
	g
		.transition(UpdateExpr)
		.params({ id: g.int8, tries: g.int4 })
		.changes((u, p) => [
			u.insert(Ticket, (r) =>
				r.project({ id: p.id, state: TicketState.make.open({ tries: p.tries }) })
			)
		]),
	[],
	[],
	() => []
)

export const bumpTicket = g.updateProgram(
	"bumpTicket",
	UpdateExpr,
	g.call,
	g
		.transition(UpdateExpr)
		.params({ id: g.int8 })
		.changes((u, p) => [
			u.update(Ticket, (r) => {
				const { t } = r.vars({ t: Ticket })
				const openArm = TicketState.arm(t.state, "open")
				const { o } = r.vars({ o: openArm })
				return r
					.atom(Ticket, { id: p.id, state: t.state })
					.atom(openArm, { tries: o.tries })
					.project({
						id: p.id,
						state: TicketState.make.open({ tries: g.add(o.tries, g.int4.of(1n)) })
					})
			})
		]),
	[],
	[],
	() => []
)

export const closeTicket = g.updateProgram(
	"closeTicket",
	UpdateExpr,
	g.call,
	g
		.transition(UpdateExpr)
		.params({ id: g.int8, code: g.int4 })
		.changes((u, p) => [
			u.update(Ticket, (r) => {
				const { t } = r.vars({ t: Ticket })
				const openArm = TicketState.arm(t.state, "open")
				return r
					.atom(Ticket, { id: p.id, state: t.state })
					.atom(openArm, {})
					.project({
						id: p.id,
						state: TicketState.make.closed({ code: p.code })
					})
			})
		]),
	[],
	[],
	() => []
)

export const writer = g.principal(
	"writer",
	UpdateExpr,
	[],
	[topActiveDocs, readTicketState],
	[
		seedDocs,
		seedCaps,
		casBump,
		batchBumpExpr,
		guardedPatch,
		directScoreExpr,
		freezeDoc,
		unfreezeDoc,
		seedTicket,
		bumpTicket,
		closeTicket
	],
	[],
	[],
	[
		g.policy(Doc, g.allTuples),
		g.policy(Frozen, g.allTuples),
		g.policy(ScoreCap, g.allTuples),
		g.policy(ActiveDoc, g.allTuples),
		g.policy(Ticket, g.allTuples)
	],
	[],
	[]
)

export const update_expr_app = g.loginRole("update_expr_app", UpdateExpr, [writer], 8, 10_000)
