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
 * (`changed`), and updates their members' copies at those rows' keys, by one UPDATE of the member relation per owner axis
 * (`copyWrites`):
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
 * the chain, each relation a CTE of the one statement. Each copy write states its rows (sql/ast.ts UpdateRegion), the
 * members of the owners it read, which no proof holds apart from another update of their relation, so a statement that
 * also updates them otherwise is an internal compiler error at its emission (sql/regions.ts): no row is updated twice.
 *
 * A family's own members whose copies read a column its own edit writes on the owner, its count or an end, a settled
 * copy (ir/fill.ts GroupStart `whole`), are no copy write's: the family's statement draws every member of such a group
 * whole, at the recounted value, beside the recount (write/family/additions.ts, removals.ts), so its own update of the
 * row writes the copy.
 */
import { defined } from "@bjornpagen/grizzle-text/base/invariant"
import {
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
import type { WriteContext } from "#compiler/write/insert/statement.ts"
import { installed, joinedAtKey } from "#compiler/write/probe.ts"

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

/**
 * The copy writes of an owner write (see the header), each a CTE pushed onto `ctes`: for each of its relation's copy
 * hops but `drawn`'s, whose members the statement draws whole itself, the rows whose carried columns the write changed,
 * and the UPDATE of their members' copies there, then the copy writes of that UPDATE in turn. No copy write updates a row another update of the
 * statement may change: the statement's emission proves it (sql/regions.ts).
 */
export const copyWrites = (
	w: WriteContext,
	supply: NameSupply,
	ctes: Array<Cte>,
	write: OwnerWrite,
	drawn: ReadonlyArray<Family>
): void => {
	const owner = write.relation.name
	const drawnKeys = new Set(drawn.map((f) => familyKey(f.id)))
	const freshAt = (key: ColumnKey): string | undefined => write.fresh.get(key)
	for (const hop of w.copies.get(owner) ?? []) {
		const family = hop.family
		if (drawnKeys.has(familyKey(family.id))) {
			continue
		}
		const copies = hop.copies.filter((c) => freshAt(columnKey(c.to)) !== undefined)
		if (!isNonEmpty(copies)) {
			continue
		}
		const member = family.member
		const name = member.name
		/** The owner rows the write changed at a column the hop carries: each one's key and its carried values after. */
		const changed = changedOf(w, supply, ctes, write, family, copies)
		const m = supply.relation(internal(`copied ${name}`))
		const c1 = supply.relation(internal("copied owner row"))
		const value = (i: number): Expr => col(c1, defined(changed.copies[i], "a copied value"))
		const next = copyReturning(
			w,
			supply,
			member,
			changesThrough(member, (column) =>
				copies.some((c) => columnKey(c.from) === columnKey(column))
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
					mapNonEmpty(copies, (c, i): Assignment => ({
						column: installed(w, name, c.from),
						value: value(i)
					}))
				),
				from: [cteRefAs(changed.name, c1)],
				where: and([
					...joinedAtKey(
						w,
						supply,
						name,
						m,
						{ name: changed.name, at: c1 },
						mapNonEmpty(family.group, (g, i) => ({
							field: g.member,
							column: defined(changed.group[i], "a copied key")
						}))
					),
					or(
						mapNonEmpty(copies, (c, i) =>
							not(factFieldEq(c.type, col(m, installed(w, name, c.from)), value(i), w.names))
						)
					)
				]),
				returning: next?.returning ?? [],
				region: { kind: "rows", of: `the members of ${name} of the owners ${changed.name} holds` }
			})
		)
		if (next !== undefined) {
			copyWrites(w, supply, ctes, next.write(update), [])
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

/** A copy hop a write of its owner's rows fires: the hop, and its copies whose owner column the write may change. */
export interface FiredHop {
	readonly hop: CopyHop
	readonly copies: NonEmptyReadonlyArray<Copy>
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
	const hops = w.copies.get(owner) ?? []
	const carried = new Set(
		carriedOf(hops.filter((h) => h.copies.some((c) => changes(c.to)))).map((c) => c.key)
	)
	const drawnKeys = new Set(drawn.map((f) => familyKey(f.id)))
	return hops.flatMap((hop): ReadonlyArray<FiredHop> => {
		if (drawnKeys.has(familyKey(hop.family.id))) {
			return []
		}
		const copies = hop.copies.filter((c) => carried.has(columnKey(c.to)))
		return isNonEmpty(copies) ? [{ hop, copies }] : []
	})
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
