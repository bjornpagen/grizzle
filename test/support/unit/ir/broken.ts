/** Cases aimed at each feature a set of corruptions names (the testing library's lsw.ts), broken on every draw. */

import { nonEmpty } from "@bjornpagen/testing/assert"
import { element, type Gen, map } from "@bjornpagen/testing/gen"
import { type Corrupted, type Corruption, type CorruptedFeature } from "@bjornpagen/testing/lsw"
import { Array as Arr } from "effect"

/**
 * Each feature `corruptions` name, live first, and the case aimed at it, which reaches it on every draw: one of `lives`
 * as it stands, for live; for a broken rule, one of `lives` holding a site of a corruption naming it, broken at one of
 * that corruption's sites. Which live artifact holds a site of which corruption is read once, as the module loads, and
 * a feature none of `lives` offers a site to is refused there, naming it, so a rule without a site never goes
 * unreached on a run.
 */
export const corruptionAims = <T, R, Rule extends string>(
	lives: Arr.NonEmptyReadonlyArray<T>,
	corruptions: Arr.NonEmptyReadonlyArray<Corruption<T, R, Rule>>
): Arr.NonEmptyReadonlyArray<readonly [CorruptedFeature<Rule>, Gen<Corrupted<T, R, Rule>>]> => {
	const featureOf = (c: Corruption<T, R, Rule>): CorruptedFeature<Rule> => `${c.from} ${c.rule}`
	const features = Arr.dedupe(Arr.map(corruptions, featureOf))
	const live: Gen<Corrupted<T, R, Rule>> = map(element(lives), (value) => ({ kind: "live", value }))
	return [
		["live", live],
		...Arr.map(features, (feature) => {
			const broken = nonEmpty(
				Arr.flatMap(corruptions, (corruption) =>
					featureOf(corruption) === feature
						? Arr.flatMap(lives, (value) =>
								Arr.map(corruption.sites(value), (site): Corrupted<T, R, Rule> => ({
									kind: corruption.from,
									rule: corruption.rule,
									at: site.at,
									value: site.value,
									refusal: site.refusal
								}))
							)
						: []
				),
				`a live artifact holding a site of ${feature}`
			)
			return [feature, map(element(broken), (c): Corrupted<T, R, Rule> => c)] as const
		})
	]
}
