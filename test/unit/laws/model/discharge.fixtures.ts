/** What the properties of discharge.test.ts read: the box's schemas, each law's discharge in an installation, and the
 * checks a drafted migration runs. */

import { defined } from "@bjornpagen/testing/assert"
import { element, type Gen } from "@bjornpagen/testing/gen"
import { Array as Arr } from "effect"
import type { TheoryLaw } from "#compiler/analysis/theory/laws.ts"
import type { LawId } from "#compiler/core/ids.ts"
import type { GenerateResult } from "#compiler/deploy/render/generate.ts"
import type { Installation } from "#compiler/physical/install/compile.ts"
import { Logic, Num } from "#compiler/public/compute.ts"
import { int4 } from "#compiler/public/fields.ts"
import {
	contained,
	key,
	mutable,
	on,
	relation,
	schema,
	select,
	unit
} from "#compiler/public/schema.ts"
import type { AnySchema } from "#compiler/types/schema/schema.ts"

/** A unit's header. */
const H = relation("H", { g: int4 }, ["g"])
/** Two relations keyed by H's unit first. */
const B = relation("B", { g: int4, i: int4, kind: int4 }, ["g", "i"])
const C = relation("C", { g: int4, i: int4, kind: int4 }, ["g", "i"])
/** A relation keyed apart from the unit. */
const D = relation("D", { i: int4, n: int4 }, ["i"])
/** A relation keyed by the unit first, each of its fields one of its key's. */
const E = relation("E", { g: int4, i: int4 }, ["g", "i"])
/** A relation keyed by the unit first, with a field beyond a superkey of its key. */
const F = relation("F", { g: int4, i: int4, kind: int4, n: int4 }, ["g", "i"])
/** A relation keyed by the unit first, with a declared key (g, j) beside its primary key. */
const G = relation("G", { g: int4, i: int4, j: int4 }, ["g", "i"])

/**
 * The box's containments, by what decides each one's discharge (laws/model/plan.ts containmentDischarge):
 *
 * - selected: C's facts of kind 1 in B, from a side selected by a comparison, unit-local;
 * - listed: B's facts of kind 1 or 2 in C's of kind 2, between two selected sides, unit-local;
 * - plain: C in B at B's primary key, neither side selected, into a target holding a field its terms do not read,
 *   unit-local;
 * - into declared key: C in G at G's declared key (g, j), neither side selected, into a target holding a field its terms
 *   do not read, unit-local;
 * - into superkey: C in F at (g, i, kind), a superkey of F's primary key and not every field of F, neither side
 *   selected, unit-local;
 * - into whole: C in E, neither side selected, every field of E one of its terms, unit-local;
 * - selected into whole: C's facts of kind 4 in E, a selected side into a target every field of which it reads,
 *   unit-local;
 * - across: C's facts of kind 3 in D at i alone, from a selected side, joined across units;
 * - computed: C's facts whose kind plus one is at least 4 in B, a side selected by a computed value, unit-local.
 */
export const containments = [
	"selected",
	"listed",
	"plain",
	"into declared key",
	"into superkey",
	"into whole",
	"selected into whole",
	"across",
	"computed"
] as const
type Containment = (typeof containments)[number]

/**
 * The containment into a target no key holds apart a case adds, or none: B is keyed by (g, i) and D by i, so neither
 * B(g, kind) nor D(n) holds a key.
 *
 * - unkeyed: C in B at (g, kind), neither side selected, unit-local;
 * - unkeyed across: C in D at kind against n, joined across units;
 * - unkeyed computed: C's facts whose kind plus one is at least 4 in B at (g, kind), selected by a computed value.
 */
const unkeyeds = ["none", "unkeyed", "unkeyed across", "unkeyed computed"] as const
type Unkeyed = (typeof unkeyeds)[number]

/** The relations a case declares mutable. */
const mutabilities = ["none", "B", "C", "B and C", "D"] as const
type Mutability = (typeof mutabilities)[number]

interface Case {
	readonly mutable: Mutability
	readonly unkeyed: Unkeyed
}

export const caseGen: Gen<Case> = (s) => ({
	mutable: s.draw(element(mutabilities)),
	unkeyed: s.draw(element(unkeyeds))
})

/** The unit of a group, which H, B and C sit in, and the unit of D's i. */
const groupUnit = unit("Group", { g: int4 }, "keyed")
const dUnit = unit("Ds", { i: int4 }, "keyed")

/** The relations of `mutable`, each of the box's, inside its unit. */
const mutableOf = (m: Mutability) => {
	switch (m) {
		case "none":
			return []
		case "B":
			return [groupUnit, mutable(B)]
		case "C":
			return [groupUnit, mutable(C)]
		case "B and C":
			return [groupUnit, mutable(B), mutable(C)]
		case "D":
			return [dUnit, mutable(D)]
	}
}

/** The statement of a case's unkeyed containment, none for none. */
const unkeyedOf = (u: Unkeyed) => {
	switch (u) {
		case "none":
			return []
		case "unkeyed":
			return [contained(on(C, "g", "kind"), on(B, "g", "kind"))]
		case "unkeyed across":
			return [contained(on(C, "kind"), on(D, "n"))]
		case "unkeyed computed":
			return [
				contained(
					on(
						select(C, (r) => Logic.ge(Num.add(r.kind, 1), 4n)),
						"g",
						"kind"
					),
					on(B, "g", "kind")
				)
			]
	}
}

/** The box's relations, by name. */
type Name = "H" | "B" | "C" | "D" | "E" | "F" | "G"

/** The relations each containment of the box reads. */
const reads: { readonly [K in Containment]: ReadonlyArray<Name> } = {
	selected: ["C", "B"],
	listed: ["B", "C"],
	plain: ["C", "B"],
	"into declared key": ["C", "G"],
	"into superkey": ["C", "F"],
	"into whole": ["C", "E"],
	"selected into whole": ["C", "E"],
	across: ["C", "D"],
	computed: ["C", "B"]
}

/** Whether a case declares the relation `name` mutable. */
const isMutable = (m: Mutability, name: Name): boolean => {
	switch (m) {
		case "none":
			return false
		case "B and C":
			return name === "B" || name === "C"
		case "B":
		case "C":
		case "D":
			return name === m
	}
}

/** The case's schema: H, B, C, D, E, F and G, G's declared key, every containment of the box, the case's unkeyed one,
 * and its mutable relations. */
export const schemaOf = (c: Case): AnySchema =>
	schema(
		"discharge",
		[H, B, C, D, E, F, G],
		[
			key(on(G, "g", "j")),
			contained(
				on(
					select(C, (r) => Logic.eq(r.kind, 1)),
					"g",
					"i"
				),
				on(B, "g", "i")
			),
			contained(
				on(
					select(B, (r) => Logic.in(r.kind, [1, 2])),
					"g",
					"i"
				),
				on(
					select(C, (r) => Logic.eq(r.kind, 2)),
					"g",
					"i"
				)
			),
			contained(on(C, "g", "i"), on(B, "g", "i")),
			contained(on(C, "g", "i"), on(G, "g", "j")),
			contained(on(C, "g", "i", "kind"), on(F, "g", "i", "kind")),
			contained(on(C, "g", "i"), on(E, "g", "i")),
			contained(
				on(
					select(C, (r) => Logic.eq(r.kind, 4)),
					"g",
					"i"
				),
				on(E, "g", "i")
			),
			contained(
				on(
					select(C, (r) => Logic.eq(r.kind, 3)),
					"i"
				),
				on(D, "i")
			),
			contained(
				on(
					select(C, (r) => Logic.ge(Num.add(r.kind, 1), 4n)),
					"g",
					"i"
				),
				on(B, "g", "i")
			),
			...unkeyedOf(c.unkeyed),
			...mutableOf(c.mutable)
		]
	)

/** How a law is discharged in an installation: by the rule judge, or by a foreign key that carries it. */
type Discharged = "judged" | "native"

/** The target of each containment of the box, whose relation a case may declare mutable. */
const targets: { readonly [K in Containment]: Name } = {
	selected: "B",
	listed: "C",
	plain: "B",
	"into declared key": "G",
	"into superkey": "F",
	"into whole": "E",
	"selected into whole": "E",
	across: "D",
	computed: "B"
}

/**
 * The discharge the box's statement of each containment states in a case (the specification, laws/model/plan.ts
 * containmentDischarge): judged wherever its target is mutable, which a write deletes from and changes in place, by its
 * probes across units too, whatever its sides select, `computed`'s computed value among them; else judged exactly where
 * it selects, each side selects by comparisons of its fields, every
 * relation it reads is immutable or all of them sit in one declared unit, and its two sides join within one unit,
 * which the box's every statement but `across` does, the group's unit holding B, C, E, F, G and H wherever B or C is
 * mutable; judged too, by its probes, every plain containment into an immutable target a key holds apart, at a declared
 * key's fields or a superkey's; native everywhere else, one across units or selected by a computed value.
 */
export const expected = (c: Case, of: Containment): Discharged => {
	if (isMutable(c.mutable, targets[of])) {
		return "judged"
	}
	switch (of) {
		case "across":
		case "computed":
			return "native"
		case "plain":
		case "into declared key":
		case "into superkey":
		case "into whole":
		case "selected":
		case "listed":
		case "selected into whole":
			return "judged"
	}
}

/**
 * Whether the box's statement of `of` is held by its probes (laws/model/plan.ts RuleHolder `probes`): every plain one
 * into an immutable target a key holds apart, at a declared key's fields, a superkey's or every field; one into a
 * mutable target is its row triggers', and the selected ones into an immutable target the set judge's.
 */
export const probedExpected = (c: Case, of: Containment): boolean => {
	if (isMutable(c.mutable, targets[of])) {
		return false
	}
	switch (of) {
		case "plain":
		case "into declared key":
		case "into superkey":
		case "into whole":
			return true
		case "across":
		case "computed":
		case "selected":
		case "listed":
		case "selected into whole":
			return false
	}
}

/** Whether `installation` holds the law `law` by its probes (laws/model/model.ts HeldBy `probes`). */
export const probedIn = (installation: Installation, law: LawId): boolean =>
	Arr.some(installation.laws.rules, (r) => r.law.id === law && r.holder.kind === "probes")

/** Whether a case's containment `of` reads a target the case declares mutable. */
export const intoMutable = (c: Case, of: Containment): boolean => isMutable(c.mutable, targets[of])

/** Whether a case's containment `of` reads a relation the case declares mutable. */
export const readsMutable = (c: Case, of: Containment): boolean =>
	Arr.some(reads[of], (r) => isMutable(c.mutable, r))

/**
 * What the box's statement of a case's unkeyed containment states (the specification, laws/model/plan.ts
 * containmentDischarge): no native constraint states it, so it is judged where its target is mutable, by its probes
 * across units too and whatever its sides select, as unkeyed across does into a mutable D and unkeyed computed into a
 * mutable B, or where every relation it reads is immutable or all of them sit in one declared unit and its two sides
 * join within one unit, as unkeyed does over C and B, mutable or not; and the schema is refused anywhere else, across
 * units into an immutable target, or selected by a computed value into an immutable one.
 */
export const unkeyedExpected = (c: Case): "absent" | "judged" | "refused" => {
	switch (c.unkeyed) {
		case "none":
			return "absent"
		case "unkeyed":
			return "judged"
		case "unkeyed across":
			return c.mutable === "D" ? "judged" : "refused"
		case "unkeyed computed":
			return isMutable(c.mutable, "B") ? "judged" : "refused"
	}
}

/** The containment law of the box's statement `of` in a theory's laws. */
export const lawOf = (laws: ReadonlyArray<TheoryLaw>, of: Containment | "unkeyed"): TheoryLaw => {
	const found = Arr.filter(laws, (law) => {
		const d = law.detail
		if (d.kind !== "containment") {
			return false
		}
		const from = d.from.selection.conjuncts.length > 0
		const at = (name: string) => Arr.some(d.to.terms, (t) => t.column.name === name)
		switch (of) {
			case "selected":
				return (
					d.from.relation === "C" &&
					d.to.relation === "B" &&
					at("i") &&
					from &&
					Arr.every(d.from.selection.conjuncts, (x) => x.kind === "fixed")
				)
			case "listed":
				return d.from.relation === "B" && d.to.relation === "C"
			case "plain":
				return d.from.relation === "C" && d.to.relation === "B" && at("i") && !from
			case "into declared key":
				return d.to.relation === "G"
			case "into superkey":
				return d.to.relation === "F"
			case "into whole":
				return d.to.relation === "E" && !from
			case "selected into whole":
				return d.to.relation === "E" && from
			case "across":
				return d.to.relation === "D" && at("i")
			case "computed":
				return (
					d.from.relation === "C" &&
					d.to.relation === "B" &&
					at("i") &&
					Arr.some(d.from.selection.conjuncts, (x) => x.kind === "general")
				)
			case "unkeyed":
				return (
					d.from.relation === "C" && (d.to.relation === "B" || d.to.relation === "D") && !at("i")
				)
		}
	})
	return defined(
		found.length === 1 ? found[0] : undefined,
		`the one law of the box's ${of} containment`
	)
}

/** The containments the theory gives evidence of: each whose source selects by fixed fields alone, or selects nothing
 * (analysis/theory/theory.ts evidenceSides), whatever its discharge. */
export const evidenced: ReadonlyArray<Containment> = [
	"selected",
	"plain",
	"into declared key",
	"into superkey",
	"into whole",
	"selected into whole",
	"across"
]

/** How `installation` discharges the law `law`: judged where the rule judge holds it, native where a foreign
 * key carries it, and neither or both a defect of the law model. */
export const dischargedIn = (
	installation: Installation,
	law: LawId
): Discharged | "neither" | "both" => {
	const judged = Arr.some(installation.laws.rules, (r) => r.law.id === law)
	const native = Arr.some(
		installation.laws.natives,
		(n) =>
			(n.object.kind === "ForeignKey" || n.object.kind === "PeriodForeignKey") &&
			Arr.some(n.object.lawIds, (id) => id === law)
	)
	return judged && native ? "both" : judged ? "judged" : native ? "native" : "neither"
}

/** A migration's discharge of the selected containment before and after: absent, native or judged. */
const befores = ["absent", "native", "judged"] as const
const afters = ["native", "judged"] as const

export interface MigrationCase {
	readonly before: (typeof befores)[number]
	readonly after: (typeof afters)[number]
}

export const migrationCaseGen: Gen<MigrationCase> = (s) => ({
	before: s.draw(element(befores)),
	after: s.draw(element(afters))
})

/** The migration case's B, keyed by its own h then i, so a unit of h holds it apart from C, keyed by g. */
const Bh = relation("B", { h: int4, i: int4, kind: int4 }, ["h", "i"])

/** The schema of one version of a migration case: B and C, the selected containment unless absent, native where C is
 * mutable in a unit B is no member of, so the containment reads the rows of two units into a target no write changes,
 * judged where neither is mutable. */
export const versionOf = (discharge: MigrationCase["before"]): AnySchema =>
	schema(
		"discharge_migrated",
		[Bh, C],
		[
			...(discharge === "absent"
				? []
				: [
						contained(
							on(
								select(C, (r) => Logic.eq(r.kind, 1)),
								"g",
								"i"
							),
							on(Bh, "h", "i")
						)
					]),
			...(discharge === "native" ? [groupUnit, mutable(C)] : [])
		]
	)

/** The laws a drafted migration checks over every row in its Validate steps. */
export const checkedLaws = (drafted: GenerateResult): ReadonlyArray<LawId> =>
	Arr.flatMap(drafted.plan.steps, (step) =>
		step.draft.kind === "violation" ? [step.draft.law] : []
	)
