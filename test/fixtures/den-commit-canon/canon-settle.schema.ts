/**
 * Canon-shape 7-stratum commit-through fixture: mirrors Canon's `settleRevisionAiCheck` structure
 * (7 sequential strata mixing insert, multi-branch put, derived-relation read after a prior stratum's
 * put, and cross-flow `.requests` inserts into two downstream flows, committed through a task with
 * tagged output).
 */
import * as g from "@bjornpagen/grizzle/schema"
import * as den from "@bjornpagen/grizzle/schema/flow"

const Docs = g.lockGroup("Docs", { doc: g.int8 }, g.anyFirstInsert, g.keyed, g.kept)
const Head = g.mutable(Docs, "Head", { doc: g.int8, seq: g.int2, phase: g.int2 }, (t) => [t.doc])
const SpecHead = g.mutable(Docs, "SpecHead", { doc: g.int8, state: g.int2 }, (t) => [t.doc])
const DocKind = g.relation("DocKind", { doc: g.int8, kind: g.int2 }, (t) => [t.doc])
const InitialDoc = g.relation("InitialDoc", { doc: g.int8 }, (t) => [t.doc])
const Notice = g.relation("Notice", { doc: g.int8, kind: g.int2 }, (t) => [t.doc, t.kind])
const Transition = g.relation("Transition", { doc: g.int8, seq: g.int2, toPhase: g.int2 }, (t) => [
	t.doc,
	t.seq
])
const Approval = g.relation("Approval", { doc: g.int8 }, (t) => [t.doc])
const Delivered = g.relation("Delivered", { doc: g.int8, channel: g.int2 }, (t) => [
	t.doc,
	t.channel
])

/** Derived relation reading `Head` in phase 1 (open), written by stratum 4 and read by stratum 5. */
const ApprovalOwed = g.derivedRelation("ApprovalOwed", (r) => {
	const { h } = r.vars({ h: Head })
	return r.atom(Head, { doc: h.doc, phase: g.int2.of(1n) }).project({ doc: h.doc })
})

export const CanonShape = g.schema(
	"CanonShape",
	[Head, SpecHead, DocKind, InitialDoc, Notice, Transition, Approval, Delivered, ApprovalOwed],
	[Docs]
)

const settled = {
	error: den.never,
	awaits: () => [],
	founded: () => [],
	waits: den.untilSettled,
	retry: den.untilSettled,
	uses: []
} as const

/** Downstream flow 1 (mirrors `CanonNotify` / `SyncDocNotices`). */
export const recordNotice = g.updateProgram(
	"recordNotice",
	CanonShape,
	g.call,
	g
		.transition(CanonShape)
		.params({ doc: g.int8 })
		.changes((u, p) => [
			u.insert(Delivered, (r) => r.project({ doc: p.doc, channel: g.int2.of(1n) }))
		]),
	[],
	[],
	() => []
)

export const RunSyncNotice = den.task("RunSyncNotice", {
	input: den.payload({ doc: den.flat(g.int8) }),
	output: den.nothing,
	reads: () => [],
	due: () => den.dueWhenSpawned,
	commit: den.commitsThrough(recordNotice, () => [], {}),
	...settled
})

export const SyncNotice = den.root("SyncNotice", {
	entry: den.commanded(den.given),
	input: den.payload({ doc: den.flat(g.int8) }),
	start: (input) => [RunSyncNotice.of({ doc: input.doc })],
	finish: { reads: [RunSyncNotice], output: den.nothing, commit: den.commitsNothing, ...settled },
	exclusive: () => den.shared,
	window: den.always,
	precondition: den.noPrecondition
})

export const Notifier = g.principal(
	"notifier",
	CanonShape,
	[],
	[],
	[recordNotice],
	[],
	[],
	[g.policy(Delivered, g.allTuples)],
	[],
	[]
)

export const Notify = den.flow("Notify", CanonShape, {
	writer: Notifier,
	tasks: [RunSyncNotice],
	groups: [],
	roots: [SyncNotice],
	edges: [],
	resources: [],
	pauseHandles: []
})

/** Downstream flow 2 (mirrors `CanonEmbed` / `EmbedDocument`). */
export const recordEmbed = g.updateProgram(
	"recordEmbed",
	CanonShape,
	g.call,
	g
		.transition(CanonShape)
		.params({ doc: g.int8 })
		.changes((u, p) => [
			u.insert(Delivered, (r) => r.project({ doc: p.doc, channel: g.int2.of(2n) }))
		]),
	[],
	[],
	() => []
)

export const RunEmbedDoc = den.task("RunEmbedDoc", {
	input: den.payload({ doc: den.flat(g.int8) }),
	output: den.nothing,
	reads: () => [],
	due: () => den.dueWhenSpawned,
	commit: den.commitsThrough(recordEmbed, () => [], {}),
	...settled
})

export const EmbedDoc = den.root("EmbedDoc", {
	entry: den.commanded(den.given),
	input: den.payload({ doc: den.flat(g.int8) }),
	start: (input) => [RunEmbedDoc.of({ doc: input.doc })],
	finish: { reads: [RunEmbedDoc], output: den.nothing, commit: den.commitsNothing, ...settled },
	exclusive: () => den.shared,
	window: den.always,
	precondition: den.noPrecondition
})

export const Embedder = g.principal(
	"embedder",
	CanonShape,
	[],
	[],
	[recordEmbed],
	[],
	[],
	[g.policy(Delivered, g.allTuples)],
	[],
	[]
)

export const Embed = den.flow("Embed", CanonShape, {
	writer: Embedder,
	tasks: [RunEmbedDoc],
	groups: [],
	roots: [EmbedDoc],
	edges: [],
	resources: [],
	pauseHandles: []
})

const DocParam = g.relationParam({ doc: g.int8 })

/** Seven sequential strata mirroring Canon's `settleRevisionAiCheck`. */
export const settleRev = g.updateProgram(
	"settleRev",
	CanonShape,
	g.call,
	g.sequential(
		g
			.transition(CanonShape)
			.params({ cleared: DocParam })
			.changes((u, p) => [
				u.insert(Notice, (r) => {
					const { cl } = r.vars({ cl: p.cleared })
					return r
						.atom(p.cleared, { doc: cl.doc })
						.atom(Head, { doc: cl.doc, phase: g.int2.of(0n) })
						.atom(DocKind, { doc: cl.doc, kind: g.int2.of(0n) })
						.project({ doc: cl.doc, kind: g.int2.of(0n) })
				})
			]),
		g
			.transition(CanonShape)
			.params({ cleared: DocParam })
			.changes((u, p) => [
				u.insert(Notice, (r) => {
					const { cl } = r.vars({ cl: p.cleared })
					return r
						.atom(p.cleared, { doc: cl.doc })
						.atom(Head, { doc: cl.doc, phase: g.int2.of(0n) })
						.atom(DocKind, { doc: cl.doc, kind: g.int2.of(1n) })
						.project({ doc: cl.doc, kind: g.int2.of(1n) })
				})
			]),
		g
			.transition(CanonShape)
			.params({ cleared: DocParam })
			.changes((u, p) => [
				u.insert(Notice, (r) => {
					const { cl } = r.vars({ cl: p.cleared })
					return r
						.atom(p.cleared, { doc: cl.doc })
						.atom(Head, { doc: cl.doc, phase: g.int2.of(0n) })
						.atom(DocKind, { doc: cl.doc, kind: g.int2.of(2n) })
						.project({ doc: cl.doc, kind: g.int2.of(2n) })
				})
			]),
		g
			.transition(CanonShape)
			.params({ doc: g.int8, cleared: DocParam })
			.changes((u, p) => [
				u.insert(Notice, (r) => {
					const { cl } = r.vars({ cl: p.cleared })
					return r
						.atom(p.cleared, { doc: cl.doc })
						.atom(Head, { doc: cl.doc, phase: g.int2.of(0n) })
						.atom(DocKind, { doc: cl.doc, kind: g.int2.of(3n) })
						.project({ doc: cl.doc, kind: g.int2.of(3n) })
				}),
				u.insert(SyncNotice.requests, (r) => {
					const { cl } = r.vars({ cl: p.cleared })
					const { h } = r.vars({ h: Head })
					return r
						.atom(p.cleared, { doc: cl.doc })
						.atom(Head, { doc: cl.doc, seq: h.seq, phase: g.int2.of(0n) })
						.project({
							key: g.concat(g.str.any.of("sync:clear:"), g.cast(g.str.any, cl.doc)),
							doc: cl.doc
						})
				}),
				u.insert(EmbedDoc.requests, (r) => {
					const { cl } = r.vars({ cl: p.cleared })
					const { h } = r.vars({ h: Head })
					return r
						.atom(p.cleared, { doc: cl.doc })
						.atom(Head, { doc: cl.doc, seq: h.seq, phase: g.int2.of(0n) })
						.project({
							key: g.concat(g.str.any.of("embed:clear:"), g.cast(g.str.any, cl.doc)),
							doc: cl.doc
						})
				}),
				u.insert(Transition, (r) => {
					const { cl } = r.vars({ cl: p.cleared })
					const { h } = r.vars({ h: Head })
					return r
						.atom(p.cleared, { doc: cl.doc })
						.atom(Head, { doc: cl.doc, seq: h.seq, phase: g.int2.of(0n) })
						.project({
							doc: cl.doc,
							seq: g.cast(g.int2, g.add(h.seq, g.int2.of(1n))),
							toPhase: g.int2.of(1n)
						})
				}),
				u.put(Head, (r) => {
					const { cl } = r.vars({ cl: p.cleared })
					const { h } = r.vars({ h: Head })
					return r
						.atom(p.cleared, { doc: cl.doc })
						.atom(Head, { doc: cl.doc, seq: h.seq, phase: g.int2.of(0n) })
						.project({
							doc: cl.doc,
							seq: g.cast(g.int2, g.add(h.seq, g.int2.of(1n))),
							phase: g.int2.of(1n)
						})
				}),
				u.put(SpecHead, (r) =>
					r
						.atom(Head, { doc: p.doc, phase: g.int2.of(0n) })
						.select(r.semijoin(p.cleared, { doc: p.doc }))
						.select(r.semijoin(InitialDoc, { doc: p.doc }))
						.project({ doc: p.doc, state: g.int2.of(1n) })
				),
				u.put(SpecHead, (r) =>
					r
						.atom(Head, { doc: p.doc, phase: g.int2.of(0n) })
						.select(r.semijoin(p.cleared, { doc: p.doc }))
						.select(r.antijoin(InitialDoc, { doc: p.doc }))
						.project({ doc: p.doc, state: g.int2.of(10n) })
				)
			]),
		g
			.transition(CanonShape)
			.params({ cleared: DocParam })
			.changes((u, p) => [
				u.insert(Approval, (r) => {
					const { cl } = r.vars({ cl: p.cleared })
					return r
						.atom(p.cleared, { doc: cl.doc })
						.atom(ApprovalOwed, { doc: cl.doc })
						.project({ doc: cl.doc })
				})
			]),
		g
			.transition(CanonShape)
			.params({ flagged: DocParam })
			.changes((u, p) => [
				u.insert(SyncNotice.requests, (r) => {
					const { fl } = r.vars({ fl: p.flagged })
					return r
						.atom(p.flagged, { doc: fl.doc })
						.atom(Head, { doc: fl.doc, phase: g.int2.of(0n) })
						.project({
							key: g.concat(g.str.any.of("sync:flag:"), g.cast(g.str.any, fl.doc)),
							doc: fl.doc
						})
				}),
				u.insert(Transition, (r) => {
					const { fl } = r.vars({ fl: p.flagged })
					const { h } = r.vars({ h: Head })
					return r
						.atom(p.flagged, { doc: fl.doc })
						.atom(Head, { doc: fl.doc, seq: h.seq, phase: g.int2.of(0n) })
						.project({
							doc: fl.doc,
							seq: g.cast(g.int2, g.add(h.seq, g.int2.of(1n))),
							toPhase: g.int2.of(2n)
						})
				}),
				u.put(Head, (r) => {
					const { fl } = r.vars({ fl: p.flagged })
					const { h } = r.vars({ h: Head })
					return r
						.atom(p.flagged, { doc: fl.doc })
						.atom(Head, { doc: fl.doc, seq: h.seq, phase: g.int2.of(0n) })
						.project({
							doc: fl.doc,
							seq: g.cast(g.int2, g.add(h.seq, g.int2.of(1n))),
							phase: g.int2.of(2n)
						})
				}),
				u.put(SpecHead, (r) => {
					const { fl } = r.vars({ fl: p.flagged })
					return r
						.atom(p.flagged, { doc: fl.doc })
						.atom(Head, { doc: fl.doc, phase: g.int2.of(0n) })
						.project({ doc: fl.doc, state: g.int2.of(2n) })
				}),
				u.insert(Notice, (r) => {
					const { fl } = r.vars({ fl: p.flagged })
					return r
						.atom(p.flagged, { doc: fl.doc })
						.atom(Head, { doc: fl.doc, phase: g.int2.of(0n) })
						.project({ doc: fl.doc, kind: g.int2.of(20n) })
				})
			]),
		g
			.transition(CanonShape)
			.params({ failed: DocParam })
			.changes((u, p) => [
				u.insert(SyncNotice.requests, (r) => {
					const { fa } = r.vars({ fa: p.failed })
					return r
						.atom(p.failed, { doc: fa.doc })
						.atom(Head, { doc: fa.doc, phase: g.int2.of(0n) })
						.project({
							key: g.concat(g.str.any.of("sync:fail:"), g.cast(g.str.any, fa.doc)),
							doc: fa.doc
						})
				}),
				u.insert(Transition, (r) => {
					const { fa } = r.vars({ fa: p.failed })
					const { h } = r.vars({ h: Head })
					return r
						.atom(p.failed, { doc: fa.doc })
						.atom(Head, { doc: fa.doc, seq: h.seq, phase: g.int2.of(0n) })
						.project({
							doc: fa.doc,
							seq: g.cast(g.int2, g.add(h.seq, g.int2.of(1n))),
							toPhase: g.int2.of(3n)
						})
				}),
				u.put(Head, (r) => {
					const { fa } = r.vars({ fa: p.failed })
					const { h } = r.vars({ h: Head })
					return r
						.atom(p.failed, { doc: fa.doc })
						.atom(Head, { doc: fa.doc, seq: h.seq, phase: g.int2.of(0n) })
						.project({
							doc: fa.doc,
							seq: g.cast(g.int2, g.add(h.seq, g.int2.of(1n))),
							phase: g.int2.of(3n)
						})
				}),
				u.put(SpecHead, (r) => {
					const { fa } = r.vars({ fa: p.failed })
					return r
						.atom(p.failed, { doc: fa.doc })
						.atom(Head, { doc: fa.doc, phase: g.int2.of(0n) })
						.project({ doc: fa.doc, state: g.int2.of(3n) })
				}),
				u.insert(Notice, (r) => {
					const { fa } = r.vars({ fa: p.failed })
					return r
						.atom(p.failed, { doc: fa.doc })
						.atom(Head, { doc: fa.doc, phase: g.int2.of(0n) })
						.project({ doc: fa.doc, kind: g.int2.of(30n) })
				})
			])
	),
	[],
	[],
	() => []
)

export const Check = den.task("Check", {
	input: den.payload({ doc: den.flat(g.int8) }),
	output: den.payload({
		outcome: den.tagged({
			Cleared: {},
			Flagged: {},
			Failed: {}
		})
	}),
	reads: () => [],
	due: () => den.dueWhenSpawned,
	commit: den.commitsThrough(settleRev, () => [], {}),
	...settled
})

export const Settle = den.root("Settle", {
	entry: den.commanded(den.given),
	input: den.payload({ doc: den.flat(g.int8) }),
	start: (input) => [Check.of({ doc: input.doc })],
	finish: { reads: [Check], output: den.nothing, commit: den.commitsNothing, ...settled },
	exclusive: () => den.shared,
	window: den.always,
	precondition: den.noPrecondition
})

export const seedDocs = g.updateProgram(
	"seedDocs",
	CanonShape,
	g.call,
	g
		.transition(CanonShape)
		.params({
			heads: g.tuplesOf(Head),
			specs: g.tuplesOf(SpecHead),
			kinds: g.tuplesOf(DocKind),
			initials: g.tuplesOf(InitialDoc),
			requests: g.tuplesOf(Settle.requests)
		})
		.changes((u, p) => [
			u.insert(Head, p.heads),
			u.insert(SpecHead, p.specs),
			u.insert(DocKind, p.kinds),
			u.insert(InitialDoc, p.initials),
			u.insert(Settle.requests, p.requests)
		]),
	[],
	[],
	() => []
)

export const Settler = g.principal(
	"settler",
	CanonShape,
	[],
	[],
	[],
	[],
	[],
	[
		g.policy(Head, g.allTuples),
		g.policy(SpecHead, g.allTuples),
		g.policy(DocKind, g.allTuples),
		g.policy(InitialDoc, g.allTuples),
		g.policy(Notice, g.allTuples),
		g.policy(Transition, g.allTuples),
		g.policy(Approval, g.allTuples)
	],
	[],
	[]
)

export const Seeder = g.principal(
	"seeder",
	CanonShape,
	[],
	[],
	[seedDocs, settleRev],
	[],
	[],
	[
		g.policy(Head, g.allTuples),
		g.policy(SpecHead, g.allTuples),
		g.policy(DocKind, g.allTuples),
		g.policy(InitialDoc, g.allTuples),
		g.policy(Notice, g.allTuples),
		g.policy(Transition, g.allTuples),
		g.policy(Approval, g.allTuples)
	],
	[],
	[]
)

export const Settling = den.flow("Settling", CanonShape, {
	writer: Settler,
	tasks: [Check],
	groups: [],
	roots: [Settle],
	edges: [],
	resources: [],
	pauseHandles: []
})

export const workers = g.loginRole(
	"workers",
	CanonShape,
	[Settler, Seeder, Notifier, Embedder],
	8,
	10_000
)
