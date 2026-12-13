import { postorder } from "@bjornpagen/grizzle-text/base/graph"
import { defined } from "@bjornpagen/grizzle-text/base/invariant"
import {
	flatMapNonEmpty,
	isNonEmpty,
	mapNonEmpty,
	type NonEmptyReadonlyArray
} from "@bjornpagen/grizzle-text/base/nonempty"
import type { FixedFacts } from "#compiler/analysis/physical/props.ts"
import { outerOf } from "#compiler/analysis/physical/rules.ts"
import type { FieldName } from "#compiler/core/field-name.ts"
import { readsNoRelation, type ScalarExpr } from "#compiler/ir/expr.ts"
import { Fold } from "#compiler/ir/fold.ts"
import {
	edgesOf,
	inputsOf,
	type NodeOf,
	type Occurrence,
	type RelNode,
	regionVarClasses,
	unionArms,
	type VarDecl
} from "#compiler/ir/rel.ts"
import { pairsOf } from "#compiler/logical/join-condition.ts"
import { conjuncts, disjuncts } from "#compiler/logical/props.ts"
import { queryInputs, restrictsInside } from "#compiler/lower/conservative/context.ts"
import {
	attachmentRead,
	correlatedSites,
	perLeftRow,
	renamedSource,
	restrictedByValues,
	rightAtRow,
	semiJoinDriven,
	valueFixings
} from "#compiler/lower/optimize/cte-policy/index.ts"
import {
	type ChainSite,
	chainSites,
	regionChain,
	oneRowBefore,
	sitesAtRows,
	statementValue,
	unitAtValues
} from "#compiler/lower/shapes/share/sites.ts"
import { inPartition } from "#compiler/lower/shapes/take/partition.ts"

/**
 * The keys a shared node is read at, by every one of its reads (magic sets): the rows a statement needs of the node are
 * the node's rows whose `columns` equal a row of one of its `sources`, each the bindings one read's region holds of
 * them, so the node computed at those keys alone delivers every row any read of it meets; the rows of one of its
 * `arms`, each such a key set over columns of its own, where its reads restrict no column in common (unionOf), so the
 * node computed at each arm and united delivers every row; or `whole`, where some read binds none of its columns from
 * what the statement fixes, and the node is computed whole.
 */
export type KeyRestriction =
	| { readonly kind: "whole" }
	| {
			readonly kind: "keys"
			readonly columns: NonEmptyReadonlyArray<FieldName>
			readonly sources: NonEmptyReadonlyArray<ShareKeySource>
	  }
	| { readonly kind: "arms"; readonly arms: KeyArms }

/**
 * The arms of a key set (KeyRestriction `arms`): two at least, no two over one set of columns, which one key set over
 * them holds as one (armsOf).
 */
export type KeyArms = readonly [Keys, Keys, ...ReadonlyArray<Keys>]

/** A key set that restricts its node: one over shared columns, or one of arms. */
export type Keyed = Exclude<KeyRestriction, { readonly kind: "whole" }>

/** What one arm of a key set reads its node at (perArm): a key set over one set of columns, or whole. */
type ArmRestriction = Exclude<KeyRestriction, { readonly kind: "arms" }>

/**
 * One read's keys: a conjunctive query over slots, its atoms each a relation the statement reads where the key source
 * stands, each column it binds at a slot, two atoms equal where they bind one slot, and `keys` the slot each of the
 * node's restricted columns is at. Its `seeds` are what the statement fixes (a carried or value-restricted source, a
 * stored relation read at a value that binds one of its keys or its unit's (share/sites.ts unitAtValues; one a value
 * binds looser seeds only where nothing tighter reaches the read, and only a read of a source the values hold at no key
 * and no unit), the reading region's own keys, an existence test's left side, an outer row a correlation reads), joined
 * where they stand; its `steps` the fewest occurrences of the reading region that join them to the read's variables, in
 * the order the crossing reached them, each read at the slots an atom before it binds, as a navigation's step is read
 * at the values the steps before it bound.
 */
export interface ShareKeySource {
	readonly seeds: ReadonlyArray<KeyAtom>
	readonly steps: ReadonlyArray<ReadAtom>
	/** Slots a value of the statement's own fixes: a correlation to a parameter. */
	readonly fixed: ReadonlyArray<{ readonly slot: string; readonly expr: ScalarExpr }>
	readonly keys: NonEmptyReadonlyArray<{ readonly column: FieldName; readonly slot: string }>
}

/**
 * An atom of a key source: a node read where it stands, at its constants, each of `bindings`' columns at its slot; the
 * source of the outer row the reading region is evaluated for, read where it stands (`outer`), each column of that row
 * the read is fixed to at its slot, every outer row's values at once; or the keys of a node, one arm of the key set of
 * the region the source crosses, read where the source stands.
 */
export type KeyAtom =
	| {
			readonly kind: "read"
			readonly node: RelNode
			readonly bindings: ReadonlyArray<{ readonly column: FieldName; readonly slot: string }>
			readonly constants: ReadonlyArray<{ readonly column: FieldName; readonly expr: ScalarExpr }>
	  }
	| {
			readonly kind: "outer"
			readonly node: RelNode
			readonly bindings: ReadonlyArray<{ readonly column: FieldName; readonly slot: string }>
	  }
	| {
			readonly kind: "keys"
			readonly of: RelNode
			readonly keys: Keys
			readonly bindings: ReadonlyArray<{ readonly column: FieldName; readonly slot: string }>
	  }

/** A node read where a key source stands: what a key source's step is, a lookup at the slots before it (KeyAnalysis #lookup). */
export type ReadAtom = Extract<KeyAtom, { readonly kind: "read" }>

/** A key set that restricts: the keys a node's reads read it at. */
export type Keys = Extract<KeyRestriction, { readonly kind: "keys" }>

/** What each column of a node is fixed to per evaluation (PhysicalProps fixed), which a correlated read's equalities are. */
export type FixedOf = (node: RelNode) => ReadonlyMap<FieldName, FixedFacts>

/** Every atom of a key source: its seeds, then its steps. */
export const atomsOf = (source: ShareKeySource): ReadonlyArray<KeyAtom> => [
	...source.seeds,
	...source.steps
]

/**
 * The nodes a key set's sources read where they stand, through the key sets they read in turn, each arm's: none for a
 * node computed whole.
 */
export const keySetReads = (keys: KeyRestriction): ReadonlyArray<RelNode> =>
	armsIn(keys).flatMap((arm) =>
		arm.sources.flatMap((s) =>
			atomsOf(s).flatMap((a): ReadonlyArray<RelNode> =>
				a.kind === "keys" ? keySetReads(a.keys) : [a.node]
			)
		)
	)

/** The key sets over one set of columns each a restriction is: its arms, itself, or none where it is whole. */
export const armsIn = (keys: KeyRestriction): ReadonlyArray<Keys> => {
	switch (keys.kind) {
		case "whole":
			return []
		case "keys":
			return [keys]
		case "arms":
			return keys.arms
	}
}

/**
 * The columns a node computed at `keys` is computed at (lower/conservative/context.ts ComputedAt): every arm's, as the
 * rows of each arm are every row at its columns' values, so of every arm's at theirs; none where it is whole.
 */
export const keySetColumns = (keys: KeyRestriction): ReadonlyArray<FieldName> => [
	...new Set(armsIn(keys).flatMap((arm) => arm.columns))
]

/**
 * A restriction read arm by arm: `read` of each arm, united (unionOf), or of the restriction itself where it is whole or
 * one key set.
 */
const perArm = (
	keys: KeyRestriction,
	read: (arm: ArmRestriction) => KeyRestriction
): KeyRestriction => (keys.kind === "arms" ? unionOf(keys.arms.map(read)) : read(keys))

/** A restriction's key sets (armsIn) each read by `read`, united (unionOf): whole where it is whole. */
const eachArm = (keys: KeyRestriction, read: (arm: Keys) => KeyRestriction): KeyRestriction =>
	unionOf(armsIn(keys).map(read))

/**
 * What a region's crossing may read for one of its occurrences (KeyAnalysis #crossing): the slots it binds, and the
 * atoms it reads them by, read together: those what the statement fixes restricts, its seeds, a seed of the crossing
 * where it has one, and those read at the slots an atom before them binds, its steps, in that order.
 */
interface Candidate {
	readonly slots: ReadonlyArray<string>
	readonly seeds: ReadonlyArray<KeyAtom>
	readonly steps: ReadonlyArray<ReadAtom>
}

/** The key set of a node every row of which a statement reads. */
export const whole: { readonly kind: "whole" } = { kind: "whole" }

/** The columns a read of a node's keys is aimed at: every column, or those a first reading found every read restricts. */
type Wanted = ReadonlySet<FieldName> | "every"

/** Whether a read aimed at `wanted` reads its keys at `column`. */
const wants = (wanted: Wanted, column: FieldName): boolean =>
	wanted === "every" || wanted.has(column)

/**
 * A page's rows read once per window row, at the key of the window's driver (lower/shapes/page/driver.ts): `reader`, the
 * node over `rows` (its lowest attachment, or its ordered result), reads them at the `key` columns, each fixed to the
 * window row's value, so they read no key set (rowReads).
 */
export interface PagedRead {
	readonly reader: RelNode
	readonly rows: RelNode
	readonly key: ReadonlyArray<FieldName>
}

/** No page's rows: a statement no window reads per row. */
export const noPagedReads: ReadonlyArray<PagedRead> = []

/** A pair of an existence test or a correlation: a left row's column, and the right column read at its value. */
type Pair = { readonly left: FieldName; readonly right: FieldName }

/** The slot a left row's column binds, where a node read per left row is keyed at that row's value. */
const leftSlot = (column: FieldName): string => `left:${column}`

/** Each of `columns` bound at its left row's slot. */
const atSlots = (
	columns: ReadonlyArray<FieldName>
): ReadonlyArray<{ readonly column: FieldName; readonly slot: string }> =>
	columns.map((column) => ({ column, slot: leftSlot(column) }))

/**
 * The keys of a node read per left row at `pairs`, each pair's right column at its left column's slot, the left rows'
 * values those `seeds` and `steps` bind: one key source, whichever rows bind the pairs' left columns.
 */
const pairedKeys = (
	pairs: NonEmptyReadonlyArray<Pair>,
	seeds: ReadonlyArray<KeyAtom>,
	steps: ReadonlyArray<ReadAtom>
): Keys => {
	const [first, ...rest] = pairs
	return {
		kind: "keys",
		columns: [first.right, ...rest.map((p) => p.right)],
		sources: [
			{
				seeds,
				steps,
				fixed: [],
				keys: [
					{ column: first.right, slot: leftSlot(first.left) },
					...rest.map((p) => ({ column: p.right, slot: leftSlot(p.left) }))
				]
			}
		]
	}
}

/**
 * The key sets of a statement's nodes (keysOf), worked out top-down, a node's from its readers' among the statement's:
 * each read of a node gives its keys, a region's by the fewest of its occurrences that join what the statement fixes
 * there to the variables the read binds (`crossing`), a node that keeps or renames its input's rows (a filter, a step, a
 * union's arm, an existence test's or a set difference's left side, a projection, a fold on its grouping keys, a take on
 * its partition) by its own keys mapped to the input's columns, an existence test's right side by its left side at the
 * test's pairs; a root, and a node any reader keeps none of the keys of (a take's bound beyond its partition, a
 * recursion, a call's argument, an attachment), is whole,
 * and so is every node below it on that path alone. The node's key set is the union of its reads' over the columns
 * every read restricts, each region's read crossing to those columns alone.
 *
 * Soundness: a read's key source holds every binding of the read's variables that the reading node can use. A region's
 * rows are its bindings that hold at every occurrence; each such binding restricted to the occurrences the source
 * crosses holds there, and its seeds hold what the statement fixes, so its value at the read's variables is a row of the
 * source. A keeping or renaming reader's rows needed are its own key set's, by induction from the roots; an existence
 * test's verdict for a left row reads only right rows at that row's pair values. So the node at its key set's rows meets
 * every read as the whole node does, and a key set may always be relaxed (an atom dropped, a constant left out): only
 * K ⊇ π(keys)(the bindings the reads need) is required. A union is restricted inside each arm, a fold only on its
 * grouping keys (a group being its input rows at one key), never on an aggregate, and a take only on its partition (a
 * group's rank reading its group's rows alone, take/partition.ts), never on a column it orders by. The crossing steps only through a
 * region's occurrences, every one a positive conjunct (a negation is an anti-join, whose right side reads its left only
 * as a seed, never a step), and through no source that reads an outer row, which no key source can read.
 */
export class KeyAnalysis {
	readonly #readers = new Map<RelNode, Array<RelNode>>()
	readonly #known = new Map<RelNode, KeyRestriction>()
	readonly #fixed: FixedOf
	/** Which nodes a key source reads by an index lookup, a step of its (Lookups). */
	readonly #lookups: Lookups
	/** The statement's nodes and every input of theirs, by label: what an outer column a node reads names. */
	readonly #byId = new Map<string, RelNode>()
	/**
	 * The reads of each node made per row of a driver (rowReads), lowered at that row's values where they stand, which
	 * read no key set.
	 */
	readonly #rowReads: ReadonlyMap<RelNode, ReadonlySet<RelNode>>
	/**
	 * Each copy of a sub-query the statement computes once, by node: every copy of that sub-query, the one computation
	 * that serves them all (#over).
	 */
	readonly #copiesOf = new Map<RelNode, ReadonlyArray<RelNode>>()

	/**
	 * The key sets of `nodes`, a statement's, each read by those of them that read it, each of `roots` at the key set it
	 * is given: whole for a statement's own, the keys every read of a share reads it at for the statement that fills it;
	 * each of `once` a sub-query the statement computes once, its copies, one computation (#over); a correlated read's
	 * columns equal to the outer columns `fixed` fixes them to; each step of a key source a node `lookups` reads by an
	 * index lookup; each page's rows `paged` reads per window row (rowReads).
	 */
	constructor(
		nodes: Iterable<RelNode>,
		roots: ReadonlyMap<RelNode, KeyRestriction>,
		once: ReadonlyArray<ReadonlyArray<RelNode>>,
		fixed: FixedOf,
		lookups: Lookups,
		paged: ReadonlyArray<PagedRead>
	) {
		this.#fixed = fixed
		this.#lookups = lookups
		this.#rowReads = rowReading(nodes, paged, "no tests").readers
		for (const copies of once) {
			for (const copy of copies) {
				this.#copiesOf.set(copy, copies)
			}
		}
		for (const node of nodes) {
			this.#byId.set(node.id, node)
			for (const input of inputsOf(node)) {
				this.#byId.set(input.id, input)
				const readers = this.#readers.getOrInsertComputed(input, () => [])
				if (!readers.includes(node)) {
					readers.push(node)
				}
			}
		}
		for (const [root, keys] of roots) {
			this.#known.set(root, keys)
		}
	}

	/** The key set of `node`: the union of every read's keys over the columns each restricts, whole where one is. */
	keysOf(node: RelNode): KeyRestriction {
		const known = this.#known.get(node)
		if (known !== undefined) {
			return known
		}
		const readers = this.#keyedReaders(node)
		let found: KeyRestriction = whole
		if (isNonEmpty(readers)) {
			const reached = unionOf(readers.map((reader) => this.#readAt(reader, node, "every")))
			found =
				reached.kind === "keys"
					? unionOf(readers.map((reader) => this.#readAt(reader, node, new Set(reached.columns))))
					: reached
		}
		/** A key set one of whose sources restricts nothing holds every key: the node is computed whole. */
		const keyed =
			found.kind !== "whole" && armsIn(found).every((arm) => arm.sources.every(restricting))
				? found
				: whole
		this.#known.set(node, keyed)
		return keyed
	}

	/** Each node's nodes computed over it (#over), one set for every copy of a sub-query computed once. */
	readonly #overOf = new Map<RelNode, ReadonlySet<RelNode>>()

	/**
	 * What is computed over `node`: `node`, every copy of the sub-query it is a copy of where the statement computes one
	 * once (`once`), every node of the statement's that reads one of them, and so on through the readers of each, and
	 * through every copy of each sub-query computed once met, as its one computation reads what each copy reads. No key
	 * set of `node` reads one (#readAt), as `node` computed at it would read `node` before it is computed, a cycle no
	 * order computes first (keyedOrder), which computed `node` whole: metis's showItem read the ends of an item's parts at
	 * two copies, and the key set of one read the sessions not yet ended, an anti-join over the other. Computed once per
	 * sub-query and memoized for each of its copies, each node met once (`meet`, its copies added), so its work is at
	 * most the nodes and the copies it meets and the reads of each.
	 */
	#over(node: RelNode): ReadonlySet<RelNode> {
		const known = this.#overOf.get(node)
		if (known !== undefined) {
			return known
		}
		const over = new Set<RelNode>()
		const meet = (at: RelNode): void => {
			for (const copy of this.#copiesOf.get(at) ?? [at]) {
				over.add(copy)
			}
		}
		meet(node)
		for (const at of over) {
			for (const reader of this.#readers.get(at) ?? []) {
				if (!over.has(reader)) {
					meet(reader)
				}
			}
		}
		for (const copy of this.#copiesOf.get(node) ?? [node]) {
			this.#overOf.set(copy, over)
		}
		return over
	}

	/**
	 * The key set of copies of one sub-query that one computation serves (a share's every copy): the union of each copy's,
	 * whole where any is.
	 */
	keysOfAll(copies: ReadonlyArray<RelNode>): KeyRestriction {
		return unionOf(copies.map((c) => this.keysOf(c)))
	}

	/**
	 * How the reads of `copies` read it where they stand, where every read reads it at values fixed where it stands alone,
	 * a key the node is computed at by itself (computedAt) fixed by a parameter, or by the outer row the reading region is
	 * evaluated for, with no relation read beside: some read so per outer row (`rows`), or none (`values`). PostgreSQL
	 * moves such a value below a fold's grouping and into a union's arms where the node stands inline at each read, each
	 * at its own value, where reads restricting different columns share no key set over one set of columns, and computed
	 * once the node would be computed at each read's arm apart all the same, MATERIALIZED besides (keyPlan `atValues`);
	 * and a read evaluated per outer row reads it at that row's values, an index lookup, where computed once at every
	 * row's keys, a CTE no index reads, each evaluation would scan the computed rows whole: a whole rule's judge read the
	 * seeds of its walk, a union of each written document's root rows, once per document written, 31 documents scanning
	 * 31 rows each.
	 */
	readsAtValues(copies: ReadonlyArray<RelNode>): "values" | "rows" | undefined {
		const reads = copies.flatMap((c) =>
			this.#keyedReaders(c).map((reader) => computedAt(c, this.#readAt(reader, c, "every")))
		)
		if (!reads.every((read) => read.kind === "keys" && read.sources.every(atValues))) {
			return undefined
		}
		return reads.some((read) => read.kind === "keys" && read.sources.some(perRow))
			? "rows"
			: "values"
	}

	/**
	 * The readers of `node` whose reads a key set serves: every one but those that read it per row of a driver, at that
	 * row's values (rowReads).
	 */
	#keyedReaders(node: RelNode): ReadonlyArray<RelNode> {
		const perRow = this.#rowReads.get(node)
		const readers = this.#readers.get(node) ?? []
		return perRow === undefined ? readers : readers.filter((r) => !perRow.has(r))
	}

	/**
	 * The keys `reader` reads `node` at (#readBy), read past each node computed over `node` (#over) or read within it
	 * alone, by `node` and the nodes under it (readsWithin) and by no node besides, where they read one, through the
	 * inputs below it holding its rows (keysPast), whole where none holds them: every read of every node's, so no key set
	 * reads a node computed over the node it keys, nor a part of that node's definition no other read of the statement
	 * shares, which the statement would scan again to key it, past the occurrences its definition reads it at.
	 */
	#readAt(reader: RelNode, node: RelNode, wanted: Wanted): KeyRestriction {
		const over = this.#over(node)
		const under = readsWithin(node)
		/** A node the statement reads within `node` alone: every reader of it is `node` or under it. */
		const inside = (n: RelNode): boolean =>
			under.has(n) && (this.#readers.get(n) ?? []).every((r) => r === node || under.has(r))
		const blocked = (n: RelNode): boolean => over.has(n) || inside(n)
		return eachArm(this.#readBy(reader, node, wanted), (keys) =>
			keySetReads(keys).some(blocked) ? keysPast(keys, blocked) : keys
		)
	}

	/**
	 * The keys `reader` reads `node` at (KeyAnalysis), whole where it keeps none, read at each arm of the reader's own
	 * (#readUnder) and united.
	 */
	#readBy(reader: RelNode, node: RelNode, wanted: Wanted): KeyRestriction {
		return perArm(this.keysOf(reader), (above) => this.#readUnder(reader, node, wanted, above))
	}

	/**
	 * The keys `reader` reads `node` at where its own readers read it at `above`, one arm of its key set (#readBy); a
	 * region's crossing to the `wanted` columns alone where not every one, the columns every read restricts, so no occurrence
	 * joins in for a column the union drops; a mark join's left at them but its mark, which the join makes.
	 */
	#readUnder(
		reader: RelNode,
		node: RelNode,
		wanted: Wanted,
		above: ArmRestriction
	): KeyRestriction {
		switch (reader.kind) {
			case "MatchRegion": {
				const reads = reader.occurrences.flatMap((o) =>
					o.source === node ? [this.#crossing(reader, o, wanted, above)] : []
				)
				return unionOf(reads)
			}
			case "Filter": {
				const fixed = fixedAt(above, fixingsIn(reader, reader.pred))
				return fixed.kind === "keys" ? fixed : disjunctionAt(reader)
			}
			case "Step":
			case "Union":
				return above
			case "Intersect":
			case "Difference":
				return reader.left === node ? above : whole
			case "SemiJoin":
			case "AntiJoin":
			case "MarkJoin": {
				if (reader.left !== node) {
					return reader.right === node
						? this.#atLeftRows(
								reader,
								reader.left,
								pairsOf(reader.on, reader.left.id, reader.right.id),
								wanted,
								above
							)
						: whole
				}
				return reader.kind === "MarkJoin"
					? renamed(above, (column) => (column === reader.mark ? undefined : column))
					: above
			}
			case "Attach":
				return reader.child === node && attachmentRead(reader).kind === "whole"
					? whole
					: reader.child === node
						? this.#atLeftRows(
								reader,
								reader.parent,
								reader.correlation.map((c) => ({ left: c.parent, right: c.child })),
								wanted,
								above
							)
						: above
			case "ProjectSet":
				return renamed(above, (column) => {
					const e = reader.out.find((o) => o.name === column)?.expr
					return e?.kind === "column" && e.column.node === node.id ? e.column.name : undefined
				})
			case "Group":
				return renamed(above, (column) => (reader.keys.includes(column) ? column : undefined))
			case "Take":
				return partitionKeys(reader, above)
			case "ApproximateNearest":
			case "Base":
			case "Call":
			case "Closed":
			case "Context":
			case "Delta":
			case "Forbid":
			case "InputSet":
			case "OrderedResult":
			case "OrderedSetAggregate":
			case "Produce":
			case "Recursive":
			case "SelfRef":
			case "Window":
				return whole
		}
	}

	/**
	 * The keys of a node read per row of `left` by `reader` at its pairs `on`: an existence test's right side, a left
	 * row's verdict reading it at that row's values of the pairs its condition equates (logical/join-condition.ts
	 * pairsOf), a theta conjunct keying none, or an attachment's child, a parent row's attachment reading it at the
	 * correlated values; the pairs of the `wanted` right columns alone. Each pair's right column is keyed at
	 * its left column's value, seeded by whichever rows bind it: a correlated `left`'s outer rows (#atFixedLeft);
	 * `reader`'s own keys, `left` read at them, where a lookup reads `left`; `reader`'s keys alone at the pairs whose
	 * left column is one of them, where no lookup reads `left` and its values leave those columns free (valuesBind), as
	 * read whole `left` would hold every unit's rows at them, which only the reader's keys narrow, a pair at a column the
	 * reader keeps no key at left out, each right row there read at every value of it; else `left`'s rows, at `reader`'s
	 * keys. metis's start (statement 6) read the parts' ends of a learner's sessions, PartEnd joined to TestSession, for
	 * the visits of the response snapshots at the call's stage that no suspension holds, an anti join over a region of a
	 * projection that the stage alone restricts, each read at its row's child and stage: keyed at that region read whole,
	 * the key set held every learner's sittings at the stage.
	 */
	#atLeftRows(
		reader: RelNode,
		left: RelNode,
		on: ReadonlyArray<Pair>,
		wanted: Wanted,
		above: ArmRestriction
	): KeyRestriction {
		const pairs = on.filter((p) => wants(wanted, p.right))
		if (!isNonEmpty(pairs)) {
			return whole
		}
		if (outerOf(left).length > 0) {
			return this.#atFixedLeft(left, pairs)
		}
		const restricted: ReadonlyArray<FieldName> = above.kind === "keys" ? above.columns : []
		const leftRead: ReadAtom = {
			kind: "read",
			node: left,
			bindings: atSlots([...new Set([...pairs.map((p) => p.left), ...restricted])]),
			constants: []
		}
		if (above.kind === "whole") {
			return pairedKeys(pairs, [leftRead], [])
		}
		const readerKeys = (columns: ReadonlyArray<FieldName>): KeyAtom => ({
			kind: "keys",
			of: reader,
			keys: above,
			bindings: atSlots(columns)
		})
		if (this.#lookups.readByLookup(left)) {
			return pairedKeys(pairs, [readerKeys(above.columns)], [leftRead])
		}
		const atReaderKeys = pairs.filter((p) => restricted.includes(p.left))
		return isNonEmpty(atReaderKeys) &&
			!valuesBind(
				left,
				atReaderKeys.map((p) => p.left),
				this.#fixed
			)
			? pairedKeys(atReaderKeys, [readerKeys([...new Set(atReaderKeys.map((p) => p.left))])], [])
			: pairedKeys(pairs, [leftRead], [])
	}

	/**
	 * The keys of a node read per row of a correlated `left` at `pairs`: each pair whose left column the physical
	 * analysis fixes to an outer row's column (PhysicalProps fixed, outer), every left row's value there that row's, read
	 * from that outer node where it stands, each outer row (#outerSource `row`) one atom binding every column of it the
	 * pairs read; whole where no pair's left column is so fixed.
	 */
	#atFixedLeft(left: RelNode, pairs: NonEmptyReadonlyArray<Pair>): KeyRestriction {
		const facts = this.#fixed(left)
		const byOuter = new Map<
			object,
			{
				readonly node: RelNode
				readonly bindings: Array<{ readonly column: FieldName; readonly slot: string }>
			}
		>()
		const fixed: Array<Pair> = []
		for (const p of pairs) {
			const outer = (facts.get(p.left) ?? []).flatMap((f) => {
				const source =
					f.fixed.kind === "outer" ? this.#outerSource(f.fixed.node, f.fixed.column) : undefined
				return source === undefined ? [] : [source]
			})
			const [first] = outer
			if (first === undefined) {
				continue
			}
			byOuter
				.getOrInsertComputed(first.row, () => ({ node: first.node, bindings: [] }))
				.bindings.push({ column: first.column, slot: leftSlot(p.left) })
			fixed.push(p)
		}
		return isNonEmpty(fixed)
			? pairedKeys(
					fixed,
					[...byOuter.values()].map((o): KeyAtom => ({
						kind: "outer",
						node: o.node,
						bindings: o.bindings
					})),
					[]
				)
			: whole
	}

	/**
	 * A region's read of a node at occurrence `o`: the fewest of the region's occurrences that join what the statement
	 * fixes there to the variables `o` binds (of its `wanted` columns), by a breadth-first reach over the
	 * region's variable classes from its seeds, each occurrence reached kept only where a path to one of those variables
	 * passes it; the columns of the node whose variables it reaches are its keys, whole where it reaches none. A stored
	 * relation a constant of the statement's holds at no key and no unit seeds the reach only where the tighter seeds
	 * reach none of those variables, else it is a step read at the slots before it, its constants beside them: metis's
	 * myOpenSittingsOf derived each sitting's status at every learner's assignments of the test the call names, the key
	 * set of the test's assignments alone, 633 rows beside 105 learners, where the claims' Clerk user, its person and the
	 * person's assignments of the test reach one. Nor does it seed the read of a source the statement's values hold at a
	 * key or a unit themselves (share/sites.ts unitAtValues): its rows there are one row's or one unit's, where such a
	 * seed's are every unit's, so the source is read at its own restriction: a part set of two rules, each the parts of
	 * the learner the call's account holds, its Clock or its Budget, read beside Clock at the stage alone, was restricted
	 * to the key set of every learner's clocks of the stage, a read of unit Learner's rows that binds no key of it, where
	 * its own restriction is the account's learner's parts (test/unit/write/union-part-keys). No atom the reach takes
	 * reads a node computed over the read's source (#over), a seed or a step: metis's liftProctored read a share in two
	 * regions, one at the keys of the other, which joins the share to a fold over it, the share's own rows, and computed
	 * the share and the sitting's every visit, presence and suspension whole, where the region's own claims-bound
	 * sittings reach its keys. The region is read at `given`, one arm of its key set (#readBy): learning-commons' crosswalk
	 * of one standard reads the pairs whose state or hub it is, an arm each, so the pairs held at a state read each count
	 * of a hub at the hubs they pair it with, the pairs a derived relation the statement computes once, held at its state.
	 */
	#crossing(
		region: NodeOf<"MatchRegion">,
		o: Occurrence,
		wanted: Wanted,
		given: ArmRestriction
	): KeyRestriction {
		const classOf = regionVarClasses(region)
		/**
		 * Each variable class merged into another: a correlated read's column the physical analysis fixes to a column of
		 * another read of the region (PhysicalProps fixed, outer), the two equal at every row, as a LATERAL's correlation
		 * equates them where the region states no equality.
		 */
		const merged = new Map<string, string>()
		const find = (s: string): string => {
			let at = s
			for (let next = merged.get(at); next !== undefined; next = merged.get(at)) {
				at = next
			}
			return at
		}
		const slot = (v: VarDecl): string => find(`v:${classOf(v)}`)
		const bySource = new Map<string, Occurrence | "twice">()
		for (const q of region.occurrences) {
			bySource.set(q.source.id, bySource.has(q.source.id) ? "twice" : q)
		}
		for (const q of region.occurrences) {
			const facts = this.#fixed(q.source)
			for (const b of q.bindings) {
				for (const f of facts.get(b.column) ?? []) {
					const at = f.fixed
					const sibling = at.kind === "outer" ? bySource.get(at.node) : undefined
					const w =
						at.kind !== "outer"
							? undefined
							: at.node === region.id
								? region.vars.find((x) => x.name === at.column)
								: sibling !== undefined && sibling !== "twice" && sibling !== q
									? sibling.bindings.find((x) => x.column === at.column)?.var
									: undefined
					if (w !== undefined) {
						const [a, c] = [slot(b.var), slot(w)]
						if (a !== c) {
							merged.set(a, c)
						}
					}
				}
			}
		}
		/** Each atom reached, in order, with whether it is a seed, joined where it stands, or a step, read at earlier slots. */
		const atoms: Array<
			| { readonly seed: true; readonly atom: KeyAtom }
			| { readonly seed: false; readonly atom: ReadAtom }
		> = []
		const fixed: Array<{ readonly slot: string; readonly expr: ScalarExpr }> = []
		/** Each slot reached, with the atom that first bound it. */
		const reached = new Map<string, number>()
		const reach = (
			entry:
				| { readonly seed: true; readonly atom: KeyAtom }
				| { readonly seed: false; readonly atom: ReadAtom }
		): number => {
			const at = atoms.length
			atoms.push(entry)
			for (const b of entry.atom.bindings) {
				if (!reached.has(b.slot)) {
					reached.set(b.slot, at)
				}
			}
			return at
		}
		const readOf = (q: Occurrence): ReadAtom => ({
			kind: "read",
			node: q.source,
			bindings: q.bindings.map((b) => ({ column: b.column, slot: slot(b.var) })),
			constants: q.constants.filter((c) => statementValue(c.expr))
		})
		/** An occurrence the key source may read where it stands: one whose source reads no outer row. */
		const readable = (q: Occurrence): boolean => q !== o && outerOf(q.source).length === 0
		const over = this.#over(o.source)
		/** Whether atoms read a node computed over the read's source, through the key sets they read. */
		const readsOver = (of: ReadonlyArray<KeyAtom>): boolean =>
			of.some((a) => (a.kind === "keys" ? keySetReads(a.keys) : [a.node]).some((n) => over.has(n)))
		/**
		 * Whether a seed what the statement fixes restricts the read by was left out for reading a node computed over its
		 * source: it reaches the read tighter than any `loose` seed, which then seeds nothing.
		 */
		let tighterOver = false
		/**
		 * The arm of the region's key set the read is at (`given`, KeyAnalysis #readBy), read past the nodes computed over
		 * the read's source where it reads one (keysPast), through the inputs below them holding their rows; left out where
		 * none holds them.
		 */
		const above = ((): ArmRestriction => {
			if (given.kind !== "keys" || !given.sources.some((s) => readsOver(atomsOf(s)))) {
				return given
			}
			const past = keysPast(given, (n) => over.has(n))
			if (past.kind !== "keys") {
				tighterOver = true
			}
			return past
		})()
		/**
		 * The values `above` holds the region's variables at where it is one row of the statement's values alone
		 * (valuesAlone, a filter's fixings): the region read at them as at its correlations to them, each variable's slot
		 * fixed; else its keys, an atom read where the source stands.
		 */
		const valued = valuesAlone(above)
		if (valued === undefined && above.kind === "keys") {
			reach({
				seed: true,
				atom: {
					kind: "keys",
					of: region,
					keys: above,
					bindings: above.columns.flatMap((c) => {
						const v = region.vars.find((x) => x.name === c)
						return v === undefined ? [] : [{ column: c, slot: slot(v) }]
					})
				}
			})
		}
		/** The outer rows the read is fixed to, by the row (#outerSource `row`), each the columns it reads of it. */
		const outerRows = new Map<
			object,
			{
				readonly node: RelNode
				readonly bindings: Array<{ readonly column: FieldName; readonly slot: string }>
			}
		>()
		/** An outer row's column `column` of node `id` at `at`, where its source is read where it stands. */
		const outerAt = (id: string, column: FieldName, at: string): boolean => {
			const source = this.#outerSource(id, column)
			if (source === undefined) {
				return false
			}
			if (over.has(source.node)) {
				tighterOver = true
				return false
			}
			outerRows
				.getOrInsertComputed(source.row, () => ({ node: source.node, bindings: [] }))
				.bindings.push({ column: source.column, slot: at })
			return true
		}
		for (const c of [
			...region.correlated,
			...(valued ?? []).flatMap((f) => {
				const v = region.vars.find((x) => x.name === f.column)
				return v === undefined ? [] : [{ var: v, expr: f.expr }]
			})
		]) {
			if (statementValue(c.expr)) {
				fixed.push({ slot: slot(c.var), expr: c.expr })
				reached.set(slot(c.var), -1)
			} else if (c.expr.kind === "column") {
				outerAt(c.expr.column.node, c.expr.column.name, slot(c.var))
			}
		}
		/** The read's own columns it fixes: at a value of the statement's, or at an outer row's column. */
		const own: Array<{ readonly column: FieldName; readonly slot: string }> = []
		for (const c of o.constants) {
			if (!wants(wanted, c.column)) {
				continue
			}
			const at = `const:${c.column}`
			if (statementValue(c.expr)) {
				fixed.push({ slot: at, expr: c.expr })
				own.push({ column: c.column, slot: at })
				continue
			}
			if (c.expr.kind === "column" && outerAt(c.expr.column.node, c.expr.column.name, at)) {
				own.push({ column: c.column, slot: at })
			}
		}
		for (const row of outerRows.values()) {
			reach({ seed: true, atom: { kind: "outer", node: row.node, bindings: row.bindings } })
		}
		/**
		 * The occurrences a value of the statement's holds at no key and no unit (share/sites.ts unitAtValues), a constant
		 * of its or a binding at a slot it fixes, or whose source the statement's values restrict (cte-policy
		 * restrictedByValues) at some column the region reads it at but not at every one (valuesBind), each its seed and its
		 * step where an index reads it at keys: a seed only where nothing the statement fixes tighter reaches the read's
		 * variables and the statement's values hold the read's own source at no key and no unit, else a step read at the
		 * slots an atom before it binds, its constants beside them.
		 */
		const loose: Array<{ readonly seed: Candidate; readonly steps: ReadonlyArray<Candidate> }> = []
		/**
		 * Each other occurrence as the atoms the key source reads for it: its source where it reads no outer row, or a
		 * correlated one decorrelated (#decorrelated); a seed where what the statement fixes restricts it, its rows at every
		 * column the region reads it at values the statement's bind (valuesBind) or a stored relation's at a key or a unit
		 * its constants bind (`loose` for any other the statement's values restrict).
		 */
		const pending = new Set(
			region.occurrences.flatMap((q): ReadonlyArray<Candidate> => {
				if (q === o) {
					return []
				}
				if (readable(q)) {
					const atom = readOf(q)
					const slots = atom.bindings.map((b) => b.slot)
					const columns = atom.bindings.map((b) => b.column)
					/** Held at a value of the statement's: a constant of its, or a binding at a slot one fixes. */
					const held =
						q.constants.some((c) => statementValue(c.expr)) ||
						atom.bindings.some((b) => fixed.some((f) => f.slot === b.slot))
					/** A source no index reads at keys (#lookup), a fold, a union or a computed node among them, is no step. */
					const steps: ReadonlyArray<Candidate> = this.#lookups.readByLookup(q.source)
						? [{ slots, seeds: [], steps: [atom] }]
						: []
					if (valuesBind(q.source, columns, this.#fixed) || (held && unitAtValues(region, q))) {
						if (over.has(q.source)) {
							tighterOver = true
							return []
						}
						return [{ slots, seeds: [atom], steps: [] }]
					}
					if (over.has(q.source)) {
						return []
					}
					if (held || restrictedByValues(q.source)) {
						loose.push({ seed: { slots, seeds: [atom], steps: [] }, steps })
					}
					return steps
				}
				const decorrelated = this.#decorrelated(q, slot, (id, column) => {
					if (id === region.id) {
						const v = region.vars.find((x) => x.name === column)
						return v === undefined ? undefined : slot(v)
					}
					const sibling = bySource.get(id)
					const b =
						sibling === undefined || sibling === "twice" || sibling === q
							? undefined
							: sibling.bindings.find((x) => x.column === column)
					return b === undefined ? undefined : slot(b.var)
				})
				if (decorrelated === undefined) {
					return []
				}
				if (readsOver([...decorrelated.seeds, ...decorrelated.steps])) {
					tighterOver ||= isNonEmpty(decorrelated.seeds)
					return []
				}
				return [decorrelated]
			})
		)
		/** The atom each atom was reached from, by its place: its parent on the path; and the atoms read together. */
		const parent = new Map<number, number>()
		const together = new Map<number, ReadonlyArray<number>>()
		/**
		 * A candidate's atoms reached, its seeds first, then its steps, the first from the atom `via` where it is taken
		 * from one (a seed is taken from none), all kept where one is.
		 */
		const take = (c: Candidate, via: number | "seed"): void => {
			const at = [
				...c.seeds.map((atom) => reach({ seed: true, atom })),
				...c.steps.map((atom) => reach({ seed: false, atom }))
			]
			for (const i of at) {
				together.set(i, at)
			}
			const [first] = at
			if (via !== "seed" && first !== undefined) {
				parent.set(first, via)
			}
		}
		for (const c of pending) {
			if (c.seeds.length > 0) {
				pending.delete(c)
				take(c, "seed")
			}
		}
		const aimed = o.bindings.filter((b) => wants(wanted, b.column))
		const targets = new Set(aimed.map((b) => slot(b.var)))
		const done = (): boolean => [...targets].every((t) => reached.has(t))
		/** Each pending candidate an atom reached taken, from the first atom that reached it, until the targets are reached. */
		const grow = (): void => {
			for (let grew = true; grew && !done();) {
				grew = false
				for (const c of pending) {
					const via = c.slots.map((at) => reached.get(at)).find((x) => x !== undefined)
					if (via === undefined) {
						continue
					}
					pending.delete(c)
					take(c, via)
					grew = true
					if (done()) {
						break
					}
				}
			}
		}
		grow()
		if (!done() && !tighterOver && !unitAtValues(region, o)) {
			for (const l of loose) {
				if (l.steps.every((step) => pending.delete(step))) {
					take(l.seed, "seed")
				}
			}
			grow()
		}
		const keys = [
			...own,
			...aimed.flatMap((b) => {
				const s = slot(b.var)
				return reached.has(s) ? [{ column: b.column, slot: s }] : []
			})
		]
		if (!isNonEmpty(keys)) {
			return whole
		}
		/** The atoms on the paths from the seeds to the keys: the minimal crossing. */
		const kept = new Set<number>()
		/** The atoms on the paths up from the atom `from` holds at `key`, where it holds one. */
		const keep = <K>(from: ReadonlyMap<K, number>, key: K): void => {
			for (
				let at = from.get(key);
				at !== undefined && at >= 0 && !kept.has(at);
				at = parent.get(at)
			) {
				for (const i of together.get(at) ?? [at]) {
					kept.add(i)
					if (i !== at) {
						keep(parent, i)
					}
				}
			}
		}
		for (const k of keys) {
			keep(reached, k.slot)
		}
		/**
		 * Each seed at a slot a kept step reads at, kept with it: a step is read at every restriction the statement's
		 * values give its slots, a set the call passes in as a constant of its own is (readOf `constants`), since the
		 * region's every row holds both and the key set keeps every key one of them reads. The crossing reached the step
		 * from another seed, and read alone it read its source over every value of the slot the seed binds: qti-pie's
		 * resolvedTraits, its refs read at the call's packages it names as items' packages and at every package of their
		 * own, a read of sealed unit Package's rows at no key of it (test/unit/analysis/isolation/relation-parameter-keys).
		 */
		const stepSlots = new Set(
			atoms.flatMap((a, i) => (kept.has(i) && !a.seed ? a.atom.bindings.map((b) => b.slot) : []))
		)
		for (const [i, a] of atoms.entries()) {
			if (a.seed && !kept.has(i) && a.atom.bindings.some((b) => stepSlots.has(b.slot))) {
				for (const j of together.get(i) ?? [i]) {
					kept.add(j)
				}
			}
		}
		const used = atoms.filter((_, i) => kept.has(i))
		const bound = new Set(used.flatMap((a) => a.atom.bindings.map((b) => b.slot)))
		return {
			kind: "keys",
			columns: mapNonEmpty(keys, (k) => k.column),
			sources: [
				{
					seeds: used.flatMap((a) => (a.seed ? [a.atom] : [])),
					steps: used.flatMap((a) => (a.seed ? [] : [a.atom])),
					fixed: fixed.filter((f) => bound.has(f.slot) || keys.some((k) => k.slot === f.slot)),
					keys
				}
			]
		}
	}

	/**
	 * A correlated occurrence `q` as atoms a key source reads where it stands: its source's rows, through steps, filters
	 * and projections of columns, are one region's single read of a source that reads no outer row, its correlations and
	 * constants equating columns of it to outer rows' columns; read decorrelated, that source with each such column at the
	 * value the outer source holds (#outerSource), its rows those of every outer row at once, a relaxation of what `q`
	 * reads for each, beside each outer source, one atom for each outer row, binding every column `q` reads of it. Where
	 * the statement's values restrict an outer source (a delta's keys, the unit a probe's chain steps from), the
	 * candidate is a seed: those sources first, the source read at the values they bind, then the other outer sources at
	 * the values it binds; where a constant of the statement's restricts the source itself, it is the seed; and where
	 * neither, every atom is a step, the source first, read at the slots a read beside `q` binds. None for any other
	 * occurrence, which the crossing does not step through.
	 */
	#decorrelated(
		q: Occurrence,
		slot: (v: VarDecl) => string,
		beside: (node: string, column: FieldName) => string | undefined
	): Candidate | undefined {
		/** Each column of `at` that `q` binds, by the slot its variable stands at. */
		let map = new Map(q.bindings.map((b) => [b.column, slot(b.var)] as const))
		let at = q.source
		for (;;) {
			if (at.kind === "Step" || at.kind === "Filter") {
				at = at.input
				continue
			}
			if (at.kind === "ProjectSet") {
				const input = at.input
				const out = at.out
				map = new Map(
					[...map].flatMap(([column, s]) => {
						const e = out.find((x) => x.name === column)?.expr
						return e?.kind === "column" && e.column.node === input.id
							? [[e.column.name, s] as const]
							: []
					})
				)
				at = input
				continue
			}
			break
		}
		const [p, ...more] = at.kind === "MatchRegion" ? at.occurrences : []
		if (
			at.kind !== "MatchRegion" ||
			p === undefined ||
			more.length > 0 ||
			outerOf(p.source).length > 0 ||
			!this.#lookups.readByLookup(p.source)
		) {
			return undefined
		}
		const region = at
		const classOf = regionVarClasses(region)
		const bindings: Array<{ readonly column: FieldName; readonly slot: string }> = []
		/** Each outer row's source and the columns `q` reads of it, by the row (#outerSource `row`). */
		const outers = new Map<
			object,
			{
				readonly node: RelNode
				readonly bindings: Array<{ readonly column: FieldName; readonly slot: string }>
			}
		>()
		const constants = p.constants.filter((c) => statementValue(c.expr))
		/**
		 * `column` of the source equated to an outer row's column: the slot a variable of the reading region holds it at,
		 * where a read beside `q` binds it (`beside`), or an atom of the outer source that holds it (#outerSource).
		 */
		const equate = (column: FieldName, node: string, outerColumn: FieldName): void => {
			const besideSlot = beside(node, outerColumn)
			if (besideSlot !== undefined) {
				bindings.push({ column, slot: besideSlot })
				return
			}
			const outer = this.#outerSource(node, outerColumn)
			if (outer !== undefined) {
				const corr = `corr:${q.id}:${column}`
				bindings.push({ column, slot: corr })
				outers
					.getOrInsertComputed(outer.row, () => ({ node: outer.node, bindings: [] }))
					.bindings.push({ column: outer.column, slot: corr })
			}
		}
		for (const b of p.bindings) {
			const bound = [...map].find(([name]) => {
				const v = region.vars.find((x) => x.name === name)
				return v !== undefined && classOf(v) === classOf(b.var)
			})?.[1]
			if (bound !== undefined) {
				bindings.push({ column: b.column, slot: bound })
			}
			const c = region.correlated.find((x) => classOf(x.var) === classOf(b.var))
			if (c?.expr.kind === "column") {
				equate(b.column, c.expr.column.node, c.expr.column.name)
			}
		}
		for (const c of p.constants) {
			if (c.expr.kind === "column") {
				equate(c.column, c.expr.column.node, c.expr.column.name)
			}
		}
		if (bindings.length === 0) {
			return undefined
		}
		const read: ReadAtom = { kind: "read", node: p.source, bindings, constants }
		const outerReads = [...outers.values()].map((o) => ({
			atom: { kind: "read", node: o.node, bindings: o.bindings, constants: [] } satisfies ReadAtom,
			restricted: restrictedByValues(o.node)
		}))
		const restricted = outerReads.flatMap((o) => (o.restricted ? [o.atom] : []))
		/** The outer sources read as steps, each a lookup (#lookup); one that is none only relaxes the source, so it goes. */
		const others = outerReads.flatMap((o) =>
			o.restricted || !this.#lookups.readByLookup(o.atom.node) ? [] : [o.atom]
		)
		const steps = outerReads.flatMap((o) =>
			this.#lookups.readByLookup(o.atom.node) ? [o.atom] : []
		)
		return {
			slots: bindings.map((b) => b.slot),
			...(constants.length > 0
				? { seeds: [read], steps }
				: restricted.length > 0
					? { seeds: restricted, steps: [read, ...others] }
					: { seeds: [], steps: [read, ...others] })
		}
	}

	/**
	 * Where an outer row's column `column` of node `id` is read where it stands: the node itself where it reads no outer
	 * row and holds no node it would be read beside; an enclosing region's variable, by the occurrence that binds it, a
	 * source of the region read where it stands, or by the outer column its correlation reads in turn; a projection's
	 * column, by its input's. The region whose row a correlated node reads encloses that node, so reading the region
	 * itself would read the node it restricts: its binding occurrence gives the same values without it.
	 */
	#outerSource(
		id: string,
		column: FieldName
	): { readonly node: RelNode; readonly column: FieldName; readonly row: object } | undefined {
		const node = this.#byId.get(id)
		if (node === undefined) {
			return undefined
		}
		if (node.kind === "MatchRegion") {
			const v = node.vars.find((x) => x.name === column)
			if (v === undefined) {
				return undefined
			}
			for (const q of node.occurrences) {
				const b = q.bindings.find((x) => x.var === v)
				if (b !== undefined && outerOf(q.source).length === 0) {
					return { node: q.source, column: b.column, row: q }
				}
			}
			const c = node.correlated.find((x) => x.var === v)
			return c?.expr.kind === "column"
				? this.#outerSource(c.expr.column.node, c.expr.column.name)
				: undefined
		}
		if (node.kind === "ProjectSet") {
			const e = node.out.find((o) => o.name === column)?.expr
			return e?.kind === "column" && e.column.node === node.input.id
				? this.#outerSource(node.input.id, e.column.name)
				: undefined
		}
		return outerOf(node).length === 0 ? { node, column, row: node } : undefined
	}
}

/**
 * The columns of a filter's input a conjunct of `e`, its condition or a disjunct of it, fixes to a value of the
 * statement's own (cte-policy valueFixings), each with that value.
 */
const fixingsIn = (
	filter: NodeOf<"Filter">,
	e: ScalarExpr
): ReadonlyArray<{ readonly column: FieldName; readonly expr: ScalarExpr }> =>
	valueFixings(filter.input, e).flatMap((f) =>
		statementValue(f.value) ? [{ column: f.column, expr: f.value }] : []
	)

/**
 * The keys a filter reads its input at by a disjunction of the statement's values: the first conjunct each of whose
 * disjuncts fixes columns of the input to values of the statement's (fixingsIn), each disjunct's columns at its values,
 * united (unionOf), one key set where the disjuncts fix one column (`standard = $1 OR standard = $2`), an arm of each
 * set of columns where they fix none in common (`state = $1 OR hub = $1`); whole where no conjunct is one.
 * learning-commons' crosswalk of one standard reads the pairs whose state or hub it is, beside how many components
 * support each end, a fold of every standard's supports, which no value fixes: each arm reads the pairs at its end,
 * stored or a derived relation computed at that end, and the fold at the other end of each.
 */
const disjunctionAt = (filter: NodeOf<"Filter">): KeyRestriction =>
	conjuncts(filter.pred)
		.map((e) => unionOf(disjuncts(e).map((d) => fixedAt(whole, fixingsIn(filter, d)))))
		.find((keys) => keys.kind !== "whole") ?? whole

/**
 * Which nodes are read at keys by an index lookup, as a key source's step reads a node at the values the atoms before
 * it bind (keyed.ts KeyedLowering #sourceRows) and a node computed at keys is read LATERAL per key (KeyedLowering
 * body): a stored relation; a step, a projection of columns or a filter over such a read; a region whose every
 * occurrence's source is such a read, a derived relation's definition among them, a projection of a filter over a
 * region of stored relations (where a region was read by lookups only over stored relations, metis's start and showItem
 * computed such a region whole, a qti-pie derived relation's over PartEnd and TestSession, its reads binding the stage
 * alone, the learner's child unbound); an existence test, a semi or an anti join, whose two sides are such reads, its
 * rows its left side's at the keys and its test a probe of its right side at each of those rows' pair values (qti-pie's
 * ledger evaluationGraded held its pending applications, the demands with no processed attempt and no evaluation, as
 * one part of its single statement computed whole, every learner's pending demands anti-joined for three readers that
 * each read them at the call's own rows, where read at those rows' keys each is a probe); never a node the statement
 * computes once and reads where it stands (`computed`: a CTE, a carrier), nor anything over one, which no index reads.
 * Any other read would meet a key set in a join whose plan depends on its estimate: PostgreSQL rescans a CTE on a
 * nested loop's inner side for each outer row, and at an estimate of one row it chose to, lower-shapes/read-once's
 * derived relation of 450 rows scanned for each of 52 keys.
 */
export class Lookups {
	readonly #computed: (node: RelNode) => boolean
	/** Whether each node is read by a lookup, worked out once. */
	readonly #known = new Map<RelNode, boolean>()

	constructor(computed: (node: RelNode) => boolean) {
		this.#computed = computed
	}

	/** Whether a read of `node` is an index lookup: the statement computes it nowhere once, and its rows are a lookup's. */
	readByLookup(node: RelNode): boolean {
		return !this.#computed(node) && this.computedByLookup(node)
	}

	/**
	 * Whether `node`'s rows at keys are read by index lookups, whether or not the statement computes it once: its inputs
	 * are each read by one. A share key's MATERIALIZED CTE computes its node at its key set (KeyedLowering body) over
	 * such inputs LATERAL per key, as a carrier's fill does; where the node's own CTE counted it a node computed once,
	 * no CTE's body was read per key and only a fill's was, so metis's start read every learner's test sessions joined
	 * to their response snapshots at the call's stage for a key set of the call's own child.
	 */
	computedByLookup(node: RelNode): boolean {
		const known = this.#known.get(node)
		if (known !== undefined) {
			return known
		}
		const lookup = ((): boolean => {
			switch (node.kind) {
				case "Base":
					return true
				case "Step":
				case "ProjectSet":
				case "Filter":
					return this.readByLookup(node.input)
				case "MatchRegion":
					return node.occurrences.every((o) => this.readByLookup(o.source))
				case "SemiJoin":
				case "AntiJoin":
				case "MarkJoin":
					return this.readByLookup(node.left) && this.readByLookup(node.right)
				case "ApproximateNearest":
				case "Attach":
				case "Call":
				case "Closed":
				case "Context":
				case "Delta":
				case "Difference":
				case "Forbid":
				case "Group":
				case "InputSet":
				case "Intersect":
				case "OrderedResult":
				case "OrderedSetAggregate":
				case "Produce":
				case "Recursive":
				case "SelfRef":
				case "Take":
				case "Union":
				case "Window":
					return false
			}
		})()
		this.#known.set(node, lookup)
		return lookup
	}
}

/** Each node's columns the statement's values bind (boundByValues), per reading of what its columns are fixed to. */
const boundColumns = new WeakMap<FixedOf, WeakMap<RelNode, ReadonlySet<FieldName>>>()

/**
 * The columns of a node the statement's own values bind, each row of the node holding at them a value the statement
 * fixes or a row of a set the call passes in: what its columns are fixed to per evaluation where that is a parameter, a
 * literal or a computation over them and no outer row (PhysicalProps fixed); every column of a set the call passes in or
 * a closed relation; a region's variables a constant of the statement's, a correlation to one or a bound column of an
 * occurrence's source binds, through each stored relation they bind at one of its declared keys, its row then one per
 * bound key and its every column bound; a projection's columns that copy a bound one; a fold's bound grouping columns;
 * a union's every arm binds; and through a node that keeps its input's rows, its input's, a semi-join's left columns too
 * whose right columns are, an intersection's either side's. A stored relation read whole, a recursion and a call bind
 * none.
 */
const boundByValues = (node: RelNode, fixed: FixedOf): ReadonlySet<FieldName> => {
	const known = boundColumns.getOrInsertComputed(fixed, () => new WeakMap())
	const held = known.get(node)
	if (held !== undefined) {
		return held
	}
	const own = [...fixed(node)].flatMap(([column, facts]) =>
		facts.some((f) => f.fixed.kind !== "outer" && f.just.outer.length === 0) ? [column] : []
	)
	const bound = new Set([...own, ...structurallyBound(node, (n) => boundByValues(n, fixed))])
	known.set(node, bound)
	return bound
}

/** The columns of a node its own structure binds where `inner` binds its inputs' (boundByValues). */
const structurallyBound = (
	node: RelNode,
	inner: (node: RelNode) => ReadonlySet<FieldName>
): ReadonlyArray<FieldName> => {
	switch (node.kind) {
		case "InputSet":
		case "Delta":
		case "Context":
		case "Closed":
			return node.heading.map((c) => c.name)
		case "MatchRegion": {
			const classOf = regionVarClasses(node)
			const bound = new Set(
				node.correlated.flatMap((c) => (readsNoRelation(c.expr) ? [classOf(c.var)] : []))
			)
			for (const o of node.occurrences) {
				const source = inner(o.source)
				for (const b of o.bindings) {
					if (source.has(b.column)) {
						bound.add(classOf(b.var))
					}
				}
			}
			const boundAt = (o: Occurrence, column: FieldName): boolean =>
				o.constants.some((c) => c.column === column && readsNoRelation(c.expr)) ||
				o.bindings.some((b) => b.column === column && bound.has(classOf(b.var)))
			for (let grew = true; grew;) {
				grew = false
				for (const o of node.occurrences) {
					const base = o.source
					if (
						base.kind === "Base" &&
						[base.primaryKey, ...base.keys].some((k) => k.every((c) => boundAt(o, c)))
					) {
						for (const b of o.bindings) {
							if (!bound.has(classOf(b.var))) {
								bound.add(classOf(b.var))
								grew = true
							}
						}
					}
				}
			}
			return node.vars.flatMap((v) => (bound.has(classOf(v)) ? [v.name] : []))
		}
		case "ProjectSet": {
			const input = inner(node.input)
			return node.out.flatMap((c) =>
				c.expr.kind === "column" &&
				c.expr.column.node === node.input.id &&
				input.has(c.expr.column.name)
					? [c.name]
					: []
			)
		}
		case "Group":
		case "OrderedSetAggregate": {
			const input = inner(node.input)
			return node.keys.filter((k) => input.has(k))
		}
		case "Union": {
			const [first, ...rest] = mapNonEmpty(unionArms(node.groups), inner)
			return [...first].filter((c) => rest.every((arm) => arm.has(c)))
		}
		case "Step":
		case "Window":
			return [...inner(node.input)]
		case "SemiJoin": {
			const right = inner(node.right)
			return [
				...inner(node.left),
				...pairsOf(node.on, node.left.id, node.right.id).flatMap((p) =>
					right.has(p.right) ? [p.left] : []
				)
			]
		}
		case "Intersect":
			return [...inner(node.left), ...inner(node.right)]
		case "AntiJoin":
		case "MarkJoin":
		case "Difference":
			return [...inner(node.left)]
		case "Filter":
		case "Take":
			return [...inner(node.input)]
		case "OrderedResult":
			return [...inner(node.input)]
		case "Attach":
			return [...inner(node.parent)]
		case "Forbid":
			return [...inner(node.violation)]
		case "ApproximateNearest":
		case "Base":
		case "Call":
		case "Produce":
		case "Recursive":
		case "SelfRef":
			return []
	}
}

/**
 * Whether the statement's own values bind every one of `columns` of a node (boundByValues): its rows there are the
 * values the statement fixes or a set's the call passes in, so the node computed once holds at those columns only the
 * rows a read keyed at them reads, and a key set over them would restate its restriction. A node read at keys its
 * restriction binds is computed whole, never at them (keyPlan, statements.ts keyedShares), and seeds a key source
 * first (#crossing); one read at a column its restriction leaves free, a prefix every unit's rows share, holds every
 * unit's rows there, which only its reads' keys narrow, however tightly its values restrict it elsewhere. Measured on
 * PostgreSQL 19 (union-probe.test.ts): the latest attempts of a call's sessions, read at each session alone, held
 * whole read 26 to 962 buffers as the attempts per session grew from 1 to 50, keyed 24 to 29; metis's answer read the
 * parts ended at the call's stage, a join of PartEnd and TestSession its stage alone restricts, every learner's,
 * carried whole for two reads that each read it at the call's own sitting, (child, stage).
 */
const valuesBind = (node: RelNode, columns: ReadonlyArray<FieldName>, fixed: FixedOf): boolean => {
	const bound = boundByValues(node, fixed)
	return columns.length > 0 && columns.every((c) => bound.has(c))
}

/**
 * The key set `copies` are computed at, each arm whole where the statement's values bind every column of it in their
 * restriction already (valuesBind), its reads keyed nowhere finer than that restriction.
 */
export const beyondValues = (
	copies: ReadonlyArray<RelNode>,
	keys: KeyRestriction,
	fixed: FixedOf
): KeyRestriction =>
	eachArm(keys, (arm) => (copies.some((c) => valuesBind(c, arm.columns, fixed)) ? whole : arm))

/**
 * Whether a key source restricts the node it keys: a slot a value of the statement's fixes, or a seed that reads one (a
 * constant of the statement's, a condition over its values), an outer row, a node the statement's values restrict
 * (cte-policy restrictedByValues) or a key set that restricts in turn. A source whose seeds read relations whole holds
 * every key their rows bind, so the node computed at it is the node whole with a key set beside it: the latest
 * assertion of each item session, keyed at eleven whole scans of every asserted value, one LATERAL fold per key.
 */
const restricting = (source: ShareKeySource): boolean =>
	source.fixed.length > 0 ||
	source.seeds.some((a) =>
		a.kind === "read"
			? a.constants.length > 0 || restrictedByValues(a.node)
			: a.kind === "keys"
				? a.keys.sources.every(restricting)
				: true
	)

/** Whether a source reads values of the statement's alone: no relation, only key sets that read values alone in turn. */
const atValues = (source: ShareKeySource): boolean =>
	atomsOf(source).every(
		(a) => a.kind === "outer" || (a.kind === "keys" && a.keys.sources.every(atValues))
	)

/** Whether a source reads the outer row its region is evaluated for, or a key set that does in turn. */
const perRow = (source: ShareKeySource): boolean =>
	atomsOf(source).some(
		(a) => a.kind === "outer" || (a.kind === "keys" && a.keys.sources.some(perRow))
	)

/**
 * The input whose rows hold every row of `node`, each column at its value: an existence test's left, a difference's or
 * an intersection's, a filter's input, a step's, a take's; none for any other node.
 */
const rowsWithin = (node: RelNode): RelNode | undefined => {
	switch (node.kind) {
		case "SemiJoin":
		case "AntiJoin":
		case "Intersect":
		case "Difference":
			return node.left
		case "Filter":
		case "Step":
		case "Take":
			return node.input
		case "ApproximateNearest":
		case "Attach":
		case "Base":
		case "Call":
		case "Closed":
		case "Context":
		case "Delta":
		case "Forbid":
		case "Group":
		case "InputSet":
		case "MarkJoin":
		case "MatchRegion":
		case "OrderedResult":
		case "OrderedSetAggregate":
		case "Produce":
		case "ProjectSet":
		case "Recursive":
		case "SelfRef":
		case "Union":
		case "Window":
			return undefined
	}
}

/** A read's columns followed down to a node (keysPast): the node, and each column's name there, in the read's order. */
interface ColumnsAt {
	readonly node: RelNode
	readonly columns: ReadonlyArray<FieldName>
}

/**
 * The inputs each holding every row of `at`'s node at its columns, each at the columns they are there: the input whose
 * rows hold each of its rows (rowsWithin) at the same columns; a projection's input at the columns each of them
 * copies; a fold's at its grouping keys; and each of a region's occurrences at the columns it binds each column's
 * variable by, or a variable equal to it, as each row of a region joins a row of each occurrence's source at its
 * variables. An input that holds one of the columns at none is no such input. None for any other node.
 */
const columnsWithin = (at: ColumnsAt): ReadonlyArray<ColumnsAt> => {
	const { node, columns } = at
	/** `input` at the columns `follow` follows each column to, where it follows every one. */
	const to = (
		input: RelNode,
		follow: (column: FieldName) => FieldName | undefined
	): ReadonlyArray<ColumnsAt> => {
		const followed = columns.flatMap((c) => {
			const there = follow(c)
			return there === undefined ? [] : [there]
		})
		return followed.length === columns.length ? [{ node: input, columns: followed }] : []
	}
	const rows = rowsWithin(node)
	if (rows !== undefined) {
		return to(rows, (c) => c)
	}
	if (node.kind === "ProjectSet") {
		const input = node.input
		return to(input, (c) => {
			const out = node.out.find((o) => o.name === c)
			return out?.expr.kind === "column" && out.expr.column.node === input.id
				? out.expr.column.name
				: undefined
		})
	}
	if (node.kind === "Group") {
		return to(node.input, (c) => (node.keys.includes(c) ? c : undefined))
	}
	if (node.kind === "MatchRegion") {
		const classOf = regionVarClasses(node)
		return node.occurrences.flatMap((o) =>
			to(o.source, (c) => {
				const v = node.vars.find((x) => x.name === c)
				return v === undefined
					? undefined
					: o.bindings.find((b) => classOf(b.var) === classOf(v))?.column
			})
		)
	}
	return []
}

/**
 * Where a read's columns followed down (keysPast) first reach a node read past: none; one (`any`), the values
 * restricting none reached; or one, and the first the values restrict (`restricted`).
 */
type Stops =
	| { readonly kind: "none" }
	| { readonly kind: "any"; readonly any: ColumnsAt }
	| { readonly kind: "restricted"; readonly any: ColumnsAt; readonly restricted: ColumnsAt }

const noStops: Stops = { kind: "none" }

/** The stops of a read whose earlier columns stopped at `found`, its next ones at `below`. */
const nextStops = (found: Stops, below: Stops): Stops =>
	found.kind === "none"
		? below
		: below.kind === "restricted" && found.kind === "any"
			? { kind: "restricted", any: found.any, restricted: below.restricted }
			: found

/**
 * The slots a key source reads of the values its atoms bind: each key's, each a value of the statement's fixes, and
 * each two bindings bind, of two atoms or of one, which they join at. A slot one binding alone binds is read nowhere
 * else, so the source's rows are those of the source without it, the atom's row read only as present: a read followed
 * down (keysPast) is followed at the columns it binds to these alone.
 */
const joinedSlots = (source: ShareKeySource): ReadonlySet<string> => {
	const bound = new Map<string, number>()
	for (const b of atomsOf(source).flatMap((a) => a.bindings)) {
		bound.set(b.slot, (bound.get(b.slot) ?? 0) + 1)
	}
	return new Set([
		...source.keys.map((k) => k.slot),
		...source.fixed.map((f) => f.slot),
		...[...bound].flatMap(([slot, n]) => (n > 1 ? [slot] : []))
	])
}

/**
 * `keys` with each node its sources read that `blocked` holds read instead through the inputs holding its rows at the
 * columns the read binds to a slot its source reads (joinedSlots) and those it fixes to a constant (columnsWithin), at
 * the first `blocked` does not hold, uncorrelated and with each of those columns, at the columns each is followed to: a
 * superset of the keys, as a conjunctive query over larger relations binds every key the smaller ones bind; whole where
 * a read reaches no such input, or a source then restricts nothing. A column bound to a slot nothing else reads is not
 * followed, as it reads only that the row is there, which its input's row is: metis's start and showItem read the test
 * sessions their parts' ends are over through a projection that sets each row's stage to the call's own, which no input
 * holds as a column, and the read, followed at its stage that nothing else of its source read, stopped there, computing
 * the parts' ends, the sessions and the response snapshots whole for a learner's call.
 * A read of a node the statement's values restrict (cte-policy restrictedByValues) is followed to one they restrict
 * where some path reaches one, so the source it seeds still restricts. Each node is followed at each list of columns
 * once (`met`), and each key set read past once (`past`), however many paths reach them, so its steps are at most the
 * pairs of a node and the columns a read reaches it at. A key set that reads a node computed over the node it keys
 * (KeyAnalysis #over, through every copy of a sub-query computed once) keys it at rows only that node's computation
 * delivers, where a node below it holds each of them: metis's showItem computed its parts' ends whole, the key set of
 * one read of them its anti-join of the sessions not yet ended, which itself reads the parts' ends, at the read's copy
 * or at another.
 */
export const keysPast = (keys: Keys, blocked: (node: RelNode) => boolean): ArmRestriction => {
	const met = new Map<RelNode, Map<string, Stops>>()
	const stops = (at: ColumnsAt): Stops => {
		const seen = met.getOrInsertComputed(at.node, () => new Map<string, Stops>())
		const key = at.columns.join("\u0000")
		const known = seen.get(key)
		if (known !== undefined) {
			return known
		}
		const found = ((): Stops => {
			if (!blocked(at.node)) {
				const heading = new Set(at.node.heading.map((h) => h.name))
				return outerOf(at.node).length === 0 && at.columns.every((c) => heading.has(c))
					? restrictedByValues(at.node)
						? { kind: "restricted", any: at, restricted: at }
						: { kind: "any", any: at }
					: noStops
			}
			let reached: Stops = noStops
			for (const next of columnsWithin(at)) {
				reached = nextStops(reached, stops(next))
				if (reached.kind === "restricted") {
					break
				}
			}
			return reached
		})()
		seen.set(key, found)
		return found
	}
	const atom = (a: KeyAtom, joined: ReadonlySet<string>): KeyAtom | undefined => {
		switch (a.kind) {
			case "keys": {
				const inner = past(a.keys)
				return inner.kind === "keys" ? { ...a, keys: inner } : undefined
			}
			case "read": {
				const bindings = a.bindings.filter((b) => joined.has(b.slot))
				const found = stops({
					node: a.node,
					columns: [...bindings.map((b) => b.column), ...a.constants.map((c) => c.column)]
				})
				if (found.kind === "none") {
					return undefined
				}
				const to =
					found.kind === "restricted" && restrictedByValues(a.node) ? found.restricted : found.any
				const column = (k: number): FieldName => defined(to.columns[k], "a read's column, followed")
				return {
					...a,
					node: to.node,
					bindings: bindings.map((b, k) => ({ ...b, column: column(k) })),
					constants: a.constants.map((c, k) => ({ ...c, column: column(bindings.length + k) }))
				}
			}
			case "outer":
				return blocked(a.node) ? undefined : a
		}
	}
	const pastOf = new Map<Keys, ArmRestriction>()
	const past = (of: Keys): ArmRestriction => {
		const known = pastOf.get(of)
		if (known !== undefined) {
			return known
		}
		const sources = of.sources.flatMap((s): ReadonlyArray<ShareKeySource> => {
			const joined = joinedSlots(s)
			const seeds = s.seeds.flatMap((a) => {
				const read = atom(a, joined)
				return read === undefined ? [] : [read]
			})
			const steps = s.steps.flatMap((a) => {
				const read = atom(a, joined)
				return read?.kind === "read" ? [read] : []
			})
			const kept = { ...s, seeds, steps }
			return seeds.length === s.seeds.length && steps.length === s.steps.length && restricting(kept)
				? [kept]
				: []
		})
		const found: ArmRestriction =
			isNonEmpty(sources) && sources.length === of.sources.length
				? { kind: "keys", columns: of.columns, sources }
				: whole
		pastOf.set(of, found)
		return found
	}
	return past(keys)
}

/**
 * A key set over the columns `rename` maps to, each arm's (renamedArm): the columns a reader keeps of its input under
 * its own names.
 */
const renamed = (
	keys: KeyRestriction,
	rename: (column: FieldName) => FieldName | undefined
): KeyRestriction => eachArm(keys, (arm) => renamedArm(arm, rename))

/** One key set over the columns `rename` maps to, each kept column renamed; whole where it keeps none. */
const renamedArm = (
	keys: Keys,
	rename: (column: FieldName) => FieldName | undefined
): KeyRestriction => {
	const columns = keys.columns.flatMap((c) => {
		const to = rename(c)
		return to === undefined ? [] : [{ from: c, to }]
	})
	if (!isNonEmpty(columns)) {
		return whole
	}
	const [first, ...rest] = keys.sources
	const project = (s: ShareKeySource): ShareKeySource | undefined => {
		const picked = columns.flatMap((c) => {
			const k = s.keys.find((x) => x.column === c.from)
			return k === undefined ? [] : [{ column: c.to, slot: k.slot }]
		})
		return isNonEmpty(picked) && picked.length === columns.length
			? { ...s, keys: picked }
			: undefined
	}
	const sources = [first, ...rest].flatMap((s) => {
		const p = project(s)
		return p === undefined ? [] : [p]
	})
	const [head, ...tail] = sources
	return head === undefined || sources.length !== keys.sources.length
		? whole
		: { kind: "keys", columns: mapNonEmpty(columns, (c) => c.to), sources: [head, ...tail] }
}

/**
 * The keys a take's readers read it at, on its partition's columns alone (take/partition.ts): a group's rank reads only
 * its group's rows, so its input at those keys ranks as the whole input does; whole where they restrict none of them.
 */
const partitionKeys = (take: NodeOf<"Take">, keys: KeyRestriction): KeyRestriction =>
	renamed(keys, (column) => (inPartition(take, column) ? column : undefined))

/**
 * The key set a node is computed at by itself: a fold's on its grouping columns alone, a group being its input's rows
 * at one key, its aggregate known only once the group is whole; a call's none, its rows its function's at its
 * arguments, evaluated whole wherever it stands and held by the statement once (lower/conservative/call
 * evaluationQuery, StatementSharing carryEvaluation), so a copy at keys evaluates it again beside the one the statement
 * holds: metis's submit carried the texts of its response processing at their readers' keys, the call's 230 KB
 * evaluated a second time in a nested WITH beside the statement's own, and seventeen of its fields each at a key set
 * of its own; any other node's whole key set.
 */
export const computedAt = (node: RelNode, keys: KeyRestriction): KeyRestriction =>
	node.kind === "Call"
		? whole
		: node.kind === "Group"
			? renamed(keys, (column) => (node.keys.includes(column) ? column : undefined))
			: keys

/**
 * A key set narrowed by `fixings`, columns a filter keeps at values of the statement's: each fixed column a key at its
 * value in every source, beside the keys the filter's own readers read it at; those columns alone where they read it
 * whole.
 */
const fixedAt = (
	above: ArmRestriction,
	fixings: ReadonlyArray<{ readonly column: FieldName; readonly expr: ScalarExpr }>
): ArmRestriction => {
	const [first, ...rest] = fixings
	if (first === undefined) {
		return above
	}
	const slotOf = (column: string): string => `filter:${column}`
	const fixedKeys = mapNonEmpty([first, ...rest], (f) => ({
		column: f.column,
		slot: slotOf(f.column)
	}))
	const fixed = fixings.map((f) => ({ slot: slotOf(f.column), expr: f.expr }))
	if (above.kind === "whole") {
		return {
			kind: "keys",
			columns: mapNonEmpty(fixedKeys, (k) => k.column),
			sources: [{ seeds: [], steps: [], fixed, keys: fixedKeys }]
		}
	}
	const extra = fixedKeys.filter((k) => !above.columns.includes(k.column))
	const [head, ...tail] = above.sources
	const widen = (s: ShareKeySource): ShareKeySource => {
		const [k, ...ks] = s.keys
		return { ...s, fixed: [...s.fixed, ...fixed], keys: [k, ...ks, ...extra] }
	}
	const [c, ...cs] = above.columns
	return {
		kind: "keys",
		columns: [c, ...cs, ...extra.map((k) => k.column)],
		sources: [widen(head), ...tail.map(widen)]
	}
}

/**
 * The values an arm of a key set holds its node's columns at where it is one row of the statement's values alone: one
 * source that reads no relation, a filter's fixings (fixedAt) or a correlation's to parameters, each key at the value
 * that fixes its slot; none for any other, whose rows its atoms read.
 */
const valuesAlone = (
	keys: ArmRestriction
): ReadonlyArray<{ readonly column: FieldName; readonly expr: ScalarExpr }> | undefined => {
	const [source, ...more] = keys.kind === "keys" ? keys.sources : []
	return source === undefined || more.length > 0 || atomsOf(source).length > 0
		? undefined
		: source.keys.map((k) => ({
				column: k.column,
				expr: defined(
					source.fixed.find((f) => f.slot === k.slot),
					"a key of a source that reads no relation, at a value that fixes it"
				).expr
			}))
}

/**
 * The union of reads' key sets, each read's arms (armsIn): one key set over the columns every arm restricts
 * (narrowedTo); else an arm of each set of columns (armsOf); whole where any read is, or none is given.
 */
const unionOf = (reads: ReadonlyArray<KeyRestriction>): KeyRestriction => {
	const keyed = reads.flatMap(armsIn)
	if (!isNonEmpty(keyed) || reads.some((r) => r.kind === "whole")) {
		return whole
	}
	const [first, ...rest] = keyed
	const common = first.columns.filter((c) => rest.every((r) => r.columns.includes(c)))
	return isNonEmpty(common) ? narrowedTo(common, keyed) : armsOf(keyed)
}

/** Key sets held as one over `columns`, which each restricts: their every source, its keys narrowed to them. */
const narrowedTo = (
	columns: NonEmptyReadonlyArray<FieldName>,
	keyed: NonEmptyReadonlyArray<Keys>
): Keys => ({
	kind: "keys",
	columns,
	sources: flatMapNonEmpty(keyed, (r) =>
		mapNonEmpty(r.sources, (s): ShareKeySource => ({
			...s,
			keys: mapNonEmpty(columns, (c) =>
				defined(
					s.keys.find((k) => k.column === c),
					"a key every read restricts, in each source of its"
				)
			)
		}))
	)
})

/**
 * Key sets no column of which each restricts, as arms: those over one set of columns held as one (narrowedTo), an arm
 * of each set, two at least, as one set would be a column every one restricts.
 */
const armsOf = (keyed: NonEmptyReadonlyArray<Keys>): KeyRestriction => {
	const groups = Map.groupBy(keyed, (k) => k.columns.toSorted().join("\u0000")).values()
	const [a, b, ...more] = [...groups].map(([head, ...tail]) => {
		const first = defined(head, "a key set over its group's columns")
		return narrowedTo(first.columns, [first, ...tail])
	})
	return {
		kind: "arms",
		arms: [
			defined(a, "an arm of key sets"),
			defined(b, "two sets of columns, as no column is common"),
			...more
		]
	}
}

/**
 * Whether a node held at its keys is read at them inside (StatementSharing #atKeys): a union, each arm at the keys, or a
 * fold, below its aggregate, where a restriction placed over either reaches no arm and no group; a join's restriction
 * stands over it, its EXISTS a semi-join PostgreSQL plans with the join's sources.
 */
export const readAtKeys = (node: RelNode): node is NodeOf<"Union"> | NodeOf<"Group"> =>
	node.kind === "Union" || node.kind === "Group"

/** Each node's reads by the nodes under it, itself among them, one per edge (ir/rel.ts edgesOf): a DAG is immutable. */
const readsUnder = new WeakMap<RelNode, ReadonlyMap<RelNode, number>>()

/** How many times `root` and the nodes under it read each node (`readsUnder`). */
const readsWithin = (root: RelNode): ReadonlyMap<RelNode, number> => {
	const known = readsUnder.get(root)
	if (known !== undefined) {
		return known
	}
	const out = new Map<RelNode, number>()
	for (const node of postorder([root], inputsOf)) {
		for (const input of edgesOf(node)) {
			out.set(input, (out.get(input) ?? 0) + 1)
		}
	}
	readsUnder.set(root, out)
	return out
}

/**
 * One node a restriction reaches (restrictionWalk): lowered where its `readers` read it, never as a CTE or a carrier of
 * its, its rows read at `reached`, the part of its reads' restrictions every one of them holds (commonRestriction), and
 * kept at `equalities` where they stand on it, none where it only passes them on to nodes under it.
 */
export interface RestrictionReach<V> {
	readonly node: RelNode
	readonly readers: NonEmptyReadonlyArray<RelNode>
	readonly reached: ReadonlyArray<{ readonly column: FieldName; readonly value: V }>
	readonly equalities: ReadonlyArray<{ readonly column: FieldName; readonly value: V }>
}

/**
 * Which nodes under a root its restriction reaches (restrictionWalk): `once`, a node the root's subtree reads once alone,
 * the reach of a root the statement computes at its key set (KeyedLowering atKeys), whose every other node its reads key
 * (KeyAnalysis), computed once at their keys; `held`, a node every read of which under the root arrives at one
 * restriction, the reach of a row site's root, read per row of its driver, under which no read keys a node.
 */
export type WalkReach = "once" | "held"

/**
 * The nodes under `root` a restriction of its rows reaches (the one walk of a restriction into a node, the lowering's
 * and the key analysis's, share/keys.ts KeyAnalysis rowRead), each lowered where it is read, at the values: the root's
 * rows at `restriction`, each column by the name it has there, carried through a projection of columns, a filter, both
 * sides of an existence test (its right side at each pair whose left column the restriction holds: a left row at the
 * value tests the right side's rows at it alone; none where the test reads a right side that holds a set as it stands,
 * cte-policy rightAtRow), of an intersection and of a difference, a step, an attachment to the
 * parent whose rows it delivers and to its child at each column its correlation names the restriction holds (a child
 * row is read only at its parent row's values: qti-pie's ItemSessionControl, which metis's resume reads at each item
 * session's key for its control and again under it for the attempts it leaves, was reached by neither read and derived
 * whole for every learner), and a region to every source each occurrence binds the column's variable or one its
 * equalities join to, each keeping the rows at those values alone of what it reads; and a union's arms, a fold's input
 * at its grouping keys and a take's input at its partition (take/partition.ts), never at a column it orders by.
 * Where PostgreSQL moves no restriction, it stands on the node itself: a step's input, inside its fence (step/index.ts
 * fencedRead, a subquery with an OFFSET), a take's input, below its ORDER BY and LIMIT, which PostgreSQL moves no
 * restriction of the take's rows past (metis's results page read each session's latest credit as a take over the credit
 * of every attempt of the database), and a union or a fold a region reads, each arm
 * at the values or the keys below its aggregate (lower/shapes/union keyedUnion, lower/shapes/aggregate keyedGroup, a
 * total fold's keys at its outer values alone, as its attachment correlates it),
 * which a restriction over either would reach no arm and no group of; every other node on the way passes the values
 * on, PostgreSQL moving a restriction of a derived table into it. A root that is a union or a fold restricts its arms or
 * its groups itself (KeyedLowering atKeys). Under a row site's root (`reach` held) a node is reached where every read
 * of it under the root (`readsWithin`) is a read the restriction reached, at the part of their restrictions they all
 * hold (commonRestriction), so each read keeps the rows of that part and its own other columns where it stands,
 * wherever else the statement reads it whole or as a CTE: a node read
 * twice under the root at the key, as edullm's credit reads the attempt's numeric value in force for its score and its
 * maximum, is derived once at the key and read at both (keyed.ts pushedInto, context.ts Holding), where reaching only a
 * node read once left it the statement's CTE, derived whole. Under a root the statement computes at its key set (`reach`
 * once) a node is reached only where the root's subtree reads it once: one read at several reads is its own CTE, keyed
 * at the root's keys through its readers (KeyAnalysis), printed once, where lowered at each read edullm's takenSessions
 * printed its session control twice in each of four such roots and planned nine times as long. The nodes are visited
 * readers first (the reverse of a postorder), so a node's reads have all arrived when it is visited. metis's hold gate
 * read the read-aloud stamps of the due assignments, a union of three rules each a navigation's chain of steps, its
 * first step every assignment, which per due key read all 97,379 assignments again; edullm's latest decision read the
 * latest attempt of each session of its stage, a fold every item session's attachment read beside it, derived whole
 * for the database.
 *
 * A node the statement already evaluates whole at rows its own values bound (`evaluated`, LowerContext
 * readsEvaluation) is the walk's leaf: reached, it keeps the restriction on its own rows, read from that evaluation and
 * filtered at the values (LowerContext keptAt), and passes nothing to the nodes under it, which its evaluation has
 * derived once already. Where the walk passed the values on, every reader at a row derived the evaluation's sub-query
 * again at the row: qti-pie's presence sign derived its readings twice and its open visit three times in one statement,
 * 44 index scans for about 15 keyed facts. The key analysis walks with none (`noEvaluations`): it plans the reads and
 * the indexes of a lowering that passes the values into every node, a superset of the reads one that stops at an
 * evaluation makes.
 */
export const restrictionWalk = <V>(
	root: RelNode,
	restriction: ReadonlyArray<{ readonly column: FieldName; readonly value: V }>,
	reach: WalkReach,
	evaluated: (node: RelNode) => boolean
): ReadonlyArray<RestrictionReach<V>> => {
	type Equalities = ReadonlyArray<{ readonly column: FieldName; readonly value: V }>
	const reads = readsWithin(root)
	/** Each node's reads the restriction reached so far: the reader, the restriction, and whether a step's input. */
	const arrived = new Map<
		RelNode,
		Array<{ readonly reader: RelNode; readonly equalities: Equalities; readonly fenced: boolean }>
	>()
	/**
	 * `node` read by `reader` at `equalities`; a fold at those of its grouping keys alone, a value of an aggregate no
	 * restriction below its grouping reaches (lower/shapes/aggregate keyedGroup), which the reader that holds it keeps
	 * where the fold delivers it: a region's held condition, a union's arm, the root.
	 */
	const deliver = (
		reader: RelNode,
		node: RelNode,
		equalities: Equalities,
		fenced: boolean
	): void => {
		arrived
			.getOrInsertComputed(node, () => [])
			.push({
				reader,
				equalities:
					node.kind === "Group"
						? equalities.filter((e) => node.keys.includes(e.column))
						: equalities,
				fenced
			})
	}
	/** `at`'s inputs, each read at what `at` read at `equalities` keeps of it. */
	const into = (at: RelNode, equalities: Equalities): void => {
		switch (at.kind) {
			case "ProjectSet": {
				const input = at.input
				deliver(
					at,
					input,
					equalities.flatMap((e) => {
						const x = at.out.find((o) => o.name === e.column)?.expr
						return x?.kind === "column" && x.column.node === input.id
							? [{ column: x.column.name, value: e.value }]
							: []
					}),
					false
				)
				return
			}
			case "Filter":
				deliver(at, at.input, equalities, false)
				return
			case "SemiJoin":
			case "AntiJoin":
			case "MarkJoin":
				deliver(
					at,
					at.left,
					equalities.filter((e) => at.left.heading.some((c) => c.name === e.column)),
					false
				)
				if (rightAtRow(at)) {
					deliver(
						at,
						at.right,
						equalities.flatMap((e) =>
							pairsOf(at.on, at.left.id, at.right.id).flatMap((p) =>
								p.left === e.column ? [{ column: p.right, value: e.value }] : []
							)
						),
						false
					)
				}
				return
			case "Intersect":
			case "Difference":
				deliver(at, at.left, equalities, false)
				deliver(at, at.right, equalities, false)
				return
			case "Step":
				deliver(at, at.input, equalities, true)
				return
			case "Attach":
				deliver(at, at.parent, equalities, false)
				deliver(
					at,
					at.child,
					equalities.flatMap((e) =>
						at.correlation.flatMap((c) =>
							c.parent === e.column ? [{ column: c.child, value: e.value }] : []
						)
					),
					false
				)
				return
			case "MatchRegion": {
				const classOf = regionVarClasses(at)
				for (const o of at.occurrences) {
					const source = o.source
					if (source.kind === "Base") {
						continue
					}
					deliver(
						at,
						source,
						equalities.flatMap((e) => {
							const v = at.vars.find((x) => x.name === e.column)
							return v === undefined
								? []
								: o.bindings.flatMap((b) =>
										classOf(b.var) === classOf(v) ? [{ column: b.column, value: e.value }] : []
									)
						}),
						false
					)
				}
				return
			}
			case "Union":
				for (const arm of unionArms(at.groups)) {
					deliver(at, arm, equalities, false)
				}
				return
			case "Group":
				deliver(
					at,
					at.input,
					equalities.filter((e) => at.keys.includes(e.column)),
					false
				)
				return
			case "Take":
				deliver(
					at,
					at.input,
					equalities.filter((e) => inPartition(at, e.column)),
					true
				)
				return
			case "ApproximateNearest":
			case "Base":
			case "Call":
			case "Closed":
			case "Context":
			case "Delta":
			case "Forbid":
			case "InputSet":
			case "OrderedResult":
			case "OrderedSetAggregate":
			case "Produce":
			case "Recursive":
			case "SelfRef":
			case "Window":
				return
		}
	}
	into(root, restriction)
	const out: Array<RestrictionReach<V>> = []
	for (const node of postorder([root], inputsOf).toReversed()) {
		const at = arrived.get(node) ?? []
		const [first, ...rest] = at
		if (
			node === root ||
			first === undefined ||
			at.length !== reads.get(node) ||
			(reach === "once" && at.length !== 1)
		) {
			continue
		}
		const common = commonRestriction(
			first.equalities,
			rest.map((a) => a.equalities)
		)
		if (common.length === 0) {
			continue
		}
		const fenced = at.some((a) => a.fenced)
		const leaf = evaluated(node)
		out.push({
			node,
			readers: [first.reader, ...rest.map((a) => a.reader)],
			reached: common,
			equalities: leaf || fenced || restrictsInside(node) ? common : []
		})
		if (!leaf) {
			into(node, common)
		}
	}
	return out
}

/** No node evaluated once: the walk passes the values into every node it reaches (restrictionWalk `evaluated`). */
export const noEvaluations = (_node: RelNode): boolean => false

/**
 * The nodes of `reaches`, a restriction's reach under `root` (restrictionWalk), the root's query holds once (keyed.ts
 * pushedInto, context.ts heldEnv): each it reads at several reads, its CTE in the root's query's WITH, derived there at
 * the restriction that reaches it (RestrictionReach `reached`) and read at every read, where lowered at each read it was
 * printed and planned once for each; a read inside an attachment's child under the root is its attachment's own
 * (context.ts queryInputs), so a node the root's query reads once beside it is lowered in place, never a CTE of one read,
 * a tuplestore per row bought for nothing. A node that reads a row of the root or of a node under it is lowered at each
 * read, that row in scope there alone.
 */
export const heldOnce = <V>(
	root: RelNode,
	reaches: ReadonlyArray<RestrictionReach<V>>
): ReadonlyArray<RestrictionReach<V>> => {
	/** The root and the nodes under it: a CTE in the root's query reads no row of theirs, none in scope there. */
	const within = new Set(postorder([root], inputsOf).map((n) => n.id))
	/** The nodes the root's query lowers (context.ts queryInputs). */
	const lowered = new Set(postorder([root], queryInputs))
	return reaches.filter(
		(r) =>
			r.readers.filter((reader) => lowered.has(reader)).length > 1 &&
			outerOf(r.node).every((c) => !within.has(c.node))
	)
}

/**
 * The part of a node's reads' restrictions every one of them holds (restrictionWalk): each column `first` holds at a
 * value every other read holds it at too. The node read there holds every row each read needs, a key set relaxed to its
 * reads' common columns (KeyAnalysis's soundness: K ⊇ π(keys) of what the reads need), and each read keeps its own
 * other columns where it stands, a join or a filter over the node's rows: so a node read at restrictions that differ is
 * derived once per row of its driver at the part they share, where reached at none it stayed the statement's CTE,
 * derived whole for every row of the store and scanned once for each row of the driver (edullm's session control,
 * read three times in controlOf at a session's stage and at the session; metis's review reads its session control and
 * pending external scorings so). None where the reads share no column at one value.
 */
const commonRestriction = <V>(
	first: ReadonlyArray<{ readonly column: FieldName; readonly value: V }>,
	rest: ReadonlyArray<ReadonlyArray<{ readonly column: FieldName; readonly value: V }>>
): ReadonlyArray<{ readonly column: FieldName; readonly value: V }> =>
	first.filter((e) =>
		rest.every((r) => r.some((x) => x.column === e.column && x.value === e.value))
	)

/**
 * Which per-row reads rowReading lists: `tests` every one, an existence test's right side read once per left row
 * (cte-policy perLeftRow) among them, the fact the CTE policy reads (rowReaders: a node every read of which is per row
 * is shared by no CTE, cte-policy rule 3a); `no tests` every one but those, the key analysis's, since a node an
 * existence test reads that the statement does compute once is read from that computation, per row or not, so the
 * test's keys stay in its key set (test/unit/write/sequential-share-keys, reader-keys).
 */
type RowTests = "tests" | "no tests"

/**
 * The reads of `nodes` made per row of a driver, each node with the readers that read it so: an attachment's read of
 * its child, once per parent key (cte-policy attachmentRead `perKey`), a driven semi-join's read of its left side once
 * per right-side key (cte-policy semiJoinDriven), an existence test's read of its right side once per left row at the
 * values its pairs give it (cte-policy perLeftRow: a NOT EXISTS over a node the statement keyed at every row's keys
 * scanned that key set's CTE whole for each row, qti-pie's filterOwnerCreatedAtAsc reading the owner's whole key set of
 * LiveOwner per row of its ordered driver), a correlated region's read of a source at the values its correlation
 * fixes for each outer row (cte-policy correlatedSites), and the row sites of the chain of a region evaluated per outer
 * row (cte-policy evaluatedPerRow), each read per row of the steps before it, a page's read of its rows once per window
 * row at its driver's key (PagedRead, lower/shapes/page/driver.ts), every read the restriction reaches under any of them
 * (restrictionWalk), and every row site those reads hold beneath them (share/sites.ts), walked in turn: a region's
 * chain's row sites, each read per row of the steps before it (chainSites). Each is lowered there at the row's values, never as a CTE. They read no key
 * set: a node's key set is its other reads' (KeyAnalysis keysOf), so a node an attachment's child reads beside the head
 * it attaches to is computed at the head's keys alone, where reading it at the parents' rows, the head's own rows of
 * it, closed a cycle no order computes first (keyedOrder) and computed it whole.
 *
 * Beside them, each region those reads hold at a restriction, with the columns of each restriction it is held at
 * (`restricted`): the region its lowering chains at those columns (lower/shapes/region regionSelect, share/sites.ts
 * chainSteps), whose steps physical/access extract.ts requests the paths of. And each node a row site's root holds once
 * (`held`, heldOnce), with the columns of each restriction it is derived at there (RestrictionReach `reached`): its one
 * CTE in the root's query's WITH, which every read of it under the root reads where it stands, so a chain step over it
 * seeks nothing of it at the step's own columns (physical/access extract.ts `chained`).
 */
interface RowReading {
	readonly readers: ReadonlyMap<RelNode, ReadonlySet<RelNode>>
	readonly restricted: ReadonlyMap<NodeOf<"MatchRegion">, ReadonlyArray<ReadonlyArray<FieldName>>>
	readonly held: ReadonlyMap<RelNode, ReadonlyArray<ReadonlyArray<FieldName>>>
}

const rowReading = (
	nodes: Iterable<RelNode>,
	paged: ReadonlyArray<PagedRead>,
	tests: RowTests
): RowReading => {
	const statement = [...nodes]
	/** How many of the statement's nodes read each node (`inputsOf`), each read of one reader counted. */
	const readCounts = new Map<RelNode, number>()
	for (const node of statement) {
		for (const input of inputsOf(node)) {
			readCounts.set(input, (readCounts.get(input) ?? 0) + 1)
		}
	}
	const readers = (node: RelNode): number => readCounts.get(node) ?? 0
	const out = new Map<RelNode, Set<RelNode>>()
	const restricted = new Map<NodeOf<"MatchRegion">, Array<ReadonlyArray<FieldName>>>()
	const heldAt = new Map<RelNode, Array<ReadonlyArray<FieldName>>>()
	const add = (reader: RelNode, node: RelNode): void => {
		out.getOrInsertComputed(node, () => new Set()).add(reader)
	}
	/** The reads `restriction` reaches under `root`, read per row of its driver, and the row sites they hold. */
	const walk = (
		root: RelNode,
		restriction: ReadonlyArray<{ readonly column: FieldName; readonly value: unknown }>
	): void => {
		const reaches = restrictionWalk(root, restriction, "held", noEvaluations)
		const steps = [{ node: root, equalities: restriction }, ...reaches]
		/** The nodes under the row sites found below, each read at its site's columns alone. */
		const beneath = new Set<RelNode>()
		/**
		 * The row sites of the regions among them, each region's chain's (chainSites), each walked at the columns the
		 * steps before it bind: every node under a site is read there, per row of those steps, the restriction reaching it
		 * through the region standing nowhere the lowering reads it (lower/shapes/region siteReads), so a region under one,
		 * the members of qti-pie's member controls read at the member's place, is held at the site's columns alone and
		 * never at the region's weaker ones, a chain no statement prints, whose index no plan reads.
		 */
		const sites: Array<{ readonly region: NodeOf<"MatchRegion">; readonly site: ChainSite }> = []
		for (const at of steps) {
			const node = at.node
			if (beneath.has(node) || node.kind !== "MatchRegion") {
				continue
			}
			const columns = at.equalities.map((e) => e.column)
			if (columns.length > 0) {
				restricted.getOrInsertComputed(node, () => []).push(columns)
			}
			const chain = regionChain(node, columns, correlatedSites(node))
			for (const site of chain === undefined ? [] : chainSites(node, chain, columns)) {
				sites.push({ region: node, site })
				for (const under of postorder([site.occurrence.source], inputsOf)) {
					beneath.add(under)
				}
			}
		}
		for (const r of reaches) {
			if (beneath.has(r.node)) {
				continue
			}
			for (const reader of r.readers) {
				add(reader, r.node)
			}
		}
		for (const r of heldOnce(root, reaches)) {
			if (!beneath.has(r.node)) {
				heldAt.getOrInsertComputed(r.node, () => []).push(r.reached.map((e) => e.column))
			}
		}
		for (const { region, site } of sites) {
			walkSite(region, site)
		}
	}
	/** A row site of `region`'s chain read per row of the steps before it, every node under it walked at its columns. */
	const walkSite = (region: NodeOf<"MatchRegion">, site: ChainSite): void => {
		add(region, site.occurrence.source)
		walk(site.occurrence.source, [
			...site.held.map((h) => ({ column: h.column, value: h })),
			...site.columns.map((c) => ({ column: c.column, value: c }))
		])
	}
	for (const page of paged) {
		add(page.reader, page.rows)
		walk(
			page.rows,
			page.key.map((column) => ({ column, value: column }))
		)
	}
	for (const node of statement) {
		const driven = node.kind === "SemiJoin" ? semiJoinDriven(node) : undefined
		if (node.kind === "SemiJoin" && driven !== undefined) {
			add(node, node.left)
			walk(
				node.left,
				driven.map((p) => ({ column: p.left, value: p.right }))
			)
			continue
		}
		const tested = perLeftRow(node)
		if (tested !== undefined && tests === "tests") {
			add(node, tested.right)
			walk(
				tested.right,
				tested.pairs.map((p) => ({ column: p.right, value: p.left }))
			)
			continue
		}
		if (node.kind === "MatchRegion") {
			const correlated = correlatedSites(node)
			for (const site of correlated) {
				add(node, site.source)
				walk(
					site.source,
					site.restriction.map((x) => ({ column: x.column, value: x.expr }))
				)
			}
			const chain = regionChain(node, [], correlated)
			const sites = chain === undefined ? [] : chainSites(node, chain, [])
			const atRows = sitesAtRows(node, false)
			const once = chain !== undefined && oneRowBefore(chain, sites)
			for (const site of sites) {
				if (atRows || (once && readers(site.occurrence.source) === 1)) {
					walkSite(node, site)
				}
			}
			continue
		}
		if (node.kind !== "Attach" || attachmentRead(node).kind !== "perKey") {
			continue
		}
		add(node, node.child)
		walk(
			node.child,
			node.correlation.map((c) => ({ column: c.child, value: c.parent }))
		)
	}
	return { readers: out, restricted, held: heldAt }
}

/**
 * Whether every read of a node of `nodes` is made per row of a driver at the row's values (rowReading `tests`, pages'
 * aside): an existence test's right side read once per left row (perLeftRow), a region's correlated site, a chain's row
 * site, an attachment's child per parent key, a driven semi-join's left side per right-side key, and every read a
 * restriction of one reaches; `references` each node's reads, one an input position naming it (a root's counted too).
 * Such a node is lowered at each row's values in place, an index seek at the row's key, so the one decision of how it is
 * read: the CTE policy shares it by no CTE (cte-policy rule 3a) and the key analysis restricts it by no key set
 * (keyPlan `inPlace`), the row's key its restriction. Computed once instead, or keyed at the set of every row's key in
 * place, each row would scan that set, no index reaching it: d rows read d times each (95cd1e42 on qti-pie's Timeback
 * filterMetadataCountOf, its allFails union joined to the driver's key set inside each key's test).
 */
export const readPerRow = (
	nodes: Iterable<RelNode>,
	references: (node: RelNode) => number
): ((node: RelNode) => boolean) => {
	const statement = [...nodes]
	const readers = rowReading(statement, noPagedReads, "tests").readers
	const perRowReads = new Map<RelNode, number>()
	for (const reader of statement) {
		for (const input of inputsOf(reader)) {
			if (readers.get(input)?.has(reader) === true) {
				perRowReads.set(input, (perRowReads.get(input) ?? 0) + 1)
			}
		}
	}
	return (node) => {
		const reads = perRowReads.get(node) ?? 0
		return reads > 0 && reads === references(node)
	}
}

/**
 * Which of `candidates`, each a sub-query computed once (its copies), are computed at their key sets, and the height
 * each is computed at: each with a key set, lowest first, at its keys unless the nodes its key set reads (keys.ts
 * keySetReads) or a node below one hold a copy of a candidate whose computation reaches it in turn, which no order computes
 * first; a candidate's computation reads every candidate below its copies, and one at its keys every candidate its key
 * set's reads hold too, so it stands past each of them.
 */
export const keyedOrder = (
	inputs: (node: RelNode) => ReadonlyArray<RelNode>,
	candidates: ReadonlyArray<{
		readonly copies: ReadonlyArray<RelNode>
		readonly keys: KeyRestriction
		readonly height: number
	}>
): ReadonlyArray<{ readonly keys: KeyRestriction; readonly height: number }> => {
	const owner = new Map<RelNode, number>()
	for (const [i, c] of candidates.entries()) {
		for (const copy of c.copies) {
			owner.set(copy, i)
		}
	}
	const none: ReadonlySet<number> = new Set()
	/** The candidates a node or a node below it holds a copy of. */
	const under = new Fold<RelNode, ReadonlySet<number>>(function* (node) {
		const own = owner.get(node)
		let met: ReadonlySet<number> = own === undefined ? none : new Set([own])
		for (const input of inputsOf(node)) {
			const below: ReadonlySet<number> = yield input
			met = below.isSubsetOf(met) ? met : met.union(below)
		}
		return met
	})
	/** The candidates whose copies `from` or a node below them hold. */
	const held = (from: ReadonlyArray<RelNode>): Set<number> =>
		new Set(from.flatMap((node) => [...under.of(node)]))
	const below = candidates.map((c, i) => {
		const met = held(c.copies.flatMap((copy) => inputs(copy)))
		met.delete(i)
		return met
	})
	const throughKeys = candidates.map((c) => held(keySetReads(c.keys)))
	const keyed = new Map<number, Keyed>()
	const edges = (i: number): ReadonlyArray<number> => [
		...defined(below[i], "a candidate's reads"),
		...(keyed.has(i) ? defined(throughKeys[i], "a candidate's key set's reads") : [])
	]
	/** Whether a candidate's computation reaches `to` from `from`. */
	const reaches = (from: Iterable<number>, to: number): boolean => {
		const seen = new Set<number>()
		const queue = [...from]
		for (const at of queue) {
			if (at === to) {
				return true
			}
			if (!seen.has(at)) {
				seen.add(at)
				for (const next of edges(at)) {
					queue.push(next)
				}
			}
		}
		return false
	}
	const lowestFirst = [...candidates.keys()].toSorted(
		(a, b) =>
			defined(candidates[a], "a candidate").height - defined(candidates[b], "a candidate").height ||
			a - b
	)
	for (const i of lowestFirst) {
		const c = defined(candidates[i], "a candidate")
		if (
			c.keys.kind !== "whole" &&
			!reaches(defined(throughKeys[i], "a candidate's key set's reads"), i)
		) {
			keyed.set(i, c.keys)
		}
	}
	const heights = new Map<number, number>()
	const heightOf = (i: number): number => {
		const known = heights.get(i)
		if (known !== undefined) {
			return known
		}
		const h = edges(i).reduce(
			(most, j) => Math.max(most, heightOf(j) + 1),
			defined(candidates[i], "a candidate").height
		)
		heights.set(i, h)
		return h
	}
	return candidates.map((_, i) => ({ keys: keyed.get(i) ?? whole, height: heightOf(i) }))
}

/**
 * The unions and folds that drive a semi-join (cte-policy semiJoinDriven), through the projections, filters and
 * regions of one occurrence that read them as they stand (cte-policy renamedSource): the semi-join reads its left side
 * at their rows' values, so each is read where it stands, once; computed at the key set of its readers' values it would
 * be computed at its left side's values, every row of the left side read first.
 */
const drivers = (nodes: ReadonlyArray<RelNode>): ReadonlySet<RelNode> => {
	const driving = new Set<RelNode>()
	const under = (n: RelNode): void => {
		switch (n.kind) {
			case "Union":
			case "Group":
				driving.add(n)
				return
			case "ProjectSet":
			case "Filter":
				under(n.input)
				return
			case "MatchRegion": {
				const one = renamedSource(n)
				if (one !== undefined) {
					under(one.occurrence.source)
				}
				return
			}
			default:
				return
		}
	}
	for (const node of nodes) {
		if (node.kind === "SemiJoin" && semiJoinDriven(node) !== undefined) {
			under(node.right)
		}
	}
	return driving
}

/**
 * The key sets a statement computes its nodes at (KeyAnalysis over the statement's own `nodes`, each of `roots` at the
 * key set it is given): each sub-query it computes once (`once`, its copies, a CTE or a part) at its copies' key set,
 * and each union or fold it lowers in place, uncorrelated, at its own, where its reads key it at a column the
 * statement's values leave free (beyondValues) and no cycle closes (keyedOrder); every other node whole. A fold is
 * computed at its grouping keys alone (computedAt). A sub-query every read of which reads it at values of the
 * statement's alone (readsAtValues) is read inline at each (`atValues`), where some read is per outer row, or no key
 * set over one set of columns holds its reads: their arms, reads at different columns, would each be computed apart
 * in the CTE as inline each read computes its own.
 */
export const keyPlan = (statement: {
	readonly nodes: ReadonlyArray<RelNode>
	readonly roots: ReadonlyMap<RelNode, KeyRestriction>
	readonly once: ReadonlyArray<ReadonlyArray<RelNode>>
	readonly fixed: FixedOf
	/** Each page's rows its windows read per window row (rowReads). */
	readonly paged: ReadonlyArray<PagedRead>
	readonly inputs: (node: RelNode) => ReadonlyArray<RelNode>
	readonly height: (node: RelNode) => number
}): {
	readonly once: ReadonlyArray<KeyRestriction>
	readonly atValues: ReadonlyArray<boolean>
	readonly inPlace: ReadonlyMap<RelNode, Keyed>
} => {
	const computedOnce = new Set(statement.once.flat())
	const analysis = new KeyAnalysis(
		statement.nodes,
		statement.roots,
		statement.once,
		statement.fixed,
		new Lookups((node) => computedOnce.has(node)),
		statement.paged
	)
	/**
	 * Whether a union's arm or a fold's input is a node the statement computes once, through projections, filters,
	 * steps and regions that read one source as it stands (cte-policy renamedSource):
	 * read at keys, each key would scan those computed rows whole, which no index reads, where they are restricted at
	 * their own key set already and the node over them computed once is too (a fold of 52 keys over 1,800 computed rows
	 * scanned them 52 times).
	 */
	const overComputed = (node: RelNode): boolean => {
		const computed = (n: RelNode): boolean => {
			if (computedOnce.has(n)) {
				return true
			}
			switch (n.kind) {
				case "ProjectSet":
				case "Filter":
				case "Step":
					return computed(n.input)
				case "MatchRegion": {
					const one = renamedSource(n)
					return one !== undefined && computed(one.occurrence.source)
				}
				case "ApproximateNearest":
				case "Attach":
				case "Base":
				case "Call":
				case "Closed":
				case "Context":
				case "Delta":
				case "Difference":
				case "Forbid":
				case "Group":
				case "InputSet":
				case "Intersect":
				case "OrderedResult":
				case "OrderedSetAggregate":
				case "Produce":
				case "Recursive":
				case "SelfRef":
				case "SemiJoin":
				case "AntiJoin":
				case "MarkJoin":
				case "Take":
				case "Union":
				case "Window":
					return false
			}
		}
		return node.kind === "Group"
			? computed(node.input)
			: node.kind === "Union" && unionArms(node.groups).some(computed)
	}
	const reads = new Map<RelNode, number>()
	for (const node of [...statement.roots.keys(), ...statement.nodes.flatMap(inputsOf)]) {
		reads.set(node, (reads.get(node) ?? 0) + 1)
	}
	const atRows = readPerRow(statement.nodes, (node) => reads.get(node) ?? 0)
	const driving = drivers(statement.nodes)
	const inPlace = statement.nodes.filter(
		(node) =>
			!computedOnce.has(node) &&
			!statement.roots.has(node) &&
			!atRows(node) &&
			!driving.has(node) &&
			(node.kind === "Union" || node.kind === "Group") &&
			outerOf(node).length === 0
	)
	const candidates = [
		...statement.once.map((copies) => {
			const [first] = copies
			return {
				copies,
				keys:
					first === undefined || overComputed(first)
						? whole
						: beyondValues(copies, computedAt(first, analysis.keysOfAll(copies)), statement.fixed),
				height: copies.reduce((h, c) => Math.max(h, statement.height(c)), 0)
			}
		}),
		...inPlace.map((node) => ({
			copies: [node],
			keys: overComputed(node)
				? whole
				: beyondValues([node], computedAt(node, analysis.keysOf(node)), statement.fixed),
			height: statement.height(node)
		}))
	]
	const order = keyedOrder(statement.inputs, candidates)
	return {
		once: statement.once.map((_, i) => defined(order[i], "a sub-query's order").keys),
		atValues: statement.once.map((copies, i) => {
			const at = copies.length > 0 ? analysis.readsAtValues(copies) : undefined
			return (
				at === "rows" ||
				(at === "values" && defined(order[i], "a sub-query's order").keys.kind !== "keys")
			)
		}),
		inPlace: new Map(
			inPlace.flatMap((node, i) => {
				const at = defined(order[statement.once.length + i], "a node's order").keys
				return at.kind === "whole" ? [] : [[node, at] as const]
			})
		)
	}
}
