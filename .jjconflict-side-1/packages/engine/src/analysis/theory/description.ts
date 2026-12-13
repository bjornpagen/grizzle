import { mapNonEmpty } from "@bjornpagen/grizzle-text/base/nonempty"
import type { LawIdentity, ResolvedSide, TheoryLaw } from "#compiler/analysis/theory/laws.ts"
import {
	lawOfRule,
	type LawSide,
	type QueryRule,
	type RuleLaw
} from "#compiler/analysis/theory/query.ts"
import {
	everyFact,
	type ExprDesc,
	type SideDesc,
	type TermDesc,
	type TransitionSideDesc,
	type TransitionTargetDesc
} from "#compiler/ir/desc.ts"
import { type Family, orderOf } from "#compiler/ir/family.ts"
import { fieldNames, isPrimaryKey } from "#compiler/ir/law.ts"
import { recordedLaw } from "#compiler/runtime/law-entry.ts"
import type { OwnedTransitionLaw } from "#compiler/schema/own.ts"
import type {
	RecordedLaw,
	StatedLaw,
	StatedTransitionLaw
} from "#compiler/types/changeset/changeset.ts"

/**
 * The description of a law as grizzle's artifacts record it (types/changeset RecordedLaw): what the law states, which an
 * `invariant-rejected` outcome names, built from the law's identity, so two laws of one schema have the same description
 * exactly when they are one law (theory.ts lawStatement states the same parts as the naming door's identity), with the
 * catalog entry its statements' author declares beside it, where one does (runtime/law-entry.ts recordedLaw). It is
 * frozen, shared by every outcome that names the law, which names it with its entry (namedLaw).
 */
export const lawDescription = (law: LawIdentity & Pick<TheoryLaw, "entry">): RecordedLaw =>
	recordedLaw(statedLaw(law), law.entry)

/**
 * What a law states (types/changeset StatedLaw), from its identity. A side names its terms and its selection's
 * conjuncts, each as its Description states it.
 */
const statedLaw = (law: LawIdentity): StatedLaw => {
	const side = sideOf
	const d = law.detail
	switch (d.kind) {
		case "key": {
			const fields = fieldNames(d.key.fields)
			return isPrimaryKey(d.key)
				? Object.freeze({ kind: "primaryKey", relation: d.relation, fields: Object.freeze(fields) })
				: Object.freeze({
						kind: "key",
						side: Object.freeze({
							relation: d.relation,
							terms: Object.freeze(
								mapNonEmpty(d.key.fields, (f): TermDesc =>
									Object.freeze({ kind: "field", field: f.name })
								)
							),
							selection: everyFact
						})
					})
		}
		case "check":
			return Object.freeze({ kind: "check", relation: d.relation, name: d.name })
		case "domain":
			return domainLaw(d.domain)
		case "projectedKey":
		case "storedKey":
			return Object.freeze({ kind: "key", side: side(d.side) })
		case "containment":
			return Object.freeze({
				kind: d.pairing.kind === "range" ? "coverage" : "contained",
				from: side(d.from),
				to: side(d.to)
			})
		case "family":
			return Object.freeze({
				kind: "family",
				order: orderOf(d.family),
				member: memberSide(d.family),
				slots: Object.freeze(d.family.id)
			})
		case "tree": {
			const terms: SideDesc["terms"] = [
				Object.freeze({ kind: "field", field: d.family.shape.parent.name }),
				Object.freeze({ kind: "field", field: d.family.shape.index.field.name })
			]
			return Object.freeze({
				kind: "tree",
				member: Object.freeze({
					relation: d.family.member.name,
					terms: Object.freeze(terms),
					selection: everyFact
				}),
				slots: Object.freeze(d.family.id),
				root: Object.freeze(mapNonEmpty(d.family.shape.root, (r) => r.name))
			})
		}
		case "rule":
			return ruleDescription(d.rule)
		case "fold":
			return Object.freeze({
				kind: "fold",
				family: Object.freeze(d.family),
				monoid: d.monoid,
				step: side(d.step),
				end: side(d.end)
			})
	}
}

/**
 * A rule over a query as an outcome names it, as the same rule over stored relations is: a containment by its sides, a
 * key by its side, a check by its relation and name, a side's relation the derived relation it reads.
 */
const ruleDescription = (rule: QueryRule): StatedLaw =>
	rule.kind === "transition"
		? Object.freeze({ kind: "transition", law: statedTransitionLaw(rule.law) })
		: ruleLawDescription(lawOfRule(rule))

/** A law over a transition as an outcome names it (StatedTransitionLaw): a containment's sides its pairs' terms. */
const statedTransitionLaw = (law: OwnedTransitionLaw): StatedTransitionLaw => {
	switch (law.kind) {
		case "empty":
		case "check":
			return Object.freeze({ kind: law.kind, name: law.name, source: law.source })
		case "key":
			return Object.freeze({ kind: "key", side: law.side })
		case "contained": {
			const from: TransitionSideDesc = Object.freeze({
				...law.left,
				terms: mapNonEmpty(law.pairs, (p) => p.left)
			})
			const terms = mapNonEmpty(law.pairs, (p) => p.right)
			const right = law.right
			const to: TransitionTargetDesc =
				right.kind === "relation"
					? Object.freeze({ kind: "relation", side: Object.freeze({ ...right.scope, terms }) })
					: Object.freeze({ kind: "transition", side: Object.freeze({ ...right.scope, terms }) })
			return Object.freeze({ kind: "contained", from, to })
		}
	}
}

/** A rule over a query's law as an outcome names it (`ruleDescription`). */
const ruleLawDescription = (law: RuleLaw<LawSide>): StatedLaw => {
	switch (law.kind) {
		case "contained":
			return Object.freeze({
				kind: "contained",
				from: ruleSideOf(law.from),
				to: ruleSideOf(law.to)
			})
		case "key":
			return Object.freeze({ kind: "key", side: ruleSideOf(law.side) })
		case "check":
			return Object.freeze({ kind: "check", relation: law.side.relation, name: law.name })
	}
}

/** A rule over a query's side as its statement declares it. */
const ruleSideOf = (side: LawSide): SideDesc => sideDesc(side, [...side.selection.conjuncts])

/** A domain's law, wherever the domain is installed (theory.ts domainLawIdentity): its name. */
export const domainLaw = (domain: string): StatedLaw => Object.freeze({ kind: "domain", domain })

/** A side of a law as its statement declares it: its relation, its terms and its selection's conjuncts. */
const sideOf = (side: ResolvedSide): SideDesc =>
	sideDesc(
		side,
		side.selection.conjuncts.map((c) => c.predicate)
	)

/** A side's Description: its relation, its terms, and `conjuncts`, its selection's, frozen in place. */
const sideDesc = (
	side: Pick<SideDesc, "relation" | "terms">,
	conjuncts: Array<ExprDesc>
): SideDesc =>
	Object.freeze({
		relation: side.relation,
		terms: Object.freeze(
			mapNonEmpty(side.terms, (t): TermDesc => Object.freeze({ kind: t.kind, field: t.field }))
		),
		selection: Object.freeze({ conjuncts: Object.freeze(conjuncts) })
	})

/** A family's member side as its statement declares it: every fact of its member, over its group then its index. */
const memberSide = (f: Pick<Family, "member" | "group" | "shape">): SideDesc => {
	const group = mapNonEmpty(f.group, (p): TermDesc =>
		Object.freeze({ kind: "field", field: p.member.name })
	)
	const terms: SideDesc["terms"] =
		f.shape.index.kind === "field"
			? [...group, Object.freeze({ kind: "field", field: f.shape.index.field.name })]
			: group
	return Object.freeze({
		relation: f.member.name,
		terms: Object.freeze(terms),
		selection: everyFact
	})
}
