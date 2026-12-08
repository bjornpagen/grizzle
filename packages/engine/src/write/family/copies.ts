/**
 * A family's owner copies as grizzle writes them: a member holds a copy of a column of its owner along the family's owner
 * axis, and a write that changes that column on a stored owner writes the copies of its stored members itself, in the
 * statement that changes it. No foreign key writes a row: the owner axis
 * is a containment of each member's group and copies in its owner's key and their sources (laws/model/plan.ts
 * `#ownerCopies`), held by its row probes where a write changes its target, so a write that leaves a copy stale, a
 * direct UPDATE of an owner among them, is refused at COMMIT, and every writer is held.
 *
 * A statement that changes owner rows reads each row it may change as it leaves the row (`OwnerLeft`): each row's key
 * and the columns its owner axes carry, as the write sets them and as stored, one SELECT of the rows its write reaches
 * (`ownerLeft`), never its write's RETURNING. Every part of a PostgreSQL 19 statement runs over its one snapshot and
 * none sees another's writes (PostgreSQL 19 documentation, "Data-Modifying Statements in WITH"), so the row as the
 * statement leaves it is computed as its write computes it, from the stored rows and the values the write sets them to;
 * and every statement that writes a call's units takes its snapshot after the call's borrow statement holds their locks
 * (write/borrow/statement.ts), so no concurrent commit changes a row between the snapshot the read is of and the write.
 * The copy write reads the rows whose carried columns change, once (`changed`), and updates their members' copies at
 * those rows' keys, by one UPDATE of each member relation the write's copies reach (`copyWrites`):
 *
 *   left AS (SELECT <key>, <carried as left>, <carried as stored> FROM <the rows the write reaches> WHERE ...),
 *   changed AS (SELECT <key>, <carried as left> FROM left WHERE (<carried as stored>) <> (<carried as left>)),
 *   copied AS (UPDATE <member> AS m SET <copy> = changed.<carried>, ... FROM changed
 *              WHERE m.<group> = changed.<key> AND m.<group> = ANY (ARRAY(SELECT DISTINCT <key> FROM changed))
 *                AND (m.<copy>, ...) <> (changed.<carried>, ...))
 *
 * reaching the members through the family's key, (group, index), whose index leads with the group (write/probe.ts
 * joinedAtKey), each written owner's members once: the rows it writes are at most the members of the owners whose
 * carried columns the statement changed, and the pages it reads are linear in them. A member that is itself an owner
 * whose axis carries a copy the update changes is read as the copies leave it in turn (`copyLeft`), its own members'
 * copies written from that, however long the chain, each relation a CTE of the one statement. A relation the write's
 * copies reach along two axes, or through two relations, is updated once, at the members any of them reaches, each once,
 * by one GROUP BY of their changed rows at its key (write/family/keyset.ts mergedSources), and read as they leave it
 * after every relation whose copies into it feed a column its own hops carry (`feeds`, `copyOrder`): two relations that
 * copy into each other at columns that feed no copy back are each written once, each read before the other writes it.
 * Each copy write states its rows (sql/ast.ts UpdateRegion), the members of the owners it read, which no proof holds
 * apart from another update of their relation, so a statement that also updates them otherwise is an internal compiler
 * error at its emission (sql/regions.ts): no row is updated twice.
 *
 * A family's own members whose copies read a column its own edit writes on the owner, its count or an end, a settled
 * copy (ir/fill.ts GroupStart `whole`), are no copy write's: the family's statement draws every member of such a group
 * whole, at the recounted value, beside the recount (write/family/additions.ts, removals.ts), so its own update of the
 * row writes the copy.
 */
import { defect, defined } from "@bjornpagen/grizzle-text/base/invariant"
import {
	appendNonEmpty,
	dedupeNonEmpty,
	flatMapNonEmpty,
	isNonEmpty,
	mapNonEmpty,
	type NonEmptyReadonlyArray
} from "@bjornpagen/grizzle-text/base/nonempty"
import { factFieldEq } from "#compiler/ir/compare.ts"
import { changesThrough, type CopyHop } from "#compiler/ir/copies.ts"
import type { Family } from "#compiler/ir/family.ts"
import {
	type ColumnKey,
	columnKey,
	columnKeyOf,
	familyKey,
	fieldColumn,
	generationOf,
	type NativeColumn,
	type RelationInfo
} from "#compiler/ir/law.ts"
import type { ScalarType } from "#compiler/ir/scalar.ts"
import type { Assignment, Cte, Expr, FromItem, Target, UpdateRegion } from "#compiler/sql/ast.ts"
import {
	and,
	col,
	cte,
	cteRefAs,
	not,
	or,
	provedCore,
	select,
	targetAs
} from "#compiler/sql/build.ts"
import { assignments } from "#compiler/sql/generation.ts"
import { internal, type NameSupply } from "#compiler/sql/naming.ts"
import {
	type KeyArm,
	type MergedCell,
	type MergedSource,
	mergedSources,
	reachedSource,
	storedKey,
	tableAs
} from "#compiler/write/family/keyset.ts"
import { type Read, scannedValue } from "#compiler/write/family/scan.ts"
import type { WriteContext } from "#compiler/write/insert/statement.ts"
import { type HeldKey, installed, joinedAtKey } from "#compiler/write/probe.ts"

/** One copy an owner axis carries (ir/copies.ts). */
type Copy = CopyHop["copies"][number]

/** A copy hop a write of its owner's rows fires: the hop, and its copies whose owner column the write may change. */
export interface FiredHop {
	readonly hop: CopyHop
	readonly copies: NonEmptyReadonlyArray<Copy>
}

/** A column of an owner a write's fired copy hops read of its rows (`carriedOf`): its key and the column. */
interface Carried {
	readonly key: ColumnKey
	readonly column: NativeColumn
}

/** The owner columns fired copy hops read of its rows: each hop's group's owner fields and its fired copies' sources. */
const carriedOf = (fired: ReadonlyArray<FiredHop>): ReadonlyArray<Carried> => {
	const out = new Map<ColumnKey, NativeColumn>()
	for (const f of fired) {
		for (const g of f.hop.family.group) {
			out.set(columnKeyOf(g.owner.name), fieldColumn(g.owner))
		}
		for (const c of f.copies) {
			out.set(columnKey(c.to), c.to)
		}
	}
	return [...out].map(([key, column]) => ({ key, column }))
}

/**
 * An owner relation's rows as a statement's write leaves them, as the copy hops it fires read them (see the header): a
 * CTE of a row for each row the write may change, holding, by column key, its value of every column the hops carry as
 * the write leaves it (`fresh`) and as stored (`old`); and the hops.
 */
export interface OwnerLeft {
	readonly relation: RelationInfo
	readonly fired: NonEmptyReadonlyArray<FiredHop>
	readonly cte: string
	readonly fresh: ReadonlyMap<ColumnKey, string>
	readonly old: ReadonlyMap<ColumnKey, string>
}

/**
 * The rows of a relation a write may change, as `ownerLeft` reads them over the stored row's alias it names and reads
 * first: the value the write sets each column to, by key, none where it leaves the column as stored; and what else the
 * read reads beside the stored row to reach each such row once, and the condition it reaches them on, stated once `at`
 * has read every value the read reads, since a merged write's sources are read as they are drawn
 * (write/family/removals.ts mergedLeft).
 */
export interface LeftRows {
	readonly at: Read
	readonly reach: () => {
		readonly from: ReadonlyArray<FromItem>
		readonly where: Expr | undefined
	}
}

/**
 * The rows of `relation` a write that fires `fired` may change as it leaves them (`OwnerLeft`), a CTE pushed onto
 * `ctes`, read as `rows` reaches them: each carried column's value the one the write sets, else, a field PostgreSQL
 * generates, its generation over the row as left (write/family/scan.ts scannedValue), else the stored row's.
 */
export const ownerLeft = (
	w: WriteContext,
	supply: NameSupply,
	ctes: Array<Cte>,
	relation: RelationInfo,
	fired: NonEmptyReadonlyArray<FiredHop>,
	rows: (stored: string) => LeftRows
): OwnerLeft => {
	const name = relation.name
	const carried = carriedOf(fired)
	const t = supply.relation(internal("left owner row"))
	const left = rows(t)
	/** Each column of the relation a carried column or a generation over the row may read, by key. */
	const columns = new Map<ColumnKey, NativeColumn>([
		...relation.fields.map((f) => [columnKeyOf(f.name), fieldColumn(f)] as const),
		...carried.map((c) => [c.key, c.column] as const)
	])
	/** The stored row's column of `key`, none of a field PostgreSQL generates, which scannedValue generates. */
	const stored = (key: ColumnKey): Expr | undefined => {
		const column = defined(columns.get(key), `the column ${key} of ${name}, which its copies read`)
		return column.kind === "field" && generationOf(column.field) !== undefined
			? undefined
			: col(t, installed(w, name, column))
	}
	const fresh = new Map(
		carried.map((c) => [c.key, supply.column(internal("left owner value"))] as const)
	)
	const old = new Map(
		carried.map((c) => [c.key, supply.column(internal("stored owner value"))] as const)
	)
	const targets = carried.flatMap((c): ReadonlyArray<Target> => [
		targetAs(
			scannedValue(w, relation, (key) => left.at(key) ?? stored(key), c.column),
			defined(fresh.get(c.key), "a left owner value")
		),
		targetAs(col(t, installed(w, name, c.column)), defined(old.get(c.key), "a stored owner value"))
	])
	const reached = left.reach()
	const leftCte = supply.relation(internal("left owner"))
	ctes.push(
		cte(
			leftCte,
			select(provedCore("keyed", targets, [tableAs(w, name, t), ...reached.from], reached.where))
		)
	)
	return { relation, fired, cte: leftCte, fresh, old }
}

/**
 * An UPDATE of a relation's rows as its builder states it over the target's alias, every other name drawn afresh each
 * time it is stated: what it reads beside the target, where, and what it sets.
 */
export interface UpdateBody {
	readonly from: ReadonlyArray<FromItem>
	readonly where: Expr
	readonly set: NonEmptyReadonlyArray<Assignment>
}

/** The rows an UPDATE stated by `body` changes, as it leaves them (`LeftRows`): its FROM and WHERE over the target as
 * the stored row, and each column its SET assigns, by its installed name. */
const updatedRows =
	(w: WriteContext, relation: RelationInfo, body: (target: string) => UpdateBody) =>
	(stored: string): LeftRows => {
		const b = body(stored)
		const set = new Map(b.set.map((a) => [a.column, a.value] as const))
		const field = new Map(relation.fields.map((f) => [columnKeyOf(f.name), f] as const))
		return {
			at: (key) => {
				const f = field.get(key)
				return set.get(f === undefined ? key : w.names.column(relation.name, f.name))
			},
			reach: () => ({ from: b.from, where: b.where })
		}
	}

/**
 * The UPDATE of `relation` its builder states (`UpdateBody`), a CTE `update` pushed onto `ctes` under the target alias
 * `alias`, returning `returning`; then the copy writes of the copy hops but `drawn`'s, whose members the statement draws
 * whole itself, that the columns its SET assigns may change fire (`firedHops`), from its rows as it leaves them, each
 * reached again under names of its own (`ownerLeft`, `copyWrites`).
 */
export const updateWithCopies = (
	w: WriteContext,
	supply: NameSupply,
	ctes: Array<Cte>,
	relation: RelationInfo,
	at: {
		readonly update: string
		readonly alias: string
		readonly returning: ReadonlyArray<Target>
		readonly region: UpdateRegion
	},
	body: (target: string) => UpdateBody,
	drawn: ReadonlyArray<Family>
): void => {
	const name = relation.name
	const b = body(at.alias)
	ctes.push(
		cte(at.update, {
			kind: "update",
			with: undefined,
			table: w.names.relation(name),
			alias: at.alias,
			set: assignments(w.generation(name), at.alias, b.set),
			from: b.from,
			where: b.where,
			returning: at.returning,
			region: at.region
		})
	)
	const assigned = new Set(b.set.map((a) => a.column))
	ownerCopies(
		w,
		supply,
		ctes,
		relation,
		changesThrough(relation, (c) => assigned.has(installed(w, name, c))),
		drawn,
		updatedRows(w, relation, body)
	)
}

/**
 * The copy writes of a write of `relation`'s rows that may change the columns `changes` holds of, as `rows` reaches
 * them (see the header): the copy hops but `drawn`'s it fires (`firedHops`), from its rows as it leaves them
 * (`ownerLeft`), each copy write after the reads it reads (`copyWrites`); none where it fires none.
 */
export const ownerCopies = (
	w: WriteContext,
	supply: NameSupply,
	ctes: Array<Cte>,
	relation: RelationInfo,
	changes: (column: NativeColumn) => boolean,
	drawn: ReadonlyArray<Family>,
	rows: (stored: string) => LeftRows
): void => {
	const fired = firedHops(w, relation.name, changes, drawn)
	if (isNonEmpty(fired)) {
		copyWrites(w, supply, ctes, ownerLeft(w, supply, ctes, relation, fired, rows))
	}
}

/** The owner rows a write changed at a column a hop carries (`changedOf`): the CTE, each row's key, its carried values. */
export interface Changed {
	readonly name: string
	readonly group: NonEmptyReadonlyArray<string>
	readonly copies: NonEmptyReadonlyArray<string>
}

/**
 * The owner rows `left` holds whose column of `copies`, a hop of `family` carries, the write changes: each one's key and
 * its carried values as left, a CTE pushed onto `ctes`.
 */
const changedOf = (
	w: WriteContext,
	supply: NameSupply,
	ctes: Array<Cte>,
	left: OwnerLeft,
	family: Family,
	copies: NonEmptyReadonlyArray<Copy>
): Changed => {
	const owner = left.relation.name
	const ownerColumn = (key: ColumnKey, side: "new" | "old"): string =>
		defined(
			(side === "new" ? left.fresh : left.old).get(key),
			`the carried column ${key} of ${owner}`
		)
	const groupKeys = mapNonEmpty(family.group, (g) => columnKeyOf(g.owner.name))
	const changed = {
		name: supply.relation(internal("copied owner")),
		group: mapNonEmpty(groupKeys, () => supply.column(internal("copied owner key"))),
		copies: mapNonEmpty(copies, () => supply.column(internal("copied owner value")))
	}
	const c0 = supply.relation(internal("written owner"))
	const moved = mapNonEmpty(copies, (c): Expr => {
		const key = columnKey(c.to)
		return not(
			factFieldEq(
				c.type,
				col(c0, ownerColumn(key, "new")),
				col(c0, ownerColumn(key, "old")),
				w.names
			)
		)
	})
	ctes.push(
		cte(
			changed.name,
			select(
				provedCore(
					"keyed",
					[
						...mapNonEmpty(groupKeys, (k, i) =>
							targetAs(col(c0, ownerColumn(k, "new")), defined(changed.group[i], "a copied key"))
						),
						...mapNonEmpty(copies, (c, i) =>
							targetAs(
								col(c0, ownerColumn(columnKey(c.to), "new")),
								defined(changed.copies[i], "a copied value")
							)
						)
					],
					[cteRefAs(left.cte, c0)],
					or(moved)
				)
			)
		)
	)
	return changed
}

/**
 * The copy hops of `owner` but `drawn`'s, whose members the statement draws whole itself, that a write which may change
 * the owner's columns `changes` holds of fires, in the schema's order, each with the copies it writes: every copy whose
 * owner column some hop with a copy `changes` holds of carries, which the write's left rows read (`OwnerLeft`).
 */
export const firedHops = (
	w: WriteContext,
	owner: string,
	changes: (column: NativeColumn) => boolean,
	drawn: ReadonlyArray<Family>
): ReadonlyArray<FiredHop> => {
	const hops = w.copies.get(owner) ?? []
	const carried = new Set(
		carriedOf(
			hops
				.filter((h) => h.copies.some((c) => changes(c.to)))
				.map((hop) => ({ hop, copies: hop.copies }))
		).map((c) => c.key)
	)
	const drawnKeys = new Set(drawn.map((f) => familyKey(f.id)))
	return hops.flatMap((hop): ReadonlyArray<FiredHop> => {
		const copies = hop.copies.filter((c) => carried.has(columnKey(c.to)))
		return !drawnKeys.has(familyKey(hop.family.id)) && isNonEmpty(copies) ? [{ hop, copies }] : []
	})
}

/** A relation a statement's writes write once, as their copies reach it (`copyFlow`), with the copy hops its one write
 * fires (`FiredHop`). */
export interface CopyNode {
	readonly relation: RelationInfo
	readonly fired: ReadonlyArray<FiredHop>
}

/** Whether the node's write fires a copy hop into the relation named `relation`. */
export const firesInto = (node: CopyNode, relation: string): boolean =>
	node.fired.some((f) => f.hop.family.member.name === relation)

/**
 * The relations the writes `roots` reach through the copy hops they fire, each once (`CopyNode`): each root, then each
 * member relation a fired hop copies into, whose one write fires the hops a write that may change every column any hop
 * into it copies fires (`firedHops`), until no write fires another; each root first, the rest in the order the writes
 * reach them, each node's fired hops and copies in the schema's order. A relation two hops reach, of one owner or of
 * two, is one node, and a root a hop reaches fires its own hops and the ones the copies into it fire alike.
 */
export const copyFlow = (
	w: WriteContext,
	roots: ReadonlyArray<CopyNode>
): ReadonlyArray<CopyNode> => {
	const nodes = new Map<
		string,
		{ readonly relation: RelationInfo; readonly fired: Map<CopyHop, Set<Copy>> }
	>()
	const fire = (relation: RelationInfo, fired: ReadonlyArray<FiredHop>): void => {
		const node = nodes.getOrInsertComputed(relation.name, () => ({ relation, fired: new Map() }))
		for (const f of fired) {
			const copies = node.fired.getOrInsertComputed(f.hop, () => new Set())
			for (const c of f.copies) {
				copies.add(c)
			}
		}
	}
	for (const root of roots) {
		fire(root.relation, root.fired)
	}
	const size = (): number =>
		[...nodes.values()].reduce(
			(n, node) => n + 1 + [...node.fired.values()].reduce((m, copies) => m + copies.size, 0),
			0
		)
	for (let grown = true; grown;) {
		const before = size()
		/** The member relations the fired hops copy into, by name, each with the columns they copy into it. */
		const into = new Map<
			string,
			{ readonly relation: RelationInfo; readonly from: Set<ColumnKey> }
		>()
		for (const node of nodes.values()) {
			for (const [hop, copies] of node.fired) {
				const member = into.getOrInsertComputed(hop.family.member.name, () => ({
					relation: hop.family.member,
					from: new Set()
				}))
				for (const c of copies) {
					member.from.add(columnKey(c.from))
				}
			}
		}
		for (const member of into.values()) {
			fire(
				member.relation,
				firedHops(
					w,
					member.relation.name,
					changesThrough(member.relation, (c) => member.from.has(columnKey(c))),
					[]
				)
			)
		}
		grown = size() !== before
	}
	return [...nodes.values()].map((node) => ({
		relation: node.relation,
		fired: (w.copies.get(node.relation.name) ?? []).flatMap((hop): ReadonlyArray<FiredHop> => {
			const fired = node.fired.get(hop)
			const copies = fired === undefined ? [] : hop.copies.filter((c) => fired.has(c))
			return isNonEmpty(copies) ? [{ hop, copies }] : []
		})
	}))
}

/**
 * Whether `copies`, copied into `relation`, feed a column its write's fired copy hops `fired` read of its rows
 * (`carriedOf`): one of those columns, or a field PostgreSQL generates from one (ir/copies.ts changesThrough). The
 * relation's rows as its write leaves them read those copies (`OwnerLeft`); no other copy into it changes what they hold.
 */
export const feeds = (
	relation: RelationInfo,
	fired: ReadonlyArray<FiredHop>,
	copies: ReadonlyArray<Copy>
): boolean => {
	const from = new Set(copies.map((c) => columnKey(c.from)))
	const changes = changesThrough(relation, (c) => from.has(columnKey(c)))
	return carriedOf(fired).some((c) => changes(c.column))
}

/** The copies the fired hops `fired` carry into the relation named `relation`. */
const copiesInto = (fired: ReadonlyArray<FiredHop>, relation: string): ReadonlyArray<Copy> =>
	fired.flatMap((f) => (f.hop.family.member.name === relation ? f.copies : []))

/**
 * The relations of a copy flow (`copyFlow`) in the order a statement reads them as their writes leave them
 * (`OwnerLeft`), each after every other relation whose copies into it feed a column its own fired hops carry (`feeds`),
 * else in the flow's order. Relations that copy into each other at columns that feed no copy back, R0 copying R1's
 * count into a column R0's hops never carry and R1 copying R0's field into one R1's never carry, are each read before
 * the other's copies are written into it. A column whose copy feeds its own copy back, in one relation or around
 * several, has no order: no fill order states one (ir/fill.ts), an internal compiler error.
 */
export const copyOrder = (flow: ReadonlyArray<CopyNode>): ReadonlyArray<CopyNode> => {
	const order: Array<CopyNode> = []
	const pending = [...flow]
	while (isNonEmpty(pending)) {
		const at = pending.findIndex(
			(e) => !pending.some((p) => feeds(e.relation, e.fired, copiesInto(p.fired, e.relation.name)))
		)
		const [next] = at < 0 ? [] : pending.splice(at, 1)
		if (next === undefined) {
			return defect(
				`copies of ${pending.map((n) => n.relation.name).join(", ")} whose columns copy into each other`
			)
		}
		order.push(next)
	}
	return order
}

/**
 * The arm of the members of the owners a fired copy hop's owner write changed (`CopyInto`) whose copies differ from the
 * owners' new values, at their keys.
 */
const copyArm = (
	w: WriteContext,
	supply: NameSupply,
	relation: RelationInfo,
	c: CopyInto
): KeyArm => {
	const name = relation.name
	const family = c.fired.hop.family
	const h = supply.relation(internal("copied owner source"))
	const m = supply.relation(internal("copied member"))
	return {
		held: { cte: c.changed.name, alias: h },
		hops: [
			{
				kind: "group",
				family,
				alias: m,
				at: (pair) => col(h, defined(c.changed.group[family.group.indexOf(pair)], "a copied key"))
			}
		],
		where: or(
			mapNonEmpty(c.fired.copies, (copy, i) =>
				not(
					factFieldEq(
						copy.type,
						col(m, installed(w, name, copy.from)),
						col(h, defined(c.changed.copies[i], "a copied value")),
						w.names
					)
				)
			)
		),
		key: storedKey(w, { kind: "key", relation }, m)
	}
}

/**
 * The source of `relation`'s one write of a statement (keyset.ts MergedSource) that the copies a fired hop's owner write
 * changed carry into it (`CopyInto`): its members whose copies differ from their owners' new values, each copy drawn at
 * its owner's.
 */
export const copySource = (
	w: WriteContext,
	supply: NameSupply,
	relation: RelationInfo,
	c: CopyInto
): MergedSource =>
	reachedSource(
		copyArm(w, supply, relation, c),
		new Map(
			c.fired.copies.map(
				(copy, i) => [columnKey(copy.from), defined(c.changed.copies[i], "a copied value")] as const
			)
		)
	)

/**
 * The rows a relation's copy write reads its members' new copies from (`copyWrite`): a CTE whose rows reach each member
 * at most once, at `keys`; each copy it sets, the member's column of `type` at the row's `value`; and the owners whose
 * members its region names.
 */
interface CopyHeld {
	readonly name: string
	readonly keys: NonEmptyReadonlyArray<HeldKey>
	readonly sets: NonEmptyReadonlyArray<{
		readonly column: string
		readonly type: ScalarType
		readonly value: string
	}>
	readonly owners: string
}

/** The rows one fired hop's owner write changed (`CopyInto`), each reaching its members at their group. */
const changedHeld = (w: WriteContext, relation: RelationInfo, c: CopyInto): CopyHeld => ({
	name: c.changed.name,
	keys: mapNonEmpty(c.fired.hop.family.group, (g, i) => ({
		field: g.member,
		column: defined(c.changed.group[i], "a copied key")
	})),
	sets: mapNonEmpty(c.fired.copies, (copy, i) => ({
		column: installed(w, relation.name, copy.from),
		type: copy.type,
		value: defined(c.changed.copies[i], "a copied value")
	})),
	owners: `${c.changed.name} holds`
})

/**
 * The members several fired hops' owner writes changed (`CopyInto`) reach, each once at its key, a CTE pushed onto
 * `ctes` (keyset.ts mergedSources): each copy any of them sets at the value of the first that draws it at the member.
 */
const sourcesHeld = (
	w: WriteContext,
	supply: NameSupply,
	ctes: Array<Cte>,
	relation: RelationInfo,
	into: NonEmptyReadonlyArray<CopyInto>
): CopyHeld => {
	const reaches = mapNonEmpty(into, (c) => ({
		copies: c.fired.copies,
		source: copySource(w, supply, relation, c)
	}))
	const cells = new Map<ColumnKey, MergedCell>()
	const sets = dedupeNonEmpty(
		flatMapNonEmpty(reaches, (r, i) =>
			mapNonEmpty(r.copies, (copy) => {
				const key = columnKey(copy.from)
				return cells.getOrInsertComputed(key, () => ({
					key,
					stored: installed(w, relation.name, copy.from),
					type: copy.type,
					by: [
						r.source,
						...reaches.slice(i + 1).flatMap((x) => (x.source.draws.has(key) ? [x.source] : []))
					],
					value: supply.column(internal("merged source value")),
					column: supply.column(internal("merged value"))
				}))
			})
		)
	)
	const keyset = mergedSources(
		w,
		supply,
		ctes,
		relation,
		mapNonEmpty(reaches, (r) => r.source),
		[],
		sets,
		undefined
	)
	return {
		name: keyset.name,
		keys: mapNonEmpty(relation.primaryFields, (f, i) => ({
			field: f,
			column: defined(keyset.columns[i], "a merged sources key")
		})),
		sets: mapNonEmpty(sets, (c) => ({ column: c.stored, type: c.type, value: c.column })),
		owners: `${into.map((c) => c.changed.name).join(" and ")} hold`
	}
}

/** The rows the fired hops into `relation` changed (`CopyInto`): one hop's at their group, several's at the member's key
 * (`CopyHeld`). */
const heldOf = (
	w: WriteContext,
	supply: NameSupply,
	ctes: Array<Cte>,
	relation: RelationInfo,
	into: NonEmptyReadonlyArray<CopyInto>
): CopyHeld => {
	const [first, ...rest] = into
	return isNonEmpty(rest)
		? sourcesHeld(w, supply, ctes, relation, into)
		: changedHeld(w, relation, first)
}

/** The update of `relation`'s members at the rows `held` holds (`copyWrite`), under the target's alias: each copy that
 * differs set to its owner's new value, `held` read under an alias of its own. */
const heldBody =
	(w: WriteContext, supply: NameSupply, relation: RelationInfo, held: CopyHeld) =>
	(m: string): UpdateBody => {
		const at = supply.relation(internal("copied owner row"))
		return {
			from: [cteRefAs(held.name, at)],
			where: and([
				...joinedAtKey(w, supply, relation.name, m, { name: held.name, at }, held.keys),
				or(
					mapNonEmpty(held.sets, (s) =>
						not(factFieldEq(s.type, col(m, s.column), col(at, s.value), w.names))
					)
				)
			]),
			set: mapNonEmpty(held.sets, (s): Assignment => ({
				column: s.column,
				value: col(at, s.value)
			}))
		}
	}

/**
 * The copy write of `relation` (see the header), a CTE pushed onto `ctes`: one UPDATE of its members at the rows the
 * fired hops into it changed (`CopyInto`, `CopyHeld`), each copy that differs set to its owner's new value.
 */
const copyWrite = (
	w: WriteContext,
	supply: NameSupply,
	ctes: Array<Cte>,
	relation: RelationInfo,
	into: NonEmptyReadonlyArray<CopyInto>
): void => {
	const name = relation.name
	const held = heldOf(w, supply, ctes, relation, into)
	const m = supply.relation(internal(`copied ${name}`))
	const b = heldBody(w, supply, relation, held)(m)
	ctes.push(
		cte(supply.relation(internal(`copy ${name}`)), {
			kind: "update",
			with: undefined,
			table: w.names.relation(name),
			alias: m,
			set: assignments(w.generation(name), m, b.set),
			from: b.from,
			where: b.where,
			returning: [],
			region: { kind: "rows", of: `the members of ${name} of the owners ${held.owners}` }
		})
	)
}

/**
 * The rows of `relation` the copies `into` it change, as they leave them, for the copy hops `fired` its copy write fires
 * (`OwnerLeft`): its members at the rows the copies that feed a column the hops carry changed (`feeds`), each copy at its
 * owner's new value; the others change no column the hops read.
 */
const copyLeft = (
	w: WriteContext,
	supply: NameSupply,
	ctes: Array<Cte>,
	relation: RelationInfo,
	fired: NonEmptyReadonlyArray<FiredHop>,
	into: ReadonlyArray<CopyInto>
): OwnerLeft => {
	const read = into.filter((c) => feeds(relation, fired, c.fired.copies))
	if (!isNonEmpty(read)) {
		return defect(`copies into ${relation.name} that fire its copies and feed none of them`)
	}
	return ownerLeft(
		w,
		supply,
		ctes,
		relation,
		fired,
		updatedRows(w, relation, heldBody(w, supply, relation, heldOf(w, supply, ctes, relation, read)))
	)
}

/**
 * The copy writes of an owner write read as `root` (see the header), each a CTE pushed onto `ctes`: each relation its
 * fired hops reach (`copyFlow`), read as its copies leave it after every relation whose copies feed it (`copyOrder`,
 * `copyLeft`), then written once, at the rows every write that copies into it changed (`copyWrite`). No copy write
 * updates a row another update of the statement may change: the statement's emission proves it (sql/regions.ts); a
 * copy back into the root's own relation, which its write already writes, is an internal compiler error.
 */
const copyWrites = (
	w: WriteContext,
	supply: NameSupply,
	ctes: Array<Cte>,
	root: OwnerLeft
): void => {
	const name = root.relation.name
	const flow = copyFlow(w, [{ relation: root.relation, fired: root.fired }])
	if (flow.some((n) => firesInto(n, name))) {
		defect(`copy writes of ${name} whose relations copy back into it`)
	}
	/** The copies into each relation the flow reaches, by its name. */
	const into = new Map<string, NonEmptyReadonlyArray<CopyInto>>()
	const fire = (left: OwnerLeft): void => {
		for (const f of left.fired) {
			const member = f.hop.family.member.name
			into.set(member, appendNonEmpty(into.get(member) ?? [], copyInto(w, supply, ctes, left, f)))
		}
	}
	fire(root)
	const [, ...reached] = flow
	const order = copyOrder(reached)
	for (const node of order) {
		const fired = node.fired
		if (isNonEmpty(fired)) {
			fire(copyLeft(w, supply, ctes, node.relation, fired, into.get(node.relation.name) ?? []))
		}
	}
	for (const node of order) {
		const relation = node.relation
		copyWrite(
			w,
			supply,
			ctes,
			relation,
			defined(into.get(relation.name), `the copies into ${relation.name}`)
		)
	}
}

/**
 * A fired copy hop's owner rows a write changed (`changedOf`), which its member relation's one update of the statement
 * reads its members' new copies from, at their groups (write/family/removals.ts mergedWrite).
 */
export interface CopyInto {
	readonly fired: FiredHop
	readonly changed: Changed
}

/** The owner rows `left` holds that its write changes at a column the fired hop carries, a CTE pushed onto `ctes`
 * (`CopyInto`). */
export const copyInto = (
	w: WriteContext,
	supply: NameSupply,
	ctes: Array<Cte>,
	left: OwnerLeft,
	fired: FiredHop
): CopyInto => ({
	fired,
	changed: changedOf(w, supply, ctes, left, fired.hop.family, fired.copies)
})
