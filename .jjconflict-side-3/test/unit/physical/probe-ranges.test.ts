/**
 * A probe reads its relation in one descent of an index (physical/ddl/rules.ts routineRequests,
 * physical/indexes/coverage.ts lawPlacements): a containment's probe of a mutable relation's write binds each column it
 * equates with the written row's by equality and compares the column its selection compares with the selection's
 * constant, and the index it is asked as its law's (ir/law.ts LawIndexRequest) leads with the columns it binds, then the
 * column it compares, past them, a range of the index's entries there; or, a lookup that binds every key of a unique
 * index, that key's, which finds one row. Before, the law's request held every key the read names as one equality block
 * and so took any unique index all of whose keys it named: "Windows in turn"'s reverse probe, binding s, held (the a of
 * the window before) and prior and ranging n > 0, read W's primary key (s, n), every window of the sitting past the
 * first, at every write that moves one, where one probe was meant; and a selection ranging a column of no key, a > 0,
 * made an index led by it, (a, held, s, prior), which reads every sitting's rows the comparison admits (ISEE-PARTS,
 * ~/.cache/qti-pie/ISEE-PARTS/docs/grizzle-findings.md, "A judge's read that ranges a key column beside its equalities
 * lands on the key").
 *
 * The rows a probe reads W at hold each value its read reads of them once (their DISTINCT), so it reads W again for
 * each, joined by a plain nested loop: a Memoize keyed by those values, PostgreSQL's cache and its bet on its
 * estimates, would hold values no row repeats (lower/conservative/context.ts #lateralOf reads a source once a value,
 * under a Memoize, only where the rows before it may repeat a value it reads, which the DISTINCT's do not,
 * lower/conservative/match-region regionParts `rowsBefore`, and its evaluation may read a row it does not deliver, as
 * the read of W filtering n > 0 does). The read of W is a step of a chain (RowReads `chain`), which orders its steps
 * itself, and `rowsBefore` judges it as it judges a placed read: by whether each occurrence PostgreSQL may join before
 * it holds a key of its source, counting after it only the occurrences that read it.
 *
 * W's prior generated as n - 1 is a shift of its key's n, so the reverse probe's equality on prior owes n's, n =
 * prior + 1 (sql/bind.ts owedEqualities, OwedColumn `source`): the probe reads W by its key, one row, and W holds no
 * index beside its key, one index entry per row it stores where the probe's own (s, prior, held, …) made two. A prior its
 * writer writes owes nothing, and its probe reads an index of its own.
 *
 * The box is exhausted: the selection compares W's key column n, its column a of no key, or its prior, which the
 * reverse probe binds by equality, above 0 or at most 100; W's prior generated as n - 1 or written.
 *
 * Oracle: the specification, a rule probe's bound (physical/ddl/rules.ts: one probe of an index per written row): every
 * read of W a probe makes is advised an index scan of an index that reaches its rows in one descent, read off its
 * printed SQL and the installation's indexes, never the request the engine planned it from; and joined to the rows it
 * reads W at under no Memoize, read off its routine's advice.
 *
 * Features: a range of a key column past the probe's equalities; a range of a column no key holds; a comparison of a
 * column the probe binds; a read looked up by a unique key; a read joined to the rows it reads W at by a nested loop; a
 * read binding the key its generated prior shifts; a written prior's probe read through an index of its own.
 */
import { assert } from "@bjornpagen/testing/assert"
import type { Reached as ReachedOf } from "@bjornpagen/testing/features"
import { finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import {
	oneDescent,
	probeReadsOf,
	type Shape,
	shapeGen
} from "#test/unit/physical/probe-ranges.fixtures.ts"

type Reached =
	| "a range of a key column past the probe's equalities"
	| "a range of a column no key holds"
	| "a comparison of a column the probe binds"
	| "a read looked up by a unique key"
	| "a read joined to the rows it reads W at by a nested loop"
	| "a read binding the key its generated prior shifts"
	| "a written prior's probe read through an index of its own"

/** Every read of W a probe makes reaches its rows in one descent of the index its advice reads it through, under no
 * Memoize. */
export const everyProbesReadReachesItsRowsInOneDescent = property.exhaust(finite(shapeGen), {
	needs: {},
	situations: [
		"a range of a key column past the probe's equalities",
		"a range of a column no key holds",
		"a comparison of a column the probe binds",
		"a read looked up by a unique key",
		"a read joined to the rows it reads W at by a nested loop",
		"a read binding the key its generated prior shifts",
		"a written prior's probe read through an index of its own"
	] satisfies ReadonlyArray<ReachedOf<Reached>>,
	check: (_, c: Case<Reached>) => (shape: Shape) =>
		Effect.sync(() => {
			const { reads, created } = probeReadsOf(shape)
			assert.ok(reads.length > 0, "the containment's probes read W")
			if (shape.ranged !== "prior") {
				assert.ok(
					Arr.some(
						reads,
						(read) =>
							Arr.contains(read.ranged, shape.ranged) ||
							(shape.prior === "shifted" &&
								shape.ranged === "n" &&
								Arr.contains(read.equal, "prior") &&
								Arr.contains(read.equal, "n"))
					),
					`a probe compares ${shape.ranged}, the column the selection compares, or binds it as prior's shift`
				)
			}
			if (shape.prior === "shifted") {
				for (const read of reads) {
					if (Arr.contains(read.equal, "prior")) {
						assert.ok(
							Arr.contains(read.equal, "n") && read.index?.unique === true,
							`${read.routine} binds W's generated prior as ${read.alias} and so binds n, prior + 1, read by W's key: it binds (${Arr.join(read.equal, ", ")}) through ${read.index === undefined ? "no index" : `${read.index.name}(${Arr.join(read.index.keys, ", ")})`}`
						)
						c.note("a read binding the key its generated prior shifts")
					}
				}
				assert.deepEqual(
					created,
					[],
					"W holds no index beside its key: one index entry per row it stores"
				)
			} else if (created.length > 0) {
				c.note("a written prior's probe read through an index of its own")
			}
			for (const read of reads) {
				if (Arr.contains(read.ranged, "n")) {
					c.note("a range of a key column past the probe's equalities")
				}
				if (Arr.contains(read.ranged, "a")) {
					c.note("a range of a column no key holds")
				}
				if (shape.ranged === "prior" && Arr.contains(read.equal, "prior")) {
					c.note("a comparison of a column the probe binds")
				}
				if (read.index?.unique === true) {
					c.note("a read looked up by a unique key")
				}
				if (read.joined !== undefined) {
					c.note("a read joined to the rows it reads W at by a nested loop")
				}
				assert.ok(
					oneDescent(read),
					`${read.routine} reads W as ${read.alias}, binding (${Arr.join(read.equal, ", ")}) and comparing (${Arr.join(read.ranged, ", ")}), through ${read.index === undefined ? "no index" : `${read.index.name}(${Arr.join(read.index.keys, ", ")})`}, which leads with what it binds and then what it compares, or is a unique index all of whose keys it binds`
				)
				assert.notEqual(
					read.joined,
					"MEMOIZE",
					`${read.routine} joins its read of W as ${read.alias} through a Memoize, keyed by values each row it reads W at holds once`
				)
			}
		}),
	oracle: {
		kind: "specification",
		name: "a rule probe's bound (physical/ddl/rules.ts): one descent of an index per written row, under no Memoize"
	},
	box: "a probed containment over a mutable relation whose selection compares its key column n, its column a of no key or its prior, above 0 or at most 100, its prior generated as n - 1 or written",
	kept: [],
	kills: [
		{
			file: "packages/engine/src/physical/access/catalog.ts",
			original: "				const source = shiftedSourceOf(f, r.fields)\n",
			replacement: "				const source = undefined\n",
			why: "An equality on a generated field owes nothing of the field it shifts, as before: the reverse probe of W, binding s, held and prior, reads an index (s, prior, held, …) planned beside W's key, two index entries for every row W stores, where n = prior + 1 reads W's key."
		},
		{
			file: "packages/engine/src/physical/indexes/coverage.ts",
			original:
				'...keys.ranged.map((k): EntryRole => (k.column.kind === "suffix" ? "prefix" : "order"))',
			replacement: '...keys.ranged.map((): EntryRole => "equality")',
			why: "A law's request counts the key its probe ranges among those it binds by equality: the probe that binds s, held and prior and ranges n lands on W's primary key (s, n), all of whose keys it names, and reads every window of the sitting past the first."
		},
		{
			file: "packages/engine/src/physical/indexes/coverage.ts",
			original: '\t\t\t\t? [{ kind: "keyed" as const, method: "btree" as const, within: bound }]\n',
			replacement:
				'\t\t\t\t? [{ kind: "keyed" as const, method: "btree" as const, within: keys }]\n',
			why: "A unique index all of whose keys a law's request names serves it though the request ranges one of them: the probe ranging n lands on W's primary key (s, n), a range of n within the sitting."
		},
		{
			file: "packages/engine/src/lower/conservative/match-region/index.ts",
			original: '\t\t\t? "distinct"\n\t\t\t: "repeating"\n',
			replacement: '\t\t\t? "repeating"\n\t\t\t: "repeating"\n',
			why: "A region's read at the rows before it is read once a value though those rows hold each value it reads once: the reverse probe's read of W, binding s, held and prior at the distinct rows a write removes and filtering n > 0, is joined through a Memoize keyed by values no row repeats."
		},
		{
			file: "packages/engine/src/lower/conservative/match-region/index.ts",
			original: "\t\tif (evaluating.size > 0) {\n",
			replacement: '\t\tif (rows.kind === "chain" || evaluating.size > 0) {\n',
			why: "A read a chain orders is judged at rows that repeat its value: the reverse probe's read of W, binding s, held and prior at the distinct rows a write removes and filtering n > 0, read along its chain, is joined through a Memoize keyed by values no row repeats."
		}
	]
})
