/**
 * The history invariant's law (test/support/history-invariant.ts historyProblems) fails a call whose cost grows with
 * its unit's history and passes one whose page state alone differs: over two costs of one call, fresh and grown, each a
 * case below. It fails a sequential scan whose heap blocks grew (dead versions the history left, which seq_tup_read
 * never counts), a tuple read through an index past the fresh call's, a logical WAL record more, and index blocks past
 * the descents times the levels gained and the split pages; it passes heap blocks an index fetch read on pages history
 * placed, an update that turned from HOT to not, a heap insert that began a page, and index blocks within the derived
 * allowance.
 *
 * Space: exhausted, the cases below. Oracle: the specification, each case's moved keys.
 */
import { assert } from "@bjornpagen/testing/assert"
import { finite, element } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Record as Rec } from "effect"
import { type CallCost, historyProblems } from "#test/support/history-invariant.ts"

/** A cost of counts, WAL records by `relation rmgr type` and index levels, as a call's would be read. */
const cost = (
	counts: Readonly<Record<string, number>>,
	wal: Readonly<Record<string, number>>,
	levels: Readonly<Record<string, number>>
): CallCost => ({
	statements: 3,
	counts: new Map(Rec.toEntries(counts)),
	wal: new Map(Rec.toEntries(wal)),
	levels: new Map(
		Arr.map(Rec.toEntries(levels), ([index, level]) => [index, { level, table: "t" }] as const)
	)
})

/** A case: its name, the fresh and grown costs of one call, and the keys the law names as moved. */
interface LawCase {
	readonly name: string
	readonly fresh: CallCost
	readonly grown: CallCost
	readonly moved: ReadonlyArray<string>
}

const cases: Arr.NonEmptyReadonlyArray<LawCase> = [
	{
		name: "a sequential scan over the dead versions history left",
		fresh: cost({ "t seq_scan": 1, "t seq_tup_read": 3, "t heap_blks": 1 }, {}, {}),
		grown: cost({ "t seq_scan": 1, "t seq_tup_read": 3, "t heap_blks": 4 }, {}, {}),
		moved: ["t heap_blks"]
	},
	{
		name: "heap blocks an index fetch read on pages history placed",
		fresh: cost(
			{ "t idx_scan": 1, "t heap_blks": 1, "i idx_scan": 1, "i idx_tup_read": 3, "i idx_blks": 1 },
			{},
			{ i: 0 }
		),
		grown: cost(
			{ "t idx_scan": 1, "t heap_blks": 3, "i idx_scan": 1, "i idx_tup_read": 3, "i idx_blks": 2 },
			{},
			{ i: 1 }
		),
		moved: []
	},
	{
		name: "index entries read past the fresh call's",
		fresh: cost({ "i idx_scan": 1, "i idx_tup_read": 3, "i idx_blks": 1 }, {}, { i: 0 }),
		grown: cost({ "i idx_scan": 1, "i idx_tup_read": 300, "i idx_blks": 2 }, {}, { i: 1 }),
		moved: ["i idx_tup_read"]
	},
	{
		name: "index blocks past the descents times the levels gained",
		fresh: cost({ "i idx_scan": 1, "i idx_tup_read": 1, "i idx_blks": 1 }, {}, { i: 0 }),
		grown: cost({ "i idx_scan": 1, "i idx_tup_read": 1, "i idx_blks": 5 }, {}, { i: 1 }),
		moved: ["i idx_blks"]
	},
	{
		name: "index blocks a leaf split and its downlink read",
		fresh: cost(
			{ "t n_tup_ins": 1, "i idx_blks": 1 },
			{ "t Heap INSERT": 1, "i Btree INSERT_LEAF": 1 },
			{ i: 0 }
		),
		grown: cost(
			{ "t n_tup_ins": 1, "i idx_blks": 4 },
			{ "t Heap INSERT": 1, "i Btree SPLIT_L": 1, "i Btree INSERT_UPPER": 1 },
			{ i: 1 }
		),
		moved: []
	},
	{
		name: "an update that turned from HOT to not, and a heap insert that began a page",
		fresh: cost(
			{ "t n_tup_upd": 1, "t n_tup_hot_upd": 1, "t n_tup_ins": 1 },
			{ "t Heap HOT_UPDATE": 1, "t Heap INSERT": 1 },
			{}
		),
		grown: cost(
			{ "t n_tup_upd": 1, "t n_tup_hot_upd": 0, "t n_tup_ins": 1 },
			{ "t Heap UPDATE": 1, "t Heap INSERT+INIT": 1 },
			{}
		),
		moved: []
	},
	{
		name: "a heap insert past the fresh call's",
		fresh: cost({ "t n_tup_ins": 1 }, { "t Heap INSERT": 1 }, {}),
		grown: cost({ "t n_tup_ins": 301 }, { "t Heap INSERT": 301 }, {}),
		moved: ["t n_tup_ins", "t Heap INSERT"]
	}
]

/** The law names exactly each case's moved keys. */
export const theHistoryLawNamesExactlyTheCountsHistoryMoved = property.exhaust(
	finite((source): LawCase => source.draw(element(cases))),
	{
		box: "a sequential scan over dead versions, index fetches, index entries and blocks, splits, HOT and page-beginning inserts",
		needs: {},
		situations: [],
		check: () => (c: LawCase) =>
			Effect.sync(() => {
				const named = Arr.map(historyProblems("call", c.fresh, c.grown), (p) => p.key)
				assert.deepEqual(named, [...c.moved], c.name)
			}),
		oracle: { kind: "specification", name: "each case's moved keys" },
		show: (c) => c.name,
		kept: [],
		kills: [
			{
				file: "test/support/history-invariant.ts",
				original: '\treturn counter === "heap_blks"\n',
				replacement: '\treturn counter === "heap_blks_never"\n',
				why: "A table's heap blocks go uncompared where the call scans it sequentially: a scan over the dead versions its unit's history left, which seq_tup_read never counts, passes."
			},
			{
				file: "test/support/history-invariant.ts",
				original: "\t\tdescents * (then.level - at.level) +\n",
				replacement: "\t\tdescents * (then.level - at.level + 1) +\n",
				why: "Each descent is admitted a block past its levels gained: a grown read that steps across a leaf of the unit's history more passes."
			},
			{
				file: "test/support/history-invariant.ts",
				original:
					'\t\tcase "Heap INSERT+INIT":\n\t\t\treturn { kind: "logical", as: "Heap INSERT" }\n',
				replacement:
					'\t\t\treturn { kind: "logical", as: "Heap INSERT" }\n\t\tcase "Heap INSERT+INIT":\n',
				why: "A heap insert that begins a page is a structural record: the grown call's insert onto a new page is counted as one insert fewer, a false failure."
			},
			{
				file: "test/support/history-invariant.ts",
				original:
					'const uncompared: ReadonlySet<string> = new Set(["n_tup_hot_upd", "idx_tup_fetch"])\n',
				replacement:
					'const uncompared: ReadonlySet<string> = new Set(["n_tup_hot_upd", "idx_tup_fetch", "idx_tup_read"])\n',
				why: "Index entries read go uncompared: a read that walks the unit's history through an index passes."
			}
		]
	}
)
