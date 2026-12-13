/**
 * A compiled write's lock plan (docs/schema.md "Units"): the borrows its certifier proves it needs in flight
 * (core/certificate.ts Borrow `flight`), as the borrow statement (statement.ts buildBorrow) its flight sends right after
 * its admission and before every other statement, and the guard after it (statement.ts buildGuard) where a site reads a
 * row held under a lock, each lowered from its sites' bindings and lookups alone, never from a statement of the member's.
 *
 * Every lock the write borrows in flight goes in the one borrow statement, which takes them ordered by their kinds'
 * ranks, then their ids (core/certificate.ts LockOrder), so no two calls wait on each other in a cycle. It reads every
 * key at its own snapshot, taken before any of its locks, so a site that reads a row held under a kind (KeySite `held`,
 * and every site whose found keys read one, FoundKey) may read there a row another call moves before this one holds the
 * kind: such a site is guarded. The borrow statement then records the locks it took, and its guard, the flight's next
 * statement, sent in the same pipeline as COMMIT, no host round trip between them, reads each guarded site's keys again
 * at a snapshot of its own, taken under READ COMMITTED after every lock, and refuses the call as a concurrent change
 * (core/errors.ts TransientReason `LookupMoved`) where one of them is a lock the borrow statement did not take at its
 * borrow's mode, so the call runs again and reads it under the lock.
 *
 * Where the guard passes, every lookup finds, at every statement after it, the rows it found at its snapshot, by the
 * depth of its found keys: a held site's key reads bindings, fixed for the call, or found columns of lookups already so;
 * the call holds `under` there (KeySite `held`) by a site whose keys read alike at both snapshots or are guarded and
 * found held at the guard's; and no other call inserts, changes or deletes a row there while the call holds it, from
 * before the guard's snapshot to the call's commit. So the keys every later statement reads are the ones the guard found
 * held. A row no other call moved between the two snapshots reads alike at both, so the guard of a call no commit raced
 * never refuses it.
 *
 * A site's keys (KeySite `keys`): a site of one key reads its key fields' sources in the arm; a site of several, one at
 * each choice of the arms of the UNIONs its rows may lie at (analysis/isolation/borrows.ts keyAt, keyChoices), reads its
 * key fields as the columns of one derived table, each key an arm of its own and the arms UNION ALL, joined into the
 * arm (ArmReader `keys`), so its lookup or its lock takes every key. Each key's fields:
 *
 * - `bound`: each unit key field from its source, the arm's rows its inputs' rows, one key per distinct row;
 * - `unfounded`: as `bound`'s, each key kept where no row of the site's relation stands at it (`absenceIn`), one probe
 *   of its primary key a key, so the lock of a key a committed founding holds is never taken;
 * - `learned`, `held`: a lookup of every row of the relation at its key's sources, as the member's queries read it or,
 *   at a key over a law column, from its table (LookupSource), refused where the member's role does not hold it whole
 *   or cannot select a column it reads (`lookupIn`), each unit key field the lookup's column at its
 *   place in `columns`, one key per row it finds; the lookup the arm's last item, after every item its key reads, so
 *   the binding makes it a probe (sql/bind.ts), one index probe of the relation for each key its sources drive, never a
 *   read of the relation whole joined to them, and a found key's lookup likewise after the items its own key reads. A
 *   site's lookup reads its keys as a set (ArmReader `keySet`), one derived table of its distinct keys: the arm keeps
 *   only the columns the lookup finds, so the rows the sources hand it at one key, a unit's every member at its owner's
 *   key, are probed once, and the lookup reads the rows its distinct keys find, linear in what it locks, where a probe
 *   for each source row reads the unit once a member, its square. A found key's lookup stays at its source's row, whose
 *   other columns its key pairs with;
 * - a declared parameter is its placeholder, cast to its base type; a context field its column of the session's claims
 *   (lower/conservative/claims contextSourceOf); an input's field its column of the input's arrays, a member slot's, a
 *   relation parameter's or a stratum's host-filled rows', allocated once for the statement, a member slot's over every
 *   field its arms read and the others' over their whole heading (`keyReader`); a found key (FoundKey) the
 *   column of the row its own site's lookup finds, joined into the arm at that site's key in turn.
 */
import { appendAll } from "@bjornpagen/grizzle-text/base/array"
import { defect, defined } from "@bjornpagen/grizzle-text/base/invariant"
import {
	concatNonEmpty,
	extendNonEmpty,
	isNonEmpty,
	mapNonEmpty,
	type NonEmptyReadonlyArray
} from "@bjornpagen/grizzle-text/base/nonempty"
import * as Result from "@bjornpagen/grizzle-text/base/result"
import { lockFacts, lockName } from "#compiler/analysis/isolation/borrows.ts"
import { refuseWith } from "#compiler/core/canonical.ts"
import {
	type Borrow,
	type BorrowLock,
	type GeneratedKey,
	type InputKey,
	type KeyField,
	type KeySite,
	type KeyValue,
	type KeyTuples,
	type LockOrder,
	type LookupSite,
	siteTuples
} from "#compiler/core/certificate.ts"
import { CompileError } from "#compiler/core/errors.ts"
import type { ParamId } from "#compiler/core/ids.ts"
import { SourceLoc } from "#compiler/core/loc.ts"
import { compareStrings } from "#compiler/core/order.ts"
import type { Codebook } from "#compiler/ir/codes.ts"
import type { RelationInfo } from "#compiler/ir/law.ts"
import { type FilledRows, inputId, type ScalarParamDecl } from "#compiler/ir/products.ts"
import type { Heading, HeadingColumn } from "#compiler/ir/rel.ts"
import type { ScalarType } from "#compiler/ir/scalar.ts"
import type { StratumAt } from "#compiler/ir/stratum.ts"
import { contextSourceOf } from "#compiler/lower/conservative/claims/index.ts"
import { arraysSource, relationColumns, unchecked } from "#compiler/lower/conservative/context.ts"
import type { ArraySlot, LockRank, RelationColumn } from "#compiler/lower/conservative/types.ts"
import type { UnprintedSql, Expr, FromItem } from "#compiler/sql/ast.ts"
import {
	arrays,
	cast,
	col,
	core,
	derived,
	distinctCore,
	eq,
	lit,
	notExists,
	operandSelect,
	operandUnionAll,
	setOp,
	simpleSelect,
	table,
	target
} from "#compiler/sql/build.ts"
import { internal, namedQuery } from "#compiler/sql/naming.ts"
import type { IndexColumn } from "#compiler/sql/requests.ts"
import { writtenSublink } from "#compiler/sql/written.ts"
import { lockKey } from "#compiler/write/borrow/lock.ts"
import {
	type BorrowArm,
	type BorrowKeys,
	buildBorrow,
	buildGuard,
	type GuardArm
} from "#compiler/write/borrow/statement.ts"
import {
	type BorrowResult,
	requestedValue,
	type StatementWriting,
	type WriteStatement
} from "#compiler/write/insert/statement.ts"

/** The write context the borrow statements are built in: a compilation's, each statement printed whole. */
type WriteContext = StatementWriting<UnprintedSql>

/** A unit key field: its name in the unit's heading and its type. */
export interface UnitKeyField {
	readonly field: string
	readonly type: ScalarType
}

/** What the lock plan reads of a write's compile to lower its keys' sources. */
export interface KeyBindings {
	/** Whether `lock` is a unit declared "bulk" (ir/desc.ts UnitBorrows), whose borrow calls the escalating function. */
	readonly bulk: (lock: BorrowLock) => boolean
	/** A unit's key fields, in its key's order. */
	readonly unitKey: (unit: string) => NonEmptyReadonlyArray<UnitKeyField>
	/** A relation's derived unit's key fields (core/certificate.ts BorrowLock `rows`): its primary key's, in its key's
	 * order. */
	readonly rowsKey: (relation: string) => NonEmptyReadonlyArray<UnitKeyField>
	/** A declared scalar parameter, by its name: a call's, or one its served member binds to the database's clock. */
	readonly param: (name: string) => ScalarParamDecl
	/** The heading of a member slot or a relation parameter a key reads (core/certificate.ts InputKey). */
	readonly input: (input: Exclude<InputKey, FilledInput>) => Heading
	/**
	 * A stratum's host-filled rows a key reads (core/certificate.ts InputKey `filled`), the walk's nested rows or a fresh
	 * fill's members, in the IR's own terms (FilledAt).
	 */
	readonly filled: (input: FilledInput) => FilledAt
	/** A context the session's claims hold, by its name: its heading, every field it declares. */
	readonly context: (context: string) => NonEmptyReadonlyArray<HeadingColumn>
	/**
	 * The column of `relation` a key's text names (core/certificate.ts KeyField `field`, FoundKey `column`, by ir/law.ts
	 * columnKey): a field by its name, or a law column the law model adds to its table by its identifier, which a key
	 * over a selected side holds and a read of the table binds (program/isolation/input.ts nativeKeys).
	 */
	readonly column: (relation: string, key: string) => IndexColumn
	/** Where a lookup of `relation` reading `columns` reads it (LookupSource). */
	readonly lookup: (relation: string, columns: NonEmptyReadonlyArray<IndexColumn>) => LookupSource
	/** A relation a key is generated at (core/certificate.ts GeneratedKey), as the write's laws hold it: one the write
	 * writes, whose stored generated field computes the key. */
	readonly generated: (relation: string) => RelationInfo
}

/**
 * Where a key site's lookup reads its relation, which it reads every row of at its key, by the columns it reads
 * (`lookupIn`):
 *
 * - `member`: by the names the member's queries read it by, which hold every column it reads: reality's table, or a
 *   role's whole view of a relation it holds whole where every column it reads is a field;
 * - `table`: its table, where a role that writes it through a whole entry reads a law column there, which no view
 *   holds (physical/ddl/names.ts roleReadNames) and that entry's policy and grant let it read on every row
 *   (physical/ddl/roles.ts entryGrants): a key over a selected side, whose UNIQUE's index the lookup probes, as the
 *   write's own check of the key reads the column (write/probe.ts atObject);
 * - `outside`: nowhere the role `role`, declared at `at`, reads every row of the relation and every column the lookup
 *   reads (core/errors.ts RoleAccess `lookup`): it holds the relation through a query entry, whose view and grants
 *   narrow its rows, or not at all, or it reads a law column of a relation no whole entry of it writes.
 */
export type LookupSource =
	| { readonly kind: "member" }
	| { readonly kind: "table" }
	| { readonly kind: "outside"; readonly role: string; readonly at: SourceLoc }

/** The names a lookup reads its relation by where it reads it (LookupSource): its table's, or the member's queries'. */
const namesAt = (w: WriteContext, source: Exclude<LookupSource, { readonly kind: "outside" }>) =>
	source.kind === "table" ? w.names : w.cx.names

/** The held sites a site reads a row under: itself where it is held, and every held site its found keys read, at each
 * of its keys, in turn. */
const heldUnder = (site: KeySite): ReadonlyArray<Extract<KeySite, { readonly kind: "held" }>> => [
	...(site.kind === "held" ? [site] : []),
	...siteTuples(site).flatMap((key) =>
		key.flatMap((f) => (f.source.kind === "found" ? heldUnder(f.source.site) : []))
	)
]

/** A source an arm reads, under its alias there, each field by its column. */
interface InputRead {
	readonly alias: string
	readonly columns: ReadonlyMap<string, string>
}

const fieldOf = (read: InputRead, field: string): Expr =>
	col(read.alias, defined(read.columns.get(field), `the column of the field ${field}`))

/**
 * One arm's sources: the FROM items they read and the conditions joining found keys' lookups, filled as the arm reads
 * them, each source's value there, and the values of a site's key fields at its keys (KeySite `keys`, `keys`): its one
 * key's sources' values, or the columns of one derived table of every key, each read by an arm of its own, UNION ALL.
 */
interface ArmReader {
	readonly from: ReadonlyArray<FromItem>
	readonly where: ReadonlyArray<Expr>
	readonly value: (source: KeyValue) => Expr
	readonly keys: (keys: KeyTuples) => NonEmptyReadonlyArray<Expr>
	/** A site's keys as a set (`keySet`): the columns of one derived table of its distinct keys, each read by an arm of
	 * its own, UNION. */
	readonly keySet: (keys: KeyTuples) => NonEmptyReadonlyArray<Expr>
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

/** The lookup of a site in an arm, at the values `key` reads of its key fields there, in their order, once the lookup
 * is named (`lookupIn`). */
type LookupOf = (site: LookupSite, key: () => NonEmptyReadonlyArray<Expr>) => Lookup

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
/** A stratum's filled rows as a key's input (core/certificate.ts InputKey `filled`). */
export type FilledInput = Extract<InputKey, { readonly kind: "filled" }>

/**
 * A filled input in the IR's own terms (KeyBindings `filled`): its stratum (ir/stratum.ts StratumAt), its rows
 * (ir/products.ts FilledRows) and the heading of the layout the call sends them in.
 */
export interface FilledAt {
	readonly stratum: StratumAt
	readonly rows: FilledRows
	readonly heading: Heading
}

const keyReader = (
	w: WriteContext,
	bindings: KeyBindings,
	keyFields: ReadonlyMap<ParamId, ReadonlySet<string>>,
	lookupOf: LookupOf
) => {
	const cx = w.cx
	const slots = new Map<ParamId, NonEmptyReadonlyArray<ArraySlot>>()
	const inputSlots = (input: InputKey): NonEmptyReadonlyArray<ArraySlot> => {
		const parameter = inputId(input)
		return slots.getOrInsertComputed(parameter, () => {
			const heading =
				input.kind === "filled" ? bindings.filled(input).heading : bindings.input(input)
			const origin = { kind: "param", param: parameter } as const
			/** The columns of the input a key reads, its unit key's projection: no other column travels to the borrow. */
			const fields = defined(
				keyFields.get(parameter),
				`the fields the borrow statement reads of ${parameter}`
			)
			const columns = (): ReadonlyArray<RelationColumn> =>
				relationColumns(
					heading.filter((c) => fields.has(c.name)),
					() => cx.supply.column(origin),
					(t) => cx.baseTypeRef(t),
					unchecked
				)
			switch (input.kind) {
				case "member":
					return cx.member(input.slot, input.relation, columns, "the borrow statement")
				case "parameter":
					return cx.params.relation(input.param, columns)
				case "filled": {
					/** The layout's prefix through the last column a key reads (NestedPrefix): the unit's key fields lead it,
					 * so a key of them takes them alone. */
					const at = bindings.filled(input)
					return cx.nestedRows(
						at.stratum,
						input.relation,
						at.rows,
						() => ({
							layout: relationColumns(
								heading,
								() => cx.supply.column(origin),
								(t) => cx.baseTypeRef(t),
								unchecked
							),
							through: heading.findLastIndex((c) => fields.has(c.name)) + 1
						}),
						"the borrow statement"
					)
				}
			}
		})
	}
	const reader = (): ArmReader => {
		const from: Array<FromItem> = []
		const where: Array<Expr> = []
		const inputs = new Map<ParamId, InputRead>()
		const contexts = new Map<string, InputRead>()
		const found = new Map<LookupSite, Lookup>()
		const keys = (all: KeyTuples): NonEmptyReadonlyArray<Expr> => {
			const [one, ...more] = all
			if (!isNonEmpty(more)) {
				return mapNonEmpty(one, (f) => value(f.source))
			}
			const names = mapNonEmpty(one, () => cx.supply.column(internal("borrowed key field")))
			const alias = cx.relationAlias(internal("borrowed keys"))
			const arms = mapNonEmpty(all, (key) => {
				const arm = reader()
				const values = mapNonEmpty(key, (f) => arm.value(f.source))
				return core(values.map(target), arm.from, arm.where)
			})
			from.push(derived(namedQuery(operandSelect(operandUnionAll(arms)), names), alias, false))
			return mapNonEmpty(names, (n) => col(alias, n))
		}
		const keySet = (all: KeyTuples): NonEmptyReadonlyArray<Expr> => {
			const names = mapNonEmpty(all[0], () => cx.supply.column(internal("looked-up key field")))
			const alias = cx.relationAlias(internal("looked-up keys"))
			const arms = mapNonEmpty(all, (key) => {
				const arm = reader()
				const values = mapNonEmpty(key, (f) => arm.value(f.source))
				return distinctCore(mapNonEmpty(values, target), arm.from, arm.where)
			})
			from.push(derived(namedQuery(operandSelect(setOp("UNION", arms)), names), alias, false))
			return mapNonEmpty(names, (n) => col(alias, n))
		}
		const value = (source: KeyValue): Expr => {
			switch (source.kind) {
				case "generated": {
					const relation = bindings.generated(source.relation)
					const field = defined(
						relation.fields.find((f) => f.name === source.field),
						`the generated field ${source.relation}.${source.field} a key is generated at`
					)
					const byField = new Map(source.inputs.map((i) => [i.field, i.value] as const))
					const generated = requestedValue(
						w,
						relation,
						relation.fields.filter((f) => byField.has(f.name)),
						(f) => value(defined(byField.get(f.name), `the input ${f.name} of ${source.field}`))
					)
					return cast(generated(field), cx.baseTypeRef(field.type))
				}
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
					const read = inputs.getOrInsertComputed(inputId(source.input), () => {
						const at = inputSlots(source.input)
						const alias = cx.relationAlias({ kind: "param", param: inputId(source.input) })
						from.push(arrays(arraysSource(at), alias))
						return {
							alias,
							columns: new Map(at[0].columns.map((c) => [c.name, c.definition.name] as const))
						}
					})
					return fieldOf(read, source.field)
				}
				case "found": {
					const site = source.site
					const made = found.getOrInsertComputed(site, () => {
						const lookup = lookupOf(site, () => keys(site.keys))
						from.push(lookup.item)
						appendAll(where, lookup.at)
						return lookup
					})
					return made.column(source.column)
				}
			}
		}
		return { from, where, value, keys, keySet }
	}
	return reader
}

/**
 * A lookup of a point or held site's relation in an arm, under an alias of the arm's, at its key: each key field's
 * column equal to the value `value` reads of its source there, each column it reads by the native column its text
 * names (KeyBindings `column`). It reads every row of the relation at that key, where `bindings` says (KeyBindings
 * `lookup`, LookupSource): by the names the member's queries read it by, or its table where it reads a law column
 * there. A lookup a role cannot make so is refused (core/errors.ts OutsideRole, RoleAccess `lookup`): the borrow rules prove a site's keys
 * over every row of its relation (core/certificate.ts KeySite), so a lookup of the rows a role's query entry narrows to
 * would lock no key of a row it hides.
 */
const lookupIn =
	(
		w: WriteContext,
		bindings: KeyBindings,
		read: ReadonlyMap<LookupSite, ReadonlySet<string>>
	): LookupOf =>
	(site, key) => {
		const native = (c: string): IndexColumn => bindings.column(site.relation, c)
		const columns = new Map(
			[
				...defined(
					read.get(site),
					`the columns the borrow statement reads of a lookup of ${site.relation}`
				)
			].map((c) => [c, native(c)] as const)
		)
		const source = bindings.lookup(
			site.relation,
			extendNonEmpty(
				mapNonEmpty(site.keys[0], (f) => native(f.field)),
				[...columns.values()]
			)
		)
		if (source.kind === "outside") {
			return refuseWith({
				_tag: "OutsideRole",
				at: source.at,
				role: source.role,
				access: {
					kind: "lookup",
					relation: site.relation,
					key: mapNonEmpty(site.keys[0], (f) => f.field)
				}
			})
		}
		const names = namesAt(w, source)
		const alias = w.cx.relationAlias({ kind: "internal", purpose: "learned key" })
		const at = names.relation(site.relation)
		const column = (c: string): Expr => {
			const named = columns.get(c)
			return named === undefined
				? defect(`the column ${c} of a lookup of ${site.relation} no key reads`)
				: col(
						alias,
						named.kind === "field" ? names.column(site.relation, named.field) : named.column
					)
		}
		const values = key()
		return {
			item: table(at.schema, at.name, alias),
			at: mapNonEmpty(site.keys[0], (f, i) =>
				eq(column(f.field), defined(values[i], `the value of the key field ${f.field}`))
			),
			column
		}
	}

/**
 * The conditions that keep an unfounded site's key (KeySite `unfounded`) at the values `values` reads of its unit's key
 * fields, in their order: none, or that no row of the site's relation stands there.
 */
type AbsenceOf = (
	site: Extract<KeySite, { readonly kind: "unfounded" }>,
	values: NonEmptyReadonlyArray<Expr>
) => ReadonlyArray<Expr>

/**
 * An unfounded site's condition in an arm (AbsenceOf): NOT EXISTS a row of its relation at its key, each of its columns
 * equal to the key field's value, a probe of the relation's primary key, which every relation of a unit leads with the
 * unit's key, read where `bindings` says (KeyBindings `lookup`) as a lookup reads it (`lookupIn`). Where the member's
 * role reads no such row, the relation held through a query entry that narrows it or not at all (LookupSource
 * `outside`), no row it reads proves the unit founded, so the condition is none: every key is borrowed, as a bound
 * site's are.
 *
 *   NOT EXISTS (SELECT true FROM <relation> AS "rN" WHERE "rN"."<column 1>" = <value 1> AND …)
 */
const absenceIn =
	(w: WriteContext, bindings: KeyBindings): AbsenceOf =>
	(site, values) => {
		const columns = mapNonEmpty(site.columns, (c) => bindings.column(site.relation, c))
		const source = bindings.lookup(site.relation, columns)
		if (source.kind === "outside") {
			return []
		}
		const names = namesAt(w, source)
		const alias = w.cx.relationAlias({ kind: "internal", purpose: "founding row" })
		const at = names.relation(site.relation)
		return [
			notExists(writtenSublink, () =>
				simpleSelect(
					[target(lit.bool(true))],
					[table(at.schema, at.name, alias)],
					mapNonEmpty(columns, (c, i) =>
						eq(
							col(alias, c.kind === "field" ? names.column(site.relation, c.field) : c.column),
							defined(
								values[i],
								`the value of the key field ${c.kind === "field" ? c.field : c.column}`
							)
						)
					)
				)
			)
		]
	}

/**
 * The columns the keys of `sites` read of each lookup site's row (LookupSite), by key (ir/law.ts ColumnKey): its key's,
 * its own `columns` where it is one of `sites`, and each found key's column of it (FoundKey), its key's sites' in turn.
 */
const lookupColumns = (
	sites: ReadonlyArray<KeySite>
): ReadonlyMap<LookupSite, ReadonlySet<string>> => {
	const read = new Map<LookupSite, Set<string>>()
	const visit = (keys: ReadonlyArray<NonEmptyReadonlyArray<KeyField>>): void => {
		for (const { source } of keys.flat()) {
			if (source.kind === "found") {
				lookup(source.site, [source.column])
			}
		}
	}
	const lookup = (site: LookupSite, columns: ReadonlyArray<string>): void => {
		const at = read.getOrInsertComputed(site, () => new Set())
		for (const c of [...site.keys.flatMap((key) => key.map((f) => f.field)), ...columns]) {
			at.add(c)
		}
		visit(site.keys)
	}
	for (const site of sites) {
		switch (site.kind) {
			case "bound":
			case "unfounded":
				visit(site.keys)
				break
			case "learned":
			case "held":
				lookup(site, site.columns)
				break
			case "delta":
				break
		}
	}
	return read
}

/** The conditions of an arm's FROM: none, or their conjunction. */
/** The keys of one site of a borrow as its arm reads them: its source's rows, filtered by `where`, each the key
 * `values` read over it, in the key's order. */
interface SiteValues {
	readonly from: ReadonlyArray<FromItem>
	readonly where: ReadonlyArray<Expr>
	readonly values: NonEmptyReadonlyArray<Expr>
}

/**
 * A site's keys (KeySite) as its arm reads them (SiteValues), a point or held site's by its lookup (`lookupOf`), the
 * arm's last item, after the items its key's sources read (see the module's header).
 */
const siteValues = (
	lookupOf: LookupOf,
	absenceOf: AbsenceOf,
	reader: ArmReader,
	site: KeySite
): SiteValues => {
	switch (site.kind) {
		case "bound": {
			/** Read first: reading a source adds the FROM items and conditions it reads to the arm's. */
			const values = reader.keys(site.keys)
			return { from: [...reader.from], where: reader.where, values }
		}
		case "unfounded": {
			const values = reader.keys(site.keys)
			return {
				from: [...reader.from],
				where: [...reader.where, ...absenceOf(site, values)],
				values
			}
		}
		case "learned":
		case "held": {
			const made = lookupOf(site, () => reader.keySet(site.keys))
			return {
				from: [...reader.from, made.item],
				where: concatNonEmpty(reader.where, made.at),
				values: mapNonEmpty(site.columns, (c) => made.column(c))
			}
		}
		case "delta":
			return defect("a delta site is the judge's, never a flight's")
	}
}

/** The keys of a site (KeySite) of a unit keyed by `key`, declared or derived, as its arm reads them, each key field's
 * value imaged at its type under the installation's codes `codes` (lock.ts lockKey). */
const siteKeys = (
	lookupOf: LookupOf,
	absenceOf: AbsenceOf,
	key: NonEmptyReadonlyArray<UnitKeyField>,
	reader: ArmReader,
	site: KeySite,
	codes: Codebook
): BorrowKeys => {
	const read = siteValues(lookupOf, absenceOf, reader, site)
	return {
		from: read.from,
		where: read.where,
		fields: mapNonEmpty(read.values, (expr, i) =>
			lockKey(expr, defined(key[i], `the key field ${i} of a borrowed lock`).type, codes)
		)
	}
}

/** A site a guard reads again (statement.ts GuardArm): one of a unit borrow's sites that reads a row held under a lock,
 * the first such row's relation, which its refusal names. */
interface GuardedSite {
	readonly lock: Extract<Borrow["lock"], { readonly kind: "unit" | "rows" }>
	readonly exclusive: boolean
	readonly site: KeySite
	readonly relation: string
}

/** The statements of a write's flight borrows (see the module's header): its borrow statement alone, where no site
 * reads a row held under a lock; else its borrow statement and its guard. */
export type FlightBorrows =
	| { readonly kind: "unguarded"; readonly borrow: WriteStatement<BorrowResult> }
	| {
			readonly kind: "guarded"
			readonly borrow: WriteStatement<BorrowResult>
			readonly guard: WriteStatement<BorrowResult>
	  }

/** The sites the guard of a write borrowing `borrows` reads again (GuardedSite): each site of a unit or rows borrow it
 * takes in flight that reads a row held under a lock. */
const guardedSites = (borrows: ReadonlyArray<Borrow>): ReadonlyArray<GuardedSite> =>
	borrows.flatMap((b): ReadonlyArray<GuardedSite> => {
		const lock = b.lock
		if (b.at !== "flight" || lock.kind === "series") {
			return []
		}
		return b.keys.flatMap((site) => {
			const held = heldUnder(site)[0]
			return held === undefined
				? []
				: [{ lock, exclusive: b.mode === "exclusive", site, relation: held.relation }]
		})
	})

/**
 * The relations the guard of a write borrowing `borrows` names in its refusals (core/errors.ts TransientReason
 * `LookupMoved`): each guarded site's (GuardedSite), each once, in code point order; none where it has no guard. A
 * relation the write reads held need not be one it writes, a stored derived relation among them, so its role's
 * classifier reads these names apart from the relations it writes (served/forms.ts ServedRefusals `guarded`).
 */
export const guardedRelations = (borrows: ReadonlyArray<Borrow>): ReadonlyArray<string> =>
	[...new Set(guardedSites(borrows).map((g) => g.relation))].toSorted(compareStrings)

/**
 * The statements of a write's flight borrows (see the module's header): none where it borrows nothing in flight; its
 * borrow statement alone where no site of them reads a row held under a lock; else its recording borrow statement and
 * the guard of every such site.
 */
export const borrowStatements = (
	w: WriteContext,
	bindings: KeyBindings,
	borrows: ReadonlyArray<Borrow>
): FlightBorrows | undefined => {
	const flight = borrows.filter((b) => b.at === "flight")
	if (!isNonEmpty(flight)) {
		return undefined
	}
	const guarded = guardedSites(flight)
	const bulk = [
		...new Map(
			flight.filter((b) => bindings.bulk(b.lock)).map((b) => [lockName(b.lock), b.lock])
		).values()
	]
	const borrow = (recorded: boolean) =>
		buildBorrow(w, () => flightArms(w, bindings, flight), recorded, bulk)
	return isNonEmpty(guarded)
		? {
				kind: "guarded",
				borrow: borrow(true),
				guard: buildGuard(w, () => guardArms(w, bindings, guarded))
			}
		: { kind: "unguarded", borrow: borrow(false) }
}

/**
 * The fields the keys of `sites` read of each relation input, by its id (ir/products.ts inputId): every input source of every key field of
 * each, a found key's site's own in turn.
 */
const inputFields = (sites: ReadonlyArray<KeySite>): ReadonlyMap<ParamId, ReadonlySet<string>> => {
	const read = new Map<ParamId, Set<string>>()
	const visit = (keys: ReadonlyArray<NonEmptyReadonlyArray<KeyField>>): void => {
		for (const { source } of keys.flat()) {
			switch (source.kind) {
				case "input":
					read.getOrInsertComputed(inputId(source.input), () => new Set()).add(source.field)
					break
				case "found":
					visit(source.site.keys)
					break
				case "generated":
					visitGenerated(source)
					break
				case "param":
				case "context":
				case "constant":
					break
			}
		}
	}
	const visitGenerated = (key: GeneratedKey): void => {
		for (const { value } of key.inputs) {
			if (value.kind === "input") {
				read.getOrInsertComputed(inputId(value.input), () => new Set()).add(value.field)
			} else if (value.kind === "generated") {
				visitGenerated(value)
			}
		}
	}
	for (const site of sites) {
		visit(siteTuples(site))
	}
	return read
}

/** The key fields of a unit lock, declared or derived. */
const lockFields = (
	bindings: KeyBindings,
	lock: Extract<Borrow["lock"], { readonly kind: "unit" | "rows" }>
): NonEmptyReadonlyArray<UnitKeyField> =>
	lock.kind === "unit" ? bindings.unitKey(lock.unit) : bindings.rowsKey(lock.relation)

/** The borrow statement's arms, lowered inside it: each series' lock, and each unit borrow's sites, a declared unit's or
 * a derived one's, one arm each. */
const flightArms = (
	w: WriteContext,
	bindings: KeyBindings,
	flight: NonEmptyReadonlyArray<Borrow>
): NonEmptyReadonlyArray<BorrowArm> => {
	const sites = flight.flatMap((b) => b.keys)
	const lookupOf = lookupIn(w, bindings, lookupColumns(sites))
	const absenceOf = absenceIn(w, bindings)
	const reader = keyReader(w, bindings, inputFields(sites), lookupOf)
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
		const key = lockFields(bindings, lock)
		return b.keys.map((site) => ({
			kind: "keyed",
			lock,
			exclusive,
			keys: siteKeys(lookupOf, absenceOf, key, reader(), site, w.cx.names.codes)
		}))
	}
	const arms = flight.flatMap(armsOf)
	return isNonEmpty(arms) ? arms : defect("a borrow statement of no arm")
}

/** The guard's arms, lowered inside it: each guarded site's, its keys read again as the borrow statement reads them. */
const guardArms = (
	w: WriteContext,
	bindings: KeyBindings,
	guarded: NonEmptyReadonlyArray<GuardedSite>
): NonEmptyReadonlyArray<GuardArm> => {
	const sites = guarded.map((g) => g.site)
	const lookupOf = lookupIn(w, bindings, lookupColumns(sites))
	const absenceOf = absenceIn(w, bindings)
	const reader = keyReader(w, bindings, inputFields(sites), lookupOf)
	return mapNonEmpty(guarded, (g) => ({
		kind: "keyed",
		lock: g.lock,
		exclusive: g.exclusive,
		relation: g.relation,
		keys: siteKeys(
			lookupOf,
			absenceOf,
			lockFields(bindings, g.lock),
			reader(),
			g.site,
			w.cx.names.codes
		)
	}))
}

/**
 * The facts of every lock kind `borrows` takes in flight (lower/conservative/types.ts LockRank), each once: its class
 * field, of its class among the installation's lock classes, and its rank, its place in the installation's lock order
 * `order` (core/certificate.ts LockOrder), which the write's lock placeholders bind (runtime/lower/slots.ts); or, where
 * `order` ranks a kind not at all, that kind's refusal (UnrankedLock). Certification
 * ranks every write it serves under the order of every served write's borrows, which ranks each of them; a test's write
 * compiled beside them may borrow what it does not.
 */
export const lockRanks = (
	borrows: ReadonlyArray<Borrow>,
	order: LockOrder
): Result.Result<ReadonlyArray<LockRank>, CompileError> => {
	const ranks = new Map<string, LockRank>()
	for (const b of borrows) {
		if (b.at !== "flight") {
			continue
		}
		const facts = lockFacts(order, b.lock)
		if (facts === undefined) {
			return Result.err(
				CompileError.make({
					_tag: "UnrankedLock",
					at: SourceLoc("the write's borrows", []),
					lock: b.lock
				})
			)
		}
		ranks.getOrInsert(lockName(b.lock), Object.freeze({ lock: b.lock, ...facts }))
	}
	return Result.ok(Object.freeze([...ranks.values()]))
}
