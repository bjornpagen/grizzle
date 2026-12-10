/**
 * Generated migration paths on PostgreSQL 19, applied by the real runner, with PostgreSQL's own catalog as the oracle.
 *
 * A path is a first schema and its successors, drawn three ways: walks of two to five migrations, the application
 * writing facts at every version before its next migration (`walkDrawGen`); paths of three versions A, B and C, their
 * facts written at A, with the renames a user makes (`renamedDrawGen`); and the adversarial rename intents over the
 * hazard base (`legalIntentSketchGen`: swaps, chains, renames of a referenced relation and of its key, keys over retyped
 * fields, a field renamed with its type changed, a relation and its field renamed together, a roster renamed, its handle
 * removed or renamed, its field retyped, a name hopping across the relation and type namespaces, and a name B dropped
 * taken in C). Each step is drafted by generateMigration from the snapshot before under the renames and drops it declares
 * (`--rename`, `--drop`): the path's own renames when the path declares them, and every removal a drop otherwise, so the
 * draft guesses nothing. It is reviewed by the one reviewer, each placeholder given the typed value the carry model
 * gives, and applied by the runner as `grizzle migrate` applies it, as the migration identity (walk.ts). Properties, for
 * every path:
 *
 * (a) every apply succeeds, and the runner's own check after it holds, so no statement fails where PostgreSQL refuses it
 *     (an order the drafter got wrong: 42830, 2BP01, 42P07, 42710, 42804, 23514); and after every migration the
 *     installation holds the catalog a fresh installation of that version holds, both read by the test kernel from
 *     PostgreSQL's catalog (`sameCatalog`), never through grizzle's own snapshot;
 * (b) after every migration the facts stand as the carry walk says (`carryWalk`: every fact written at any earlier
 *     version, carried through each migration as the drafted rules say, each migration's validation being a reviewed data
 *     step), against a fresh installation of the version loaded with the walk's rows and read back by PostgreSQL;
 * (c) the first version to the last directly, from the first's snapshot, applies and passes (a) too, so the last catalog
 *     is the same whichever path led to it, but for its rosters' codes, which are each path's history.
 *
 * Every path runs under a drawn ambient session (test/support/ambient.ts): the defaults of the path's own owner login,
 * which every migration session starts under, its search path PostgreSQL's own or the installation's schemas first. A
 * renamed path also draws, beside the generator's renames, an arm whose B renames a relation or a closed roster to the
 * name of a PostgreSQL type; the renamed stream requires that name under the installation-first path, the pairing
 * where a bare type name resolves to the installation's row type or domain, and the generator draws a steered case
 * under that path, its B taking such a name, while the pairing is pending. It requires, under that path, a relation
 * named text too, whose row type `<schema>.text` is the name of the type every row is read back as (rowsSql), so the
 * reads of (b) meet it on every run, not only when the rotating stream draws text among the catalog's names. And it
 * requires a relation aliased onto its own table, B naming it anew under a name that converts to that table, and so
 * naming its key anew, which Structure's check of a containment over the key reads through (aliasedKeyDrawGen).
 *
 * Every verdict is PostgreSQL's: its refusal of a statement, its catalog of both installations, and its reading of the
 * rows. The features are the rename kinds a path made by successor, the intents it made, what the draft declared, the
 * ambient session, and whether a version names a relation or a closed roster as PostgreSQL names a type or function.
 *
 * Oracle: PostgreSQL, through its refusal of a statement, its catalog of a fresh install of each version, and its
 * reading of the rows the carry model loads; and the path's own commutation, A to C directly as A to B to C.
 *
 * Features: the renamed stream requires a catalog-type name under the installation-first path; the intents stream
 * requires every legal intent, each steered case aiming its first B intent at the pending one its turn falls on as the
 * steering reads it after every case (steerEvery 1), so the steered phase's one case per intent reaches them all.
 */

import type { Reached, Pending } from "@bjornpagen/testing/features"
import { followed, steered } from "@bjornpagen/testing/gen"
import { type Case, property, ReplayToken } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Option } from "effect"
import {
	type Feature,
	intentsCaseSteered,
	pathCase,
	renamedCaseSteered
} from "#test/pg/migrate/paths.fixtures.ts"
import {
	legalIntents,
	resolveLegalIntents,
	resolveRenamedDraw
} from "#test/support/pg/migrate-gen/support.ts"
import { Substrate, baseSubstrate } from "#test/support/substrate/substrate.ts"

/**
 * A renamed path on the grizzle-first path over a catalog type's name, and over text's, one that aliases a relation
 * onto its own table, and one that moves a primary key under its name: what renamedPaths requires.
 */
const renamedSituations: ReadonlyArray<Reached<Feature>> = [
	["grizzle-first path", "catalog-type name"],
	["grizzle-first path", "a relation named text"],
	"a relation aliased onto its table",
	"a primary key moved under its name"
] as const

/** Generated migration paths on PostgreSQL renamed paths: every apply admitted against its snapshot, facts carried after every migration, the first version to the last directly as along the walk. */
export const renamedPaths = property.explore(
	steered((steering: Option.Option<Pending<Feature>>) =>
		followed(renamedCaseSteered(steering), (c) => resolveRenamedDraw(c.draw))
	),
	{
		needs: { substrate: Substrate.fresh(baseSubstrate) },
		situations: renamedSituations,
		/** Each situation is reached by the steered case aimed at it, its sketch drawn over a catalog type's name, over
		 * text's, on the grizzle-first path, or the stated path of a relation aliased onto its table or of a primary key
		 * moved under its name, while it is pending
		 * (paths.fixtures.ts renamedCaseSteered), so its steered phase is one case per situation, derived. */
		budget: { floor: 1, steered: renamedSituations.length },
		check:
			({ substrate }, notes: Case<Feature>) =>
			([c, p]) =>
				Effect.provideServiceEffect(
					pathCase(p, c.ambient, notes),
					Substrate,
					Effect.map(substrate, (taken) => taken.substrate)
				),
		oracle: {
			kind: "postgresql",
			name: "PostgreSQL's refusals, a fresh install's catalog of each version and the carried rows read back after every migration; the first version to the last directly as along the walk"
		},
		kept: [
			{
				token: ReplayToken("test/pg/migrate/paths.test.ts#renamedPaths:-:2.0.0.0.0.0.0.0"),
				reason: "M49: two relation renames referencing each other",
				since: "2026-10-29"
			},
			{
				token: ReplayToken("test/pg/migrate/paths.test.ts#renamedPaths:-:2.1.0.0.0.0.0.0"),
				reason: "M48: a key carried over a retyped field",
				since: "2026-10-29"
			},
			{
				token: ReplayToken("test/pg/migrate/paths.test.ts#renamedPaths:-:2.2.0.0.0.0.0.0"),
				reason: "a key over a field renamed onto the primary key a new reference reads",
				since: "2026-10-29"
			},
			{
				token: ReplayToken("test/pg/migrate/paths.test.ts#renamedPaths:-:2.3.0.0.0.0.0.0"),
				reason:
					"a candidate key promoted over a dropped surrogate, its reference turned immediate in the same migration",
				since: "2026-11-08"
			},
			{
				token: ReplayToken("test/pg/migrate/paths.test.ts#renamedPaths:-:2.4.0.0.0.0.0.0"),
				reason: "M36: a field renamed with its type changed",
				since: "2026-10-29"
			},
			{
				token: ReplayToken("test/pg/migrate/paths.test.ts#renamedPaths:-:2.5.0.0.0.0.0.0"),
				reason:
					"M51: statistics over a retyped field, now its table's declared statistics, which the conversion clears, declared again",
				since: "2026-10-29"
			},
			{
				token: ReplayToken("test/pg/migrate/paths.test.ts#renamedPaths:-:2.6.0.0.0.0.0.0"),
				reason:
					"M51: statistics of a renamed relation, now its declared statistics beside a new relation of its old name",
				since: "2026-10-29"
			},
			{
				token: ReplayToken("test/pg/migrate/paths.test.ts#renamedPaths:-:2.7.0.0.0.0.0.0"),
				reason:
					"rosters carrying a text payload: each version's login holds their closed relations as admitted",
				since: "2026-11-07"
			},
			{
				token: ReplayToken(
					"test/pg/migrate/paths.test.ts#renamedPaths:-:0.l.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.1.1.3.1.1.2.2.3.2.3.3.1.3.0.1.2.1.2.6.0.2.1.0.0.0.0.0.0.0.1.3.0.0.0.0.0.0.1.0.0.1.1.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.1.2.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.pa8.0.0.0.0.0.1.b.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0"
				),
				reason:
					"FULLSUITE3, kept again: a roster's re-pointed domain over a column of a relation the same step drops, the column holding a code the step removes: the domain's VALIDATE drafted before the drop refused the dropped table's row, 23514 (engine fix 695fe292; the case of 2026-11-16 drew stale, so a fuzz under its kill found this one, red at 04-validate.sql statement 1; its token taken again from its value when the paths' extras lost their extended statistics, DECLSTATS)",
				since: "2026-11-21"
			},
			{
				token: ReplayToken("test/pg/migrate/paths.test.ts#renamedPaths:-:2.8.0.0.0.0.0.0"),
				reason:
					"an aliased relation's key named anew, read by Structure's check of the containment over it before Publish attached it under that name: an internal compiler error of the draft (TC18's rotating case 171 of lock-demand, seed 0xe4c6cd46)",
				since: "2026-12-01"
			},
			{
				token: ReplayToken("test/pg/migrate/paths.test.ts#renamedPaths:-:2.9.0.0.0.0.0.0"),
				reason:
					"B moves R0's primary key from a to b under its own name and contains R1 in R0's b: Validate's check read R0 through the key's name, the previous index over a until Publish swapped the new one in, so its advice named an index of the old definition for a read at b",
				since: "2026-12-01"
			},
			{
				token: ReplayToken(
					"test/pg/migrate/paths.test.ts#renamedPaths:-:1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.1.1.0.0.1.1.0.0.0.0.0.0.0.1.0.0.1.1.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.2ge.0.0.0.0.1.0.0.0.0.0"
				),
				reason:
					"TC18's rotating case 61 (seed 0x7c37f117): B renames R0 to Text under the installation-first path, and the oracle's row read cast each value to a bare text, which named the table's row type: 42846",
				since: "2026-12-01"
			},
			{
				token: ReplayToken(
					"test/pg/migrate/paths.test.ts#renamedPaths:-:0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.1.0.0.0.1.1.1.0.0.0.1.0.1.0.1.9.0.0.1.1.0.0.0.0.0.0.0.1.0.0.1.1.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.3.0.pa8.0.2.0.0.0.0.0.0.0.0.0.0.0.0"
				),
				reason:
					"the rotating case 381 (seed 0x089c4285): a roster with a patterned payload renamed to SegmentSegmentSegmentSegmentSegmentSegmentSegmentCharlie, whose conversion is the identifier's 63 bytes, so its payload relation's name takes 71 and the rename is no rename of it",
				since: "2026-12-01"
			},
			{
				token: ReplayToken(
					"test/pg/migrate/paths.test.ts#renamedPaths:-:0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.1.1.0.0.0.0.0.0.0.0.0.0.1.0.0.3.2.0.0.2.0.0.0.0.0.1.0.0.0.0.0.1.0.1.0.0.0.0.0.0.0.1.0.0.1.1.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.2.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.guu.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0"
				),
				reason:
					"the full suite's case 127 at 52c5b953 (seed 0x6589e65d): B moves R1's one reference into R0's key b from its field a to a new q0, every removal a drop, so the draft carries q0 from the row of R0 that a named, 1 (deploy/diff/diff.ts carryOf: a foreign key of one pair, R0 immutable, whose other pairs are none), where the carry model held the reviewer's value, 0",
				since: "2026-12-09"
			},
			{
				token: ReplayToken(
					"test/pg/migrate/paths.test.ts#renamedPaths:-:3.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.1.0.1.1.1.0.0.0.1.1.0.1.2.0.1.2.0.0.2.4.0.1.3.0.0.3.0.0.0.0.0.0.1.0.0.1.1.0.0.0.0.0.0.0.0.0.1.0.0.0.0.7.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.1.6.0.pa8.0.0.0.0.0.0.1.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0"
				),
				reason:
					"a walk writing as drawn (asDrawn): B removes the handle R0's c holds, so the carry model predicts the migration refused for it, and PostgreSQL refuses the roster domain's validation at r_0.c, 23514, which names no constraint: a roster's bits domain, whose CHECK serves no law by design (adapter/witness/keylaw.ts), so the refusal names its table and column and no law",
				since: "2026-12-09"
			},
			{
				token: ReplayToken(
					"test/pg/migrate/paths.test.ts#renamedPaths:-:3.0.0.0.1.1.1.1.1.1.1.1.1.1.1.1.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.1.1.0.1.2.4.0.2.1.0.0.0.1.0.0.0.0.1.5.0.0.0.0.0.0.1.0.0.1.1.0.0.0.0.0.0.0.0.0.0.2.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.5.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.1.0.0.0.1.d.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0"
				),
				reason:
					"a walk writing as drawn (asDrawn): C's carry gives two rows of R1 one new primary key and leaves their containment unmet, and the migration is refused at the key's unique index (23505), its first statement over them, where the model had named only the containment, the rows it removed for it never meeting the key",
				since: "2026-12-09"
			},
			{
				token: ReplayToken(
					"test/pg/migrate/paths.test.ts#renamedPaths:-:3.3.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.1.0.1.0.0.1.0.0.0.1.0.1.1.0.1.1.2.0.1.2.0.3.0.1.0.0.0.0.1.0.0.1.1.0.0.0.0.0.0.0.0.0.2.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.9.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.1.4.0.0.0.0.0.0.0.0.1.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0"
				),
				reason:
					"a walk writing as drawn (asDrawn): B removes a handle R0's b holds and gives R0 a new primary key two rows agree on once the row of the removed handle is counted as it stands, so the migration is refused at the new key's unique index (23505) before the roster domain validates, where the model had left that row out of the key's images",
				since: "2026-12-09"
			}
		],
		kills: [
			{
				file: "test/support/pg/migrate-gen/support.ts",
				original: "\t\t\treturn new Set(texts).size !== texts.length\n",
				replacement: "\t\t\treturn false\n",
				why: "The carry model names no key its images break, so a migration refused at a key's unique index is refused for none of the laws it predicts (the asDrawn walk kept above, refused 23505)."
			},
			{
				file: "test/support/pg/migrate-gen/support.ts",
				original: '\t\t\t? { kind: "removedHandle", field: bc.name, value }\n',
				replacement: '\t\t\t? { kind: "value", value }\n',
				why: "The carry model carries a row whose field holds a handle B's roster removed as it stands, so it predicts the migration applies where PostgreSQL refuses the roster domain's validation (the asDrawn walk kept above)."
			},
			{
				file: "packages/engine/src/deploy/diff/diff.ts",
				original:
					"\t\t\t\t\tothers.every(([from, to]) => before.some(([f, r]) => f === from && r === to)) &&\n",
				replacement:
					"\t\t\t\t\tothers.some(([from, to]) => before.some(([f, r]) => f === from && r === to)) &&\n",
				why: "A foreign key carries a column only beside another pair its previous foreign key holds, so a reference of one pair moved into a column the migration adds is the reviewer's, not the parent row it named (the full suite's case 127 at 52c5b953, seed 0x6589e65d)."
			},
			{
				file: "test/support/pg/migrate-gen/support.ts",
				original: `\tconst payloadFits = !payloadDeclared || converted(\`\${name}Payload\`) !== undefined\n`,
				replacement: `\tconst payloadFits =\n\t\t!payloadDeclared ||\n\t\tBuffer.byteLength(conversionOf(\`\${name}Payload\`), "utf8") <= closedIdFieldBytes\n`,
				why: "A roster renamed to a name at the identifier's limit is asked whether its payload relation's name fits by converting that name, which the naming rule refuses, so the generator dies on its own draw (the rotating case 381, seed 0x089c4285)."
			},
			{
				file: "test/support/pg/migrate-gen/support.ts",
				original: 'const asText = printType(builtinType("text"))',
				replacement: 'const asText = "text"',
				why: "The rows are read back with a bare text cast, which under the installation-first path names the row type of a relation named text: 42846, cannot cast type integer to text (TC18's rotating case 61, seed 0x7c37f117, B renaming R0 to Text)."
			},
			{
				file: "packages/engine/src/deploy/diff/declared.ts",
				original:
					"\tconst relations = renamedSnapshot(previous, target, renamed, rosters, fields, anew, temporaries)",
				replacement:
					"\tconst relations = renamedSnapshot(previous, target, renamed, rosters, new Map(), anew, temporaries)",
				why: "A draft ignores every declared field rename in the snapshot it renames, so a renamed field's path fails."
			},
			{
				file: "packages/engine/src/deploy/diff/diff.ts",
				original: '\t\t\tthis.sql("publish.validate", [',
				replacement: '\t\t\tthis.sql("validate", [',
				why: "A re-pointed domain's VALIDATE drafted in Validate, before Publish drops the relations and fields the target no longer has, so a step that removes a handle and drops a relation still holding its code fails 23514 (the engine defect 695fe292 fixed, found red here by the rotating stream at TEST_SEED=604930236, kept as FULLSUITE3's case)."
			}
		]
	}
)

/** Generated migration paths on PostgreSQL paths of adversarial rename intents: every apply admitted against its snapshot, facts carried. */
export const intentPaths = property.explore(steered(intentsCaseSteered), {
	needs: { substrate: Substrate.fresh(baseSubstrate) },
	situations: Arr.map(
		legalIntents,
		(kind): Feature => `the intent ${kind}`
	) satisfies ReadonlyArray<Reached<Feature>>,
	/**
	 * Its pre-conversion budget: runs 4, coverage cases one per legal intent (paths.test.ts at bf4f43bb: each steered case
	 * aims its first B intent at the pending one its turn falls on).
	 */
	budget: { floor: 1, steered: legalIntents.length },
	check:
		({ substrate }, notes: Case<Feature>) =>
		(sketch) =>
			Effect.provideServiceEffect(
				Effect.suspend(() => {
					for (const intent of new Set(
						Arr.map([...sketch.intents.toB, ...sketch.intents.toC], (i) => i.kind)
					)) {
						notes.note(`the intent ${intent}`)
					}
					return pathCase(resolveLegalIntents(sketch.intents), sketch.ambient, notes)
				}),
				Substrate,
				Effect.map(substrate, (taken) => taken.substrate)
			),
	oracle: {
		kind: "postgresql",
		name: "PostgreSQL's refusals, a fresh install's catalog of each version and the carried rows read back after every migration; the first version to the last directly as along the walk"
	},
	kept: [
		{
			token: ReplayToken("test/pg/migrate/paths.test.ts#intentPaths:-:1.7.0.1.5.0.0.0.0.0.0.0.0"),
			reason:
				"B renames and retypes a field; C retypes R0's key by the reviewer's value and replaces R1's reference r by a new q0 into the same key, every removal a drop: the draft carried q0 from R0's key at r, read after structure.settle renamed the set-aside key's reviewer values into its name, so no row met and q0's NOT NULL was refused 23502 (census 3's rotating case)",
			since: "2026-11-29"
		}
	],
	kills: [
		{
			file: "packages/engine/src/deploy/diff/diff.ts",
			original:
				'\t\t\t\t\t\t\t\tthis.conversion(f.was, { ...f.column, generated: { kind: "plain" } }).kind ===\n\t\t\t\t\t\t\t\t\t"placeholderRetype"\n',
			replacement: "\t\t\t\t\t\t\t\tfalse\n",
			why: "A carry meets a key the reviewer's values replace: C's q0 is carried from R0's retyped key at r after the set-aside key is settled into its name, no row meets, and its NOT NULL is refused 23502."
		},
		{
			file: "packages/engine/src/deploy/diff/declared.ts",
			original:
				"\tconst relations = renamedSnapshot(previous, target, renamed, rosters, fields, anew, temporaries)",
			replacement:
				"\tconst relations = renamedSnapshot(previous, target, new Map(), rosters, fields, anew, temporaries)",
			why: "A draft ignores every declared relation rename in the snapshot it renames, so a renamed relation's path fails."
		}
	]
})
