import { defect } from "@bjornpagen/grizzle-text/base/invariant"
import { mapNonEmpty, type NonEmptyReadonlyArray } from "@bjornpagen/grizzle-text/base/nonempty"
import { type DrawnRole, drawnNamed } from "#compiler/analysis/theory/families.ts"
import type { TheoryLaw } from "#compiler/analysis/theory/laws.ts"
import type { Theory } from "#compiler/analysis/theory/theory.ts"
import { contentDigest, identifierOf, type Identity } from "#compiler/core/identity.ts"
import type { LawId } from "#compiler/core/ids.ts"
import type { TypedLiteral } from "#compiler/ir/expr.ts"
import type { AxisKind, Family } from "#compiler/ir/family.ts"
import type { LawField } from "#compiler/ir/law.ts"

/**
 * The part a field grizzle draws or accumulates plays in what fills it (analysis/theory/families.ts Namings): its
 * family's or tree's index or count, a tree's parent, start or end, a fold's before, after or end of plane `plane`, or
 * the copy a containment riding a family's axis carries (ir/family.ts PairCarrier `copy`): along its predecessor or
 * last axis, or along its owner axis with the rule its root holds by (`root`): a tree's root, which has no parent to
 * copy, holds the axis's base (`base`), so a draft that meets another rule there draws the copy again; a sequence's
 * holds none (`none`), every member having its owner.
 */
export type FillRole =
	| { readonly kind: DrawnRole }
	| { readonly kind: "before" | "after" | "foldEnd"; readonly plane: 0 | 1 }
	| { readonly kind: "copy"; readonly axis: "predecessor" | "last" }
	| { readonly kind: "copy"; readonly axis: "owner"; readonly root: "none" | "base" }

/**
 * What fills a field grizzle draws or accumulates, and every law that says what the field holds. A field's values are
 * its filler's over the stored rows, so two fillers that differ in a role, a law or a carried pair fill it differently,
 * and one a declaration only renames fills it alike.
 *
 * - `stated`: a family's or tree's own field, or a fold's: its role and its laws, its family's first, then its fold's.
 * - `carried`: a copy a riding containment carries along an axis of `family`, whose law is `law`: the pair `from` ← `to`,
 *   its field `from` of the axis's `source` relation and the target row's field `to` of its `target`, and `carriers`, the containments that state the pair,
 *   in the theory's order. A copy holds its target's value along the axis whatever else those containments state, so
 *   it is its pair's, never its carriers': a draft reads the pair's carriers off the previous snapshot (FillSpelling
 *   `carriers`), and a sibling pair added to or taken from a carrier leaves every other copy it carries as it is.
 */
export type Filler =
	| {
			readonly kind: "stated"
			readonly role: Exclude<FillRole, { readonly kind: "copy" }>
			readonly laws: NonEmptyReadonlyArray<TheoryLaw>
	  }
	| CarriedFiller

/** A copy's filler (Filler `carried`). */
export interface CarriedFiller {
	readonly kind: "carried"
	readonly role: Extract<FillRole, { readonly kind: "copy" }>
	readonly family: Family
	readonly law: TheoryLaw
	readonly source: string
	readonly from: LawField
	readonly target: string
	readonly to: LawField
	readonly carriers: NonEmptyReadonlyArray<TheoryLaw>
}

/** How a writing record spells what fills a field (deploy/snapshot/build.ts fieldWriting): each law by its identity, a
 * copy's carriers by the identifiers of the laws that state its pair, and a start by its literal, the schema's own
 * (ownFill), or as the previous snapshot names them (deploy/diff/declared.ts PreviousFill), none where it states no
 * such law. */
export interface FillSpelling {
	readonly law: (law: TheoryLaw) => Identity<"law">
	readonly carriers: (copy: CarriedFiller) => NonEmptyReadonlyArray<LawId>
	readonly literal: (value: TypedLiteral, at: LawField) => TypedLiteral
}

/** The schema's own spelling of what fills a field. */
export const ownFill: FillSpelling = {
	law: (law) => law.named,
	carriers: (copy) => mapNonEmpty(copy.carriers, (law) => law.id),
	literal: (value) => value
}

/**
 * A law as a writing record states it: the digest of its identity, what it is (core/identity.ts contentDigest of its
 * canonical text), never its identifier, so a law only spelled otherwise, its identifier's stem cut to another budget,
 * fills every field it fills alike. The snapshot records it beside the law (deploy/snapshot/types.ts SnapshotLaw).
 */
export const lawDigest = (law: Identity<"law">): string => contentDigest(law.canonical)

/** The laws a filler's record digests, as `spell` spells them: a stated filler's laws, a copy's family's law then its
 * carriers, each law by its digest (`lawDigest`) and each carrier by its identifier, which a draft reads off the previous
 * snapshot's laws (FillSpelling `carriers`). */
export const fillerLaws = (filler: Filler, spell: FillSpelling): NonEmptyReadonlyArray<string> =>
	filler.kind === "stated"
		? mapNonEmpty(filler.laws, (law) => lawDigest(spell.law(law)))
		: [lawDigest(spell.law(filler.law)), ...spell.carriers(filler)]

/**
 * The filler of every field the theory's families draw or accumulate, by relation and field name: each family's count,
 * a sequence's index and a tree's parent, start and end; each fold's named accumulators and ends; and each accumulated
 * field a riding containment's copy fills along an axis (ir/family.ts PairCarrier `copy`), its copy. The theory names
 * each such field by exactly one statement (Namings), so each has exactly one filler: a second is a defect.
 */
export const fillersOf = (theory: Theory): ReadonlyMap<string, ReadonlyMap<string, Filler>> => {
	const byId = new Map<LawId, TheoryLaw>(theory.laws.map((l) => [l.id, l] as const))
	const law = (id: LawId): TheoryLaw => {
		const found = byId.get(id)
		if (found === undefined) {
			defect(`the law ${id} a family names is a law of the theory`)
		}
		return found
	}
	const out = new Map<string, Map<string, Filler>>()
	const put = (relation: string, field: string, filler: Filler): void => {
		const of = out.getOrInsertComputed(relation, () => new Map<string, Filler>())
		if (of.has(field)) {
			defect(
				`the field ${relation}.${field} grizzle fills has one filler, which one statement names`
			)
		}
		of.set(field, filler)
	}
	for (const f of theory.families) {
		const family = law(identifierOf(f.law))
		const member = f.member.name
		const owner = f.owner.name
		for (const d of drawnNamed(f)) {
			put(d.relation.name, d.field.name, { kind: "stated", role: { kind: d.role }, laws: [family] })
		}
		for (const fold of f.folds) {
			const laws: NonEmptyReadonlyArray<TheoryLaw> = [family, law(identifierOf(fold.law))]
			for (const [p, plane] of fold.planes.entries()) {
				const at: 0 | 1 = p === 0 ? 0 : 1
				for (const kind of ["before", "after"] as const) {
					const c = plane[kind]
					if (c.kind === "field") {
						put(member, c.field.name, { kind: "stated", role: { kind, plane: at }, laws })
					}
				}
				put(owner, plane.end.name, { kind: "stated", role: { kind: "foldEnd", plane: at }, laws })
			}
		}
		const roles: { readonly [A in AxisKind]: CarriedFiller["role"] } = {
			owner: { kind: "copy", axis: "owner", root: f.shape.kind === "tree" ? "base" : "none" },
			predecessor: { kind: "copy", axis: "predecessor" },
			last: { kind: "copy", axis: "last" }
		}
		for (const axis of ["owner", "predecessor", "last"] as const) {
			const source = axis === "last" ? owner : member
			const target = axis === "owner" ? owner : member
			for (const pair of f.axes[axis]) {
				const from = pair.from
				if (
					pair.carrier === "copy" &&
					from.kind === "field" &&
					from.field.writing.kind === "accumulated"
				) {
					if (pair.to.kind !== "field") {
						defect(
							`the axis pair that carries the accumulated field ${source}.${from.field.name} copies a field`
						)
					}
					put(source, from.field.name, {
						kind: "carried",
						role: roles[axis],
						family: f,
						law: family,
						source,
						from: from.field,
						target,
						to: pair.to.field,
						carriers: mapNonEmpty(pair.laws, law)
					})
				}
			}
		}
	}
	return out
}
