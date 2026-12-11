/**
 * The worlds model's step function by itself, over the docs installation: from its initial state over a generated
 * reality, a walk of generated actions under swarm weights, each answered by every branch `step` allows and continued
 * along one of them.
 *
 * - Every branch of every step keeps every invariant `invariantsOf` judges: the laws hold on reality, no pooled
 *   connection keeps a role or claims, no session holds another login's role, and a whole entry shows exactly reality.
 * - Every outcome agrees with itself as the real system shows it; rows and read-backs agree as keyed sets: reordered rows agree, and rows missing a fact, or repeating one, do not, nor does a read-back
 *   repeating a row of its rows or its delta.
 * - The walks reach every action kind, so each kind's branches are judged.
 *
 * The installation's names are the compiler's, read once: the model's semantics, not the compiler, is under test.
 *
 * The migration folders: from an installation over the docs base to another, or to it with one native law added, or
 * from the README-shaped worlds to the same over the base with Doc listed first, whose stranger (model/types.ts
 * installSpec) holds Doc whole where it held Org, the files the model drafts (model/session/migrate.ts folderFiles) are
 * the phases, in order and number, of the folder grizzle's generate drafts (execute/catalog.ts draftedPhases), the
 * access indexes a world view asks for among them (compiled.ts createdIndexes); and a key on Note's doc added under a
 * view of the documents no note names, which keeps its statement while its record's proof changes, so the draft keeps
 * it (compiled.ts keepsRecordOnlyChange).
 *
 * The borrows: over an installation of a base the worlds suites draw over, as drawn, as one of its base's box of
 * installations, with an unborrowable write planted, or with a role whose write looks a relation up beside its target,
 * grizzle's generate refuses its first version OutsideRole where the model's borrow rules have a write look up a
 * relation its role does not hold whole (model/session/writes.ts outsideLookups), and otherwise exactly where they hold
 * a read of its writes at no lock key (unborrowedSites), naming those reads. Over each of the 32 seal shapes, a
 * lookout's write over the rooms installation beside a read of an immutable relation the spec's read clause seals,
 * holds at a point or holds by a lookup, under its key law or not (step.fixtures.ts sealShapeGen), the model's verdict
 * is grizzle's too.
 *
 * Oracles: the specification for the step (invariantsOf, and the model's outcome as the real system shows it, read
 * back by observedNext); a second implementation for the folders, the borrows and the seal shapes, grizzle's generate.
 * Features: every action kind, rows and read-backs compared as keyed sets; a worlds change, none, and a new law; an
 * installation drafted, one whose borrows are refused, and one refused for a lookup outside its role.
 */

import { assert } from "@bjornpagen/testing/assert"
import { type Reached } from "@bjornpagen/testing/features"
import { constant, finite, steeredAt } from "@bjornpagen/testing/gen"
import { type Case, property, ReplayToken } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Formatter, Option } from "effect"
import { draftedPhases } from "#test/support/worlds/execute/catalog.ts"
import { docsInstall } from "#test/support/worlds/model/bases/docs.ts"
import { invariantsOf } from "#test/support/worlds/model/invariants.ts"
import { changesWorlds } from "#test/support/worlds/model/session/catalog.ts"
import { keepsRecordOnlyChange } from "#test/support/worlds/model/session/compiled.ts"
import { folderFiles } from "#test/support/worlds/model/session/migrate.ts"
import { roleOf, samePlain } from "#test/support/worlds/model/session/state.ts"
import { outsideLookups, unborrowedSites } from "#test/support/worlds/model/session/writes.ts"
import { initialState, observedNext } from "#test/support/worlds/model/step.ts"
import { type InstallSpec, stranger } from "#test/support/worlds/model/types.ts"
import {
	type BorrowFeature,
	borrowGen,
	checkReadBacksAsKeyedSets,
	checkRowsAsKeyedSets,
	draftedRefusal,
	type FolderFeature,
	migrationGen,
	names,
	phaseOf,
	type PolarityFeature,
	polarityGen,
	recordOnlyChange,
	refusedBorrows,
	refusedOutside,
	sealShapeGen,
	type StepFeature,
	stepFeatures,
	strangerMoved,
	viewCreatedAgain,
	walkGen
} from "#test/unit/world-model/step.fixtures.ts"

/**
 * The worlds model's step keeps every invariant on every branch and agrees with its own outcomes.
 *
 * Budget: its suite's count before the conversion (unit/world-model/step: 150 independent cases and 0 steered, Vitest
 * at grizzle 4ca3036a). A witness aimed at a read-back holding a row is an applied call through an open Db that reads
 * one back, which half of each walk's draws take wherever the state offers one (step.fixtures.ts readBacksAimed): a
 * walk of drawn actions reached none in 38 cases.
 */
export const theWorldsModelsStepKeepsEveryInvariantOnEveryBranchAndAgreesWithItsOwnOutcomes =
	property.explore(walkGen, {
		needs: {},
		situations: stepFeatures satisfies ReadonlyArray<Reached<StepFeature>>,
		check:
			(_, c: Case<StepFeature>) =>
			({ reality, steps }) =>
				Effect.sync(() => {
					assert.deepEqual(
						invariantsOf(initialState(docsInstall, names, reality)),
						[],
						"the initial state"
					)
					for (const { action, branches } of steps) {
						c.note(`step:${action.kind}`)
						for (const b of branches) {
							assert.deepEqual(
								invariantsOf(b.next),
								[],
								`a branch of ${action.kind} observing ${b.observation.kind}`
							)
							const shown = b.observation
							assert.ok(
								observedNext(b, shown) !== undefined,
								`${b.observation.kind} agrees with itself as the real system shows it`
							)
							if (b.observation.kind === "rows" && shown.kind === "rows") {
								c.note("rows compared as keyed sets")
								checkRowsAsKeyedSets(b, shown)
							}
							if (shown.kind === "applied" && checkReadBacksAsKeyedSets(b, shown)) {
								c.note("read-backs compared as keyed sets")
							}
						}
					}
				}),
		oracle: {
			kind: "specification",
			name: "invariantsOf on every branch, and each outcome read back by observedNext as the real system shows it"
		},
		budget: { floor: 38, steered: 0 },
		kept: [],
		kills: [
			{
				file: "packages/text/src/regex/subset.ts",
				original: '\t\tif (subset.kind === "done") {\n\t\t\treturn this.#done\n',
				replacement: '\t\tif (subset.kind !== "done") {\n\t\t\treturn this.#done\n',
				why: "Census mutant 8d79a8a065 (packages/text/src/regex/subset.ts subsetKey), restated on the counting automaton's configurations and then on SubsetNumbers slot, the trie that numbers subsets in its place: every subset but the sink is numbered as the sink; the property fails (the census, lane TESTPOLICY2; restated by lanes TEXTSPEC and PRINTONCE4)."
			}
		]
	})

/**
 * The worlds model's migration folders drafts a folder's files in the order and number grizzle's generate drafts them.
 *
 * Budget: its suite's count before the conversion (unit/world-model/folder files: 30 independent cases and 0 steered,
 * Vitest at grizzle 4ca3036a). A witness aimed at a world object created again with no Publish file is the migration
 * that creates a role's query view again alone (step.fixtures.ts viewCreatedAgain), which two independent drawn
 * installations almost never are.
 */
export const theWorldsModelsMigrationFoldersDraftsAFoldersFilesInTheOrderAndNumberGrizzlesGenerateDraftsThem =
	property.explore(
		steeredAt(migrationGen, {
			"a world object created again and no Publish file": constant(viewCreatedAgain),
			"the stranger holds another relation": constant(strangerMoved),
			"a world object kept whose record alone changed": constant(recordOnlyChange)
		}),
		{
			needs: {},
			situations: [
				"worlds change",
				"no worlds change",
				"a new law",
				"a world object created again and no Publish file",
				"the stranger holds another relation",
				"a world object kept whose record alone changed"
			] satisfies ReadonlyArray<Reached<FolderFeature>>,
			check:
				(_, c: Case<FolderFeature>) =>
				({ from, to }) =>
					Effect.gen(function* () {
						const drafted = yield* Effect.orDie(draftedPhases(from, to, "worlds_files"))
						assert.deepEqual(
							drafted,
							Arr.map(folderFiles(from, to), phaseOf),
							"the folder's files, by phase"
						)
						c.note(changesWorlds(from, to) ? "worlds change" : "no worlds change")
						if (to.base.laws.length > from.base.laws.length) {
							c.note("a new law")
						}
						if (changesWorlds(from, to) && !drafted.includes("publish")) {
							c.note("a world object created again and no Publish file")
						}
						if (!samePlain(roleOf(from, stranger.role), roleOf(to, stranger.role))) {
							c.note("the stranger holds another relation")
						}
						if (keepsRecordOnlyChange(from, to)) {
							c.note("a world object kept whose record alone changed")
						}
					}),
			oracle: {
				kind: "second-implementation",
				name: "the phases of the folder grizzle's generate drafts"
			},
			budget: { floor: 8, steered: 0 },
			kept: [
				{
					token: ReplayToken(
						"test/unit/world-model/step.test.ts#theWorldsModelsMigrationFoldersDraftsAFoldersFilesInTheOrderAndNumberGrizzlesGenerateDraftsThem:-:0.0.0.1.0.0.3.1.1.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.2.0.0.0.0.0.0.mil.1.1.5h.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.1.1.1.1.0.0.0.0.0.0.0.0.0.0.0.0.1.0.3.0.0.0.0.0.1.3.0.1h.1.0.2.0.0.0.0.1.0.0.0.0.0.0.2.0.0.0"
					),
					reason:
						"gamma reads Note without its doc in one installation and alpha's View0 reads Note at no 0 beside an author in the next (rotating seed 0xf163d87d, case 56, lane W-MODEL): each asks for one B-tree index on Note(no), its author filtered beside it, under two names, since an access index's name hashes the columns its requests filter beside it (core/identity.ts accessIndex); generate pairs the two by their definition and renames the index in a Setup file (deploy/diff/declared.ts pairedParts), where the model read a name the next installation alone holds as an index built anew and drafted no Setup; the model now pairs the indexes by definition as generate does (model/session/compiled.ts indexChanges)",
					since: "2026-12-09"
				},
				{
					token: ReplayToken(
						"test/unit/world-model/step.test.ts#theWorldsModelsMigrationFoldersDraftsAFoldersFilesInTheOrderAndNumberGrizzlesGenerateDraftsThem:-:0.1.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.1.0.0.0.2.0.0.0.1.9"
					),
					reason:
						"a check added on Doc under beta, which reads Doc whole: Structure adds the check NOT VALID and keeps beta's view over Doc's unchanged columns, Validate validates the check, and no Publish file follows",
					since: "2026-11-19"
				},
				{
					token: ReplayToken(
						"test/unit/world-model/step.test.ts#theWorldsModelsMigrationFoldersDraftsAFoldersFilesInTheOrderAndNumberGrizzlesGenerateDraftsThem:-:0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0"
					),
					reason:
						"a key added on Org under alpha's whole view of Org (VALIDCOST at 770e3588e, seed 0x73ac3c43, case 15): Org's columns stand, so the view is kept (5bdae3758's sameRead) and the folder builds the index and attaches the key, no Structure",
					since: "2026-11-19"
				},
				{
					token: ReplayToken(
						"test/unit/world-model/step.test.ts#theWorldsModelsMigrationFoldersDraftsAFoldersFilesInTheOrderAndNumberGrizzlesGenerateDraftsThem:-:m.2.1.1.1.0.2.2.0.1.1.0.1.0.0.0.0.0.1.1.0.1.1.1.0.1.1.0.1.0.0.0.0.1.3.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.1.6"
					),
					reason:
						"a key added on Note(doc) under beta's query view over a Note of one literal doc: the compile now proves the arm's rows unique by it, a proof that prints nothing, so the view prints the same statement and is kept",
					since: "2026-11-19"
				},
				{
					token: ReplayToken(
						"test/unit/world-model/step.test.ts#theWorldsModelsMigrationFoldersDraftsAFoldersFilesInTheOrderAndNumberGrizzlesGenerateDraftsThem:-:5.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.1.0.0.0.0.1.0.1.8.0.0.0.0.1.0.0.0.1.6"
					),
					reason:
						"a key added on Note(doc) under alpha's query view: the compile drops the view's DISTINCT by it, so the view's statement changes and Structure creates it again, which the model reads off the compiled statement",
					since: "2026-11-19"
				},
				{
					token: ReplayToken(
						"test/unit/world-model/step.test.ts#theWorldsModelsMigrationFoldersDraftsAFoldersFilesInTheOrderAndNumberGrizzlesGenerateDraftsThem:-:1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.2.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0"
					),
					reason:
						"alpha reads Org whole where it read a query view of it: Structure drops the query's view and creates Org's, and Publish revokes the new view from PUBLIC, which no previous revoke took",
					since: "2026-11-19"
				},
				{
					token: ReplayToken(
						"test/unit/world-model/step.test.ts#theWorldsModelsMigrationFoldersDraftsAFoldersFilesInTheOrderAndNumberGrizzlesGenerateDraftsThem:10.4:"
					),
					reason:
						"the stranger holds Doc whole where it held Org (step.fixtures.ts strangerMoved): both whole views stand, so generate drafts the stranger's grant and revoke in Publish alone, where the model drafted no file while it read a standing whole view's grants as created with it (lane STRANGER)",
					since: "2026-11-28"
				},
				{
					token: ReplayToken(
						"test/unit/world-model/step.test.ts#theWorldsModelsMigrationFoldersDraftsAFoldersFilesInTheOrderAndNumberGrizzlesGenerateDraftsThem:20.5:"
					),
					reason:
						"a key on Note's doc added under alpha's view of the documents no note names (step.fixtures.ts recordOnlyChange): the view prints alike while its record's proof of the negation's probe changes, so the draft keeps it and builds the index alone; the one witness of diff.ts sameRead's printed comparison, whose kill survived every other (REDS8's census of world-model/step, lane STRANGER)",
					since: "2026-11-28"
				},
				{
					token: ReplayToken(
						"test/unit/world-model/step.test.ts#theWorldsModelsMigrationFoldersDraftsAFoldersFilesInTheOrderAndNumberGrizzlesGenerateDraftsThem:-:0.0.0.1.1.1.1.1.0.1.0.0.0.0.1.1.0.3.0.0.0.0.1.0.1.0.0.0.0.0.1.0.0.0.0.1.0.0.0.0.1.0.0.0.0.0.2.0.0.0.3.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0"
					),
					reason:
						'alpha\'s view of Org reads `plan < 0 AND plan <> 0`, a range its point splits into two seeks (sql/bind.ts excludedPoint): their derived table delivered Org\'s own column names, `(… AS "id", … AS "plan" UNION ALL …) AS "v1n7"("id", "plan")`, which the installation audit refuses (a derived table\'s column is a generated c<n>, REDS10 at 017e5fbc); the seeks deliver c1..ck now, the level reading them through the names its relation delivers (Declared `columns`)',
					since: "2026-11-29"
				},
				{
					token: ReplayToken(
						"test/unit/world-model/step.test.ts#theWorldsModelsMigrationFoldersDraftsAFoldersFilesInTheOrderAndNumberGrizzlesGenerateDraftsThem:-:0.0.0.1.0.0.0.1.0.1.0.0.1.1.0.0.1.3.0.0.0.1.3.1.1.0.0.0.0.0.1.1.1.0.5p.0.0.0.0.0.0.0.0.0.2.0.3.0.4.1.0.0.0.0.1.0"
					),
					reason:
						"alpha's view_0 reads Doc at `words <> 0 AND words >= 0`, a range its point splits into two seeks at install, read at Doc's id and words by a reader: the reader's restrictions made the read a seek at the id, not a range, so the body bound again split nothing and minted 8 names where its installation minted 12, an internal compiler error at generate (main 7983ad63); the split is judged from the read's own conjuncts now, as its installation judged it, and a restriction changes no level (sql/bind.ts tableEntry `shaping`, lane WORLDVIEW)",
					since: "2026-11-30"
				},
				{
					token: ReplayToken(
						"test/unit/world-model/step.test.ts#theWorldsModelsMigrationFoldersDraftsAFoldersFilesInTheOrderAndNumberGrizzlesGenerateDraftsThem:-:5.0.0.1.0.0.0.0.0.1.0.0.0.0.0.0.0.0.1.1.0.0.0.1.3.1.0.0.0.3.0.7.45.0.0.0.0.0.0.0.0.0.4.0.0.0.0.0.0.0.1.5.3z.0.0.0.0.1.0.1.0.0.0.0.0.0.0.1.6"
					),
					reason:
						"a key added on Note(doc) under alpha's View0, Org at its id joined to the Notes whose doc is that id, which alpha pages under (id asc, no_via desc): the key makes id the view's key, so the page's order is settled at id and its anchored seek is one, not one per run of a direction, and the second read of View0 that read through its instance 2 is gone; generate's Structure drops the instance (`__view_0_2_…`), where the model, whose world objects held one view per query entry, drafted no Structure file at all. The model reads each instance an installation creates off its compile now (compiled.ts viewInstances, the instances 6cbd9596 introduced; lane RED-C)",
					since: "2026-12-02"
				},
				{
					token: ReplayToken(
						"test/unit/world-model/step.test.ts#theWorldsModelsMigrationFoldersDraftsAFoldersFilesInTheOrderAndNumberGrizzlesGenerateDraftsThem:-:2.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.1.1.1.0.0.0.0.0.0.0.0.0.0.0.3.0.0.0.0.0.0.3.0.0.0.0.1.0.0.j.1.0.0.0.0.0.0.0.0.0"
					),
					reason:
						"alpha's query view over Org, whose arms deliver id as Id, a uuid cast to the domain, and plan as Plan, an int4 cast to the domain, read by id and plan: the access index it asks keys Org by both casts, and the index plan read a cast's target as text with no byte bound, an UnrepresentableKey at generate, where each domain's base is fixed-width (physical/indexes/coverage.ts computedDatum; seed 0xa62b7dce, case 47; lane RED-C)",
					since: "2026-12-02"
				},
				{
					token: ReplayToken(
						"test/unit/world-model/step.test.ts#theWorldsModelsMigrationFoldersDraftsAFoldersFilesInTheOrderAndNumberGrizzlesGenerateDraftsThem:-:0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1dru.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.47u.bv"
					),
					reason:
						"alpha, which wrote nothing, writes Doc and Note in the next installation: Doc, mutable, is now updated in place, and its owner, a field no index reads, may change there, so its table gains storage of its own, ALTER TABLE ... SET (fillfactor = 49), which generate drafts in a Structure file of that statement alone (physical/ddl/fill.ts, since a6bd7d35), where the model knew no table storage and drafted Indexes and Publish only (seed 0x1dee948c, case 277); the model reads each installation's table storage off its compile now (compiled.ts tableStorageChanges; lane MIGRATE-PHASES)",
					since: "2026-12-10"
				},
				{
					token: ReplayToken(
						"test/unit/world-model/step.test.ts#theWorldsModelsMigrationFoldersDraftsAFoldersFilesInTheOrderAndNumberGrizzlesGenerateDraftsThem:-:0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.1.0.0.xr2.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.fzy.0.1"
					),
					reason:
						"a second folder whose next installation gives a table storage of its own, which generate drafts alone in a Structure file where the model drafted Indexes and Publish only (main's census at df73a773); passes since the model reads each installation's table storage off its compile (compiled.ts tableStorageChanges; lane MIGRATE-PHASES)",
					since: "2026-12-11"
				}
			],
			kills: [
				{
					file: "packages/engine/src/deploy/diff/diff.ts",
					original:
						'\t\t\t\tif (before === "anew") {\n\t\t\t\t\tthis.sql(this.storedNext(v.table) ? "structure.views" : storageSlot, o.ddl)\n',
					replacement: '\t\t\t\tif (before === "anew") {\n',
					why: "Table storage anew drafts nothing: generate drafts no Structure file for Doc's new fill, where the model reads the fill off the next installation's compile and drafts one (kept, seed 0x1dee948c); this property fails."
				},
				{
					file: "test/support/worlds/model/session/migrate.ts",
					original: "\t\trenamed.length > 0 ||\n",
					replacement: "",
					why: "An index kept under another name drafts no Setup file: the model drafts none for Note's index on no, which the next installation names otherwise for the author filtered beside it, where generate renames it in Setup (kept); this property fails."
				},
				{
					file: "packages/engine/src/sql/bind.ts",
					original: "\t\t\ttable === undefined || !isNonEmpty(restricted)\n",
					replacement: "\t\t\ttrue\n",
					why: "A world view reader's restriction reshapes the body: the read's split into seeks is judged from the access its restrictions give it, so a reader fixing alpha's Doc at its id splits nothing where the installation split two seeks, and the body mints 8 names where its installation minted 12, an internal compiler error at generate."
				},
				{
					file: "packages/engine/src/sql/bind.ts",
					original: `\t\t\tconst targets = delivered.map((c, at) => targetAs(col(written, c), \`c\${String(at + 1)}\`))\n`,
					replacement: "\t\t\tconst targets = delivered.map((c) => targetAs(col(written, c), c))\n",
					why: 'A range\'s seeks deliver the table\'s own column names, the level reading them as it read the table: the installation audit refuses the derived table\'s column list, `"id"`, `"plan"`, no generated c<n>.'
				},
				{
					file: "packages/engine/src/deploy/diff/diff.ts",
					original: "\t\t\t\t\tthis.regrantWorld(v)\n",
					replacement: "",
					why: "A world object Structure creates again is granted in Publish rather than right after it, so its role reads nothing of it between the two files and a migration recreating a role's query view drafts a Publish file; this property fails."
				},
				{
					file: "packages/engine/src/deploy/diff/diff.ts",
					original: "\t\t\t\tif (this.worldWithin(v)) {",
					replacement: "\t\t\t\tif (false) {",
					why: "A held role's world object is created again in Publish, where Structure dropped it, so a migration recreating a role's query view drafts a Publish file the model says it does not; this property fails."
				},
				{
					file: "packages/engine/src/deploy/diff/diff.ts",
					original:
						'\tif (samePrinted(was, now) || (was.kind === "storedTable" && now.kind === "storedTable")) {\n\t\treturn true\n\t}\n\tconst [before] = was.ddl',
					replacement:
						"\tif (sameRecord(was, now)) {\n\t\treturn true\n\t}\n\tconst [before] = was.ddl",
					why: "A world object whose compile states a proof of its rows that prints nothing reads as changed (diff.ts sameRead by the record): alpha's view of the documents no note names, printing the same statement once a key on Note's doc is added (step.fixtures.ts recordOnlyChange), is dropped and created again in a Structure file the folder lacks; this property fails."
				},
				{
					file: "packages/text/src/text.ts",
					original:
						"export const isAsciiDigit = (unit: number): boolean => unit >= 0x30 && unit <= 0x39",
					replacement:
						"export const isAsciiDigit = (unit: number): boolean => unit >= 0x30 && unit <= 58",
					why: "Operator mutant (bound) at packages/engine/src/sql/lexer.ts:103 in isDigit: `0x39` becomes `58`; the property fails (lane CATCH, grizzle 0baff5d6)."
				}
			]
		}
	)

/**
 * Grizzle's generate and the worlds model's borrow rules agree on an installation's writes: OutsideRole at a lookup the
 * model finds outside its role (model/session/writes.ts outsideLookups); else drafted exactly where the model holds
 * every read at a lock key (unborrowedSites), and refused BorrowRefused at exactly the reads it holds at none. What it
 * reaches.
 */
const borrowsAgree = (install: InstallSpec): Effect.Effect<BorrowFeature> =>
	Effect.gen(function* () {
		const outside = outsideLookups(install)
		const unheld = unborrowedSites(install)
		const refusal = yield* draftedRefusal(install)
		if (Arr.isReadonlyArrayNonEmpty(outside)) {
			assert.ok(
				Option.isSome(refusal) && refusedOutside(refusal.value, outside),
				`the model's writes look up ${Formatter.format(outside)} outside their roles, and grizzle's generate answers ${Formatter.format(refusal)}`
			)
			return "grizzle refuses a lookup outside its role"
		}
		if (!Arr.isReadonlyArrayNonEmpty(unheld)) {
			assert.ok(
				Option.isNone(refusal),
				`the model holds every read of the installation's writes, and grizzle refuses it: ${Formatter.format(refusal)}`
			)
			return "grizzle drafts it"
		}
		assert.ok(
			Option.isSome(refusal) && refusedBorrows(refusal.value, unheld),
			`the model holds ${Formatter.format(unheld)} at no lock key, and grizzle's generate answers ${Formatter.format(refusal)}`
		)
		return "grizzle refuses its borrows"
	})

/**
 * The worlds model's borrow rules refuse an installation's writes exactly where grizzle's generate refuses their borrows.
 *
 * Property: over an installation of a base the worlds suites draw over, as drawn, as one of the base's whole box of
 * installations, with an unborrowable write planted, or with a role added whose one write looks a relation up beside
 * its target (step.fixtures.ts borrowGen, lookouts), grizzle's generate refuses it OutsideRole where the model finds a
 * write's borrow statement looking up a relation its role does not hold whole (model/session/writes.ts outsideLookups),
 * at one of those lookups, by role and relation; else drafts its first version exactly where the model holds every
 * read its writes make at a lock key (unborrowedSites), and refuses it otherwise, BorrowRefused, naming the reads the
 * model holds at none, by role and relation, each missing the unit fields the model finds unheld, no more
 * (model/step.ts sameBorrowReads): the refusals a migration to it meets, which the model predicts
 * (model/session/migrate.ts migrateBranches `compile-refused` and `borrow-refused`), and the rule installGen leaves such
 * writes out by. Oracle: a second implementation, grizzle's borrow rules (analysis/isolation/borrows.ts memberBorrows)
 * as its generate refuses an installation by them.
 */
export const theWorldsModelsBorrowRulesRefuseAnInstallationsWritesExactlyWhereGrizzlesGenerateRefusesTheirBorrows =
	property.explore(borrowGen, {
		needs: {},
		situations: [
			"grizzle drafts it",
			"grizzle refuses its borrows",
			"grizzle refuses a lookup outside its role"
		] satisfies ReadonlyArray<Reached<BorrowFeature>>,
		check: (_, c: Case<BorrowFeature>) => (install) =>
			Effect.map(borrowsAgree(install), (feature) => c.note(feature)),
		oracle: {
			kind: "second-implementation",
			name: "grizzle's borrow rules, as its generate refuses an installation by them"
		},
		budget: { floor: 24, steered: 0 },
		kept: [
			{
				token: ReplayToken(
					"test/unit/world-model/step.test.ts#theWorldsModelsBorrowRulesRefuseAnInstallationsWritesExactlyWhereGrizzlesGenerateRefusesTheirBorrows:-:1.3.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.1.0.0.0.0.0.1.3.1.8.3l.0.0.0.0"
				),
				reason:
					"login web, role alpha, program alphaRead1 over the Rooms world view (full suite at bb9cdb3e, rotating seed 0xea86e5c5, case 179): the view's body bound again under a reader's restrictions minted 3 names, its installation 2, an internal compiler error, since 47f3ccec made a probe's decision read the reach of its bindings beside the reader's restriction of the read; a probe is now decided by the read's own conditions alone (sql/bind.ts tableEntry ownRange)",
				since: "2026-12-09"
			},
			{
				token: ReplayToken(
					"test/unit/world-model/step.test.ts#theWorldsModelsBorrowRulesRefuseAnInstallationsWritesExactlyWhereGrizzlesGenerateRefusesTheirBorrows:-:1.0.2.0.1.1.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.1.0.1.1.0.0.0.0.0.0.9r.2.0.0.0.0.0.0.0.1.0.0.0.0.0.0.0.0.1.1.0.1.0.0.10lg.0"
				),
				reason:
					"alpha writes View1, a query entry over the immutable Org beside no Doc of the organization, and a lookout writes Doc through a query entry beside Share (0d000e21, rotating seed 0x15eb0264, case 239): View1's one write, an insert, reads Doc in its precheck, which decides whether the insert runs, so grizzle borrows that read and refuses it, its doc unbound where it binds org, as the model does, beside the lookout's reads of Share at the row its insert's probe of Doc's key over org and words finds, which bind no doc",
				since: "2026-12-03"
			},
			{
				token: ReplayToken(
					"test/unit/world-model/step.test.ts#theWorldsModelsBorrowRulesRefuseAnInstallationsWritesExactlyWhereGrizzlesGenerateRefusesTheirBorrows:-:0.0.0.0.0.0.1.0.0.0.0.1.0.1.0.1.3.0.0.0.0.0.1.1.1.0.3.0.1.0.0.0.7hh.1.1.1y.1.0.0.0.0.1.4.0.0.0.78c"
				),
				reason:
					"alpha writes View0, a query entry over the open Doc at doc = a Tenant claim's org that negates Share at doc = its head's org, and holds Share whole, which no role writes, and Doc only through View0 (the installation of compile.test.ts's red, as drawn, before installGen leaves a write out): the read of Share is sealed whatever lock the call holds, no call changing Share's rows, so grizzle borrows none of it and looks nothing up to key it (analysis/isolation/borrows.ts proven) and drafts the installation, as the model does; grizzle borrowed Share's unit shared wherever a read bound its key, whoever wrote it, so at the row Doc's primary key finds it held that row's org by a lookup of Doc outside the role and refused the installation, OutsideRole, where the model judged no read of a relation no role writes and drafted it, so installGen kept the write and the compile property drew an insert through View0 that grizzle did not compile (lane G-BORROWS)",
				since: "2026-12-03"
			},
			{
				token: ReplayToken(
					"test/unit/world-model/step.test.ts#theWorldsModelsBorrowRulesRefuseAnInstallationsWritesExactlyWhereGrizzlesGenerateRefusesTheirBorrows:-:1.0.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.3.0.0.0.0.0.0.1.0.1.0.1.4.0.0.0.0.0.1.20.0.1.0.9"
				),
				reason:
					"alpha writes View0, a query entry over the immutable Visit, which sits in no unit, at seq 0 beside no Note of its number, and a lookout's insert into Visit plants a key over its seq (90a3af67, rotating seed 0x806401df, case 220): under that key Visit's INSERT probes it, through the entry, at its primary key and at seq, so it reads the entry's rule at the rows they meet, where alpha's read of Note binds no doc, and grizzle refuses it, BorrowRefused, where the model read an immutable target's rule at no row and drafted the installation",
				since: "2026-12-03"
			},
			{
				token: ReplayToken(
					"test/unit/world-model/step.test.ts#theWorldsModelsBorrowRulesRefuseAnInstallationsWritesExactlyWhereGrizzlesGenerateRefusesTheirBorrows:7.2:1.3.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.0.6"
				),
				reason:
					"a lookout inserts into the immutable Room, which sits in Event's unit over its id, through a query entry over every field of Room, under a key planted over its seats (6c693bc0, rotating seed 0x028ca7f1, case 14, FOUND's STEP-LOOKUP-ROLES): grizzle's insert leaves that key across units to PostgreSQL's unique check and looks Room up nowhere, as no write's borrow looks its target up at a key its probe binds (analysis/isolation/borrows.ts memberBorrows looksUpWritten, 7ce38a1d), so it drafts the installation, where the model looked Room up at its seats to arbitrate the key and refused the lookout's insert, OutsideRole (lane G-BORROWS)",
				since: "2026-12-05"
			},
			{
				token: ReplayToken(
					"test/unit/world-model/step.test.ts#theWorldsModelsBorrowRulesRefuseAnInstallationsWritesExactlyWhereGrizzlesGenerateRefusesTheirBorrows:-:0.0.0.1.0.0.0.0.0.1.1.0.1.0.0.0.0.0.1.0.0.3.0.0.0.1.0.3.1.0.0.0.1.0.6.1.0.0.0.0.2.1.0.0.0.1"
				),
				reason:
					"alpha writes View0, a query entry joining the immutable Org at v_id to Share at doc v_id and user w_user, beside a second Share at doc v_id and a Session claim (a8281c04, rotating seed 0xe92ff972, case 245): View0's exact delete of Share reads Share under its row policy, a filter function of the row's doc (write/entry/render.ts renderFilter) that holds Org to its argument by an existence test of a VALUES row of it and reads the second Share at Org's id; the facts read no existence test, so the function's read of Org bound no key and its read of Share, bound to Org's id alone, bound none, and grizzle refused the delete, BorrowRefused (its fields doc unbound), where the model holds each read at the deleted row's doc and drafts the installation; an existence test now holds a column outside it that it equates with a column of its rows what the row it finds holds there (program/isolation/extract.ts foundStated), so Org's read is bound to the argument, the deleted row's doc (lane G-LAWS, STEP-BORROW-SHARE)",
				since: "2026-12-05"
			},
			{
				token: ReplayToken(
					"test/unit/world-model/step.test.ts#theWorldsModelsBorrowRulesRefuseAnInstallationsWritesExactlyWhereGrizzlesGenerateRefusesTheirBorrows:-:0.3.0.4.1.3.3.0.0.0.3.1.3.0.3.1.3.0.3.3.0.3.2.0.0.0.0.3.0.2.0.2.18r1.0.bp1.13gh.3.0.1.61.0.a.1.0.2.1.3.5.4.1x.1.c.0.2.4.0.0.0.1.2.1.4.1.3.3n.0.2.0.8.1.5.1.1.12aq.14m0.2.0.8.3f.0.b.0.8.0.1.0.1.2.6.f.a.0.1.0.2.5.1.a.146d.6"
				),
				reason:
					"gamma writes Label through View1, a query entry over Adjoins at next and room, Label at next, and Label at room (rotating seed 0xff26c8dc, latent over 80 commits, lane W-MODEL): every write of Adjoins borrows Room's unit at its next, Adjoins's group, so grizzle's borrow statement looks Adjoins up at the next the insert gives, held, the set of rows there, to key the read of Label at their room, a lookup of every row gamma, holding Adjoins only through query entries, cannot make, and refuses it, OutsideRole (analysis/isolation/borrows.ts keyShape over writtenPlaces, core/certificate.ts KeySite held), where the model looked a read's rows up at its unit's key alone, held the read of Label at room nowhere and expected BorrowRefused; the model's lookups now seek every key a relation's writes lock, its unit's and each group some write's read of its rows is held at alone, judged at no group first as grizzle compiles its members (model/session/writes.ts lockedKeys, writeBorrows)",
				since: "2026-12-09"
			}
		],
		kills: [
			{
				file: "test/support/worlds/model/session/writes.ts",
				original:
					"\t...Arr.fromNullishOr(unitKeyOf(base, relation)),\n\t...(writers.grouped.get(relation.name) ?? [])\n",
				replacement: "\t...Arr.fromNullishOr(unitKeyOf(base, relation))\n",
				why: "A lookup of another read's rows held at its unit's key alone, never at a group some write's read of them is held at, whose lock every write of its rows borrows: the model holds gamma's read of Label at room nowhere and expects BorrowRefused, where grizzle looks Adjoins up at its group next and refuses it, OutsideRole (kept); this property fails."
			},
			{
				file: "packages/engine/src/sql/bind.ts",
				original:
					'\t\t\t(ownRange !== undefined || reachOf(table, columnsOf(owned)) !== "few") &&\n',
				replacement:
					'\t\t\t(ownRange !== undefined || reachOf(table, columnsOf(bindings)) !== "few") &&\n',
				why: "A probe decided beside a world view reader's restrictions: the Rooms view's body, bound again under alphaRead1's restriction, makes a probe its installation did not, a third name its installation never minted."
			},
			{
				file: "test/support/worlds/model/session/writes.ts",
				original: "\t\tat(Rec.keys(supplier.fields), false),\n",
				replacement:
					'\t\t...(target.mutability === "mutable" ? [at(Rec.keys(supplier.fields), false)] : []),\n',
				why: "An immutable target's insert reads its entry's rule at no row it writes, as though its precheck decided nothing: the model holds alpha's read of Doc beside an insert into View1 over the immutable Org, where grizzle borrows the precheck's read and refuses it, BorrowRefused (kept); this property fails."
			},
			{
				file: "test/support/worlds/model/session/writes.ts",
				original:
					"\t\t...Arr.flatMap(lawKeys(base, target.name), (key) => [\n\t\t\tat(target.key, held(target.key)),\n\t\t\tat(key, held(key))\n\t\t])\n",
				replacement: "",
				why: "An insert under a law's key reads its entry's rule at no row its probe of that key meets, as though the probe were the precheck's, which reads nothing: the model holds the lookout's reads of Share beside its write of Doc, where grizzle's insert probes Doc at its key over org and words through the entry and refuses them, BorrowRefused (kept); this property fails."
			},
			{
				file: "test/support/worlds/model/session/writes.ts",
				original: "\t\t\tat(key, held(key))\n",
				replacement: "\t\t\tat(key, true)\n",
				why: "A row a write finds by a key law that leaves out its target's unit's key holds its other fields, as though the found row were under the call's lock: the model holds the lookout's reads of Share at the row Doc's key over org and words finds, where grizzle refuses them, BorrowRefused (kept); this property fails."
			},
			{
				file: "test/support/worlds/model/session/writes.ts",
				original: "\t\t\tconst lookups = new Set(Arr.flatMap(judged, (j) => j.lookups))\n",
				replacement:
					'\t\t\tconst lookups = new Set([\n\t\t\t\t...(target.mutability === "immutable" &&\n\t\t\t\tArr.some(lawKeys(base, target.name), (key) => !covers(key, unitKeyOf(base, target) ?? key))\n\t\t\t\t\t? [target.name]\n\t\t\t\t\t: []),\n\t\t\t\t...Arr.flatMap(judged, (j) => j.lookups)\n\t\t\t])\n',
				why: "An immutable target's insert under a law's key that leaves out its declared unit's key looks the target up at that key to arbitrate it, as grizzle did before 7ce38a1d: the model refuses the lookout's insert into Room under a key over its seats, OutsideRole, where grizzle drafts it (kept); this property fails."
			},
			{
				file: "test/support/worlds/model/session/writes.ts",
				original: '\treturn entry?.kind === "whole" && entry.relation === relation\n',
				replacement: "\treturn true\n",
				why: "Every role holds every relation whole, so no borrow statement looks one up outside its role: the model drafts, or refuses by its borrows, a write grizzle refuses, OutsideRole; this property fails."
			},
			{
				file: "test/support/worlds/model/session/writes.ts",
				original: "\t\t\t\tif (relation === undefined || !written.has(relation.name)) {\n",
				replacement: "\t\t\t\tif (relation === undefined) {\n",
				why: "A read of a relation no role writes is a site, held at a lock key as any other, as grizzle held it before it sealed such a read whatever lock the call holds: the model holds alpha's read of Share by a lookup of Doc outside the role and refuses the installation, OutsideRole, where grizzle drafts it (kept); this property fails."
			}
		]
	})

/**
 * Grizzle's generate and the worlds model's borrow rules agree on a write's read whatever its polarity.
 *
 * Property: over the polarity box (step.fixtures.ts polarityCases), alpha's write through View, a query entry over Doc or
 * Share beside Org matched or negated at a variable of the target, Doc's org or a claim, under each key law of its
 * target's, grizzle's generate refuses and drafts exactly as the model's borrow rules do (borrowsAgree). The model
 * reads no polarity (model/session/writes.ts ownKey): a read of a relation some role writes is held at a lock key the
 * call holds, inside a unit by its lock and outside every one, matched as an immutable fact the gate judges and
 * negated by its rows lock, which every served insert of its rows borrows at the group; and one at no lock key is
 * refused, matched or negated. The insert's probe of a key law reads Org negated, in its NOT EXISTS at the row its
 * primary key finds, at a bound key, and at the row the law's key finds at an unbound one (insert/unique.ts
 * buildProbe), so the box reads a negated read held and refused. Oracle: a second implementation, grizzle's borrow
 * rules (analysis/isolation/borrows.ts memberBorrows) as its generate refuses an installation by them.
 */
export const theWorldsModelsBorrowRulesAgreeWithGrizzlesOnAReadWhateverItsPolarity =
	property.exhaust(finite(polarityGen), {
		box: "the polarity box: alpha's View over Doc or Share beside Org matched or negated at v_doc, v_org or the Tenant claim's org, under each key law of its target's or none (30 installations)",
		needs: {},
		situations: [
			"a matched read of Org where grizzle drafts it",
			"a matched read of Org where grizzle refuses its borrows",
			"a matched read of Org where grizzle refuses a lookup outside its role",
			"a negated read of Org where grizzle drafts it",
			"a negated read of Org where grizzle refuses its borrows",
			"a negated read of Org where grizzle refuses a lookup outside its role"
		] satisfies ReadonlyArray<Reached<PolarityFeature>>,
		check: (_, c: Case<PolarityFeature>) => (drawn) =>
			Effect.map(borrowsAgree(drawn.install), (verdict) =>
				c.note(`a ${drawn.polarity} read of Org where ${verdict}`)
			),
		oracle: {
			kind: "second-implementation",
			name: "grizzle's borrow rules, as its generate refuses an installation by them"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/analysis/isolation/borrows.ts",
				original: "\t\tconst owner = family ?? grouped()\n",
				replacement: "\t\tconst owner = family\n",
				why: "A negated read outside every unit takes no rows lock: grizzle refuses alpha's View over Share beside no Org at its document, which the model holds by Org's rows lock at its whole key; this property fails."
			},
			{
				file: "test/support/worlds/model/session/writes.ts",
				original:
					'\t\t...(target.mutability === "mutable" ? [at(target.key, held(target.key))] : []),\n',
				replacement: '\t\t...(target.mutability === "mutable" ? [at(target.key, false)] : []),\n',
				why: "The row a put finds by its target's primary key holds no field it was not given, as though no lookup of the target found it: the model refuses alpha's View over Doc beside Org at Doc's org its borrows, where grizzle's borrow statement looks Doc up outside alpha, OutsideRole; this property fails."
			}
		]
	})

/**
 * The worlds model's borrow rules judge every seal shape as grizzle's generate does.
 *
 * Property: over each installation of the rooms base whose lookout writes beside a read of an immutable relation the
 * spec's read clause decides by a seal, a point or a lookup, under that read's key law or not (step.fixtures.ts
 * sealShapeGen), the model's verdict on its writes is grizzle's, as the borrows property judges it (borrowsAgree):
 * OutsideRole at the relation it looks up outside the role, drafted, or BorrowRefused at the reads it holds at no key.
 * The box is the 32 shapes, each part of which the model once judged apart from grizzle (a read held by a lookup at a
 * learned key, matched or negated, and a containment's seal of a point), or which names an immutable read's unit
 * fields unheld (a Room at seats alone), or which grizzle once refused where the model sealed it (a Room read after
 * the Adjoins that carries it, whose id the Adjoins row binds in either order). Oracle: a second implementation,
 * grizzle's borrow rules as its generate refuses an installation by them.
 */
export const theWorldsModelsBorrowRulesJudgeEverySealShapeAsGrizzlesGenerateDoes = property.exhaust(
	finite(sealShapeGen),
	{
		box: "the 32 seal shapes: a lookout's put of Booking or insert of Label beside each of eight reads of the rooms base's immutable relations, under the read's key law or not (step.fixtures.ts sealShapeGen)",
		needs: {},
		situations: [
			"grizzle drafts it",
			"grizzle refuses its borrows",
			"grizzle refuses a lookup outside its role"
		] satisfies ReadonlyArray<Reached<BorrowFeature>>,
		check: (_, c: Case<BorrowFeature>) => (install) =>
			Effect.map(borrowsAgree(install), (feature) => c.note(feature)),
		oracle: {
			kind: "second-implementation",
			name: "grizzle's borrow rules, as its generate refuses an installation by them"
		},
		kept: [],
		kills: [
			{
				file: "test/support/worlds/model/session/writes.ts",
				original:
					"\t\tcontainedAt(base, supply, target, o, relation, row.held) &&\n\t\t!pointAt(base, supply, writers, row.at, o, relation)\n",
				replacement: "\t\tcontainedAt(base, supply, target, o, relation, row.held)\n",
				why: "A read a containment fixes is sealed though it is a point, an immutable fact grizzle asks of it first: the model seals the Room an Adjoins at a literal next carries, under a key over next, and the Room at a literal seats under a key over seats, where grizzle holds each at a key by a lookup outside the lookout's role and refuses it, OutsideRole; this property fails."
			},
			{
				file: "test/support/worlds/model/session/writes.ts",
				original:
					'\t...Arr.map(learnedKeys(base, writers, relation), (fields): HoldWay => ({\n\t\tkind: "key",\n\t\tfields,\n\t\tthrough: new Set([relation.name])\n\t})),\n',
				replacement: "",
				why: "A read is held only at its own key or a group, never by a lookup of its own relation at a key that finds its one row: the model holds no read of Talk at a Session claim's by, matched or negated, under a key over by, and refuses it, BorrowRefused, where grizzle looks Talk up there outside the lookout's role, OutsideRole; this property fails."
			},
			{
				file: "test/support/worlds/model/session/writes.ts",
				original: "\treturn declared ? relation.key.slice(0, 1) : undefined\n",
				replacement:
					'\treturn declared && relation.mutability === "mutable" ? relation.key.slice(0, 1) : undefined\n',
				why: "An immutable relation whose primary key leads with an open relation's field sits in no declared unit, each row in a unit of its own: the model refuses a Room read at a literal seats alone, under no key, naming none of its fields unheld, where grizzle's BorrowRefused names its id, the key of Event's unit the Room sits in; this property fails."
			}
		]
	}
)
