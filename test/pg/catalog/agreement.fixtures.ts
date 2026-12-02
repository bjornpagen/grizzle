/** What the property of agreement.test.ts reads: the catalog's entries, their space and its aims. */

import { nonEmpty } from "@bjornpagen/testing/assert"
import {
	aimed,
	array,
	boolean,
	constant,
	element,
	type Gen,
	int,
	oneOf,
	weighted
} from "@bjornpagen/testing/gen"
import { Array as Arr, Order } from "effect"
import type { Direction } from "#compiler/core/order.ts"
import type { CatalogRule } from "#compiler/ir/certificate.ts"
import { topoOrder } from "#compiler/ir/dag.ts"
import { type CatalogResult } from "#compiler/lower/shapes/catalog/rewrite.ts"
import type { QueryDesc } from "#test/support/fixtures/ir/desc.ts"
import * as Q from "#test/support/pg/catalog/queries.ts"
import { type Facts, factsGen, labFacts } from "#test/support/pg/catalog/support.ts"
import * as D from "#test/support/unit/check/dsl.ts"

/** How a running aggregate's self-match is written: plainly, its first occurrence above 3, or one student fixed. */
type Running = "plain" | "first occurrence above 3" | "student 1 on both occurrences"

/** What a discrete percentile's selection reads: the ordinal joined on the group, an unjoined one, a running count. */
type Stage = "ordinal" | "unjoined ordinal" | "running count"

/**
 * A composition of the compile-target catalog (R26-R31, R41, R42), written as an author writes it (queries.ts), by the
 * shape its recognizer reads: each field a choice the composition's text makes, never its verdict.
 */
type Entry =
	| { readonly kind: "ordinal"; readonly dirs: readonly [Direction, Direction] }
	| { readonly kind: "running"; readonly running: Running }
	| {
			readonly kind: "bound neighbor"
			readonly direction: "next" | "previous"
			readonly restricted: boolean
			readonly parents: Q.Parents
	  }
	| {
			readonly kind: "attached neighbor"
			readonly direction: "next" | "previous"
			readonly parents: Q.Parents | "pointed"
	  }
	| {
			readonly kind: "as-of"
			readonly mode: "le" | "lt" | "ge"
			readonly attached: boolean
			readonly cheap: boolean
			readonly parents: Q.Parents
	  }
	| {
			readonly kind: "grouped share"
			readonly over: "Sitting" | "Price" | "filtered"
			readonly restricted: boolean
	  }
	| { readonly kind: "keyed share"; readonly restricted: boolean }
	| {
			readonly kind: "discrete percentile"
			readonly fractions: Arr.NonEmptyReadonlyArray<number>
			readonly stage: Stage
	  }
	| { readonly kind: "continuous percentile"; readonly p: number }
	| { readonly kind: "mode" }

const directionGen: Gen<Direction> = element(["asc", "desc"] as const)
const neighborGen: Gen<"next" | "previous"> = element(["next", "previous"] as const)
const parentsGen: Gen<Q.Parents> = element(["every", "keyed"] as const)

/** The largest denominator 2^j of a dyadic fraction the discrete rewrite admits (percentile.ts maxDyadicExponent). */
const admittedDenominator = 2 ** 7

/** A dyadic fraction in (0, 1] whose denominator the discrete rewrite admits: m / 2^j, j up to its largest. */
const admittedFraction: Gen<number> = (source) => {
	const j = source.draw(int(0, Math.log2(admittedDenominator)))
	return source.draw(int(1, 2 ** j)) / 2 ** j
}

/** Every catalog entry's shape, each kind equally often. */
const entryGen: Gen<Entry> = weighted<Entry>([
	[
		1,
		(source) => ({ kind: "ordinal", dirs: [source.draw(directionGen), source.draw(directionGen)] })
	],
	[
		1,
		(source) => ({
			kind: "running",
			running: source.draw(
				element(["plain", "first occurrence above 3", "student 1 on both occurrences"] as const)
			)
		})
	],
	[
		1,
		(source) => ({
			kind: "bound neighbor",
			direction: source.draw(neighborGen),
			restricted: source.draw(boolean),
			parents: source.draw(parentsGen)
		})
	],
	[
		1,
		(source) => ({
			kind: "attached neighbor",
			direction: source.draw(neighborGen),
			parents: source.draw(element(["every", "keyed", "pointed"] as const))
		})
	],
	[
		1,
		(source) => ({
			kind: "as-of",
			mode: source.draw(element(["le", "lt", "ge"] as const)),
			attached: source.draw(boolean),
			cheap: source.draw(boolean),
			parents: source.draw(parentsGen)
		})
	],
	[
		1,
		(source) => ({
			kind: "grouped share",
			over: source.draw(element(["Sitting", "Price", "filtered"] as const)),
			restricted: source.draw(boolean)
		})
	],
	[1, (source) => ({ kind: "keyed share", restricted: source.draw(boolean) })],
	[
		1,
		(source) => ({
			kind: "discrete percentile",
			fractions: nonEmpty(
				source.draw(array(admittedFraction, { min: 1, max: 2 })),
				"a percentile's fractions"
			),
			stage: source.draw(element(["ordinal", "unjoined ordinal", "running count"] as const))
		})
	],
	[
		1,
		(source) => {
			const j = source.draw(int(0, 3))
			return { kind: "continuous percentile", p: source.draw(int(0, 2 ** j)) / 2 ** j }
		}
	],
	[1, () => ({ kind: "mode" })]
])

const f8 = (value: number) => D.typedLit(value, Q.double)

/** The composition an entry is, as queries.ts writes it. */
export const descOf = (entry: Entry): QueryDesc => {
	switch (entry.kind) {
		case "ordinal":
			return Q.ordinal(entry.dirs)
		case "running":
			switch (entry.running) {
				case "plain":
					return Q.running(Q.plainSelfMatch)
				case "first occurrence above 3":
					return Q.running({
						...Q.plainSelfMatch,
						extra: [D.gt(D.ref("Sitting", "score"), f8(3))]
					})
				case "student 1 on both occurrences":
					return Q.running({ ...Q.plainSelfMatch, student: D.lit(1), keys: ["id"] })
			}
		case "bound neighbor":
			return Q.boundNeighbor(
				entry.direction,
				entry.restricted ? [D.gt(D.varRef("n.score"), f8(3))] : [],
				entry.parents
			)
		case "attached neighbor":
			return Q.attachedNeighbor(entry.direction, entry.parents)
		case "as-of": {
			const cheap = entry.cheap ? [D.lt(D.varRef("p.amount"), D.lit(105n))] : []
			return entry.attached
				? Q.attachedAsOf(entry.mode, cheap, entry.parents)
				: Q.boundAsOf(entry.mode, cheap, "day", entry.parents)
		}
		case "grouped share":
			return Q.groupedShare(entry.over, entry.restricted)
		case "keyed share":
			return Q.keyedShare(entry.restricted)
		case "discrete percentile":
			switch (entry.stage) {
				case "ordinal":
					return Q.discretePercentile(entry.fractions, Q.ordinalStage)
				case "unjoined ordinal":
					return Q.discretePercentile(entry.fractions, { ...Q.ordinalStage, joined: false })
				case "running count":
					return Q.discretePercentile(entry.fractions, { ...Q.ordinalStage, fold: "runningCount" })
			}
		case "continuous percentile":
			return Q.continuousPercentile(entry.p, "score")
		case "mode":
			return Q.modeOfDays("asc", Q.plainMode)
	}
}

/**
 * The rules the catalog's specification has its rewrite apply to an entry (README's catalog, R26-R42), a shape a
 * recognizer must refuse applying none, so a dropped condition shows as a wrong answer:
 *
 * - R26 rewrites an ordinal's self-join count in every direction; R41 a running aggregate, R26 its ordinal beside it;
 * - a neighbor or an as-of whose parents a key bounds keeps the LATERAL probe, bound or attached (neighbor.ts
 *   boundRegion, boundRows), a proof from keys;
 * - R27 a successor or predecessor of the parent's own source, bound or attached over parents no key bounds; a
 *   restricted source is no successor of the parent's, and R42's strict as-of mirror takes it;
 * - R42 an as-of in its ordered pass, bound or attached over parents no key bounds, its Q's own restriction before the
 *   union;
 * - R28 a share of the total grouped over the same relation, or keyed, unrestricted; a total bound to the count, or
 *   over another relation or a filtered one, is no share;
 * - R29 a discrete percentile of admitted fractions over a joined ordinal, R26 alone over an unjoined one, and R41 alone
 *   over a running conditional count, which is a fold and no position;
 * - R30 a continuous percentile; R31 the mode of days, ties to the smallest.
 */
export const rulesOf = (entry: Entry): ReadonlyArray<CatalogRule> => {
	switch (entry.kind) {
		case "ordinal":
			return ["R26"]
		case "running":
			return ["R26", "R41"]
		case "bound neighbor":
			return entry.parents === "keyed" ? [] : entry.restricted ? ["R42"] : ["R27"]
		case "attached neighbor":
			return entry.parents === "keyed" ? [] : ["R27"]
		case "as-of":
			return entry.parents === "keyed" ? [] : ["R42"]
		case "grouped share":
			return entry.over === "Sitting" && !entry.restricted ? ["R28"] : []
		case "keyed share":
			return entry.restricted ? [] : ["R28"]
		case "discrete percentile":
			switch (entry.stage) {
				case "ordinal":
					return ["R29"]
				case "unjoined ordinal":
					return ["R26"]
				case "running count":
					return ["R41"]
			}
		case "continuous percentile":
			return ["R30"]
		case "mode":
			return ["R31"]
	}
}

/**
 * The ordinals, from 1, a percentile entry selects in a group of n scores: ceil(p · n), at least the first, for each of
 * a discrete one's fractions; 1 + (n − 1)p for a continuous one's, where it is a whole ordinal, the value there its
 * answer; none for any other entry.
 */
const selectedOrdinals = (entry: Entry, n: number): ReadonlyArray<number> => {
	switch (entry.kind) {
		case "discrete percentile":
			return Arr.map(entry.fractions, (p) => Math.max(1, Math.ceil(p * n)))
		case "continuous percentile": {
			const at = 1 + (n - 1) * entry.p
			return Number.isInteger(at) ? [at] : []
		}
		case "ordinal":
		case "running":
		case "bound neighbor":
		case "attached neighbor":
		case "as-of":
		case "grouped share":
		case "keyed share":
		case "mode":
			return []
	}
}

/**
 * Whether a percentile entry selects -0 in a student's sittings that hold no +0: PERCENTILE_DISC and PERCENTILE_CONT at a
 * whole ordinal deliver the value there itself, so a native form that took no canonical zero delivers -0 where the
 * composition, whose head merges, delivers +0.
 */
export const selectsNegativeZero = (entry: Entry, facts: Facts): boolean =>
	Arr.some(Arr.dedupe(Arr.map(facts.sittings, ([, student]) => student)), (student) => {
		const scores = Arr.sort(
			Arr.flatMap(facts.sittings, ([, s, , score]) => (s === student ? [score] : [])),
			Order.Number
		)
		return (
			!Arr.some(scores, (x) => Object.is(x, 0)) &&
			Arr.some(selectedOrdinals(entry, scores.length), (k) => Object.is(scores[k - 1], -0))
		)
	})

/** A case of the catalog search: an entry and the lab facts it runs over. */
type AgreementCase = Readonly<{ entry: Entry; facts: Facts }>

/**
 * The catalog's compositions as its hand-written suites ran them, over the lab's facts, kept: each replays before the
 * streams, judged by the same specification.
 */
const keptEntries: Arr.NonEmptyReadonlyArray<Entry> = [
	{ kind: "ordinal", dirs: ["asc", "asc"] },
	{ kind: "ordinal", dirs: ["desc", "desc"] },
	{ kind: "ordinal", dirs: ["desc", "asc"] },
	{ kind: "running", running: "plain" },
	{ kind: "running", running: "first occurrence above 3" },
	{ kind: "running", running: "student 1 on both occurrences" },
	{ kind: "bound neighbor", direction: "next", restricted: false, parents: "every" },
	{ kind: "bound neighbor", direction: "previous", restricted: false, parents: "every" },
	{ kind: "bound neighbor", direction: "next", restricted: true, parents: "every" },
	{ kind: "bound neighbor", direction: "next", restricted: false, parents: "keyed" },
	{ kind: "attached neighbor", direction: "next", parents: "every" },
	{ kind: "attached neighbor", direction: "previous", parents: "every" },
	{ kind: "attached neighbor", direction: "next", parents: "pointed" },
	{ kind: "attached neighbor", direction: "next", parents: "keyed" },
	...Arr.flatMap(["le", "lt", "ge"] as const, (mode): ReadonlyArray<Entry> => [
		{ kind: "as-of", mode, attached: false, cheap: false, parents: "every" },
		{ kind: "as-of", mode, attached: true, cheap: false, parents: "every" },
		{ kind: "as-of", mode, attached: true, cheap: false, parents: "keyed" },
		{ kind: "as-of", mode, attached: false, cheap: false, parents: "keyed" },
		{ kind: "as-of", mode, attached: false, cheap: true, parents: "every" }
	]),
	{ kind: "as-of", mode: "le", attached: true, cheap: true, parents: "every" },
	{ kind: "grouped share", over: "Sitting", restricted: false },
	{ kind: "keyed share", restricted: false },
	{ kind: "keyed share", restricted: true },
	{ kind: "grouped share", over: "Sitting", restricted: true },
	{ kind: "grouped share", over: "Price", restricted: false },
	{ kind: "grouped share", over: "filtered", restricted: false },
	{ kind: "discrete percentile", fractions: [0.5], stage: "ordinal" },
	{ kind: "discrete percentile", fractions: [0.25, 0.75], stage: "ordinal" },
	{ kind: "discrete percentile", fractions: [1], stage: "ordinal" },
	{ kind: "continuous percentile", p: 0.5 },
	{ kind: "continuous percentile", p: 0.25 },
	{ kind: "continuous percentile", p: 0 },
	{ kind: "discrete percentile", fractions: [0.5], stage: "unjoined ordinal" },
	{ kind: "discrete percentile", fractions: [0.5], stage: "running count" },
	{ kind: "mode" }
]

/**
 * What a case of the catalog search reaches: each entry kind, each catalog rule the rewrite applied, none, a delivered
 * row, and R29 and R30 each applied to a percentile selecting -0 (selectsNegativeZero).
 */
export const agreementFeatures = [
	"entry ordinal",
	"entry running",
	"entry bound neighbor",
	"entry attached neighbor",
	"entry as-of",
	"entry grouped share",
	"entry keyed share",
	"entry discrete percentile",
	"entry continuous percentile",
	"entry mode",
	"applied R26",
	"applied R27",
	"applied R28",
	"applied R29",
	"applied R30",
	"applied R31",
	"applied R41",
	"applied R42",
	"applied none",
	"delivers rows",
	"R29 selecting -0",
	"R30 selecting -0"
] as const satisfies ReadonlyArray<
	| `entry ${Entry["kind"]}`
	| `applied ${CatalogRule}`
	| "applied none"
	| "delivers rows"
	| `${CatalogRule} selecting -0`
>

export type AgreementFeature = (typeof agreementFeatures)[number]

/**
 * The kept compositions that `holds`, each over the lab's facts, one drawn: the hand-written catalog suites'
 * compositions, which 46b817cea kept so none of their coverage was lost (no red in git log -S on the module). A
 * situation no kept composition reaches fails the module at load.
 */
const keptWhere = (what: string, holds: (entry: Entry) => boolean): Gen<AgreementCase> =>
	oneOf(
		Arr.map(nonEmpty(Arr.filter(keptEntries, holds), `a kept composition ${what}`), (entry) =>
			constant<AgreementCase>({ entry, facts: labFacts })
		)
	)

/** The kept compositions of one entry kind. */
const keptOfKind = (kind: Entry["kind"]): Gen<AgreementCase> =>
	keptWhere(`of kind ${kind}`, (entry) => entry.kind === kind)

/** The kept compositions whose rules, as the catalog's specification states them (rulesOf), hold `rule`: the check
 * holds the rewrite's applied rules to rulesOf, so each reaches the rule it is aimed at. */
const keptApplying = (rule: CatalogRule): Gen<AgreementCase> =>
	keptWhere(`applying ${rule}`, (entry) => rulesOf(entry).includes(rule))

/**
 * The facts with student 1's sittings one, on `day`, its score -0: a group of one score, which a percentile selects at
 * its one ordinal whatever its fraction, so a native form that took no canonical zero delivers -0 there
 * (selectsNegativeZero).
 */
const withNegativeZeroAlone = (f: Facts, day: number): Facts => ({
	...f,
	sittings: [[999, 1, day, -0], ...Arr.filter(f.sittings, ([, student]) => student !== 1)]
})

/** A percentile `entry` over the lab's facts with student 1's one sitting at -0, which the module checks at load
 * selects -0 (selectsNegativeZero), the model deciding it. */
const selectingNegativeZero = (entry: Entry): Gen<AgreementCase> => {
	const facts = withNegativeZeroAlone(labFacts, 1)
	if (!selectsNegativeZero(entry, facts)) {
		throw new Error(`${entry.kind} selects no -0 over student 1's one sitting at -0`)
	}
	return constant<AgreementCase>({ entry, facts })
}

/**
 * Each situation with the cases that reach it by construction: an entry kind its kept compositions; a rule the kept
 * compositions the specification has apply it (keptApplying), and none those it has apply none; a delivered row an
 * ordinal, a row per sitting, over the lab's facts, which hold sittings; and R29 and R30 selecting -0 a discrete
 * percentile read at its ordinal and a continuous one at a whole ordinal over a group of one score at -0.
 */
const agreementAims: { readonly [F in AgreementFeature]: Gen<AgreementCase> } = {
	"entry ordinal": keptOfKind("ordinal"),
	"entry running": keptOfKind("running"),
	"entry bound neighbor": keptOfKind("bound neighbor"),
	"entry attached neighbor": keptOfKind("attached neighbor"),
	"entry as-of": keptOfKind("as-of"),
	"entry grouped share": keptOfKind("grouped share"),
	"entry keyed share": keptOfKind("keyed share"),
	"entry discrete percentile": keptOfKind("discrete percentile"),
	"entry continuous percentile": keptOfKind("continuous percentile"),
	"entry mode": keptOfKind("mode"),
	"applied R26": keptApplying("R26"),
	"applied R27": keptApplying("R27"),
	"applied R28": keptApplying("R28"),
	"applied R29": keptApplying("R29"),
	"applied R30": keptApplying("R30"),
	"applied R31": keptApplying("R31"),
	"applied R41": keptApplying("R41"),
	"applied R42": keptApplying("R42"),
	"applied none": keptWhere("applying no rule", (entry) => rulesOf(entry).length === 0),
	"delivers rows": constant<AgreementCase>({
		entry: { kind: "ordinal", dirs: ["asc", "asc"] },
		facts: { ...labFacts, sittings: nonEmpty(labFacts.sittings, "the lab's sittings") }
	}),
	"R29 selecting -0": selectingNegativeZero({
		kind: "discrete percentile",
		fractions: [0.5],
		stage: "ordinal"
	}),
	"R30 selecting -0": selectingNegativeZero({ kind: "continuous percentile", p: 0.5 })
}

/** The native targets a rewrite names: its windows' and ordered-set aggregates' overloads. */
export const nativeTargets = (rewritten: CatalogResult): ReadonlyArray<string> =>
	Arr.flatMap(topoOrder(rewritten.dag), (n): ReadonlyArray<string> =>
		n.kind === "Window" || n.kind === "OrderedSetAggregate" ? [n.op] : []
	)

/** The catalog's cases: an entry and drawn lab facts, and while a situation is pending a case that reaches it
 * (agreementAims). */
export const agreementSpace = aimed<AgreementCase, AgreementFeature>(
	(source) => ({ entry: source.draw(entryGen), facts: source.draw(factsGen) }),
	{
		"entry ordinal": agreementAims["entry ordinal"],
		"entry running": agreementAims["entry running"],
		"entry bound neighbor": agreementAims["entry bound neighbor"],
		"entry attached neighbor": agreementAims["entry attached neighbor"],
		"entry as-of": agreementAims["entry as-of"],
		"entry grouped share": agreementAims["entry grouped share"],
		"entry keyed share": agreementAims["entry keyed share"],
		"entry discrete percentile": agreementAims["entry discrete percentile"],
		"entry continuous percentile": agreementAims["entry continuous percentile"],
		"entry mode": agreementAims["entry mode"],
		"applied R26": agreementAims["applied R26"],
		"applied R27": agreementAims["applied R27"],
		"applied R28": agreementAims["applied R28"],
		"applied R29": agreementAims["applied R29"],
		"applied R30": agreementAims["applied R30"],
		"applied R31": agreementAims["applied R31"],
		"applied R41": agreementAims["applied R41"],
		"applied R42": agreementAims["applied R42"],
		"applied none": agreementAims["applied none"],
		"delivers rows": agreementAims["delivers rows"],
		"R29 selecting -0": agreementAims["R29 selecting -0"],
		"R30 selecting -0": agreementAims["R30 selecting -0"]
	}
)
