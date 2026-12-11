/** What the properties of closure-cost.test.ts read: its spaces, models and helpers. */

import { indices } from "@bjornpagen/grizzle-text/base/array"
import { defined } from "@bjornpagen/testing/assert"
import { type Aimed, aimed, boolean, constant, type Gen, int, map } from "@bjornpagen/testing/gen"
import { Array as Arr, Record as Rec } from "effect"
import { type FieldName, statedFieldName } from "#compiler/core/field-name.ts"
import { assembledDag } from "#compiler/ir/dag.ts"
import { type Dependency, implication, projectionCloses } from "#compiler/ir/keys.ts"
import {
	conservativeMeta,
	type DeclaredKey,
	type DeltaRows,
	type RelNode,
	type ValidDag
} from "#compiler/ir/rel.ts"
import { attributesOver, type Bits, bitsAt, bitsOf } from "#compiler/logical/attributes.ts"
import {
	type NameSource,
	type Naming,
	namesNone,
	namingOver,
	type Rows
} from "#compiler/logical/closure.ts"
import { Ir, type SchemaModel } from "#test/support/fixtures/ir/build.ts"
import { workModel } from "#test/support/fixtures/ir/work.ts"
import type { CountedFunction } from "#test/support/kernel/coverage.ts"
import { int4, type Table, tableGen } from "#test/unit/analysis/logical/keys.fixtures.ts"

/** A drawn dependency table (keys.fixtures.ts tableGen) and a start, the mask of the columns its closure starts from. */
interface Started {
	readonly table: Table
	readonly start: number
}

const startedGen: Gen<Started> = (source) => {
	const table = source.draw(tableGen)
	return { table, start: source.draw(int(0, 2 ** table.width - 1)) }
}

/** A drawn table's columns, c0 to c(width − 1). */
export const columnsOf = (table: Table): ReadonlyArray<FieldName> =>
	Arr.map(indices(table.width), (i) => statedFieldName(`c${i}`))

/** The columns of `mask`, in heading order. */
export const columnsIn = (table: Table, mask: number): ReadonlyArray<FieldName> =>
	Arr.filter(columnsOf(table), (_, i) => (mask & (1 << i)) !== 0)

/** A drawn table's dependencies, each a projection's closing over an input of no steps. */
export const dependenciesOf = (table: Table): ReadonlyArray<Dependency> =>
	Arr.map(table.dependencies, (d) =>
		projectionCloses(
			columnsIn(table, d.from),
			columnsIn(table, d.to),
			implication(columnsIn(table, d.from), [])
		)
	)

/** The closure of `start` under a drawn table's dependencies, by brute force: every dependency fired until none adds. */
export const closedMask = (table: Table, start: number): number => {
	let known = start
	for (let changed = true; changed;) {
		changed = false
		for (const d of table.dependencies) {
			if ((d.from & ~known) === 0 && (d.to & ~known) !== 0) {
				known |= d.to
				changed = true
			}
		}
	}
	return known
}

/** The columns a mask holds. */
export const sizeOfMask = (mask: number): number =>
	Arr.reduce(indices(32), 0, (n, i) => n + ((mask >>> i) & 1))

export type ClosureFeature =
	| "a closure that adds nothing"
	| "a closure of three passes or more"
	| "a dependency that never fires"

/**
 * A drawn naming of a table's closure (logical/closure.ts Naming): where each dependency reads the value it fixes each of
 * its targets to, by its targets in heading order. A value of its own; a copy of another column's value, named once that
 * column is, so a dependency asked before it names nothing and is asked again once it is named; or none.
 */
type DrawnSource =
	| { readonly kind: "value"; readonly value: number }
	| { readonly kind: "copy"; readonly column: number }
	| { readonly kind: "none" }

/** A drawn table, a start and each dependency's sources, one for each of its targets. */
interface NamedStart extends Started {
	readonly sources: ReadonlyArray<ReadonlyArray<DrawnSource>>
}

/**
 * A drawn table with sources for each target, and, when drawn over two columns or more, a chain around it: a first
 * dependency of no determinants fixing a column x to a copy of a column y, and a last one fixing y to a value of its own,
 * neither in the start. The first is asked before y is named and must be asked again once the last names it, at a later
 * pass, so the chain is a naming the passes reach only by asking a row again.
 */
const namedStartGen: Gen<NamedStart> = (source) => {
	const drawn = source.draw(startedGen)
	const width = drawn.table.width
	const sourceGen: Gen<DrawnSource> = (s) => {
		const kind = s.draw(int(0, 2))
		return kind === 0
			? { kind: "value", value: s.draw(int(0, 3)) }
			: kind === 1
				? { kind: "copy", column: s.draw(int(0, width - 1)) }
				: { kind: "none" }
	}
	const sources = Arr.map(drawn.table.dependencies, (d) =>
		Arr.map(indices(sizeOfMask(d.to)), () => source.draw(sourceGen))
	)
	if (width < 2 || !source.draw(boolean)) {
		return { ...drawn, sources }
	}
	const x = source.draw(int(0, width - 1))
	const y = (x + source.draw(int(1, width - 1))) % width
	return {
		table: {
			width,
			dependencies: [{ from: 0, to: 1 << x }, ...drawn.table.dependencies, { from: 0, to: 1 << y }]
		},
		start: drawn.start & ~((1 << x) | (1 << y)),
		sources: [
			[{ kind: "copy", column: y }],
			...sources,
			[{ kind: "value", value: source.draw(int(0, 3)) }]
		]
	}
}

/** The naming the drawn sources state over the table's rows, each copy of a column read at its position. */
export const namingOf = (
	rows: Rows,
	sources: ReadonlyArray<ReadonlyArray<DrawnSource>>
): Naming<number> =>
	namingOver(
		rows,
		Arr.map(sources, (targets) =>
			Arr.map(targets, (s): NameSource<number> =>
				s.kind === "value" ? s : s.kind === "copy" ? { kind: "copy", at: s.column } : namesNone
			)
		)
	)

/** What a closure reaches and how, by the columns' indexes: as logical/closure.ts Closure reads them. */
interface PassClosure {
	readonly sequence: ReadonlyArray<number>
	/** Each column's row at its index in the sequence, by the row's index plus one: 0 by the start. */
	readonly steps: ReadonlyArray<number>
	readonly fired: ReadonlyArray<number>
	readonly named: ReadonlyMap<number, number>
	/** The passes each round took, the last adding nothing. */
	readonly passes: ReadonlyArray<number>
	/** Whether a row asked when some target was left unnamed named one when it was asked again. */
	readonly askedAgain: boolean
}

/**
 * The closure of `start` as passes over the dependencies in table order compute it (the reference): with `sources`, a
 * round of the namings first, each row asked at its turn once its determinants are reached and again in each pass after
 * any value is named, then a round of every row; each round passing over the rows until a pass adds nothing, a row's
 * targets reached when its visit ends, in heading order.
 */
export const passClosure = (
	table: Table,
	start: number,
	sources: ReadonlyArray<ReadonlyArray<DrawnSource>> | undefined
): PassClosure => {
	const rows = table.dependencies
	let reached = start
	const sequence = Arr.filter(indices(table.width), (c) => (start & (1 << c)) !== 0)
	const steps = Arr.map(sequence, () => 0)
	const fired: Array<number> = []
	const named = new Map<number, number>()
	const spent = Arr.map(rows, () => false)
	const askedAt = Arr.map(rows, () => 0)
	const left = Arr.map(rows, () => false)
	let askedAgain = false
	const passes: Array<number> = []
	const round = (naming: boolean): void => {
		let pass = 0
		for (let changed = true; changed; pass++) {
			changed = false
			Arr.forEach(rows, (d, i) => {
				if (
					spent[i] === true ||
					(d.from & ~reached) !== 0 ||
					(naming && askedAt[i] === named.size + 1)
				) {
					return
				}
				const asked = named.size
				const added: Array<number> = []
				let unreached = 0
				let target = 0
				for (let c = 0; c < table.width; c++) {
					if ((d.to & (1 << c)) === 0) {
						continue
					}
					const at = target
					target++
					if ((reached & (1 << c)) !== 0) {
						continue
					}
					unreached++
					if (!naming) {
						added.push(c)
						continue
					}
					const s = defined(sources?.[i]?.[at], "a target's source")
					const value =
						s.kind === "value" ? s.value : s.kind === "copy" ? named.get(s.column) : undefined
					if (value !== undefined) {
						named.set(c, value)
						added.push(c)
					}
				}
				if (left[i] === true && added.length > 0) {
					askedAgain = true
				}
				if (added.length === unreached) {
					spent[i] = true
				} else {
					askedAt[i] = asked + 1
					left[i] = true
				}
				if (added.length === 0) {
					return
				}
				if (!fired.includes(i)) {
					fired.push(i)
				}
				for (const c of added) {
					if ((reached & (1 << c)) !== 0) {
						continue
					}
					reached |= 1 << c
					sequence.push(c)
					steps.push(i + 1)
				}
				changed = true
			})
		}
		passes.push(pass)
	}
	if (sources !== undefined) {
		round(true)
	}
	round(false)
	return { sequence, steps, fired, named, passes, askedAgain }
}

/** A closure's visit of a due row, and its test of whether a pass would visit a row (logical/closure.ts closure). */
export const visitSites = Object.freeze({
	step: { file: "packages/engine/src/logical/closure.ts", name: "step" },
	visits: { file: "packages/engine/src/logical/closure.ts", name: "visits" }
} satisfies Readonly<Record<string, CountedFunction>>)

/** A closure's test that a set holds an attribute, which its visit of a row reads once for each target it scans. */
export const targetSites = Object.freeze({
	holdsAt: { file: "packages/engine/src/logical/attributes.ts", name: "holdsAt" }
} satisfies Readonly<Record<string, CountedFunction>>)

/**
 * A table of n columns c0, …, c(n − 1) whose every column alone determines every other, each row closed as a parent's
 * carried row is (logical/props.ts carried: a determinant to the whole of its closure): a closure from c0 reaches every
 * column by its first row, and every other row is then due and visited with no target left to reach.
 */
export const closedTable = (n: number) => {
	const columns = Arr.map(indices(n), (i) => statedFieldName(`c${i}`))
	const attributes = attributesOver(columns, [])
	const dependencies = Arr.map(columns, (c) =>
		projectionCloses(
			[c],
			Arr.filter(columns, (o) => o !== c),
			implication([c], [])
		)
	)
	return { attributes, dependencies, start: bitsOf(attributes, [statedFieldName("c0")]) }
}

/**
 * Closures over one table, one after another: a drawn table and its sources (namedStartGen), and two to four further
 * starts, each closed with the table's naming or with none.
 */
interface SharedStarts extends NamedStart {
	readonly starts: ReadonlyArray<{ readonly start: number; readonly named: boolean }>
}

const sharedStartsGen: Gen<SharedStarts> = (source) => {
	const drawn = source.draw(namedStartGen)
	const width = drawn.table.width
	const starts = Arr.map(indices(source.draw(int(2, 4))), () => ({
		start: source.draw(int(0, 2 ** width - 1)),
		named: source.draw(boolean)
	}))
	return { ...drawn, starts: [{ start: drawn.start, named: true }, ...starts] }
}

/**
 * A drawn table whose every dependency holds through an evidence stage of three, 0 the least demanding, a start, and
 * the stage a closure is asked through.
 */
interface StagedStart extends Started {
	readonly stages: ReadonlyArray<number>
	readonly through: number
}

const stagedStartGen: Gen<StagedStart> = (source) => {
	const drawn = source.draw(startedGen)
	return {
		...drawn,
		stages: Arr.map(drawn.table.dependencies, () => source.draw(int(0, 2))),
		through: source.draw(int(0, 2))
	}
}

export type StagedFeature =
	| "a row a stage does not admit that the whole table fires"
	| "a stage admitting every row"
	| "a row of the stage itself that fires"

export type SharedFeature =
	| "a named closure after an unnamed one"
	| "a closure after one that reached every column"
	| "a closure that fires a row the one before it spent"

export type NamingFeature =
	| "a row asked again once a value is named"
	| "a value named"
	| "a column reached by a row that names nothing"

/**
 * A closure that reaches `feature` on every draw: a drawn table closed from every column; c0 closed through c1 → c2
 * listed before c0 → c1, so each pass fires one row and a third adds nothing; or c0 closed beside c1 → c0, which never
 * fires.
 */
const closureAim = (feature: ClosureFeature): Gen<Started> => {
	switch (feature) {
		case "a closure that adds nothing":
			return map(tableGen, (table): Started => ({ table, start: 2 ** table.width - 1 }))
		case "a closure of three passes or more":
			return constant<Started>({
				table: {
					width: 3,
					dependencies: [
						{ from: 0b010, to: 0b100 },
						{ from: 0b001, to: 0b010 }
					]
				},
				start: 0b001
			})
		case "a dependency that never fires":
			return constant<Started>({
				table: { width: 2, dependencies: [{ from: 0b10, to: 0b01 }] },
				start: 0b01
			})
	}
}

/** The closure order property's space: startedGen, and a steered case aimed at a pending situation drawn at it. */
export const closureSpace: Aimed<Started, ClosureFeature> = aimed(startedGen, {
	"a closure that adds nothing": closureAim("a closure that adds nothing"),
	"a closure of three passes or more": closureAim("a closure of three passes or more"),
	"a dependency that never fires": closureAim("a dependency that never fires")
})

/**
 * namedStartGen's chain over two columns and nothing else: c0 fixed to a copy of c1, then c1 to a value, from no
 * column, so the first row is asked before c1 is named and again once it is.
 */
const namingChain: Gen<NamedStart> = map(int(0, 3), (value): NamedStart => ({
	table: {
		width: 2,
		dependencies: [
			{ from: 0, to: 0b01 },
			{ from: 0, to: 0b10 }
		]
	},
	start: 0,
	sources: [[{ kind: "copy", column: 1 }], [{ kind: "value", value }]]
}))

/**
 * A naming closure that reaches `feature` on every draw: the chain, which names both columns and asks its first row
 * again; or c0 → c1 of no source, which names nothing and reaches c1.
 */
const namingAim = (feature: NamingFeature): Gen<NamedStart> => {
	switch (feature) {
		case "a row asked again once a value is named":
		case "a value named":
			return namingChain
		case "a column reached by a row that names nothing":
			return constant<NamedStart>({
				table: { width: 2, dependencies: [{ from: 0b01, to: 0b10 }] },
				start: 0b01,
				sources: [[{ kind: "none" }]]
			})
	}
}

/** The naming closure property's space: namedStartGen, and a steered case aimed at a pending situation drawn at it. */
export const namingSpace: Aimed<NamedStart, NamingFeature> = aimed(namedStartGen, {
	"a row asked again once a value is named": namingAim("a row asked again once a value is named"),
	"a value named": namingAim("a value named"),
	"a column reached by a row that names nothing": namingAim(
		"a column reached by a row that names nothing"
	)
})

/**
 * Closures over one table that reach `feature` on every draw: over a drawn table, an unnamed closure then a named one,
 * or a closure from every column then another; or c0 → c1 of no source closed from c0 twice, each firing its one row.
 */
const sharedAim = (feature: SharedFeature): Gen<SharedStarts> => {
	switch (feature) {
		case "a named closure after an unnamed one":
			return map(namedStartGen, (drawn): SharedStarts => ({
				...drawn,
				starts: [
					{ start: drawn.start, named: true },
					{ start: drawn.start, named: false },
					{ start: drawn.start, named: true }
				]
			}))
		case "a closure after one that reached every column":
			return map(namedStartGen, (drawn): SharedStarts => ({
				...drawn,
				starts: [
					{ start: drawn.start, named: true },
					{ start: 2 ** drawn.table.width - 1, named: false },
					{ start: drawn.start, named: false }
				]
			}))
		case "a closure that fires a row the one before it spent":
			return constant<SharedStarts>({
				table: { width: 2, dependencies: [{ from: 0b01, to: 0b10 }] },
				start: 0b01,
				sources: [[{ kind: "none" }]],
				starts: [
					{ start: 0b01, named: true },
					{ start: 0b01, named: false }
				]
			})
	}
}

/** The shared table property's space: sharedStartsGen, and a steered case aimed at a pending situation drawn at it. */
export const sharedSpace: Aimed<SharedStarts, SharedFeature> = aimed(sharedStartsGen, {
	"a named closure after an unnamed one": sharedAim("a named closure after an unnamed one"),
	"a closure after one that reached every column": sharedAim(
		"a closure after one that reached every column"
	),
	"a closure that fires a row the one before it spent": sharedAim(
		"a closure that fires a row the one before it spent"
	)
})

/** c0 → c1 closed from c0, its one row of `stage`, through stage 0. */
const oneRowThroughStageZero = (stage: number): StagedStart => ({
	table: { width: 2, dependencies: [{ from: 0b01, to: 0b10 }] },
	start: 0b01,
	stages: [stage],
	through: 0
})

/**
 * A staged closure that reaches `feature` on every draw: c0 → c1 closed from c0 through stage 0, its row of stage 1,
 * which the whole table fires, or of stage 0, which fires; or a drawn table through the most demanding stage, which
 * admits every row.
 */
const stagedAim = (feature: StagedFeature): Gen<StagedStart> => {
	switch (feature) {
		case "a row a stage does not admit that the whole table fires":
			return constant(oneRowThroughStageZero(1))
		case "a row of the stage itself that fires":
			return constant(oneRowThroughStageZero(0))
		case "a stage admitting every row":
			return map(stagedStartGen, (drawn): StagedStart => ({ ...drawn, through: 2 }))
	}
}

/** The staged closure property's space: stagedStartGen, and a steered case aimed at a pending situation drawn at it. */
export const stagedSpace: Aimed<StagedStart, StagedFeature> = aimed(stagedStartGen, {
	"a row a stage does not admit that the whole table fires": stagedAim(
		"a row a stage does not admit that the whole table fires"
	),
	"a stage admitting every row": stagedAim("a stage admitting every row"),
	"a row of the stage itself that fires": stagedAim("a row of the stage itself that fires")
})

/** A key search's tests of a candidate against the keys found: a scan's subset tests, or a set-trie's node visits. */
export const keySearchSites = Object.freeze({
	subsetOf: { file: "packages/engine/src/logical/attributes.ts", name: "subsetOf" },
	keyWithin: { file: "packages/engine/src/logical/closure.ts", name: "keyWithin" }
} satisfies Readonly<Record<string, CountedFunction>>)

export type CyclePoint = "from n = 4" | "from n = 6"

/** Where adding a set to a BitsSet reads its words (logical/attributes.ts BitsSet add). */
export const setSites = Object.freeze({
	wordAt: { file: "packages/engine/src/logical/attributes.ts", name: "wordAt" }
} satisfies Readonly<Record<string, CountedFunction>>)

export type SetsPoint = "from n = 16" | "from n = 18"

/** The attributes of sixty columns, two words of them. */
const sixty = attributesOver(
	Arr.map(indices(60), (i) => statedFieldName(`c${i}`)),
	[]
)

/** n distinct sets of sixty attributes, two words: set i holds position i mod 30 and position 30 + ⌊i / 30⌋. */
export const twoWordSets = (n: number): ReadonlyArray<Bits> =>
	Arr.map(indices(n), (i) => bitsAt(sixty, [i % 30, 30 + Math.floor(i / 30)]))

/** The factor search's firing of a dependency (logical/closure.ts FactorScratch fire). */
export const factorSites = Object.freeze({
	fire: { file: "packages/engine/src/logical/closure.ts", name: "#fire" }
} satisfies Readonly<Record<string, CountedFunction>>)

/** A factor search's scratch growing an array (logical/closure.ts FactorScratch, allocated). */
export const scratchSites = Object.freeze({
	allocated: { file: "packages/engine/src/logical/closure.ts", name: "allocated" }
} satisfies Readonly<Record<string, CountedFunction>>)

export type ScratchPoint = "from m = 8" | "from m = 12"

/**
 * A factor search over m dependencies {a_i, b_i} → c_i, each made redundant by a_i → c_i, beside m dependencies of no
 * determinant each fixing a column g_j: columns a_0, b_0, c_0, a_1, …, then g_0, …, each its own position. The minimal
 * keys are every a_i and b_i, so its factors are each of them alone, in that order.
 */
export const redundantTable = (m: number) => {
	const columns = Arr.map(
		[
			...Arr.flatMap(indices(m), (i) => [`a${i}`, `b${i}`, `c${i}`]),
			...Arr.map(indices(m), (j) => `g${j}`)
		],
		(c) => statedFieldName(c)
	)
	const attributes = attributesOver(columns, [])
	const at = (names: ReadonlyArray<string>) =>
		bitsOf(
			attributes,
			Arr.map(names, (n) => statedFieldName(n))
		)
	const position = (name: string) =>
		defined(attributes.at.get(statedFieldName(name)), `the position of ${name}`)
	return {
		attributes,
		columns: attributes.heading,
		stated: [
			...Arr.flatMap(indices(m), (i) => [
				{ from: at([`a${i}`, `b${i}`]), to: [position(`c${i}`)] },
				{ from: at([`a${i}`]), to: [position(`c${i}`)] }
			]),
			...Arr.map(indices(m), (j) => ({ from: at([]), to: [position(`g${j}`)] }))
		],
		factors: Arr.flatMap(indices(m), (i) => [
			[statedFieldName(`a${i}`)],
			[statedFieldName(`b${i}`)]
		])
	}
}

export type FactorPoint = "from m = 4" | "from m = 6"

/**
 * Over a relation parameter of m columns c_i, a projection copying each c_i twice, as c_i and d_i, beside m computed
 * outputs p_i = c_i + 1, and a region binding each d_i to a variable w_i and each p_i to a variable v_i, each c_i to
 * none. Each heading copies what its node's steps read, so it determines their determinants and every step is live
 * (logical/props.ts liveTable): the projection's step from its input's key, the c_i, determines its every output, and
 * the region's from that key, each c_i given by the d_i of its class the scan binds, binds its every variable. So each
 * node has a step of m targets or more, each read off a reading of m outputs or bindings or more, and the region finds
 * a c_i's class once for each determinant of the projection reading it.
 */
export const indexedReading = (m: number): ValidDag => {
	const q = new Ir(workModel())
	const columns = Arr.map(indices(m), (i) => `c${i}`)
	const rows = q.input(
		"rows",
		Arr.map(columns, (c) => [c, int4] as const)
	)
	const computed = q.project(
		rows,
		[
			...Arr.map(columns, (c) => [c, c] as const),
			...Arr.map(columns, (c) => [`d_${c}`, c] as const),
			...Arr.map(columns, (c) => [`p_${c}`, q.op("add", [q.col(rows, c), q.lit(1, int4)])] as const)
		],
		conservativeMeta
	)
	return q.build(
		q.region(
			[
				{
					source: computed,
					bind: Rec.fromEntries(
						Arr.flatMap(columns, (c) => [
							[`d_${c}`, `w${c}`] as const,
							[`p_${c}`, `v${c}`] as const
						])
					),
					constants: {}
				}
			],
			conservativeMeta
		)
	).dag
}

export type DepthPoint = "from n = 20" | "from n = 30"

/**
 * A chain of n projections over the automatic tasks, each delivering the task, its budget and the budget doubled, which
 * the next projection computes again and drops its input's: each projection's step from the task determines its every
 * output and its input's every attribute, so the doubled budget each projection below computed is a hidden attribute of
 * every node above it, which no step reads and the one step from the task reaches.
 */
export const droppedComputations = (n: number): ValidDag => {
	const q = new Ir(workModel())
	let chain = q.base("AutomaticTask")
	for (const _ of indices(n)) {
		chain = q.project(
			chain,
			[
				["task", "task"],
				["budget", "budget"],
				["doubled", q.op("add", [q.col(chain, "budget"), q.col(chain, "budget")])]
			],
			conservativeMeta
		)
	}
	return q.build(chain).dag
}

/**
 * A chain of n projections of the tasks attached under each account, and a version of its annotated DAG (`over`) that
 * builds one node alone, a projection of the annotated attachment, as a rewrite pass that rebuilt only the root delivers
 * (lower/optimize/pipeline.ts claimed): the annotation rebuilds the attachment and the chain's nodes, each claiming the
 * keys it proves where the chain stated none.
 */
export const annotatedVersion = (
	n: number
): { readonly query: ValidDag; readonly over: (annotated: ValidDag) => ValidDag } => {
	const q = new Ir(workModel())
	let chain = q.base("Task")
	for (const _ of indices(n)) {
		chain = q.project(
			chain,
			[
				["id", "id"],
				["account", "account"],
				["kind", "kind"]
			],
			conservativeMeta
		)
	}
	const query = q.build(
		q.attach(q.base("Account"), chain, "tasks", [["id", "account"]], "array", undefined)
	).dag
	return {
		query,
		over: (annotated) =>
			q.build(
				q.project(
					defined(annotated.roots[0], "the annotated root"),
					[["id", "id"]],
					conservativeMeta
				)
			).dag
	}
}

/**
 * A shared node S over a correlated attachment A whose child only A reads, under an unshared filter, and three DAGs over
 * them: the filter's own, the filter's with A's child a root too, which gives the child a second reader, and one rooted
 * at A and S, which reaches A inside S's record both through S and as a root of its own (logical/annotate.ts
 * SharedAnalyses readers). `width` is how many columns of the tasks the child keeps.
 */
export const insideRecord = (
	width: number
): {
	readonly shared: RelNode
	readonly dags: readonly [ValidDag, ValidDag, ValidDag]
} => {
	const q = new Ir(workModel())
	const columns = Arr.take(["id", "account", "kind"] as const, width)
	const child = q.project(
		q.base("Task"),
		Arr.map(["account", ...Arr.filter(columns, (c) => c !== "account")], (c) => [c, c] as const),
		conservativeMeta
	)
	const attached = q.attach(
		q.base("Account"),
		child,
		"tasks",
		[["id", "account"]],
		"array",
		undefined
	)
	const shared = q.project(
		attached,
		[
			["id", "id"],
			["name", "name"]
		],
		conservativeMeta
	)
	const top = q.filter(shared, q.eq(q.col(shared, "id"), q.col(shared, "id")))
	return {
		shared,
		dags: [assembledDag([top]), assembledDag([top, child]), assembledDag([attached, shared])]
	}
}

export type SharedPoint = "from n = 4" | "from n = 6"

export type ReadingPoint = "from m = 8" | "from m = 12"

/**
 * Where the analysis interns a node's attributes and its dependencies over them, beside every node's properties built
 * and every closure computed.
 */
export const interning = Object.freeze({
	finish: { file: "packages/engine/src/logical/props.ts", name: "finish" },
	attributesOver: { file: "packages/engine/src/logical/attributes.ts", name: "attributesOver" },
	rowsOf: { file: "packages/engine/src/logical/closure.ts", name: "rowsOf" },
	closure: { file: "packages/engine/src/logical/closure.ts", name: "closure" }
} satisfies Readonly<Record<string, CountedFunction>>)

export type InterningFeature = "one relation" | "several relations"

/** Where a node's logical properties are built, and a Base's and a Delta's physical properties. */
export const readings = Object.freeze({
	finish: { file: "packages/engine/src/logical/props.ts", name: "finish" },
	baseProps: { file: "packages/engine/src/analysis/physical/rules.ts", name: "baseProps" },
	deltaProps: { file: "packages/engine/src/analysis/physical/rules.ts", name: "deltaProps" }
} satisfies Readonly<Record<string, CountedFunction>>)

export type ReadingFeature = "one query of a reading" | "several queries of a reading"

/**
 * The work model's tasks as every query of one schema reads them: the model, the primary key each Base of Task is read
 * by and the rows each Delta of it reads, its netted side keyed by its keys, one frozen object each, as a schema's are
 * its relation's (analysis/schema.ts deltaReadings), each this reading's own, so no other case's reading shares them.
 */
interface TaskReading {
	readonly model: SchemaModel
	readonly primaryKey: DeclaredKey
	readonly netted: DeltaRows
}

/** A fresh schema's reading of its tasks (TaskReading). */
export const taskReading = (): TaskReading => {
	const model = workModel()
	const task = model.relation("Task")
	if (task.kind === "closed") {
		throw new Error("fixture: the work model's Task is an ordinary relation")
	}
	const [first, ...rest] = task.primaryKey
	const primaryKey: DeclaredKey = [first, ...rest]
	return {
		model,
		primaryKey,
		netted: Object.freeze({ kind: "netted", keys: [primaryKey, ...task.keys] })
	}
}

/**
 * One query of a schema's tasks, a DAG of its own: a Base over Task semi-joined on its primary key to the tasks a
 * write added, a Delta of Task.
 */
export const readingQuery = (reading: TaskReading): ValidDag => {
	const q = new Ir(reading.model)
	const task = reading.model.relation("Task")
	if (task.kind === "closed") {
		throw new Error("fixture: the work model's Task is an ordinary relation")
	}
	const added = q.b.node({
		kind: "Delta",
		relation: task.name,
		side: "added",
		rows: reading.netted,
		heading: task.heading,
		loc: undefined,
		meta: conservativeMeta
	})
	const base = q.b.node({
		kind: "Base",
		relation: task.name,
		occurrence: q.b.ids.occurrence(),
		primaryKey: reading.primaryKey,
		keys: task.keys,
		relationKind: "relation",
		generated: [],
		digests: [],
		unit: [],
		determined: [],
		heading: task.heading,
		loc: undefined,
		meta: conservativeMeta
	})
	return q.build(
		q.semi(
			base,
			added,
			Arr.map(reading.primaryKey, (k) => [k, k] as const)
		)
	).dag
}
