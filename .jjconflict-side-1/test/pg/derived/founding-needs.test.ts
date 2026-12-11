/**
 * A founding write's judge calls exactly the upkeeps whose definitions can derive a row from what it wrote: a sealed
 * unit's holders hold, at a key, only the rows the one transaction that founds it wrote there (analysis/theory/frozen.ts
 * foundedAt), so a founded upkeep none of whose rules meets, for each holder it requires (a match or an existence under
 * no negation or aggregate), a written row its conditions on that row admit, derives nothing, and the judge's part never
 * calls it (analysis/theory/unit.ts FoundingNeeds, physical/ddl/rules.ts partBody). qti-pie's publish of one one-item
 * package called 160 upkeeps, 93 of which wrote no row: each called because a selection over a written table held
 * rows, though a holder its join required held none at the package. On PostgreSQL 19, over FoundingNeeds
 * (founding-needs.fixtures.ts): a package's items, parts and tags, sealed by package, and six stored relations over
 * them: a join of items and parts, a union of items and tags, the items no part has, the items beside a tag of kind 1,
 * and two that match Places, a live union of the items and the tags, alone and joined with the parts: a fact of either
 * holds through one of Places' rules, so it needs a row of that rule's holder, never one of each (qti-pie's MapKeyType,
 * which read TableKeyText, a union of the map keys and the lookup values, and founded no row for a package of map keys
 * alone, at grizzle 64da76fa).
 *
 * Each case founds package 1 by a transaction of the drawn rows, then runs the judge (SET CONSTRAINTS ALL IMMEDIATE),
 * reads which stored tables it wrote and what they hold, and rolls back.
 *
 * Oracle: specification, each definition restated over the written rows: every stored relation holds its rows; and the
 * stored tables the judge writes, each holding ROW EXCLUSIVE from its INSERT's start, are exactly those whose
 * definition has a rule each of whose required holders the write wrote a row of that the rule's conditions admit. A
 * budget, counted: the stored writes of a founding are no more than its needed upkeeps.
 *
 * The box, exhausted: every nonempty subset of five rows: an item, a part of it and one of no item, a tag of kind 1 and
 * one of kind 0.
 */
import type { Reached } from "@bjornpagen/testing/features"
import { property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import {
	type FoundingNeedsFeature,
	foundingNeedsGen,
	foundingNeedsTemplate,
	runFounding
} from "#test/pg/derived/founding-needs.fixtures.ts"
import { ownerSession, Substrate } from "#test/support/substrate/substrate.ts"

/** A founding write's judge writes exactly the stored tables a rule's holders' written rows can derive a row of. */
export const aFoundingWritesJudgeCallsExactlyTheUpkeepsWhoseRulesItsWrittenRowsMeet =
	property.exhaust(foundingNeedsGen, {
		needs: { founding: Substrate.fresh(foundingNeedsTemplate) },
		situations: [
			"an upkeep not called, a holder its every rule needs written by none",
			"an upkeep not called, its holder's rows none its rule admits",
			"an upkeep called whose join finds no row",
			"a rule of two met by its own holder alone",
			"a union a rule matches met by one rule's holder alone"
		] satisfies ReadonlyArray<Reached<FoundingNeedsFeature>>,
		check:
			({ founding }, c) =>
			(drawn) =>
				Effect.gen(function* () {
					const { substrate, value } = yield* founding
					const session = yield* substrate.session({ ...ownerSession(), label: "founding needs" })
					yield* runFounding(value, session, drawn, c)
				}).pipe(Effect.scoped),
		oracle: {
			kind: "specification",
			name: "each stored relation holds its definition's rows over the written ones, and the judge writes exactly the stored tables some rule of whose definition meets a written row of each holder it requires"
		},
		box: "every nonempty subset of five rows of package 1: an item, a part of it, a part of no item, a tag of kind 1 and one of kind 0",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/physical/ddl/rules.ts",
				original:
					'\t\t\t\tjudged.runs.needs.kind === "always" ? any : needHolds(judged.runs.needs)\n',
				replacement: "\t\t\t\tany\n",
				why: "A founded upkeep is called wherever a selection it takes holds a row: a part written alone calls ItemPart's upkeep, which finds no item, and writes its table, as qti-pie's publish called 93 upkeeps that wrote nothing."
			},
			{
				file: "packages/engine/src/analysis/theory/unit.ts",
				original: "\t\t\treturn anyOf([first, ...rest])\n",
				replacement: "\t\t\treturn allOf([first, ...rest])\n",
				why: "A union's alternatives are needed all at once, as at 64da76fa: a founding of items alone never calls Through's upkeep, which needs a tag too, and Through holds no row though Places holds the items (qti-pie's MapKeyType over TableKeyText)."
			},
			{
				file: "packages/engine/src/analysis/theory/unit.ts",
				original: '\t\t: { kind: "along", taken: [...required.taken, { choice, alternative }] }\n',
				replacement: "\t\t: required\n",
				why: "An occurrence along one rule of a union is required by every derivation: Through's need is an item and a tag, so a founding of items alone leaves Through empty."
			}
		]
	})
