/**
 * The work of the logical analysis's closures, counted, each property's own documentation beside its search:
 *
 * - A closure's order and visits (logical/closure.ts closure): a round fires each row as passes over the node's
 *   dependencies in table order would, each column by the passes' row and in their order, and visits a row only once it
 *   can add a column, so a closure that names nothing visits each dependency at most once and tests each whether to
 *   visit it once and again for each determinant reached. Oracle: the passes, run as a second implementation, and
 *   those counts.
 * - A naming closure (logical/closure.ts closure): it names, reaches and fires as the passes' round of namings and then
 *   of every row would, a row asked again once a value it copies is named. Oracle: the passes.
 * - Closures over one table (logical/closure.ts Rows buffers): each runs in the table's one set of buffers and sets back
 *   the rows it touched, so every closure of a sequence over one table, named or not, answers as one over a table of
 *   its own. Oracle: the passes, each on a table of its own.
 * - A closure's visit of a spent row (logical/closure.ts Row targets): decided by its targets' set in a few words, so
 *   over n closed rows of n − 1 targets the target reads grow as n, never n². Oracle: that growth bound.
 * - A closure through an evidence stage (logical/closure.ts rowsThrough): it reads the rows of its stage and of the less
 *   demanding ones alone, as passes over the table of those rows would. Oracle: the passes, over that table.
 * - The factor search's judging closures (logical/closure.ts irredundant, factorClosures): each stops as soon as it
 *   holds the targets it judges, so over m redundant dependencies beside m of no determinant its firings grow as m,
 *   never m². Oracle: that growth bound, and the factors each a_i and b_i alone.
 * - A node's steps' sources (logical/props.ts readingIndex, stepSource) and a source column's class (regionProps):
 *   read off its reading indexed once and the source's classes, so over a projection of 3m outputs and a region of 2m
 *   bindings, each with a live step of m targets or more, the analysis's calls are affine in m. Oracle: that growth,
 *   and each node's step live.
 * - A compile's later analysis of a shared sub-DAG (logical/annotate.ts SharedAnalyses): an analysis reading a sub-DAG
 *   an earlier analysis of the compile recorded annotates and walks none of its nodes, so over a shared chain of n
 *   nodes the later query's analysis makes the same calls at every n. Oracle: that count, constant in n.
 * - A DAG reaching a recorded node inside its record both through the record's root and as a root of its own
 *   (logical/annotate.ts SharedAnalyses readers): its readers are counted once, so an attachment there whose child it
 *   alone reads revises the child as an analysis of the DAG alone does, in every order of three DAGs. Oracle: that
 *   analysis.
 * - What an analysis holds (logical/annotate.ts Annotator, logical/props.ts PropsView): over a chain of n projections
 *   under an attachment, an analysis whose caller keeps its root's properties holds, once made, the properties of that
 *   one node and of no other: a node's properties hold its inputs' views, never their properties, its functions read
 *   its own rows alone, and the analysis drops each node's properties once its readers are built. Oracle: the
 *   specification, the functions alive with the analysis held, which its held properties' key functions count, as
 *   many at either length.
 * - A node's sets of attributes told apart (logical/attributes.ts BitsSet, logical/props.ts determinantsOf): by a trie
 *   of their words, so adding n sets reads each set's words once an add, never comparing it with every set held.
 *   Oracle: that growth bound.
 * - A key search's tests (logical/closure.ts minimalKeys): each candidate is tested against the keys found by their
 *   set-trie, so over n columns each alone a key the tests grow as the n² candidates do, never as n³. Oracle: that
 *   growth bound.
 * - Interning (logical/props.ts finish, logical/attributes.ts attributesOver, logical/closure.ts rowsOf): each node's
 *   attributes, and its dependencies over them, are interned once, where its properties are built, however many
 *   closures its own properties and its parents' read off them. Oracle: the specification, one interning a node.
 * - A relation's reading (logical/props.ts leafProps, analysis/physical/rules.ts leafProps): a Base's and a Delta's
 *   logical properties are their relation's reading's, built once for every query of the schema that reads the relation
 *   so, and their physical properties under one catalog likewise, where every Base and every Delta of each query built
 *   both again. Oracle: the specification, one build a reading however many queries read it.
 * - A node's table (logical/props.ts liveTable): its heading, the hidden attributes its steps read, and one hidden
 *   attribute no step reads for each set of its steps reaching one, so over a chain of n projections each dropping the
 *   column the one below computed the root's attributes are as many at every n and the analysis's calls are affine in
 *   n. Oracle: that count, constant in n, and that growth.
 * - A product's key (logical/props.ts productKey, factorTargets): its factors' key searches read each dependency's
 *   targets once together, each told its factor by the factor holding it, so over k relations of two keys each in one
 *   region the analysis's calls are affine in k. Oracle: that growth, and the region's one proof of k factors.
 * - A closure's rows read (logical/closure.ts Closing reach, Rows free, Closure steps): each round tests the rows of no
 *   determinant and the rows the closure touched, never every row of its table, and keeps each position's row beside
 *   the sequence, so over the same k relations the closures' tests and visits of rows are affine in k. Oracle: that
 *   growth, and the region's one proof of k factors.
 *
 * The counts are work, never time: V8's precise coverage counts each function's calls (kernel/calls.ts callCounts), so
 * neither guard depends on the machine.
 *
 * Features: a closure that adds nothing, one of three passes or more, and a dependency that never fires; a row asked
 * again once a value is named, a value named and a column reached by a row that names nothing; a search from n = 4 and
 * from n = 6; a factor search from m = 4 and from m = 6; one relation and several joined; one query of a reading and several;
 * sets from n = 16 and from n = 18; a shared chain from n = 4 and from n = 6; a child of one column kept beside its correlated one and of two; chains of
 * 40 and 60 analyzed and held, and of 60 and 90; chains of dropped computations from n = 20 and from n = 30; products
 * from k = 8 and from k = 12.
 */

import { indices } from "@bjornpagen/grizzle-text/base/array"
import { assert, defined } from "@bjornpagen/testing/assert"
import { callCounting } from "@bjornpagen/testing/calls"
import type { Reached } from "@bjornpagen/testing/features"
import { finite, int } from "@bjornpagen/testing/gen"
import { assertThat, setOf } from "@bjornpagen/testing/matcher"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Number as Num, String as Str } from "effect"
import { analyzePhysical, type PhysicalEnv, unplaced } from "#compiler/analysis/physical/analyze.ts"
import { statedFieldName } from "#compiler/core/field-name.ts"
import { topoOrder } from "#compiler/ir/dag.ts"
import type { ValidDag } from "#compiler/ir/rel.ts"
import {
	analyzeLogical,
	checkerEvidence,
	everyNode,
	keptNodes,
	SharedAnalyses
} from "#compiler/logical/annotate.ts"
import {
	attributesOver,
	type Bits,
	BitsSet,
	bitsAt,
	bitsOf,
	isEmpty,
	namesOf
} from "#compiler/logical/attributes.ts"
import {
	closure,
	FactorScratch,
	independentFactors,
	rowsOver,
	rowsThrough,
	minimalKeys,
	namesNothing,
	rowsOf
} from "#compiler/logical/closure.ts"
import { fixedColumns } from "#compiler/logical/props.ts"
import { succeeded } from "#test/support/assert.ts"
import { affine, incrementsAtMostDouble, incrementsDoNotGrow } from "#test/support/growth.ts"
import { callCounts, everyCallCount as callCountsIn } from "#test/support/kernel/calls.ts"
import {
	type ClosureFeature,
	closedMask,
	closedTable,
	closureSpace,
	columnsIn,
	columnsOf,
	type CyclePoint,
	type DepthPoint,
	droppedComputations,
	factorSites,
	type FactorPoint,
	indexedReading,
	dependenciesOf,
	type InterningFeature,
	interning,
	keySearchSites,
	namingOf,
	type NamingFeature,
	namingSpace,
	passClosure,
	type ReadingFeature,
	type ReadingPoint,
	readingQuery,
	readings,
	type SharedFeature,
	sharedSpace,
	type StagedFeature,
	stagedSpace,
	targetSites,
	redundantTable,
	insideRecord,
	type SharedPoint,
	scratchSites,
	type ScratchPoint,
	setSites,
	type SetsPoint,
	annotatedVersion,
	taskReading,
	twoWordSets,
	sizeOfMask,
	visitSites
} from "#test/unit/analysis/logical/closure-cost.fixtures.ts"
import {
	closureCost,
	heldByChains
} from "#test/unit/analysis/logical/closure-cost.isolate.fixtures.ts"
import { productOf } from "#test/unit/analysis/logical/join-cost.fixtures.ts"
import type { Table } from "#test/unit/analysis/logical/keys.fixtures.ts"
import { sharedChain } from "#test/unit/analysis/logical/shared-chain.fixtures.ts"

/**
 * A closure fires each row as passes over the table in table order would, and visits each at most once: each column by
 * the passes' row, in the passes' order, a row visited once its determinants are reached, never in a pass that cannot
 * fire it.
 *
 * Its space is aimed (closureSpace): a steered case whose turn aims at a pending situation is drawn at it, so the
 * steered phase reaches every situation the floor left in at most as many cases as there are situations.
 *
 * @limitKind derived
 * @derivation floor 75, a quarter of 300, the rotating count the property states, unchanged
 */
export const aClosureFiresEachRowAsPassesInTableOrderWouldVisitingEachAtMostOnce = property.explore(
	closureSpace,
	{
		needs: { calls: callCounting },
		budget: { floor: 75 },
		check:
			(_, c: Case<ClosureFeature>) =>
			({ table, start }) =>
				Effect.gen(function* () {
					const attributes = attributesOver(columnsOf(table), [])
					const rows = rowsOf(attributes, dependenciesOf(table))
					const [reached, counts] = yield* callCounts(
						Effect.sync(() =>
							closure(rows, bitsOf(attributes, columnsIn(table, start)), namesNothing)
						),
						visitSites
					)
					const passes = passClosure(table, start, undefined)
					assert.deepEqual<ReadonlyArray<number>>(
						reached.sequence,
						passes.sequence,
						"the columns, in the passes' order"
					)
					assert.deepEqual<ReadonlyArray<number>>(
						reached.steps,
						passes.steps,
						"each column by the passes' row"
					)
					assert.deepEqual(reached.fired, passes.fired, "the rows that fired, in the passes' order")
					const dependencies = table.dependencies.length
					const determinants = Arr.reduce(table.dependencies, 0, (n, d) => n + sizeOfMask(d.from))
					assert.ok(
						counts.step <= dependencies,
						`${counts.step} visits of ${dependencies} dependencies`
					)
					assert.ok(
						counts.visits <= dependencies + determinants,
						`${counts.visits} tests of ${dependencies} dependencies of ${determinants} determinants`
					)
					const known = closedMask(table, start)
					if ((known & ~start) === 0) {
						c.note("a closure that adds nothing")
					}
					if (Arr.some(passes.passes, (n) => n >= 3)) {
						c.note("a closure of three passes or more")
					}
					if (Arr.some(table.dependencies, (d) => (d.from & ~known) !== 0)) {
						c.note("a dependency that never fires")
					}
				}),
		oracle: {
			kind: "second-implementation",
			name: "passes over the dependencies in table order until one adds nothing, and one visit a row, one test a row and a determinant"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/logical/closure.ts",
				original:
					'\t\tfor (let i = due.next(); i !== undefined; i = due.next()) {\n\t\t\tthis.step(defined(table[i], "a due row is its closure\'s"), i, admission)\n\t\t}\n',
				replacement:
					'\t\tfor (let changed = true; changed; ) {\n\t\t\tchanged = false\n\t\t\tfor (let i = 0; i < table.length; i++) {\n\t\t\t\tif (this.visits(i, admission)) {\n\t\t\t\t\tthis.step(defined(table[i], "a due row is its closure\'s"), i, admission)\n\t\t\t\t\tchanged = true\n\t\t\t\t}\n\t\t\t}\n\t\t}\n',
				why: "A round passes over every row until a pass adds nothing, testing each in each pass (logical/closure.ts closure); the visits property fails."
			},
			{
				file: "packages/engine/src/logical/closure.ts",
				original: "\t\tconst into = i > this.#at ? this.#now : this.#later",
				replacement: "\t\tconst into = this.#now",
				why: "A row due before the passes' row is visited in this pass, out of the passes' order (logical/closure.ts PassQueue); the order property fails."
			}
		]
	}
)

/**
 * A closure that names values names and fires as passes in table order would: each row asked at its turn once its
 * determinants are reached, and asked again once a value is named, so every value, each column's row and the order are
 * the passes'.
 *
 * Its space is aimed (namingSpace): a steered case whose turn aims at a pending situation is drawn at it, so the
 * steered phase reaches every situation the floor left in at most as many cases as there are situations.
 *
 * @limitKind derived
 * @derivation floor 75, a quarter of 300, the rotating count the property states, unchanged
 */
export const aNamingClosureNamesAndFiresAsPassesInTableOrderWould = property.explore(namingSpace, {
	needs: {},
	budget: { floor: 75 },
	check:
		(_, c: Case<NamingFeature>) =>
		({ table, start, sources }) =>
			Effect.sync(() => {
				const attributes = attributesOver(columnsOf(table), [])
				const rows = rowsOf(attributes, dependenciesOf(table))
				const reached = closure(
					rows,
					bitsOf(attributes, columnsIn(table, start)),
					namingOf(rows, sources)
				)
				const passes = passClosure(table, start, sources)
				assert.deepEqual<ReadonlyArray<number>>(
					reached.sequence,
					passes.sequence,
					"the columns, in the passes' order"
				)
				assert.deepEqual<ReadonlyArray<number>>(
					reached.steps,
					passes.steps,
					"each column by the passes' row"
				)
				assert.deepEqual(reached.fired, passes.fired, "the rows that fired, in the passes' order")
				assertThat([...reached.named], setOf([...passes.named]), "every value the passes name")
				if (passes.askedAgain) {
					c.note("a row asked again once a value is named")
				}
				if (passes.named.size > 0) {
					c.note("a value named")
				}
				if (Arr.some(passes.sequence, (p) => !passes.named.has(p) && (start & (1 << p)) === 0)) {
					c.note("a column reached by a row that names nothing")
				}
			}),
	oracle: {
		kind: "second-implementation",
		name: "a round of namings and a round of every row, each passing over the dependencies in table order until a pass adds nothing"
	},
	kept: [],
	kills: [
		{
			file: "packages/engine/src/logical/closure.ts",
			original: "\t\t\t\t\tmarks[j] = (marks[j] ?? 0) & ~askedMark",
			replacement: "\t\t\t\t\tmarks[j] = marks[j] ?? 0",
			why: "A row asked before a value it copies was named is never asked again (logical/closure.ts closure); the naming property fails."
		}
	]
})

/**
 * Every closure over one table answers as a closure of a table of its own: the table keeps one set of buffers for its
 * closures (logical/closure.ts Rows buffers), each closure setting back the rows it touched when it ends, so over a
 * table closed from several starts in turn, each with its naming or with none, every closure's columns, rows, order and
 * values are the passes'.
 *
 * Its space is aimed (sharedSpace): a steered case whose turn aims at a pending situation is drawn at it, so the
 * steered phase reaches every situation the floor left in at most as many cases as there are situations.
 *
 * @limitKind derived
 * @derivation floor 75, a quarter of 300, the rotating count the property states, unchanged
 */
export const everyClosureOverOneTableAnswersAsAClosureOfATableOfItsOwn = property.explore(
	sharedSpace,
	{
		needs: {},
		budget: { floor: 75 },
		check:
			(_, c: Case<SharedFeature>) =>
			({ table, sources, starts }) =>
				Effect.sync(() => {
					const attributes = attributesOver(columnsOf(table), [])
					const rows = rowsOf(attributes, dependenciesOf(table))
					const naming = namingOf(rows, sources)
					const every = 2 ** table.width - 1
					let before:
						| {
								readonly named: boolean
								readonly known: number
								readonly fired: ReadonlyArray<number>
						  }
						| undefined
					for (const [i, { start, named }] of starts.entries()) {
						const reached = closure(
							rows,
							bitsOf(attributes, columnsIn(table, start)),
							named ? naming : namesNothing
						)
						const passes = passClosure(table, start, named ? sources : undefined)
						const at = `closure ${i} over the table, from ${start}${named ? ", named" : ""}`
						assert.deepEqual<ReadonlyArray<number>>(
							reached.sequence,
							passes.sequence,
							`${at}: the columns`
						)
						assert.deepEqual<ReadonlyArray<number>>(
							reached.steps,
							passes.steps,
							`${at}: each column's row`
						)
						assert.deepEqual(reached.fired, passes.fired, `${at}: the rows that fired`)
						assertThat([...reached.named], setOf([...passes.named]), `${at}: the values named`)
						if (before !== undefined) {
							if (named && !before.named) {
								c.note("a named closure after an unnamed one")
							}
							if (before.known === every) {
								c.note("a closure after one that reached every column")
							}
							if (Arr.some(reached.fired, (r) => before?.fired.includes(r) === true)) {
								c.note("a closure that fires a row the one before it spent")
							}
						}
						before = { named, known: closedMask(table, start), fired: reached.fired }
					}
				}),
		oracle: {
			kind: "second-implementation",
			name: "passes over the dependencies in table order, each closure on a table of its own"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/logical/closure.ts",
				original: "\t\t\tthis.#missing[i] = determinants[i] ?? 0\n",
				replacement: "",
				why: "A closure leaves its table's counts as it ran them down (logical/closure.ts Closing release): the next closure over the table fires a row before its determinants are reached; the shared-table property fails."
			},
			{
				file: "packages/engine/src/logical/closure.ts",
				original: "\t\t\tthis.#marks[i] = 0\n",
				replacement: "",
				why: "A closure leaves its table's marks (logical/closure.ts Closing release): the next closure over the table never visits a row the last one spent; the shared-table property fails."
			}
		]
	}
)

/**
 * A closure through an evidence stage reads the rows holding through it alone (logical/closure.ts rowsThrough): over a
 * drawn table whose every row holds through one of three stages, a closure of the table through a stage reaches,
 * fires and orders as the passes over the table of those rows alone, the rows of its stage or of a less demanding one,
 * would, so a row of a more demanding stage never fires.
 *
 * Its space is aimed (stagedSpace): a steered case whose turn aims at a pending situation is drawn at it, so the
 * steered phase reaches every situation the floor left in at most as many cases as there are situations.
 *
 * @limitKind derived
 * @derivation floor 75, a quarter of 300, the rotating count the property states, unchanged
 */
export const aClosureThroughAStageReadsTheRowsHoldingThroughItAlone = property.explore(
	stagedSpace,
	{
		needs: {},
		budget: { floor: 75 },
		check:
			(_, c: Case<StagedFeature>) =>
			({ table, start, stages, through }) =>
				Effect.sync(() => {
					const attributes = attributesOver(columnsOf(table), [])
					const plain = dependenciesOf(table)
					const rows = rowsOver(
						attributes,
						Arr.map(plain, (dependency, i) => ({
							dependency,
							from: bitsOf(attributes, dependency.from),
							to: Arr.map(dependency.to, (n) => defined(attributes.at.get(n), n)),
							stage: stages[i] ?? 0
						}))
					)
					const admitted = Arr.filter(
						indices(table.dependencies.length),
						(i) => (stages[i] ?? 0) <= through
					)
					const reference: Table = {
						width: table.width,
						dependencies: Arr.map(admitted, (i) =>
							defined(table.dependencies[i], "an admitted row")
						)
					}
					const reached = closure(
						rowsThrough(rows, through),
						bitsOf(attributes, columnsIn(table, start)),
						namesNothing
					)
					const passes = passClosure(reference, start, undefined)
					assert.deepEqual<ReadonlyArray<number>>(
						reached.sequence,
						passes.sequence,
						"the columns, in order"
					)
					assert.deepEqual<ReadonlyArray<number>>(
						reached.steps,
						passes.steps,
						"each column by its row of the stage's table"
					)
					assert.deepEqual(reached.fired, passes.fired, "the rows that fired, in the passes' order")
					const whole = passClosure(table, start, undefined)
					if (Arr.some(whole.fired, (i) => (stages[i] ?? 0) > through)) {
						c.note("a row a stage does not admit that the whole table fires")
					}
					if (admitted.length === table.dependencies.length) {
						c.note("a stage admitting every row")
					}
					if (Arr.some(passes.fired, (i) => (stages[admitted[i] ?? -1] ?? -1) === through)) {
						c.note("a row of the stage itself that fires")
					}
				}),
		oracle: {
			kind: "second-implementation",
			name: "passes over the dependencies the stage admits, in table order, the others removed"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/logical/closure.ts",
				original: "\t\t\t\t\t\trows.filter((row) => row.stage <= stage)\n",
				replacement: "\t\t\t\t\t\trows.filter((row) => row.stage <= stage + 1)\n",
				why: "A stage admits the rows of the stage more demanding than it (logical/closure.ts rowsThrough): a closure through it fires a row it does not hold through; the stages property fails."
			},
			{
				file: "packages/engine/src/logical/closure.ts",
				original: "\tstage >= rows.highest\n",
				replacement: "\tstage >= 0\n",
				why: "Every stage is the whole table (logical/closure.ts rowsThrough): a closure through the least demanding stage fires every row; the stages property fails."
			}
		]
	}
)

/**
 * A closure's visit decides in a few words that a row has no target left to reach: each row holds its targets as a set
 * (logical/closure.ts Row targets), so over n closed rows of n − 1 targets each, every column alone determining every
 * other, the closure from one column reads each target it adds and none of a row it visits spent, and its reads grow
 * no faster than n, where reading every target of every visited row grew as n².
 */
export const aClosureVisitDecidesARowWithNothingLeftToReachInAFewWordsReadsLinearInTheTable =
	property.exhaust(finite(int(2, 3)), {
		needs: { calls: callCounting },
		situations: ["from n = 4", "from n = 6"] satisfies ReadonlyArray<Reached<CyclePoint>>,
		check: (_, c: Case<CyclePoint>) => (half) =>
			Effect.gen(function* () {
				c.note(half === 2 ? "from n = 4" : "from n = 6")
				const counted = new Map<number, number>()
				for (const n of [2 * half, 4 * half, 6 * half]) {
					const table = closedTable(n)
					const rows = rowsOf(table.attributes, table.dependencies)
					const [reached, counts] = yield* callCounts(
						Effect.sync(() => closure(rows, table.start, namesNothing)),
						targetSites
					)
					assert.deepEqual(
						namesOf(table.attributes, reached.reached),
						Arr.map(indices(n), (i) => statedFieldName(`c${i}`)),
						"every column"
					)
					assert.deepEqual(reached.fired, [0], "by the first row alone")
					counted.set(n, counts.holdsAt)
				}
				incrementsDoNotGrow(
					(n) => defined(counted.get(n), `the target reads at n = ${n}`),
					half,
					"a closure's reads of its rows' targets"
				)
			}),
		oracle: {
			kind: "universal",
			name: "a count that grows no faster than linearly increments no more over its second equal step than over its first"
		},
		box: "n closed rows at 2h, 4h and 6h, h at 2 and 3",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/logical/closure.ts",
				original: "\t\tif (subsetOf(row.targets, reached)) {\n",
				replacement: "\t\tif (false) {\n",
				why: "A visit reads every target of a row it finds spent (logical/closure.ts Closing step), as it did before rows held their targets as a set; the reads grow as n²."
			},
			{
				file: "packages/engine/src/logical/closure.ts",
				original: "\t\tif (subsetOf(row.targets, reached)) {\n",
				replacement: "\t\tif (subsetOf(row.from, reached)) {\n",
				why: "A visit finds spent a row that still has a target to reach, the shortcut citing its determinants for its targets (logical/closure.ts Closing step): the closure reaches no column past its start; this property and the order, naming and shared-table properties fail."
			}
		]
	})

/**
 * A key search tests each candidate against the keys it found by their set-trie, never one by one: over n columns each
 * alone a key, every one determining the next round a cycle, the search tests n candidates for each of the n keys, and
 * its tests grow no faster than those candidates, quadratically in n, where a scan of the keys found for each grew
 * cubically.
 */
export const aKeySearchTestsACandidateAgainstTheKeysFoundByTheirTrieNeverOneByOne =
	property.exhaust(finite(int(2, 3)), {
		needs: { calls: callCounting },
		situations: ["from n = 4", "from n = 6"] satisfies ReadonlyArray<Reached<CyclePoint>>,
		check: (_, c: Case<CyclePoint>) => (half) =>
			Effect.gen(function* () {
				c.note(half === 2 ? "from n = 4" : "from n = 6")
				const counted = new Map<number, number>()
				for (const n of [2 * half, 4 * half, 6 * half]) {
					const columns = Arr.map(indices(n), (i) => statedFieldName(`c${i}`))
					const attributes = attributesOver(columns, [])
					/** Each column determines the next, the last the first: every column alone determines all. */
					const isKey = (cs: Bits): boolean => !isEmpty(cs)
					const [keys, counts] = yield* callCounts(
						Effect.sync(() =>
							minimalKeys(
								attributes.heading,
								[attributes.heading],
								(cs) => (isKey(cs) ? true : undefined),
								Arr.map(indices(n), (i) => ({
									from: bitsAt(attributes, [i]),
									to: bitsAt(attributes, [(i + 1) % n])
								}))
							)
						),
						keySearchSites
					)
					assert.deepEqual(
						Arr.map(keys, (k) => namesOf(attributes, k.key)),
						Arr.map(columns, (column) => [column]),
						"every column alone, in heading order"
					)
					counted.set(n, counts.subsetOf + counts.keyWithin)
				}
				incrementsAtMostDouble(
					(n) => defined(counted.get(n), `the tests at n = ${n}`),
					2 * half,
					"a key search's tests of its candidates"
				)
			}),
		oracle: {
			kind: "universal",
			name: "a count that grows no faster than quadratically increments by at most twice as much over its second equal step"
		},
		box: "n columns at 2h, 4h and 6h, h at 2 and 3",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/logical/closure.ts",
				original:
					"\tconst contains = (set: Bits) => keyWithin(index, positions(set), 0, sizeOf(set) + 1, 0)",
				replacement: "\tconst contains = (set: Bits) => found.some((k) => subsetOf(k.key, set))",
				why: "Each candidate tested against every key found (logical/closure.ts minimalKeys); the tests property fails."
			}
		]
	})

/**
 * The factor search judges a dependency of several determinants by a closure that stops as soon as it holds the targets
 * it judges, and fires the dependencies of no determinant only where its start alone does not reach them: over m
 * dependencies {a_i, b_i} → c_i each made redundant by a_i → c_i, beside m dependencies of no determinant, its firings
 * grow no faster than m, where every judging closure fired every dependency of no determinant, m² of them.
 */
export const theFactorSearchJudgesADependencyByAClosureThatStopsAtItsTargetsFiringsLinearInTheTable =
	property.exhaust(finite(int(2, 3)), {
		needs: { calls: callCounting },
		situations: ["from m = 4", "from m = 6"] satisfies ReadonlyArray<Reached<FactorPoint>>,
		check: (_, c: Case<FactorPoint>) => (half) =>
			Effect.gen(function* () {
				c.note(half === 2 ? "from m = 4" : "from m = 6")
				const counted = new Map<number, number>()
				for (const m of [2 * half, 4 * half, 6 * half]) {
					const table = redundantTable(m)
					const [factors, counts] = yield* callCounts(
						Effect.sync(
							() => independentFactors(new FactorScratch(), table.columns, table.stated).factors
						),
						factorSites
					)
					assert.deepEqual(
						Arr.map(factors, (f) => namesOf(table.attributes, f)),
						table.factors,
						"each a_i and b_i alone, in heading order"
					)
					assert.ok(counts.fire > 0, "the search fires its dependencies")
					counted.set(m, counts.fire)
				}
				incrementsDoNotGrow(
					(m) => defined(counted.get(m), `the firings at m = ${m}`),
					half,
					"the factor search's firings"
				)
			}),
		oracle: {
			kind: "universal",
			name: "a count that grows no faster than linearly increments no more over its second equal step than over its first"
		},
		box: "m redundant dependencies at 2h, 4h and 6h, h at 2 and 3",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/logical/closure.ts",
				original:
					"\t\t\tif (this.#done()) {\n\t\t\t\treturn\n\t\t\t}\n\t\t\tthis.#fire(this.#given[i] ?? 0)",
				replacement: "\t\t\tthis.#fire(this.#given[i] ?? 0)",
				why: "Every judging closure fires every dependency of no determinant, as each closure of the search did (logical/closure.ts FactorScratch add); the firings grow as m²."
			}
		]
	})

/**
 * A key search works in its analysis's scratch (logical/closure.ts FactorScratch): its table, its closures' counters
 * and its walk of connected sets are arrays the scratch grows to the largest search it has held, so k searches of one
 * table in one scratch allocate the arrays the first search did and no more, and each finds the factors the first did.
 * Over a table of m redundant dependencies searched once and three times, the arrays allocated are as many.
 */
export const aKeySearchAllocatesItsScratchOnceHoweverManySearchesItRuns = property.exhaust(
	finite(int(2, 3)),
	{
		needs: { calls: callCounting },
		situations: ["from m = 8", "from m = 12"] satisfies ReadonlyArray<Reached<ScratchPoint>>,
		check: (_, c: Case<ScratchPoint>) => (step) =>
			Effect.gen(function* () {
				c.note(step === 2 ? "from m = 8" : "from m = 12")
				const table = redundantTable(4 * step)
				const allocations = new Map<number, number>()
				for (const k of [1, 3]) {
					const [found, counts] = yield* callCounts(
						Effect.sync(() => {
							const scratch = new FactorScratch()
							return Array.from({ length: k }, () =>
								Arr.map(independentFactors(scratch, table.columns, table.stated).factors, (f) =>
									namesOf(table.attributes, f)
								)
							)
						}),
						scratchSites
					)
					for (const factors of found) {
						assert.deepEqual(
							factors,
							table.factors,
							"each search's factors, each a_i and b_i alone"
						)
					}
					allocations.set(k, counts.allocated)
				}
				assert.equal(
					allocations.get(3),
					allocations.get(1),
					"the arrays three searches allocate are those of one"
				)
			}),
		oracle: {
			kind: "specification",
			name: "a scratch allocates an array only to grow it, counted by V8's precise coverage"
		},
		box: "m redundant dependencies at 8 and 12, one search and three",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/logical/closure.ts",
				original:
					"const grown = (held: Int32Array, n: number): Int32Array => (n <= held.length ? held : allocated(n))",
				replacement: "const grown = (held: Int32Array, n: number): Int32Array => allocated(n)",
				why: "Every search allocates every array of its table, closures and walk afresh (logical/closure.ts FactorScratch grown), as each search did before its scratch; three searches allocate three times the arrays of one."
			}
		]
	}
)

/**
 * A node's steps read what they fix off its reading indexed once (logical/props.ts readingIndex, stepSource): a
 * projection's outputs by name and a region's bindings by variable, each target of each step one lookup, and a region
 * finds a source column's class in the source's classes: so over a projection of 3m outputs and a region of 2m
 * bindings over it, each with a live step of m targets or more, the analysis's calls are affine in m, where each target
 * scanned the outputs or bindings and each column the source's heading, m² of them. Each heading copies what its
 * node's steps read, so the steps are live (logical/props.ts liveTable) and their sources read: a step from hidden
 * attributes its heading does not determine is left out, and its sources never read.
 */
export const aNodesStepsReadTheirSourcesOffItsReadingIndexedOnceAffineInItsColumns =
	property.exhaust(finite(int(2, 3)), {
		needs: { calls: callCounting },
		situations: ["from m = 8", "from m = 12"] satisfies ReadonlyArray<Reached<ReadingPoint>>,
		check: (_, c: Case<ReadingPoint>) => (step) =>
			Effect.gen(function* () {
				c.note(step === 2 ? "from m = 8" : "from m = 12")
				const counted = new Map<number, number>()
				for (const m of [4 * step, 8 * step, 12 * step]) {
					analyzedOnce(indexedReading(m))
					const [analysis, counts] = yield* callCountsIn(
						Effect.sync(() => {
							const dag = indexedReading(m)
							return { dag, analyzed: succeeded(analyzeLogical(dag, checkerEvidence, everyNode)) }
						}),
						Str.endsWith("logical/props.ts")
					)
					const root = defined(analysis.dag.roots[0], "the region")
					assert.equal(
						defined(analysis.analyzed.props.get(root), "the region's properties, kept").columns
							.length,
						2 * m,
						"the region's 2m variables"
					)
					for (const node of topoOrder(analysis.dag)) {
						if (node.kind !== "ProjectSet" && node.kind !== "MatchRegion") {
							continue
						}
						const props = defined(analysis.analyzed.props.get(node), "the node's properties, kept")
						assert.ok(
							Arr.some(props.stated.rows, (row) => row.to.length >= m),
							`the ${node.kind}'s step of m targets is live, so the analysis reads its sources`
						)
					}
					counted.set(m, Num.sumAll(counts.values()))
				}
				affine(
					(m) => defined(counted.get(m), `the calls at m = ${m}`),
					4 * step,
					"the analysis's calls in props.ts"
				)
			}),
		oracle: {
			kind: "universal",
			name: "a size made of a fixed part and a part per column increments alike over two equal steps"
		},
		box: "m columns at 4s, 8s and 12s, s at 2 and 3",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/logical/props.ts",
				original: "\t\t\tconst out = index.outputs.get(column)",
				replacement: "\t\t\tconst out = index.node.out.find((o) => o.name === column)",
				why: "Each target of a projection's step scans its outputs (logical/props.ts stepSource); the calls grow as m²."
			},
			{
				file: "packages/engine/src/logical/props.ts",
				original:
					"\t\t\t\toccurrence.bindings.get(column)?.column ?? hiddenColumnOf(rule.occurrence, column)",
				replacement:
					"\t\t\t\toccurrence.occurrence.bindings.find((b) => b.var.name === column)?.column ??\n\t\t\t\thiddenColumnOf(rule.occurrence, column)",
				why: "Each target of a region's step scans its occurrence's bindings (logical/props.ts stepSource); the calls grow as m²."
			},
			{
				file: "packages/engine/src/logical/props.ts",
				original: "(src.classes.get(c) ?? []).find((m) => varsAt.has(m))",
				replacement:
					"src.columns.filter((m) => rootIn(src.forest, m) === rootIn(src.forest, c)).find((m) => varsAt.has(m))",
				why: "A region finds a source column's class by scanning the source's heading for each column it gives (logical/props.ts regionProps givenBy); the calls grow as m²."
			}
		]
	})

/**
 * A node's properties are worked out from its inputs' in time proportional to its own heading and keys, whatever the
 * depth beneath it (logical/props.ts liveTable): of the hidden attributes no step of a node reads it keeps one for each
 * set of its steps reaching one, so over a chain of n projections each dropping the column the one below computed, the
 * root's attributes are as many at every n and the analysis's calls are affine in n, where each node kept every dropped
 * column below it, n of them at the root, and the calls grew as n².
 */
export const aNodesPropertiesCostTheSameAtEveryDepthItsInputsDroppedColumnsKeptOnceForEachSetOfStepsReachingThem =
	property.exhaust(finite(int(2, 3)), {
		needs: { calls: callCounting },
		situations: ["from n = 20", "from n = 30"] satisfies ReadonlyArray<Reached<DepthPoint>>,
		check: (_, c: Case<DepthPoint>) => (step) =>
			Effect.gen(function* () {
				c.note(step === 2 ? "from n = 20" : "from n = 30")
				const counted = new Map<number, number>()
				const attributes = new Map<number, number>()
				for (const n of [10 * step, 20 * step, 30 * step]) {
					analyzedOnce(droppedComputations(n))
					const [analysis, counts] = yield* callCountsIn(
						Effect.sync(() => {
							const dag = droppedComputations(n)
							return { dag, analyzed: succeeded(analyzeLogical(dag, checkerEvidence, everyNode)) }
						}),
						Str.endsWith("logical/props.ts")
					)
					const root = defined(analysis.dag.roots[0], "the chain's last projection")
					attributes.set(
						n,
						defined(analysis.analyzed.props.get(root), "the root's properties, kept").stated
							.attributes.names.length
					)
					counted.set(n, Num.sumAll(counts.values()))
				}
				assert.equal(
					new Set(attributes.values()).size,
					1,
					`the root's attributes at n = ${Arr.join(
						Arr.map([...attributes.keys()], (n) => `${n}`),
						", "
					)}: ${Arr.join(
						Arr.map([...attributes.values()], (a) => `${a}`),
						", "
					)}`
				)
				affine(
					(n) => defined(counted.get(n), `the calls at n = ${n}`),
					10 * step,
					"the analysis's calls in props.ts"
				)
			}),
		oracle: {
			kind: "universal",
			name: "a size made of a fixed part and a part per node increments alike over two equal steps"
		},
		box: "chains of 10s, 20s and 30s projections, s at 2 and 3",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/logical/props.ts",
				original: "\t\tif (by === undefined || reachedBy.has(by)) {",
				replacement: "\t\tif (by === undefined) {",
				why: "A node keeps every hidden attribute a step reaches (logical/props.ts liveTable), so each projection's dropped column is an attribute of every node above it: the root's attributes grow as n and the calls as n²."
			}
		]
	})

export type ProductPoint = "from k = 8" | "from k = 12"

/**
 * A product's key is searched factor by factor reading each dependency's targets once for every factor (logical/props.ts
 * productKey, factorTargets): each dependency told its factor by the factor holding its targets, so over k relations of
 * two keys each matched in one region, the region's key one proof of k factors of one alternative each, the analysis's
 * calls in props.ts are affine in k, where each factor's key search read every dependency of the region again, k of
 * them, and the calls grew as k².
 */
export const aProductsKeySearchesReadEachDependencyOnceForAllItsFactorsAffineInTheFactors =
	property.exhaust(finite(int(2, 3)), {
		needs: { calls: callCounting },
		situations: ["from k = 8", "from k = 12"] satisfies ReadonlyArray<Reached<ProductPoint>>,
		check: (_, c: Case<ProductPoint>) => (step) =>
			Effect.gen(function* () {
				c.note(step === 2 ? "from k = 8" : "from k = 12")
				const counted = new Map<number, number>()
				for (const k of [4 * step, 8 * step, 12 * step]) {
					analyzedOnce(productOf(k, "both keys"))
					const [analysis, counts] = yield* callCountsIn(
						Effect.sync(() => {
							const dag = productOf(k, "both keys")
							return { dag, analyzed: succeeded(analyzeLogical(dag, checkerEvidence, everyNode)) }
						}),
						Str.endsWith("logical/props.ts")
					)
					const region = defined(analysis.dag.roots[0], "the region")
					const keys = defined(
						analysis.analyzed.props.get(region),
						"the region's properties, kept"
					).keys
					assert.equal(keys.length, 1, `the region's proofs at k = ${k}`)
					assert.deepEqual(
						Arr.map(defined(keys[0], "the region's key").factors, (f) => f.alternatives.length),
						Arr.map(indices(k), () => 1),
						`the region's factors at k = ${k}, each its alternatives`
					)
					counted.set(k, Num.sumAll(counts.values()))
				}
				affine(
					(k) => defined(counted.get(k), `the calls at k = ${k}`),
					4 * step,
					"the analysis's calls in props.ts"
				)
			}),
		oracle: {
			kind: "universal",
			name: "a size made of a fixed part and a part per factor increments alike over two equal steps"
		},
		box: "k relations of two keys each in one region at 4s, 8s and 12s, s at 2 and 3",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/logical/props.ts",
				original:
					'\t\t\t\tdefined(targeting[i], "a factor\'s dependencies").map((x) => ({\n\t\t\t\t\tfrom: x.from,\n\t\t\t\t\tto: bitsAt(attributes, x.to)\n\t\t\t\t}))',
				replacement:
					"\t\t\t\tstated.flatMap((x) => {\n\t\t\t\t\tconst to = x.to.filter((c) => holdsAt(factor, c))\n\t\t\t\t\treturn to.length === 0 ? [] : [{ from: x.from, to: bitsAt(attributes, to) }]\n\t\t\t\t})",
				why: "Each factor's key search reads every dependency of the node for its targets in the factor (logical/props.ts productKey keysAmong), as before factorTargets; the calls grow as k²."
			}
		]
	})

/**
 * A closure reads the rows its start and its steps reach and the rows of no determinant, never the whole table
 * (logical/closure.ts Closing reach, Rows free): a round's first rows due are among the rows of no determinant and the
 * rows the closure touched, which hold every row whose determinants are all reached, and each position reached keeps
 * its row beside it in the sequence, never in an array over every attribute (Closure steps). So over k relations of two
 * keys each matched in one region, whose key search closes each factor's other key over the region's table, twice, the
 * closures' tests of a row whether to visit it and their visits are affine in k, where each closure tested every row of
 * the table, k of them and more, and the tests grew as k².
 */
export const aClosureReadsTheRowsItReachesNeverTheWholeTableAffineInAProductsFactors =
	property.exhaust(finite(int(2, 3)), {
		needs: { calls: callCounting },
		situations: ["from k = 8", "from k = 12"] satisfies ReadonlyArray<Reached<ProductPoint>>,
		check: (_, c: Case<ProductPoint>) => (step) =>
			Effect.gen(function* () {
				c.note(step === 2 ? "from k = 8" : "from k = 12")
				const counted = new Map<number, number>()
				for (const k of [4 * step, 8 * step, 12 * step]) {
					analyzedOnce(productOf(k, "both keys"))
					const [analysis, counts] = yield* callCounts(
						Effect.sync(() => {
							const dag = productOf(k, "both keys")
							return { dag, analyzed: succeeded(analyzeLogical(dag, checkerEvidence, everyNode)) }
						}),
						visitSites
					)
					const region = defined(analysis.dag.roots[0], "the region")
					const keys = defined(
						analysis.analyzed.props.get(region),
						"the region's properties, kept"
					).keys
					assert.deepEqual(
						Arr.map(keys, (key) => Arr.map(key.factors, (f) => f.alternatives.length)),
						[Arr.map(indices(k), () => 1)],
						`the region's one proof at k = ${k}, each factor its alternatives`
					)
					counted.set(k, counts.visits + counts.step)
				}
				affine(
					(k) => defined(counted.get(k), `the tests and visits at k = ${k}`),
					4 * step,
					"the closures' tests of a row whether to visit it and their visits"
				)
			}),
		oracle: {
			kind: "universal",
			name: "a size made of a fixed part and a part per factor increments alike over two equal steps"
		},
		box: "k relations of two keys each in one region at 4s, 8s and 12s, s at 2 and 3",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/logical/closure.ts",
				original:
					"\t\tfor (const i of this.#rows.free) {\n\t\t\tif (this.visits(i, admission)) {\n\t\t\t\tdue.add(i)\n\t\t\t}\n\t\t}\n\t\tfor (const i of this.#touched) {\n\t\t\tif (this.visits(i, admission)) {\n\t\t\t\tdue.add(i)\n\t\t\t}\n\t\t}\n",
				replacement:
					"\t\tfor (let i = 0; i < table.length; i++) {\n\t\t\tif (this.visits(i, admission)) {\n\t\t\t\tdue.add(i)\n\t\t\t}\n\t\t}\n",
				why: "Each round tests every row of its table whether to visit it (logical/closure.ts Closing reach), as before the rows of no determinant and the rows touched seeded it; the tests grow as k²."
			}
		]
	})

/**
 * A node's sets of attributes are told apart by a trie of their words (logical/attributes.ts BitsSet), never each
 * against every set held, as a node's determinants are (logical/props.ts determinantsOf): adding n distinct sets of two
 * words, and then each again, reads each set's words once an add, so the words read grow as n, where comparing each
 * with every set held read n² of them.
 */
export const aSetOfAttributesIsHeldOnceItsWordsReadOnceAnAddLinearInTheSets = property.exhaust(
	finite(int(8, 9)),
	{
		needs: { calls: callCounting },
		situations: ["from n = 16", "from n = 18"] satisfies ReadonlyArray<Reached<SetsPoint>>,
		check: (_, c: Case<SetsPoint>) => (half) =>
			Effect.gen(function* () {
				c.note(half === 8 ? "from n = 16" : "from n = 18")
				const counted = new Map<number, number>()
				for (const n of [2 * half, 4 * half, 6 * half]) {
					const sets = twoWordSets(n)
					const [added, counts] = yield* callCounts(
						Effect.sync(() => {
							const held = new BitsSet()
							return Arr.map([...sets, ...sets], (bits) => held.add(bits))
						}),
						setSites
					)
					assert.deepEqual(
						added,
						Array.from({ length: 2 * n }, (_, i) => i < n),
						"each set new once, then held"
					)
					counted.set(n, counts.wordAt)
				}
				incrementsDoNotGrow(
					(n) => defined(counted.get(n), `the words read at n = ${n}`),
					half,
					"the words a set's adds read"
				)
			}),
		oracle: {
			kind: "universal",
			name: "a count that grows no faster than linearly increments no more over its second equal step than over its first"
		},
		box: "n sets of two words at 2h, 4h and 6h, h at 8 and 9",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/logical/attributes.ts",
				original: "\tadd(bits: Bits): boolean {\n\t\tlet level = this.#root\n",
				replacement:
					"\treadonly #held: Array<Bits> = []\n\n\tadd(bits: Bits): boolean {\n\t\tif (this.#held.some((h) => h.every((_, w) => wordAt(h, w) === wordAt(bits, w)))) {\n\t\t\treturn false\n\t\t}\n\t\tthis.#held.push(bits)\n\t\treturn true\n\t\tlet level = this.#root\n",
				why: "A set is compared word by word with every set held (logical/attributes.ts BitsSet add), as a node's determinants were before the trie; the words read grow as n²."
			}
		]
	}
)

/** Each node's attributes and dependencies are interned once, however many closures read them. */
export const eachNodesAttributesAndDependenciesAreInternedOnceHoweverManyClosuresReadThem =
	property.exhaust(finite(int(1, 6)), {
		needs: { calls: callCounting },
		situations: ["one relation", "several relations"] satisfies ReadonlyArray<
			Reached<InterningFeature>
		>,
		check: (_, c: Case<InterningFeature>) => (k) =>
			Effect.gen(function* () {
				c.note(k === 1 ? "one relation" : "several relations")
				const [, counts] = yield* callCounts(
					Effect.sync(() =>
						succeeded(analyzeLogical(productOf(k, "both keys"), checkerEvidence, everyNode))
					),
					interning
				)
				assert.equal(
					counts.finish,
					k + 1,
					"a node's properties each of the k relations and the region"
				)
				assert.equal(counts.attributesOver, counts.finish, "one interning of a node's attributes")
				assert.equal(counts.rowsOf, counts.finish, "one interning of a node's dependencies")
				assert.ok(
					counts.closure > counts.finish,
					`${counts.closure} closures over ${counts.finish} nodes`
				)
			}),
		oracle: {
			kind: "specification",
			name: "one interning of a node's attributes and dependencies, counted by V8's precise coverage"
		},
		box: "k relations from one to six",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/logical/props.ts",
				original:
					'const coverOf = (props: Pick<Table, "stated">, start: Bits): Closure<never> =>\n\tclosure<never>(props.stated, start, namesNothing)',
				replacement:
					'const coverOf = (props: Pick<Table, "stated">, start: Bits): Closure<never> =>\n\tclosure<never>(\n\t\trowsOf(\n\t\t\tattributesOver(props.columns, props.stated.attributes.hidden),\n\t\t\tprops.stated.rows.map((row) => row.dependency)\n\t\t),\n\t\tstart,\n\t\tnamesNothing\n\t)',
				why: "Each closure interns its node's attributes and dependencies again, sets built per closure (logical/props.ts coverOf); the interning property fails."
			}
		]
	})

/**
 * A relation's reading is analyzed once however many queries read it: n queries of one schema, each its own DAG, each
 * a Base and a Delta over one relation, build the Base's and the Delta's logical properties once each, and each query's
 * own join of them once; and their physical properties under the schema's catalog once each.
 */
export const aRelationsReadingIsAnalyzedOnceHoweverManyQueriesReadIt = property.exhaust(
	finite(int(1, 6)),
	{
		needs: { calls: callCounting },
		situations: ["one query of a reading", "several queries of a reading"] satisfies ReadonlyArray<
			Reached<ReadingFeature>
		>,
		check: (_, c: Case<ReadingFeature>) => (n) =>
			Effect.gen(function* () {
				c.note(n === 1 ? "one query of a reading" : "several queries of a reading")
				const reading = taskReading()
				/** The schema's catalog, an object of this case's own, so no other case's analysis shares its readings. */
				const env: PhysicalEnv = {
					context: "snapshot",
					catalog: { ...reading.model.fixture.catalog },
					realization: unplaced,
					roots: "result"
				}
				const [, counts] = yield* callCounts(
					Effect.sync(() => {
						for (const _ of indices(n)) {
							analyzePhysical(
								succeeded(analyzeLogical(readingQuery(reading), checkerEvidence, everyNode)).dag,
								env
							)
						}
					}),
					readings
				)
				assert.equal(
					counts.finish,
					2 + n,
					"the Base's and the Delta's logical properties once, and each query's semi-join's"
				)
				assert.deepEqual(
					{ baseProps: counts.baseProps, deltaProps: counts.deltaProps },
					{ baseProps: 1, deltaProps: 1 },
					"the Base's and the Delta's physical properties once"
				)
			}),
		oracle: {
			kind: "specification",
			name: "one build of a relation's reading however many queries read it, counted by V8's precise coverage"
		},
		box: "n queries from one to six",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/logical/props.ts",
				original: "\tconst known = byText.get(text)\n",
				replacement: "\tconst known: Props | undefined = undefined\n",
				why: "Every Base and every Delta builds its reading's properties again (logical/props.ts leafProps), as every node of every query did; the reading property fails."
			},
			{
				file: "packages/engine/src/analysis/physical/rules.ts",
				original: "\t\t\tconst known = byText.get(reading.text)\n",
				replacement: "\t\t\tconst known: PhysicalProps | undefined = undefined\n",
				why: "Every Base and every Delta builds its reading's physical properties again (analysis/physical/rules.ts leafProps); the reading property fails."
			},
			{
				file: "packages/engine/src/logical/props.ts",
				original:
					"\t\t\treturn leafProps(subject, reading.rows, deltaText(reading), noneRead, () => {\n",
				replacement:
					"\t\t\treturn leafProps(subject, { ...reading.rows }, deltaText(reading), noneRead, () => {\n",
				why: "A Delta's reading is anchored at a copy of its rows, never the one its relation's readings hold (analysis/schema.ts deltaReadings), so every query's Delta builds its properties again; the reading property fails."
			}
		]
	}
)

/**
 * The modules a walk over a DAG's nodes runs in: its folds (ir/fold.ts), its edges (ir/rel.ts inputsOf) and its
 * traversals and scopes (ir/dag.ts). A key proof's grounding walks its derivation, not the DAG (ir/keys.ts
 * groundImplication), so an attachment's proof over a chain of n projections grounds n steps of it however the nodes
 * are analyzed.
 */
const walks = ["engine/src/ir/fold.ts", "engine/src/ir/rel.ts", "engine/src/ir/dag.ts"] as const

/**
 * A compile's later analysis of a sub-DAG it shares reads its record: over two queries reading one shared chain of n
 * nodes, the second query's analysis, under the compile's shared analyses after the first recorded the chain, makes the
 * same calls in logical/** and in the modules a walk over nodes runs in at n, 2n and 3n, so it annotates none of the
 * chain's nodes, walks none to count their readers and folds no scope of theirs, where it annotated and walked every
 * one of them again.
 */
export const aCompilesLaterAnalysisOfASharedSubDagReadsItsRecordAndWalksNoneOfItsNodes =
	property.exhaust(finite(int(2, 3)), {
		needs: { calls: callCounting },
		situations: ["from n = 4", "from n = 6"] satisfies ReadonlyArray<Reached<SharedPoint>>,
		check: (_, c: Case<SharedPoint>) => (step) =>
			Effect.gen(function* () {
				c.note(step === 2 ? "from n = 4" : "from n = 6")
				const counted = new Map<number, number>()
				/**
				 * The chain sizes counted, the least twice, its second count the one kept: what a process does once, whatever
				 * the chain (a module's first call), is no call of a later analysis, so no counted size pays it.
				 */
				const sizes = [2 * step, 2 * step, 4 * step, 6 * step]
				for (const n of sizes) {
					const { shared, inner, queries } = sharedChain(n)
					const analyses = new SharedAnalyses(checkerEvidence, (node) => node === shared)
					const first = succeeded(
						analyzeLogical(queries[0], analyses, keptNodes(queries[0].roots)),
						"the first query's analysis"
					)
					const [analysis, counts] = yield* callCountsIn(
						Effect.sync(() =>
							succeeded(
								analyzeLogical(queries[1], analyses, keptNodes(queries[1].roots)),
								"the second query's"
							)
						),
						(file) =>
							Str.includes("engine/src/logical/")(file) ||
							Arr.some(walks, (module) => Str.endsWith(module)(file))
					)
					assert.equal(
						analysis.of(inner).node,
						first.of(inner).node,
						"the second query reads the chain's annotation the first recorded"
					)
					counted.set(n, Num.sumAll(counts.values()))
				}
				const at = (n: number): number => defined(counted.get(n), `the calls at n = ${n}`)
				assert.equal(at(4 * step), at(2 * step), "the second query's calls at 2n as at n")
				assert.equal(at(6 * step), at(2 * step), "the second query's calls at 3n as at n")
			}),
		oracle: {
			kind: "universal",
			name: "a later analysis's calls, constant in the shared sub-DAG's size"
		},
		box: "a chain of n nodes at 2s, 4s and 6s, s at 2 and 3",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/logical/annotate.ts",
				original:
					"\t\t\tenv instanceof SharedAnalyses ? env : new SharedAnalyses(env, () => false)",
				replacement:
					"\t\t\tnew SharedAnalyses(env instanceof SharedAnalyses ? env.env : env, () => false)",
				why: "Every analysis annotates every node again (logical/annotate.ts analyzeLogical), the compile's records unread; the second query's calls grow with n."
			},
			{
				file: "packages/engine/src/logical/annotate.ts",
				original: "\t\tif (entry?.record.root === node) {",
				replacement: "\t\tif (entry?.record.root === node && pending.length < 0) {",
				why: "The readers' walk goes through a recorded root (logical/annotate.ts SharedAnalyses readers), counting the chain node by node; the second query's calls grow with n."
			},
			{
				file: "packages/engine/src/logical/annotate.ts",
				original: "\t\tconst scopes = scopesOver((node) => entryOf(shared.state, node)?.scope)",
				replacement: "\t\tconst scopes = scopesOver(() => undefined)",
				why: "The scope fold folds the chain again (logical/annotate.ts run), reading no recorded scope; the second query's calls grow with n."
			}
		]
	})

/**
 * A compile's analysis of a version built from an earlier analysis's annotated nodes reads the record of the nodes that
 * analysis made (logical/annotate.ts SharedRecord annotated): over a chain of n projections attached under each account,
 * which the first analysis rebuilds, attachment and chain, a version that builds one node over the annotated
 * attachment, as a rewrite pass that rebuilt only the root delivers (lower/optimize/pipeline.ts claimed), is analyzed
 * through the store with the same calls in the modules a node's properties are made in (logical/** but the analysis's
 * own, logical/annotate.ts, whose sum of a node's readers over the records the DAG reaches grows with them) and in the
 * modules a walk over nodes runs in at n, 2n and 3n, so it annotates the node it built alone and walks none of the
 * others, where it annotated every node the first analysis had rebuilt again.
 */
export const aVersionOfAnnotatedNodesAnnotatesTheNodesItBuiltAlone = property.exhaust(
	finite(int(2, 3)),
	{
		needs: { calls: callCounting },
		situations: ["from n = 4", "from n = 6"] satisfies ReadonlyArray<Reached<SharedPoint>>,
		check: (_, c: Case<SharedPoint>) => (step) =>
			Effect.gen(function* () {
				c.note(step === 2 ? "from n = 4" : "from n = 6")
				const counted = new Map<number, number>()
				/** As the shared chain's: the least size counted twice, its second count kept. */
				const sizes = [2 * step, 2 * step, 4 * step, 6 * step]
				for (const n of sizes) {
					const { query, over } = annotatedVersion(n)
					const analyses = new SharedAnalyses(checkerEvidence, () => true)
					const first = succeeded(
						analyzeLogical(query, analyses, keptNodes([])),
						"the first analysis"
					)
					assert.ok(
						first.dag.roots[0] !== query.roots[0],
						"the first analysis rebuilds the attachment"
					)
					const version = over(first.dag)
					const [, counts] = yield* callCountsIn(
						Effect.sync(() =>
							succeeded(analyzeLogical(version, analyses, keptNodes([])), "the version's analysis")
						),
						(file) =>
							(Str.includes("engine/src/logical/")(file) &&
								!Str.endsWith("engine/src/logical/annotate.ts")(file)) ||
							Arr.some(walks, (module) => Str.endsWith(module)(file))
					)
					counted.set(n, Num.sumAll(counts.values()))
				}
				const at = (n: number): number => defined(counted.get(n), `the calls at n = ${n}`)
				assert.equal(at(4 * step), at(2 * step), "the version's calls at 2n as at n")
				assert.equal(at(6 * step), at(2 * step), "the version's calls at 3n as at n")
			}),
		oracle: {
			kind: "universal",
			name: "a version's calls, constant in the size of the annotated nodes it keeps"
		},
		box: "a chain of n nodes at 2s, 4s and 6s, s at 2 and 3",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/logical/annotate.ts",
				original: "\trecordAnnotated(state, annotated, made, of, revised)\n",
				replacement: "",
				why: "No record of the nodes an analysis made is kept (logical/annotate.ts recordAnnotated): a version built from them annotates every one again; the version's calls grow with n."
			}
		]
	}
)

export type InsideFeature = "a child of one column besides its correlated one" | "a child of two"

/**
 * A DAG reaching a recorded node inside its record both through the record's root and as a root of its own counts its
 * readers once: over a shared node S above a correlated attachment A whose child only A reads, three DAGs analyzed in
 * each of three orders by one SharedAnalyses sharing S, the one rooted at A and S among them, each analysis fixes every
 * node's columns as an analysis of its DAG alone does, so A revises its child there relative to itself.
 */
export const aDagReachingARecordedNodeInsideItsRecordCountsItsReadersOnce = property.exhaust(
	finite(int(2, 3)),
	{
		needs: {},
		situations: [
			"a child of one column besides its correlated one",
			"a child of two"
		] satisfies ReadonlyArray<Reached<InsideFeature>>,
		check: (_, c: Case<InsideFeature>) => (width) =>
			Effect.sync(() => {
				c.note(width === 2 ? "a child of one column besides its correlated one" : "a child of two")
				const { shared, dags } = insideRecord(width)
				for (const sequence of [
					[0, 1, 2, 0],
					[1, 0, 2, 1],
					[2, 0, 1, 2]
				] as const) {
					const analyses = new SharedAnalyses(checkerEvidence, (node) => node === shared)
					for (const at of sequence) {
						const dag = dags[at]
						/** Every node kept: a node's properties read where the DAG judges its record's attachments. */
						const kept = keptNodes(topoOrder(dag))
						const reading = succeeded(analyzeLogical(dag, analyses, kept), "a shared analysis")
						const alone = succeeded(
							analyzeLogical(dag, checkerEvidence, kept),
							"the DAG's analysis alone"
						)
						for (const node of topoOrder(dag)) {
							assert.deepEqual(
								fixedColumns(defined(reading.props.get(node), "the node's properties, kept")),
								fixedColumns(defined(alone.props.get(node), "the node's properties, kept")),
								`${node.id} (${node.kind}) in DAG ${at} of ${Arr.join(
									Arr.map(sequence, (i) => `${i}`),
									""
								)}`
							)
						}
					}
				}
			}),
		oracle: { kind: "second-implementation", name: "an analysis of each DAG alone" },
		box: "a child keeping its correlated column and one or two more, the three DAGs in three orders",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/logical/annotate.ts",
				original: "\t\t\t\twalked.set(input, (walked.get(input) ?? 0) - 1)",
				replacement: "\t\t\t\twalked.set(input, walked.get(input) ?? 0)",
				why: "A recorded node inside a record, reached by the walk, is counted again where its record counts it (logical/annotate.ts SharedAnalyses readers), so the attachment's child has two readers and stays unrevised; the property fails."
			}
		]
	}
)

export type HeldFeature = "chains of 40 and 60" | "chains of 60 and 90"

/**
 * A first analysis of `dag`, uncounted, made in a frame of its own before a count of its twin: it reads its relation's
 * reading every later analysis shares (logical/props.ts leafProps), and it runs every function the count reads, which V8
 * counts the calls of only once the function has its feedback, which a warm worker's earlier properties may have left
 * it without (kernel/calls.ts); an interpreted frame holds a value it no longer reads until it returns, so one made in
 * the caller's frame would stay alive beside the analysis the caller counts.
 */
const analyzedOnce = (dag: ValidDag): void => {
	succeeded(analyzeLogical(dag, checkerEvidence, keptNodes(dag.roots)), "a first analysis")
}

/**
 * An analysis holds the properties of the nodes its caller keeps and of no other: over chains of n and 3n/2
 * projections under an attachment, each analyzed with its root's properties kept after a first analysis has read the
 * chain's relation (whose reading every later analysis shares, logical/props.ts leafProps), the functions alive with
 * the analysis held beside those alive before it are as many at either length, so it holds nothing per node of the
 * chain but its annotated node, where it held every node's properties: through the fold's memo of every node's
 * annotation, through each node's reading of its inputs' properties, or through its key functions' scope, which read
 * the node's steps over that reading.
 */
export const anAnalysisHoldsThePropertiesOfTheNodesItsCallerKeepsAndOfNoOther = property.exhaust(
	finite(int(2, 3)),
	{
		needs: { isolate: closureCost.need },
		situations: ["chains of 40 and 60", "chains of 60 and 90"] satisfies ReadonlyArray<
			Reached<HeldFeature>
		>,
		check:
			({ isolate }, c: Case<HeldFeature>) =>
			(step) =>
				Effect.gen(function* () {
					c.note(step === 2 ? "chains of 40 and 60" : "chains of 60 and 90")
					const { longer, shorter } = yield* (yield* isolate).run(heldByChains, step)
					assert.equal(longer.props, 1, "the root's properties, kept")
					assert.equal(shorter.props, 1, "the root's properties, kept")
					assert.equal(
						longer.functions,
						shorter.functions,
						`the functions an analysis holds of a chain of ${30 * step} as of ${20 * step}`
					)
				}),
		oracle: {
			kind: "specification",
			name: "an analysis holds the properties its caller keeps, counted live"
		},
		box: "chains of 20s and 30s projections under an attachment, s at 2 and 3",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/logical/annotate.ts",
				original:
					"\t\treturn { node: annotation.node, judged: annotation.judged, restated: annotation.restated }",
				replacement: "\t\treturn annotation",
				why: "The fold's memo holds each node's annotation with its properties (logical/annotate.ts run), so the analysis holds every node's for as long as it lives."
			},
			{
				file: "packages/engine/src/logical/props.ts",
				original: "\t\tview: { node, reading: subject.views, provenance, fixed, types },",
				replacement:
					"\t\tview: { node, reading: subject.views, provenance, fixed, types },\n\t\treading: subject.reading,",
				why: "A node's properties hold its reading, its inputs' properties (logical/props.ts finish), so the root's hold every node's."
			},
			{
				file: "packages/engine/src/logical/props.ts",
				original: "\t\tconst reached = coverOf({ stated }, key)",
				replacement: "\t\tconst reached = coverOf(steps, key)",
				why: "A node's key functions close over its steps (logical/props.ts finish), whose reading holds its inputs' properties, so the root's hold every node's."
			}
		]
	}
)
