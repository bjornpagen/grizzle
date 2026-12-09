import { appendAll } from "@bjornpagen/grizzle-text/base/array"
import { defined, invariant } from "@bjornpagen/grizzle-text/base/invariant"
import { isNonEmpty, type NonEmptyReadonlyArray } from "@bjornpagen/grizzle-text/base/nonempty"
import { readerNeeds } from "#compiler/analysis/demand/demand.ts"
import { keyedBy } from "#compiler/analysis/physical/props.ts"
import { searchBases } from "#compiler/check/approximate/trace.ts"
import type { FieldName } from "#compiler/core/field-name.ts"
import type { NodeId, OccurrenceId, VarId } from "#compiler/core/ids.ts"
import { certificate, nodePremises } from "#compiler/ir/certificate.ts"
import { columnReads, type ScalarExpr } from "#compiler/ir/expr.ts"
import { drive, type Fold } from "#compiler/ir/fold.ts"
import {
	type Cell,
	conditionOf,
	type EditRefs,
	exprsOf,
	type Heading,
	keptRefs,
	keptRowsOf,
	type KindOver,
	mapNode,
	type OccurrenceOver,
	regionVarClasses,
	type RelDag,
	semiJoinRight,
	type VarDecl
} from "#compiler/ir/rel.ts"
import { baseOf, sameScalarType } from "#compiler/ir/scalar.ts"
import { pairConjuncts } from "#compiler/logical/join-condition.ts"
import { conjuncts } from "#compiler/logical/props.ts"
import {
	cellGraph,
	DagEditor,
	derivedMeta,
	restrictMeta,
	widenedHeading
} from "#compiler/lower/optimize/demand/editor.ts"
import {
	type CellPhysical,
	overPhysical,
	type Potential,
	type RewriteCx,
	type Rule,
	rewritePass
} from "#compiler/lower/optimize/demand/frame.ts"
import {
	linkedColumns,
	restrictionKept,
	roots
} from "#compiler/lower/optimize/demand/restriction.ts"
import { conjunction } from "#compiler/lower/optimize/simplify/boolean.ts"
import { countOverload } from "#compiler/scalar/aggregate.ts"
import { carrierEquality } from "#compiler/scalar/compute/registry.ts"

const semiJoinRule = "R02.semiJoin"

type Region = KindOver<"MatchRegion", EditRefs>
type Occurrence = OccurrenceOver<Cell, ScalarExpr, VarDecl>

/**
 * The variables of `region` an occurrence's source reads through a correlated reference to the region, by name: a
 * correlated source (a take or an aggregate correlated to the region's variable) is evaluated per value
 * of what it reads.
 */
const regionReads = (region: Cell, o: Occurrence): ReadonlySet<FieldName> => {
	const out = new Set<FieldName>()
	for (const c of DagEditor.subtree(o.source)) {
		const reading = exprsOf(c.current).filter((e) => readsNode(e, region.id))
		if (isNonEmpty(reading)) {
			regionColumns(reading, region.id, out)
		}
	}
	return out
}

/** Adds to `out` the name of each column of `node` the expression trees `reading` read. */
const regionColumns = (
	reading: NonEmptyReadonlyArray<ScalarExpr>,
	node: NodeId,
	out: Set<FieldName>
): void => {
	for (const r of columnReads(reading)) {
		if (r.node === node) {
			out.add(r.name)
		}
	}
}

/**
 * The classes of a region's variables one binding stands for another in (ir/rel.ts regionVarClasses): those its
 * equalities join between variables of one type, so a column one delivers is the other's, as a variable the match
 * shares is.
 */
const boundClasses = (region: Region): ((v: VarDecl) => VarId) =>
	regionVarClasses({
		equalities: region.equalities.filter((e) => sameScalarType(e.a.type, e.b.type))
	})

/**
 * The classes of the region's variables an occurrence binds without reading any variable of them (regionReads), each by
 * its class (ir/rel.ts regionVarClasses): a binder in scope for every other occurrence, a region equality's two
 * variables one. Reads and bindings are told apart by class, as binders are counted: a correlated source that reads one
 * variable of a class and binds another, `Owned.bind({ owner: item.id })` matched at `id: owned.id` under `item.id =
 * owned.id`, follows the class's other binder, so it binds none of it, and the other binder is no existence test.
 */
const unreadBindings = (
	node: Region,
	o: Occurrence,
	reads: ReadonlySet<FieldName>,
	classOf: (v: VarDecl) => VarId
): ReadonlySet<VarId> => {
	const read = new Set(node.vars.filter((v) => reads.has(v.name)).map(classOf))
	return new Set(o.bindings.map((b) => classOf(b.var)).filter((c) => !read.has(c)))
}

/**
 * Whether the expression tree `e` reads a column of `node`: its dependencies hold every node a column of its closure
 * reads (ir/expr.ts builtExpr), so an expression that reads none of the region's is never walked for its columns, where
 * every expression of every cell below every occurrence was (qti's write compile at hub f1bf91a2f: their closures took
 * 72 s of 661 s of its readback lowering).
 */
const readsNode = (e: ScalarExpr, node: NodeId): boolean => e.deps.nodes.includes(node)

/**
 * An existence test a region holds: one or more of its occurrences, existence-only together, and their own variables,
 * those they bind that nothing else of the region relates, which only a condition over them may read (ownConditions).
 * An occurrence is one alone (shapedExistence); occurrences grow into one where the test one makes on leaving alone
 * reads a variable that, once it has left, only another binds (pinsOf, closed).
 */
interface Existential {
	readonly occurrences: NonEmptyReadonlyArray<Occurrence>
	readonly own: ReadonlyArray<VarDecl>
}

/**
 * What a region's cells say of its existence tests (shapedExistence): its existence-only occurrences, each a test
 * alone; the occurrences that may stand in a test, whose source reads nothing outside its subtree (DagEditor
 * correlated) nor a recursion's feedback and whose constants read no column; the classes of its variables
 * (boundClasses); and the existence test occurrences make together, none where they are not existence-only together
 * (`testOf`).
 */
interface ExistenceShape {
	readonly existentials: ReadonlyArray<Existential>
	readonly testable: ReadonlyArray<Occurrence>
	readonly classOf: (v: VarDecl) => VarId
	readonly testOf: (occurrences: NonEmptyReadonlyArray<Occurrence>) => ReadonlyArray<Existential>
}

/** The shape of a region that holds no existence test: one of a single occurrence, or on a recursion's feedback. */
const noExistence: ExistenceShape = {
	existentials: [],
	testable: [],
	classOf: (v) => v.id,
	testOf: () => []
}

/** How many of `groups` hold each key. */
const counted = <K>(groups: Iterable<Iterable<K>>): ReadonlyMap<K, number> => {
	const out = new Map<K, number>()
	for (const keys of groups) {
		for (const k of new Set(keys)) {
			out.set(k, (out.get(k) ?? 0) + 1)
		}
	}
	return out
}

/**
 * A region's existence shape as its cells say (ExistenceShape), no lateral read of which names a test (leavingOf).
 * Occurrences are existence-only together where each variable they bind is bound elsewhere, or is their own. A variable
 * counts as bound elsewhere only by an occurrence beside them that does not itself read it: a correlated source binding
 * the variable it is correlated on needs another binder in scope before it, so occurrences whose only other binder of a
 * variable is such a source are that binder, not an existence test, and moving them into a semi-join would leave the
 * correlated source with nothing to follow. A variable is their own where no other occurrence binds it or its source
 * reads it, the region's correlation holds none of it, and each equality of the region that names it names another of
 * their own: nothing in the region relates it to the rest, so it is a contribution, or a witness whose conditions read
 * it alone, which the region's readers settle (ownConditions), and an equality of two of them goes with them.
 */
const shapedExistence = (cx: RewriteCx, cell: Cell, region: Region): ExistenceShape => {
	if (region.occurrences.length < 2 || cx.cells.feedback.has(cell)) {
		return noExistence
	}
	const classOf = boundClasses(region)
	/** What each occurrence's source reads of the region (regionReads), index for index. */
	const reads = region.occurrences.map((x) => regionReads(cell, x))
	const readsAt = (at: number): ReadonlySet<FieldName> =>
		defined(reads[at], "an occurrence's reads, index for index")
	/**
	 * Each occurrence's classes of variables it binds without reading them, index for index: a variable a where equates
	 * to a row in hand's is bound where the row's is, as one the match shares is (where-reach.test.ts).
	 */
	const binds = region.occurrences.map((x, at) => unreadBindings(region, x, readsAt(at), classOf))
	const bindsAt = (at: number): ReadonlySet<VarId> =>
		defined(binds[at], "an occurrence's bindings, index for index")
	/**
	 * How many occurrences bind each class without reading it, bind each variable and read each name: occurrences
	 * together ask how many of them do beside how many in all, where each gathered every other occurrence's bindings
	 * again, quadratic in the region's occurrences (qti's write compile at hub f1bf91a2f: 74 s of 661 s of its readback
	 * lowering). The occurrences of a region are told apart by their places, their ids being fresh.
	 */
	const binders = counted(binds)
	const bound = counted(region.occurrences.map((x) => x.bindings.map((b) => b.var.id)))
	const read = counted(reads)
	/** The variables the region's correlation holds, and each variable's partners in the region's equalities. */
	const held = new Set(region.correlated.map((c) => c.var.id))
	const partners = new Map<VarId, Array<VarId>>()
	for (const e of region.equalities) {
		partners.getOrInsertComputed(e.a.id, () => []).push(e.b.id)
		partners.getOrInsertComputed(e.b.id, () => []).push(e.a.id)
	}
	const places = new Map(region.occurrences.map((x, at) => [x.id, at] as const))
	const testOf = (occurrences: NonEmptyReadonlyArray<Occurrence>): ReadonlyArray<Existential> => {
		const at = occurrences.map((o) =>
			defined(places.get(o.id), "an occurrence's place in its region")
		)
		const theirs = {
			binders: counted(at.map(bindsAt)),
			bound: counted(occurrences.map((o) => o.bindings.map((b) => b.var.id))),
			read: counted(at.map(readsAt))
		}
		const vars = [
			...new Map(
				occurrences.flatMap((o) => o.bindings.map((b) => [b.var.id, b.var] as const))
			).values()
		]
		const own = new Set(
			vars
				.filter(
					(v) =>
						!held.has(v.id) &&
						bound.get(v.id) === theirs.bound.get(v.id) &&
						read.get(v.name) === theirs.read.get(v.name)
				)
				.map((v) => v.id)
		)
		/** A variable an equality ties to one not their own is none of their own, nor then its partners. */
		const tied = [...own].filter((v) => (partners.get(v) ?? []).some((p) => !own.has(p)))
		for (let v = tied.pop(); v !== undefined; v = tied.pop()) {
			if (own.delete(v)) {
				appendAll(
					tied,
					(partners.get(v) ?? []).filter((p) => own.has(p))
				)
			}
		}
		return occurrences.every((o) =>
			o.bindings.every((b) => {
				const c = classOf(b.var)
				return own.has(b.var.id) || (binders.get(c) ?? 0) > (theirs.binders.get(c) ?? 0)
			})
		)
			? [{ occurrences, own: vars.filter((v) => own.has(v.id)) }]
			: []
	}
	const testable = region.occurrences.filter(
		(o) =>
			columnReads(o.constants.map((c) => c.expr)).length === 0 &&
			!DagEditor.correlated(o.source) &&
			!cx.cells.feedback.has(o.source)
	)
	return {
		existentials: testable.flatMap((o) => testOf([o])),
		testable,
		classOf,
		testOf
	}
}

/** What a region's shape gave (keptOf) as worked out at an editor version, for the region's node then. */
interface Kept<T> {
	readonly node: Region
	readonly at: number
	readonly value: T
}

/**
 * What `shape` gives of a region, kept by the editor in `store`, by cell, until a node of the region's subtree is set
 * again (CellState stamp): what a region's shape reads, its node, its sources' subtrees and whether they read a
 * recursion's feedback, is all of that subtree. The potential the driver measures at every state and a rule's scan so
 * work it out again for the regions an edit reached alone, where both worked out every region at every state (qti's
 * write compile at hub f1bf91a2f: about 34M existence shapes in its read-backs' rewrite passes).
 */
const keptOf = <T>(
	store: WeakMap<DagEditor, Map<Cell, Kept<T>>>,
	cx: RewriteCx,
	cell: Cell,
	region: Region,
	shape: () => T
): T => {
	let kept = store.get(cx.editor)
	if (kept === undefined) {
		kept = new Map()
		store.set(cx.editor, kept)
	}
	const known = kept.get(cell)
	if (known?.node === region && known.at >= cx.cells.stamp(cell)) {
		return known.value
	}
	const value = shape()
	kept.set(cell, { node: region, at: cx.editor.version, value })
	return value
}

/** Each editor's regions' existence shapes, by cell (shapedOf). */
const shapes = new WeakMap<DagEditor, Map<Cell, Kept<ExistenceShape>>>()

/** A region's existence shape (shapedExistence), kept by the editor (keptOf). */
const shapedOf = (cx: RewriteCx, cell: Cell, region: Region): ExistenceShape =>
	keptOf(shapes, cx, cell, region, () => shapedExistence(cx, cell, region))

/**
 * The number of groups `occurrences` form, two occurrences in one group when a chain of shared variables joins them; a
 * region equality makes its two variables one.
 */
const groups = (region: Region, occurrences: ReadonlyArray<Occurrence>): number => {
	const parent = new Map<string, string>()
	const find = (x: string): string => {
		let root = x
		for (let up = parent.get(root); up !== undefined && up !== root; up = parent.get(root)) {
			root = up
		}
		parent.set(x, root)
		return root
	}
	const union = (a: string, b: string): void => {
		const ra = find(a)
		const rb = find(b)
		if (ra !== rb) {
			parent.set(ra, rb)
		}
	}
	for (const e of region.equalities) {
		union(`v${e.a.id}`, `v${e.b.id}`)
	}
	for (const o of occurrences) {
		parent.set(`o${o.id}`, find(`o${o.id}`))
		for (const b of o.bindings) {
			union(`o${o.id}`, `v${b.var.id}`)
		}
	}
	return new Set(occurrences.map((o) => find(`o${o.id}`))).size
}

/** The occurrences of `region` outside the existence test `e`. */
const restOf = (region: Region, e: Existential): ReadonlyArray<Occurrence> =>
	region.occurrences.filter((x) => !e.occurrences.some((o) => o.id === x.id))

/**
 * A row restriction: a node that delivers the rows of the cell it reads it keeps, under that cell's columns by their
 * names. A filter keeps its input's rows by its predicate's conjuncts, each a restriction alone, which an occurrence
 * leaving the region may take with it; a semi- or an anti-join keeps its left side's by its condition (rel.ts
 * conditionOf), one test of each row against its right side's rows, so none of its conjuncts leaves it (`whole`,
 * ownConditions). A mark join keeps every row of its left side beside a mark, under a heading of its own (rel.ts
 * keptRowsOf), so it restricts none. The cell it keeps the rows of, the conjuncts it keeps them by, and whether they are one test.
 */
interface Restriction {
	readonly input: Cell
	readonly conditions: ReadonlyArray<ScalarExpr>
	readonly whole: boolean
}

/** The row restriction `node` is (Restriction), or undefined where it is none. */
const restrictionOf = (node: Cell["current"]): Restriction | undefined => {
	if (node.kind === "Filter") {
		return { input: node.input, conditions: conjuncts(node.pred), whole: false }
	}
	const condition = conditionOf(node)
	return condition === undefined || keptRowsOf(node) === undefined
		? undefined
		: { input: condition.left, conditions: condition.on, whole: true }
}

/** A row restriction stacked over a region (restrictionsAbove): its cell, the cell it reads, and its conjuncts. */
interface Above {
	readonly at: Cell
	readonly below: Cell
	readonly conditions: ReadonlyArray<ScalarExpr>
	readonly whole: boolean
}

/**
 * The row restrictions stacked over `cell`, nearest first, each with the cell it reads: each single reader above it
 * while it is a restriction of it (restrictionOf), a filter of it or a semi- or an anti-join whose left side it is,
 * whose columns are its input's, so each reads the region's columns by their names. A semi-join a rewrite set over the
 * region, under the filters over it, is one: an occurrence that left it stands between the region and the conditions
 * the next one leaves with.
 */
const restrictionsAbove = (cx: RewriteCx, cell: Cell): ReadonlyArray<Above> => {
	const [above, ...more] = cx.cells.readers(cell)
	if (above === undefined || more.length > 0) {
		return []
	}
	const restriction = restrictionOf(above.current)
	return restriction === undefined || restriction.input !== cell
		? []
		: [
				{ at: above, below: cell, conditions: restriction.conditions, whole: restriction.whole },
				...restrictionsAbove(cx, above)
			]
}

/** The names of the columns of `node` the expression tree `e` reads. */
const readOf = (e: ScalarExpr, node: NodeId): ReadonlyArray<FieldName> =>
	columnReads([e]).flatMap((r) => (r.node === node ? [r.name] : []))

/**
 * How an existence test leaves its region (ownConditions): the row restrictions stacked over the region, nearest
 * first, each with its conjuncts that read the test's own variables, which go with it: those that read nothing else of
 * the region into the existence test (`moving`), and those that read the rest of the region too, which join the test
 * to it, into the semi-join's condition (`joining`). A test with no variable of its own takes no restriction.
 */
interface Leaving {
	readonly existential: Existential
	readonly filters: ReadonlyArray<Leaves>
}

/** A row restriction over a region an occurrence leaves, and its conjuncts that go with it (Leaving). */
interface Leaves extends Above {
	readonly moving: ReadonlyArray<ScalarExpr>
	readonly joining: ReadonlyArray<ScalarExpr>
}

/**
 * How `e` leaves the region `cell`, one way or none: none where its own variables are what the region delivers. Each
 * must be read, past the region, only by conjuncts of the row restrictions stacked over it (restrictionsAbove) that read
 * nothing outside the region but constants and parameters, each a filter's, as a semi- or an anti-join's condition is
 * one test of the region's rows against its right side's and stays its (Restriction `whole`), and by nothing that
 * reads the topmost of them (the region where none is), which no root may stand at nor any scope expression read. What
 * a reader reads of it is what it needs given its whole heading and every variable of a region bound (analysis/demand
 * readerNeeds), at least what its readers demand. Such a variable is a witness only its conditions read, `b.during`
 * matched beside a room and read by `b.during && b.during` alone, or by `r.allen(b.during, ALLEN.intersects,
 * a.during)` beside another occurrence's `a.during`: the occurrence and those conditions are one existence test, an
 * EXISTS read once, the conditions that read the rest of the region its correlation, where as a join operand under the
 * region's DISTINCT it made a product of the region's rows with the occurrence's (serving's GiST kept case, X37:
 * 20,000 rows each side, 4 * 10^8 pairs). A semi-join an occurrence that left first set over the region stands under
 * the filters (restrictionsAbove), and the next one's conditions are read past it: two Dpow occurrences and a
 * PolyContain under the region's DISTINCT, PolyContain's test set first, the second Dpow's own variable read by
 * `v14.tick0 >= p0_0 or v4.tick0 = p0_1` alone, which as a join operand made the product serving's generated workload
 * hung on.
 */
const ownConditions = (cx: RewriteCx, cell: Cell, e: Existential): ReadonlyArray<Leaving> => {
	if (e.own.length === 0) {
		return [{ existential: e, filters: [] }]
	}
	const own = new Set(e.own.map((v) => v.name))
	const chain = restrictionsAbove(cx, cell)
	const filters: Array<Leaves> = []
	for (const f of chain) {
		const moving: Array<ScalarExpr> = []
		const joining: Array<ScalarExpr> = []
		for (const part of f.conditions) {
			const read = readOf(part, f.below.id)
			if (!read.some((n) => own.has(n))) {
				continue
			}
			if (f.whole || part.deps.nodes.some((n) => n !== f.below.id)) {
				return []
			}
			if (read.every((n) => own.has(n))) {
				moving.push(part)
			} else {
				joining.push(part)
			}
		}
		filters.push({ ...f, moving, joining })
	}
	const top = chain.at(-1)?.at ?? cell
	if (cx.editor.isRoot(top) || [cell, ...chain.map((f) => f.at)].some((c) => cx.cells.lateral(c))) {
		return []
	}
	const delivered = { node: top, label: top.id, heading: top.current.heading }
	const readAbove = cx.cells.readers(top).some((reader) => {
		const node = reader.current
		const needs = readerNeeds<EditRefs>(
			node,
			delivered,
			new Set(node.heading.map((c) => c.name)),
			new Set(node.kind === "MatchRegion" ? node.vars : [])
		)
		return [...needs].some((n) => own.has(n))
	})
	return readAbove ? [] : [{ existential: e, filters }]
}

/**
 * Whether a conjunct of a row restriction over `region` (`restrictionsAbove`) reads a variable `e`'s occurrences alone
 * bind, one a class equality ties to the rest of the region and so none of their own (shapedExistence), beside a
 * variable of a class none of their bindings is in: a condition that joins the test to the rest of the region past the
 * class equality, as the digest equality a join of a digested text states joins the text's digest to the other side's
 * text, `h = sha256(u)` beside `t = u` (check/checker.ts #stateDigests); conjuncts that each read one side join
 * nothing. Such a variable leaves the region for its class's other binder, so the rewrite reads the condition there,
 * `h = sha256(t)`, which reads the test no longer: the read of T then binds its text by the test's row alone, seeks by
 * no digest and is refused as undigested (test/unit/physical/digest-seeks, "a joined text" and "a shared variable").
 * Such a test stays a join operand, read where its rows drive the condition. A condition over the test's own variables
 * and the rest of the region is the semi-join's own (ownConditions), read where the test's rows are.
 */
const joinedAbove = (cx: RewriteCx, cell: Cell, region: Region, e: Existential): boolean => {
	const bindings = e.occurrences.flatMap((o) => o.bindings)
	const rest = restOf(region, e)
	const classOf = boundClasses(region)
	const own = new Set(
		bindings
			.filter(
				(b) =>
					!e.own.some((v) => v.id === b.var.id) &&
					!rest.some((x) => x.bindings.some((q) => q.var.id === b.var.id))
			)
			.map((b) => b.var.name)
	)
	if (own.size === 0) {
		return false
	}
	const classes = new Set(bindings.map((b) => classOf(b.var)))
	const apart = new Set(region.vars.filter((v) => !classes.has(classOf(v))).map((v) => v.name))
	return restrictionsAbove(cx, cell).some(({ below, conditions }) =>
		conditions.some((part) => {
			const read = readOf(part, below.id)
			return read.some((n) => own.has(n)) && read.some((n) => apart.has(n))
		})
	)
}

/**
 * Whether the existence test `e` leaves `region` joining no two inputs without a condition: it leaves occurrences of
 * the region, in as many groups as the region has, or one fewer where the test is a group alone, sharing no variable,
 * as one that binds none or binds only its own (shapedExistence) is, whose removal joins nothing the region did not.
 */
const connects = (region: Region, e: Existential): boolean => {
	const rest = restOf(region, e)
	return isNonEmpty(rest) && groups(region, rest) <= groups(region, region.occurrences)
}

/**
 * Whether `o`, read at `columns` beside its constants, binds a physical key of its source: at most one row of it per
 * binding of the others.
 */
const keyedRead = (
	physical: CellPhysical,
	o: Occurrence,
	columns: ReadonlyArray<FieldName>
): boolean =>
	keyedBy(physical.props(o.source), [...columns, ...o.constants.map((c) => c.column)])?.just.outer
		.length === 0

/**
 * Whether removing the test `e` keeps the restriction reaching every other occurrence's read (demand/restriction.ts
 * restrictionKept), so none is read at fewer columns than the region bound it at.
 */
const keepsRestriction = (region: Region, e: Existential): boolean =>
	restrictionKept(
		linkedColumns(region),
		linkedColumns({ ...region, occurrences: restOf(region, e) })
	)

/**
 * Whether the test `e` can only filter the region left once it is removed, never drive it: that region has roots
 * (demand/restriction.ts roots), one occurrence binding a key of every other through their keys, so each of its rows
 * is a root row's with one row of each other beside it and no product is left for the existence test to filter; and
 * the test binds no key of any root, so no read of it first could single out the root's rows by their key. Such a test
 * is one probe at its key per row, whatever restriction its removal takes; one that binds a root's key may be the
 * smaller side the region is read from, and stays a join operand.
 */
const onlyFilters = (physical: CellPhysical, region: Region, e: Existential): boolean => {
	const rest = restOf(region, e)
	const at = (place: number): Occurrence =>
		defined(rest[place], "an occurrence of the region, place for place")
	const found = roots({ ...region, occurrences: rest }, (place, columns) =>
		keyedRead(physical, at(place), columns)
	)
	const classOf = regionVarClasses(region)
	const checked = new Set(e.occurrences.flatMap((o) => o.bindings.map((b) => classOf(b.var))))
	return (
		found.length > 0 &&
		found.every((place) => {
			const root = at(place)
			return !keyedRead(
				physical,
				root,
				root.bindings.flatMap((b) => (checked.has(classOf(b.var)) ? [b.column] : []))
			)
		})
	)
}

/**
 * The columns of `o` the region holds from outside it beside its constants: each it binds to a class the region's
 * correlation holds.
 */
const heldColumns = (region: Region, o: Occurrence): ReadonlyArray<FieldName> => {
	const classOf = regionVarClasses(region)
	const held = new Set(region.correlated.map((c) => classOf(c.var)))
	return o.bindings.flatMap((b) => (held.has(classOf(b.var)) ? [b.column] : []))
}

/** Whether the region holds a column of `o` from outside it: a constant of it, or a class its correlation holds. */
const heldOutside = (region: Region, o: Occurrence): boolean =>
	o.constants.length > 0 || heldColumns(region, o).length > 0

/**
 * Whether the region binds `leaving`'s test by more than the pairs it shares with the rest: a column of it held from
 * outside (heldOutside), or a conjunct joining it to the rest (ownConditions `joining`).
 */
const heldOrJoined = (region: Region, leaving: Leaving): boolean =>
	leaving.existential.occurrences.some((o) => heldOutside(region, o)) ||
	leaving.filters.some((f) => f.joining.length > 0)

/**
 * Whether an occurrence of `leaving`'s test reads at most one row at each evaluation of the region, whatever the rest
 * binds, and so drives it: a physical key of its source is held by its constants and the classes the region's
 * correlation holds (heldColumns), the empty key of a source of one row, a context's claims, among them. An occurrence
 * that reads at most one row drives whether a key equality held from outside the region or a conjunct joining it to the
 * rest binds the test (heldOrJoined): its join multiplies no row of the rest, so a semi-join removes no product, and
 * the rest is read at the values its row binds (lower/shapes/region chainOrder leads with it), where an existence test
 * reads the rest at every value of them and tests each row against it, and a semi-join a joining conjunct conditions is
 * never driven (cte-policy semiJoinDriven reads its pairs alone). It is never moved into an existence test. One held
 * from nowhere that only pairs bind stays one, which its row drives at the pairs (semiJoinDriven).
 */
const keyedOutside = (physical: CellPhysical, region: Region, leaving: Leaving): boolean =>
	heldOrJoined(region, leaving) &&
	leaving.existential.occurrences.some((o) => keyedRead(physical, o, heldColumns(region, o)))

/**
 * Whether `leaving`'s test may leave its region (the R02 pass's conditions): none of it drives the region
 * (keyedOutside), and its removal keeps every restriction (keepsRestriction) or leaves it to filter alone
 * (onlyFilters).
 */
const admits = (physical: CellPhysical, region: Region, leaving: Leaving): boolean =>
	!keyedOutside(physical, region, leaving) &&
	(keepsRestriction(region, leaving.existential) ||
		onlyFilters(physical, region, leaving.existential))

/**
 * The first of `admitted` an occurrence of which keys no physical key of its source at its bound and constant columns,
 * or the first.
 */
const unkeyedFirst = (physical: CellPhysical, admitted: NonEmptyReadonlyArray<Leaving>): Leaving =>
	admitted.find((l) =>
		l.existential.occurrences.some(
			(o) =>
				!keyedRead(
					physical,
					o,
					o.bindings.map((b) => b.column)
				)
		)
	) ?? admitted[0]

/** A region the rule is at (existenceRule): its cell and node, and its existence shape (shapedOf). */
interface At {
	readonly cx: RewriteCx
	readonly cell: Cell
	readonly region: Region
	readonly shape: ExistenceShape
}

/**
 * The tests `leaving`'s test grows into with one more occurrence of the region it pins, each with how it would leave
 * (ownConditions): one that may stand in a test (ExistenceShape `testable`), read laterally by nothing, binding a class
 * the test binds or a conjunct joining it to the rest reads, with which the test is existence-only together (`testOf`),
 * a variable their own that the test bound or that conjunct read. Once the test left alone, only that occurrence would
 * bind the variable: a join operand the test's semi-join reads, which multiplies the region's rows under its DISTINCT
 * (lane S-PUSH's token 3: `box r2 CROSS JOIN box r3 WHERE EXISTS (SELECT 1 FROM box r5 WHERE r3.k BETWEEN r5.k AND
 * r2.k)`). One whose variables are read outside the two, by a reader or a whole restriction (ownConditions), pins
 * nothing: it is a contribution, which the test reads where it is.
 */
const pinsOf = ({ cx, cell, region, shape }: At, leaving: Leaving): ReadonlyArray<Leaving> => {
	const e = leaving.existential
	const bound = new Set(e.occurrences.flatMap((o) => o.bindings.map((b) => b.var.id)))
	const joined = new Set(
		leaving.filters.flatMap((f) => f.joining.flatMap((part) => readOf(part, f.below.id)))
	)
	const classes = new Set([
		...e.occurrences.flatMap((o) => o.bindings.map((b) => shape.classOf(b.var))),
		...region.vars.filter((v) => joined.has(v.name)).map(shape.classOf)
	])
	return shape.testable
		.filter(
			(x) =>
				!e.occurrences.some((o) => o.id === x.id) &&
				!cx.cells.lateral(x.source) &&
				x.bindings.some((b) => classes.has(shape.classOf(b.var)))
		)
		.flatMap((x) => shape.testOf([...e.occurrences, x]))
		.filter((grown) =>
			grown.own.some(
				(v) => !e.own.some((w) => w.id === v.id) && (bound.has(v.id) || joined.has(v.name))
			)
		)
		.flatMap((grown) => ownConditions(cx, cell, grown))
}

/** `leaving`'s test grown by the occurrences it pins (pinsOf), one at a time, until it pins none. */
const closed = (at: At, leaving: Leaving): Leaving => {
	const [pin] = pinsOf(at, leaving)
	return pin === undefined ? leaving : closed(at, pin)
}

/**
 * How the test the existence test `e` grows into (closed) leaves the region `at` is at, one way or none: none where its
 * own variables are what the region delivers (ownConditions), a lateral read names one of its occurrences' sources, a
 * condition joins it to the rest past a class equality (joinedAbove), or its removal joins two inputs without a
 * condition (connects). A test that pins all the rest of its region is the region's whole test, and none of it leaves:
 * the test alone would leave the rest behind it, the variable the two relate read by its semi-join, one EXISTS split in
 * two.
 */
const leavingOf = (at: At, e: Existential): ReadonlyArray<Leaving> => {
	const { cx, cell, region } = at
	return ownConditions(cx, cell, e)
		.map((seed) => closed(at, seed))
		.filter(
			(test) =>
				!test.existential.occurrences.some((o) => cx.cells.lateral(o.source)) &&
				!joinedAbove(cx, cell, region, test.existential) &&
				connects(region, test.existential)
		)
}

/**
 * The rest of a region whose reads of the region's columns `renamed` names read the columns they are renamed to: each
 * occurrence's constants, and every cell of its source's subtree that reads the region, rewritten (the cells returned,
 * by label); an occurrence that reads none of them as it was.
 */
const redirectReads = (
	ed: DagEditor,
	region: Cell,
	rest: ReadonlyArray<Occurrence>,
	renamed: ReadonlyMap<FieldName, FieldName>
): { readonly occurrences: ReadonlyArray<Occurrence>; readonly cells: ReadonlyArray<NodeId> } => {
	if (renamed.size === 0) {
		return { occurrences: rest, cells: [] }
	}
	const copy = ed.copier((ref, expr) => {
		const to = ref.node === region.id ? renamed.get(ref.name) : undefined
		return to === undefined
			? undefined
			: ed.expr({
					kind: "column",
					column: { node: region.id, name: to },
					args: [],
					type: expr.type,
					nonNull: expr.nonNull
				})
	})
	const cells: Array<NodeId> = []
	for (const c of new Set(rest.flatMap((x) => [...DagEditor.subtree(x.source)]))) {
		const node = c.current
		if (!exprsOf(node).some((e) => readsNode(e, region.id))) {
			continue
		}
		const next = drive(
			mapNode<EditRefs, EditRefs>(node, { ...keptRefs, expr: (e) => copy.of(e) }),
			(input) => input
		)
		if (next !== node) {
			ed.set(c, next)
			cells.push(c.id)
		}
	}
	return {
		occurrences: rest.map((x) => ({
			...x,
			constants: x.constants.map((k) => ({ ...k, expr: copy.of(k.expr) }))
		})),
		cells
	}
}

/**
 * What the existence test `leaving` becomes on leaving its region (ownConditions): its region `right`, under the
 * conditions that read the test's own variables alone, each reading the variable of `right` of the same name where it
 * read its filter's input's; the region alone where none does.
 */
const existenceTest = (
	ed: DagEditor,
	region: Region,
	right: Cell,
	leaving: Leaving,
	own: ReadonlySet<FieldName>
): Cell => {
	const conditions = leaving.filters.flatMap((f) =>
		f.moving.map((part) => ({ below: f.below, part }))
	)
	const [first] = conditions
	if (first === undefined) {
		return right
	}
	const below = new Set(conditions.map((c) => c.below.id))
	const copy = ed.copier((ref, expr) =>
		below.has(ref.node) && own.has(ref.name)
			? ed.expr({
					kind: "column",
					column: { node: right.id, name: ref.name },
					args: [],
					type: expr.type,
					nonNull: expr.nonNull
				})
			: undefined
	)
	return ed.add({
		kind: "Filter",
		input: right,
		pred: conjunction(
			ed,
			conditions.map((c) => copy.of(c.part)),
			first.part
		),
		heading: right.current.heading,
		meta: derivedMeta(region.meta),
		loc: undefined
	})
}

/** A cell as a side of a semi-join's condition reads it (logical/join-condition.ts): its label and its heading. */
const sideOf = (cell: Cell): { readonly id: NodeId; readonly heading: Heading } => ({
	id: cell.id,
	heading: cell.current.heading
})

/**
 * A copy of conditions over the inputs `below` of the row restrictions over a region an occurrence `o` left
 * (ownConditions), reading each of `o`'s variables, by their `names`, at `test`, the existence test, whose variables
 * bear them, and every other variable of the region at `region`, a side of the region `o` left, which still delivers
 * it.
 */
const sidesCopy = (
	ed: DagEditor,
	below: ReadonlySet<NodeId>,
	names: ReadonlySet<FieldName>,
	region: Cell,
	test: Cell
): Fold<ScalarExpr, ScalarExpr> =>
	ed.copier((ref, expr) =>
		below.has(ref.node)
			? ed.expr({
					kind: "column",
					column: { node: (names.has(ref.name) ? test : region).id, name: ref.name },
					args: [],
					type: expr.type,
					nonNull: expr.nonNull
				})
			: undefined
	)

/**
 * The condition of the semi-join of `left`, a side of the region the occurrence `leaving` takes out of it, and `test`,
 * the existence test it becomes: the pairs of their shared variables (`pairs`), then the conditions joining them
 * (ownConditions `joining`), each reading the occurrence's variables, by their `names`, at the test and every other
 * variable at the region (sidesCopy). A joining condition that is a disjunction of one reading the occurrence's
 * variables and one reading none of them, A(o) ∨ B, is a conjunct of it like any other: the semi-join is one, so the
 * region stays one rule's, which a search ranks and a take reads, and the lowering spells the disjunction as an EXISTS
 * for each of its sides (lower/conservative/semi-join/exists.ts splitOf).
 */
const semiJoinOn = (
	ed: DagEditor,
	leaving: Leaving,
	names: ReadonlySet<FieldName>,
	left: Cell,
	test: Cell,
	pairs: ReadonlyArray<{ readonly left: FieldName; readonly right: FieldName }>
): ReadonlyArray<ScalarExpr> => {
	const across = sidesCopy(ed, new Set(leaving.filters.map((f) => f.below.id)), names, left, test)
	return [
		...pairConjuncts((spec) => ed.expr(spec), sideOf(left), sideOf(test), pairs),
		...leaving.filters.flatMap((f) => f.joining.map((part) => across.of(part)))
	]
}

/**
 * Each row restriction over a region `o` left (ownConditions), which reads what the region became (restrictionOf): it
 * delivers that, a filter keeping the conjuncts that read none of `o`'s own variables `own`, and one left with none its
 * input, a semi- or an anti-join keeping its whole condition, which reads none of them. The restrictions it set.
 */
const leftConditions = (
	ed: DagEditor,
	leaving: Leaving,
	own: ReadonlySet<FieldName>
): ReadonlyArray<NodeId> => {
	const set: Array<NodeId> = []
	for (const f of leaving.filters) {
		const node = f.at.current
		const { input, conditions } = defined(
			restrictionOf(node),
			"a row restriction over the region (restrictionsAbove)"
		)
		const kept = conditions.filter((part) => !readOf(part, input.id).some((n) => own.has(n)))
		const below = input.current.heading
		if (node.kind === "SemiJoin" || node.kind === "AntiJoin") {
			invariant(
				kept.length === conditions.length,
				"a semi- or an anti-join's condition reads none of the occurrence's own variables (ownConditions)"
			)
			ed.set(f.at, { ...node, heading: below, meta: restrictMeta(node.meta, below) })
			set.push(f.at.id)
			continue
		}
		invariant(
			node.kind === "Filter",
			"a row restriction is a filter or a semi- or an anti-join (restrictionOf)"
		)
		const [like] = kept
		if (like === undefined) {
			ed.redirect(f.at, input)
			continue
		}
		ed.set(f.at, {
			...node,
			pred: kept.length === conditions.length ? node.pred : conjunction(ed, kept, like),
			heading: below,
			meta: restrictMeta(node.meta, below)
		})
		set.push(f.at.id)
	}
	return set
}

const rewrite = (cx: RewriteCx, cell: Cell, region: Region, leaving: Leaving): boolean => {
	const ed: DagEditor = cx.editor
	const above = ed.above(cell)
	if (above === undefined) {
		return false
	}
	const members = leaving.existential.occurrences
	/**
	 * The test's own variables (shapedExistence), which leave the region with it, read by the conditions that go with
	 * it.
	 */
	const ownIds = new Set(leaving.existential.own.map((v) => v.id))
	const ownNames = new Set(leaving.existential.own.map((v) => v.name))
	const classOf = boundClasses(region)
	const rest = restOf(region, leaving.existential)
	/**
	 * The variables each of the rest binds without reading their classes (unreadBindings): the binders a variable of the
	 * test may stand as, never a correlated source's binding of a class it reads, which would read itself.
	 */
	const unread = rest.flatMap((x) => {
		const classes = unreadBindings(region, x, regionReads(cell, x), classOf)
		return x.bindings.flatMap((q) => (classes.has(classOf(q.var)) ? [q.var] : []))
	})
	/**
	 * The variable of each of the test's variables' classes the rest of the region binds without reading it (`unread`),
	 * by the variable: itself where another occurrence binds it so, else the first another occurrence binds so of its
	 * class, which a where equated to it (shapedExistence, which counts those binders alone): the semi-join reads that
	 * one, and the test's own, bound by the test alone, leaves the region. A correlated source's binding of the variable
	 * it reads stands for none of it, as it would read itself: `Owned.bind({ owner: slot.item })` matched at `id:
	 * slot.item` beside `slot.item = item.id`, Item the occurrence moved, is no binder of `slot.item`, which Slot's
	 * `item.id` stands for.
	 */
	const boundBy = new Map<VarId, VarDecl>()
	for (const b of members.flatMap((o) => o.bindings).filter((x) => !ownIds.has(x.var.id))) {
		const own = unread.some((v) => v.id === b.var.id)
		const other = unread.find((v) => classOf(v) === classOf(b.var))
		boundBy.set(
			b.var.id,
			own ? b.var : defined(other, "a class another occurrence binds (shapedExistence)")
		)
	}
	/**
	 * The test's variables the rest binds none of without reading them, each by the one of its class the rest binds
	 * so.
	 */
	const replaced = new Map(
		[...boundBy].flatMap(([id, v]) => (v.id === id ? [] : [[id, v] as const]))
	)
	/**
	 * A variable of the rest of the region: the test's own the rest binds no longer without reading it, its class's
	 * (`boundBy`), wherever the rest names it, an equality, a correlation or a binding.
	 */
	const kept = (v: VarDecl): VarDecl => replaced.get(v.id) ?? v
	/**
	 * Each of the test's variables the rest binds no longer, by its name, the name of the one of its class the rest
	 * binds, which stands for it in every row: a correlated source of the rest that read it (`Owned.bind({ owner:
	 * item.owner })` beside `item.owner = slot.item`, Item the occurrence moved) reads that one instead, as it binds that
	 * one where it bound it (`kept`), so it follows the occurrence that binds it.
	 */
	const renamed = new Map(
		region.vars.flatMap((v) => {
			const to = replaced.get(v.id)
			return to === undefined ? [] : [[v.name, to.name] as const]
		})
	)
	const redirected = redirectReads(ed, cell, rest, renamed)
	/**
	 * Each shared variable and the witness variable that stands for it in the existence test, and each of the test's own
	 * variables and the variable of the existence test that stands for it.
	 */
	const fresh = new Map<VarId, { readonly shared: VarDecl; readonly witness: VarDecl }>()
	const ownFresh = new Map<VarId, VarDecl>()
	/** The variable of the existence test that stands for `v`, which the test binds: a fresh one, once for each. */
	const standIn = (v: VarDecl): VarDecl =>
		ownIds.has(v.id)
			? ownFresh.getOrInsertComputed(v.id, () => ({
					id: ed.freshVar(),
					name: v.name,
					type: v.type
				}))
			: fresh.getOrInsertComputed(v.id, () => ({
					shared: kept(v),
					witness: { id: ed.freshVar(), name: v.name, type: v.type }
				})).witness
	/** The test's occurrences in the existence test, each binding what stands for the variables it bound. */
	const occurrences = members.map((o) => {
		const bindings = o.bindings.map((b) => ({ column: b.column, var: standIn(b.var) }))
		return { id: ed.freshOccurrence(), source: o.source, bindings, constants: o.constants }
	})
	const witnesses = [...fresh.values()].map((f) => f.witness)
	const tested = [...witnesses, ...ownFresh.values()]
	const right = ed.add({
		kind: "MatchRegion",
		scope: ed.freshScope(),
		vars: tested,
		occurrences,
		equalities: region.equalities.flatMap((e) =>
			ownIds.has(e.a.id) ? [{ a: standIn(e.a), b: standIn(e.b) }] : []
		),
		correlated: [],
		heading: tested.map((w) => ({ name: w.name, type: w.type })),
		meta: derivedMeta(region.meta),
		loc: undefined
	})
	const test = existenceTest(ed, region, right, leaving, ownNames)
	/** Each shared variable the semi-join equates, at the binder of its class the region keeps, and its witness. */
	const pairs = [...fresh.values()].map(({ shared, witness }) => ({
		left: shared.name,
		right: witness.name
	}))
	/** The test's variables by their names, which the conditions joining it to the rest of the region read. */
	const names = new Set(members.flatMap((o) => o.bindings.map((b) => b.var.name)))
	/**
	 * The semi-join reads the shared variables as columns of the remaining region: one the region does not deliver
	 * (a join variable outside its heading) widens it, a variable the test alone bound leaves it for its class's
	 * (`kept`), and a projection restores the heading the region had.
	 */
	/**
	 * What the region delivers once the test leaves it: its heading but the test's own variables, which no reader
	 * reads.
	 */
	const delivered = region.heading.filter((c) => !ownNames.has(c.name))
	const heading = widenedHeading(
		delivered.filter((c) => !region.vars.some((v) => v.name === c.name && replaced.has(v.id))),
		[...fresh.values()].map((f) => f.shared)
	)
	const restored =
		replaced.size > 0 || heading.length !== delivered.length
			? delivered.map((c) => {
					const v = region.vars.find((x) => x.name === c.name)
					return { column: c, from: v === undefined ? c.name : kept(v).name }
				})
			: undefined
	ed.set(cell, {
		...region,
		vars: region.vars.filter((v) => !replaced.has(v.id) && !ownIds.has(v.id)),
		occurrences: redirected.occurrences.map((x) => ({
			...x,
			bindings: x.bindings.map((q) => ({ ...q, var: kept(q.var) }))
		})),
		equalities: region.equalities.flatMap((e) => {
			const [a, b] = [kept(e.a), kept(e.b)]
			return a.id === b.id || ownIds.has(a.id) ? [] : [{ a, b }]
		}),
		correlated: region.correlated.map((c) => ({ ...c, var: kept(c.var) })),
		heading,
		meta: derivedMeta(region.meta)
	})
	const outputs: Array<NodeId> = [cell.id, right.id, test.id, ...redirected.cells]
	above.insert((left) => {
		const semi = ed.add({
			kind: "SemiJoin",
			left,
			right: defined(
				semiJoinRight(cellGraph, left, test),
				"an existence test's sources read nothing outside them (shapedExistence), so none of its region"
			),
			on: semiJoinOn(ed, leaving, names, left, test, pairs),
			heading,
			meta: restored === undefined ? restrictMeta(region.meta, heading) : derivedMeta(region.meta),
			loc: undefined
		})
		outputs.push(semi.id)
		if (restored === undefined) {
			return semi
		}
		const projected = ed.add({
			kind: "ProjectSet",
			input: semi,
			out: restored.map(({ column, from }) => ({
				name: column.name,
				expr: ed.column(
					semi,
					defined(
						heading.find((h) => h.name === from),
						"a column the semi-join delivers"
					)
				)
			})),
			heading: delivered,
			meta: restrictMeta(region.meta, delivered),
			loc: undefined
		})
		outputs.push(projected.id)
		return projected
	})
	appendAll(outputs, leftConditions(ed, leaving, ownNames))
	const equality = witnesses.map((w) => carrierEquality(baseOf(w.type).carrier))
	const sources = members.map((o) => o.source.id)
	cx.certify(
		certificate({
			rule: semiJoinRule,
			inputs: [...sources, cell.id, ...leaving.filters.map((f) => f.at.id)],
			outputs,
			premises: nodePremises(sources),
			context: "queryLocal",
			preservedHeading: delivered.map((c) => c.name),
			equality,
			coercion: [],
			params: []
		})
	)
	return true
}

/**
 * The semi-join of a match region's existence test (semiJoinRule), by a way it leaves the region (leavingOf): a lone way
 * whose test is held and joined by nothing but its pairs and keeps every restriction leaves before the region's
 * physical analyses are read, as nothing of it drives the region (keyedOutside); else a way the analyses admit
 * (admits), an unkeyed one first (unkeyedFirst).
 */
const existenceRule: Rule = {
	name: semiJoinRule,
	at: (cell, cx) => {
		const node = cell.current
		if (node.kind !== "MatchRegion") {
			return false
		}
		const at: At = { cx, cell, region: node, shape: shapedOf(cx, cell, node) }
		const connected = at.shape.existentials.flatMap((e) => leavingOf(at, e))
		const [only, ...more] = connected
		if (only === undefined) {
			return false
		}
		if (
			more.length === 0 &&
			!heldOrJoined(node, only) &&
			keepsRestriction(node, only.existential)
		) {
			return rewrite(cx, cell, node, only)
		}
		return overPhysical(({ physical }) => {
			const admitted = connected.filter((leaving) => admits(physical, node, leaving))
			return isNonEmpty(admitted) && rewrite(cx, cell, node, unkeyedFirst(physical, admitted))
		})
	}
}

/**
 * A set comparison over equal headings is an existence test on every column ("NOT EXISTS for
 * anti-matches"): L intersect R is the rows of L with an equal row in R, and L except R those without one, compared
 * under each column's native equality, which is the set operators' own (no NULL ever makes them differ).
 * The semi- or anti-join lets PostgreSQL probe R's indexes instead of hashing both sides into an in-memory SetOp.
 *
 * Physically the two are different forms: INTERSECT and EXCEPT deduplicate their whole heading, while a semi- or
 * anti-join keeps its left input's multiplicity and does not repair a repeating left input. The rewrite
 * is admitted only with a multiplicity proof: a physical key of the left input on the heading,
 * proved in the artifact's evidence context and not merely per outer row, so the left side has one row per tuple and
 * the semi- or anti-join has the set operator's 0/1 result whatever the right side repeats. The key's premises and
 * context are the certificate's. Otherwise the set form stays, as it does for a node compared with itself, whose rows
 * are its own or none: a condition over two sides that are one node names neither (ir/dag.ts relNode).
 */
const antiJoinRule = "R02.antiJoin"

const setComparison: Rule = {
	name: antiJoinRule,
	at: (cell, cx) => {
		const ed = cx.editor
		const node = cell.current
		if (node.kind !== "Intersect" && node.kind !== "Difference") {
			return false
		}
		if (DagEditor.correlated(node.right)) {
			return false
		}
		const { left, right } = node
		return cx.cells.lateral(right) || left === right
			? false
			: overPhysical(({ physical }) => {
					const equality = node.heading.map((c) => carrierEquality(baseOf(c.type).carrier))
					const unique = keyedBy(
						physical.props(left),
						node.heading.map((c) => c.name)
					)
					if (unique === undefined || unique.just.outer.length > 0) {
						return false
					}
					const on = pairConjuncts(
						(spec) => ed.expr(spec),
						sideOf(left),
						sideOf(right),
						node.heading.map((c) => ({ left: c.name, right: c.name }))
					)
					cx.certify(
						certificate({
							rule: node.kind === "Intersect" ? semiJoinRule : antiJoinRule,
							inputs: [node.left.id, node.right.id],
							outputs: [cell.id],
							premises: [...unique.just.premises, ...nodePremises([node.left.id, node.right.id])],
							context: unique.just.context,
							preservedHeading: node.heading.map((c) => c.name),
							equality: [...equality, ...unique.just.equality],
							coercion: unique.just.coercions,
							params: []
						})
					)
					const kept = { left, on, heading: node.heading, meta: node.meta, loc: node.loc }
					ed.set(
						cell,
						node.kind === "Intersect"
							? {
									kind: "SemiJoin",
									...kept,
									right: defined(
										semiJoinRight(cellGraph, left, right),
										"a set comparison's right side reads nothing outside it (setComparison), so none of its left"
									)
								}
							: { kind: "AntiJoin", ...kept, right }
					)
					return true
				})
	}
}

export const existencePotential: Potential = (cx) => {
	let measure = 0
	for (const cell of cx.cells.order) {
		const node = cell.current
		if (
			node.kind === "MatchRegion" &&
			shapedOf(cx, cell, node).existentials.some((e) =>
				e.occurrences.every((o) => !cx.cells.lateral(o.source))
			)
		) {
			measure += (node.occurrences.length * (node.occurrences.length - 1)) / 2
		}
		if (node.kind === "Intersect" || node.kind === "Difference") {
			measure++
		}
	}
	return measure
}

/**
 * The R02 pass.
 *
 * R02: express existence as existence.
 *
 * Pattern: occurrences of a region that contribute only whether compatible facts exist: every variable they bind is
 * bound by another occurrence too, or is their own (below), so none of their columns is a contribution ("an unbound
 * matching field is existential ... only the former can be dropped by a semi-join transformation without an
 * additional proof"). The region's set is then the set of the other occurrences' bindings that have such facts:
 *
 *   pi_V(O1 |><| ... |><| Ok)  =  pi_V(O1 |><| ... |><| Oj)  semi-join  (Oj+1 |><| ... |><| Ok)  on their variables
 *
 * so the occurrences leave the region and become the right side of a SemiJoin over it: a region over the same sources
 * with fresh variables for the same columns and the same constants, correlated on the shared variables. The lowering
 * emits it as EXISTS (SELECT 1 ...), which PostgreSQL plans as a semi-join and which consumes one witness per selected
 * row instead of every matching one. Whether the EXISTS target list may also drop its DISTINCT is the separate
 * R02.existence multiplicity certificate of dedup placement.
 *
 * An existence test is one occurrence or the occurrences it grows into (Existential): ∃x∃s φ is one EXISTS over both
 * exactly when neither x's nor s's columns are read outside the two, which their own variables state (shapedExistence
 * `ownOf`). An occurrence's test pins another occurrence where, once the test left alone, only the other would bind a
 * variable the test bound or a condition joining it to the rest reads, the two existence-only together (pinsOf): the
 * other would stay behind as a join operand the test's semi-join reads, a product of it with the rest of the region
 * under the region's DISTINCT, each pair probed (lane S-PUSH's token 3, `box r2 CROSS JOIN box r3 WHERE EXISTS
 * (SELECT 1 FROM box r5 WHERE r3.k BETWEEN r5.k AND r2.k)`). The test grows by each occurrence it pins until it pins
 * none (closed) and leaves whole or not at all, under the one admission below: no semi-join's condition reads a
 * variable that only an occurrence existence-only with its test, left behind it, binds.
 *
 * A variable bound only by the test's occurrences, which nothing else of the region relates (its own, shapedExistence),
 * is a contribution, a dead witness, or a witness only its own conditions read. Demand pruning (../prune) makes a dead
 * one existential first; one the region's readers read is a contribution, and a match binding it is never touched. One
 * that only conjuncts of the filters over the region read, each reading nothing of the region but such variables, is a
 * witness of the test: the test leaves with it and those conjuncts, a filter over the right side, and
 *
 *   pi_V(sigma_{p(w)}(O1 |><| ... |><| Ok))  =  pi_V(O1 |><| ... |><| Oj)  semi-join  sigma_{p(w)}(Oj+1 ... Ok)
 *
 * for `w` the test's own and `p` reading `w` alone (ownConditions). What is over the region is its row restrictions
 * (restrictionsAbove): each filter of it and each semi- or anti-join whose left side it is, which keeps the region's
 * rows under its columns, a test that left first set over it among them, so the next one's conditions are read past
 * that test; a semi- or an anti-join's condition is one test against its right side and reads no witness. A test
 * binding nothing it shares is an EXISTS that reads nothing of the region, which PostgreSQL evaluates once, where the
 * join was a product of the region with it under the region's DISTINCT (X37, serving's GiST kept case: one backend for
 * minutes over 20,000 rows a side). A conjunct that reads the witness's variables and the rest of the region is the
 * semi-join's own condition, read where the witness's rows are. One that is a disjunction of a condition reading the
 * witness's variables and one reading none of them, A(w) ∨ B, is such a condition too, and the semi-join stays one, so
 * the region stays one rule's, which a search ranks and a take reads (semiJoinOn): the lowering spells it as an EXISTS
 * for each side of the disjunction, ∃w (A(w) ∨ B) as ∃w A(w) ∨ (B ∧ ∃w), neither reading a pair of a witness row and a
 * region row (lower/conservative/semi-join/exists.ts splitOf). A correlated source, a source some expression reads
 * laterally (another occurrence's constant included), a constant that reads another node, and a region on a recursive
 * step are refused: the semi-join's right side is evaluated in another scope. So is a region a correlated source of
 * which is read past it too, one node the DAG shares between the region's occurrence and another reader of the region
 * (`r.not` of a sub-read the region matches, bound by the same variable): the semi-join set over the region would take
 * that reader, and the shared source would read the region's columns where nothing binds them (DagEditor above).
 *
 * An intersection or a difference is likewise an existence test on every column, and becomes a SemiJoin or an AntiJoin
 * (R02.antiJoin), lowered as EXISTS or NOT EXISTS, when its left input is proved physically unique.
 *
 * A shared variable the region does not deliver (a join variable outside its heading, which validation allows) is
 * read by the semi-join from the region widened by it, and a projection restores the region's heading.
 *
 * Which test, and whether any. Being existence-only is necessary, not sufficient: the rewrite must yield one witness
 * per parent with the least work. Four conditions decide it, each structural and deterministic, each of the grown test
 * whole:
 *
 * - No cross join. The test's removal must not split the remaining occurrences into more groups than the region
 *   already has, where two occurrences are joined when they bind one variable (or variables a region equality makes
 *   equal). An occurrence that connects two others, the interior of a chain or the Task between Account and Note, is a
 *   join edge: as a semi-join it would leave its neighbours in one FROM list with no condition between them, joined
 *   only by the EXISTS above, a filter of their product. A join without a condition appears only where the query has
 *   one.
 * - Witness multiplicity first. An occurrence whose bound and constant columns determine a physical key of its source
 *   has at most one witness per binding of the others, so a semi-join consumes no fewer rows than the join it replaces;
 *   one without such a key can have many, and a test with one is the existence test that saves work. Tests with an
 *   unkeyed occurrence are taken before the others, each group in the region's occurrence order. The key decides only
 *   the choice, never the rewrite's validity, so it is no premise of the certificate.
 * - No restriction lost. The test's removal must leave every other occurrence restricted at each column the region
 *   restricted it at (demand/restriction.ts linkedColumns, restrictionKept), the pipeline's invariant that no rewrite
 *   reduces the restriction reaching any occurrence's read: no cross join, at the granularity of a column. An occurrence
 *   that is the only one relating some column of another to the rest is a join edge at that column: as a semi-join it
 *   would leave the other read at every value of the column, related to the rest only by the EXISTS above it. A stored
 *   relation so read PostgreSQL may yet drive from the EXISTS, but a source the lowering reads apart (a union, a fold, a
 *   chain's fenced step) it cannot: metis's sitting read each item session's attempts in force, a union over every member
 *   of the item's test, at the session's package alone, the member that carries the item to its place an EXISTS above,
 *   68 rows derived and five tests probed for each of 34 items (9,825 buffers of 31,173).
 *   A removal that takes a restriction is admitted where the test can only filter what is left (onlyFilters): the
 *   region left has roots (demand/restriction.ts roots), one occurrence binding a key of every other through their
 *   keys, so each of its rows is a root row's and no product is left for the test to filter, and the test binds no key
 *   of any root, so it could never be read first to single out the root's rows. pantry's operands keep their
 *   operator's placement an existence test: the operand's placement is the root, the operator's binds no key of it, and
 *   held in the join it led a flat fill of UnknownOperandBase to read 174M buffers where the test read 66.5M. An
 *   occurrence that binds a root's key stays a join operand, the smaller side the region may be read from: the
 *   expressions among a document's nodes, which bind the node's key, read first in a fill of ExpressionOperand took 1.73M
 *   buffers where every node read and its expression probed took 14.62M.
 * - One row drives. An occurrence that reads at most one row at each evaluation of the region, a key of its source held
 *   from outside it or a source of one row a conjunct joins to the rest (keyedOutside), stays a join operand with its
 *   test and leads the chain (lower/shapes/region chainOrder). As an existence test it left the rest read at every value
 *   of the columns it binds, each row tested against it: digest-seeks' joined text read all of T and probed S at its key
 *   $1 and T's text for each row, where S at $1 read first binds T's text, and the refusal of a text of no byte bound
 *   bound by equality met it; netContainment's campus reads read every network and tested the context's address within
 *   each, where the address read first probes the networks' GiST index (test/pg/net/network.test.ts).
 * No bound on nesting: an EXISTS is a subplan reading its relations through one probe (sql/bind.ts), which PostgreSQL
 * never flattens into its input's join problem, so stacking one more over a region grows no join problem past
 * join_collapse_limit, and the binding pass nests every level within it.
 *
 * Potential: the set comparisons, and for each region with an existence test no lateral read names, the pairs of its
 * occurrences, at most the DAG's nodes and the square of its occurrences. A set comparison's rewrite makes it a join. A
 * test's rewrite moves k of its region's m occurrences into a region of their own, k(m - k) ≥ 1 pairs fewer as the test
 * leaves some of the region (connects); occurrences are conserved and every other region keeps its occurrences and its
 * shape. The choice above only selects among the counted regions' tests, so the potential does not depend on it.
 */
export const existencePass = rewritePass({
	name: "existence",
	rules: [existenceRule, setComparison],
	potential: () => existencePotential
})

const loneFactorRule = "R02.loneFactor"

/**
 * The factors of a region that share nothing with the rest of it: each occurrence that binds at least one variable,
 * each bound by no other occurrence, named by no equality or correlation of the region and read by no occurrence's
 * source, and whose own source reads nothing outside its subtree (DagEditor correlated), so nothing of the region, nor
 * a recursion's feedback, and whose constants read no column; of those `shaped` admits, which it judges before the reads.
 * None of a region of one occurrence or on a recursion's feedback.
 */
const unsharedFactors = (
	cx: RewriteCx,
	cell: Cell,
	region: Region,
	shaped: (o: Occurrence) => boolean
): ReadonlyArray<Occurrence> => {
	if (region.occurrences.length < 2 || cx.cells.feedback.has(cell)) {
		return []
	}
	const tied = new Set([
		...region.equalities.flatMap((e) => [e.a.id, e.b.id]),
		...region.correlated.map((c) => c.var.id)
	])
	const bound = new Map<VarId, number>()
	for (const x of region.occurrences) {
		for (const v of new Set(x.bindings.map((b) => b.var.id))) {
			bound.set(v, (bound.get(v) ?? 0) + 1)
		}
	}
	const own = region.occurrences.filter(
		(o) =>
			isNonEmpty(o.bindings) &&
			o.bindings.every((b) => !tied.has(b.var.id) && bound.get(b.var.id) === 1) &&
			shaped(o) &&
			columnReads(o.constants.map((c) => c.expr)).length === 0 &&
			!cx.cells.feedback.has(o.source)
	)
	if (own.length === 0) {
		return []
	}
	const read = new Set(region.occurrences.flatMap((x) => [...regionReads(cell, x)]))
	return own.filter(
		(o) => !o.bindings.some((b) => read.has(b.var.name)) && !DagEditor.correlated(o.source)
	)
}

/**
 * The lone factors of a region as its subtree says (loneFactorsOf): its factors that share nothing with the rest of it
 * (unsharedFactors) and bind and hold constant fewer columns than their sources have, so reading those alone may repeat
 * what they read.
 */
const structurallyLone = (cx: RewriteCx, cell: Cell, region: Region): ReadonlyArray<Occurrence> =>
	unsharedFactors(
		cx,
		cell,
		region,
		(o) =>
			new Set([...o.bindings.map((b) => b.column), ...o.constants.map((c) => c.column)]).size <
			o.source.current.heading.length
	)

/** Each editor's regions' lone factors as their subtrees say, by cell (structurallyLone). */
const lones = new WeakMap<DagEditor, Map<Cell, Kept<ReadonlyArray<Occurrence>>>>()

/**
 * The lone factors of a region (structurallyLone, kept by the editor: keptOf) that no expression reads laterally and no
 * conjunct of a row restriction stacked over the region (restrictionsAbove) joins to the rest, reading a variable one
 * binds beside another of the region's: one so joined is read where the condition's rows are, an index of its source
 * probed at the rest's values, which a read of it apart would hide.
 */
const loneFactorsOf = (cx: RewriteCx, cell: Cell, region: Region): ReadonlyArray<Occurrence> => {
	const shaped = keptOf(lones, cx, cell, region, () => structurallyLone(cx, cell, region))
	if (shaped.length === 0) {
		return []
	}
	const above = restrictionsAbove(cx, cell)
	return shaped.filter((o) => {
		const mine = new Set(o.bindings.map((b) => b.var.name))
		return (
			!cx.cells.lateral(o.source) &&
			!above.some(({ below, conditions }) =>
				conditions.some((part) => {
					const names = readOf(part, below.id)
					return names.some((n) => mine.has(n)) && names.some((n) => !mine.has(n))
				})
			)
		)
	})
}

/**
 * `o`, a lone factor of the region `cell` (loneFactorsOf), read apart at the columns it binds: an occurrence of its own
 * one-occurrence region `right` over its source, binding those columns and holding its constants, whose fresh variables
 * bear the names of those `o` bound, which the region reads whole, binding each of its columns to the variable `o` bound
 * there. The region's variables, equalities and heading are as they were, and so its rows.
 */
const readApart = (cx: RewriteCx, cell: Cell, region: Region, o: Occurrence): void => {
	const ed: DagEditor = cx.editor
	const { right, witnesses } = regionApart(ed, region, o)
	const factor: Occurrence = {
		id: ed.freshOccurrence(),
		source: right,
		bindings: [...witnesses.values()].map(({ bound, witness }) => ({
			column: witness.name,
			var: bound
		})),
		constants: []
	}
	ed.set(cell, {
		...region,
		occurrences: region.occurrences.map((x) => (x.id === o.id ? factor : x))
	})
	cx.certify(
		certificate({
			rule: loneFactorRule,
			inputs: [o.source.id, cell.id],
			outputs: [cell.id, right.id],
			premises: nodePremises([o.source.id]),
			context: "queryLocal",
			preservedHeading: region.heading.map((c) => c.name),
			equality: [],
			coercion: [],
			params: []
		})
	)
}

/**
 * `o`, an occurrence of `region`, as a region of its own, `right`: one occurrence over its source, `occurrence`, binding
 * the columns it binds and holding its constants, whose fresh variables, its heading, bear the names of those `o` bound;
 * and each variable `o` bound with the one of `right` that stands for it.
 */
const regionApart = (
	ed: DagEditor,
	region: Region,
	o: Occurrence
): {
	readonly right: Cell
	readonly occurrence: OccurrenceId
	readonly witnesses: ReadonlyMap<VarId, { readonly bound: VarDecl; readonly witness: VarDecl }>
} => {
	const witnesses = new Map<VarId, { readonly bound: VarDecl; readonly witness: VarDecl }>()
	for (const b of o.bindings) {
		if (!witnesses.has(b.var.id)) {
			witnesses.set(b.var.id, {
				bound: b.var,
				witness: { id: ed.freshVar(), name: b.var.name, type: b.var.type }
			})
		}
	}
	const witnessOf = (v: VarDecl): VarDecl =>
		defined(witnesses.get(v.id), "a witness of each variable the factor binds").witness
	const vars = [...witnesses.values()].map((w) => w.witness)
	const scope = ed.freshScope()
	const occurrence = ed.freshOccurrence()
	const right = ed.add({
		kind: "MatchRegion",
		scope,
		vars,
		occurrences: [
			{
				id: occurrence,
				source: o.source,
				bindings: o.bindings.map((b) => ({ column: b.column, var: witnessOf(b.var) })),
				constants: o.constants
			}
		],
		equalities: [],
		correlated: [],
		heading: vars.map((w) => ({ name: w.name, type: w.type })),
		meta: derivedMeta(region.meta),
		loc: undefined
	})
	return { right, occurrence, witnesses }
}

/** Each finished DAG's search bases (check/approximate/trace.ts searchBases), worked out once a state of the DAG. */
const searched = new WeakMap<RelDag, ReadonlySet<NodeId>>()

/** The search bases of `dag`, kept for it (searched). */
const searchedOf = (dag: RelDag): ReadonlySet<NodeId> => {
	const known = searched.get(dag)
	if (known !== undefined) {
		return known
	}
	const bases = searchBases(dag)
	searched.set(dag, bases)
	return bases
}

const loneFactor: Rule = {
	name: loneFactorRule,
	at: (cell, cx) => {
		const node = cell.current
		if (node.kind !== "MatchRegion") {
			return false
		}
		const lone = loneFactorsOf(cx, cell, node)
		return lone.length === 0
			? false
			: overPhysical(({ dag, physical }) => {
					if (searchedOf(dag.dag).has(cell.id)) {
						return false
					}
					const repeating = lone.find(
						(o) =>
							!keyedRead(
								physical,
								o,
								o.bindings.map((b) => b.column)
							)
					)
					if (repeating === undefined) {
						return false
					}
					readApart(cx, cell, node, repeating)
					return true
				})
	}
}

/** The lone factors of every region (loneFactorsOf). */
const loneFactorPotential: Potential = (cx) => {
	let lone = 0
	for (const cell of cx.cells.order) {
		const node = cell.current
		if (node.kind === "MatchRegion") {
			lone += loneFactorsOf(cx, cell, node).length
		}
	}
	return lone
}

/**
 * The lone-factor pass (R02.loneFactor), after the R02 pass.
 *
 * A lone factor of a region is an occurrence sharing no variable, equality, correlation or condition with the rest of
 * it: every variable it binds no other occurrence binds, no equality or correlation of the region names and no source
 * reads, its source and constants read nothing of the region, and no conjunct of a row restriction stacked over the
 * region reads one of its variables beside another of the region's (loneFactorsOf). The region's rows are then the
 * product of the rest's with the set of its values at the columns the region reads of it, its bound columns:
 *
 *   pi_V(O1 |><| ... |><| Ok-1 |><| Ok)  =  pi_V(O1 |><| ... |><| Ok-1)  x  pi_C(Ok)
 *
 * for C the variables Ok alone binds, as a set. So the factor is read DISTINCT on those columns: where it reads none,
 * that is the R02 pass's existence test, the empty projection (an occurrence binding nothing it shares, read once);
 * where it reads some, it becomes an occurrence of its own one-occurrence region over its source at those columns
 * (readApart), whose repeats the region observes (analysis/physical/consumers.ts): each repeat multiplies every row of
 * the rest, which the region's DISTINCT removes only once the product is made, so dedup placement reads that region
 * DISTINCT. serving's TimeRecv read held each of 20,000 rows beside every one of 20,000 rows of its own relation, read
 * at one column of few values, 4 * 10^8 pairs under the region's DISTINCT; its LIMIT 1 over a Textne beside a
 * multirange relation read at one column sorted their product for its first row. A factor whose bound and constant
 * columns hold a physical key of its source repeats nothing it reads, and stays as it was; so does one that binds its
 * source's every column, which the region already reads whole. A source some expression reads laterally, a correlated
 * one, one on a recursion's feedback and a region on one are refused, as by the R02 pass; so is a search's base
 * (check/approximate/trace.ts searchBases), whose region the lowering traces again to the stored scan an HNSW index
 * orders, as the catalog leaves it: the searched relation read apart is no such scan.
 *
 * It runs after the R02 pass, which takes each factor the region reads nothing of out as an existence test first: a
 * factor read apart binds its region's whole heading, so it is no existence test, and the R02 pass makes no factor
 * lone, but a pass doing both could make an occurrence lone by moving the last that shared its variable.
 *
 * Potential: the lone factors of every region, at most the DAG's occurrences, which each rewrite lowers: the factor is
 * replaced by one binding its new region's every column, which is no lone factor, and that region has one occurrence;
 * every other occurrence of the region keeps its bindings and reads, so its standing.
 */
export const loneFactorPass = rewritePass({
	name: "loneFactor",
	rules: [loneFactor],
	potential: () => loneFactorPotential
})

const factorizedFoldRule = "R02.factorizedFold"

type GroupNode = KindOver<"Group", EditRefs>
type Projection = KindOver<"ProjectSet", EditRefs>

/**
 * A fold's input as the factorized-fold pass reads it (foldedRegion): the region it folds, at `cell`, and the projection
 * of the region it reads, if it reads one.
 */
interface Folded {
	readonly cell: Cell
	readonly region: Region
	readonly projection: { readonly cell: Cell; readonly node: Projection } | undefined
}

/**
 * The region `group` folds where the fold alone reads it: its input, a region or a projection of one, each read by no
 * other node, no root and no expression laterally (CellState references, lateral), so a rewrite of them changes what the
 * fold reads and nothing else.
 */
const foldedRegion = (cx: RewriteCx, group: GroupNode): Folded | undefined => {
	const alone = (cell: Cell): boolean => cx.cells.references(cell) === 1 && !cx.cells.lateral(cell)
	const input = group.input
	if (!alone(input)) {
		return undefined
	}
	const node = input.current
	if (node.kind === "MatchRegion") {
		return { cell: input, region: node, projection: undefined }
	}
	if (node.kind !== "ProjectSet") {
		return undefined
	}
	const below = node.input.current
	return below.kind === "MatchRegion" && alone(node.input)
		? { cell: node.input, region: below, projection: { cell: input, node } }
		: undefined
}

/**
 * The columns of a fold's input (Folded) that carry the region's variables `names`: the region's own columns of those
 * names, or the projection's outputs reading any of them, undefined where one of those outputs is more than a column.
 */
const carriedOf = (
	folded: Folded,
	names: ReadonlySet<FieldName>
): ReadonlyArray<FieldName> | undefined => {
	const p = folded.projection
	if (p === undefined) {
		return folded.region.heading.flatMap((c) => (names.has(c.name) ? [c.name] : []))
	}
	const reading = p.node.out.filter((o) => readOf(o.expr, folded.cell.id).some((n) => names.has(n)))
	return reading.every((o) => o.expr.kind === "column") ? reading.map((o) => o.name) : undefined
}

/**
 * A factor a fold may fold into a count (unreadFactors): its occurrence, the key of its source the fold holds of it,
 * and the columns of the fold's input that carry its variables.
 */
interface Unread {
	readonly occurrence: Occurrence
	readonly key: NonEmptyReadonlyArray<FieldName>
	readonly carried: ReadonlyArray<FieldName>
}

/** Each editor's regions' factors that share nothing with the rest of them, by cell (unsharedFactors). */
const unshared = new WeakMap<DagEditor, Map<Cell, Kept<ReadonlyArray<Occurrence>>>>()

/**
 * The factors of the region `group` folds (Folded) the fold may fold into a count: each sharing nothing with the rest of
 * the region (unsharedFactors, kept by the editor: keptOf), whose source no expression reads laterally, which the fold
 * holds by a key of its source (FoldInput keyed) that is not the empty key, a count's, and none of whose columns of the
 * fold's input (carriedOf) the fold's keys, arguments or filters read.
 */
const unreadFactors = (cx: RewriteCx, group: GroupNode, folded: Folded): ReadonlyArray<Unread> => {
	const factors = keptOf(unshared, cx, folded.cell, folded.region, () =>
		unsharedFactors(cx, folded.cell, folded.region, () => true)
	)
	if (factors.length === 0) {
		return []
	}
	const read = new Set([
		...group.keys,
		...columnReads(
			group.aggs.flatMap((a) => [...a.args, ...(a.filter === undefined ? [] : [a.filter])])
		).flatMap((r) => (r.node === group.input.id ? [r.name] : []))
	])
	return factors.flatMap((o) => {
		const key = group.bound.keyed.find((k) => k.occurrence === o.id)?.key
		const carried = carriedOf(folded, new Set(o.bindings.map((b) => b.var.name)))
		return key !== undefined &&
			isNonEmpty(key) &&
			carried !== undefined &&
			!cx.cells.lateral(o.source) &&
			carried.every((c) => !read.has(c))
			? [{ occurrence: o, key, carried }]
			: []
	})
}

/**
 * The factors `unread` of the region the fold `group`, at `cell`, folds (unreadFactors) folded into counts: each read
 * apart as a region of its own (regionApart) under a fold of no keys counting its rows, which the region binds in the
 * factor's place at a fresh column, the projection copies, and the fold reads as a repeat (FoldInput repeats), held by
 * the empty key; the fold no longer reads the factors' columns, nor holds their keys.
 */
const foldFactors = (
	cx: RewriteCx,
	cell: Cell,
	group: GroupNode,
	folded: Folded,
	unread: NonEmptyReadonlyArray<Unread>
): void => {
	const ed: DagEditor = cx.editor
	const region = folded.region
	const projection = folded.projection
	const count = countOverload()
	const taken = new Set([
		...region.vars.map((v) => v.name),
		...region.heading.map((c) => c.name),
		...(projection === undefined ? [] : projection.node.out.map((o) => o.name)),
		...group.bound.columns
	])
	const counts = unread.map((u) => {
		const name = DagEditor.freshName(taken, "__count")
		const { right, occurrence, witnesses } = regionApart(ed, region, u.occurrence)
		const counter = ed.add({
			kind: "Group",
			input: right,
			bound: {
				columns: [...witnesses.values()].map((w) => w.witness.name),
				keyed: [{ occurrence, key: u.key }],
				repeats: []
			},
			over: { kind: "groups" },
			keys: [],
			aggs: [{ name, op: count.op, fn: "count", args: [], filter: undefined }],
			heading: [{ name, type: count.result }],
			meta: derivedMeta(region.meta),
			loc: undefined
		})
		const bound: VarDecl = { id: ed.freshVar(), name, type: count.result }
		const at: Occurrence = {
			id: ed.freshOccurrence(),
			source: counter,
			bindings: [{ column: name, var: bound }],
			constants: []
		}
		return { factor: u.occurrence, right, counter, bound, at }
	})
	const factors = new Set(unread.map((u) => u.occurrence.id))
	const vars = new Set(unread.flatMap((u) => u.occurrence.bindings.map((b) => b.var.id)))
	const names = new Set(region.vars.filter((v) => vars.has(v.id)).map((v) => v.name))
	const carried = new Set(unread.flatMap((u) => u.carried))
	const columns = counts.map((c) => ({ name: c.bound.name, type: c.bound.type }))
	ed.set(folded.cell, {
		...region,
		vars: [...region.vars.filter((v) => !vars.has(v.id)), ...counts.map((c) => c.bound)],
		occurrences: region.occurrences.map((x) => counts.find((c) => c.factor.id === x.id)?.at ?? x),
		heading: [...region.heading.filter((c) => !names.has(c.name)), ...columns],
		meta: derivedMeta(region.meta)
	})
	if (projection !== undefined) {
		ed.set(projection.cell, {
			...projection.node,
			out: [
				...projection.node.out.filter((o) => !carried.has(o.name)),
				...columns.map((c) => ({ name: c.name, expr: ed.column(folded.cell, c) }))
			],
			heading: [...projection.node.heading.filter((c) => !carried.has(c.name)), ...columns],
			meta: derivedMeta(projection.node.meta)
		})
	}
	ed.set(cell, {
		...group,
		bound: {
			columns: [
				...group.bound.columns.filter((c) => !carried.has(c)),
				...columns.map((c) => c.name)
			],
			keyed: [
				...group.bound.keyed.filter((k) => !factors.has(k.occurrence)),
				...counts.map((c) => ({ occurrence: c.at.id, key: [] }))
			],
			repeats: [...group.bound.repeats, ...columns.map((c) => c.name)]
		}
	})
	const rewritten =
		projection === undefined ? [folded.cell.id] : [folded.cell.id, projection.cell.id]
	const sources = unread.map((u) => u.occurrence.source.id)
	cx.certify(
		certificate({
			rule: factorizedFoldRule,
			inputs: [cell.id, ...rewritten, ...sources],
			outputs: [cell.id, ...rewritten, ...counts.flatMap((c) => [c.right.id, c.counter.id])],
			premises: nodePremises(sources),
			context: "queryLocal",
			preservedHeading: group.heading.map((c) => c.name),
			equality: [],
			coercion: [],
			params: []
		})
	)
}

const factorizedFold: Rule = {
	name: factorizedFoldRule,
	at: (cell, cx) => {
		const node = cell.current
		if (node.kind !== "Group") {
			return false
		}
		const folded = foldedRegion(cx, node)
		const unread = folded === undefined ? [] : unreadFactors(cx, node, folded)
		if (folded === undefined || !isNonEmpty(unread)) {
			return false
		}
		foldFactors(cx, cell, node, folded, unread)
		return true
	}
}

/** The factors every fold may fold into a count (unreadFactors). */
const factorizedFoldPotential: Potential = (cx) => {
	let unread = 0
	for (const cell of cx.cells.order) {
		const node = cell.current
		const folded = node.kind === "Group" ? foldedRegion(cx, node) : undefined
		if (node.kind === "Group" && folded !== undefined) {
			unread += unreadFactors(cx, node, folded).length
		}
	}
	return unread
}

/**
 * The factorized-fold pass (R02.factorizedFold), after the catalog shapes and bounded traversal specialization.
 *
 * A fold reads one contribution from each row of its input, its bound tuple holding a key of every fact the input
 * matched (ir/rel.ts FoldInput). Where the input is a region, or a projection copying columns of one, that the fold
 * alone reads (foldedRegion), and a factor of the region shares nothing with the rest of it (unsharedFactors) and is
 * read by none of the fold's keys, arguments and filters (unreadFactors), each row of the rest stands beside every row
 * of the factor, so every aggregate reads each of its values once for each of the factor's rows:
 *
 *   fold_K,A(R |><| F)  =  fold_K,A(R x count(F)), each row of the second standing for count(F) contributions
 *
 * So the factor is read apart, as a region of its own over its source (regionApart) under a fold of no keys counting
 * its rows, one row where it holds any and none where it holds none, as the product held none, and the region binds
 * that count in its place, a repeat of the fold (FoldInput repeats); every factor of the fold so is folded at once
 * (foldFactors). Over rows each standing for n contributions, the product of the repeats, a count is C * n for C the
 * group's rows, a sum S * n exactly, a float's rounded once after it, as a sum over the product's rows rounds its exact
 * total, its zero -0 exactly when every row's is; a mean is (S * n) / (C * n), the quotient numeric_avg and a float's
 * exact mean divide over the product's rows, of the same operands; a min, a max, bool_and and bool_or read each value
 * as they read it repeated (lower/conservative/group aggregateExpr). 0x2043's read folded a closed relation of three
 * values beside two scans of one relation, its aggregates reading one, 3 * N * N rows for N contributions' values; its
 * fold reads N rows and two counts.
 *
 * It runs after the catalog shapes, which read their fold's input as one contribution a row (lower/shapes/catalog),
 * and before the constant columns. A factor some expression reads laterally, a correlated one, one holding a constant
 * reading a column, one on a recursion's feedback and a region on one are refused, as by the lone-factor pass; so is a
 * factor the fold holds by no key of its source, or by the empty key, a count's.
 *
 * Potential: the factors every fold may fold into a count, at most the DAG's occurrences, which each rewrite lowers: it
 * folds every one of its fold's at once, each count that takes a factor's place is held by the empty key, so none is
 * one, every other occurrence of the region keeps its bindings, reads and keys, so its standing, each counting fold
 * reads a region of one occurrence, and no other fold's input changes how it is read.
 */
export const factorizedFoldPass = rewritePass({
	name: "factorizedFold",
	rules: [factorizedFold],
	potential: () => factorizedFoldPotential
})
