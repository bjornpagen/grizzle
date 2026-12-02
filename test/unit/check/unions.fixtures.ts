/** What the properties of unions.test.ts read: its spaces, models and helpers. */

import { aimed, type Aimed, constant, type Gen } from "@bjornpagen/testing/gen"
import { Array as Arr } from "effect"
import type { DrawnSchema } from "#test/unit/check/drawn.ts"
import {
	type Arm,
	attachedWidenedCaseGen,
	type Consumer,
	keyedOverCommon,
	type UnionCase,
	unionCaseGen,
	type UnionRule,
	verdictOf
} from "#test/unit/check/unions.ts"

/** What a case reached: the rule a refusal enforced, or the shape of what the checker admitted. */
export type UnionFeature =
	| UnionRule
	| "one heading"
	| "several headings told apart by Kind"
	| "several headings told apart by every literal column"
	| "a widened column"
	| "an attached arm admitted"
	| "a keyed order over several headings"
	| "an order over several headings, each group by its own key"
	| "a match narrowed to some arms"
	| "a set column beside a discriminant of Kind"

const rules = [
	"an attachment on a shared heading",
	"incompatible column types",
	"an attached arm widened",
	"no discriminant",
	"constants no arm delivers",
	"a column the selected arms lack"
] as const satisfies ReadonlyArray<UnionRule>

/** The admitted shapes a case reached, read off the model's verdict and the case. */
export const admittedFeatures = (
	c: UnionCase,
	v: Extract<ReturnType<typeof verdictOf>, { readonly kind: "admitted" }>
): ReadonlyArray<UnionFeature> => [
	...(v.groups === 1 ? ["one heading" as const] : []),
	...(v.chosen === "of Kind" ? ["several headings told apart by Kind" as const] : []),
	...(v.chosen === "of every literal column"
		? ["several headings told apart by every literal column" as const]
		: []),
	...(v.widened ? ["a widened column" as const] : []),
	...(Arr.some(c.arms, (a) => a.attached) ? ["an attached arm admitted" as const] : []),
	...((c.consumer.kind === "ordered" || c.consumer.kind === "taken") && v.groups > 1
		? [
				keyedOverCommon(c, v.heading)
					? ("a keyed order over several headings" as const)
					: ("an order over several headings, each group by its own key" as const)
			]
		: []),
	...(v.narrowed ? ["a match narrowed to some arms" as const] : []),
	...(v.chosen === "of Kind" && Arr.contains(v.heading, "marks")
		? ["a set column beside a discriminant of Kind" as const]
		: [])
]

/** The union property's situations: each rule a refusal enforces, and each shape the checker admits. */
export const unionSituations = [
	...rules,
	"one heading",
	"several headings told apart by Kind",
	"several headings told apart by every literal column",
	"a widened column",
	"an attached arm admitted",
	"a keyed order over several headings",
	"an order over several headings, each group by its own key",
	"a match narrowed to some arms",
	"a set column beside a discriminant of Kind"
] as const satisfies ReadonlyArray<UnionFeature>

/**
 * The schema each situation's union is built over: R0 of an integer id, a numeric of typmod (10, 2) and a lower-case
 * text, and R1 of an integer id, a numeric of typmod (12, 4) and a bigint under R0's text's name.
 */
const builtSchema: DrawnSchema = {
	relations: [
		{
			name: "R0",
			fields: [
				{ name: "id", kind: "int4" },
				{ name: "a", kind: "num10" },
				{ name: "t", kind: "lower" }
			],
			key: ["id"]
		},
		{
			name: "R1",
			fields: [
				{ name: "id", kind: "int4" },
				{ name: "a", kind: "num12" },
				{ name: "t", kind: "int8" }
			],
			key: ["id"]
		}
	]
}

/** An arm over R`relation` delivering `fields`, stating what `literals` says and attached where it says so. */
const armOf = (
	relation: number,
	fields: Arr.NonEmptyReadonlyArray<string>,
	literals: Partial<Pick<Arm, "tag" | "k" | "marks" | "attached">>
): Arm => ({
	relation,
	fields,
	tag: literals.tag ?? "none",
	k: literals.k ?? "none",
	marks: literals.marks ?? "none",
	attached: literals.attached ?? false
})

/** A union of `arms` over the built schema, read by `consumer`. */
const unionOf = (arms: Arr.NonEmptyReadonlyArray<Arm>, consumer: Consumer): UnionCase => ({
	schema: builtSchema,
	arms,
	consumer
})

/** Two arms over R0's id told apart by their tags, the second stating a k beside its tag: two headings, Kind's. */
const toldByKind: Arr.NonEmptyReadonlyArray<Arm> = [
	armOf(0, ["id"], { tag: "H0" }),
	armOf(0, ["id"], { tag: "H1", k: "x" })
]

/**
 * The union each situation is reached by on every draw, read off the union rules' model (unions.ts verdictOf): R0's id
 * twice, the first attached, one heading shared; R0's text and R1's bigint under one name; two arms of two headings
 * over numerics of two typmods, one attached (attachedWidenedCaseGen); R0's id beside its id and numeric, no literal
 * column; a match binding the tag to a handle no arm states; a match binding Kind's first tag and a k only the second
 * arm states, so the narrowed arm lacks it; R0's id alone; the arms Kind tells apart; R0's id under k "x" beside its id
 * and numeric under k "y", told apart by k; R0's and R1's numerics under one name, widened; R0's id attached alone;
 * Kind's arms ordered by the id their relation is keyed by; R0's id and R0's numeric, each under its own tag, ordered
 * by the tag, which holds no arm's key; a match binding the first tag and the numeric only that arm delivers,
 * narrowed to it; and Kind's arms each stating a set. Keyed by every situation, so one with no union does not compile.
 */
const situationUnion: { readonly [F in (typeof unionSituations)[number]]: Gen<UnionCase> } = {
	"an attachment on a shared heading": constant(
		unionOf([armOf(0, ["id"], { attached: true }), armOf(0, ["id"], {})], { kind: "delivered" })
	),
	"incompatible column types": constant(
		unionOf([armOf(0, ["t"], {}), armOf(1, ["t"], {})], { kind: "delivered" })
	),
	"an attached arm widened": attachedWidenedCaseGen,
	"no discriminant": constant(
		unionOf([armOf(0, ["id"], {}), armOf(0, ["id", "a"], {})], { kind: "delivered" })
	),
	"constants no arm delivers": constant(
		unionOf([armOf(0, ["id"], { tag: "H0" })], {
			kind: "matched",
			bindings: [{ column: "tag", to: "H1" }]
		})
	),
	"a column the selected arms lack": constant(
		unionOf(toldByKind, {
			kind: "matched",
			bindings: [
				{ column: "tag", to: "H0" },
				{ column: "k", to: "var" }
			]
		})
	),
	"one heading": constant(unionOf([armOf(0, ["id"], {})], { kind: "delivered" })),
	"several headings told apart by Kind": constant(unionOf(toldByKind, { kind: "delivered" })),
	"several headings told apart by every literal column": constant(
		unionOf([armOf(0, ["id"], { k: "x" }), armOf(0, ["id", "a"], { k: "y" })], {
			kind: "delivered"
		})
	),
	"a widened column": constant(
		unionOf([armOf(0, ["a"], {}), armOf(1, ["a"], {})], { kind: "delivered" })
	),
	"an attached arm admitted": constant(
		unionOf([armOf(0, ["id"], { attached: true })], { kind: "delivered" })
	),
	"a keyed order over several headings": constant(
		unionOf(toldByKind, { kind: "ordered", order: [{ column: "id", dir: "asc" }] })
	),
	"an order over several headings, each group by its own key": constant(
		unionOf([armOf(0, ["id"], { tag: "H0" }), armOf(0, ["a"], { tag: "H1" })], {
			kind: "ordered",
			order: [{ column: "tag", dir: "asc" }]
		})
	),
	"a match narrowed to some arms": constant(
		unionOf([armOf(0, ["id", "a"], { tag: "H0" }), armOf(0, ["id"], { tag: "H1" })], {
			kind: "matched",
			bindings: [
				{ column: "tag", to: "H0" },
				{ column: "a", to: "var" }
			]
		})
	),
	"a set column beside a discriminant of Kind": constant(
		unionOf(
			[
				armOf(0, ["id"], { tag: "H0", marks: ["H1"] }),
				armOf(0, ["id"], { tag: "H1", k: "x", marks: ["H0"] })
			],
			{ kind: "delivered" }
		)
	)
}

/** The union cases, aimed at each situation by the union that reaches it. */
export const unionCaseSpace: Aimed<UnionCase, UnionFeature> = aimed(unionCaseGen, {
	"an attachment on a shared heading": situationUnion["an attachment on a shared heading"],
	"incompatible column types": situationUnion["incompatible column types"],
	"an attached arm widened": situationUnion["an attached arm widened"],
	"no discriminant": situationUnion["no discriminant"],
	"constants no arm delivers": situationUnion["constants no arm delivers"],
	"a column the selected arms lack": situationUnion["a column the selected arms lack"],
	"one heading": situationUnion["one heading"],
	"several headings told apart by Kind": situationUnion["several headings told apart by Kind"],
	"several headings told apart by every literal column":
		situationUnion["several headings told apart by every literal column"],
	"a widened column": situationUnion["a widened column"],
	"an attached arm admitted": situationUnion["an attached arm admitted"],
	"a keyed order over several headings": situationUnion["a keyed order over several headings"],
	"an order over several headings, each group by its own key":
		situationUnion["an order over several headings, each group by its own key"],
	"a match narrowed to some arms": situationUnion["a match narrowed to some arms"],
	"a set column beside a discriminant of Kind":
		situationUnion["a set column beside a discriminant of Kind"]
})
