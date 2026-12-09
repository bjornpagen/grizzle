import type { ResolvedSelection, ResolvedSide } from "#compiler/analysis/theory/laws.ts"
import type { LawSide } from "#compiler/analysis/theory/query.ts"
import type { FamilyName } from "#compiler/core/causes.ts"
import type { LawStatement, Part } from "#compiler/core/identity.ts"
import { termText } from "#compiler/ir/desc.ts"
import type { TypedLiteral } from "#compiler/ir/expr.ts"
import type { MemberShape } from "#compiler/ir/family.ts"
import type { LawField, TheoryRelation } from "#compiler/ir/law.ts"
import { languagePattern, predicateSource } from "#compiler/scalar/compute/predicate-source.ts"

/** A conjunct of a side as a law's statement spells it: its canonical text, which its identity states, its author's
 * predicate (scalar/compute/predicate-source.ts), which its display reads, and the names of the fields of its relation it reads, in
 * the relation's field order. */
export interface SpelledConjunct {
	readonly text: string
	readonly display: string
	readonly reads: ReadonlyArray<string>
}

/**
 * How a statement spells what it names: each relation and roster by its name, each field by its own name on its
 * relation, each selection by its conjuncts in canonical order, and each literal by its value at the field it meets.
 * The schema's own spelling (ownSpelling) names each as the schema declares it, which is what every installed name is
 * minted from. A draft spells the target's statements as the previous snapshot names what they read
 * (laws/model/restate.ts), so a statement a declared rename only renames has the identity the previous snapshot
 * recorded for it.
 */
export interface Spelling {
	readonly relation: (relation: string) => string
	readonly field: (relation: string, field: string) => string
	readonly conjuncts: (
		relation: TheoryRelation,
		selection: ResolvedSelection
	) => ReadonlyArray<SpelledConjunct>
	/** A side of a rule over a query's conjuncts' canonical texts (query.ts LawSide), in canonical order. */
	readonly texts: (side: LawSide) => ReadonlyArray<string>
	/** A side of a rule over a query's conjuncts as their author's predicates, in the order of its texts. */
	readonly displays: (side: LawSide) => ReadonlyArray<string>
	readonly literal: (value: TypedLiteral, at: LawField) => TypedLiteral
}

/** The schema's own spelling: every name as the schema declares it. */
export const ownSpelling: Spelling = Object.freeze({
	relation: (relation: string) => relation,
	field: (_relation: string, field: string) => field,
	conjuncts: (_relation: TheoryRelation, selection: ResolvedSelection) =>
		selection.conjuncts.map((c) => ({
			text: c.text,
			display: predicateSource(c.predicate, (f) => f, languagePattern),
			reads: c.reads.map((f) => f.name)
		})),
	texts: (side: LawSide) => side.texts,
	displays: (side: LawSide) =>
		side.selection.conjuncts.map((c) => predicateSource(c, (f) => f, languagePattern)),
	literal: (value: TypedLiteral) => value
})

/**
 * A side as a law's statement spells it, over a stored relation (`spelledSide`) or a query (`spelledRuleSide`): its
 * relation; its part of the identity, its relation, its terms and its conjuncts by their canonical texts; its stem's
 * lead; its terms as the stem spells them; and its display, its relation and terms, then each conjunct as its author's
 * predicate.
 */
export interface SpelledSide {
	readonly relation: string
	readonly part: Part
	readonly stem: ReadonlyArray<string>
	readonly terms: ReadonlyArray<string>
	readonly display: string
}

/** A side's display: its relation, its terms, then each conjunct's display, joined by `and`. */
const sideDisplay = (
	relation: string,
	terms: ReadonlyArray<string>,
	conjuncts: ReadonlyArray<string>
): string =>
	`${relation}(${terms.join(", ")})${conjuncts.length === 0 ? "" : ` where ${conjuncts.join(" and ")}`}`

/**
 * A side over a stored relation as a law's statement spells it (SpelledSide): its stem's lead its relation, then the
 * fields each conjunct reads; its terms each a field, or pred of one.
 */
export const spelledSide = (side: ResolvedSide, spell: Spelling): SpelledSide => {
	const relation = spell.relation(side.relation)
	const conjuncts = spell.conjuncts(side.rel, side.selection)
	const terms = side.terms.map((t) =>
		termText({ ...t, field: spell.field(side.relation, t.field) })
	)
	return {
		relation,
		part: [
			relation,
			side.terms.map((t) => [t.kind, spell.field(side.relation, t.field)]),
			conjuncts.map((c) => c.text)
		],
		stem: [relation, ...conjuncts.flatMap((c) => c.reads)],
		terms,
		display: sideDisplay(
			relation,
			terms,
			conjuncts.map((c) => c.display)
		)
	}
}

/**
 * A side of a rule over a query as a law's statement spells it (SpelledSide): its conjuncts' texts and displays the
 * spelling's of the query (Spelling `texts`, `displays`); its stem's lead its relation alone, and its stem's terms its
 * terms' fields.
 */
export const spelledRuleSide = (side: LawSide, spell: Spelling): SpelledSide => {
	const relation = spell.relation(side.relation)
	return {
		relation,
		part: [
			relation,
			side.terms.map((t) => [t.kind, spell.field(side.relation, t.field)]),
			spell.texts(side)
		],
		stem: [relation],
		terms: side.terms.map((t) => spell.field(side.relation, t.field)),
		display: sideDisplay(
			relation,
			side.terms.map((t) => termText({ ...t, field: spell.field(side.relation, t.field) })),
			spell.displays(side)
		)
	}
}

/** fin(O, n), a family's slots as a statement spells them. */
export const spelledSlots = (id: FamilyName, spell: Spelling): string =>
	`fin(${spell.relation(id.owner)}, ${spell.field(id.owner, id.count)})`

/** What a family's or a tree's law states: its slots, its member, the member's terms (its group fields in key order,
 * then its index field where the index is a field), and its shape's kind (ir/family.ts MemberShape): a tree, whose terms
 * are its root fields, its parent and its index, or an ordered or counted family. */
export interface FamilyStated {
	readonly id: FamilyName
	readonly member: string
	readonly terms: ReadonlyArray<LawField>
	readonly kind: MemberShape["kind"]
}

/**
 * A family's or a tree's law as the naming door states it: a family by its order, its slots and its member's terms, a
 * tree by its slots and its member's terms, its root fields first, each led by the law's shape. The one statement both
 * the law and the drawn law columns it names (analysis/theory/families.ts) are minted from.
 */
export const familyStatement = (f: FamilyStated, spell: Spelling): LawStatement => {
	const member = spell.relation(f.member)
	const owner = spell.relation(f.id.owner)
	const count = spell.field(f.id.owner, f.id.count)
	const terms = f.terms.map((x) => spell.field(f.member, x.name))
	const slots = spelledSlots(f.id, spell)
	switch (f.kind) {
		case "tree":
			return {
				parts: ["tree", owner, count, terms],
				stem: [member, "tree", count],
				display: `tree ${member}(${terms.join(", ")}) in ${slots}`
			}
		case "ordered":
		case "counted": {
			const order = f.kind
			return {
				parts: ["family", order, owner, count, member, terms],
				stem: [member, order, owner, count],
				display: `${order} ${member}(${terms.join(", ")}) in ${slots}`
			}
		}
	}
}
