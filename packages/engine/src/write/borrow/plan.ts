/**
 * A compiled write's lock plan (docs/schema.md "Units"): the borrows its certifier proves it needs in flight
 * (core/certificate.ts Borrow `flight`), as the borrow statements (statement.ts buildBorrow) its flight sends right after
 * its admission and before every other statement, each lowered from its sites' bindings and lookups alone, never from a
 * statement of the member's.
 *
 * Each kind's borrow goes in one statement, its kind's stage: 0 where no site of it reads a row held under a kind, else
 * one past the latest stage of the kinds its held sites, and the held sites its found keys read, are held under
 * (KeySite `held` `under`, FoundKey), whose locks an earlier statement took, so its lookups read rows no other call
 * changes while the call holds them. Each stage is one statement, sent in stage order in one flight with COMMIT, no host
 * round trip between them: under READ COMMITTED each statement reads at a snapshot of its own, taken after every lock
 * the statements before it took. A kind in two statements could hold a lock above one it then waits for; in one, its
 * locks are taken in id order once. Every kind a held site's kind is held under ranks below it (core/certificate.ts
 * LockOrder), so the statements' locks rise in id order across stages too, and no two calls wait on each other in a
 * cycle.
 *
 * A site's keys:
 *
 * - `bound`: each unit key field from its source, the arm's rows its inputs' rows, one key per distinct row;
 * - `learned`, `held`: a lookup of the relation, as the member reads it, at its key's sources, its table where a column
 *   it reads is a law column (`lookupIn`), each unit key field the lookup's column at its place in `columns`, one key
 *   per row it finds;
 * - a declared parameter is its placeholder, cast to its base type; a context field its column of the session's claims
 *   (lower/conservative/claims contextSourceOf); an input's field its column of the input's arrays, a member slot's, a
 *   relation parameter's or a stratum's host-filled rows', allocated once for the statement, a member slot's over every
 *   field its arms read and the others' over their whole heading (`keyReader`); a found key (FoundKey) the
 *   column of the row its own site's lookup finds, joined into the arm at that site's key in turn.
 */
import { appendAll } from "@bjornpagen/grizzle-text/base/array"
import { defect, defined } from "@bjornpagen/grizzle-text/base/invariant"
import {
	isNonEmpty,
	mapNonEmpty,
	type NonEmptyReadonlyArray
} from "@bjornpagen/grizzle-text/base/nonempty"
import * as Result from "@bjornpagen/grizzle-text/base/result"
import { lockName } from "#compiler/analysis/isolation/borrows.ts"
import type {
	Borrow,
	FoundKey,
	KeyField,
	KeySite,
	KeySource,
	LockOrder,
	LookupSite
} from "#compiler/core/certificate.ts"
import { CompileError } from "#compiler/core/errors.ts"
import type { ColumnIdent, ParamId, StoredRelationName } from "#compiler/core/ids.ts"
import { SourceLoc } from "#compiler/core/loc.ts"
import type { FilledRows, ScalarParamDecl } from "#compiler/ir/products.ts"
import type { Heading, HeadingColumn } from "#compiler/ir/rel.ts"
import type { ScalarType } from "#compiler/ir/scalar.ts"
import type { StratumAt } from "#compiler/ir/stratum.ts"
import { contextSourceOf } from "#compiler/lower/conservative/claims/index.ts"
import { arraysSource, relationColumns, unchecked } from "#compiler/lower/conservative/context.ts"
import type { ArraySlot, LockRank, RelationColumn } from "#compiler/lower/conservative/types.ts"
import type { EmittedSql, Expr, FromItem } from "#compiler/sql/ast.ts"
import { and, arrays, col, eq, table } from "#compiler/sql/build.ts"
import type { LockKey } from "#compiler/write/borrow/lock.ts"
import { type BorrowArm, type BorrowKeys, buildBorrow } from "#compiler/write/borrow/statement.ts"
import type {
	BorrowResult,
	StatementWriting,
	WriteStatement
} from "#compiler/write/insert/statement.ts"

/** The write context the borrow statements are built in: a compilation's, each statement printed whole. */
type WriteContext = StatementWriting<EmittedSql>

/** A unit key field: its name in the unit's heading and its type. */
export interface UnitKeyField {
	readonly field: string
	readonly type: ScalarType
}

/**
 * A relation input a key reads: a member slot, with the relation an encoding refusal names; a relation parameter; or a
 * stratum's host-filled rows of a relation (ir/products.ts FilledRows, filledRowsParam), the walk's nested rows or a
 * fresh fill's members, in the layout the call sends them in; each by its heading.
 */
export type KeyInput =
	| { readonly kind: "slot"; readonly relation: string; readonly heading: Heading }
	| { readonly kind: "relation"; readonly heading: Heading }
	| {
			readonly kind: "rows"
			readonly stratum: StratumAt
			readonly relation: StoredRelationName
			readonly rows: FilledRows
			readonly heading: Heading
	  }

/** What the lock plan reads of a write's compile to lower its keys' sources. */
export interface KeyBindings {
	/** A unit's key fields, in its key's order. */
	readonly unitKey: (unit: string) => NonEmptyReadonlyArray<UnitKeyField>
	/** A relation's derived unit's key fields (core/certificate.ts BorrowLock `rows`): its primary key's, in its key's
	 * order. */
	readonly rowsKey: (relation: string) => NonEmptyReadonlyArray<UnitKeyField>
	/** A declared scalar parameter, by its name: a call's, or one its served member binds to the database's clock. */
	readonly param: (name: string) => ScalarParamDecl
	/** A relation input, by its ParamId: a member slot's (ir/slots.ts reservedSlot), a relation parameter's, or a
	 * stratum's host-filled rows' (ir/products.ts filledRowsParam). */
	readonly input: (parameter: ParamId) => KeyInput
	/** A context the session's claims hold, by its name: its heading, every field it declares. */
	readonly context: (context: string) => NonEmptyReadonlyArray<HeadingColumn>
	/**
	 * The law column of `relation` a column of a key site names (ir/law.ts ColumnKey), by its identifier: one the law
	 * model adds to the relation's table, which no view of it holds (physical/ddl/names.ts roleReadNames); none where it
	 * names a field.
	 */
	readonly lawColumn: (relation: string, column: string) => ColumnIdent | undefined
}

/** The held sites a site reads a row under: itself where it is held, and every held site its found keys read, in turn. */
const heldUnder = (site: KeySite): ReadonlyArray<Extract<KeySite, { readonly kind: "held" }>> => {
	const found = (fields: ReadonlyArray<KeyField>) =>
		fields.flatMap((f) => (f.source.kind === "found" ? heldUnder(f.source.site) : []))
	switch (site.kind) {
		case "bound":
			return found(site.fields)
		case "learned":
			return found(site.key)
		case "held":
			return [site, ...found(site.key)]
		case "delta":
			return []
	}
}

/**
 * The write's flight borrows by stage (see the module's header), each stage's in the order the certifier gave them.
 * A held site's kind is one the write borrows in flight and ranks below the site's own, so the stages exist; a kind it
 * does not borrow, or a cycle, is a defect of the certifier's.
 */
const borrowStages = (
	borrows: ReadonlyArray<Borrow>
): ReadonlyArray<NonEmptyReadonlyArray<Borrow>> => {
	const flight = borrows.filter((b) => b.at === "flight")
	const byLock = new Map(flight.map((b) => [lockName(b.lock), b] as const))
	const stages = new Map<string, number>()
	const visiting = new Set<string>()
	const stageOf = (borrow: Borrow): number => {
		const text = lockName(borrow.lock)
		const known = stages.get(text)
		if (known !== undefined) {
			return known
		}
		if (visiting.has(text)) {
			return defect(`a cycle of held borrows through ${text}`)
		}
		visiting.add(text)
		const stage = borrow.keys
			.flatMap(heldUnder)
			.reduce(
				(at, site) =>
					Math.max(
						at,
						stageOf(
							defined(
								byLock.get(lockName(site.under)),
								"the flight borrow of the kind a held site is held under"
							)
						) + 1
					),
				0
			)
		visiting.delete(text)
		stages.set(text, stage)
		return stage
	}
	const grouped = new Map<number, Array<Borrow>>()
	for (const b of flight) {
		grouped.getOrInsertComputed(stageOf(b), () => []).push(b)
	}
	return [...grouped.keys()]
		.toSorted((a, b) => a - b)
		.map((stage) => {
			const at = defined(grouped.get(stage), "a stage's borrows")
			return isNonEmpty(at) ? at : defect("a stage of no borrow")
		})
}

/** A source an arm reads, under its alias there, each field by its column. */
interface InputRead {
	readonly alias: string
	readonly columns: ReadonlyMap<string, string>
}

const fieldOf = (read: InputRead, field: string): Expr =>
	col(read.alias, defined(read.columns.get(field), `the column of the field ${field}`))

/**
 * One arm's sources: the FROM items they read and the conditions joining found keys' lookups, filled as the arm reads
 * them, and each source's value there.
 */
interface ArmReader {
	readonly from: ReadonlyArray<FromItem>
	readonly where: ReadonlyArray<Expr>
	readonly value: (source: KeySource | FoundKey) => Expr
}

/**
 * A lookup of a site's relation in an arm: its FROM item, the conditions at its key, and each column of the row it
 * finds, by its key (ir/law.ts ColumnKey).
 */
interface Lookup {
	readonly item: FromItem
	readonly at: NonEmptyReadonlyArray<Expr>
	readonly column: (column: string) => Expr
}

/** The lookup of a site in an arm, at the values `value` reads of its key's sources there (`lookupIn`). */
type LookupOf = (site: LookupSite, value: ArmReader["value"]) => Lookup

/**
 * The reader of one statement's key sources: each input's placeholders allocated once, a member slot's over the fields
 * `keyFields` names of it, every field the statement's keys read, and a relation parameter's or nested rows' over its whole
 * heading, and each arm's own FROM items, an input's arrays, the context's claims or a found key's lookup (`lookupOf`),
 * under an alias of the arm's. A member slot's facts are a set the host made, each array written by its field's name
 * (codec/recordset.ts memberArray), and no borrow statement reads them through a carrier (write/program/slot-carriers.ts),
 * so its arrays are the keys' fields alone: the slot's other columns, a bytes value's among them, travel once, in the
 * statements that write them. A relation parameter's arrays are normalized over the heading its placeholders declare,
 * and nested rows' parts index the layout the call sends them in, so each declares its whole heading.
 */
const keyReader = (
	w: WriteContext,
	bindings: KeyBindings,
	keyFields: ReadonlyMap<ParamId, ReadonlySet<string>>,
	lookupOf: LookupOf
) => {
	const cx = w.cx
	const slots = new Map<ParamId, NonEmptyReadonlyArray<ArraySlot>>()
	const inputSlots = (parameter: ParamId): NonEmptyReadonlyArray<ArraySlot> =>
		slots.getOrInsertComputed(parameter, () => {
			const input = bindings.input(parameter)
			const heading = input.heading
			const origin = { kind: "param", param: parameter } as const
			const columns = (): ReadonlyArray<RelationColumn> =>
				relationColumns(
					heading,
					() => cx.supply.column(origin),
					(t) => cx.baseTypeRef(t),
					unchecked
				)
			switch (input.kind) {
				case "slot": {
					const fields = defined(
						keyFields.get(parameter),
						`the fields the borrow statement reads of ${parameter}`
					)
					return cx.member(
						parameter,
						input.relation,
						() =>
							relationColumns(
								heading.filter((c) => fields.has(c.name)),
								() => cx.supply.column(origin),
								(t) => cx.baseTypeRef(t),
								unchecked
							),
						"the borrow statement"
					)
				}
				case "relation":
					return cx.params.relation(parameter, columns)
				case "rows":
					return cx.nestedRows(
						input.stratum,
						input.relation,
						input.rows,
						columns,
						"the borrow statement"
					)
			}
		})
	return (): ArmReader => {
		const from: Array<FromItem> = []
		const where: Array<Expr> = []
		const inputs = new Map<ParamId, InputRead>()
		const contexts = new Map<string, InputRead>()
		const found = new Map<LookupSite, Lookup>()
		const value = (source: KeySource | FoundKey): Expr => {
			switch (source.kind) {
				case "param": {
					const p = bindings.param(source.name)
					return cx.scalarValue(p, p.type, cx.baseTypeRef(p.type))
				}
				case "constant":
					return { kind: "literal", value: source.value, type: source.type }
				case "context": {
					const read = contexts.getOrInsertComputed(source.context, () => {
						const made = contextSourceOf(cx, source.context, bindings.context(source.context), {
							kind: "internal",
							purpose: "borrowed context"
						})
						from.push(made)
						return {
							alias: made.alias,
							columns: new Map(made.columns.map((c) => [c.field, c.column.name] as const))
						}
					})
					return fieldOf(read, source.field)
				}
				case "input": {
					const read = inputs.getOrInsertComputed(source.parameter, () => {
						const at = inputSlots(source.parameter)
						const alias = cx.relationAlias({ kind: "param", param: source.parameter })
						from.push(arrays(arraysSource(at), alias))
						return {
							alias,
							columns: new Map(at[0].columns.map((c) => [c.name, c.definition.name] as const))
						}
					})
					return fieldOf(read, source.field)
				}
				case "found": {
					const made = found.getOrInsertComputed(source.site, () => {
						const lookup = lookupOf(source.site, value)
						from.push(lookup.item)
						appendAll(where, lookup.at)
						return lookup
					})
					return made.column(source.column)
				}
			}
		}
		return { from, where, value }
	}
}

/**
 * A lookup of a point or held site's relation in an arm, under an alias of the arm's, at its key: each key field's
 * column equal to the value `value` reads of its source there. It reads the relation as the member reads it: by the
 * names its queries read it by, a role's view under a role, where every column `read` names of the site is a field;
 * else by its table, as the write's own probe at a key of a law column reads it (write/probe.ts installed), each field
 * at its installed column and each law column at its identifier, which no view holds (physical/ddl/names.ts
 * roleReadNames), the key's UNIQUE index serving the lookup there.
 */
const lookupIn =
	(
		w: WriteContext,
		bindings: KeyBindings,
		read: ReadonlyMap<LookupSite, ReadonlySet<string>>
	): LookupOf =>
	(site, value) => {
		const columns = defined(
			read.get(site),
			`the columns the borrow statement reads of a lookup of ${site.relation}`
		)
		const law = (column: string): ColumnIdent | undefined =>
			bindings.lawColumn(site.relation, column)
		const names = [...columns].some((c) => law(c) !== undefined) ? w.names : w.cx.names
		const alias = w.cx.relationAlias({ kind: "internal", purpose: "learned key" })
		const at = names.relation(site.relation)
		const column = (c: string): Expr =>
			columns.has(c)
				? col(alias, law(c) ?? names.column(site.relation, c))
				: defect(`the column ${c} of a lookup of ${site.relation} no key reads`)
		return {
			item: table(at.schema, at.name, alias),
			at: mapNonEmpty(site.key, (f) => eq(column(f.field), value(f.source))),
			column
		}
	}

/**
 * The columns the keys of `stage` read of each lookup site's row (LookupSite), by key (ir/law.ts ColumnKey): its key's,
 * its own `columns` where it is a site of a borrow, and each found key's column of it (FoundKey), its key's sites' in
 * turn.
 */
const lookupColumns = (
	stage: ReadonlyArray<Borrow>
): ReadonlyMap<LookupSite, ReadonlySet<string>> => {
	const read = new Map<LookupSite, Set<string>>()
	const visit = (fields: ReadonlyArray<KeyField>): void => {
		for (const { source } of fields) {
			if (source.kind === "found") {
				lookup(source.site, [source.column])
			}
		}
	}
	const lookup = (site: LookupSite, columns: ReadonlyArray<string>): void => {
		const at = read.getOrInsertComputed(site, () => new Set())
		for (const c of [...site.key.map((f) => f.field), ...columns]) {
			at.add(c)
		}
		visit(site.key)
	}
	for (const b of stage) {
		for (const site of b.keys) {
			switch (site.kind) {
				case "bound":
					visit(site.fields)
					break
				case "learned":
				case "held":
					lookup(site, site.columns)
					break
				case "delta":
					break
			}
		}
	}
	return read
}

/** The conditions of an arm's FROM: none, or their conjunction. */
const whereOf = (conditions: ReadonlyArray<Expr>): Expr | undefined =>
	isNonEmpty(conditions) ? and(conditions) : undefined

/** The keys of one site of a borrow as its arm reads them: its source's rows, filtered by `where`, each the key
 * `values` read over it, in the key's order. */
interface SiteValues {
	readonly from: ReadonlyArray<FromItem>
	readonly where: Expr | undefined
	readonly values: NonEmptyReadonlyArray<Expr>
}

/** A site's keys (KeySite) as its arm reads them (SiteValues), a point or held site's by its lookup (`lookupOf`). */
const siteValues = (lookupOf: LookupOf, reader: ArmReader, site: KeySite): SiteValues => {
	switch (site.kind) {
		case "bound": {
			/** Read first: reading a source adds the FROM items and conditions it reads to the arm's. */
			const values = mapNonEmpty(site.fields, (f) => reader.value(f.source))
			return { from: [...reader.from], where: whereOf(reader.where), values }
		}
		case "learned":
		case "held": {
			const made = lookupOf(site, reader.value)
			return {
				from: [made.item, ...reader.from],
				where: and([...made.at, ...reader.where]),
				values: mapNonEmpty(site.columns, (c) => made.column(c))
			}
		}
		case "delta":
			return defect("a delta site is the judge's, never a flight's")
	}
}

/** The keys of a site (KeySite) of a unit keyed by `key`, declared or derived, as its arm reads them, each key field at
 * its type. */
const siteKeys = (
	lookupOf: LookupOf,
	key: NonEmptyReadonlyArray<UnitKeyField>,
	reader: ArmReader,
	site: KeySite
): BorrowKeys => {
	const read = siteValues(lookupOf, reader, site)
	return {
		from: read.from,
		where: read.where,
		fields: mapNonEmpty(read.values, (expr, i): LockKey => ({
			expr,
			type: defined(key[i], `the key field ${i} of a borrowed lock`).type
		}))
	}
}

/**
 * The borrow statements of a write's flight borrows (see the module's header), one per stage, in stage order: none
 * where it borrows nothing in flight.
 */
export const borrowStatements = (
	w: WriteContext,
	bindings: KeyBindings,
	borrows: ReadonlyArray<Borrow>
): ReadonlyArray<WriteStatement<BorrowResult>> => {
	return borrowStages(borrows).map((stage) => buildBorrow(w, () => stageArms(w, bindings, stage)))
}

/**
 * The fields the keys of `stage` read of each relation input, by its ParamId: every input source of every key field of
 * its sites, a found key's site's own in turn.
 */
const inputFields = (stage: ReadonlyArray<Borrow>): ReadonlyMap<ParamId, ReadonlySet<string>> => {
	const read = new Map<ParamId, Set<string>>()
	const visit = (fields: ReadonlyArray<KeyField>): void => {
		for (const { source } of fields) {
			switch (source.kind) {
				case "input":
					read.getOrInsertComputed(source.parameter, () => new Set()).add(source.field)
					break
				case "found":
					visit(source.site.key)
					break
				case "param":
				case "context":
				case "constant":
					break
			}
		}
	}
	for (const b of stage) {
		for (const site of b.keys) {
			switch (site.kind) {
				case "bound":
					visit(site.fields)
					break
				case "learned":
				case "held":
					visit(site.key)
					break
				case "delta":
					break
			}
		}
	}
	return read
}

/** A stage's arms, lowered inside its statement: each series' lock, and each unit borrow's sites, a declared unit's or
 * a derived one's, one arm each. */
const stageArms = (
	w: WriteContext,
	bindings: KeyBindings,
	stage: NonEmptyReadonlyArray<Borrow>
): NonEmptyReadonlyArray<BorrowArm> => {
	const lookupOf = lookupIn(w, bindings, lookupColumns(stage))
	const reader = keyReader(w, bindings, inputFields(stage), lookupOf)
	/** A borrow's arms: a series' lock's one, or one for each site of a unit's. */
	const armsOf = (b: Borrow): ReadonlyArray<BorrowArm> => {
		const exclusive = b.mode === "exclusive"
		const lock = b.lock
		if (lock.kind === "series") {
			return [{ kind: "series", relation: lock.relation, exclusive }]
		}
		if (!isNonEmpty(b.keys)) {
			return defect(`a borrow of ${lockName(lock)} at no key`)
		}
		const key = lock.kind === "unit" ? bindings.unitKey(lock.unit) : bindings.rowsKey(lock.relation)
		return b.keys.map((site) => ({
			kind: "keyed",
			lock,
			exclusive,
			keys: siteKeys(lookupOf, key, reader(), site)
		}))
	}
	const arms = stage.flatMap(armsOf)
	return isNonEmpty(arms) ? arms : defect("a stage of no arm")
}

/**
 * The rank of every lock kind `borrows` takes in flight (lower/conservative/types.ts LockRank), each once: its place in
 * the installation's lock order `order` (core/certificate.ts LockOrder), which the write's rank placeholders bind
 * (runtime/lower/slots.ts); or, where `order` ranks a kind not at all or no higher than a kind one of its held sites is
 * held under, that kind's refusal (UnrankedLock). Certification ranks every write it serves under the order of every
 * served write's borrows, which ranks each of them; a test's write compiled beside them may borrow what it does not.
 */
export const lockRanks = (
	borrows: ReadonlyArray<Borrow>,
	order: LockOrder
): Result.Result<ReadonlyArray<LockRank>, CompileError> => {
	const rankOf = (lock: Borrow["lock"]): number =>
		order.findIndex((l) => lockName(l) === lockName(lock))
	const refused = (lock: Borrow["lock"], under: Borrow["lock"] | undefined) =>
		Result.err(
			CompileError.make({
				_tag: "UnrankedLock",
				at: SourceLoc("the write's borrows", []),
				lock,
				under
			})
		)
	const ranks = new Map<string, LockRank>()
	for (const b of borrows) {
		if (b.at !== "flight") {
			continue
		}
		const rank = rankOf(b.lock)
		if (rank < 0) {
			return refused(b.lock, undefined)
		}
		const below = b.keys.flatMap(heldUnder).find((site) => rankOf(site.under) >= rank)
		if (below !== undefined) {
			return refused(b.lock, below.under)
		}
		ranks.getOrInsert(lockName(b.lock), Object.freeze({ lock: b.lock, rank }))
	}
	return Result.ok(Object.freeze([...ranks.values()]))
}
