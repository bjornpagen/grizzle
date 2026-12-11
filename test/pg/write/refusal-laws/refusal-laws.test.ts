/**
 * The refusal pass names exactly the laws a write's would-be final state breaks (write/refusal/laws.ts): before each
 * write's flight, the laws the pass's query names over the state the flight starts from are exactly the laws the schema
 * states that the state the pass leaves breaks, each judged on the host from its statement; an accepted write's are
 * none.
 */
import type { Reached } from "@bjornpagen/testing/features"
import { type Case, property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import {
	type LawsFeature,
	lawsGen,
	runLaws
} from "#test/pg/write/refusal-laws/refusal-laws.fixtures.ts"
import { Substrate, baseSubstrate } from "#test/support/substrate/substrate.ts"

export const theRefusalPassNamesExactlyTheLawsAWritesFinalStateBreaks = property.explore(lawsGen, {
	needs: { substrate: Substrate.fresh(baseSubstrate) },
	situations: [
		"an accepted write",
		"a refused write naming one law",
		"a refused write naming several laws"
	] satisfies ReadonlyArray<Reached<LawsFeature>>,
	check:
		({ substrate }, c: Case<LawsFeature>) =>
		(drawn) =>
			Effect.provideServiceEffect(
				runLaws(drawn, (f) => c.note(f)),
				Substrate,
				Effect.map(substrate, (taken) => taken.substrate)
			),
	oracle: {
		kind: "second-implementation",
		name: "the laws the schema states, judged on the host over the state the pass leaves"
	},
	kept: [],
	kills: [
		{
			file: "packages/engine/src/analysis/theory/laws.ts",
			original: 'const shared = new Set<LawField>(key.kind === "range" ? key.scalars : fields)',
			replacement:
				'const shared = new Set<LawField>(key.kind === "range" ? key.scalars : fields.slice(1))',
			why: "A key: a primary key's violation compares rows at its fields but the first, so two items of two children at one id break Item's primary key, which every state keeps."
		},
		{
			file: "packages/engine/src/analysis/theory/laws.ts",
			original: "\t\t...overlaps,\n",
			replacement: "",
			why: "A range key: two stays of a child break the key wherever they differ, their ranges' overlap unread."
		},
		{
			file: "packages/engine/src/analysis/theory/laws.ts",
			original: "const filtered = b.filter(lowered.region, b.not(lowered.predicate))",
			replacement: "const filtered = b.filter(lowered.region, lowered.predicate)",
			why: "A row check: every item the check holds of breaks it, and none it refuses."
		},
		{
			file: "packages/engine/src/analysis/theory/laws.ts",
			original: "const refused = b.filter(region, b.not(pred))",
			replacement: "const refused = b.filter(region, pred)",
			why: "A domain: every score the domain holds breaks it, and none outside it."
		},
		{
			file: "packages/engine/src/analysis/theory/laws.ts",
			original: "\t\t...general.map((c) => lowerTotal(b, env, c.predicate, loc, leaf)),\n",
			replacement: "",
			why: "A containment: its target's selection unread, a stay whose item's n is not above 1 holds Hosted."
		},
		{
			file: "packages/engine/src/write/refusal/laws.ts",
			original: ".filter((l) => [...l.reads].some((r) => changed.has(r)))",
			replacement: ".filter((l) => [...l.reads].every((r) => changed.has(r)))",
			why: "The asked laws: a law over two relations is asked only where the write changes both, so a write of tags alone never names Tagged."
		},
		{
			file: "packages/engine/src/write/refusal/overlay.ts",
			original: 'rowsOf(before.added, "__added", unremoved(removedNow, "__added")),',
			replacement: 'rowsOf(before.added, "__added", []),',
			why: "The cumulative added rows: a row an earlier stratum added stays beside the later one's removal of it, so a write that inserts an item and deletes it again leaves it."
		}
	]
})
