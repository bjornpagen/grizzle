/**
 * The index request engine's own specification (physical/indexes/engine.ts), judged from its plan and the statements that
 * create its indexes. Over drawn requests on a schema with a plain table, a range key's GiST index and a reverse lookup,
 * in a drawn order:
 *
 * - a membership lookup (AccessUse `membership lookup`, a key bound by `IN` or `= ANY`) lands on a B-tree, the one
 *   access method that searches an array, never on the range key's GiST index led by its keys;
 * - every request lands on exactly one planned index, of its relation, an installed one where its equalities bind every
 *   key of an installed unique B-tree, or a lookup's every key of a range key's GiST index (an insert's probe of its
 *   fact at its key), that leads with the columns it binds by equality, a law's request of two blocks (a unit-local
 *   law's, its unit's key first, physical/ddl/rules.ts requestsOf) with each block's in turn, never an index that holds
 *   them in another block order;
 * - a created index is never unique, in the plan or in its CREATE INDEX;
 * - the plan is the same whatever order the requests arrive in, and whatever order each states the columns it binds by
 *   equality in, so every index that holds one block of columns holds it in one order, the relation's heading's
 *   (physical/indexes/engine.ts withinBlock);
 * - a request the engine cannot create, planted alone with drawn columns (an entry beyond its method's limit, more than
 *   INDEX_MAX_KEYS columns, an expression key), is refused as a key is;
 * - created indexes have distinct names, and a B-tree and a GiST request on one drawn column list install as two;
 * - a GiST request over a drawn order of columns of few and of many values (Event's boolean live and its uuids and
 *   bigints) creates an index whose every column of few values follows every column of many values: GiST places an
 *   entry and splits a page by its first column, so a column of few values first ties its entries and a probe follows
 *   more of them down (physical/indexes/engine.ts withinBlock measured 7 to 10 buffers against 4 or 5). Each column's
 *   class is stated here, from its type;
 * - a bitmap read is read through its search's landing exactly where no other index of its relation is a path of it
 *   (physical/indexes/coverage.ts pinnedIn), and whole else.
 *
 * Whether the index a request lands on serves it, and whether a created index is needed, is PostgreSQL's to judge in the
 * database suites: nothing here states which index serves which request.
 *
 * Oracle: the engine's specification stated over the requests: one index each, the arrival order's metamorphic invariance,
 * the refusal each planted request names, and the bitmap paths of a read PostgreSQL builds (indxpath.c).
 *
 * Features: served by an installed or a created index, several requests on one created index, a GiST key serving a
 * B-tree probe, a range key's GiST index serving a lookup of its every key, a membership lookup of the columns a GiST
 * index leads served by a B-tree alone, an ordered and a range request, each planted refusal, two methods on one column
 * list, two indexes on one column list, a law request of two blocks, one beside an index of its columns in another
 * block order, and a bitmap read in each place that decides its pin.
 */

import { assert, defined, unorderedEqual } from "@bjornpagen/testing/assert"
import type { Reached } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property, ReplayToken } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Option, Order } from "effect"
import type { IndexRequest } from "#compiler/ir/products.ts"
import type { InstalledIndex } from "#compiler/physical/indexes/coverage.ts"
import type { PlannedIndex } from "#compiler/physical/indexes/engine.ts"
import type { Installation } from "#compiler/physical/install/compile.ts"
import { onlyIndex } from "#compiler/sql/index-ref.ts"
import { levelItems, resolvePlan } from "#compiler/sql/plan.ts"
import { keyTermText } from "#compiler/sql/requests.ts"
import { refused, succeeded } from "#test/support/assert.ts"
import {
	boundBlocks,
	boundColumns,
	type Cover,
	coverGen,
	coverReads,
	engineGen,
	engineSpace,
	expectedRefusal,
	type IndexFeature,
	install,
	installRack,
	installShelf,
	keyField,
	leadsWithBlocks,
	lookupUses,
	type Pin,
	type PinFeature,
	pinGen,
	pinPlan,
	plantedRequests,
	rackGen,
	rackReads,
	requestsOf,
	type ResolveFeature,
	restated,
	returnsOver,
	sameColumns,
	shelfColumnsOf,
	shelfGen,
	shelfLookup,
	superkeyOf,
	superkeySeekGen,
	superkeySeekRequest,
	unplannedKeyRead,
	unplannedRequest,
	unservedRead,
	valueClass
} from "#test/support/unit/physical/indexes.fixtures.ts"

/** The index request engine lands every request on exactly one index, plans alike in any arrival order, and refuses what it cannot create. Its budget is its suite's before it was a property (test/unit/physical/indexes.test.ts at 4ca3036a): 200 runs and 200 steered cases. */
export const theIndexRequestEngineLandsEveryRequestOnExactlyOneIndexPlansAlikeInAnyArrivalOrderAndRefusesWhatItCannotCreate =
	property.explore(engineSpace, {
		needs: {},
		budget: { floor: 50, steered: 200 },
		situations: [
			"served by an installed index",
			"served by a created index",
			"a created index serving several requests",
			"a GiST key serving a B-tree probe",
			"a range key's GiST index serving a lookup of its every key",
			"a membership lookup, served by a B-tree alone",
			"an ordered request",
			"a range request",
			"an unrepresentable entry refused",
			"too many keys refused",
			"an expression key refused",
			"a B-tree and a GiST index on one column list installed",
			"two indexes on one column list",
			"a GiST index on a column of few values stated before columns of many values installed",
			"a law request of two blocks",
			"a law request's blocks in another order than an index of its columns"
		] satisfies ReadonlyArray<Reached<IndexFeature>>,
		check: (_, c: Case<IndexFeature>) => (sketch) =>
			Effect.sync(() => {
				const { arrival, planted } = sketch
				const requests = requestsOf(sketch)
				if (planted.kind === "a B-tree and a GiST index on one column list") {
					const created = Arr.filter(
						succeeded(install(plantedRequests(planted))).indexes,
						(x) =>
							x.index.kind === "created" && sameColumns(Arr.map(x.keys, keyField), planted.columns)
					)
					unorderedEqual(
						Arr.map(created, (x) => x.method),
						["btree", "gist"]
					)
					assert.equal(new Set(Arr.map(created, (x) => x.index.name)).size, 2, "two names")
					c.note(`${planted.kind} installed`)
					return
				}
				if (planted.kind === "a GiST index on columns of few and many values") {
					const [gist] = Arr.filter(
						succeeded(install(plantedRequests(planted))).indexes,
						(x) => x.index.kind === "created" && x.method === "gist"
					)
					const keys = Arr.map(defined(gist, "the GiST request's created index").keys, keyField)
					const classOf = (column: string) => defined(valueClass[column], column)
					assert.ok(
						Arr.every(
							keys,
							(k, at) =>
								classOf(k) === "many" || Arr.every(keys.slice(at + 1), (l) => classOf(l) === "few")
						),
						`${Arr.join(keys, ", ")}: every column of few values follows every column of many values`
					)
					const few = Arr.findFirstIndex(planted.columns, (k) => classOf(k) === "few")
					if (
						Option.exists(few, (at) =>
							Arr.some(planted.columns.slice(at + 1), (k) => classOf(k) === "many")
						) &&
						Arr.length(Arr.filter(planted.columns, (k) => classOf(k) === "many")) > 1
					) {
						c.note(
							"a GiST index on a column of few values stated before columns of many values installed"
						)
					}
					return
				}
				if (planted.kind !== "none") {
					c.note(`${planted.kind} refused`)
					refused(install(plantedRequests(planted)), expectedRefusal[planted.kind])
					return
				}
				/** Created indexes are distinct objects of distinct names (identity.accessIndex). */
				const installation: Installation = succeeded(install(requests))
				const created = Arr.filter(installation.indexes, (x) => x.index.kind === "created")
				assert.equal(
					new Set(Arr.map(created, (x) => x.index.name)).size,
					created.length,
					"distinct names"
				)
				const columnsOf = (x: PlannedIndex) => Arr.join(Arr.map(x.keys, keyField), " ")
				if (
					Arr.some(created, (a) =>
						Arr.some(
							created,
							(b) => a !== b && a.relation === b.relation && columnsOf(a) === columnsOf(b)
						)
					)
				) {
					c.note("two indexes on one column list")
				}
				for (const r of requests) {
					const serving = Arr.filter(installation.indexes, (x) => x.requests.includes(r))
					assert.equal(
						serving.length,
						1,
						`one index holds ${r.relation}(${Arr.join(
							r.role === "lawMaintenance"
								? Arr.map(r.blocks.flat(), (k) => k.column.kind)
								: Arr.map(r.keys, (k) => keyTermText(k.column)),
							","
						)})`
					)
					const index = defined(serving[0])
					assert.equal(
						index.relation,
						r.relation,
						`${index.index.name} is of the request's relation`
					)
					const bound = boundColumns(r)
					const blocks = boundBlocks(r)
					const keys = Arr.map(index.keys, keyField)
					assert.ok(
						r.method === "gist" ||
							bound.length === 0 ||
							(index.unique && Arr.every(keys, (k) => bound.includes(k))) ||
							leadsWithBlocks(keys, blocks),
						`${index.index.name}(${Arr.join(keys, ", ")}) leads with the columns ${r.relation}(${Arr.join(
							Arr.map(blocks, (b) => Arr.join(b, " ")),
							"; "
						)}) binds by equality, block by block, or is a unique index all of whose keys it binds`
					)
					if (r.role === "lawMaintenance" && blocks.length > 1) {
						c.note("a law request of two blocks")
						if (
							Arr.some(
								installation.indexes,
								(x) =>
									x.relation === r.relation &&
									sameColumns(Arr.take(Arr.map(x.keys, keyField), bound.length), bound) &&
									!leadsWithBlocks(Arr.map(x.keys, keyField), blocks)
							)
						) {
							c.note("a law request's blocks in another order than an index of its columns")
						}
					}
					const looksUp = r.role === "access" && lookupUses.includes(r.use)
					const keyedBy = (x: PlannedIndex) =>
						x.relation === r.relation &&
						x.index.kind === "installed" &&
						x.unique &&
						(x.method === "btree" || looksUp) &&
						Arr.every(x.keys, (k) => bound.includes(keyField(k)))
					assert.ok(
						r.method === "gist" ||
							index.index.kind === "installed" ||
							!Arr.some(installation.indexes, keyedBy),
						`${r.relation}(${Arr.join(bound, ", ")}) binds a key and lands on an installed index, not on ${index.index.name}`
					)
					c.note(
						index.index.kind === "created"
							? "served by a created index"
							: "served by an installed index"
					)
					if (index.method === "gist" && r.method === "btree") {
						c.note("a GiST key serving a B-tree probe")
						if (keyedBy(index)) {
							c.note("a range key's GiST index serving a lookup of its every key")
						}
					}
					assert.ok(
						r.role !== "access" || r.use !== "membership lookup" || index.method === "btree",
						`${r.relation}(${Arr.join(bound, ", ")}) binds a key by membership and lands on the ${index.method} index ${index.index.name}, whose scan reads the membership as a filter: a B-tree alone searches an array`
					)
					if (
						r.role === "access" &&
						r.use === "membership lookup" &&
						Arr.some(
							installation.indexes,
							(x) =>
								x.relation === r.relation &&
								x.method === "gist" &&
								Arr.every(bound, (b) =>
									Arr.some(Arr.take(x.keys, bound.length), (k) => keyField(k) === b)
								)
						)
					) {
						c.note("a membership lookup, served by a B-tree alone")
					}
					if (r.role === "access" && (r.use === "take seek" || r.use === "page seek")) {
						c.note("an ordered request")
					}
					if (r.role === "access" && (r.use === "range" || r.use === "prefix search")) {
						c.note("a range request")
					}
				}
				for (const index of created) {
					assert.equal(index.unique, false, `${index.index.name} is not unique`)
					assert.ok(
						Arr.every(
							installation.statements,
							(s) => s.kind !== "createIndex" || s.name !== index.index.name || !s.unique
						),
						`${index.index.name} is created by no CREATE UNIQUE INDEX`
					)
					if (index.requests.length > 1) {
						c.note("a created index serving several requests")
					}
				}
				const shuffled = Arr.map(
					Arr.sort(
						Arr.map(requests, (r, i) => ({ r, key: defined(arrival[i]) })),
						Order.mapInput(Order.Number, (x: { readonly key: number }) => x.key)
					),
					({ r }) => r
				)
				const again = succeeded(install(shuffled))
				assert.deepEqual(again.statements, installation.statements)
				assert.deepEqual(
					Arr.map(again.indexes, (x) => [x.object, x.keys, x.requests.length]),
					Arr.map(installation.indexes, (x) => [x.object, x.keys, x.requests.length])
				)
				const reordered = succeeded(install(Arr.map(requests, restated)))
				assert.deepEqual(
					reordered.statements,
					installation.statements,
					"the plan is the same whatever order each request states the columns it binds by equality in"
				)
			}),
		oracle: {
			kind: "specification",
			name: "one index per request, invariance under arrival order, and each planted request's refusal"
		},
		kept: [
			{
				token: ReplayToken(
					"test/unit/physical/indexes.test.ts#theIndexRequestEngineLandsEveryRequestOnExactlyOneIndexPlansAlikeInAnyArrivalOrderAndRefusesWhatItCannotCreate:-:3.0.2.0.0.3.0.0.0.1.0.0.2.0.1.1.0.0.0.1.0.0.2.1.0.3.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0.0.0"
				),
				reason:
					"Event's key lookups of (tenant, unrelated), (tenant, account) and (account, unrelated), three sets no chain covers two of: the plan ordered them by their columns as stated, and the chain cover gave each the lead the one before it left, one plan for each statement of a lookup's columns (the arrival-order law broken at 79fd60c3); the plan compares each block as a set (physical/indexes/engine.ts canonical)",
				since: "2026-11-27"
			},
			{
				token: ReplayToken(
					"test/unit/physical/indexes.test.ts#theIndexRequestEngineLandsEveryRequestOnExactlyOneIndexPlansAlikeInAnyArrivalOrderAndRefusesWhatItCannotCreate:-:2.0.2.0.0.2.0.0.6.1.0.0.2.0.0.2.1.0.6.1.0.0.1.2.3.4.5.0.0.0.0.0.0.0"
				),
				reason: "two seeks on (tenant, created) in directions no one index reads both ways",
				since: "2026-10-29"
			},
			{
				token: ReplayToken(
					"test/unit/physical/indexes.test.ts#theIndexRequestEngineLandsEveryRequestOnExactlyOneIndexPlansAlikeInAnyArrivalOrderAndRefusesWhatItCannotCreate:-:0.0.1.2.3.4.5.5.3.4.0.0.0.0.0.0.0.0"
				),
				reason: "a GiST request on (live, tenant, account), live a boolean stated before two uuids",
				since: "2026-11-15"
			},
			{
				token: ReplayToken(
					"test/unit/physical/indexes.test.ts#theIndexRequestEngineLandsEveryRequestOnExactlyOneIndexPlansAlikeInAnyArrivalOrderAndRefusesWhatItCannotCreate:-:2.1.2.0.1.1.1.0.7.1.0.1.2.1.1.0.1.0.7.1.0.1.0.0.0.0.0.0.0.0.0.0.0.0"
				),
				reason:
					"Booking's take seeks of (room desc, id desc) and (id desc, room desc), arriving in the reverse order (seed 0x465d4349, case 475): the plan holds the two equal, each block a set, so the walk created their indexes in the order they arrived in, and the installation listed them in it, the statements alike; the planned set stands in its one order (physical/indexes/coverage.ts indexOrder)",
				since: "2026-12-05"
			},
			{
				token: ReplayToken(
					"test/unit/physical/indexes.test.ts#theIndexRequestEngineLandsEveryRequestOnExactlyOneIndexPlansAlikeInAnyArrivalOrderAndRefusesWhatItCannotCreate:-:3.0.1.0.0.0.0.1.0.0.1.2.0.0.0.1.0.0.2.0.0.2.0.1.0.0.0.1.0.0.0.0.0.0.0.0.0.0.0.0"
				),
				reason:
					"Event's key lookups of (tenant) and (created) beside a law's probe of the one block {tenant, created} (seed 0x691c058a, case 104, drawn against the plan left in arrival order): the chain cover (ir/chains.ts fewestSharingGroups) puts the law's set in a chain with one of the two lookups' and leaves the other its own index, either cover as few, so the order it meets them in decides which; arriving as tenant, created, law, the walk planned (tenant, created) and (created), and as created, law, tenant, (created, tenant) and (tenant). The plan's canonical order (physical/indexes/engine.ts canonical) is the walk's order whatever order the requests arrive in, the one witness of it, which the fix of 28ef03b0 (the set's one order after the walk) left with none",
				since: "2026-12-08"
			}
		],
		kills: [
			{
				file: "packages/engine/src/physical/indexes/coverage.ts",
				original: '\t\tcase "membership":\n\t\t\treturn membershipPlacements(keys)\n',
				replacement: '\t\tcase "membership":\n\t\t\treturn equalityPlacements(keys, columns)\n',
				why: "A lookup binding a key by membership lands on a GiST index led by its keys, whose scan reads `= ANY` as a filter (amsearcharray false): serving's probe of DatetimePl bound bool IN (0, 1, 0) beside a range's equality, read through the GiST index of (pg_create_physical_replication_slot, range_40, tick_0, fixed_0, bool), bool outside its index condition (Law 2)."
			},
			{
				file: "packages/engine/src/physical/indexes/coverage.ts",
				original:
					'\t\t{ kind: "keyed", method: "btree", within: keys },\n\t\t{ kind: "keyed", method: "gist", within: keys },\n',
				replacement: '\t\t{ kind: "keyed", method: "btree", within: keys },\n',
				why: "A lookup binding every key of a range key is served by no unique GiST index, a key's B-tree alone: Booking's lookup of (room, during), an insert's probe of its fact at its key, creates a B-tree of its own beside the key's GiST index, which finds at most one row there, and an installation whose served workload never read so refuses the write's served compile as UninstalledIndex (test/pg/world-model/rules.test.ts's witness at 09fc4a2b, which its floor stream no longer draws)."
			},
			{
				file: "packages/engine/src/physical/indexes/coverage.ts",
				original: "\t\t\t\t? lawPlacements(blocks, keys, request.fixed, columns)",
				replacement: "\t\t\t\t? equalityPlacements(keys, columns)",
				why: "A law's request is placed as one block of every column it binds, as a workload's equality lookup is, so a probe of two blocks, a unit-local law's whose unit's key leads, lands on an index that holds its columns in another block order: the equality lookup's index of Event (tenant, account) serves the probe of (account; tenant), and the property fails."
			},
			{
				file: "packages/engine/src/ir/chains.ts",
				original: "\t\t\tif (!sameSet(same)(keys.slice(at, at + block.length), block)) {",
				replacement: "\t\t\tif (!block.every((k) => keys.some((l) => same(l, k)))) {",
				why: "An index serves a block of a request's columns wherever it holds them, not only as its leading run: a lookup lands on an index that holds its columns after one it leaves unbound, which reads every row of that column's values and filters the rest."
			},
			{
				file: "packages/engine/src/physical/indexes/engine.ts",
				original: "\t\t\t\t: [rowed.key],\n\t\tunique: false,",
				replacement: "\t\t\t\t: [rowed.key],\n\t\tunique: true,",
				why: "A created index is unique."
			},
			{
				file: "packages/engine/src/physical/indexes/engine.ts",
				original: "\t\t\t.toSorted((x, y) => indexOrder(x.installed, y.installed))\n",
				replacement: "\t\t\t.toSorted(() => 0)\n",
				why: "The planned indexes stand in the order the walk created them in, as they did before the kept case of Booking's two seeks: arriving in the reverse order, they list their indexes in the reverse order."
			},
			{
				file: "packages/engine/src/physical/indexes/engine.ts",
				original: "\t\trequest.relation,\n\t\tmethod,",
				replacement: '\t\trequest.relation,\n\t\t"btree",',
				why: "An index is named as a B-tree whatever its method."
			},
			{
				file: "packages/engine/src/physical/indexes/engine.ts",
				original:
					'\tgist: (place, columns) =>\n\t\tcombineAll([\n\t\t\tmapInput(compareBooleans, (k: IndexKey) => columns.holds(k.column) === "few"),\n\t\t\tmapInput(compareNumbers, place),\n\t\t\tkeyOrder\n\t\t])',
				replacement: "\tgist: (place) => combineAll([mapInput(compareNumbers, place), keyOrder])",
				why: "A GiST index's columns of few values are no longer placed after its columns of many values: its keys keep the heading's order (physical/indexes/engine.ts withinBlock)."
			},
			{
				file: "packages/engine/src/physical/indexes/engine.ts",
				original: "\tbtree: (place) => combineAll([mapInput(compareNumbers, place), keyOrder]),",
				replacement: "\tbtree: () => () => 0,",
				why: "A B-tree's block keeps the order its creating request stated it in, as before: a request restated with its equality columns reversed creates an index of another order, two indexes on one block lead differently, and the plan is no longer one whatever order a request states its columns in."
			},
			{
				file: "packages/engine/src/physical/indexes/engine.ts",
				original: "\t\t\t.toSorted(canonical)\n",
				replacement: "",
				why: "The engine plans its requests in the order they arrive, not in their canonical order (indexes/engine.ts planIndexes); the arrival-order invariance fails."
			},
			{
				file: "packages/engine/src/physical/indexes/engine.ts",
				original: "\t\tconst plan = requests\n",
				replacement:
					'\t\tconst plan = requests.filter((a) => a.request.role === "lawMaintenance")\n',
				why: "The engine plans no access index, only law probes: a read's request lands on no index. Moved here from test/pg/bench/gates.test.ts's query gates, which left the test tiers for `pnpm bench`."
			},
			{
				file: "packages/engine/src/physical/indexes/engine.ts",
				original: "\t\tconst plan = requests\n",
				replacement:
					'\t\tconst plan = requests.filter((a) => a.request.role !== "lawMaintenance")\n',
				why: "The engine plans no law probe index: a law's request lands on no index. Moved here from test/pg/bench/gates.test.ts's write and law gates, which left the test tiers for `pnpm bench`."
			}
		]
	})

type ShelfFeature =
	| "the lesser key stated first"
	| "the lesser key stated second"
	| "a primary key beside a lesser key"

/**
 * A request two key indexes serve alike lands on the one its content puts first (physical/indexes/coverage.ts hostOrder),
 * its relation's primary key before another key, then the fewest keys, then its keys by name, whichever order the keys'
 * statements stand in: over a shelf's two keys of b and a drawn column, stated in either order, its equality lookup on
 * b lands on the key of the lesser column, or on the primary key where the key of the greater column is the shelf's
 * primary key, and the installation is one in both orders. Where the keys stand among the owned statements is their
 * identity digests' order, which no meaning fixes, so a request that took the first serving key moved with it.
 *
 * Its budget is the runner's: a new property, with no suite before it to carry a count from.
 */
export const aRequestTwoKeysServeLandsOnTheKeyItsContentPutsFirstWhicheverOrderTheirStatementsStandIn =
	property.explore(shelfGen, {
		needs: {},
		situations: [
			"the lesser key stated first",
			"the lesser key stated second",
			"a primary key beside a lesser key"
		] satisfies ReadonlyArray<Reached<ShelfFeature>>,
		check: (_, c: Case<ShelfFeature>) => (shelf) =>
			Effect.sync(() => {
				const installation = succeeded(installShelf(shelf))
				const [first, second] = shelf.seconds
				const { lesser, greater } = shelfColumnsOf(shelf)
				const host = shelf.primary ? greater : lesser
				const hosts = Arr.filter(installation.indexes, (x) =>
					Arr.some(
						x.requests,
						(r) => r.relation === shelfLookup.relation && r.role === shelfLookup.role
					)
				)
				assert.deepEqual(
					Arr.map(hosts, (x) => Arr.map(x.keys, keyField)),
					[["b", host]],
					`the lookup on b lands on the key (b, ${host}) of (b, ${first}) and (b, ${second}), the primary key (b, ${greater}) where it is one`
				)
				const again = succeeded(installShelf({ ...shelf, flipped: !shelf.flipped }))
				assert.deepEqual(again.statements, installation.statements)
				assert.deepEqual(
					Arr.map(again.indexes, (x) => [x.object, x.keys, x.requests.length]),
					Arr.map(installation.indexes, (x) => [x.object, x.keys, x.requests.length])
				)
				c.note(
					shelf.primary
						? "a primary key beside a lesser key"
						: (lesser === first) !== shelf.flipped
							? "the lesser key stated first"
							: "the lesser key stated second"
				)
			}),
		oracle: {
			kind: "specification",
			name: "the serving primary key, else the serving key of the lesser column, and one installation in either order of the keys' statements"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/physical/indexes/coverage.ts",
				original:
					"\tmapInput(compareNumbers, (c: InstalledIndex) => c.keys.length),\n\tmapInput(listOrder(keyOrder), (c: InstalledIndex) => c.keys),\n\tmapInput(compareStrings, (c: InstalledIndex) => c.ref.name.name)\n",
				replacement: "",
				why: "A planned set's one order is its indexes' relations alone (physical/indexes/coverage.ts indexOrder), so the keys stand in the order the plan met them in and the request lands on the first serving key in the order the keys' statements stand in, their identity digests', so which of two keys hosts it is no matter of what either is."
			}
		]
	})

type RackFeature =
	| "seeks ascending on both columns"
	| "seeks descending on both columns"
	| "seeks in opposite directions on their two columns"

/**
 * A plan stands its indexes in one order and lands a request on one of them whatever order it created them in
 * (physical/indexes/coverage.ts indexOrder, hostOrder): over a rack's two take seeks of one pair of columns in opposite
 * orders, which the plan holds equal, so the walk creates their indexes in the order the seeks arrive in, and an equality
 * lookup on the pair, which both indexes serve, the installation of the three reads in one order and in its reverse plans
 * the same statements and the same indexes in the same order, each with the same reads, the index set the snapshot
 * records alike, and the lookup lands on the index its content puts first, led by the lesser column, in both. By the
 * order the walk created them in, the installation listed its indexes and the snapshot recorded them in the order two
 * such seeks of Booking arrived in (the arrival-order property's seed 0x465d4349, case 475), and a request two created
 * indexes served landed on the one created first, so an unrelated read installed beside them moved 52 of Node's index
 * scans in 38 law functions of qti-pie's to another index of Node's, its indexes and reads unchanged (census FOUND
 * ADVICE-ORDER).
 *
 * Its budget is the runner's: a new property, with no suite before it to carry a count from.
 */
export const aPlanStandsItsIndexesInOneOrderAndLandsALookupTwoOfThemServeOnOneWhicheverOfTheSeeksCreatingThemArrivesFirst =
	property.explore(rackGen, {
		needs: {},
		situations: [
			"seeks ascending on both columns",
			"seeks descending on both columns",
			"seeks in opposite directions on their two columns"
		] satisfies ReadonlyArray<Reached<RackFeature>>,
		check: (_, c: Case<RackFeature>) => (rack) =>
			Effect.sync(() => {
				const [xDir, yDir] = rack.dirs
				c.note(
					xDir !== yDir
						? "seeks in opposite directions on their two columns"
						: xDir === "asc"
							? "seeks ascending on both columns"
							: "seeks descending on both columns"
				)
				const { seeks, lookup } = rackReads(rack)
				const reads = [...seeks, lookup]
				const names = ["the first seek", "the second seek", "the lookup"] as const
				const arrived = Arr.map(
					Arr.sort(
						Arr.map(reads, (r, i) => ({ r, place: defined(rack.arrival[i]) })),
						Order.mapInput(Order.Number, (x: { readonly place: number }) => x.place)
					),
					({ r }) => r
				)
				const [lesser, greater] = Arr.sort(rack.pair, Order.String)
				const keysOf = (x: PlannedIndex) => Arr.map(x.keys, keyField)
				const planned = (requests: ReadonlyArray<IndexRequest>): Installation => {
					const installation: Installation = succeeded(installRack(requests))
					unorderedEqual(
						Arr.map(
							Arr.filter(installation.indexes, (x) => x.index.kind === "created"),
							keysOf
						),
						[
							[defined(lesser), defined(greater)],
							[defined(greater), defined(lesser)]
						]
					)
					assert.deepEqual(
						Arr.map(
							Arr.filter(installation.indexes, (x) => x.requests.includes(lookup)),
							keysOf
						),
						[[defined(lesser), defined(greater)]],
						`the lookup on (${lesser}, ${greater}) lands on the index led by ${lesser}, the reads arriving as ${Arr.join(
							Arr.map(requests, (r) => names[reads.indexOf(r)] ?? "another read"),
							", "
						)}`
					)
					return installation
				}
				const once = planned(arrived)
				const again = planned(Arr.reverse(arrived))
				assert.deepEqual(again.statements, once.statements)
				const listed = (installation: Installation) =>
					Arr.map(installation.indexes, (x) => [
						x.index.name,
						keysOf(x),
						Arr.sort(
							Arr.map(x.requests, (r) => reads.indexOf(r)),
							Order.Number
						)
					])
				assert.deepEqual(
					listed(again),
					listed(once),
					"the indexes stand in one order, each with the same reads, whichever seek arrives first"
				)
				assert.deepEqual(
					Arr.map(again.indexSet.indexes, (x) => x.ref.name.name),
					Arr.map(once.indexSet.indexes, (x) => x.ref.name.name),
					"the index set the snapshot records stands in one order whichever seek arrives first"
				)
			}),
		oracle: {
			kind: "specification",
			name: "one plan, its indexes in one order, in an arrival order and its reverse, and the lookup on the index led by the lesser column"
		},
		kept: [
			{
				token: ReplayToken(
					"test/unit/physical/indexes.test.ts#aPlanStandsItsIndexesInOneOrderAndLandsALookupTwoOfThemServeOnOneWhicheverOfTheSeeksCreatingThemArrivesFirst:7.0:0.0.0.0.0.0"
				),
				reason:
					"seeks of (c asc, d asc) and (d asc, c asc) and a lookup on (c, d), installed in that order and in its reverse (the floor stream, seed 0x62a165eb, case 0): the walk created the seeks' indexes in the order they arrived in and the lookup landed on the one created first, (d, c) in the reverse order; a request two created indexes serve lands on the one their one order puts first (physical/indexes/coverage.ts hostOrder)",
				since: "2026-12-05"
			}
		],
		kills: [
			{
				file: "packages/engine/src/physical/indexes/engine.ts",
				original:
					"\t\t\tconst candidate = host === undefined ? undefined : placed[host.at]?.candidate\n",
				replacement:
					"\t\t\tconst candidate =\n\t\t\t\thost === undefined ? undefined : candidates.find((c) => serves(c.index, entry))\n",
				why: "A request lands on the serving index the plan created first, as it did before this property: the lookup lands on the index of the seek that arrived first, in one arrival order on the pair and in its reverse on its reverse."
			}
		]
	})

type CoverFeature =
	| "the lookup reading d, which the set's first index holds"
	| "the lookup reading e, which the set's second index holds"

/**
 * A read two indexes serve alike lands on the one holding every column it reads (physical/indexes/coverage.ts hostOrder,
 * sql/index-ref.ts onlyIndex): a read through it is an index-only scan, which fetches no heap row, where a read through
 * the other fetches the heap row of every entry it reads, so coverage comes before the set's one order, which breaks the
 * last ties alone. Over a cover's two take seeks of (c, d) and of (c, e), whose indexes the plan creates, and an equality
 * lookup on c reading c and d or c and e, in every order of the three reads' arrival, the lookup resolved with the
 * columns it reads lands on the index of (c, the other column it reads), which holds them, and resolved with none, as
 * planning lands it, on (c, d), the set's first. While the set's one order broke that tie alone (28ef03b0), a read only
 * the second of two created indexes held landed on the first, so 15 validations of qti-pie's migration data steps, 9 of
 * pantry's and 6 of ledger's, read Node through an index scan where they had read it through an index-only one (census
 * LANDING-COVERAGE).
 *
 * The box is exhausted: the column the lookup reads beside c, d or e, by each of the six orders of the three reads'
 * arrival.
 */
export const aReadTwoIndexesServeAlikeLandsOnTheOneHoldingEveryColumnItReadsInEveryArrivalOrder =
	property.exhaust(finite(coverGen), {
		box: "the column the lookup reads beside c, d or e, by each order of the three reads' arrival",
		needs: {},
		situations: [
			"the lookup reading d, which the set's first index holds",
			"the lookup reading e, which the set's second index holds"
		] satisfies ReadonlyArray<Reached<CoverFeature>>,
		check: (_, c: Case<CoverFeature>) => (cover: Cover) =>
			Effect.sync(() => {
				c.note(
					cover.read === "d"
						? "the lookup reading d, which the set's first index holds"
						: "the lookup reading e, which the set's second index holds"
				)
				const { arrived, lookup, needs } = coverReads(cover)
				const installation: Installation = succeeded(installRack(arrived))
				const keysOf = (x: PlannedIndex | InstalledIndex) =>
					Arr.join(Arr.map(x.keys, keyField), ", ")
				unorderedEqual(
					Arr.map(
						Arr.filter(installation.indexes, (x) => x.index.kind === "created"),
						keysOf
					),
					["c, d", "c, e"]
				)
				const named = (keys: string) =>
					Option.getOrThrowWith(
						Arr.findFirst(installation.indexSet.indexes, (x) => keysOf(x) === keys),
						() => new Error(`Rack's created index of (${keys})`)
					).ref.name.name
				const landed = installation.resolve.index(lookup, needs)
				assert.equal(
					landed.name.name,
					named(`c, ${cover.read}`),
					`the lookup on c reading (${Arr.join(needs, ", ")}) lands on the index of (c, ${cover.read}), which holds them`
				)
				assert.ok(
					onlyIndex(landed, needs),
					`a read of (${Arr.join(needs, ", ")}) through the index it lands on is index-only`
				)
				assert.equal(
					installation.resolve.index(lookup, undefined).name.name,
					named("c, d"),
					"the lookup on c resolved with no columns it reads, as planning lands it, lands on the set's first index, (c, d)"
				)
			}),
		oracle: {
			kind: "specification",
			name: "of two indexes serving a read alike, the one holding every column it reads, and the set's first where no columns are given"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/physical/indexes/coverage.ts",
				original:
					"\t\tmapInput(\n\t\t\tcompareBooleans,\n\t\t\t(c: InstalledIndex) => needs !== undefined && !onlyIndex(c.ref, needs)\n\t\t),\n",
				replacement: "",
				why: "A landing reads no read's columns, as it did at 28ef03b0: the set's one order breaks the tie alone, and the lookup reading e lands on (c, d), which holds no e, in every arrival order."
			}
		]
	})

/**
 * A bitmap read is read through its search's landing exactly where no other index of its relation is a path of it
 * (physical/indexes/coverage.ts pinnedIn, sql/plan.ts resolvePlan), and whole else. Its advice, BITMAP_HEAP_SCAN, names
 * no index (contrib/pg_plan_advice/README, its section "Scan Advice"), so PostgreSQL's costs choose its bitmap among
 * every bitmap path of the read, ANDed or alone (indxpath.c create_index_paths, choose_bitmap_and), and those are its
 * landing's alone where its search's columns are keys of no index but its landing, at any key column
 * (match_clauses_to_index), no index stores every column the read reads, whose full scan is then an index-only path of
 * it (check_index_only), and no index is partial, whose full scan is a path wherever the read's conditions imply its
 * predicate (predtest.c). Over a search of Rack's c: beside a lookup of d, its own index alone keying c, pinned; beside
 * a take seek whose index of (e, c) keys c past its first, whole; reading c alone, which c's index stores, whole;
 * beside a partial index of e, whole.
 *
 * The box is exhausted: its four places.
 */
export const aBitmapReadIsReadThroughItsSearchsLandingExactlyWhereNoOtherIndexOfItsRelationIsAPathOfIt =
	property.exhaust(finite(pinGen), {
		box: "a search of Rack's c in each of four places",
		needs: {},
		situations: [
			"a search keyed by its own index alone",
			"a search's column keyed past its first by a second index",
			"a search the read reads alone, which its index stores",
			"a partial index on the relation"
		] satisfies ReadonlyArray<Reached<PinFeature>>,
		check: (_, c: Case<PinFeature>) => (pin: Pin) =>
			Effect.sync(() => {
				c.note(pin.place)
				const installation: Installation = succeeded(installRack([pin.search, ...pin.beside]))
				const read = `the search of (${Arr.join(boundColumns(pin.search), ", ")}) reading (${Arr.join(
					pin.needs,
					", "
				)}), where ${pin.place},`
				assert.equal(
					installation.resolve.pinned(pin.search, pin.needs),
					pin.pinned,
					`${read} is ${pin.pinned ? "" : "not "}pinned to its landing`
				)
				assert.deepEqual(
					Arr.map(
						Arr.flatMap(resolvePlan(pinPlan(pin), installation.resolve).levels, levelItems),
						(item) => item.scan.kind
					),
					[pin.pinned ? "bitmap" : "seq"],
					`${read} is read ${pin.pinned ? "through its bitmap" : "whole"}`
				)
			}),
		oracle: {
			kind: "specification",
			name: "PostgreSQL's bitmap paths of each place's read (indxpath.c), its search's landing's alone or not"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/physical/indexes/coverage.ts",
				original: "\t\tkeyed.length === 1 &&\n",
				replacement: "\t\tkeyed.length >= 1 &&\n",
				why: "A bitmap read pinned whatever other index keys its search's column: the index of (e, c) is a bitmap path of the search of c beside its landing on (c) (match_clauses_to_index), which PostgreSQL's costs may choose, and the read is held to a bitmap its advice does not pin."
			},
			{
				file: "packages/engine/src/physical/indexes/coverage.ts",
				original:
					"\t\tindex.keys.some((k) => requestColumns(request).some((c) => sameColumn(c, k.column)))\n",
				replacement:
					"\t\tindex.keys.slice(0, 1).some((k) => requestColumns(request).some((c) => sameColumn(c, k.column)))\n",
				why: "A search's column held keyed only by an index it leads: the index of (e, c) keys c past its first, which PostgreSQL matches the search's condition at all the same (match_clauses_to_index), and the read is held to its landing's bitmap where that index's is a path of it."
			},
			{
				file: "packages/engine/src/physical/indexes/coverage.ts",
				original:
					"\t\tstanding.every((index) => index.predicate === undefined && !onlyIndex(index.ref, needs))\n",
				replacement: "\t\tstanding.every((index) => !onlyIndex(index.ref, needs))\n",
				why: "A partial index held no path of the read: PostgreSQL scans one whole for a bitmap wherever the read's conditions imply its predicate, which coverage proves nothing of, and the read is held to its landing's bitmap beside Rack's partial index of e."
			},
			{
				file: "packages/engine/src/physical/indexes/coverage.ts",
				original:
					"\t\tstanding.every((index) => index.predicate === undefined && !onlyIndex(index.ref, needs))\n",
				replacement: "\t\tstanding.every((index) => index.predicate === undefined)\n",
				why: "An index storing every column the read reads held no path of it: an index-only scan of (c) whole answers the search of c that reads c alone (check_index_only), and the read is held to its bitmap."
			},
			{
				file: "packages/engine/src/sql/plan.ts",
				original: '\t\t\t\t\t: { kind: "seq" }\n',
				replacement:
					'\t\t\t\t\t: { kind: "bitmap", index, bound: scan.bound, loose: scan.loose, needs: scan.needs }\n',
				why: "A bitmap read resolved to its bitmap whatever its pin: the plan states its search's landing where PostgreSQL's costs choose among every bitmap path of it, the index of (e, c)'s, a full scan of (c), a partial index's."
			}
		]
	})

type SuperkeyFeature =
	| "a superkey seek on a key of one column"
	| "a superkey seek on a key of two columns"
	| "a superkey seek binding a column beyond its key"
	| "a superkey seek ordering by two columns"

/**
 * A superkey seek, a take or page seek whose equalities bind every key of a unique index, lands on that index and the
 * engine creates none for it (physical/indexes/engine.ts orderedPlacements): at most one row answers it, which is in
 * every order, so an index of its own would lead with the key's columns beside the key's index, which a lookup binding
 * the key ties with. Over Event's key of one column and Ledger's of two, each seek binding the key's columns and drawn
 * others in a drawn order, then ordering by one or two of the rest in drawn directions.
 *
 * Its budget is the runner's: a new property, with no suite before it to carry a count from.
 */
export const aSuperkeySeekLandsOnItsKeyAndTheEngineCreatesNoIndexForIt = property.explore(
	superkeySeekGen,
	{
		needs: {},
		situations: [
			"a superkey seek on a key of one column",
			"a superkey seek on a key of two columns",
			"a superkey seek binding a column beyond its key",
			"a superkey seek ordering by two columns"
		] satisfies ReadonlyArray<Reached<SuperkeyFeature>>,
		check: (_, c: Case<SuperkeyFeature>) => (seek) =>
			Effect.sync(() => {
				const request = superkeySeekRequest(seek)
				const installation = succeeded(install([request]))
				const key = superkeyOf(seek)
				assert.deepEqual(
					Arr.map(
						Arr.filter(installation.indexes, (x) => x.requests.includes(request)),
						(x) => ({ kind: x.index.kind, unique: x.unique, keys: Arr.map(x.keys, keyField) })
					),
					[{ kind: "installed", unique: true, keys: [...key] }],
					`the seek on ${seek.relation}(${Arr.join(seek.fixed, ", ")}) lands on its key (${Arr.join(key, ", ")})`
				)
				assert.deepEqual(
					Arr.map(
						Arr.filter(
							installation.indexes,
							(x) => x.index.kind === "created" && x.relation === seek.relation
						),
						(x) => x.index.name
					),
					[],
					`no index of ${seek.relation} is created for the seek`
				)
				c.note(
					key.length === 1
						? "a superkey seek on a key of one column"
						: "a superkey seek on a key of two columns"
				)
				if (seek.fixed.length > key.length) {
					c.note("a superkey seek binding a column beyond its key")
				}
				if (seek.ordered.length > 1) {
					c.note("a superkey seek ordering by two columns")
				}
			}),
		oracle: {
			kind: "specification",
			name: "the seek on its key's index, and no index created for it"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/physical/indexes/coverage.ts",
				original:
					'\t\tothers: isNonEmpty(bound) ? [{ kind: "keyed", method: "btree", within: bound }] : []\n',
				replacement: "\t\tothers: []\n",
				why: "A superkey seek is served only by an index leading with its keys in order, so it creates one leading with the key's columns beside the key's own index, which a lookup binding the key ties with (test/pg/physical/serving.ts, empty as installed)."
			},
			{
				file: "packages/engine/src/physical/indexes/engine.ts",
				original:
					"\t\t\t\treturn relation === a.request.relation\n\t\t\t\t\t? a\n\t\t\t\t\t: { request: { ...a.request, relation }, askedBy: a.askedBy }\n",
				replacement: "\t\t\t\treturn { request: { ...a.request, relation }, askedBy: a.askedBy }\n",
				why: "Every request planned as a copy, an alias's or not, as yonvslxs's canonical aliases planned them: the index a request lands on holds a copy of it, and no reader of the plan finds the request it asked among any index's (red at e42937e8b: the seek on Event(id) landed on no index)."
			}
		]
	}
)

/**
 * Every access request resolves, by what it asks, to the index it landed on (physical/indexes/engine.ts planIndexes
 * `resolve`, resolverOf, physical/indexes/ref.ts IndexRef): over the engine's drawn requests, a copy of each, which no
 * index's requests hold, resolves to the index whose requests hold the request itself, by its schema-qualified name, its
 * access method, the columns it stores, one for each of its keys, and whether it returns them, which a B-tree and a GiST
 * index over no network column do and an HNSW index never does. Resolution reads the installation's indexes, never the
 * requests they were planned from: a read by Ledger's key, which no request asks, resolves to that key's index, and a
 * request no index serves, one by a column of Event's that is none or by Ledger's `amount`, which no index leads,
 * resolves to none: the resolver refuses it as an internal compiler error, never naming an index that does not serve
 * it.
 *
 * Its budget is the runner's: a new property, with no suite before it to carry a count from.
 */
export const everyAccessRequestResolvesByWhatItAsksToTheIndexItLandedOn = property.explore(
	engineGen,
	{
		needs: {},
		situations: [
			"a request resolved to an installed index",
			"a request resolved to a created index",
			"a request resolved to a GiST index",
			"a request resolved to an HNSW index"
		] satisfies ReadonlyArray<Reached<ResolveFeature>>,
		check: (_, c: Case<ResolveFeature>) => (sketch) =>
			Effect.sync(() => {
				const requests = requestsOf(sketch)
				const installation = succeeded(install(requests))
				for (const r of requests) {
					if (r.role !== "access") {
						continue
					}
					const host = defined(
						Arr.findFirst(installation.indexes, (x) => x.requests.includes(r)).pipe(
							Option.getOrUndefined
						),
						`the index ${r.relation}'s request landed on`
					)
					const ref = installation.resolve.index({ ...r, keys: [...r.keys] }, undefined)
					assert.deepEqual(
						{
							name: ref.name.name,
							method: ref.method,
							stores: ref.stores.length,
							returns: ref.returns
						},
						{
							name: host.index.name,
							method: host.method,
							stores: host.keys.length,
							returns: returnsOver(host.method)
						},
						`a copy of the ${r.use} of ${r.relation} resolves to ${host.index.name}`
					)
					c.note(
						host.index.kind === "installed"
							? "a request resolved to an installed index"
							: "a request resolved to a created index"
					)
					if (host.method === "gist") {
						c.note("a request resolved to a GiST index")
					}
					if (host.method === "hnsw") {
						c.note("a request resolved to an HNSW index")
					}
				}
				const key = defined(
					Option.getOrUndefined(
						Arr.findFirst(
							installation.indexes,
							(x) =>
								x.index.name === installation.resolve.index(unplannedKeyRead, undefined).name.name
						)
					),
					"the index Ledger's key read resolves to"
				)
				assert.ok(
					key.index.kind === "installed" &&
						key.unique &&
						sameColumns(Arr.map(key.keys, keyField), ["account", "entry"]),
					`a read by Ledger's key, which no request asks, resolves to its key's index, not ${key.index.name}`
				)
				assert.throwsAny(
					() => installation.resolve.index(unplannedRequest, undefined),
					"a request by a column its relation does not hold resolves to none"
				)
				assert.throwsAny(
					() => installation.resolve.index(unservedRead, undefined),
					"a request no index of its relation serves resolves to none"
				)
			}),
		oracle: {
			kind: "specification",
			name: "each request's own landing, read off the plan's indexes, and a refusal of a request never planned"
		},
		kept: [],
		kills: [
			{
				file: "packages/engine/src/physical/indexes/coverage.ts",
				original:
					"\tconst table = Object.hasOwn(hosts.set.relations, relation)\n\t\t? hosts.set.relations[relation]\n\t\t: undefined\n",
				replacement: "\tconst table = Object.values(hosts.set.relations)[0]\n",
				why: "A request resolved on the table of the first relation an index is on, whatever its own: a request of another relation states columns that table does not hold, or holds otherwise, and a copy of it names no index or one that does not serve it."
			},
			{
				file: "packages/engine/src/physical/indexes/engine.ts",
				original: "\t\t\t\tname: { schema: target.schema, name: index.index.name },",
				replacement: "\t\t\t\tname: { schema: target.schema, name: index.relation },",
				why: "An index named by its table: the advice a plan prints names a relation where it names an index, which pg_plan_advice cannot match."
			},
			{
				file: "packages/engine/src/physical/indexes/engine.ts",
				original: '\t\tcase "btree":\n\t\t\treturn true\n\t\tcase "gist":',
				replacement: '\t\tcase "btree":\n\t\t\treturn false\n\t\tcase "gist":',
				why: "A B-tree held to return nothing: no read through one is ever an index-only scan, though every column it needs is stored."
			},
			{
				file: "packages/engine/src/physical/indexes/coverage.ts",
				original: "\tconst host = hostIn(hosts, covered.value, needs)\n",
				replacement: "\tconst host = [...hosts.byRelation.values()][0]?.[0]\n",
				why: "Every request resolved to the installation's first index: a request it does not serve names it all the same, and one no index serves names an index."
			}
		]
	}
)
