import type { ResolvedSelection, ResolvedSide } from "#compiler/analysis/theory/laws.ts"
import type { LawSide } from "#compiler/analysis/theory/query.ts"
import { ownedText, withoutSourceLocs } from "#compiler/core/canonical.ts"
import type { FamilyName } from "#compiler/core/causes.ts"
import type { LawStatement, Part } from "#compiler/core/identity.ts"
import { exprFieldReads, type TermDesc, termText } from "#compiler/ir/desc.ts"
import type { TypedLiteral } from "#compiler/ir/expr.ts"
import type { MemberShape } from "#compiler/ir/family.ts"
import type { LawField, TheoryRelation } from "#compiler/ir/law.ts"
import { languagePattern, predicateSource } from "#compiler/scalar/compute/predicate-source.ts"

/** A conjunct of a side as a law's statement spells it: its canonical text, which its identity states, its author's
 * predicate (scalar/compute/predicate-source.ts), which its display reads, and the names of the fields of its relation it reads, in
 * the relation's field order, a derived relation's its heading's, which its stem reads. */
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
	/** A side of a rule over a query's conjuncts (query.ts LawSide), in canonical order, as a stored relation's are. */
	readonly ruleConjuncts: (side: LawSide) => ReadonlyArray<SpelledConjunct>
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
	ruleConjuncts: (side: LawSide) =>
		side.selection.conjuncts.map((c) => {
			const reads = exprFieldReads(c)
			return {
				text: ownedText(c, withoutSourceLocs),
				display: predicateSource(c, (f) => f, languagePattern),
				reads: side.heading.filter((f) => reads.includes(f))
			}
		}),
	literal: (value: TypedLiteral) => value
})

/**
 * A side as a law's statement spells it, over a stored relation (`spelledSide`) or a query (`spelledRuleSide`), by one
 * rule (`spelled`): its relation; its part of the identity, its relation, its terms and its conjuncts by their canonical
 * texts; its stem's lead, its relation, then the fields each conjunct reads; its terms, each a field or pred of one, as
 * the stem spells them; and its display, its relation and terms, then each conjunct as its author's predicate.
 */
export interface SpelledSide {
	readonly relation: string
	readonly part: Part
	readonly stem: ReadonlyArray<string>
	readonly terms: ReadonlyArray<string>
	readonly display: string
}

/** A side of `relation` reading `terms` under `conjuncts`, spelled by `spell` (SpelledSide), whatever it reads. */
const spelled = (
	relation: string,
	terms: ReadonlyArray<TermDesc>,
	conjuncts: ReadonlyArray<SpelledConjunct>,
	spell: Spelling
): SpelledSide => {
	const name = spell.relation(relation)
	const fields = terms.map((t) => ({ ...t, field: spell.field(relation, t.field) }))
	const texts = fields.map(termText)
	return {
		relation: name,
		part: [name, fields.map((t) => [t.kind, t.field]), conjuncts.map((c) => c.text)],
		stem: [name, ...conjuncts.flatMap((c) => c.reads)],
		terms: texts,
		display: `${name}(${texts.join(", ")})${
			conjuncts.length === 0 ? "" : ` where ${conjuncts.map((c) => c.display).join(" and ")}`
		}`
	}
}

/** A side over a stored relation as a law's statement spells it (SpelledSide), its conjuncts Spelling `conjuncts`. */
export const spelledSide = (side: ResolvedSide, spell: Spelling): SpelledSide =>
	spelled(side.relation, side.terms, spell.conjuncts(side.rel, side.selection), spell)

/** A side of a rule over a query as a law's statement spells it (SpelledSide), its conjuncts Spelling `ruleConjuncts`. */
export const spelledRuleSide = (side: LawSide, spell: Spelling): SpelledSide =>
	spelled(side.relation, side.terms, spell.ruleConjuncts(side), spell)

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
