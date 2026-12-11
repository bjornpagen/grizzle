/**
 * namedLaws(refused) (runtime/law-entry.ts, public on @bjornpagen/grizzle/runtime) names every law a refusal holds,
 * each once, in the refusal's order: an `every`, `first` or `some` refusal's laws as it lists them, and an `above`
 * refusal's laws of the levels above first, then, where its `own` is `every`, its own; none of a `missing` refusal.
 *
 * - **Property:** over drawn refusals of every kind and every `own` (constructors.fixtures.ts refusedGen), each list of
 *   one law or more and a `some` of two or more, namedLaws gives exactly the refusal's lists joined in that order.
 * - **Oracle:** specification: the refusal's shape (types/changeset BrokenLaws), its lists read by their own keys.
 * - **Features:** each kind, and each `own` of an `above` refusal.
 *
 * refusedBy(refused, name) says what a refusal says of the Db's own laws of one name: `broken` where it decided the
 * write broke one, an `every` refusal's, an `above` one's own where its `own` is `every`, or a `first` refusal of one
 * law, the one rule of the CHECK PostgreSQL tried; `possible` where it names one among laws one object discharges, at
 * least one of which the write broke, a `some` refusal's or a `first` one's of several; `unnamed` where none of its own
 * laws carries the name, the levels above's laws never read.
 *
 * - **Property:** over a drawn refusal and a name drawn from its own laws, from its laws of the levels above, or held
 *   by none, refusedBy gives the verdict the refusal's kind and its own laws' entries' names state.
 * - **Oracle:** specification: types/changeset BrokenLaws's account of how each kind was decided.
 * - **Features:** each verdict, a name only a law above carries, and a `first` refusal of one law and of several.
 */

import type * as g from "@bjornpagen/grizzle"
import * as gRuntime from "@bjornpagen/grizzle/runtime"
import { assert } from "@bjornpagen/testing/assert"
import { type Reached } from "@bjornpagen/testing/features"
import { element, type Gen, int } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import { refusedGen } from "#test/unit/adapter/constructors.fixtures.ts"

type NamedFeature =
	| "every"
	| "first"
	| "some"
	| "above, own every"
	| "above, own none"
	| "above, own unjudged"
	| "missing"

/** namedLaws names exactly the laws a refusal holds, the levels above first, each once, in the refusal's order. */
export const namedLawsNamesExactlyTheLawsARefusalHoldsTheLevelsAboveFirstEachOnceInTheRefusalsOrder =
	property.explore(refusedGen, {
		needs: {},
		budget: { floor: 64, steered: 16 },
		situations: [
			"every",
			"first",
			"some",
			"above, own every",
			"above, own none",
			"above, own unjudged",
			"missing"
		] satisfies ReadonlyArray<Reached<NamedFeature>>,
		check: (_, k: Case<NamedFeature>) => (refused) =>
			Effect.sync(() => {
				switch (refused.kind) {
					case "every":
					case "first":
					case "some":
						k.note(refused.kind)
						assert.deepEqual(
							gRuntime.namedLaws(refused),
							refused.laws,
							"its own laws as it lists them"
						)
						return
					case "above":
						k.note(`above, own ${refused.own}`)
						assert.deepEqual(
							gRuntime.namedLaws(refused),
							refused.own === "every" ? [...refused.above, ...refused.laws] : refused.above,
							"its laws of the levels above, then its own where it judged them"
						)
						return
					case "missing":
						k.note("missing")
						assert.deepEqual(
							gRuntime.namedLaws(refused),
							[],
							"an update's missing key names no law"
						)
						return
				}
			}),
		oracle: {
			kind: "specification",
			name: "a refusal's shape (types/changeset BrokenLaws), each of its lists read by its own key"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/runtime/law-entry.ts",
				original: 'refused.own === "every" ? [...refused.above, ...refused.laws] : refused.above',
				replacement: "refused.above",
				why: "namedLaws leaves out an above refusal's own laws where the host judged them, so a refusal names fewer laws than it holds."
			},
			{
				file: "packages/engine/src/runtime/law-entry.ts",
				original: '\t\tcase "some":\n\t\t\treturn refused.laws\n',
				replacement: '\t\tcase "some":\n\t\t\treturn [refused.laws[0]]\n',
				why: "namedLaws names only the first of a refusal's own laws, so a CHECK of several rules names one."
			}
		]
	})

/** Where a probed name comes from: one of the refusal's own laws, one of its laws above, or no law of it. */
type NameSource = "own" | "above" | "none"

/** A drawn refusal and a name to ask it of, drawn from where `from` says, `at` choosing among its laws. */
interface Probe {
	readonly refused: g.BrokenLaws
	readonly from: NameSource
	readonly at: number
}

const probeGen: Gen<Probe> = (source) => ({
	refused: source.draw(refusedGen),
	from: source.draw(element<NameSource>(["own", "above", "none"])),
	at: source.draw(int(0, 3))
})

/** The refusal's own laws: the Db's own levels' it names, none for an above refusal that judged none of them. */
const ownOf = (refused: g.BrokenLaws): ReadonlyArray<g.RefusedLaw> =>
	refused.kind === "missing"
		? []
		: refused.kind === "above"
			? refused.own === "every"
				? refused.laws
				: []
			: refused.laws

/** The name a probe asks of: an entry's name of the law it draws, or a name no drawn law's entry spells (a `#`). */
const nameOf = (p: Probe): string => {
	const laws =
		p.from === "own"
			? Arr.map(ownOf(p.refused), (l) => l.law.entry.name)
			: p.from === "above" && p.refused.kind === "above"
				? Arr.map(p.refused.above, (l) => l.law.law.entry.name)
				: []
	return laws[p.at % Math.max(laws.length, 1)] ?? "#"
}

type VerdictFeature =
	| gRuntime.RefusalVerdict
	| "a name only a law above carries"
	| "a first refusal of one law"
	| "a first refusal of several laws"

/** refusedBy says broken, possible or unnamed of a name exactly as the refusal's kind decided its own laws of that name. */
export const refusedBySaysOfANameWhatTheRefusalsKindDecidedOfItsOwnLawsOfThatName =
	property.explore(probeGen, {
		needs: {},
		budget: { floor: 64, steered: 32 },
		situations: [
			"broken",
			"possible",
			"unnamed",
			"a name only a law above carries",
			"a first refusal of one law",
			"a first refusal of several laws"
		] satisfies ReadonlyArray<Reached<VerdictFeature>>,
		check: (_, k: Case<VerdictFeature>) => (p) =>
			Effect.sync(() => {
				const name = nameOf(p)
				const own = ownOf(p.refused)
				const named = Arr.some(own, (l) => l.law.entry.name === name)
				const expected: gRuntime.RefusalVerdict = !named
					? "unnamed"
					: p.refused.kind === "some" || (p.refused.kind === "first" && own.length > 1)
						? "possible"
						: "broken"
				if (p.refused.kind === "first") {
					k.note(own.length > 1 ? "a first refusal of several laws" : "a first refusal of one law")
				}
				if (!named && p.from === "above" && name !== "#") {
					k.note("a name only a law above carries")
				}
				const verdict = gRuntime.refusedBy(p.refused, name)
				k.note(verdict)
				assert.equal(verdict, expected, `what ${p.refused.kind} says of ${name}`)
			}),
		oracle: {
			kind: "specification",
			name: "types/changeset BrokenLaws: how each kind decided the laws it names"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/runtime/law-entry.ts",
				original:
					'return names(refused.laws) ? (refused.laws.length === 1 ? "broken" : "possible") : "unnamed"',
				replacement: 'return names(refused.laws) ? "broken" : "unnamed"',
				why: "refusedBy reads a first refusal of several laws as deciding each, where PostgreSQL's CHECK named them together."
			},
			{
				file: "packages/engine/src/runtime/law-entry.ts",
				original: 'return names(refused.laws) ? "possible" : "unnamed"',
				replacement: 'return names(refused.laws) ? "broken" : "unnamed"',
				why: "refusedBy reads a some refusal as deciding each of its laws, where one object discharged them all."
			},
			{
				file: "packages/engine/src/runtime/law-entry.ts",
				original: 'return refused.own === "every" && names(refused.laws) ? "broken" : "unnamed"',
				replacement:
					'return names(refused.own === "every" ? [...refused.laws, ...refused.above.map((a) => ({ ...a, law: a.law.law }))] : refused.above.map((a) => ({ ...a, law: a.law.law }))) ? "broken" : "unnamed"',
				why: "refusedBy reads a law of a level above as one of the Db's own."
			}
		]
	})
