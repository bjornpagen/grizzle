/**
 * Program-level and stratum-level transition guards (`u.guard`, `t.guard`):
 *
 * Every guarded change (`insert`, `insertEach`, `put`, `update`, `delete`, multi-branch, relation-parameter,
 * literal-tuple, multi-stratum `g.sequential` / `g.parallel`, and `t.bind` compositions) lowers to the exact same
 * canonical schema description as repeating the guard atoms and selections manually on each change, while leaving
 * read-backs unguarded and keeping guard-local variable namespaces hygienic.
 *
 * Oracle: canonical schema description (`descOf`) of the manually guarded reference update program.
 */

import * as g from "@bjornpagen/grizzle-schema"
import type * as D from "@bjornpagen/grizzle-schema/desc"
import { descOf } from "@bjornpagen/grizzle-schema/desc-of"
import { assert } from "@bjornpagen/testing/assert"
import { element, finite } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Option, Record as Rec, String as Str } from "effect"
import { repoRoot } from "#test/support/files.ts"

const equivalenceCases = [
	"u.guard across insert, put, update, delete and unguarded readBack",
	"u.guard lifting relation-parameter, insertEach and literal-tuple changes",
	"nested u.guard with shared alias and guard-local variables",
	"t.guard across multi-stratum sequential and parallel multi-branch changes",
	"t.guard composed with t.bind before and after bind",
	"cross-boundary identical selection conjunct deduplication",
	"guards over a grouped count and a count beside a min, beside an unguarded count and sum"
] as const
type EquivalenceCase = (typeof equivalenceCases)[number]

const ActorId = g.int8
const DocId = g.int8
const TagText = g.str.bytes(32)

const ActorGroup = g.lockGroup("ActorGroup", { actor: ActorId }, g.anyFirstInsert, g.keyed, g.kept)
const DocGroup = g.lockGroup("DocGroup", { doc: DocId }, g.anyFirstInsert, g.keyed, g.kept)

const Standing = g.mutable(
	ActorGroup,
	"Standing",
	{ actor: ActorId, active: g.bool, level: g.int8 },
	(s) => [s.actor]
)
const Frozen = g.mutable(DocGroup, "Frozen", { doc: DocId }, (f) => [f.doc])
const Flag = g.mutable(DocGroup, "Flag", { doc: DocId }, (f) => [f.doc])
const Doc = g.mutable(DocGroup, "Doc", { doc: DocId, rev: g.natural }, (d) => [d.doc])
const DocDraft = g.mutable(DocGroup, "DocDraft", { doc: DocId, note: TagText }, (d) => [d.doc])
const DocTag = g.mutable(DocGroup, "DocTag", { doc: DocId, tag: TagText }, (t) => [t.doc, t.tag])
const Audit = g.relation("Audit", { doc: DocId, tag: g.int4 }, (a) => [a.doc, a.tag])
const Notice = g.relation("Notice", { doc: DocId, actor: ActorId }, (n) => [n.doc, n.actor])
const Tally = g.relation("Tally", { n: g.natural, s: g.int8 }, (t) => [t.n])
const TallyLeast = g.relation("TallyLeast", { n: g.natural, lo: g.int4 }, (t) => [t.n])
const TagCount = g.relation("TagCount", { tag: g.int4, n: g.natural }, (t) => [t.tag])

const L = g.schema(
	"GuardSpec",
	[Standing, Frozen, Flag, Doc, DocDraft, DocTag, Audit, Notice, Tally, TallyLeast, TagCount],
	[ActorGroup, DocGroup]
)

const tagsByDoc = g
	.query("tagsByDoc", L)
	.params({ doc: DocId })
	.rule((r, p) => {
		const { t } = r.vars({ t: DocTag })
		return r.atom(DocTag, { doc: p.doc, tag: t.tag }).project({ doc: p.doc, tag: t.tag })
	})

const describeProgram = (program: g.AnyProgram): D.UpdateProgram => {
	const described = descOf(
		repoRoot,
		Arr.map(Rec.toEntries({ L, tagsByDoc, program }), ([name, value]) => ({
			module: "guard-spec.schema.ts",
			export: name,
			value
		}))
	)
	assert.ok(
		described.kind === "described",
		described.kind === "refused"
			? `unexpected refusal: ${Arr.join(
					Arr.map(described.refusals, (r) => `${r.code} ${r.message}`),
					"; "
				)}`
			: "described"
	)
	const input = Option.getOrElse(Arr.head(described.inputs), () => assert.fail("one installation"))
	return Option.getOrElse(
		Arr.head(Arr.flatMap(input.description.schemas, (s) => s.updatePrograms)),
		() => assert.fail("one update program")
	)
}

const makePair: Readonly<Record<EquivalenceCase, () => readonly [g.AnyProgram, g.AnyProgram]>> = {
	"u.guard across insert, put, update, delete and unguarded readBack": () => {
		const params = { actor: ActorId, doc: DocId, note: TagText } as const
		const guarded = g.updateProgram(
			"op",
			L,
			g.call,
			g
				.transition(L)
				.params(params)
				.changes((u, p) => {
					const active = u.guard((r) =>
						r
							.atom(Standing, { actor: p.actor, active: g.bool.of(true) })
							.select(r.antijoin(Frozen, { doc: p.doc }))
					)
					return [
						active.insert(Audit, (r) => r.project({ doc: p.doc, tag: g.int4.of(1n) })),
						active.put(Doc, (r) => r.project({ doc: p.doc, rev: g.natural.of(1n) })),
						active.update(DocDraft, (r) => r.project({ doc: p.doc, note: p.note })),
						active.delete(DocTag, (r) => {
							const { t } = r.vars({ t: DocTag })
							return r.atom(DocTag, { doc: p.doc, tag: t.tag }).project({ doc: p.doc, tag: t.tag })
						}),
						active.readBack("doc", (q) =>
							q.rule((r) => {
								const { d } = r.vars({ d: Doc })
								return r.atom(Doc, { doc: p.doc, rev: d.rev }).project({ doc: p.doc, rev: d.rev })
							})
						)
					]
				}),
			[],
			[],
			() => []
		)
		const manual = g.updateProgram(
			"op",
			L,
			g.call,
			g
				.transition(L)
				.params(params)
				.changes((u, p) => [
					u.insert(Audit, (r) =>
						r
							.atom(Standing, { actor: p.actor, active: g.bool.of(true) })
							.select(r.antijoin(Frozen, { doc: p.doc }))
							.project({ doc: p.doc, tag: g.int4.of(1n) })
					),
					u.put(Doc, (r) =>
						r
							.atom(Standing, { actor: p.actor, active: g.bool.of(true) })
							.select(r.antijoin(Frozen, { doc: p.doc }))
							.project({ doc: p.doc, rev: g.natural.of(1n) })
					),
					u.update(DocDraft, (r) =>
						r
							.atom(Standing, { actor: p.actor, active: g.bool.of(true) })
							.select(r.antijoin(Frozen, { doc: p.doc }))
							.project({ doc: p.doc, note: p.note })
					),
					u.delete(DocTag, (r) => {
						const { t } = r.vars({ t: DocTag })
						return r
							.atom(Standing, { actor: p.actor, active: g.bool.of(true) })
							.select(r.antijoin(Frozen, { doc: p.doc }))
							.atom(DocTag, { doc: p.doc, tag: t.tag })
							.project({ doc: p.doc, tag: t.tag })
					}),
					u.readBack("doc", (q) =>
						q.rule((r) => {
							const { d } = r.vars({ d: Doc })
							return r.atom(Doc, { doc: p.doc, rev: d.rev }).project({ doc: p.doc, rev: d.rev })
						})
					)
				]),
			[],
			[],
			() => []
		)
		return [guarded, manual]
	},

	"u.guard lifting relation-parameter, insertEach and literal-tuple changes": () => {
		const eachSpecs = g.tuplesOfEach([Audit, Notice])
		const params = {
			actor: ActorId,
			doc: DocId,
			tags: g.tuplesOf(DocTag),
			dropTags: g.keysOf(DocTag),
			...eachSpecs
		} as const
		const guarded = g.updateProgram(
			"op",
			L,
			g.call,
			g
				.transition(L)
				.params(params)
				.changes((u, p) => {
					const active = u.guard((r) =>
						r
							.atom(Standing, { actor: p.actor, active: g.bool.of(true) })
							.select(r.antijoin(Frozen, { doc: p.doc }))
					)
					return [
						active.put(DocTag, p.tags),
						active.delete(DocTag, p.dropTags),
						active.insert(DocDraft, g.tuples(DocDraft, [{ doc: 7n, note: "seed" }])),
						...active.insertEach([Audit, Notice], p)
					]
				}),
			[],
			[],
			() => []
		)
		const manual = g.updateProgram(
			"op",
			L,
			g.call,
			g
				.transition(L)
				.params(params)
				.changes((u, p) => [
					u.put(DocTag, (r) => {
						const { t } = r.vars({ t: p.tags })
						return r
							.atom(Standing, { actor: p.actor, active: g.bool.of(true) })
							.select(r.antijoin(Frozen, { doc: p.doc }))
							.atom(p.tags, { doc: t.doc, tag: t.tag })
							.project({ doc: t.doc, tag: t.tag })
					}),
					u.delete(DocTag, (r) => {
						const { k } = r.vars({ k: p.dropTags })
						return r
							.atom(Standing, { actor: p.actor, active: g.bool.of(true) })
							.select(r.antijoin(Frozen, { doc: p.doc }))
							.atom(p.dropTags, { doc: k.doc, tag: k.tag })
							.project({ doc: k.doc, tag: k.tag })
					}),
					u.insert(DocDraft, (r) =>
						r
							.atom(Standing, { actor: p.actor, active: g.bool.of(true) })
							.select(r.antijoin(Frozen, { doc: p.doc }))
							.project({ doc: DocId.of(7n), note: TagText.of("seed") })
					),
					u.insert(Audit, (r) => {
						const { a } = r.vars({ a: p.Audit })
						return r
							.atom(Standing, { actor: p.actor, active: g.bool.of(true) })
							.select(r.antijoin(Frozen, { doc: p.doc }))
							.atom(p.Audit, { doc: a.doc, tag: a.tag })
							.project({ doc: a.doc, tag: a.tag })
					}),
					u.insert(Notice, (r) => {
						const { n } = r.vars({ n: p.Notice })
						return r
							.atom(Standing, { actor: p.actor, active: g.bool.of(true) })
							.select(r.antijoin(Frozen, { doc: p.doc }))
							.atom(p.Notice, { doc: n.doc, actor: n.actor })
							.project({ doc: n.doc, actor: n.actor })
					})
				]),
			[],
			[],
			() => []
		)
		return [guarded, manual]
	},

	"nested u.guard with shared alias and guard-local variables": () => {
		const params = { actor: ActorId, doc: DocId, expectedRev: g.natural } as const
		const guarded = g.updateProgram(
			"op",
			L,
			g.call,
			g
				.transition(L)
				.params(params)
				.changes((u, p) => {
					const active = u.guard((r) => {
						const { s } = r.vars({ s: Standing })
						return r
							.atom(Standing, { actor: p.actor, active: g.bool.of(true), level: s.level })
							.select(g.ge(s.level, g.int8.of(1n)))
					})
					const casDoc = active.guard((r) => {
						const { s } = r.vars({ s: Doc })
						return r
							.atom(Doc, { doc: p.doc, rev: s.rev })
							.select(g.eq(s.rev, p.expectedRev))
							.select(r.antijoin(Frozen, { doc: p.doc }))
					})
					return [
						casDoc.put(Doc, (r) => {
							const { s } = r.vars({ s: Doc })
							return r
								.atom(Doc, { doc: p.doc, rev: s.rev })
								.project({ doc: p.doc, rev: g.cast(g.natural, g.add(s.rev, 1n)) })
						}),
						active.insert(Notice, (r) => r.project({ doc: p.doc, actor: p.actor }))
					]
				}),
			[],
			[],
			() => []
		)
		const manual = g.updateProgram(
			"op",
			L,
			g.call,
			g
				.transition(L)
				.params(params)
				.changes((u, p) => [
					u.put(Doc, (r) => {
						const { st } = r.vars({ st: Standing })
						const { d1 } = r.vars({ d1: Doc })
						const { d2 } = r.vars({ d2: Doc })
						return r
							.atom(Standing, { actor: p.actor, active: g.bool.of(true), level: st.level })
							.select(g.ge(st.level, g.int8.of(1n)))
							.atom(Doc, { doc: p.doc, rev: d1.rev })
							.select(g.eq(d1.rev, p.expectedRev))
							.select(r.antijoin(Frozen, { doc: p.doc }))
							.atom(Doc, { doc: p.doc, rev: d2.rev })
							.project({ doc: p.doc, rev: g.cast(g.natural, g.add(d2.rev, 1n)) })
					}),
					u.insert(Notice, (r) => {
						const { st } = r.vars({ st: Standing })
						return r
							.atom(Standing, { actor: p.actor, active: g.bool.of(true), level: st.level })
							.select(g.ge(st.level, g.int8.of(1n)))
							.project({ doc: p.doc, actor: p.actor })
					})
				]),
			[],
			[],
			() => []
		)
		return [guarded, manual]
	},

	"t.guard across multi-stratum sequential and parallel multi-branch changes": () => {
		const params = { actor: ActorId, doc: DocId } as const
		const branchA = g
			.transition(L)
			.params(params)
			.changes((u, p) => [
				u.insert(Audit, (r) =>
					r.select(r.semijoin(Flag, { doc: p.doc })).project({ doc: p.doc, tag: g.int4.of(10n) })
				)
			])
		const branchB = g
			.transition(L)
			.params(params)
			.changes((u, p) => [
				u.insert(Audit, (r) =>
					r.select(r.antijoin(Flag, { doc: p.doc })).project({ doc: p.doc, tag: g.int4.of(20n) })
				)
			])
		const stratum2 = g
			.transition(L)
			.params(params)
			.changes((u, p) => {
				const withDoc = u.guard((r) => r.atom(Doc, { doc: p.doc }))
				return [
					withDoc.insert(Notice, (r) => {
						const { a } = r.vars({ a: g.added(Audit) })
						return r.atom(g.added(Audit), { doc: a.doc }).project({ doc: a.doc, actor: p.actor })
					}),
					u.readBack("audits", (q) =>
						q.rule((r) => {
							const { a } = r.vars({ a: Audit })
							return r.atom(Audit, { doc: p.doc, tag: a.tag }).project({ doc: p.doc, tag: a.tag })
						})
					)
				]
			})
		const guarded = g.updateProgram(
			"op",
			L,
			g.call,
			g
				.sequential(g.parallel(branchA, branchB), stratum2)
				.guard((r, p) => r.atom(Standing, { actor: p.actor, active: g.bool.of(true) }))
				.guard((r, p) => r.select(r.antijoin(Frozen, { doc: p.doc }))),
			[],
			[],
			() => []
		)
		const manual = g.updateProgram(
			"op",
			L,
			g.call,
			g.sequential(
				g.parallel(
					g
						.transition(L)
						.params(params)
						.changes((u, p) => [
							u.insert(Audit, (r) =>
								r
									.atom(Standing, { actor: p.actor, active: g.bool.of(true) })
									.select(r.antijoin(Frozen, { doc: p.doc }))
									.select(r.semijoin(Flag, { doc: p.doc }))
									.project({ doc: p.doc, tag: g.int4.of(10n) })
							)
						]),
					g
						.transition(L)
						.params(params)
						.changes((u, p) => [
							u.insert(Audit, (r) =>
								r
									.atom(Standing, { actor: p.actor, active: g.bool.of(true) })
									.select(r.antijoin(Frozen, { doc: p.doc }))
									.select(r.antijoin(Flag, { doc: p.doc }))
									.project({ doc: p.doc, tag: g.int4.of(20n) })
							)
						])
				),
				g
					.transition(L)
					.params(params)
					.changes((u, p) => [
						u.insert(Notice, (r) => {
							const { a } = r.vars({ a: g.added(Audit) })
							return r
								.atom(Standing, { actor: p.actor, active: g.bool.of(true) })
								.select(r.antijoin(Frozen, { doc: p.doc }))
								.atom(Doc, { doc: p.doc })
								.atom(g.added(Audit), { doc: a.doc })
								.project({ doc: a.doc, actor: p.actor })
						}),
						u.readBack("audits", (q) =>
							q.rule((r) => {
								const { a } = r.vars({ a: Audit })
								return r.atom(Audit, { doc: p.doc, tag: a.tag }).project({ doc: p.doc, tag: a.tag })
							})
						)
					])
			),
			[],
			[],
			() => []
		)
		return [guarded, manual]
	},

	"t.guard composed with t.bind before and after bind": () => {
		const base = g
			.transition(L)
			.params({ actor: ActorId, tags: g.tuplesOf(DocTag) })
			.changes((u, p) => [u.put(DocTag, p.tags)])
		const guarded = g.updateProgram(
			"op",
			L,
			g.call,
			base
				.guard((r, p) => r.select(r.semijoin(p.tags, {})))
				.bind({ tags: tagsByDoc })
				.guard((r, p) => r.atom(Standing, { actor: p.actor, active: g.bool.of(true) })),
			[],
			[],
			() => []
		)
		const manual = g.updateProgram(
			"op",
			L,
			g.call,
			g
				.transition(L)
				.params({ actor: ActorId, tags: g.tuplesOf(DocTag) })
				.changes((u, p) => [
					u.put(DocTag, (r) => {
						const { t } = r.vars({ t: p.tags })
						return r
							.select(r.semijoin(p.tags, {}))
							.atom(Standing, { actor: p.actor, active: g.bool.of(true) })
							.atom(p.tags, { doc: t.doc, tag: t.tag })
							.project({ doc: t.doc, tag: t.tag })
					})
				])
				.bind({ tags: tagsByDoc }),
			[],
			[],
			() => []
		)
		return [guarded, manual]
	},

	"cross-boundary identical selection conjunct deduplication": () => {
		const params = { actor: ActorId, doc: DocId } as const
		const guarded = g.updateProgram(
			"op",
			L,
			g.call,
			g
				.transition(L)
				.params(params)
				.changes((u, p) => {
					const inner = u.guard((r) => r.select(r.antijoin(Frozen, { doc: p.doc })))
					return [
						inner.insert(Audit, (r) =>
							r
								.select(r.antijoin(Frozen, { doc: p.doc }))
								.select(r.semijoin(Flag, { doc: p.doc }))
								.project({ doc: p.doc, tag: g.int4.of(1n) })
						)
					]
				})
				.guard((r, p) =>
					r
						.atom(Standing, { actor: p.actor, active: g.bool.of(true) })
						.select(r.antijoin(Frozen, { doc: p.doc }))
				),
			[],
			[],
			() => []
		)
		const manual = g.updateProgram(
			"op",
			L,
			g.call,
			g
				.transition(L)
				.params(params)
				.changes((u, p) => [
					u.insert(Audit, (r) =>
						r
							.atom(Standing, { actor: p.actor, active: g.bool.of(true) })
							.select(r.antijoin(Frozen, { doc: p.doc }))
							.select(r.semijoin(Flag, { doc: p.doc }))
							.project({ doc: p.doc, tag: g.int4.of(1n) })
					)
				]),
			[],
			[],
			() => []
		)
		return [guarded, manual]
	},

	"guards over a grouped count and a count beside a min, beside an unguarded count and sum": () => {
		const params = { actor: ActorId, doc: DocId } as const
		const guarded = g.updateProgram(
			"op",
			L,
			g.call,
			g
				.transition(L)
				.params(params)
				.changes((u, p) => {
					const active = u.guard((r) =>
						r.atom(Standing, { actor: p.actor, active: g.bool.of(true) })
					)
					return [
						active.insert(TagCount, (r) => {
							const { a } = r.vars({ a: Audit })
							return r.atom(Audit, { doc: p.doc, tag: a.tag }).project({ tag: a.tag, n: r.count() })
						}),
						active.insert(TallyLeast, (r) => {
							const { a } = r.vars({ a: Audit })
							return r
								.atom(Audit, { doc: p.doc, tag: a.tag })
								.project({ n: r.count(), lo: r.min(a.tag) })
						}),
						u.insert(Tally, (r) => {
							const { a } = r.vars({ a: Audit })
							return r
								.atom(Audit, { doc: p.doc, tag: a.tag })
								.project({ n: r.count(), s: r.sum(a.tag) })
						})
					]
				}),
			[],
			[],
			() => []
		)
		const manual = g.updateProgram(
			"op",
			L,
			g.call,
			g
				.transition(L)
				.params(params)
				.changes((u, p) => [
					u.insert(TagCount, (r) => {
						const { a } = r.vars({ a: Audit })
						return r
							.atom(Standing, { actor: p.actor, active: g.bool.of(true) })
							.atom(Audit, { doc: p.doc, tag: a.tag })
							.project({ tag: a.tag, n: r.count() })
					}),
					u.insert(TallyLeast, (r) => {
						const { a } = r.vars({ a: Audit })
						return r
							.atom(Standing, { actor: p.actor, active: g.bool.of(true) })
							.atom(Audit, { doc: p.doc, tag: a.tag })
							.project({ n: r.count(), lo: r.min(a.tag) })
					}),
					u.insert(Tally, (r) => {
						const { a } = r.vars({ a: Audit })
						return r
							.atom(Audit, { doc: p.doc, tag: a.tag })
							.project({ n: r.count(), s: r.sum(a.tag) })
					})
				]),
			[],
			[],
			() => []
		)
		return [guarded, manual]
	}
}

export const guardedTransitionsEqualManualRules = property.exhaust(
	finite((source) => source.draw(element(equivalenceCases))),
	{
		needs: {},
		situations: [],
		check: () => (c: EquivalenceCase) =>
			Effect.sync(() => {
				const [guarded, manual] = makePair[c]()
				assert.deepEqual(
					describeProgram(guarded),
					describeProgram(manual),
					`${c}: guarded description equals manual description`
				)
			}),
		oracle: {
			kind: "specification",
			name: "u.guard and t.guard lower to the exact same canonical schema description as repeating the guard on every change"
		},
		box: "every change kind, lifting form, nesting, sequential/parallel composition, bind interaction, cross-boundary selection deduplication, and the aggregations a guard stops (a grouped one, one holding a min) beside an unguarded count and sum",
		kept: [],
		kills: [
			{
				file: "packages/schema/src/program.ts",
				original: "atoms: [...lowered.atoms, ...bodyRule.atoms],",
				replacement: "atoms: [...bodyRule.atoms],",
				why: "Guarded rules drop the guard's atoms, leaving changes unguarded."
			},
			{
				file: "packages/schema/src/program.ts",
				original:
					"\t\t\t\t\t\t\t\t\t\t\t\t\tselection: mergeSelections([\n\t\t\t\t\t\t\t\t\t\t\t\t\t\t...lowered.selectionGroups,\n\t\t\t\t\t\t\t\t\t\t\t\t\t\tbodyRule.selection\n\t\t\t\t\t\t\t\t\t\t\t\t\t]),",
				replacement: "\t\t\t\t\t\t\t\t\t\t\t\t\tselection: bodyRule.selection,",
				why: "Guarded rules drop the guard's selection conjuncts."
			},
			{
				file: "packages/schema/src/program.ts",
				original: "lower: (l) => (outerGuards) => inner.lower(l)([compiled, ...outerGuards])",
				replacement: "lower: (l) => (outerGuards) => inner.lower(l)(outerGuards)",
				why: "t.guard drops its compiled guard instead of forwarding it to every stratum."
			},
			{
				file: "packages/schema/src/rule.ts",
				original:
					': { kind: "attribute", atom: site.atom + activeOffset, attribute: site.attribute }',
				replacement: ': { kind: "attribute", atom: site.atom, attribute: site.attribute }',
				why: "Body variables ignore atomOffset when guard atoms precede them, corrupting attribute indexes."
			}
		]
	}
)

const refusalCases = [
	"guard with zero atoms and zero selections",
	"guard returning a non-guard value",
	"guard body is not a function",
	"guard reading an unbound variable",
	"duplicate selection inside one guard",
	"u.guard over a change of a relation parameter of no attribute",
	"t.guard over a change of a relation parameter of no attribute",
	"an insert of literal tuples of no tuple",
	"u.guard over an insert whose rule projects only a count and a sum",
	"t.guard over an insert whose rule projects only a count",
	"t.guard over g.sequential holding an insert whose rule projects only a sum"
] as const
type RefusalCase = (typeof refusalCases)[number]

/** A function as a JavaScript caller calls it: of any argument (a method's parameter, which tsc reads bivariantly). */
type Untyped<R> = { call(given: unknown): R }["call"]

/** A JavaScript caller's call of `f` on `given`, which tsc does not see. */
const untyped = <R>(f: Untyped<R>, given: unknown): R => f(given)

const refusalOf: Readonly<
	Record<RefusalCase, { readonly build: () => g.AnyProgram; readonly match: string }>
> = {
	"guard with zero atoms and zero selections": {
		build: () => {
			const base = g
				.transition(L)
				.params({ doc: DocId })
				.changes((u, p) => [u.put(Doc, (r) => r.project({ doc: p.doc, rev: g.natural.of(1n) }))])
			return g.updateProgram(
				"bad",
				L,
				g.call,
				untyped(base.guard, (r: unknown) => r),
				[],
				[],
				() => []
			)
		},
		match: "a guard needs at least one atom or selection"
	},
	"guard returning a non-guard value": {
		build: () =>
			g.updateProgram(
				"bad",
				L,
				g.call,
				g
					.transition(L)
					.params({ doc: DocId })
					.changes((u, p) => {
						const guarded = untyped(u.guard, () => 42)
						return [guarded.put(Doc, (r) => r.project({ doc: p.doc, rev: g.natural.of(1n) }))]
					}),
				[],
				[],
				() => []
			),
		match: "no guard"
	},
	"guard body is not a function": {
		build: () =>
			g.updateProgram(
				"bad",
				L,
				g.call,
				g
					.transition(L)
					.params({ doc: DocId })
					.changes((u, p) => {
						const guarded = untyped(u.guard, "not a function")
						return [guarded.put(Doc, (r) => r.project({ doc: p.doc, rev: g.natural.of(1n) }))]
					}),
				[],
				[],
				() => []
			),
		match: "no function"
	},
	"guard reading an unbound variable": {
		build: () => {
			const base = g
				.transition(L)
				.params({ doc: DocId })
				.changes((u, p) => [u.put(Doc, (r) => r.project({ doc: p.doc, rev: g.natural.of(1n) }))])
			const bad = (r: g.GuardRule<(typeof L)["relationNames"][number], never, never, false>) => {
				const { s } = r.vars({ s: Standing })
				return r.select(g.ge(s.level, g.int8.of(1n)))
			}
			return g.updateProgram("bad", L, g.call, untyped(base.guard, bad), [], [], () => [])
		},
		match: "unbound variable s.level"
	},
	"duplicate selection inside one guard": {
		build: () =>
			g.updateProgram(
				"bad",
				L,
				g.call,
				g
					.transition(L)
					.params({ doc: DocId })
					.changes((u, p) => [u.put(Doc, (r) => r.project({ doc: p.doc, rev: g.natural.of(1n) }))])
					.guard((r, p) =>
						r.select(r.antijoin(Frozen, { doc: p.doc })).select(r.antijoin(Frozen, { doc: p.doc }))
					),
				[],
				[],
				() => []
			),
		match: "a set holds two equal elements"
	},
	"u.guard over a change of a relation parameter of no attribute": {
		build: () =>
			g.updateProgram(
				"bad",
				L,
				g.call,
				g
					.transition(L)
					.params({ actor: ActorId, tags: g.relationParam({}) })
					.changes((u, p) => {
						const active = u.guard((r) =>
							r.atom(Standing, { actor: p.actor, active: g.bool.of(true) })
						)
						return [untyped((tags: never) => active.insert(DocTag, tags), p.tags)]
					}),
				[],
				[],
				() => []
			),
		match: "the relation parameter tags needs at least one attribute"
	},
	"t.guard over a change of a relation parameter of no attribute": {
		build: () =>
			g.updateProgram(
				"bad",
				L,
				g.call,
				g
					.transition(L)
					.params({ actor: ActorId, tags: g.relationParam({}) })
					.changes((u, p) => [untyped((tags: never) => u.insert(DocTag, tags), p.tags)])
					.guard((r, p) => r.atom(Standing, { actor: p.actor, active: g.bool.of(true) })),
				[],
				[],
				() => []
			),
		match: "the relation parameter tags needs at least one attribute"
	},
	"an insert of literal tuples of no tuple": {
		build: () =>
			g.updateProgram(
				"bad",
				L,
				g.call,
				g
					.transition(L)
					.params({ actor: ActorId })
					.changes((u) => [
						u.insert(
							DocDraft,
							untyped((rows: never) => g.tuples(DocDraft, rows), [])
						)
					]),
				[],
				[],
				() => []
			),
		match: "the tuples of DocDraft need at least one tuple"
	},
	"u.guard over an insert whose rule projects only a count and a sum": {
		build: () =>
			g.updateProgram(
				"bad",
				L,
				g.call,
				g
					.transition(L)
					.params({ actor: ActorId, doc: DocId })
					.changes((u, p) => {
						const active = u.guard((r) =>
							r.atom(Standing, { actor: p.actor, active: g.bool.of(true) })
						)
						return [
							active.insert(Tally, (r) => {
								const { a } = r.vars({ a: Audit })
								return r
									.atom(Audit, { doc: p.doc, tag: a.tag })
									.project({ n: r.count(), s: r.sum(a.tag) })
							})
						]
					}),
				[],
				[],
				() => []
			),
		match: "a guarded insert of Tally needs at least one grouping term"
	},
	"t.guard over an insert whose rule projects only a count": {
		build: () =>
			g.updateProgram(
				"bad",
				L,
				g.call,
				g
					.transition(L)
					.params({ actor: ActorId, doc: DocId })
					.changes((u, p) => [
						u.insert(Tally, (r) => {
							const { a } = r.vars({ a: Audit })
							return r
								.atom(Audit, { doc: p.doc, tag: a.tag })
								.project({ n: r.count(), s: g.int8.of(0n) })
						}),
						u.insert(TagCount, (r) => {
							const { a } = r.vars({ a: Audit })
							return r.atom(Audit, { doc: p.doc, tag: a.tag }).project({ n: r.count() })
						})
					])
					.guard((r, p) => r.atom(Standing, { actor: p.actor, active: g.bool.of(true) })),
				[],
				[],
				() => []
			),
		match: "a guarded insert of TagCount needs at least one grouping term"
	},
	"t.guard over g.sequential holding an insert whose rule projects only a sum": {
		build: () =>
			g.updateProgram(
				"bad",
				L,
				g.call,
				g
					.sequential(
						g
							.transition(L)
							.params({ actor: ActorId, doc: DocId })
							.changes((u, p) => [
								u.put(Doc, (r) => r.project({ doc: p.doc, rev: g.natural.of(1n) }))
							]),
						g
							.transition(L)
							.params({ actor: ActorId, doc: DocId })
							.changes((u, p) => [
								u.insert(Tally, (r) => {
									const { a } = r.vars({ a: Audit })
									return r.atom(Audit, { doc: p.doc, tag: a.tag }).project({ s: r.sum(a.tag) })
								})
							])
					)
					.guard((r, p) => r.atom(Standing, { actor: p.actor, active: g.bool.of(true) })),
				[],
				[],
				() => []
			),
		match: "a guarded insert of Tally needs at least one grouping term"
	}
}

export const invalidGuardsAreRefused = property.exhaust(
	finite((source) => source.draw(element(refusalCases))),
	{
		needs: {},
		situations: [],
		check: () => (c: RefusalCase) =>
			Effect.sync(() => {
				const described = descOf(repoRoot, [
					{ module: "guard-refusal.schema.ts", export: "L", value: L },
					{ module: "guard-refusal.schema.ts", export: "bad", value: refusalOf[c].build() }
				])
				assert.ok(
					described.kind === "refused" &&
						Arr.some(described.refusals, (r) => Str.includes(refusalOf[c].match)(r.message)),
					`${c} is refused with ${JSON.stringify(refusalOf[c].match)}`
				)
			}),
		oracle: {
			kind: "specification",
			name: "guardOf and runGuard refusal rules (GZ0101, GZ0102, GZ0110), canonical set uniqueness, a relation parameter's heading of at least one attribute (GZ0101), literal tuples of at least one tuple (GZ0102), and a guarded change of at least one grouping term where its rule projects only counts and sums (GZ0101)"
		},
		box: "vacuous guard, non-guard return, non-function body, unbound guard variable, intra-guard duplicate selection, a guarded change (u.guard, t.guard) of a relation parameter of no attribute, literal tuples of no tuple, and a guarded change (u.guard, t.guard, t.guard over g.sequential) whose rule projects only counts and sums",
		kept: [],
		kills: [
			{
				file: "packages/schema/src/rule.ts",
				original: "clause.atoms.length === 0 && clause.selection.length === 0,",
				replacement: "false,",
				why: "A guard with zero atoms and zero selections is accepted."
			},
			{
				file: "packages/schema/src/program.ts",
				original:
					'values.length > 0 && values.every((v) => "head" in v && v.overNone === "valued"),',
				replacement: "false,",
				why: "A guarded change whose rule projects only counts and sums is accepted, and writes its tuple of zeros where the guard fails."
			},
			{
				file: "packages/schema/src/program.ts",
				original: "[...t.refusals, ...params.refusals, ...compiled.refusals, ...t.underGuard],",
				replacement: "[...t.refusals, ...params.refusals, ...compiled.refusals],",
				why: "t.guard drops the refusals its changes hold under a guard."
			},
			{
				file: "packages/schema/src/program.ts",
				original: "parts.flatMap((p) => p.underGuard),",
				replacement: "[],",
				why: "A composition forgets which of its parts' changes no guard stops."
			}
		]
	}
)
