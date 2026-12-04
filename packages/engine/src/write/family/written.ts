/**
 * What every family write statement shares (write/family/additions.ts, write/family/removals.ts): the parts its rows
 * are read as, each part's rows behind its tag; the facts a member slot carries, read from its arrays; and the small
 * builders of the SQL the two write in common.
 */
import { maxOf } from "@bjornpagen/grizzle-text/base/array"
import { defect, defined } from "@bjornpagen/grizzle-text/base/invariant"
import {
	appendNonEmpty,
	isNonEmpty,
	mapNonEmpty,
	type NonEmptyReadonlyArray
} from "@bjornpagen/grizzle-text/base/nonempty"
import type { ConstraintName, StoredRelationName } from "#compiler/core/ids.ts"
import { factFieldEq, typedEq } from "#compiler/ir/compare.ts"
import { changesThrough } from "#compiler/ir/copies.ts"
import type { Family } from "#compiler/ir/family.ts"
import type { FillColumn } from "#compiler/ir/fill.ts"
import {
	type LawField,
	type NativeColumn,
	type RelationInfo,
	type ColumnKey,
	columnKey,
	columnKeyOf,
	familyKey
} from "#compiler/ir/law.ts"
import type { Heading } from "#compiler/ir/rel.ts"
import type { ScalarType } from "#compiler/ir/scalar.ts"
import {
	arraysSource,
	relationColumns,
	unchecked,
	type WriteParams
} from "#compiler/lower/conservative/context.ts"
import type { WriteParamSlot } from "#compiler/lower/conservative/types.ts"
import type {
	Assignment,
	Cte,
	EmittedSql,
	Expr,
	FromItem,
	Select,
	SetArm,
	UpdateRegion
} from "#compiler/sql/ast.ts"
import {
	and,
	arrays,
	asc,
	binary,
	call,
	col,
	countStar,
	cte,
	cteRef,
	cteRefAs,
	gt,
	lit,
	not,
	or,
	provedCore,
	select,
	target,
	targetAs,
	types,
	unionAll,
	windowOf
} from "#compiler/sql/build.ts"
import { emitText, type Emitting } from "#compiler/sql/emit.ts"
import { assignments } from "#compiler/sql/generation.ts"
import { internal, namedBody, type NameSupply } from "#compiler/sql/naming.ts"
import { copyReturning, copyWrites } from "#compiler/write/family/copies.ts"
import {
	type MergedCell,
	type MergedSource,
	mergedSources,
	storedKey,
	tableAs,
	written
} from "#compiler/write/family/keyset.ts"
import {
	type GroupState,
	type PerGroup,
	type ScanRows,
	type Scanned,
	scanOf,
	type Shaped,
	writeLowering
} from "#compiler/write/family/scan.ts"
import { endColumns } from "#compiler/write/family/statements.ts"
import type { MemberSlot } from "#compiler/write/frontend/compile.ts"
import {
	type DeleteResult,
	type InsertResult,
	keyFirst,
	type ReturnedColumn,
	returnedColumn,
	returnedRows,
	type WriteContext,
	factHeading
} from "#compiler/write/insert/statement.ts"
import { bound, type HeldKey, installed, joinedAtKey, probeKey } from "#compiler/write/probe.ts"
import type { PutResult } from "#compiler/write/put/statement.ts"

/** An update's rows: each fact after the update and before, a put's update's result. */
type UpdateResult = Extract<PutResult, { readonly kind: "update" }>

/** One part of a family write's rows: the relation its rows are facts of, what they mean, and how many columns they hold
 * behind their tag. */
export interface FamilyPart {
	readonly relation: StoredRelationName
	readonly result: InsertResult | DeleteResult | UpdateResult
	/** Whether its rows are facts of its relation, or owners' keys, counts and ends alone, a recount's. */
	readonly rows: "facts" | "counts"
	readonly width: number
}

/** A family write as one statement: its AST and text, its placeholders, its rows' parts, in tag order, and the
 * data-modifying CTE each part's rows are read from, a read-back riding the statement reads its delta from
 * (write/program/compile.ts ridingFamily), and the width every arm is padded to. */
export interface FamilyWriteSql {
	readonly ast: Select
	readonly sql: EmittedSql
	readonly params: ReadonlyArray<WriteParamSlot>
	readonly parts: NonEmptyReadonlyArray<FamilyPart>
	readonly returnings: NonEmptyReadonlyArray<FamilyReturning>
	readonly width: number
	/** Its AST's CTEs and arms, which a riding read-back's parts follow. */
	readonly ctes: NonEmptyReadonlyArray<Cte>
	readonly arms: NonEmptyReadonlyArray<SetArm>
}

/** A data-modifying CTE's returned columns and the part they are. */
export interface FamilyReturning {
	readonly cte: string
	readonly columns: ReadonlyArray<ReturnedColumn>
	readonly relation: StoredRelationName
	readonly result: FamilyPart["result"]
	readonly rows: FamilyPart["rows"]
}

/** Each of `fields` read as `left` equal to it read as `right`, at its type, one equality each: the conjunction an index
 * over the fields serves. */
export const fieldsEq = (
	w: WriteContext,
	fields: NonEmptyReadonlyArray<LawField>,
	left: (field: LawField) => Expr,
	right: (field: LawField) => Expr
): Expr => and(mapNonEmpty(fields, (f) => typedEq(f.type, left(f), right(f), w.names)))

/** `row_number() OVER (PARTITION BY ... ORDER BY ...)`. */
export const rowNumber = (partition: ReadonlyArray<Expr>, order: ReadonlyArray<Expr>): Expr => ({
	...call("row_number", []),
	over: windowOf(partition, order.map(asc))
})

/** `count(*) OVER (PARTITION BY ...)`. */
export const countOver = (partition: ReadonlyArray<Expr>): Expr => ({
	...countStar(),
	over: windowOf(partition, [])
})

/** A CTE's name and one fresh column name per key. */
export const shapedCte = (
	supply: NameSupply,
	purpose: string,
	keys: ReadonlyArray<ColumnKey>
): Shaped => ({
	name: supply.relation(internal(purpose)),
	columns: new Map(keys.map((k) => [k, supply.column(internal(purpose))] as const))
})

/** The column a shape holds `key` under. */
export const columnAt = (shape: Shaped, key: ColumnKey): string =>
	defined(shape.columns.get(key), `the column ${key} of ${shape.name}`)

/** The fact columns a family write returns of `relation`: every field, key first. */
const factColumns = (relation: RelationInfo): Heading => factHeading(keyFirst(relation))

/** An inserted facts' result, as a family statement's inserts are read, its INSERT gated on the objects `unseen` names
 * (InsertResult `unseen`). */
export const insertedResult = (
	relation: RelationInfo,
	unseen: ReadonlyArray<ConstraintName>
): InsertResult => ({
	kind: "insert",
	relation: relation.name,
	variant: "family",
	of: "insert",
	proposes: "every",
	columns: factColumns(relation),
	fields: keyFirst(relation).map((f) => f.name),
	key: relation.primaryKey,
	unseen
})

/** A deletion's result: the facts it removed, every field, key first. */
export const deletedResult = (relation: RelationInfo): DeleteResult => ({
	kind: "delete",
	relation: relation.name,
	mode: "exact",
	columns: factColumns(relation),
	fields: keyFirst(relation).map((f) => f.name),
	key: relation.primaryKey
})

/** An update's result at `fields`, the key's first: each row's values there after the update and before. */
export const updatedResult = (
	relation: RelationInfo,
	fields: NonEmptyReadonlyArray<LawField>
): UpdateResult => {
	const columns = factHeading(fields)
	return {
		kind: "update",
		relation: relation.name,
		columns: [...columns, ...columns],
		fields: fields.map((f) => f.name),
		key: relation.primaryKey,
		old: fields.length
	}
}

/**
 * The owner fields a recount returns: the owner's key, then each recounted family's count and ends, each once, the
 * columns it sets: a member's writer holds SELECT on no other column of its owner.
 */
export const recountFields = (
	owner: RelationInfo,
	families: ReadonlyArray<Family>
): NonEmptyReadonlyArray<LawField> => {
	const out: [LawField, ...Array<LawField>] = [...owner.primaryFields]
	for (const family of families) {
		for (const f of [family.count, ...endColumns(family)]) {
			if (!out.some((g) => g.name === f.name)) {
				out.push(f)
			}
		}
	}
	return out
}

/** The RETURNING of an update's rows at `fields`, after and before, and the columns the statement returns them as. */
export const updateReturning = (
	w: WriteContext,
	supply: NameSupply,
	relation: RelationInfo,
	fields: NonEmptyReadonlyArray<LawField>,
	cteName: string
): {
	readonly returning: ReadonlyArray<ReturnType<typeof targetAs>>
	readonly columns: ReadonlyArray<ReturnedColumn>
} => {
	const fresh = fields.map((f) => ({ field: f, alias: supply.column(internal("updated new")) }))
	const old = fields.map((f) => ({ field: f, alias: supply.column(internal("updated old")) }))
	return {
		returning: [
			...fresh.map((p) =>
				targetAs(
					{ kind: "returning", side: "new", column: w.names.column(relation.name, p.field.name) },
					p.alias
				)
			),
			...old.map((p) =>
				targetAs(
					{ kind: "returning", side: "old", column: w.names.column(relation.name, p.field.name) },
					p.alias
				)
			)
		],
		columns: [...fresh, ...old].map((p) =>
			returnedColumn(col(cteName, p.alias), p.field.type, p.alias)
		)
	}
}

/** A statement's reader of member slots' facts: each slot's CTE, pushed onto the statement's CTEs at its first read and
 * shared by every later one (`slotFacts`). */
export type SlotReader = (relation: string, slot: MemberSlot) => Shaped

/** A reader of the member slots of the statement whose CTEs are `ctes`, each slot's facts read once. */
export const slotReader = (w: WriteContext, supply: NameSupply, ctes: Array<Cte>): SlotReader => {
	const read = new Map<MemberSlot["slot"], Shaped>()
	return (relation, slot) => {
		const known = read.get(slot.slot)
		if (known !== undefined) {
			return known
		}
		const facts = slotFacts(w, supply, ctes, relation, slot)
		read.set(slot.slot, facts)
		return facts
	}
}

/**
 * The facts of a member slot as a CTE: each field of its heading, read from the slot's arrays and cast into its column's
 * type as a write stores it, by key.
 */
const slotFacts = (
	w: WriteContext,
	supply: NameSupply,
	ctes: Array<Cte>,
	relation: string,
	slot: MemberSlot
): Shaped => {
	const heading = slot.heading
	const origin = { kind: "param", param: slot.slot } as const
	const slots = w.cx.member(
		slot.slot,
		relation,
		() =>
			relationColumns(
				heading,
				() => supply.column(origin),
				(t) => w.cx.baseTypeRef(t),
				unchecked
			),
		`a family write of ${relation}`
	)
	const raw = supply.relation(origin)
	const arrayColumn = new Map(slots[0].columns.map((c) => [c.name, c.definition.name] as const))
	const facts = shapedCte(
		supply,
		"slot fact",
		heading.map((c) => columnKeyOf(c.name))
	)
	ctes.push(
		cte(
			facts.name,
			select(
				provedCore(
					"input",
					heading.map((c) =>
						targetAs(
							written(w, col(raw, defined(arrayColumn.get(c.name), "a slot's array")), c.type),
							columnAt(facts, columnKeyOf(c.name))
						)
					),
					[arrays(arraysSource(slots), raw)],
					undefined
				)
			)
		)
	)
	return facts
}

/**
 * The statement of `ctes` whose rows are each returning's rows behind its tag, its position among them, padded with
 * empty texts to the widest (program/single.ts), so the outcome reads each part's rows as a family statement's.
 */
export const taggedRows = (
	supply: NameSupply,
	ctes: Array<Cte>,
	returnings: NonEmptyReadonlyArray<FamilyReturning>,
	params: WriteParams,
	binding: Emitting
): FamilyWriteSql => {
	const width = maxOf(
		returnings.map((r) => r.columns.length),
		0
	)
	const arms = mapNonEmpty(returnings, (r, tag): SetArm => {
		const rows = returnedRows("keyed", r.columns, [cteRef(r.cte)], undefined)
		const partName = supply.relation(internal("family write part"))
		const partColumns = r.columns.map(() => supply.column(internal("family write part column")))
		ctes.push(cte(partName, namedBody(rows, partColumns)))
		return provedCore(
			"keyed",
			[
				target(lit.int(tag, types.integer)),
				...partColumns.map((c) => target(col(partName, c))),
				...Array.from({ length: width - partColumns.length }, () =>
					target(lit.text("", types.text))
				)
			],
			[cteRef(partName)],
			undefined
		)
	})
	const [firstCte, ...restCtes] = ctes
	if (firstCte === undefined) {
		defect("a family write of no CTE")
	}
	const ast: Select = {
		...select(unionAll("disjoint", arms)),
		with: { recursive: false, ctes: [firstCte, ...restCtes] }
	}
	return {
		ast,
		sql: emitText(ast, supply.map(), binding),
		params: Object.freeze([...params.slots]),
		parts: mapNonEmpty(returnings, (r) => ({
			relation: r.relation,
			result: r.result,
			rows: r.rows,
			width: r.columns.length
		})),
		returnings,
		width,
		ctes: [firstCte, ...restCtes],
		arms
	}
}

/**
 * The groups of a family a statement draws from a slot on, one row each (`seamUpdate`): its group columns, in the
 * family's group order, the first slot it draws, its count where it draws no member, and its count as the statement
 * leaves it.
 */
interface SeamGroups {
	readonly name: string
	readonly group: NonEmptyReadonlyArray<string>
	readonly first: string
	readonly count: string
}

/**
 * One family's seams a statement sets (`seamUpdate`): its groups, and which of their rows stand for their group, read
 * as their alias, none where every row does.
 */
export interface Seam {
	readonly family: Family
	readonly groups: SeamGroups
	readonly where: (alias: string) => Expr | undefined
}

/**
 * One family's seam as a statement reads it (`seamUpdate`), over a member read as `m` and its group's row read as `g`:
 * the member's installed successor column, its successor as the statement leaves its group, and whether it is the seam
 * of the group.
 */
export interface SeamPart {
	readonly s: Seam
	readonly f: Family
	readonly next: string
	readonly successor: (m: string, g: string) => Expr
	readonly isSeam: (m: string, g: string) => NonEmptyReadonlyArray<Expr>
}

/** Each of one member relation's `seams` as a statement reads it (`SeamPart`). */
export const seamParts = (
	w: WriteContext,
	seams: NonEmptyReadonlyArray<Seam>
): NonEmptyReadonlyArray<SeamPart> => {
	const name = seams[0].family.member.name
	const bigint = types.bigint
	return mapNonEmpty(seams, (s): SeamPart => {
		const f = s.family
		const index = f.shape.index
		const indexType = index.kind === "field" ? index.field.type : f.count.type
		const next = installed(w, name, { kind: "law", column: f.next })
		const at = (m: string): Expr => col(m, installed(w, name, index))
		/** The slot the statement draws from: its first drawn slot, or its count where it draws none, no further. */
		const seamAt = (g: string): Expr => ({
			kind: "least",
			args: [col(g, s.groups.first), col(g, s.groups.count)]
		})
		/** A member's successor as the statement leaves its group: the slot after its own below the count, else its own. */
		const successor = (m: string, g: string): Expr => {
			const after = binary("+", at(m), lit.int(1, bigint))
			return written(
				w,
				{
					kind: "case",
					operand: undefined,
					whens: [{ when: gt(col(g, s.groups.count), after), result: after }],
					else: at(m)
				},
				f.count.type
			)
		}
		/** The rows of `m` that are members of the family: a tree's every row but its roots, whose start is 0 and whose
		 * parent is their own start, which no group of the tree holds. */
		const members = (m: string): ReadonlyArray<Expr> =>
			f.shape.kind === "tree"
				? [gt(col(m, w.names.column(name, f.shape.start.name)), lit.int(0, bigint))]
				: []
		/** Whether `m` is the seam of `g`'s group. */
		const isSeam = (m: string, g: string): NonEmptyReadonlyArray<Expr> => {
			const kept = s.where(g)
			return [
				gt(seamAt(g), lit.int(0, bigint)),
				...(kept === undefined ? [] : [kept]),
				...members(m),
				...mapNonEmpty(f.group, (p, i) =>
					typedEq(
						p.member.type,
						col(m, w.names.column(name, p.member.name)),
						col(g, defined(s.groups.group[i], "a seam group column")),
						w.names
					)
				),
				typedEq(
					indexType,
					at(m),
					written(w, binary("-", seamAt(g), lit.int(1, bigint)), indexType),
					w.names
				)
			]
		}
		return { s, f, next, successor, isSeam }
	})
}

/**
 * One family's seams whose successor changes (`SeamPart`): the CTE of them `shaped` names, each at its primary key beside
 * its successor as the statement leaves its group, under `key`, its successor column's (`seamRows`).
 */
export interface SeamRows {
	readonly part: SeamPart
	readonly key: ColumnKey
	readonly shaped: Shaped
}

/**
 * One family's seams whose successor changes, a CTE pushed onto `ctes` (`SeamRows`): the family's groups joined to the
 * stored members at their group and their seam's slot, each seam once, as one UPDATE of the relation's seams reads them
 * at its key (`seamUpdate`) and a merged write of it does (write/family/removals.ts mergedWrite). One join, each group
 * reaching its seam at its group and slot, whatever the length of the group.
 */
export const seamRows = (
	w: WriteContext,
	supply: NameSupply,
	ctes: Array<Cte>,
	relation: RelationInfo,
	p: SeamPart
): SeamRows => {
	const name = relation.name
	const key = columnKey({ kind: "law", column: p.f.next })
	const shaped = shapedCte(supply, "seam row", [
		...relation.primaryFields.map((f) => columnKeyOf(f.name)),
		key
	])
	const m = supply.relation(internal("seam member"))
	const g = supply.relation(internal("seam group"))
	ctes.push(
		cte(
			shaped.name,
			select(
				provedCore(
					"keyed",
					[
						...relation.primaryFields.map((f) =>
							targetAs(col(m, w.names.column(name, f.name)), columnAt(shaped, columnKeyOf(f.name)))
						),
						targetAs(p.successor(m, g), columnAt(shaped, key))
					],
					[cteRefAs(p.s.groups.name, g), tableAs(w, name, m)],
					and([
						...p.isSeam(m, g),
						not(typedEq(p.f.count.type, col(m, p.next), p.successor(m, g), w.names))
					])
				)
			)
		)
	)
	return { part: p, key, shaped }
}

/** The source of the rows of `shaped`, a CTE keyed by `relation`'s primary key, at the stored rows at that key
 * (keyset.ts MergedSource), drawing the columns `draws` holds. */
export const keyedSource = (
	w: WriteContext,
	supply: NameSupply,
	relation: RelationInfo,
	shaped: Shaped,
	draws: ReadonlyMap<ColumnKey, string>
): MergedSource => {
	const r = supply.relation(internal("merged source"))
	const s = supply.relation(internal("merged source row"))
	return {
		arm: {
			held: { cte: shaped.name, alias: r },
			hops: [
				{
					kind: "key",
					relation,
					alias: s,
					at: (f) => col(r, columnAt(shaped, columnKeyOf(f.name)))
				}
			],
			where: undefined,
			key: storedKey(w, { kind: "key", relation }, s)
		},
		row: s,
		draws
	}
}

/** The source of a seam's rows (`SeamRows`) at their stored rows, drawing the family's successor. */
export const seamSource = (
	w: WriteContext,
	supply: NameSupply,
	relation: RelationInfo,
	rows: SeamRows
): MergedSource =>
	keyedSource(
		w,
		supply,
		relation,
		rows.shaped,
		new Map([[rows.key, columnAt(rows.shaped, rows.key)]])
	)

/**
 * The rows one UPDATE of a member relation's seams reads at their key (`seamUpdate`), each successor column it sets
 * under the column that holds its value, and the rows it changes (sql/ast.ts UpdateRegion).
 */
interface SeamsHeld {
	readonly name: string
	readonly keys: NonEmptyReadonlyArray<HeldKey>
	readonly sets: NonEmptyReadonlyArray<{ readonly column: string; readonly value: string }>
	readonly region: UpdateRegion
}

/**
 * The seams of one member relation's families in `seams`, each group's the stored member just before the slot the
 * statement draws from, its first drawn slot, or its count where it draws none, which the statement keeps: its
 * successor ‹s› becomes its successor as the statement leaves the group, the slot after its own below the group's count
 * and its own slot at the last, as the scan draws every member's (write/family/scan.ts). A group whose seam is slot 0
 * has none. One UPDATE of the relation, of no column but the successors, so it writes no fact and returns no row: the
 * seam members whose successor changes (`seamRows`), at their primary keys, one family's read at their key, several's
 * each once at its key by one GROUP BY (keyset.ts mergedSources), each family's successor of the row its own where the
 * row is no seam of that family (PostgreSQL applies one change of a row a statement's CTEs update twice, so one UPDATE
 * sets each family's successor of the row). Each seam is read once, joined to its stored row at its key, so an append
 * writes its owner, its appended members and these members, whatever the length of the group, and the statement's
 * work follows its seams and groups however many it writes.
 */
export const seamUpdate = (
	w: WriteContext,
	supply: NameSupply,
	ctes: Array<Cte>,
	seams: NonEmptyReadonlyArray<Seam>
): void => {
	const member = seams[0].family.member
	const name = member.name
	const rows = mapNonEmpty(seamParts(w, seams), (p) => seamRows(w, supply, ctes, member, p))
	const [only, ...more] = rows
	/** One family's seams, its slots' seam side; or several's, each once at its key (keyset.ts mergedSources), each
	 * family's successor its own where the row is no seam of it, rows no region proves apart. */
	const held: SeamsHeld = isNonEmpty(more)
		? ((): SeamsHeld => {
				const sources = mapNonEmpty(rows, (r) => ({
					rows: r,
					source: seamSource(w, supply, member, r)
				}))
				const cells = mapNonEmpty(sources, (s): MergedCell => ({
					key: s.rows.key,
					stored: s.rows.part.next,
					type: s.rows.part.f.count.type,
					by: [s.source],
					value: supply.column(internal("merged source value")),
					column: supply.column(internal("merged value"))
				}))
				const keyset = mergedSources(
					w,
					supply,
					ctes,
					member,
					mapNonEmpty(sources, (s) => s.source),
					[],
					cells,
					undefined
				)
				return {
					name: keyset.name,
					keys: mapNonEmpty(member.primaryFields, (f, i) => ({
						field: f,
						column: defined(keyset.columns[i], "a merged sources key")
					})),
					sets: mapNonEmpty(cells, (c) => ({ column: c.stored, value: c.column })),
					region: { kind: "rows", of: `the seams of ${name}'s families` }
				}
			})()
		: {
				name: only.shaped.name,
				keys: mapNonEmpty(member.primaryFields, (f) => ({
					field: f,
					column: columnAt(only.shaped, columnKeyOf(f.name))
				})),
				sets: [{ column: only.part.next, value: columnAt(only.shaped, only.key) }],
				region: {
					kind: "slots",
					family: familyKey(only.part.f.id),
					groups: only.part.s.groups.name,
					side: "seam"
				}
			}
	const t = supply.relation(internal("seamed member"))
	const h = supply.relation(internal("seamed row"))
	ctes.push(
		cte(supply.relation(internal("family seam")), {
			kind: "update",
			with: undefined,
			table: w.names.relation(name),
			alias: t,
			set: assignments(
				w.generation(name),
				t,
				mapNonEmpty(held.sets, (s): Assignment => ({ column: s.column, value: col(h, s.value) }))
			),
			region: held.region,
			from: [cteRefAs(held.name, h)],
			where: and(joinedAtKey(w, supply, name, t, { name: held.name, at: h }, held.keys)),
			returning: []
		})
	)
}

/** A recounted family's last member as its owner's recount reads it: the column of its count, and the column of each
 * end the family's last axis carries, by the owner's field's key. */
interface RecountedLast {
	readonly family: Family
	readonly last: { readonly count: string; readonly columns: ReadonlyMap<ColumnKey, string> }
}

/** The owner fields of `owner` a recounted family's last member sets (`RecountedLast`), each with the last member's
 * column of it: the family's count, then each end its last axis carries. */
export const recountedColumns = (
	owner: string,
	x: RecountedLast
): NonEmptyReadonlyArray<{ readonly field: LawField; readonly column: string }> => [
	{ field: x.family.count, column: x.last.count },
	...[...x.last.columns].map(([key, column]) => ({
		field: defined(
			endColumns(x.family).find((f) => columnKeyOf(f.name) === key),
			`the end ${key} of ${owner}`
		),
		column
	}))
]

/**
 * The UPDATE of a mutable owner relation's rows a recount changes, as both recounts write it (write/family/additions.ts
 * and removals.ts recountOf): for each recounted family, its count and each end its last member carries set to `value`
 * of the last member's column over the owner's stored one, written at its field's type, on the owner rows `reach`
 * joins under the alias `o` where any of them changes; returning the owner's key, counts and ends (recountFields), a part
 * of the family write's rows of `counts`, and the copies its other families' owner axes carry of a column it changes,
 * which it writes into their members (write/family/copies.ts); a recounted family's own members' copies of it are its
 * statement's, which draws such a family's groups whole. `reach` names its sources after the UPDATE and its RETURNING
 * are named.
 */
export const recountUpdate = <L extends RecountedLast>(
	w: WriteContext,
	supply: NameSupply,
	ctes: Array<Cte>,
	owner: RelationInfo,
	o: string,
	lasts: NonEmptyReadonlyArray<L>,
	value: (last: L, column: string, stored: Expr) => Expr,
	reach: () => { readonly from: ReadonlyArray<FromItem>; readonly at: Expr }
): FamilyReturning => {
	const name = owner.name
	const sets: Array<Assignment> = []
	const changed: Array<Expr> = []
	for (const x of lasts) {
		for (const { field, column } of recountedColumns(name, x)) {
			const installedColumn = w.names.column(name, field.name)
			/** The column's recounted value, built apart for the SET and for the WHERE that tests it changed. */
			const recounted = (): Expr =>
				written(w, value(x, column, col(o, installedColumn)), field.type)
			sets.push({ column: installedColumn, value: recounted() })
			changed.push(not(factFieldEq(field.type, col(o, installedColumn), recounted(), w.names)))
		}
	}
	const [firstSet, ...restSets] = sets
	const [firstChange, ...restChanges] = changed
	if (firstSet === undefined || firstChange === undefined) {
		defect(`a recount of ${name} sets its counts`)
	}
	const fields = recountFields(
		owner,
		lasts.map((x) => x.family)
	)
	const update = supply.relation(internal("family recount"))
	const returning = updateReturning(w, supply, owner, fields, update)
	const recounted = new Set(sets.map((a) => a.column))
	const copied = copyReturning(
		w,
		supply,
		owner,
		changesThrough(owner, (c) => recounted.has(installed(w, name, c)))
	)
	const reached = reach()
	ctes.push(
		cte(update, {
			kind: "update",
			with: undefined,
			table: w.names.relation(name),
			alias: o,
			set: assignments(w.generation(name), o, [firstSet, ...restSets]),
			from: reached.from,
			where: and([reached.at, or([firstChange, ...restChanges])]),
			returning: [...returning.returning, ...(copied?.returning ?? [])],
			region: { kind: "rows", of: `the recounted rows of ${name}` }
		})
	)
	if (copied !== undefined) {
		copyWrites(
			w,
			supply,
			ctes,
			copied.write(update),
			lasts.map((x) => x.family)
		)
	}
	return {
		cte: update,
		columns: returning.columns,
		relation: name,
		result: updatedResult(owner, fields),
		rows: "counts"
	}
}

/** The owner columns a family's owner copies read, by the owner column's key: the owner's column, the member's copy and
 * the copy's type. */
export type OwnerReads = ReadonlyMap<
	ColumnKey,
	{ readonly to: NativeColumn; readonly from: NativeColumn; readonly type: ScalarType }
>

/** The owner reads of a family's `drawn` columns (`OwnerReads`), each owner copy's. */
export const ownerReadsOf = (drawn: ReadonlyArray<FillColumn>): OwnerReads =>
	new Map(
		drawn.flatMap((c) =>
			c.rule.kind === "ownerCopy"
				? [[columnKey(c.rule.to), { to: c.rule.to, from: c.column, type: c.type }] as const]
				: []
		)
	)

/**
 * Where a family write's draw starts each group it draws (scan.ts GroupState):
 * - `base`: at slot 0 and the family's base, reading no stored member (an append that draws its groups whole,
 *   write/family/additions.ts, ir/fill.ts AppendStart `whole`);
 * - `stored`: at each group's first drawn slot, which the CTE `groups` holds beside the group's key, each group drawn
 *   from past slot 0 continuing its seed, its stored member at the slot before.
 */
type DrawStart =
	| { readonly kind: "base" }
	| {
			readonly kind: "stored"
			readonly groups: {
				readonly name: string
				readonly group: NonEmptyReadonlyArray<string>
				readonly first: string
			}
	  }

/**
 * A family write's draw of the members of its groups, the additions' appends and the removals' redraws alike: the family
 * and its member relation, the columns its fill layout draws at the member's position, in fill order, where each group
 * starts (`DrawStart`), the owner columns its owner copies read (`OwnerReads`), the member columns the rows carry, by key,
 * and the rows themselves at their final slots, in the shape `rows` gives them (scan.ts ScanRows).
 */
interface FamilyDraw {
	readonly family: Family
	readonly member: RelationInfo
	readonly drawn: ReadonlyArray<FillColumn>
	readonly start: DrawStart
	readonly owner: OwnerReads
	readonly columns: ReadonlyArray<ColumnKey>
	readonly rows: (rows: ScanRows) => Select
}

/**
 * The scan of a family write's draw (`FamilyDraw`), each a CTE pushed onto `ctes`: each group's seed where it starts
 * stored, the rows, and the scan of the family's rules over them (scan.ts scanOf). A group's seed is its stored member at
 * the slot before its first drawn one, with every column a predecessor copy reads, read by the probe of the member at
 * that slot of its group (write/probe.ts probeKey), once per group, index-led at the member's (group, index) key,
 * whatever PostgreSQL estimates of the groups; a group that starts at slot 0 has none, and reads the family's base.
 */
export const drawnScan = (
	w: WriteContext,
	supply: NameSupply,
	ctes: Array<Cte>,
	draw: FamilyDraw
): Scanned => {
	const { family, member } = draw
	const group: GroupState =
		draw.start.kind === "base"
			? { kind: "base" }
			: { kind: "stored", seed: seedOf(w, supply, ctes, draw, draw.start.groups) }
	const rows: ScanRows = {
		name: supply.relation(internal("drawn rows")),
		group: mapNonEmpty(family.group, () => supply.column(internal("drawn row group key"))),
		slot: supply.column(internal("drawn row slot")),
		first: supply.column(internal("drawn row first slot")),
		count: supply.column(internal("drawn row count")),
		columns: new Map(
			draw.columns.map((k) => [k, supply.column(internal("drawn row column"))] as const)
		),
		owner: new Map(
			[...draw.owner.keys()].map(
				(k) => [k, supply.column(internal("drawn row owner column"))] as const
			)
		),
		through: []
	}
	ctes.push(cte(rows.name, draw.rows(rows)))
	const scan = scanOf(writeLowering(w), supply, {
		family,
		member,
		drawn: draw.drawn,
		rows,
		group
	})
	ctes.push(scan.cte)
	return scan.rows
}

/** Each group's seed of a draw that starts stored (`drawnScan`), over the CTE of its groups. */
const seedOf = (
	w: WriteContext,
	supply: NameSupply,
	ctes: Array<Cte>,
	draw: FamilyDraw,
	groups: Extract<DrawStart, { readonly kind: "stored" }>["groups"]
): PerGroup => {
	const { family } = draw
	const name = draw.member.name
	const index = installed(w, name, family.shape.index)
	const reads = new Map<ColumnKey, NativeColumn>(
		draw.drawn.flatMap((c) =>
			c.rule.kind === "predecessor" ? [[columnKey(c.rule.to), c.rule.to] as const] : []
		)
	)
	const seed: PerGroup = {
		name: supply.relation(internal("seed")),
		group: mapNonEmpty(family.group, () => supply.column(internal("seed group key"))),
		columns: new Map(
			[...reads.keys()].map((k) => [k, supply.column(internal("seed column"))] as const)
		)
	}
	const g = supply.relation(internal("seeded group"))
	const member = probeKey(
		w,
		supply,
		name,
		{
			key: appendNonEmpty(
				mapNonEmpty(family.group, (f, i) =>
					bound(w, name, f.member, col(g, defined(groups.group[i], "a group column")))
				),
				{
					key: { kind: "column", column: index },
					value: binary("-", col(g, groups.first), lit.int(1, types.bigint)),
					schema: undefined
				}
			),
			filter: () => [],
			placed: appendNonEmpty(
				mapNonEmpty(family.group, (f) => w.names.column(name, f.member.name)),
				index
			)
		},
		[index, ...[...reads.values()].map((column) => installed(w, name, column))],
		"key"
	)
	ctes.push(
		cte(
			seed.name,
			select(
				provedCore(
					"keyed",
					[
						...mapNonEmpty(seed.group, (c, i) =>
							targetAs(col(g, defined(groups.group[i], "a group column")), c)
						),
						...[...reads].map(([k, column]) =>
							targetAs(member.at(installed(w, name, column)), columnAt(seed, k))
						)
					],
					[cteRefAs(groups.name, g), member.source],
					undefined
				)
			)
		)
	)
	return seed
}
