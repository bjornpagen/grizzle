/**
 * An attachment's parent key set deduplicates exactly where the rows it reads prove no key over it: in every
 * attachment part of an optimized program, the set's core is SELECT DISTINCT exactly when keys.ts keySetOf leaves it
 * unproved, and a plain core where it proves it, so no statement deduplicates a set its parent's keys already make one
 * and none reads as it is a set they do not. Compile-only.
 *
 * - Over generated programs: the oracle generator's per-evaluation population (test/support/oracle/gen/case.ts
 *   perEvaluationGenConfig), every root attached, with chains of attachments nested below a child under its own
 *   per-parent take, each compiled as a query is (admitted, annotated, lowerOptimized) and, where every column of its
 *   root is ordered, ordered by its heading and compiled as a page, whose four requests' programs hold key sets of their
 *   own (lower/shapes/page/compile.ts).
 * - Over the platform's billing reads: every read of the platform's workload (test/support/fixtures/api/platform.ts
 *   platformWorkload), compiled as billing compiles it.
 *
 * Oracle: keySetOf over the physical analysis of the program's own placement (shapes/share/physical.ts
 * shapeFactsFromPlan), at the rows each set reads (test/support/key-sets.ts keySetSites): a rows part's, the delivered
 * relation's (an ordered result's input) or a heterogeneous union's, with the free references that say whether they are
 * evaluated once; or an attachment's children, whose key within one parent holds across parents only through the
 * correlation that fixes their parent (keys.ts parentFixed). That a set the statement reads as it is holds no repeated
 * key on PostgreSQL is the optimized differential's (test/pg/oracle/optimized/support.ts, keySetRepeats).
 *
 * Aimed and kept: the page/generated-optimized case at TEST_SEED=28094260, whose nested key set holds a key within
 * one parent only, and its twin paired on the column that fixes the parent, whose nested key set is proved across
 * parents (cases.ts): a case aimed at either situation draws their shape with its correlation drawn.
 */

import { nonEmpty } from "@bjornpagen/testing/assert"
import { type Reached } from "@bjornpagen/testing/features"
import { element, finite } from "@bjornpagen/testing/gen"
import { type Case, property, ReplayToken } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import { succeeded } from "#test/support/assert.ts"
import { compileTemplateOver, testCompile } from "#test/support/compile.ts"
import * as P from "#test/support/fixtures/api/platform.ts"
import {
	artifacts,
	billingReads,
	judge,
	judgeCase,
	keySetCases,
	type KeySetFeature,
	readsNeed
} from "#test/unit/lower/dedup/key-sets.fixtures.ts"

/**
 * An attachment's parent key set deduplicates exactly where it is unproved on generated programs, their pages'
 * included.
 *
 * Budget: 200 runs and 200 steered cases, what its suite stated before it became a property
 * (test/unit/lower/dedup/key-sets.test.ts:305 at 8cad5bce, its runs and its coverage's cases).
 */
export const anAttachmentsParentKeySetDeduplicatesExactlyWhereItIsUnprovedOnGeneratedProgramsTheirPagesIncluded =
	property.explore(keySetCases, {
		needs: {},
		budget: { floor: 50, steered: 200 },
		situations: [
			"a proved key set",
			"an unproved key set",
			"a correlated child under a nested attachment",
			"a page request's key set",
			"a key of one parent, deduplicated across parents",
			"a key set proved across parents by the correlation that fixes them"
		] satisfies ReadonlyArray<Reached<KeySetFeature>>,
		check: (_, k: Case<KeySetFeature>) => (c) => Effect.sync(() => judgeCase(c, k.note)),
		oracle: {
			kind: "specification",
			name: "keys.ts keySetOf over the program's own placement"
		},
		kept: [
			{
				token: ReplayToken(
					"test/unit/lower/dedup/key-sets.test.ts#anAttachmentsParentKeySetDeduplicatesExactlyWhereItIsUnprovedOnGeneratedProgramsTheirPagesIncluded:10.4:1.0"
				),
				reason:
					"page/generated-optimized, TEST_SEED=28094260: a nested key set whose parent rows are a take of one row per parent, keyed by a within one parent only",
				since: "2026-11-11"
			},
			{
				token: ReplayToken(
					"test/unit/lower/dedup/key-sets.test.ts#anAttachmentsParentKeySetDeduplicatesExactlyWhereItIsUnprovedOnGeneratedProgramsTheirPagesIncluded:10.4:2"
				),
				reason:
					"the TEST_SEED=28094260 case with its nested attachment paired on the column that fixes the parent too",
				since: "2026-11-11"
			},
			{
				token: ReplayToken(
					"test/unit/lower/dedup/key-sets.test.ts#anAttachmentsParentKeySetDeduplicatesExactlyWhereItIsUnprovedOnGeneratedProgramsTheirPagesIncluded:-:1.0.0.1.0.2.0.0.0.0.0.0.1.2.0.0.0.0.0.1.0.0.0.0.0.0.a.b.0.3.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.4.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.1.9.5.2.0.0.0.0.0.0.5.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.5.0.0.0.5.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.2.0.0.0.0.0.0.5.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.5.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.4.3.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.5.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.5.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.3.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.5.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.2.0.0.0.0.0.5.0.0.0.5.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.1.0.0.1.5.3.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.1.0.0.b.2.2.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.2.0.0.0.0.0.5.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.a44.0.0.0.0.0.0.0.0.1.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.3.0.0.0.3.0.1.0.1.0.3.0.0.1.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.1.0"
				),
				reason:
					"a take per parent correlated to the closed relation its region's chain leads with, bound at the column its correlation reads, read at the key set of the rows before it (lower/shapes/region chainKeySets): its correlation read the lead's row from the key set's derived table, which stands beside the lead, never LATERAL to it, so the printer refused the read of r82 out of its reach (rotating 0x9368d051, case 35). A key set's source is read in the scope of its key alone (keyScope), each row of the region its correlation reads at the key's column, and one whose correlation reads a column of no class its key holds is fenced, read per row",
				since: "2026-11-26"
			},
			{
				token: ReplayToken(
					"test/unit/lower/dedup/key-sets.test.ts#anAttachmentsParentKeySetDeduplicatesExactlyWhereItIsUnprovedOnGeneratedProgramsTheirPagesIncluded@small-stack:-:1.1.0.1.3.a.2.2.e.1.d.3.f.0.3.2.2.7.1.1.1.2.0.0.3.2.1.5.a.1.2.f.m.0.0.2.4.3.3.2.0.8.0.0.1.1.0.5.5.1.5.2.a.1.3.3.0.3.9.1.4.2.5.2.3.3.2.1.2.4.3.5.0.9.1.e.3.0.0.2.2.6.6.3.b.0.e.2.7.2.c.1.0.3.8.2.d.0.7.e.3.0.1.a.3.7.3.2.0.5.3.d.3.d.3.0.1.1.0.0.1.2.5.2.e.1.1.1.3.0.f.3.2.1.3.1.2.0.c.1.c.3.2.3.1.3.2.3.f.2.6.4.a.2.6.1.7.2.b.2.3.0.6.2.e.2.7.2.4.6.3.5.1.b.0.9.3.0.0.8.2.7.3.2.0.3.1.2.a.2.a.2.1.1.e.0.9.1.6.0.8.3.5.4.1.5.2.0.3.e.1.7.0.9.1.4.1.2.2.4.3.1.2.8.2.9.0.b.3.5.0.f.1.4.3.a.3.0.5.0.e.1.0.2.b.2.9.2.b.2.7.2.0.1.4.f.0.b.2.b.3.8.0.3.3.e.3.e.3.5.2.4.9.b.3.2.0.5.3.4.1.2.5.2.c.1.8.3.c.1.6.4.3.3.1.4.8.3.9.7.1.2.0.6.9.7.3.3.4.0.0.2.9.6.1.3.9.2.a.2.5.0.7.3.2.5.6.1.1.4.5.15rz.0.1.0.7.d.2.0.5.3.1.1.1.0.1.1.1ehu.a.1.1.2.0.3.6.f.1.4.2.d.1.9.0.0.1.7.0.8.1.8.5.d.0.2.0.3.0.0.kd9.0.2.0.2.0.1.3.0.0.4.0.1.5.3.0.1a.1q.0.2.4.3.1.3.2.3.7.2.b.0.1.1.7.1.7.f.2.3.7.9.0.1.2.4.0.4.7.5.2.5.4.9.0.5.5.a.2.0.0.2.3.0.1.0.0.0.0.2fy.1.0.1.3.0.2.2.2.1.7.3.1.0.3.9.3.8.0.9.1.a.3.5.6.b.3.6.7.7.2.2.1.9.0.0.3.c.0.0.13lm.1.0.4.4.6.5.0.5.2.c.3.3.1.2.3.8.5.9.1.7.0.6.2.0.4.9.1.1.5.1.l82.2.0.6.2.3.8.3.6.0.c.2.6.0.9.1.6.3.6.0.5.6.3.2.3.2.6.0.3.3.1.5.5.2.5.3.0.0.9.0.d.3.7.2.4.1.f.1.8.1.7.9.0.4.3.5.1.2.2.7.0.b.3.e.0.d.0.0.3.5.1.1.0.1.c.3.0.2.9.1.8.0.a.0.0.3.7.2.9.1.7.2.0.1dtx.0.0.3.1.6.5.0.0.2.0.2.1.3.5.0.2.1.1.7.1.6.1.7.1.0.3.0.0.3.3.2.2.3.0.7.0.0.1.5.7.c.0.2.2.5.1.3.1.5.0.9.4.0.3.0.6.b.2.4.b.3.2.0.3.1.1.1.2.7.9.0.7.5.a.3.4.5.1.2.0.7.7.0.5.5.c.3.2.1.7.2.5.2.6.3.d.0.9.6.6.0.5.2.1.1.7.6.a.3.1.0.3.1.0.1.6.3.1.2.1.6.1.3.4.0.a.0.0.1.2.3.2.6.e.2.7.3.b.0.0.sm5.7.4.1.0.0.1.1.0.0.xhr.6.7.a.1.2.5.c.2.3.1.4.3.8.6.1.1.8.7.b.2.3.1.f.2.1.1.8.0.0.3.2.3.e.2.4.0.d.0.5.7.a.1.5.1.4.3.4.0.1.0.1.0.6.11ts.1.4.0.6.4.3.1.5.1.6.3.3.8.1.9.1.4.2.c.0.1.2.c.3.4.5.2.0.0.6.a.3.0.1.9.4.6.1.1.2.9.2.3.4.9.1.0.5.9.3.4.4.0.3.1.6.5.3.1.3.9.5.1.1.4.4.1.2.1.7.4.1.6.3.f.2.3.2.3.3.2.3.7.1.0.20v.1.2.1.3.6.8.2.7.6.c.1.8.0.2.1.6.6.d.0.5.4.1.1.9.5.0.2.0.170.1.2.m81.8.2.2.3.6.2.1.2.8.5.c.1.0.4.1.2.1.7.4.1.8.4.c.0.1.2.3.1.0.3.7.6.7.3.6.0.c.1.0.4.6.0.9.7.4.0.7.7.f.3.7.6.2.2.1.3.6.aaj.3.1.1.5.5.3.1.0.0.7.3.0.3.f.3.7.5.a.2.9.3.3.3.0.0.1.3.1.2.4.3.0.1.0.0.b.2.3.2.9.1.9.7.a.0.2.2.b.3.1.2.2.3.1.2.6.1.f.3.1.0.7.0.0.6.6.1.3.5.b.3.5.5.0.0.0.1.f.3.1.1.3.0.1.0.1.9.15ts.1.d.1.3.2.1.1.2.0.1.b.b.1.1.3.4.5.f.1.1.2.d.0.6.5.a.1.0.0.c.3.2.6.4.0.7.7.b.0.1.6.4.xbv.4.3.0.1.1.1.0.0.xxj.4.2.1.1.3.2.1.nwi.1.5.1.1.0.0.2.1ea3.6aa.ct7.261.17c8.1chv.1c77.n33.c.2.2.2.2.2.0.0.0.1.1.3.2.1.1.1.2.2.2.1.0.2.2.3.0.0.0.0.0.0.0.0.3.2.0.2.2.1.1.1.4.2.2.2.3.2.2.1.0.1.0.1.1.1.1.0.0.0.1.0.1.1.0.0.1.0.1.0.1.0.1.1.0.1.1.1.1.1.1.1.0.1.1.0.1.0.1.0.0.0.1.1.0.0.0.0.0.0.1.0.1.1.0.1.0.0.0.1.0.1.1.0"
				),
				reason:
					"lane ATTACH-DISTINCT (rotating 0x41ade8e1, case 146): an ordered attachment whose child nothing proves unique per parent, its part's rows the attachment's set read as a derived table and ordered above it (shapes/index.ts #formedAttachment); the locator read that derived table as the key set and found it deduplicating, where its key set stands inside it (test/support/key-sets.ts keySetAt)",
				since: "2026-12-11"
			}
		],
		kills: [
			{
				file: "packages/engine/src/lower/shapes/region/index.ts",
				original:
					"\t\t\t\tconst env = scope(\n\t\t\t\t\twithin,\n\t\t\t\t\tkeys.map((k) => col(alias, k.as))\n\t\t\t\t)\n",
				replacement: "\t\t\t\tconst env = within\n",
				why: "A key set's source read in the region's scope: the kept take's correlation reads the lead's row from the key set's derived table beside it, not LATERAL, which the printer refuses."
			},
			{
				file: "packages/engine/src/lower/conservative/keys.ts",
				original:
					'\tproof.kind === "proved"\n\t\t? provedCore("certified", targets, from, where)\n\t\t: distinctCore(targets, from, where)',
				replacement: "\tdistinctCore(targets, from, where)",
				why: "Every key set is read through DISTINCT (conservative/keys.ts keySetCore), proved or not; a proved set, which both populations reach, fails both searches."
			},
			{
				file: "packages/engine/src/lower/conservative/keys.ts",
				original:
					'\tproof.kind === "proved"\n\t\t? provedCore("certified", targets, from, where)\n\t\t: distinctCore(targets, from, where)',
				replacement: '\tprovedCore("certified", targets, from, where)',
				why: "Every key set is read as it is, where keySetOf leaves it unproved too; an unproved set fails the generated programs' search."
			}
		]
	})

/** An attachment's parent key set deduplicates exactly where it is unproved on every billing read of the platform. */
export const anAttachmentsParentKeySetDeduplicatesExactlyWhereItIsUnprovedOnEveryBillingReadOfThePlatform =
	property.exhaust(
		finite((source) =>
			source.draw(
				element(
					nonEmpty(
						Arr.map(billingReads, ([name]) => name),
						"a read"
					)
				)
			)
		),
		{
			needs: { readsNeed },
			situations: ["a proved key set"] satisfies ReadonlyArray<Reached<KeySetFeature>>,
			check:
				({ readsNeed }, c: Case<KeySetFeature>) =>
				(name) =>
					Effect.gen(function* () {
						const reads = yield* readsNeed
						return yield* Effect.sync(() => {
							const template = succeeded(
								compileTemplateOver(reads.get(name), P.Billing, artifacts, testCompile),
								`${name} compiles`
							)
							judge(
								{
									where: name,
									program: template.programs.optimized,
									optimized: template.programs.optimized,
									names: artifacts.names
								},
								c.note
							)
						})
					}),
			oracle: {
				kind: "specification",
				name: "keys.ts keySetOf over the read's own placement"
			},
			box: "every read of the platform's workload",
			kept: [],
			kills: [
				{
					file: "packages/engine/src/lower/conservative/keys.ts",
					original:
						'\tproof.kind === "proved"\n\t\t? provedCore("certified", targets, from, where)\n\t\t: distinctCore(targets, from, where)',
					replacement: "\tdistinctCore(targets, from, where)",
					why: "Every key set is read through DISTINCT (conservative/keys.ts keySetCore), proved or not; a proved set, which both populations reach, fails both searches."
				}
			]
		}
	)
