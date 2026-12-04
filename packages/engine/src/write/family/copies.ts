/**
 * A family's owner copies as grizzle writes them: a member holds a copy of a column of its owner along the family's owner
 * axis, and a write that changes that column on a stored owner writes the copies of its stored members itself, in the
 * statement that changes it. No foreign key writes a row: the owner axis
 * is a containment of each member's group and copies in its owner's key and their sources (laws/model/plan.ts
 * `#ownerCopies`), held by its row probes where a write changes its target, so a write that leaves a copy stale, a
 * direct UPDATE of an owner among them, is refused at COMMIT, and every writer is held.
 *
 * A statement that changes owner rows returns, from its own data-modifying CTE, each row's key and the columns its
 * owner axes carry, before and after (`OwnerWrite`). The copy write reads the rows whose carried columns changed, once
 * (`changed`), and updates their members' copies at those rows' keys, by one UPDATE of each member relation the write's
 * copies reach (`copyWrites`):
 *
 *   changed AS (SELECT <key>, <new carried> FROM <write> WHERE (<old carried>) <> (<new carried>)),
 *   copied AS (UPDATE <member> AS m SET <copy> = changed.<carried>, ... FROM changed
 *              WHERE m.<group> = changed.<key> AND m.<group> = ANY (ARRAY(SELECT DISTINCT <key> FROM changed))
 *                AND (m.<copy>, ...) <> (changed.<carried>, ...)
 *              RETURNING <what the member's own owner axes carry, after and before>)
 *
 * reaching the members through the family's key, (group, index), whose index leads with the group (write/probe.ts
 * joinedAtKey), each written owner's members once: the rows it writes are at most the members of the owners whose
 * carried columns the statement changed, and the pages it reads are linear in them. A member that is itself an owner
 * whose axis carries a copy the update changed hands its own RETURNING on to its members' copies in turn, however long
 * the chain, each relation a CTE of the one statement. A relation the write's copies reach along two axes, or through two
 * relations, is updated once, after every relation whose write copies into it (`copyFlow`, `copyOrder`), at the members
 * any of them reaches, each once, by one GROUP BY of their changed rows at its key (write/family/keyset.ts
 * mergedSources). Each copy write states its rows (sql/ast.ts UpdateRegion), the members of the owners it read, which no
 * proof holds apart from another update of their relation, so a statement that also updates them otherwise is an
 * internal compiler error at its emission (sql/regions.ts): no row is updated twice.
 *
 * A family's own members whose copies read a column its own edit writes on the owner, its count or an end, a settled
 * copy (ir/fill.ts GroupStart `whole`), are no copy write's: the family's statement draws every member of such a group
 * whole, at the recounted value, beside the recount (write/family/additions.ts, removals.ts), so its own update of the
 * row writes the copy.
 */
import { defect, defined } from "@bjornpagen/grizzle-text/base/invariant"
import {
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
	type NativeColumn,
	type RelationInfo
} from "#compiler/ir/law.ts"
import type { ScalarType } from "#compiler/ir/scalar.ts"
import type { Assignment, Cte, Expr, Target } from "#compiler/sql/ast.ts"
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
	storedKey
} from "#compiler/write/family/keyset.ts"
import type { WriteContext } from "#compiler/write/insert/statement.ts"
import { type HeldKey, installed, joinedAtKey } from "#compiler/write/probe.ts"

/** One copy an owner axis carries (ir/copies.ts). */
type Copy = CopyHop["copies"][number]

/** The owner columns a relation's copy hops read of its rows: each hop's group's owner fields and its copies' sources. */
const carriedOf = (
	hops: ReadonlyArray<CopyHop>
): ReadonlyArray<{ readonly key: ColumnKey; readonly column: NativeColumn }> => {
	const out = new Map<ColumnKey, NativeColumn>()
	for (const hop of hops) {
		for (const g of hop.family.group) {
			out.set(columnKeyOf(g.owner.name), { kind: "field", field: g.owner })
		}
		for (const c of hop.copies) {
			out.set(columnKey(c.to), c.to)
		}
	}
	return [...out].map(([key, column]) => ({ key, column }))
}

/**
 * A statement's write of a relation's rows as its copy hops read it: the CTE whose RETURNING holds, by column key, each
 * written row's value of every column the relation's hops read after the write (`fresh`) and before it (`old`).
 */
export interface OwnerWrite {
	readonly relation: RelationInfo
	readonly cte: string
	readonly fresh: ReadonlyMap<ColumnKey, string>
	readonly old: ReadonlyMap<ColumnKey, string>
}

/**
 * The RETURNING a data-modifying CTE of `relation` adds for its copy hops: each column the hops read, after the write and
 * before (new and old; old is NULL on a row an INSERT inserts, which no stored member copies yet), and the OwnerWrite its
 * CTE then is; none where no hop carries a copy from the relation, or `changes` holds of no copy's source, a column the
 * statement never changes.
 */
export const copyReturning = (
	w: WriteContext,
	supply: NameSupply,
	relation: RelationInfo,
	changes: (column: NativeColumn) => boolean
): CopyReturning | undefined => {
	const hops = (w.copies.get(relation.name) ?? []).filter((h) =>
		h.copies.some((c) => changes(c.to))
	)
	if (!isNonEmpty(hops)) {
		return undefined
	}
	return returningOf(w, supply, relation, carriedOf(hops))
}

/** A data-modifying CTE's RETURNING for its relation's copy hops, and the OwnerWrite its CTE then is (`copyReturning`). */
export interface CopyReturning {
	readonly returning: ReadonlyArray<Target>
	readonly write: (cteName: string) => OwnerWrite
}

/** The RETURNING of `carried`, each column after the write and before (`copyReturning`). */
const returningOf = (
	w: WriteContext,
	supply: NameSupply,
	relation: RelationInfo,
	carried: ReadonlyArray<{ readonly key: ColumnKey; readonly column: NativeColumn }>
): CopyReturning => {
	const fresh = new Map(carried.map((c) => [c.key, supply.column(internal("copied new"))] as const))
	const old = new Map(carried.map((c) => [c.key, supply.column(internal("copied old"))] as const))
	const at = (key: ColumnKey, side: "new" | "old"): string =>
		defined((side === "new" ? fresh : old).get(key), `the carried column ${key}`)
	return {
		returning: carried.flatMap((c) =>
			(["new", "old"] as const).map((side) =>
				targetAs(
					{ kind: "returning", side, column: installed(w, relation.name, c.column) },
					at(c.key, side)
				)
			)
		),
		write: (cteName) => ({ relation, cte: cteName, fresh, old })
	}
}

/** The owner rows a write changed at a column a hop carries (`changedOf`): the CTE, each row's key, its carried values. */
export interface Changed {
	readonly name: string
	readonly group: NonEmptyReadonlyArray<string>
	readonly copies: NonEmptyReadonlyArray<string>
}

/**
 * The owner rows `write` changed at a column of `copies`, a hop of `family` carries: each one's key and its carried
 * values after, a CTE pushed onto `ctes`.
 */
const changedOf = (
	w: WriteContext,
	supply: NameSupply,
	ctes: Array<Cte>,
	write: OwnerWrite,
	family: Family,
	copies: NonEmptyReadonlyArray<Copy>
): Changed => {
	const owner = write.relation.name
	const ownerColumn = (key: ColumnKey, side: "new" | "old"): string =>
		defined(
			(side === "new" ? write.fresh : write.old).get(key),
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
					[cteRefAs(write.cte, c0)],
					or(moved)
				)
			)
		)
	)
	return changed
}

/** A copy hop a write of its owner's rows fires: the hop, and its copies whose owner column the write may change. */
export interface FiredHop {
	readonly hop: CopyHop
	readonly copies: NonEmptyReadonlyArray<Copy>
}

/**
 * The copy hops of `owner` but `drawn`'s, whose members the statement draws whole itself, that a write of its rows which
 * returns the owner columns `carried` holds of fires, in the schema's order, each with its copies whose owner column the
 * write returns.
 */
const firedOf = (
	w: WriteContext,
	owner: string,
	carried: (key: ColumnKey) => boolean,
	drawn: ReadonlyArray<Family>
): ReadonlyArray<FiredHop> => {
	const drawnKeys = new Set(drawn.map((f) => familyKey(f.id)))
	return (w.copies.get(owner) ?? []).flatMap((hop): ReadonlyArray<FiredHop> => {
		if (drawnKeys.has(familyKey(hop.family.id))) {
			return []
		}
		const copies = hop.copies.filter((c) => carried(columnKey(c.to)))
		return isNonEmpty(copies) ? [{ hop, copies }] : []
	})
}

/**
 * The copy hops of `owner` but `drawn`'s, whose members the statement draws whole itself, that a write which may change
 * the owner's columns `changes` holds of fires, in the schema's order, each with the copies it writes: as `copyWrites`
 * fires them of the write `copyReturning` returns, every copy whose owner column some hop with a copy `changes` holds
 * of carries.
 */
export const firedHops = (
	w: WriteContext,
	owner: string,
	changes: (column: NativeColumn) => boolean,
	drawn: ReadonlyArray<Family>
): ReadonlyArray<FiredHop> => {
	const carried = new Set(
		carriedOf((w.copies.get(owner) ?? []).filter((h) => h.copies.some((c) => changes(c.to)))).map(
			(c) => c.key
		)
	)
	return firedOf(w, owner, (key) => carried.has(key), drawn)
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
 * The relations of a copy flow (`copyFlow`) in the order a statement writes them, each after every other relation whose
 * write copies into it, else in the flow's order: a relation reached from an owner and from a member of that owner that
 * copies it, R2 of R0 and of R1 where R1 copies R0 (see the header), is written after R1, at every member either
 * reaches. None where the flow's relations copy into each other, which no order of one write a relation runs.
 */
export const copyOrder = (flow: ReadonlyArray<CopyNode>): ReadonlyArray<CopyNode> | undefined => {
	const order: Array<CopyNode> = []
	const pending = [...flow]
	while (isNonEmpty(pending)) {
		const at = pending.findIndex(
			(e) => !pending.some((p) => p !== e && firesInto(p, e.relation.name))
		)
		const [next] = at < 0 ? [] : pending.splice(at, 1)
		if (next === undefined) {
			return undefined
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
 * The rows a relation's copy write reads its members' new copies from (`copyWrite`): a CTE, read as `at`, whose rows
 * reach each member at most once, at `keys`; each copy it sets, the member's column of `type` at the row's `value`; and
 * the owners whose members its region names.
 */
interface CopyHeld {
	readonly name: string
	readonly at: string
	readonly keys: NonEmptyReadonlyArray<HeldKey>
	readonly sets: NonEmptyReadonlyArray<{
		readonly column: string
		readonly type: ScalarType
		readonly value: string
	}>
	readonly owners: string
}

/** The rows one fired hop's owner write changed (`CopyInto`), each reaching its members at their group. */
const changedHeld = (
	w: WriteContext,
	supply: NameSupply,
	relation: RelationInfo,
	c: CopyInto
): CopyHeld => ({
	name: c.changed.name,
	at: supply.relation(internal("copied owner row")),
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
		at: supply.relation(internal("copied sources row")),
		keys: mapNonEmpty(relation.primaryFields, (f, i) => ({
			field: f,
			column: defined(keyset.columns[i], "a merged sources key")
		})),
		sets: mapNonEmpty(sets, (c) => ({ column: c.stored, type: c.type, value: c.column })),
		owners: `${into.map((c) => c.changed.name).join(" and ")} hold`
	}
}

/**
 * The copy write of `relation` (see the header), a CTE pushed onto `ctes`: one UPDATE of its members at the rows the
 * fired hops into it changed (`CopyInto`), one hop's at their group, several's at the member's key (`CopyHeld`), each
 * copy that differs set to its owner's new value; and the OwnerWrite its RETURNING then is, where it may change a column
 * one of its own hops copies; none otherwise.
 */
const copyWrite = (
	w: WriteContext,
	supply: NameSupply,
	ctes: Array<Cte>,
	relation: RelationInfo,
	into: NonEmptyReadonlyArray<CopyInto>
): OwnerWrite | undefined => {
	const name = relation.name
	const m = supply.relation(internal(`copied ${name}`))
	const [first, ...rest] = into
	const held = isNonEmpty(rest)
		? sourcesHeld(w, supply, ctes, relation, into)
		: changedHeld(w, supply, relation, first)
	const next = copyReturning(
		w,
		supply,
		relation,
		changesThrough(relation, (column) =>
			into.some((c) => c.fired.copies.some((x) => columnKey(x.from) === columnKey(column)))
		)
	)
	const update = supply.relation(internal(`copy ${name}`))
	ctes.push(
		cte(update, {
			kind: "update",
			with: undefined,
			table: w.names.relation(name),
			alias: m,
			set: assignments(
				w.generation(name),
				m,
				mapNonEmpty(held.sets, (s): Assignment => ({
					column: s.column,
					value: col(held.at, s.value)
				}))
			),
			from: [cteRefAs(held.name, held.at)],
			where: and([
				...joinedAtKey(w, supply, name, m, { name: held.name, at: held.at }, held.keys),
				or(
					mapNonEmpty(held.sets, (s) =>
						not(factFieldEq(s.type, col(m, s.column), col(held.at, s.value), w.names))
					)
				)
			]),
			returning: next?.returning ?? [],
			region: { kind: "rows", of: `the members of ${name} of the owners ${held.owners}` }
		})
	)
	return next?.write(update)
}

/**
 * The copy writes of an owner write (see the header), each a CTE pushed onto `ctes`: each relation its copy hops but
 * `drawn`'s, whose members the statement draws whole itself, reach (`copyFlow`), written once, in the flow's order
 * (`copyOrder`), after every relation whose write copies into it, at the rows those writes changed (`copyWrite`). No
 * copy write updates a row another update of the statement may change: the statement's emission proves it
 * (sql/regions.ts).
 */
export const copyWrites = (
	w: WriteContext,
	supply: NameSupply,
	ctes: Array<Cte>,
	write: OwnerWrite,
	drawn: ReadonlyArray<Family>
): void => {
	const root = write.relation.name
	const flow = copyFlow(w, [
		{ relation: write.relation, fired: firedOf(w, root, (key) => write.fresh.has(key), drawn) }
	])
	const order = copyOrder(flow)
	if (order === undefined || flow.some((n) => firesInto(n, root))) {
		defect(`copy writes of ${root} whose relations copy into each other`)
	}
	/** Each written relation's write, by its name: the CTE its copies read, none where it carries no copy on. */
	const writes = new Map<string, OwnerWrite | undefined>([[root, write]])
	for (const { relation } of order) {
		const from = order.flatMap((source) =>
			source.fired.flatMap((fired) =>
				fired.hop.family.member.name === relation.name
					? [{ source: source.relation.name, fired }]
					: []
			)
		)
		if (isNonEmpty(from)) {
			writes.set(
				relation.name,
				copyWrite(
					w,
					supply,
					ctes,
					relation,
					mapNonEmpty(from, (e) =>
						copyInto(
							w,
							supply,
							ctes,
							defined(writes.get(e.source), `the write of ${e.source}, which fires copies`),
							e.fired
						)
					)
				)
			)
		}
	}
}

/**
 * The copies a family statement's update in place of a member relation's rows carries on into the members of the
 * families those rows own (`copyReturning`): over the columns its SET assigns, by their installed names.
 */
export const memberCopies = (
	w: WriteContext,
	supply: NameSupply,
	relation: RelationInfo,
	set: ReadonlyArray<Assignment>
): ReturnType<typeof copyReturning> => {
	const assigned = new Set(set.map((a) => a.column))
	return copyReturning(
		w,
		supply,
		relation,
		changesThrough(relation, (c) => assigned.has(installed(w, relation.name, c)))
	)
}

/**
 * The RETURNING an update of `relation` adds for the copy hops it fires (`FiredHop`): each hop's group's owner fields and
 * each fired copy's owner column, after the write and before, and the OwnerWrite its CTE then is.
 */
export const firedReturning = (
	w: WriteContext,
	supply: NameSupply,
	relation: RelationInfo,
	fired: NonEmptyReadonlyArray<FiredHop>
): CopyReturning => {
	const out = new Map<ColumnKey, NativeColumn>()
	for (const f of fired) {
		for (const g of f.hop.family.group) {
			out.set(columnKeyOf(g.owner.name), { kind: "field", field: g.owner })
		}
		for (const c of f.copies) {
			out.set(columnKey(c.to), c.to)
		}
	}
	return returningOf(
		w,
		supply,
		relation,
		[...out].map(([key, column]) => ({ key, column }))
	)
}

/**
 * A fired copy hop's owner rows a write changed (`changedOf`), which its member relation's one update of the statement
 * reads its members' new copies from, at their groups (write/family/removals.ts mergedWrite).
 */
export interface CopyInto {
	readonly fired: FiredHop
	readonly changed: Changed
}

/** The owner rows `write` changed at a column the fired hop carries, a CTE pushed onto `ctes` (`CopyInto`). */
export const copyInto = (
	w: WriteContext,
	supply: NameSupply,
	ctes: Array<Cte>,
	write: OwnerWrite,
	fired: FiredHop
): CopyInto => ({
	fired,
	changed: changedOf(w, supply, ctes, write, fired.hop.family, fired.copies)
})
