/**
 * C1, statement size bounded by its definition's: a read's statement scans each relation its definition reads at most
 * once per occurrence, a stored relation as its table, a live one as its own definition (laws.ts statementSize). The
 * constant of the bound is one: a plan that scans a relation more often spells a derivation again in place, paying its
 * planning and its pages at every call (edullm's take, 2.28 MB of text planned in about 6 s cold), and one that scans a
 * stored relation's definition derives it per call where its table holds it. The definition's size is the model's
 * (shapes.ts askedOf, occurrences); the definition size the compiler serves for each statement replaces it, the law
 * unchanged.
 *
 * Oracle: PostgreSQL's generic plan of each read's statement (observed.ts), its scans counted by relation.
 *
 * Space: drawn shapes (shapes.ts).
 */
import type { Reached } from "@bjornpagen/testing/features"
import { type Case, property, ReplayToken } from "@bjornpagen/testing/property"
import { Effect, Formatter } from "effect"
import { statementSize } from "#test/pg/plan-bounds/laws.ts"
import { type BoundFeature, boundCase } from "#test/pg/plan-bounds/observed.ts"
import { shapeGen } from "#test/pg/plan-bounds/shapes.ts"
import { Substrate, baseSubstrate } from "#test/support/substrate/substrate.ts"

/** A read's statement scans each relation its definition reads at most once per occurrence. */
export const aReadsStatementScansEachRelationAtMostOncePerOccurrenceItsDefinitionReadsItAt =
	property.explore(shapeGen, {
		needs: { substrate: Substrate.fresh(baseSubstrate) },
		situations: [
			"a live derived relation read",
			"a stored derived relation read",
			"two aliases of one definition",
			"published content read through its fact"
		] satisfies ReadonlyArray<Reached<BoundFeature>>,
		check:
			({ substrate }, c: Case<BoundFeature>) =>
			(s) =>
				boundCase(s, c.note, statementSize, "each read scans a relation once per occurrence").pipe(
					Effect.scoped,
					Effect.provideServiceEffect(
						Substrate,
						Effect.map(substrate, (taken) => taken.substrate)
					)
				),
		oracle: {
			kind: "postgresql",
			name: "PostgreSQL's generic plan of each read's statement, its scans by relation against its definition's occurrences"
		},
		budget: { floor: 4, steered: 16 },
		show: Formatter.format,
		kept: [
			{
				token: ReplayToken(
					"test/pg/plan-bounds/statement-size.test.ts#aReadsStatementScansEachRelationAtMostOncePerOccurrenceItsDefinitionReadsItAt:-:1.0.0.0.1.0.0.0.1.0.1.1.1.1.0.0.0.1.1.0.0.0.0.0.0.0.0.0.0.0"
				),
				reason:
					"a read of a derived relation over another twice, M1 joined to itself without M0, read at its keys: the key set of the inner relation spelled M1's self-join again from base rows before the statement derived it twice, 6 scans of M1 against the 4 occurrences its definition reads it at (L-LIFECYCLE4's red, seed 0x346e48f4)",
				since: "2026-12-10"
			},
			{
				token: ReplayToken(
					"test/pg/plan-bounds/statement-size.test.ts#aReadsStatementScansEachRelationAtMostOncePerOccurrenceItsDefinitionReadsItAt:4.2:2.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.1.0.1.0.0.0.0.0.0.0.0.0.1.0.0"
				),
				reason:
					"a fold by document over the first member, read at the document a row of Owner names: computed at the key set of Owner's documents, Owner scanned once for the key set and again for the read (lane REDS7's census of main 29a4d30c)",
				since: "2026-11-28"
			},
			{
				token: ReplayToken(
					"test/pg/plan-bounds/statement-size.test.ts#aReadsStatementScansEachRelationAtMostOncePerOccurrenceItsDefinitionReadsItAt:-:2.1.0.0.0.0.0.0.0.0.0.1.0.1.0.0.1.0.0.0.1.0.0.0.0.0.0.0.0.0.0.1.0.0"
				),
				reason:
					"a read by key of a relation over M0 joined to itself without M1: same-row held the anti-join's test onto M1's row at the read's key, and the fold, which reads no test's read of that row through the correlated fenced derived table, left M1's own read standing beside the held one, 2 scans of M1 against the 1 occurrence its definition reads it at (main 3a2dc43e, from 8753485d)",
				since: "2026-12-13"
			}
		],
		kills: [
			{
				file: "packages/engine/src/sql/same-row.ts",
				original:
					"\tconst unfolded = bound.made.filter((m) => m.reads.some((r) => standing.has(r)))\n",
				replacement: "\tconst unfolded = bound.made.filter(() => standing.size < 0)\n",
				why: "A test held onto its row stays held whether or not the fold reads its own reads of that row as the held one: a read of M1 at the anti-join's key scans M1 twice, the holder's read and the test's own."
			},
			{
				file: "packages/engine/src/lower/shapes/share/keys.ts",
				original: "\t\tconst blocked = (n: RelNode): boolean => over.has(n) || inside(n)\n",
				replacement:
					"\t\tconst blocked = (n: RelNode): boolean => over.has(n) || (inside(n) && false)\n",
				why: "A key set reads a part of the node it keys that no other read shares: the inner relation's keys are its own self-join spelled again from M1's rows, scanned past its definition's occurrences."
			},
			{
				file: "packages/engine/src/lower/shapes/share/keys.ts",
				original: "\t\t\t\tif (atRows || (once && readers(site.occurrence.source) === 1)) {\n",
				replacement: "\t\t\t\tif (atRows) {\n",
				why: "A region evaluated once reads its row sites from a key set however few rows come before them: read4's fold at the document Owner's row names is computed at the key set of Owner's documents, Owner scanned for the key set and again for the read, twice where its definition reads it once."
			},
			{
				file: "packages/engine/src/analysis/schema.ts",
				original:
					'\t\t\t\tif (c.holding.kind === "stored" && c.subject.reads.every(seesWhole)) {\n',
				replacement:
					'\t\t\t\tif (c.holding.kind === "stored" && c.subject.reads.every(seesWhole) && c.subject.name === "") {\n',
				why: "No role reads a stored derived relation's table: every read of one spells its definition in place, scanning the members it derives from where its definition reads its table once."
			}
		]
	})
