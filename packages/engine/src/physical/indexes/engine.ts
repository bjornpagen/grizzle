import { appendAll } from "@bjornpagen/grizzle-text/base/array"
import { defect, defined, invariant } from "@bjornpagen/grizzle-text/base/invariant"
import {
	extendNonEmpty,
	isNonEmpty,
	lastNonEmpty,
	mapNonEmpty,
	type NonEmptyReadonlyArray,
	sortNonEmpty
} from "@bjornpagen/grizzle-text/base/nonempty"
import * as Result from "@bjornpagen/grizzle-text/base/result"
import type { CheckedSchema } from "#compiler/analysis/schema.ts"
import { canonicalTextOf, catchRefusal } from "#compiler/core/canonical.ts"
import type { LookupFault } from "#compiler/core/causes.ts"
import { CompileError, type RequestSubject } from "#compiler/core/errors.ts"
import {
	type EntryRole,
	identifierOf,
	identity,
	type IndexMethod
} from "#compiler/core/identity.ts"
import type { ConstraintName, Identifier, IndexName, LawId } from "#compiler/core/ids.ts"
import { SourceLoc } from "#compiler/core/loc.ts"
import { defaultOpclass, vectorCosineOpclass } from "#compiler/core/opclass.ts"
import {
	type Comparator,
	combineAll,
	compareBooleans,
	compareNumbers,
	compareStrings,
	flip,
	listOrder,
	mapInput,
	opposite
} from "#compiler/core/order.ts"
import { fewestLeads, fewestSharingGroups } from "#compiler/ir/chains.ts"
import { isByteaDesc } from "#compiler/ir/desc.ts"
import { type LawIndexRequest, reverseColumns } from "#compiler/ir/law.ts"
import {
	baseTypeRef,
	fieldColumnType,
	lawColumnType,
	type PhysicalNames
} from "#compiler/ir/physical.ts"
import {
	type AskedIndexRequest,
	askerText,
	type IndexAsker,
	type IndexRequest,
	type PhysicalReason
} from "#compiler/ir/products.ts"
import { baseOf, fewValued, type ScalarType, rangeOf } from "#compiler/ir/scalar.ts"
import type { BuiltTarget, InstallBuilder, TargetField } from "#compiler/physical/ddl/context.ts"
import { revokedFromPublic } from "#compiler/physical/ddl/definer.ts"
import type { KeyIndex } from "#compiler/physical/ddl/tables.ts"
import {
	type Block,
	type Columns,
	type Covered,
	type Holds,
	type IndexSet,
	type IndexedTable,
	type InstalledIndex,
	type KeyedIndex,
	type Directed,
	type Keys,
	type IndexPlacement,
	type Standing,
	type Stated,
	coveredOf,
	fail,
	fittingKeys,
	hostIn,
	indexColumnOf,
	indexHosts,
	indexOrder,
	installedRequest,
	keyDatum,
	keyIdentity,
	keyOrder,
	leavingOut,
	methodOf,
	orderKeyOf,
	ownMethod,
	predicateText,
	indexRowsOf,
	sameRows,
	readColumn,
	readColumns,
	requestLabel,
	resolverOf,
	sameColumn,
	sameKey,
	serves,
	servingOf,
	statedKeys,
	statedOf,
	together,
	without
} from "#compiler/physical/indexes/coverage.ts"
import type { IndexResolver, IndexServing } from "#compiler/physical/indexes/ref.ts"
import { enforcement, type Node } from "#compiler/physical/obligations/graph.ts"
import { datumBound, isFixedWidth, pgDatumBound } from "#compiler/schema/representability.ts"
import type { ColumnDefinition, CreateIndex, IndexKey as SqlIndexKey } from "#compiler/sql/ast.ts"
import {
	columnKey,
	composite,
	exprKey,
	namedType,
	objectName,
	tableCol
} from "#compiler/sql/build.ts"
import { indexRef, type IndexRef } from "#compiler/sql/index-ref.ts"
import {
	everyRow,
	holdsKeyOf,
	type IndexColumn,
	type IndexKey,
	type KeyTerm,
	keyTermText,
	rangeSubtype,
	recordedRows,
	undigestedTexts
} from "#compiler/sql/requests.ts"
import { suffixKeyOf } from "#compiler/sql/suffix.ts"
import { installationTypes } from "#compiler/sql/type-schemas.ts"

const holdsOf = (type: ScalarType): Holds =>
	rangeOf(type) !== undefined ? "range" : fewValued[baseOf(type).carrier] ? "few" : "many"

/** The name of an index another object installs: a key's or an enforcement index's constraint, or a keyed table's
 * primary key (physical/ddl/context.ts KeyedTable). */
type InstalledName = ConstraintName | Identifier<"headKey" | "unitHeadKey" | "sessionsKey">

export interface PlannedIndex extends KeyedIndex {
	/** The index's identifier: one the engine created, or a key or enforcement index another object installs, whose order is
	 * its key's. */
	readonly index:
		| { readonly kind: "created"; readonly name: IndexName }
		| { readonly kind: "installed"; readonly name: InstalledName }
	/** The graph object that realizes it. */
	readonly object: Node<"structure" | "indexes">
	/** The requests it serves, merged provenance. */
	readonly requests: ReadonlyArray<IndexRequest>
}

/**
 * A relation's table as coverage reads it (IndexedTable), each column of its target by its text, in text order, each
 * named type of fixed-width base a field of it is declared by (`fieldColumnType` under `names`) by its name, with its
 * values' datum, the base's, and each range column's endpoints' datum, its base's subtype's (`baseTypeRef`,
 * sql/requests.ts rangeSubtype), as the binding reads a column's base (physical/access/catalog.ts fieldTypes).
 */
const coveredRelationOf = (
	target: BuiltTarget,
	stored: boolean,
	names: PhysicalNames
): IndexedTable => {
	const fields = target.fields.toSorted(([a], [b]) => compareStrings(a, b))
	return {
		holds: Object.fromEntries(fields.map(([text, field]) => [text, holdsOf(field.type)] as const)),
		datums: Object.fromEntries(
			fields.flatMap(([text, field]) => {
				const datum = isByteaDesc(field.desc) ? undefined : datumBound(field.desc)
				return datum === undefined ? [] : [[text, datum] as const]
			})
		),
		types: Object.fromEntries(
			fields
				.flatMap(([, field]) => {
					const datum = datumBound(field.desc)
					if (datum === undefined || !isFixedWidth(datum)) {
						return []
					}
					const { type } = fieldColumnType(names, field.type)
					return type.kind === "named" && !type.array ? [[type.name, datum] as const] : []
				})
				.toSorted(([a], [b]) => compareStrings(a, b))
		),
		endpoints: Object.fromEntries(
			fields.flatMap(([text, field]) => {
				const subtype = rangeSubtype(baseTypeRef(names, field.type))
				return subtype === undefined ? [] : [[text, pgDatumBound(subtype)] as const]
			})
		),
		stored
	}
}

/**
 * What index planning gives the installation (see `planIndexes`): every index it holds, a key's or enforcement's and
 * each the engine created, with the requests each serves, in their one order (coverage.ts indexOrder); the set they are
 * as coverage reads them, in it, which the snapshot records; and the resolver of that set and its partial form
 * (`resolverOf`, `servingOf`).
 */
export interface IndexPlan {
	readonly indexes: ReadonlyArray<PlannedIndex>
	readonly set: IndexSet
	readonly resolve: IndexResolver
	readonly serving: IndexServing
}

/**
 * Whether an index of `method` over columns of `carriers` returns the values it stores (amcanreturn), which an
 * index-only scan reads: a B-tree always; a GiST index where every column's operator class has a fetch function or no
 * compress function (gistget.c gistcanreturn): a range's own class has no compress, and btree_gist's classes fetch but
 * gist_inet_ops and gist_cidr_ops, which have no fetch function, as core's inet_ops is held alike; a hash, GIN or HNSW
 * index never.
 */
const returnsOf = (method: IndexMethod, carriers: ReadonlyArray<string>): boolean => {
	switch (method) {
		case "btree":
			return true
		case "gist":
			return carriers.every((c) => c !== "inet" && c !== "cidr")
		case "hash":
		case "gin":
		case "hnsw":
			return false
	}
}

/** A request as planning's refusals locate it: what it asks, and every reader that asked for it (IndexAsker), in the
 * order they asked. */
const askedLabel = (asked: AskedIndexRequest): string =>
	`${requestLabel(asked.request)}, asked by ${asked.askedBy.map(askerText).join("; ")}`

/** A request as planning reads it (`everyAsker`): what it asks, every reader that asked for a request equal to it, in
 * the order they asked, and its label naming them all (`askedLabel`), which a refusal of it is located at. */
interface Gathered extends AskedIndexRequest {
	readonly label: string
}

/**
 * Each request of `asked` with every asker of a request equal to it, in the order they asked, and its label (Gathered):
 * two requests are equal where their texts are one (core/canonical.ts canonicalTextOf), so a refusal of a request many
 * reads make names them all, whichever of them planning meets first. Each text's askers and label are derived once,
 * in one pass over the requests, and shared by every request of that text, so the requests of one text asked by k
 * readers hold one label of k askers between them, where each request spelled its own of every asker of its text and
 * the askers were copied at each one met (metis's suite installation at grizzle d7eb312e: 32,594 requests, 453 MB of
 * labels, an average of 14 KB each, live from index planning to the draft).
 */
const everyAsker = (asked: ReadonlyArray<AskedIndexRequest>): ReadonlyArray<Gathered> => {
	const texts = asked.map((a) => canonicalTextOf(a.request))
	const askers = new Map<string, Array<IndexAsker>>()
	for (const [at, a] of asked.entries()) {
		appendAll(
			askers.getOrInsertComputed(defined(texts[at], "a text per request"), () => []),
			a.askedBy
		)
	}
	const gathered = new Map<string, Pick<Gathered, "askedBy" | "label">>()
	return asked.map((a, at): Gathered => {
		const { askedBy, label } = gathered.getOrInsertComputed(
			defined(texts[at], "a text per request"),
			(text) => {
				const every = extendNonEmpty(
					a.askedBy,
					defined(askers.get(text), "the askers of a request").slice(a.askedBy.length)
				)
				return { askedBy: every, label: askedLabel({ request: a.request, askedBy: every }) }
			}
		)
		return { request: a.request, askedBy, label }
	})
}

/** What the upkeep of a stored derived relation enforces, as its reasons name it (physical/derived/objects.ts): the
 * relation. */
const upkeepOf = (relation: string): string => `derived relation ${relation}`

/** A law-maintenance request's justification as the reason its index carries: its law, or the enforcement of the
 * stored derived relation whose upkeep asks it. */
const justificationReason = (j: LawIndexRequest["justification"]): PhysicalReason =>
	j.kind === "law" ? j : enforcement(upkeepOf(j.of))

const reasonOf = (r: IndexRequest): PhysicalReason =>
	r.role === "lawMaintenance" ? justificationReason(r.justification) : { kind: "access" }

/** A law-maintenance request's justification as one text: its law, or what it enforces. */
const justificationText = (j: LawIndexRequest["justification"]): string =>
	j.kind === "law" ? `law ${j.law}` : `enforcement ${upkeepOf(j.of)}`

/**
 * The reverse lookup of every foreign key the law model installs, each of which carries its referencing-side index
 * (laws/model/plan.ts Reversed): one request per law the index serves, over the columns and by the method the law model
 * planned it (ir/law.ts ReverseIndexOn), each a field or a law column by its arm. The law model leaves a constant law
 * column out of them: one value in every row narrows no lookup.
 */
export const reverseRequests = (b: InstallBuilder): ReadonlyArray<AskedIndexRequest> =>
	b.natives.flatMap(({ object: n }) => {
		if (n.kind !== "ReverseIndex") {
			return []
		}
		const columns = reverseColumns(n)
		return n.lawIds.map((law: LawId): AskedIndexRequest => ({
			request: {
				relation: n.relation.name,
				keys: {
					kind: n.target === "changing" ? "equality" : "led",
					fixed: [
						mapNonEmpty(columns, (column) => ({
							column,
							dir: "asc" as const,
							opclass: defaultOpclass
						}))
					]
				},
				method: n.method,
				role: "lawMaintenance",
				use: "reverse reference",
				justification: { kind: "law", law }
			},
			askedBy: [{ kind: "lawModel" }]
		}))
	})

/**
 * Refuses each text of no byte bound a B-tree request binds by equality where it binds no digest of it (its target's
 * `digests`, physical/ddl/context.ts BuiltTarget) and its other equalities bind none of its relation's keys (`keyed`),
 * as UnrepresentableKey (DigestFault), and whether it refused one: no B-tree entry holds the text, so its
 * index could only filter it beside the columns it holds, every row those find read and compared, where the text's
 * digest, which the read binds wherever the rule states the text's equality (check/checker.ts RuleCheck
 * `#stateDigests`), is a 32-byte key its index holds, so the read seeks the rows of its digest and rechecks the text on
 * them alone. A request whose other equalities bind a key reads one row, which the text's filter rechecks. A refused
 * request plans no index.
 */
const refusedUndigested = (
	b: InstallBuilder,
	r: IndexRequest,
	label: string,
	o: BuiltTarget,
	stated: Stated,
	keyed: (columns: ReadonlyArray<KeyTerm>) => boolean
): boolean => {
	const { keys, roles } = stated
	const equalities = keys.filter((_, at) => roles[at] === "equality")
	const digests = o.digests
	const undigested = undigestedTexts(equalities, {
		unbounded: (k) => {
			const field = k.column.kind === "computed" ? undefined : o.field(readColumn(k.column))
			return (
				field !== undefined &&
				!isByteaDesc(field.desc) &&
				baseOf(field.type).carrier === "text" &&
				keyDatum(stated.relation, k) === undefined
			)
		},
		digested: (k) => {
			const digest = digests.get(keyTermText(k.column))
			return digest !== undefined && equalities.some((e) => keyTermText(e.column) === digest)
		},
		keyed: (others) => keyed(others.map((e) => e.column))
	})
	if (!isNonEmpty(undigested)) {
		return false
	}
	const request = requestSubject(r)
	for (const k of undigested) {
		const field = keyTermText(k.column)
		const digest = digests.get(field)
		b.keys.refuse({
			kind: "undigestedRequest",
			at: SourceLoc(label, []),
			request,
			fault:
				digest === undefined
					? { kind: "undeclaredDigest", field }
					: { kind: "unreachedDigest", field, digest }
		})
	}
	return true
}

/** A request as a refusal names it: its role, relation, stated columns and use, an access request's rows and a law's
 * justification (core/errors.ts RequestSubject). */
const requestSubject = (r: IndexRequest): RequestSubject => {
	const columns = statedKeys(r).map((k) => keyTermText(k.column))
	switch (r.role) {
		case "access":
			return {
				role: "access",
				relation: r.relation,
				columns,
				rows: recordedRows(r.rows),
				use: r.use
			}
		case "lawMaintenance":
			return {
				role: "lawMaintenance",
				relation: r.relation,
				columns,
				use: r.use,
				justification: r.justification
			}
	}
}

/** A request as the engine plans it: as coverage reads it, and the table an index created for it is built on. */
interface Planned extends Covered {
	readonly target: BuiltTarget
}

/** An index under construction (see `planIndexes`): its access method, its own request's, blocks covering its columns,
 * the columns of its first block one of which leads it, and the orders whose directions it takes, each an ordered
 * request's it answers to. */
interface Draft {
	readonly method: IndexMethod
	readonly blocks: NonEmptyReadonlyArray<Block>
	/**
	 * The columns of the first block any of which may lead the index (see `planIndexes`): every column of a B-tree's,
	 * a GiST index's own leads, narrowed by each placement that refines it to those still leading every one of them, so
	 * a column stays one a later request may lead with until a request refuses it (leadDraft); the one the index's own
	 * request states first leads (`keysOf`).
	 */
	readonly leaders: Block
	/** The order keys of each ordered request it answers to (BlocksPlacement `directed`), together pairwise (`together`),
	 * whose directions its keys take (`directionsOf`). */
	readonly orders: ReadonlyArray<Keys>
}

/** Two block sequences as one that satisfies both, or none when no order does: `draft`'s cover the index's columns, and
 * `leading` must lead it. Of the two current blocks the smaller leads and must lie within the larger, whose rest stays
 * current; a block of `leading` left over names a column the index does not hold. */
const mergeBlocks = (
	draft: NonEmptyReadonlyArray<Block>,
	leading: NonEmptyReadonlyArray<Block>
): NonEmptyReadonlyArray<Block> | undefined => {
	const out: Array<Block> = []
	const restA = [...draft]
	const restB = [...leading]
	let a = restA.shift()
	let b = restB.shift()
	while (a !== undefined && b !== undefined) {
		const fromDraft = a.length <= b.length
		const small = fromDraft ? a : b
		const large = fromDraft ? b : a
		if (!small.every((k) => large.some((l) => sameKey(k, l)))) {
			return undefined
		}
		out.push(small)
		const left = large.filter((l) => !small.some((k) => sameKey(k, l)))
		const rest = isNonEmpty(left) ? left : undefined
		if (fromDraft) {
			a = restA.shift()
			b = rest ?? restB.shift()
		} else {
			b = restB.shift()
			a = rest ?? restA.shift()
		}
	}
	if (b !== undefined) {
		return undefined
	}
	const merged = a === undefined ? out : [...out, a, ...restA]
	return isNonEmpty(merged) ? merged : undefined
}

/** Where each key's column stands in its relation's heading (BuiltTarget `place`), which orders a block's columns. */
type Place = (k: IndexKey) => number

/** A draft's leaders narrowed so that one of `lead` comes first, with each of `held` among its columns, which holds a
 * placed placement, whose leads are of many values: its leaders among `lead`, every one of which leads every placement
 * before it still; none when no leader is one of `lead` or the draft misses one of `held`. */
const leadDraft = (draft: Draft, lead: Keys, held: ReadonlyArray<IndexKey>): Draft | undefined => {
	if (!held.every((c) => draft.blocks.some((block) => block.some((k) => sameKey(k, c))))) {
		return undefined
	}
	const leaders = draft.leaders.filter((k) => lead.some((c) => sameKey(k, c)))
	return isNonEmpty(leaders) ? { ...draft, leaders } : undefined
}

/** The draft of the index a planned request creates: its own placement's method and blocks, a GiST request's bound
 * columns as one block, in any order a later request fixes, the request's own otherwise. */
const draftOf = (planned: Planned): Draft => {
	const own = planned.placements.own
	switch (own.kind) {
		case "blocks":
			return {
				method: own.method,
				blocks: own.blocks,
				leaders: own.blocks[0],
				orders: own.directed === "undirected" ? [] : [own.directed]
			}
		case "placed":
			return { method: "gist", blocks: [own.bound], leaders: own.lead, orders: [] }
	}
}

/** A draft refined by one placement of another request, or none when no one index holds both: the placement is another
 * method's, or no one order satisfies both. A created index is never unique, so no keyed placement refines it. */
const refinedBy = (draft: Draft, placement: IndexPlacement): Draft | undefined => {
	if (methodOf(placement) !== draft.method) {
		return undefined
	}
	const { method } = draft
	switch (placement.kind) {
		case "keyed":
			return undefined
		case "placed":
			return leadDraft(draft, placement.lead, placement.bound)
		case "blocks": {
			const blocks = mergeBlocks(draft.blocks, placement.blocks)
			if (blocks === undefined) {
				return undefined
			}
			const leaders = draft.leaders.filter((k) => blocks[0].some((l) => sameKey(k, l)))
			if (!isNonEmpty(leaders)) {
				return undefined
			}
			const { directed } = placement
			if (directed === "undirected") {
				return { method, blocks, leaders, orders: draft.orders }
			}
			return draft.orders.every((order) => together(order, directed))
				? { method, blocks, leaders, orders: [...draft.orders, directed] }
				: undefined
		}
	}
}

/** A draft refined by another request: by its own placement, else by the first of its others that refines it; none when
 * no placement does. */
const refined = (draft: Draft, ahead: Planned): Draft | undefined => {
	const { own, others } = ahead.placements
	for (const placement of [own, ...others]) {
		const found = refinedBy(draft, placement)
		if (found !== undefined) {
			return found
		}
	}
	return undefined
}

/**
 * The order of the columns within one block of a draft, which any order of them serves alike (`placed`, `sameSet`), by
 * the index's access method: the relation's heading order (`place`), the key's text breaking a tie between a column and
 * its suffix key, so every index that holds one block holds it in one order whichever order its requests stated it in,
 * and the plan is a function of what its requests ask, never of how each spells its columns; but a GiST index's
 * columns of few values after its columns of many values. GiST splits a page by its first column (gistsplit.c
 * gistSplitByKey: picksplit runs on it, and a later column only redistributes the entries it ties), and btree_gist's
 * picksplit halves a page in that column's order, so the halves of a split on a column of few values share its middle
 * value and each keeps every value of the columns after it, and a probe follows more of them down. On PostgreSQL 19.0,
 * over the 20,000 rows of serving-workload's kept case (test/pg/physical/serving.test.ts), whose load writes two closed
 * handles of 3 values and a numeric and a range of 141, a probe binding every column touches 7 to 10 buffers of a GiST
 * index on (handle, handle, numeric, range) over twenty builds of the same rows, which differ as gistchoose breaks ties
 * between equally good subtrees at random, and 4 or 5 over twenty builds of one on (numeric, range, handle, handle), this
 * order. It was measured on 19rc2, whose GiST code 19.0 keeps (git diff REL_19_RC2 REL_19_0 -- src/backend/access/gist
 * contrib/btree_gist src/backend/utils/adt/rangetypes_gist.c is empty), with the pin's btree_gist patch then, which
 * priced only multibyte text keys and so none of these: the handles are int2 codes. The first column of many values,
 * which places the entries, stays the first by the request's order, so every request the block's order served is served
 * still, and none needs to bind a column of few values to keep its scan in one descent.
 */
const withinBlock: Readonly<
	Record<IndexMethod, (place: Place, columns: Columns) => Comparator<IndexKey>>
> = {
	btree: (place) => combineAll([mapInput(compareNumbers, place), keyOrder]),
	hash: (place) => combineAll([mapInput(compareNumbers, place), keyOrder]),
	hnsw: (place) => combineAll([mapInput(compareNumbers, place), keyOrder]),
	gin: (place) => combineAll([mapInput(compareNumbers, place), keyOrder]),
	gist: (place, columns) =>
		combineAll([
			mapInput(compareBooleans, (k: IndexKey) => columns.holds(k.column) === "few"),
			mapInput(compareNumbers, place),
			keyOrder
		])
}

/**
 * A draft's keys (see `planIndexes`): its first leader, then the rest of its first block, then the rest of its blocks in
 * order, each block's columns in its method's order (`withinBlock`), in the directions its orders take (`directionsOf`).
 */
const keysOf = (draft: Draft, place: Place, columns: Columns): NonEmptyReadonlyArray<IndexKey> => {
	const order = withinBlock[draft.method](place, columns)
	const [leading, ...following] = draft.blocks
	const [leader] = sortNonEmpty(draft.leaders, order)
	const keys = extendNonEmpty(
		[leader],
		[
			...leading.filter((k) => !sameKey(k, leader)).toSorted(order),
			...following.flatMap((block) => block.toSorted(order))
		]
	)
	return directionsOf(keys, draft.orders)
}

/**
 * An index's keys in the directions `orders` take, canonical under reversal: the first ascending, and each after it in
 * the direction of the key before it, but opposite where an order holds both and directs them apart. An order's keys
 * stand adjacent in every index that holds it, so each adjacent pair of its keys is one the walk directs, the same way
 * whichever order holding both it reads, orders one index holds being together (`together`): every order is held in its
 * directions or each opposite, an order and its exact reverse are one index, and a key no order directs, a fixed column
 * or one no order holds, takes the direction of the key before it.
 */
const directionsOf = (
	keys: NonEmptyReadonlyArray<IndexKey>,
	orders: ReadonlyArray<Keys>
): NonEmptyReadonlyArray<IndexKey> => {
	const apart = (a: IndexKey, b: IndexKey): boolean =>
		orders.some((order) => {
			const x = order.find((k) => sameKey(k, a))
			const y = order.find((k) => sameKey(k, b))
			return x !== undefined && y !== undefined && x.dir !== y.dir
		})
	const [first, ...rest] = keys
	return rest.reduce(
		(held: NonEmptyReadonlyArray<IndexKey>, k): NonEmptyReadonlyArray<IndexKey> => {
			const before = lastNonEmpty(held)
			return extendNonEmpty(held, [
				{ ...k, dir: apart(before, k) ? opposite(before.dir) : before.dir }
			])
		},
		[{ ...first, dir: "asc" }]
	)
}

/** A law's request before the workload's access, then by the law. */
const justificationOrder: Comparator<IndexRequest> = (a, b) => {
	if (a.role === "lawMaintenance") {
		return b.role === "lawMaintenance"
			? compareStrings(justificationText(a.justification), justificationText(b.justification))
			: -1
	}
	return b.role === "lawMaintenance" ? 1 : 0
}

/** The planned indexes: every key and enforcement index and each new index the requests need, in their one order
 * (coverage.ts indexOrder), every request merged into the index that serves it; the set they are as coverage reads them
 * (IndexSet), with the table of every relation one is on; and its resolver (IndexPlan `resolve`, `resolverOf`), which
 * sends every request, planned here or asked by any compile after, to the index it lands on among them, named by its
 * reference (physical/indexes/ref.ts IndexRef):
 * one function of the set and the request, so planning and every served compile resolve a read alike, and a request no
 * index serves is an internal compiler error wherever it is asked, every request planned here landing by construction
 * of the walk below, on the index resolution sends it to (`hostIn`), its reasons added to that index's object; and the
 * resolver's partial form (IndexPlan `serving`, `servingOf`), none where no index serves a request. The plan is settled against the keys the installation met (core/canonical.ts KeyLedger): one
 * refused here or before leaves no resolver, its installation refused naming them all. Adds the new index objects and
 * the served reasons to the graph.
 *
 * The index request engine: every index beyond a key's own cites a law's maintenance or the workload's access, and requests
 * are deduplicated against the key indexes and against each other, merging provenance. Containments imply useful
 * indexes.
 *
 * Requests come from two sources. Law maintenance is generated here from the law model: a reverse foreign-key lookup
 * for every foreign key, plain or PERIOD, a family's axes among them, which PostgreSQL does not index on the
 * referencing side (the ReverseIndex natives, over fields and law columns alike, each by its arm); workload access
 * paths arrive from the
 * workload compiler through an installer extension's contribution (`workloadExtension`). Every request is served: a
 * per-key check or a keyed read without its index is a table scan.
 *
 * Coverage, one rule (`serves`), over where a request's columns may sit in a serving index, each place owned by the
 * access method whose scan it narrows (Placements), read once from the request's access method, role and use. A B-tree
 * narrows its scan by its leading columns in order, whatever values they hold. A GiST index narrows it by its first
 * column of many values, a scalar's or a range's (Holds): PostgreSQL
 * documents that a multicolumn GiST index can be used with conditions on any subset of its columns, but that the
 * condition on the first column decides how much of the index is scanned, and that the index is relatively ineffective
 * when its first column has few distinct values. GiST places an entry, and splits a page, by the first column whose
 * penalty tells entries apart (gistchoose, gistSplitByKey), so the entries that tie on a column of few values are
 * placed by the next one, and its first column of many values decides the scan: a column of few values before it
 * narrows the scan little when the request binds it, and when the request leaves it unbound, the scan descends into the
 * entries of each of its values. On PostgreSQL 19, over 20,000 rows, a probe binding an int4 of 20,000 values touches 4
 * buffers of an index on `(enum, int4, ...)` when it binds the three-valued enum too and 6 when it does not, and 126 of
 * one on `(enum, numeric, int4, ...)` whose numeric of 141 values it leaves unbound; a lookup on a uuid of 141 values
 * touches 7 buffers of one on `(c, uuid, range)` when c, unbound, holds two or three values evenly, and 11 to 18, past
 * the 10 of one descent, when it holds four to eight, but 7 to 9, within 11, at each count when nine rows in ten hold
 * one value of c. The descents grow with the values of the columns left unbound and with how evenly the rows hold them,
 * which a plan made before any row cannot price, so a GiST index serves only in one descent, as a B-tree serves no
 * request by a skip scan over a leading column the request leaves unbound: it serves a request that binds every column
 * before its first column of many values and whose condition on that column selects the request's rows, holding every
 * other column the request conditions, which it searches within the index, so PostgreSQL rechecks none of the rows it
 * finds:
 *
 * - only an index of the same relation can serve a request;
 * - an equality lookup on every requested column (a law's B-tree probe, or a workload key lookup, equality lookup, join
 *   key or B-tree write target) is served by an index whose leading columns are exactly the requested set, in any order
 *   and direction (`(tenant, account, created)` serves an equality lookup on `(account, tenant)`, and
 *   `(account, created, tenant)` does not: it would read every row of the account and filter the tenant among them, as
 *   a read that binds a column an index leaves unbound before it does), a B-tree's, or a GiST index's whose leading
 *   columns hold one of many values, which places its entries, each a scalar under the default class, which btree_gist
 *   searches by its equality and comparison operators (`gistLed`), a range below likewise; or by a unique index of
 *   either method all of whose keys it binds, a key's B-tree or a range key's GiST index, which finds at most one row,
 *   so a key lookup at a range key, an insert's probe of its stored fact at `(room, during)`, reads the key's own GiST
 *   index and no B-tree is drafted beside it. So a constraint-created
 *   index can satisfy a request when
 *   its native behavior fits (the reverse probes on `employment` and `shift` are served by the GiST index of a range key,
 *   whose leading `employee` column btree_gist serves; a workload lookup of a key's usage by `key` is served by the GiST
 *   index the coverage law of its ranges needs on `(key, during)`), and no GiST index serves a lookup on closed handles
 *   and booleans alone. A B-tree index of the same relation is preferred when one serves;
 * - a workload range or prefix-search request is an equality prefix followed by one range column: a B-tree whose leading
 *   columns before the last are exactly the prefix's set in any order, and the next the range column in either
 *   direction, because a B-tree scans an interval forward or backward; or a GiST index that leads the same way, its
 *   requested columns scalars under the default class and its leading prefix, or the range column where the prefix is
 *   empty, holding one of many values (the range key's GiST index on `(room, during)` serves a range on room). A prefix
 *   of closed handles and booleans alone leaves a GiST index's placement to the range column, so its scan reads the
 *   range across every value of the prefix: on PostgreSQL 19, over 20,000 rows, a range on the half of a numeric of 141
 *   values after a three-valued handle touches 92 buffers of a GiST index on `(handle, numeric, handle, range)` for its
 *   3,334 rows, three times their share;
 * - an ordered request, a take or page seek, is served only by a B-tree whose leading columns are the ones its
 *   equalities fix, in any order and any direction, since one value holds each within the seek, then the keys it orders
 *   by, in order and either each in its direction or each in the opposite direction, since a B-tree scanned backward
 *   yields the exact reverse of its order; GiST has no order. A superkey seek, whose equalities bind every key of a
 *   unique B-tree, is served by that index too: at most one row answers it, which is in every order, so it asks for no
 *   index of its own beside the key's;
 * - a GiST request (a workload range predicate, GiST key lookup or GiST write target, a law's GiST probe) binds every
 *   requested column, a scalar by equality through btree_gist and a range by overlap or equality, a range among them, and
 *   is served by a GiST index that holds every column it binds and whose first column of many values, and every column
 *   before it, is one of them. It
 *   is also served by a unique index, a key's of any access method that applies the probe to its keys (a GiST index any,
 *   another its scalars), all of whose keys the request binds: the index finds the rows of one key, on which PostgreSQL
 *   rechecks the rest. So the GiST index of a range key on `(room, during)` serves a range predicate on `(room, id,
 *   during)`, and never one on `during` alone, which reads most of it, and a GiST index on `(during)` serves the one on
 *   `during` alone, while a primary key on `(id)` serves a range predicate on `(id, during)`. Extraction states a range
 *   predicate with every column its fixed values and join partners bind, so a request on `during` alone is one where
 *   nothing binds a scalar beside it;
 * - an equality lookup, or a range whose prefix fixes them, is also served by a key's unique B-tree all of whose keys
 *   the request fixes by equality: the index finds at most one row, on which PostgreSQL rechecks the request's other
 *   columns, so a law's probe on `(id, tenant)` is served by the primary key on `id`; an order is not, since PostgreSQL
 *   still sorts by the columns after a key;
 * - an approximate vector retrieval is served by an HNSW index on its column under its class;
 * - operator classes must agree; every collatable key is pg_catalog.pg_c_utf8 by construction, so collation
 *   never differs;
 * - every request reads every row of its relation, and every index holds every row, a key's the ones null in a column
 *   of it too (NULLS DISTINCT).
 *
 * Each request's placements in a serving index (`placementsOf`) are the one statement of the rules on columns and methods:
 * its own, which an index created for it takes, and the others an index may hold instead, each owned by the access
 * method of the indexes that hold it (methodOf). A placement is blocks of columns leading an index, each block's columns
 * in any order among themselves (an ordered request's fixed columns one block, then each key it orders by a block of its
 * own, in its directions or all opposite),
 * a B-tree's, a hash or an HNSW index's, or a GiST index's whose first block holds a column of many values (an equality
 * lookup's, a range's or a law's probe's, `gistLed`); or a GiST index whose first column of many values is one of some
 * columns, every column before it and every other held, a GiST request's own; or, for a unique index, every key among
 * some of the columns the request fixes (a B-tree's for
 * an equality lookup, a range or a seek's equalities; a GiST request's: a GiST index's among all of them, a B-tree's among its scalars). No
 * blocks place a GiST index's entries, so no placement of a GiST index is one by columns of few values alone. `serves`
 * reads them to judge an index, and the engine reads them to draft an index it creates.
 *
 * A served request adds its justification to the serving object's reasons; a constraint index can serve it (a primary
 * key serves the reverse lookup of a self-reference, a range key's GiST index the reverse probe of a PERIOD foreign
 * key). Of the indexes that serve a request, it lands on a key or enforcement index before a created one, then on one
 * of its own access method before one standing in for it, then on its relation's primary key before another key, then,
 * of created indexes as of keys, on the index of fewest keys, then by its keys and name, what it is and never where its
 * statement stands nor when the plan created it (`hostOrder`), among every index the plan holds once the walk is done,
 * which is where resolution sends it (`hostIn`). An unserved request becomes a new index
 * `<table>__ix__<col>[__<col>...]`. The B-tree requests whose own placement is blocks, an equality lookup's, a range's,
 * a law's probe's, its suffix seek's or an order's, that no key serves once every other request of their relation has
 * landed or created its index, are planned together (`chainsOf`): each needs a chain of sets its index must lead with,
 * and they are grouped into the fewest indexes whose groups' sets are each one chain, two orders sharing one only when
 * they direct the keys they both order by alike or each opposite (`together`; ir/chains.ts fewestSharingGroups),
 * each index ordering its columns along its chain, each block's columns in the heading's order (`withinBlock`); each
 * lands on its own chain's index, where an index of another chain that serves it too would leave its own ordered for a
 * request it never serves (a seek ordered by f2 with nothing bound, grouped with a lookup of (doc, f2) beside a chain
 * (f2, f3) ⊂ (f1, f2, f3), led (f2, doc) and landed on (f2, f3, f1)).
 * Every other unserved request, wider requests first, so a narrower one lands on a
 * wider index that serves it, creates an index drafted for it (`draftFor`): it starts as the request's own placement and
 * its method, and is refined, in the plan's
 * order, by the placements of each later request no planned index serves yet, as long as one index still holds them
 * all: placements of its method, in one order. So an equality lookup on `{account, created}` planned before a range on
 * `created` then `account` creates `(created, account)`, which serves both, a wider equality lookup takes the order a
 * narrower range or order over its columns fixes, and a GiST index leads with a column of many values a later request
 * fixes (a range predicate on `(fixed, range)` beside one on `(range)` creates `(range, fixed)`, which serves both). A
 * placed placement narrows the columns that may lead the draft to those among its leads, never to one of them (Draft
 * `leaders`), so a column stays one a later request may lead with until a request refuses it, and the one the request
 * states first among those left leads: a range predicate on `(a, b, c, range)` beside one on `(b, c, range)` and an
 * equality lookup on `(c)` creates `(c, ...)`, which serves all three, where choosing `b` at the second would have
 * refused the third. Within a block the columns take the heading's order (`withinBlock`). Since the draft looks ahead,
 * the plan's order only fixes the outcome: it is canonical, and of requests it holds equal, two take seeks of
 * `(c desc, d desc)` and `(d desc, c desc)`, each block a set, the order they arrive in fixes only the order the walk
 * creates their indexes in, which reaches nothing it plans: the set stands in its one order (coverage.ts indexOrder) and
 * a request lands by what each index is (coverage.ts hostOrder), so the plan does not depend on the order requests arrive
 * in. A request lands by itself here, no read's columns given, on the index that records it among its requests; a read
 * through it resolves where the columns it reads put it (coverage.ts resolverOf). Its keys are canonical under
 * reversal: the first ascends, and a key
 * no ordered request directs takes the direction of the key before it (`directionsOf`), so an order and its exact
 * reverse are one index. Its identity is its columns, the canonical directions and each key's operator class,
 * which serving requires equal, and its access method; the name marks a method other than the B-tree, the descending
 * keys and the classes beyond the default, each part of its identity at the naming door (identity.accessIndex).
 * Uniqueness is never traded: a request never turns into or replaces a unique constraint, and enforcement objects
 * (keys) stay separate from access-path indexes. The index's key entry must fit its access method, like a key's, in any
 * order of its columns (schema/representability.ts btreeEntryBytes): a B-tree holds a column as itself or not at all,
 * never by an image. Where its keys could outgrow BTMaxItemSize, it leaves out columns, the widest first and a column
 * of no byte bound widest of all, of those whose leaving takes no other's order with it (each its requests bind by
 * equality, and its last, a range's or an order's column among them), until the rest fits, each left out a filter its
 * reads apply beside the index; a lookup left no column is refused for the widest it binds
 * (schema/representability.ts lookupEntry, KeyFault `orderedColumns`).
 *
 * A derived relation's stored table takes indexes like a table: the stored tables extension registers the table's
 * fields and inherited key indexes with the builder (`addIndexedView`), the key indexes serve requests as a table's key
 * indexes do, and an unserved request becomes an index of the table, created after it, but a lookup that binds by
 * equality only texts of no byte bound, which asks for none. A request on a live derived relation, which stores no
 * table, asks for none.
 *
 * Requests whose keys are expressions, a form the workload compiler does not produce, are refused as
 * UnsupportedOperation. */
export const planIndexes = (
	b: InstallBuilder,
	keyIndexes: ReadonlyArray<KeyIndex>,
	asked: ReadonlyArray<AskedIndexRequest>
): Result.Result<IndexPlan, CompileError> =>
	b.keys.settle(
		Result.map(planOver(b, keyIndexes, asked), (walked) => resolvedPlan(walked, b.checked))
	)

/** The indexes a walk of the requests planned (`planOver`), before what resolves a request among them is derived. */
type WalkedPlan = Pick<IndexPlan, "indexes" | "set">

/**
 * A walked plan with the index each request resolves to among its set, and the index serving each a data step reads
 * (coverage.ts resolverOf, servingOf), of its set and the relations as `checked` installs them alone: built outside the
 * walk, whose scope holds every request it planned and its label, which a resolver made inside it held as long as the
 * installation lived (metis's suite installation at grizzle d7eb312e: 471 MB, every landed request's, live from index
 * planning to the draft).
 */
const resolvedPlan = (walked: WalkedPlan, checked: CheckedSchema): IndexPlan => {
	const installedAs = (relation: string): string => checked.installedAs(relation)
	const hosts = indexHosts(walked.set)
	return {
		...walked,
		resolve: resolverOf(hosts, installedAs),
		serving: servingOf(hosts, installedAs)
	}
}

/**
 * The indexes `asked` need beside `keyIndexes` (see `planIndexes`), before the plan is settled against the keys the
 * installation met and its resolver derived (`resolvedPlan`): a request refused here, or a key refused before, leaves no
 * resolver, since the installation that met it is refused. Each request lands on the index resolution sends it to
 * (`hostIn`), the one derivation of both, its reasons added to that index's object.
 */
const planOver = (
	b: InstallBuilder,
	keyIndexes: ReadonlyArray<KeyIndex>,
	asked: ReadonlyArray<AskedIndexRequest>
): Result.Result<WalkedPlan, CompileError> =>
	catchRefusal((): WalkedPlan => {
		/** Each request on the relation it is installed as (analysis/schema.ts CheckedSchema installedAs): an alias's of
		 * one definition on its canonical relation, whose table, keys and indexes are planned and named once, by it; any
		 * other request as it was asked, the one its index's `requests` hold; each with the askers of every request equal
		 * to it (`everyAsker`). */
		const requests = everyAsker(
			asked.map((a): AskedIndexRequest => ({
				request: installedRequest(a.request, (relation) => b.checked.installedAs(relation)),
				askedBy: a.askedBy
			}))
		)
		/** Each key index by its columns' arms: a table's key's, a view's unique index's, over its fields, and a keyed
		 * table's primary key, a head's or the sealed sessions', over its key's columns (physical/ddl/context.ts
		 * KeyedTable). */
		const installed: ReadonlyArray<
			Omit<KeyIndex, "columns" | "name" | "skipsNull"> & {
				readonly name: InstalledName
				readonly columns: ReadonlyArray<IndexColumn>
				readonly skipsNull: ReadonlyArray<IndexColumn>
			}
		> = [
			...keyIndexes.map((k) => ({
				...k,
				columns: k.columns.map(indexColumnOf),
				skipsNull: k.skipsNull.map(indexColumnOf)
			})),
			...b.indexedViews().flatMap((view) =>
				view.uniqueIndexes.map((u) => ({
					object: u.object,
					name: u.name,
					relation: view.relation,
					method: "btree" as const,
					columns: u.columns.map((field): IndexColumn => ({ kind: "field", field })),
					unique: true as const,
					role: "unique" as const,
					skipsNull: []
				}))
			),
			...b.keyedTables().map((keyed) => ({
				object: keyed.object,
				name: keyed.keyName,
				relation: keyed.relation,
				method: "btree" as const,
				columns: keyed.key.map((field): IndexColumn => ({ kind: "field", field })),
				unique: true as const,
				role: "primary" as const,
				skipsNull: []
			}))
		]
		/** Each key index's keys ascending under the default class, over every row. */
		const candidates: Array<Candidate> = installed.map((k) => ({
			standing: { kind: k.role },
			index: {
				index: { kind: "installed", name: k.name },
				relation: k.relation,
				method: k.method,
				keys: k.columns.map((column): IndexKey => ({
					column,
					dir: "asc",
					opclass: defaultOpclass
				})),
				unique: true,
				rows: everyRow,
				skipsNull: k.skipsNull,
				object: k.object,
				requests: []
			},
			requests: []
		}))
		/** Whether equalities over `columns` bind every column of one of `relation`'s key indexes, which finds one row. */
		const keyed =
			(relation: string) =>
			(columns: ReadonlyArray<KeyTerm>): boolean =>
				holdsKeyOf(
					installed.filter((k) => k.relation === relation).map((k) => k.columns),
					(c) => columns.some((x) => sameColumn(x, c))
				)
		/**
		 * The stored derived relations' tables: a lookup of one that binds by equality one bytes column alone, of no byte
		 * bound, which no B-tree entry holds, reads a hash index on it, whose entry is the value's 4-byte hash code, the rows
		 * it finds the lookup's own (a text of no byte bound is refused before it as undigested, `refusedUndigested`). The
		 * installation stores the relation by its own inference (analysis/derived/storage.ts), so its table refuses no such
		 * read for want of a bound; a lookup binding several such columns reads a hash index over their row where it states
		 * them as one row equality (AccessUse `row equality`, `hashPlacements`), and is refused where it binds an equality of
		 * each, since a hash index on one of them reads every row sharing that one value (`coveredOf`).
		 */
		const stored = new Set(b.indexedViews().map((view) => view.relation))
		/** Each relation's table as coverage reads it (IndexedTable), once: what the plan and its resolver read alike. */
		const tables = new Map<
			string,
			{ readonly target: BuiltTarget; readonly covered: IndexedTable }
		>()
		const tableOf = (relation: string, label: string) => {
			const known = tables.get(relation)
			if (known !== undefined) {
				return known
			}
			const o = b.target(relation)
			switch (o.kind) {
				case "none":
					return fail(
						"MalformedDescription",
						label,
						`an index request on a stored or derived relation; ${relation} is none`
					)
				case "deferred":
					return undefined
				case "built": {
					const table = {
						target: o,
						covered: coveredRelationOf(o, stored.has(relation), b.names)
					}
					tables.set(relation, table)
					return table
				}
			}
		}
		const plan = requests
			.flatMap((a): ReadonlyArray<Planned> => {
				const r = a.request
				const label = a.label
				const table = tableOf(r.relation, label)
				if (table === undefined) {
					return []
				}
				const stated = statedOf(r, table.covered, label)
				if (
					methodOf(stated.placements.own) === "btree" &&
					refusedUndigested(b, r, stated.label, table.target, stated, keyed(r.relation))
				) {
					return []
				}
				return [{ ...coveredOf(stated), target: table.target }]
			})
			.toSorted(canonical)
		/** The candidates and the plan's requests of each relation and predicate, in their order: an index serves only its
		 * own relation's requests of its own predicate (serves), so each request reads its relation's alone, and the plan,
		 * ordered by relation and predicate first (canonical), is walked a relation's requests of one predicate at a time,
		 * in its own order, an index drafted for them reading ahead to theirs alone. */
		const candidatesOf = new Map<string, Array<Candidate>>()
		const hold = (c: Candidate): void => {
			candidatesOf.getOrInsertComputed(c.index.relation, () => []).push(c)
		}
		for (const c of candidates) {
			hold(c)
		}
		const planOf = new Map<string, Array<Planned>>()
		for (const entry of plan) {
			planOf
				.getOrInsertComputed(
					`${entry.request.relation}\u0000${predicateText(entry.request) ?? ""}`,
					() => []
				)
				.push(entry)
		}
		/** Every planned request, in the order the walk finds an index serving it: the order its reasons are added in. */
		const landed: Array<Planned> = []
		for (const relationPlan of planOf.values()) {
			/** Whether `host` serves `entry`, which then lands where resolution sends it (`hostIn`, after the walk). */
			const landOn = (host: Candidate, entry: Planned): boolean => {
				if (!serves(host.index, entry)) {
					return false
				}
				landed.push(entry)
				return true
			}
			/** Whether a planned index serves `entry`, which then lands where resolution sends it. */
			const land = (entry: Planned): boolean => {
				const own = candidatesOf.get(entry.request.relation) ?? []
				const host = own.find((c) => serves(c.index, entry))
				return host !== undefined && landOn(host, entry)
			}
			/** Creates the index `draft` holds for `planned`, each key's role read by `roleOf`: the candidate created, or none
			 * where an index of its relation has its method and keys already (`createIndex`). */
			const create = (planned: Planned, draft: Draft, roleOf: RoleOf): Candidate | undefined => {
				const index = createIndex(
					b,
					planned,
					draft,
					roleOf,
					relationPlan,
					candidatesOf.get(planned.request.relation) ?? []
				)
				if (index === undefined) {
					return undefined
				}
				const created: Candidate = {
					standing: { kind: "created" },
					index,
					requests: []
				}
				candidates.push(created)
				hold(created)
				return created
			}
			/** Lands each of `entries` or creates its index: every request no chain cover plans in order, each drafted
			 * reading ahead among `entries` alone, then the chained requests no planned index serves, together. */
			const planEach = (entries: ReadonlyArray<Planned>): void => {
				const chained = entries.flatMap((entry) => {
					const c = chainedOf(entry)
					return c === undefined ? [] : [c]
				})
				for (const [at, entry] of entries.entries()) {
					if (chainedOf(entry) !== undefined || land(entry)) {
						continue
					}
					const own = candidatesOf.get(entry.request.relation) ?? []
					create(entry, draftFor(entry, ahead(at, entries, own)), plannedRoles(entry))
					invariant(land(entry), `the index created for the ${entry.label} serves it`)
				}
				const unserved = chained.filter(({ entry }) => !land(entry))
				for (const chain of chainsOf(unserved)) {
					const host = create(chain.members[0], chain.draft, chain.roleOf)
					for (const entry of chain.members) {
						invariant(
							host === undefined ? land(entry) : landOn(host, entry),
							`the index of the chain of the ${entry.label} serves it`
						)
					}
				}
			}
			/**
			 * Lands each led probe of `entries` (ir/law.ts LawIndexKeys `led`) on an index one of its keys leads, once
			 * every other request of its relation has its index: the B-tree probes no index serves take one index for
			 * each of the fewest keys that meet them all (ir/chains.ts fewestLeads), led by it, as the law model counts
			 * them (laws/model/plan.ts takingShared), each drafted as the first probe holding that key and the probes
			 * it meets landing on it; then any other, a PERIOD reference's GiST probe or a hash probe, as `planEach`
			 * plans it, where no B-tree created here serves it.
			 */
			const planLed = (entries: ReadonlyArray<Planned>): void => {
				const planned = (entry: Planned): boolean =>
					(candidatesOf.get(entry.request.relation) ?? []).some((c) => serves(c.index, entry))
				const chained = entries.flatMap((entry) => {
					const c = chainedOf(entry)
					return c === undefined || planned(entry) ? [] : [c]
				})
				for (const lead of fewestLeads(keyIdentity)(chained.map((c) => c.blocks[0]))) {
					const meeting = chained.filter(
						(c) => c.blocks[0].some((k) => sameKey(k, lead)) && !planned(c.entry)
					)
					const [first] = meeting
					if (first !== undefined) {
						create(
							first.entry,
							{ method: "btree", blocks: first.blocks, leaders: [lead], orders: [] },
							plannedRoles(first.entry)
						)
					}
				}
				planEach(entries)
			}
			const led = (entry: Planned): boolean =>
				entry.request.role === "lawMaintenance" && entry.request.keys.kind === "led"
			planEach(relationPlan.filter((entry) => !led(entry)))
			planLed(relationPlan.filter(led))
		}
		/** The reference a plan names `index` by (physical/indexes/ref.ts): its schema-qualified name, its method, the
		 * installed columns it stores as themselves in key order, a suffix key storing none and a hash index, which holds
		 * hash codes, none, and whether it returns them. */
		const refOf = (index: PlannedIndex): IndexRef => {
			const target = b.target(index.relation)
			if (target.kind !== "built") {
				return defect(`the table of ${index.relation}, which its index ${index.index.name} is on`)
			}
			return indexRef({
				name: { schema: target.schema, name: index.index.name },
				method: index.method,
				stores:
					index.method === "hash"
						? []
						: index.keys.flatMap((k) =>
								k.column.kind === "suffix" || k.column.kind === "computed"
									? []
									: [target.column(k.column)]
							),
				returns: returnsOf(
					index.method,
					index.keys.flatMap((k) =>
						k.column.kind === "computed"
							? []
							: [
									baseOf(
										defined(
											target.field(readColumn(k.column)),
											`the field ${keyTermText(k.column)} of ${index.relation}`
										).type
									).carrier
								]
					)
				)
			})
		}
		/** Each planned index with what coverage reads of it, in the set's one order (coverage.ts indexOrder), never the
		 * order the walk created them in, which a request's arrival or a read planned beside it moves. */
		const placed = candidates
			.map((c): { readonly candidate: Candidate; readonly installed: InstalledIndex } => ({
				candidate: c,
				installed: {
					relation: c.index.relation,
					method: c.index.method,
					keys: c.index.keys,
					unique: c.index.unique,
					rows: c.index.rows,
					skipsNull: c.index.skipsNull,
					standing: c.standing,
					ref: refOf(c.index)
				}
			}))
			.toSorted((x, y) => indexOrder(x.installed, y.installed))
		/** The planned indexes as coverage reads them, in their one order, with the table of every relation one is on. */
		const set: IndexSet = {
			indexes: placed.map((p) => p.installed),
			relations: Object.fromEntries(
				[...new Set(candidates.map((c) => c.index.relation))]
					.toSorted(compareStrings)
					.flatMap((relation) => {
						const table = tableOf(relation, `the indexes of ${relation}`)
						return table === undefined ? [] : [[relation, table.covered] as const]
					})
			)
		}
		const hosts = indexHosts(set)
		for (const entry of landed) {
			const host = hostIn(hosts, entry, "planning")
			const candidate = host === undefined ? undefined : placed[host.at]?.candidate
			if (candidate === undefined) {
				return defect(
					`a missed index: the ${entry.label} landed on no index of ${entry.request.relation}, which every planned request lands on`
				)
			}
			candidate.requests.push(entry.request)
			b.graph.addReasons(candidate.index.object, [reasonOf(entry.request)])
		}
		return {
			indexes: placed.map(({ candidate: c }): PlannedIndex => ({
				...c.index,
				requests: c.requests
			})),
			set
		}
	})

/** A planned index and the requests it serves, in the plan's order. */
interface Candidate {
	readonly standing: Standing
	readonly index: PlannedIndex
	readonly requests: Array<IndexRequest>
}

/** The plan's order: by relation, then by predicate, none first, wider requests first, then a fixed order, so the plan
 * does not depend on request order, nor on the order a request states the columns of a block in, which any order of
 * serves alike: each block's keys compared as a set, in keyOrder (`withinBlock`), where comparing them as stated ordered
 * three lookups of Event's (tenant, unrelated), (tenant, account) and (account, unrelated) by their statement, one plan
 * for each statement of a lookup's columns; each index's requests and reasons are merged in it. */
const canonical: Comparator<Planned> = combineAll([
	mapInput(compareStrings, (x: Planned) => x.request.relation),
	mapInput(compareStrings, (x: Planned) => predicateText(x.request) ?? ""),
	mapInput(flip(compareNumbers), (x: Planned) => x.keys.length),
	mapInput(listOrder(keyOrder), (x: Planned) =>
		x.blocks.flatMap((block) => block.toSorted(keyOrder))
	),
	mapInput(justificationOrder, (x: Planned) => x.request),
	mapInput(compareStrings, (x: Planned) => x.request.method),
	mapInput(compareStrings, (x: Planned) => x.request.use)
])

/** The requests the draft of the index created for the unserved `plan[at]` reads ahead (see `planIndexes`): the later
 * requests of its relation no planned index serves yet, those of its own access method first. */
const ahead = (
	at: number,
	relationPlan: ReadonlyArray<Planned>,
	candidates: ReadonlyArray<Candidate>
): ReadonlyArray<Planned> => {
	const entry = defined(relationPlan[at], "the request read ahead from")
	return relationPlan
		.slice(at + 1)
		.filter((q) => !candidates.some((c) => serves(c.index, q)))
		.toSorted(mapInput(compareBooleans, (q: Planned) => ownMethod(q) !== ownMethod(entry)))
}

/** The draft of the index created for `planned` (see `planIndexes`): its own, refined by each request it reads ahead, in
 * order, that one index can still serve with all before it. */
const draftFor = (planned: Planned, reads: ReadonlyArray<Planned>): Draft =>
	reads.reduce((draft: Draft, q): Draft => refined(draft, q) ?? draft, draftOf(planned))

/** What each key of an index under construction is to its entry (core/identity.ts EntryRole). */
type RoleOf = (k: IndexKey) => EntryRole

/** The roles of the keys of the index created for `planned`, each key's role in it (`keyRoles`): its draft holds its
 * own keys alone, every placement refining it holding none it lacks (`mergeBlocks`, `leadDraft`). */
const plannedRoles =
	(planned: Planned): RoleOf =>
	(k) =>
		defined(
			planned.roles[
				planned.keys.findIndex((p) =>
					p.column.kind === "computed" || k.column.kind === "computed"
						? sameColumn(p.column, k.column)
						: sameColumn(readColumn(p.column), readColumn(k.column))
				)
			],
			"a role per key"
		)

/** A request the chain cover plans (`chainsOf`), with the blocks its own placement leads an index with. */
interface Chained {
	readonly entry: Planned
	readonly blocks: NonEmptyReadonlyArray<Block>
	/** An order's order keys (BlocksPlacement `directed`), whose directions its index takes up to reversal; "undirected"
	 * for any other request. */
	readonly directed: Directed
}

/**
 * A request as the chain cover plans it (`chainsOf`), where it is a B-tree request whose own placement is blocks, in no
 * direction or an order's, an equality lookup's, a range's, a law's probe's, its suffix seek's or a take or page
 * seek's, served by any index whose leading columns are its blocks' sets in order, whatever order within each, an
 * order's order keys in their directions or all opposite, each block without the columns its entry leaves out (Planned `filtered`),
 * which no index holds; none for a GiST, hash, HNSW or GIN request, which fixes its own method, or one that states a
 * column twice, whose sets would hide it, each drafted on its own (`draftFor`), which refuses what it cannot create.
 */
const chainedOf = (entry: Planned): Chained | undefined => {
	const stated = entry.placements.own
	const own = isNonEmpty(entry.filtered) ? leavingOut(stated, entry.filtered) : stated
	return entry.request.method === "btree" &&
		own?.kind === "blocks" &&
		own.method === "btree" &&
		new Set(entry.keys.map(keyIdentity)).size === entry.keys.length
		? { entry, blocks: own.blocks, directed: own.directed }
		: undefined
}

/** One set of keys a chain holds as the leading columns of its index: its identity, its members' and its keys. */
interface ChainSet {
	readonly id: string
	readonly members: ReadonlySet<string>
	readonly keys: Keys
}

/** The sets a chained request needs its index to lead with, in order: each of its blocks with every block before it. */
const setsOf = ({ blocks }: Chained): NonEmptyReadonlyArray<ChainSet> =>
	mapNonEmpty(blocks, (_, at): ChainSet => {
		const keys = extendNonEmpty(blocks[0], blocks.slice(1, at + 1).flat())
		const members = new Set(keys.map(keyIdentity))
		return { id: [...members].toSorted(compareStrings).join("\u0001"), members, keys }
	})

/** An index a chain of sets plans (`chainsOf`): the requests of its chain, each of which lands on it, the first the one
 * whose label and relation it bears; its draft; and its keys' roles. */
interface Chain {
	readonly members: NonEmptyReadonlyArray<Planned>
	readonly draft: Draft
	readonly roleOf: RoleOf
}

/**
 * The fewest B-trees whose leading columns are exactly each set the chained requests no index serves need (`setsOf`):
 * the requests are grouped so that every group's sets are one chain under inclusion, in the fewest groups
 * (ir/chains.ts fewestSharingGroups), and each group is one index that orders its columns along its chain, drafted
 * as blocks of its chain's sets less the set before each, each block's columns in heading order (`keysOf`), every key an
 * equality where any request it holds binds it so.
 */
/** The order a chain's request asks its index to hold (ir/chains.ts SharingRequest `order`): its order keys', none for
 * a request no order directs. */
const orderOf = (directed: Directed) => (directed === "undirected" ? [] : directed.map(orderKeyOf))

const chainsOf = (entries: ReadonlyArray<Chained>): ReadonlyArray<Chain> => {
	const needed = entries.map(setsOf)
	return fewestSharingGroups(
		needed.map((sets, at) => ({
			sets: mapNonEmpty(sets, (x) => x.members),
			order: orderOf(defined(entries[at], "a chained entry of each request's sets").directed)
		}))
	).groups.map((group): Chain => {
		const holds = mapNonEmpty(group, (at) => defined(entries[at], "a member of a group"))
		const distinct = new Map<string, ChainSet>()
		for (const at of group) {
			for (const set of needed[at] ?? []) {
				distinct.set(set.id, distinct.get(set.id) ?? set)
			}
		}
		const [first, ...after] = sortNonEmpty(
			extendNonEmpty(setsOf(holds[0]), [...distinct.values()]),
			mapInput(compareNumbers, (x: ChainSet) => x.members.size)
		).filter((x, at, all) => all.findIndex((y) => y.id === x.id) === at)
		const lowest = defined(first, "a set per chain")
		const following = after.flatMap((x, at): ReadonlyArray<Block> => {
			const before = at === 0 ? lowest : after[at - 1]
			const added = x.keys.filter(
				(k) => before === undefined || !before.members.has(keyIdentity(k))
			)
			return isNonEmpty(added) ? [added] : []
		})
		const roleOf: RoleOf = (k) => {
			const roles = holds.flatMap(({ entry }) =>
				entry.keys.flatMap((p, at) =>
					sameKey(p, k) ? [defined(entry.roles[at], "a role per key")] : []
				)
			)
			return roles.includes("equality") ? "equality" : (roles[0] ?? "order")
		}
		const blocks = extendNonEmpty([lowest.keys], following)
		return {
			members: mapNonEmpty(holds, ({ entry }) => entry),
			draft: {
				method: "btree",
				blocks,
				leaders: blocks[0],
				orders: holds.flatMap(({ directed }) => (directed === "undirected" ? [] : [directed]))
			},
			roleOf
		}
	})
}

/**
 * A new index for an unserved request, as drafted for it (draftFor): the draft's method, and its keys in the order the
 * draft fixes, its entry judged against the access method's limit: one whose entry no index holds is refused in the installation's ledger (b
 * `keys`) as UnrepresentableKey and created over its proposed keys all the same, so the installation goes on to meet
 * every other such index. None where one of `others`, its relation's planned indexes, has its method, its keys and its
 * predicate already, as two chains' indexes have once each entry leaves out the widest columns it cannot hold: that one
 * serves every request this one would.
 */
const createIndex = (
	b: InstallBuilder,
	planned: Planned,
	draft: Draft,
	roleOf: RoleOf,
	relationPlan: ReadonlyArray<Planned>,
	others: ReadonlyArray<Candidate>
): PlannedIndex | undefined => {
	const { request, label, target: o } = planned
	const method = draft.method
	/** The predicate of the partial index the request asks, an access request's that asks one (requests.ts
	 * AccessIndexRequest `rows`): the index holds the rows it admits alone, created after the columns it reads. */
	const predicate =
		request.role === "access" && request.rows.kind === "partial"
			? request.rows.predicate
			: undefined
	const targetField = (column: IndexColumn): TargetField =>
		o.field(column) ??
		fail("MalformedDescription", label, `a field ${keyTermText(column)} of ${request.relation}`)
	const proposed = keysOf(
		draft,
		(k) =>
			readColumns(k.column)
				.map((c) => planned.target.place(c))
				.reduce((most, place) => Math.max(most, place)),
		planned.columns
	)
	/** The index refused for `fault`, its keys the proposed ones. */
	const unrepresentable = (fault: LookupFault): NonEmptyReadonlyArray<IndexKey> => {
		b.keys.refuse({
			kind: "createdIndex",
			at: SourceLoc(label, []),
			role: request.role,
			relation: request.relation,
			key: proposed.map((k) => keyTermText(k.column)),
			fault
		})
		return proposed
	}
	/** The index's keys: those of its proposed keys its access method's entry holds (`fittingKeys`), at most
	 * INDEX_MAX_KEYS of them, each key it leaves out a filter beside it. */
	const heldKeys = (): NonEmptyReadonlyArray<IndexKey> => {
		const entry = fittingKeys(method, planned.relation, proposed, roleOf)
		return entry.ok
			? mapNonEmpty(entry.value, (at) => defined(proposed[at], "a held key"))
			: unrepresentable(entry.error)
	}
	const keys = heldKeys()
	if (
		others.some(
			(c) =>
				c.index.method === method &&
				sameRows(c.index.rows, indexRowsOf(request)) &&
				c.index.keys.length === keys.length &&
				c.index.keys.every((k, at) => {
					const held = keys[at]
					return held !== undefined && sameKey(k, held) && k.dir === held.dir
				})
		)
	) {
		return undefined
	}
	/** Every key a request this index serves binds and it leaves out, a filter its reads apply beside it: its own
	 * proposed keys' and each of its relation's requests' it serves by their fitting columns (`serves`), in text order. */
	const index: KeyedIndex = {
		relation: request.relation,
		method,
		keys,
		unique: false,
		rows: indexRowsOf(request),
		skipsNull: []
	}
	const filtered = [
		...new Set(
			[
				...without(proposed, keys),
				...relationPlan.flatMap((q) => (serves(index, q) ? without(q.filtered, keys) : []))
			].map((k) => keyTermText(k.column))
		)
	].toSorted(compareStrings)
	const named = identity.accessIndex(
		request.relation,
		method,
		keys.map((k) => ({ field: keyTermText(k.column), dir: k.dir, opclass: k.opclass.kind })),
		filtered,
		index.rows
	)
	const name = b.name(named)
	/**
	 * The row a hash index over several columns holds the one hash code of, a row equality's (`hashPlacements`): the
	 * composite type of its columns in its key order, its own object in its relation's level, created before the index
	 * and dropped with it, PUBLIC holding nothing on it; and the index's one key, `ROW(<columns>)::<type>`, which a read
	 * states as its row equality's left side. PostgreSQL indexes no anonymous record, a pseudo-type, so the row is cast to
	 * a type of its own; the type's hash class is the record's (hash_record), each attribute hashed by its own class.
	 */
	const hashedRow = (
		members: NonEmptyReadonlyArray<IndexKey>
	): { readonly node: Node<"setup">; readonly key: SqlIndexKey } => {
		const level = b.names.levelOf(request.relation)
		const typed = identity.hashRow(
			request.relation,
			members.map((k) => keyTermText(k.column))
		)
		const typeName = objectName(identifierOf(level), b.name(typed))
		const columnOfRow = (k: IndexKey): IndexColumn =>
			k.column.kind === "computed"
				? defect(
						`a hashed row of the computed key ${keyTermText(k.column)}, which a row equality states of no column`
					)
				: readColumn(k.column)
		const attributes = mapNonEmpty(members, (k): ColumnDefinition => {
			const { type, collation } = lawColumnType(b.names, targetField(columnOfRow(k)).type)
			return { name: o.column(columnOfRow(k)), type, collation }
		})
		const node = b.add(
			{
				kind: "rowType",
				ident: { kind: "type", schema: level, name: typed },
				ddl: [
					{ kind: "createRowType", name: typeName, attributes },
					revokedFromPublic(["ALL"], { kind: "TYPE", names: [typeName] })
				],
				reasons: [reasonOf(request)],
				phase: "setup"
			},
			[b.levelNode(request.relation)]
		)
		const columns = mapNonEmpty(members, (k) => tableCol(o.column(columnOfRow(k))))
		return {
			node,
			key: {
				...exprKey(composite(columns, namedType(installationTypes(level), typeName.name, []))),
				opclass: "default",
				direction: "ASC"
			}
		}
	}
	const [first, ...more] = keys
	const rowed = method === "hash" && isNonEmpty(more) ? hashedRow([first, ...more]) : undefined
	const ddl: CreateIndex = {
		kind: "createIndex",
		name,
		table: b.names.relation(request.relation),
		method,
		keys:
			rowed === undefined
				? mapNonEmpty(keys, (k) => ({
						...(k.column.kind === "suffix"
							? exprKey(suffixKeyOf(tableCol(o.column(k.column.of))))
							: k.column.kind === "computed"
								? exprKey(k.column.expr)
								: columnKey(o.column(k.column))),
						opclass:
							k.opclass.kind === "default"
								? ("default" as const)
								: { schema: k.opclass.schema, name: vectorCosineOpclass },
						direction: k.dir === "desc" ? "DESC" : "ASC"
					}))
				: [rowed.key],
		unique: false,
		concurrently: false,
		include: [],
		where: predicate === undefined ? [] : [predicate.expr]
	}
	const object = b.add(
		{
			kind: "index",
			ident: b.qualifiedOf("index", request.relation, named),
			ddl: [ddl],
			reasons: [],
			phase: "indexes"
		},
		[
			...o.after([...keys.flatMap((k) => readColumns(k.column)), ...(predicate?.reads ?? [])]),
			...(rowed === undefined ? [] : [rowed.node]),
			...(method === "gist" && keys.some((k) => planned.columns.holds(k.column) !== "range")
				? [b.provider("btree_gist")]
				: [])
		]
	)
	return {
		...index,
		index: { kind: "created", name },
		object,
		requests: [request]
	}
}
