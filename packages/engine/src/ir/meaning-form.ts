/**
 * The meaning form of a normal DAG (ir/dag.ts normalizeWithin), what a law's check is identified by
 * (deploy/snapshot/violation.ts lawChecks, ir/dag.ts meaningIdentityWithin): what the DAG asks of the rows it reads,
 * alpha-invariant, its names in two kinds. A name internal to the DAG, a column of a node's heading and every reference
 * to one, is numbered "c#i" by its first occurrence, as normalizeWithin numbers its variables, so a column a builder
 * names after a field, a region's variable or a filter's column, names nothing the form holds: a field renamed renames
 * no column the form states. A name the DAG reads outside itself, a relation a scan or a delta reads, its fields, the
 * keys it is read by, the closed relation a closed scan or a closed read reads, the roster a type holds, by its closed
 * relation's name, and each handle of a roster wherever the form holds one, is read through OutsideNames: the DAG's own
 * names (ownNames), or another installation's (deploy/diff/declared.ts PreviousNames), so the form of a law's check,
 * its outside names read as the previous snapshot names them, is the form the previous installation checked where a
 * declaration only renamed what the check reads. A name the other installation names none, new to it, stands marked
 * new (`newName`, `newHandle`), as none of its names: a field the target declares under the name a declared rename gave
 * away is another field than the one that installation's record read under that name, though a law that reads it
 * through a derived relation states only the derived relation's names (laws/model/restate.ts restatedLaw), so its
 * check's form, which reads the field, is another and the check runs again. Under its own names a form marks nothing.
 *
 * A form numbers every column name it holds and nothing else: a column name left as written could be read as another
 * column's number, and a name numbered that is no column's, an operator's or a literal's, could be read as another's.
 * Each kind's form reads each of its fields (`nothing`), so a field a kind gains is a type error here until its form
 * reads it. A scan's or a delta's heading is a set of its relation's fields, which a builder orders by name or by
 * declaration, so the form orders it by each field's outside name, which no rename moves; a region's bindings of a
 * source are a set too, ordered by the variable each binds, the region's declaration of it.
 *
 * A handle stands by the other installation's name for it wherever the form holds it (HeldNames): a literal's, a
 * closed fact's, a variant operation's, a variant arm's and a closed id's subset's, and in the roster a type holds,
 * whose digest its handles' names give, so a set's handles and a variant's arms stand in the order that installation's
 * roster gives them, and a closed relation's rows in the order it holds them, by their key's handles as it names them
 * (core/set.ts tupleKeyedSet); a handle's rename, a swap of two handles' names among them, moves no form, and a check
 * whose handles a declaration only renamed is the check the previous installation recorded. Under another
 * installation's names each roster and each type is restated once (heldNames), however many forms and nodes hold it.
 *
 * Where a rename moves what a form holds, the form is another, and the check runs again: a list the DAG orders by a name
 * a declaration renames, its numbering of what the list holds with it, a region's constants or a head's columns over a
 * renamed field of a derived relation's; a field renamed from or to a name another column of the DAG holds, since a
 * column is numbered by its name wherever it stands, two columns of one name one number; and a closed fact's field,
 * which the form holds as its own installation names it.
 */
import { defect, defined } from "@bjornpagen/grizzle-text/base/invariant"
import { mapNonEmpty, type NonEmptyReadonlyArray } from "@bjornpagen/grizzle-text/base/nonempty"
import { parseDerivedName } from "#compiler/core/identity.ts"
import type { ExprId, VarId } from "#compiler/core/ids.ts"
import { compareStrings } from "#compiler/core/order.ts"
import { tupleKeyedSet } from "#compiler/core/set.ts"
import { digestedBase, Names } from "#compiler/ir/dag-digest.ts"
import {
	type CasesRank,
	type ExprTable,
	rankedTable,
	type TableExpr,
	type TableExprOf,
	type TypedLiteral,
	type VariantOp
} from "#compiler/ir/expr.ts"
import {
	aggregateForm,
	callArgs,
	calledForm,
	type CompletedOrder,
	type DagTable,
	type FoldOverOf,
	type Heading,
	type KeySet,
	type TableNode,
	windowCallForm
} from "#compiler/ir/rel.ts"
import {
	type DomainInfo,
	type PlainType,
	Roster,
	rosterOf,
	type ScalarType,
	type VariantArm
} from "#compiler/ir/scalar.ts"

/**
 * How a meaning form names what its DAG reads outside itself, as an installation names it: each relation, each field
 * of a relation and each handle of a roster, by its roster's name, by that installation's name for it; none for one
 * new to it (deploy/diff/declared.ts PreviousNames).
 */
export interface OutsideNames {
	readonly relation: (relation: string) => string | undefined
	readonly field: (relation: string, field: string) => string | undefined
	readonly handle: (roster: string, handle: string) => string | undefined
}

/** The names of a DAG's own installation: every relation, field and handle by its own name. */
export const ownNames: OutsideNames = {
	relation: (r) => r,
	field: (_, f) => f,
	handle: (_, h) => h
}

/**
 * What a kind's form holds past the fields it reads: nothing, as its type says, so a field a kind gains is a type error
 * where its form destructures it.
 */
const nothing = (rest: Readonly<Record<string, never>>): Readonly<Record<string, never>> => rest

/**
 * A name of a relation or a field as a form holds one the other installation names none: `+` and its own name, which
 * reads as no name that installation names, since a relation's or a field's name holds ASCII letters, digits and
 * underscores alone (core/identity.ts parseNameCharacters).
 */
const newName = (name: string): string => `+${name}`

/**
 * A handle as a form holds one the other installation names none: NUL and its own name, which reads as no handle that
 * installation names, since a handle is a text, which holds no NUL (core/text.ts validateText).
 */
const newHandle = (handle: string): string => `\u0000${handle}`

/** A closed read's facts (ir/dag.ts StatedFacts): its key fields and the payload it reads, then its rows over them. */
export interface ClosedReadFacts {
	readonly heading: Heading
	readonly rows: ReadonlyArray<ReadonlyArray<TypedLiteral>>
}

/**
 * What a meaning form reads of the closed relations its DAG reads beside the DAG (ir/dag.ts StatedFacts): the facts a
 * closed read of `relation` naming the payload fields `payload` reads, as the form's names name the rosters they hold
 * (factsUnder); and each closed relation's key fields, in key order, by whose handles its rows stand in order
 * (core/set.ts tupleKeyedSet), none for a relation the installation holds no facts of.
 */
export interface FormFacts {
	readonly read: (relation: string, payload: ReadonlyArray<string>) => object
	readonly key: (relation: string) => ClosedOrder
}

/** A closed relation's key fields, in key order (ir/dag.ts ClosedFacts primary). */
type ClosedKey = NonEmptyReadonlyArray<{ readonly name: string }>

/**
 * The order a closed relation's rows stand in (FormFacts `key`): by the handles of its key fields, `key`, or as stated,
 * for a relation the installation holds no facts of, a Closed node the simplifier makes under a name no declared closed
 * relation has (lower/optimize/simplify/rules.ts toClosed).
 */
export type ClosedOrder =
	| { readonly kind: "keyed"; readonly key: ClosedKey }
	| { readonly kind: "stated" }

/** The handle a closed row's key cell at `at` holds, as each admitted closed relation's does (ir/desc.ts closedRowKey). */
const keyHandle = (row: ReadonlyArray<TypedLiteral>, at: number): string => {
	const cell = row[at]
	return cell?.kind === "handle" ? cell.handle : defect("a closed row's key cell holds a handle")
}

/** A roster as another installation names it (rosterUnder): the roster, and each of its handles by its name there. */
interface RosterUnder {
	readonly roster: Roster
	readonly handles: ReadonlyMap<string, string>
}

/**
 * `roster` as `outside` names it: its closed relation by that installation's name and each handle by that
 * installation's name for it, marked new where it names it none (`newHandle`), its digest taken over the handles' names
 * (Roster.of), as every roster's is where it is made, so a roster none of whose names moves stands as itself. A roster
 * that installation names none, new to it, or under a name that parses as none (core/identity.ts parseDerivedName)
 * stands by its own name with every handle marked new, which no roster of that installation holds.
 */
const rosterUnder = (roster: Roster, outside: OutsideNames): RosterUnder => {
	const name = outside.relation(roster.closed)
	const parsed = name === undefined ? undefined : parseDerivedName(name)
	const held = parsed?.ok === true ? parsed.value : undefined
	const handleOf =
		held === undefined ? newHandle : (h: string) => outside.handle(roster.closed, h) ?? newHandle(h)
	const pairs = roster.handles.map((h) => [h, handleOf(h)] as const)
	return {
		roster: Roster.of(
			held ?? roster.closed,
			roster.order,
			pairs.map(([, to]) => to)
		),
		handles: new Map(pairs)
	}
}

/** A handle's position among `roster`'s handles (Roster rank): each handle a form holds is one of its roster's. */
const rankIn = (roster: Roster, handle: string): number =>
	defined(roster.rank.get(handle), "a handle a form holds, one of its roster's")

/**
 * The roster of the variant a variant operation reads or makes (HeldNames variantOp), a variant's own: no domain is
 * over a variant (ir/scalar.ts DomainBase).
 */
const variantRoster = (t: ScalarType): Roster =>
	t.carrier === "variant"
		? t.variant.roster
		: defect("a variant operation's variant, of a variant's type")

/** The roster of a literal's type where it holds a handle or a set's handles (ir/scalar.ts rosterOf). */
const literalRoster = (t: ScalarType): Roster =>
	defined(rosterOf(t), "a handle's literal's type, a closed id's or a set's")

/**
 * A type as `held` names the rosters it holds (HeldNames type): a closed id's roster and subset, a set's roster, a
 * variant's roster and arms, a range's endpoint and a domain's base and predicate, each restated; every other type
 * as it is, which holds no roster.
 */
const typeUnder = (t: ScalarType, held: HeldNames): unknown =>
	t.domain === undefined ? plainUnder(t, held) : { ...t, domain: domainUnder(t.domain, held) }

/** A plain type as `held` names the rosters it holds (typeUnder). */
const plainUnder = (t: PlainType, held: HeldNames): unknown => {
	switch (t.carrier) {
		case "code":
			return {
				...t,
				roster: held.roster(t.roster),
				only: t.only === undefined ? undefined : held.handles(t.roster, t.only)
			}
		case "bits":
			return { ...t, roster: held.roster(t.roster) }
		case "variant":
			return variantUnder(t, held)
		case "range4":
		case "range8":
		case "rangeDate":
			return { ...t, range: { ...t.range, endpoint: held.type(t.range.endpoint) } }
		case "int2":
		case "int4":
		case "int8":
		case "numeric":
		case "float4":
		case "float8":
		case "money":
		case "bool":
		case "uuid":
		case "date":
		case "inet":
		case "cidr":
		case "text":
		case "bytes":
		case "vector":
		case "tsvector":
		case "exactInteger":
		case "exactMoney":
		case "sha256":
		case "enUsAl2Key":
			return t
	}
}

/** A domain as `held` names the rosters it holds (typeUnder): its base's, and its predicate's (HeldNames predicate). */
const domainUnder = (domain: DomainInfo, held: HeldNames): unknown => ({
	...domain,
	base: held.type(domain.base),
	predicate: held.predicate(domain.predicate)
})

/**
 * A variant as `held` names the rosters it holds (typeUnder): its roster, and each arm's handle, fields and check, the
 * arms in the order of the roster as `held` names it, as a variant holds its arms in its roster's order.
 */
const variantUnder = (
	t: Extract<PlainType, { readonly carrier: "variant" }>,
	held: HeldNames
): unknown => {
	const { variant } = t
	const roster = held.roster(variant.roster)
	return {
		...t,
		variant: {
			...variant,
			roster,
			arms: variant.arms
				.map((arm) => armUnder(arm, variant.roster, held))
				.toSorted((a, b) => rankIn(roster, a.handle) - rankIn(roster, b.handle))
		}
	}
}

/** A variant's arm, of `roster`, as `held` names it (variantUnder): its handle, its fields' types and its check. */
const armUnder = (arm: VariantArm, roster: Roster, held: HeldNames) => ({
	...arm,
	handle: held.handle(roster, arm.handle),
	fields: arm.fields.map((f) => ({ ...f, type: held.type(f.type) })),
	check: held.predicate(arm.check)
})

/**
 * What a meaning form holds of the rosters its DAG reads (FormNames): each type, each expression and a Closed node's
 * rows, as another installation names them (HeldNames), or as the DAG holds them (`asHeld`).
 */
interface HeldForm {
	readonly type: (t: ScalarType) => unknown
	readonly expr: (e: TableExpr, within: Readonly<Record<ExprId, TableExpr>>) => object
	readonly rows: (
		heading: Heading,
		rows: ClosedReadFacts["rows"],
		order: ClosedOrder
	) => ClosedReadFacts["rows"]
}

/** What a form holds under its DAG's own names: each type, expression and row as the DAG holds it. */
const asHeld: HeldForm = { type: (t) => t, expr: (e) => e, rows: (_, rows) => rows }

/**
 * How meaning forms hold the rosters their DAGs read as another installation names them (`outside`): each roster
 * (rosterUnder) and each handle of one, and each type, literal, closed row and expression that holds one, each built
 * again under those names, which a form's canonical text reads as the value built where nothing it holds moves. Each
 * roster is restated once under those names, by its identity, its order, name and digest (ir/scalar.ts Roster), and
 * each type once, by itself, for every form under them (heldNames), so the checks of a draft, which read the previous
 * snapshot's names, restate a roster their nodes and expressions hold once for all of them.
 */
class HeldNames implements HeldForm {
	readonly #outside: OutsideNames
	readonly #rosters = new Map<string, RosterUnder>()
	readonly #types = new WeakMap<ScalarType, unknown>()

	constructor(outside: OutsideNames) {
		this.#outside = outside
	}

	#under(roster: Roster): RosterUnder {
		return this.#rosters.getOrInsertComputed(
			`${roster.order}:${roster.closed}:${roster.digest}`,
			() => rosterUnder(roster, this.#outside)
		)
	}

	roster(roster: Roster): Roster {
		return this.#under(roster).roster
	}

	handle(roster: Roster, handle: string): string {
		return defined(
			this.#under(roster).handles.get(handle),
			"a handle a form holds, one of its roster's"
		)
	}

	/** A handle's rank in `roster` as named here (CasesRank), which a cases' arms stand in. */
	rank(roster: Roster, handle: string): number {
		return rankIn(this.roster(roster), this.handle(roster, handle))
	}

	/**
	 * Handles of `roster`, each once, each by its name here, in the order of the roster as named here, as a set and a
	 * closed id's subset hold handles in their roster's order.
	 */
	handles(roster: Roster, handles: ReadonlyArray<string>): ReadonlyArray<string> {
		const under = this.roster(roster)
		return handles
			.map((h) => this.handle(roster, h))
			.toSorted((a, b) => rankIn(under, a) - rankIn(under, b))
	}

	type(t: ScalarType): unknown {
		return this.#types.getOrInsertComputed(t, () => typeUnder(t, this))
	}

	/**
	 * A predicate's table, a domain's or an arm's check, each expression as named here (`expr`), each cases' arms in the
	 * order of its roster as named here and the table numbered again over them (ir/expr.ts rankedTable); none for none.
	 */
	predicate(table: ExprTable | undefined): unknown {
		if (table === undefined) {
			return undefined
		}
		const ranked = rankedTable(table, (roster, handle) => this.rank(roster, handle))
		return {
			root: ranked.root,
			exprs: Object.fromEntries(
				Object.entries(ranked.exprs).map(([id, e]) => [id, this.expr(e, ranked.exprs)] as const)
			)
		}
	}

	/** A literal of `type`, its handle or its set's handles, of the type's roster, as named here; any other as it is. */
	literal(type: ScalarType, value: TypedLiteral): TypedLiteral {
		if (value.kind === "handle") {
			return { ...value, handle: this.handle(literalRoster(type), value.handle) }
		}
		if (value.kind === "handles") {
			return { ...value, handles: this.handles(literalRoster(type), value.handles) }
		}
		return value
	}

	/**
	 * Rows over `heading`, a Closed node's or a closed read's facts, each cell as named here (`literal`), in the order
	 * that installation holds them: by their `key` fields' handles as named here (`keyed`), as a closed relation holds
	 * its rows by its key's handles' canonical texts.
	 */
	rows(
		heading: Heading,
		rows: ClosedReadFacts["rows"],
		order: ClosedOrder
	): ClosedReadFacts["rows"] {
		const held = rows.map((row) =>
			row.map((cell, at) =>
				this.literal(
					defined(heading[at], "a closed row's cell, a column's of its heading").type,
					cell
				)
			)
		)
		return this.#keyed(heading, held, order)
	}

	/**
	 * Rows as named here (`rows`) in the order of their `key` fields' handles, each among its roster's handles as named
	 * here (core/set.ts tupleKeyedSet), the order a closed relation's admission gives its rows; in the order given where
	 * no key is known, a Closed node the simplifier makes under a name no declared closed relation has
	 * (lower/optimize/simplify/rules.ts toClosed).
	 */
	#keyed(
		heading: Heading,
		rows: ClosedReadFacts["rows"],
		order: ClosedOrder
	): ClosedReadFacts["rows"] {
		if (order.kind === "stated") {
			return rows
		}
		const fields = mapNonEmpty(order.key, (field) => {
			const at = heading.findIndex((c) => c.name === field.name)
			const column = defined(heading[at], "a closed relation's key field, a column of its facts")
			const roster = defined(rosterOf(column.type), "a closed relation's key field, a closed id")
			return { at, handles: this.roster(roster).handles }
		})
		return tupleKeyedSet(
			rows,
			(row, k) => keyHandle(row, defined(fields[k], "a key field at each of its places").at),
			mapNonEmpty(fields, (f) => f.handles)
		)
	}

	/**
	 * An expression of the table `within` as named here: its type, and a literal's value, a variant operation's handle
	 * and a call's parameters' types (`held`).
	 */
	expr(e: TableExpr, within: Readonly<Record<ExprId, TableExpr>>): object {
		return { ...e, ...this.#held(e, within), type: this.type(e.type) }
	}

	/** What an expression holds of a roster past its type, as named here (`expr`); nothing for a kind that holds none. */
	#held(e: TableExpr, within: Readonly<Record<ExprId, TableExpr>>): object {
		switch (e.kind) {
			case "literal":
				return { value: this.literal(e.type, e.value) }
			case "variant":
				return { op: this.#variantOp(e, within) }
			case "call":
				return { params: e.params.map((p) => this.type(p)) }
			case "cases": {
				const roster = literalRoster(
					defined(within[e.args[0]], "the closed id a cases' arms are handles of").type
				)
				return { handles: e.handles.map((h) => this.handle(roster, h)) }
			}
			case "column":
			case "value":
			case "param":
			case "op":
			case "cast":
			case "domainCast":
			case "cond":
			case "closedAt":
			case "closedRow":
			case "closedHas":
				return {}
		}
	}

	/** A variant operation's handle as named here: a field's, of its argument's variant, or a make's, of its own. */
	#variantOp(e: TableExprOf<"variant">, within: Readonly<Record<ExprId, TableExpr>>): VariantOp {
		const { op } = e
		switch (op.kind) {
			case "field": {
				const subject = defined(e.args[0], "the value a variant's field operation reads")
				const roster = variantRoster(defined(within[subject], "the variant a field reads").type)
				return { ...op, handle: this.handle(roster, op.handle) }
			}
			case "make":
				return { ...op, handle: this.handle(variantRoster(e.type), op.handle) }
			case "tag":
			case "digest":
				return op
		}
	}
}

/**
 * How a normal form under `outside` orders a cases' arms (ir/dag.ts normalizeReach): by each handle's rank in its
 * subject's roster as `outside` names it (HeldNames rank), as a set's handles and a variant's arms stand there, so a
 * rename that reorders a roster's handles numbers a cases' branches in the order the other installation's form did.
 */
export const casesRank = (outside: OutsideNames): CasesRank => {
	const held = heldNames(outside)
	return (roster, handle) => held.rank(roster, handle)
}

/** Each installation's names' HeldNames, made where a form under them first reads one: every form's under them. */
const heldUnder = new WeakMap<OutsideNames, HeldNames>()

/** The HeldNames of `outside`, one for every form under it, so each roster and type is restated once under it. */
const heldNames = (outside: OutsideNames): HeldNames =>
	heldUnder.getOrInsertComputed(outside, () => new HeldNames(outside))

/**
 * A closed read's facts as `outside` names the rosters they hold (HeldNames): each column's type and each cell of a
 * roster's type, its rows in the order of their `key` fields' handles there (HeldNames rows), as the previous
 * installation's form reads its facts (ir/dag.ts StatedFacts readUnder).
 */
export const factsUnder = (
	facts: ClosedReadFacts,
	outside: OutsideNames,
	order: ClosedOrder
): object => {
	const held = heldNames(outside)
	return Object.freeze({
		heading: Object.freeze(facts.heading.map((c) => ({ ...c, type: held.type(c.type) }))),
		rows: Object.freeze(held.rows(facts.heading, facts.rows, order))
	})
}

/**
 * The names of one meaning form: each column name numbered "c#i" by its first occurrence, each outside name read
 * through `outside`, marked new where `outside` names it none (`newName`), and each roster and handle as `outside`
 * names them (HeldNames), which under the DAG's own names stand as the DAG holds them.
 */
class FormNames {
	readonly #columns = new Names("c", (s: string) => s)
	readonly #outside: OutsideNames
	/** The rosters and handles as `outside` names them (HeldNames), or as the DAG holds them under its own names. */
	readonly #held: HeldForm
	/** The DAG's expressions, which a variant's field operation reads its argument's type from. */
	readonly #exprs: Readonly<Record<ExprId, TableExpr>>
	/** Each closed relation's key fields, by whose handles its rows stand in order (FormFacts key). */
	readonly #key: FormFacts["key"]

	constructor(
		outside: OutsideNames,
		exprs: Readonly<Record<ExprId, TableExpr>>,
		key: FormFacts["key"]
	) {
		this.#outside = outside
		this.#held = outside === ownNames ? asHeld : heldNames(outside)
		this.#exprs = exprs
		this.#key = key
	}

	column(name: string): string {
		return this.#columns.name(name)
	}

	columns(names: KeySet): ReadonlyArray<string> {
		return names.map((n) => this.column(n))
	}

	/** A type as the form holds it: as `outside` names the rosters it holds (HeldNames type), else as it is. */
	type(t: ScalarType): unknown {
		return this.#held.type(t)
	}

	heading(heading: Heading) {
		return heading.map((c) => ({ name: this.column(c.name), type: this.type(c.type) }))
	}

	order(order: CompletedOrder) {
		return { keys: order.keys.map((k) => ({ column: this.column(k.column), dir: k.dir })) }
	}

	relation(relation: string): string {
		return this.#outside.relation(relation) ?? newName(relation)
	}

	field(relation: string, field: string): string {
		return this.#outside.field(relation, field) ?? newName(field)
	}

	fields(relation: string, fields: ReadonlyArray<string>): ReadonlyArray<string> {
		return fields.map((f) => this.field(relation, f))
	}

	/**
	 * The heading of a scan or a delta of `relation`: each column with the field it is, by its outside name, in that
	 * name's code unit order, then numbered.
	 */
	scanned(relation: string, heading: Heading) {
		return heading
			.map((column) => ({ field: this.field(relation, column.name), column }))
			.toSorted((a, b) => compareStrings(a.field, b.field))
			.map(({ field, column }) => ({
				field,
				name: this.column(column.name),
				type: this.type(column.type)
			}))
	}

	/** The heading of any other source, in its order: each column with the field it is, by its own name, numbered. */
	sourced(heading: Heading) {
		return heading.map((c) => ({
			field: c.name,
			name: this.column(c.name),
			type: this.type(c.type)
		}))
	}

	/**
	 * A Closed node's rows of `closed` over `heading`, each handle as `outside` names it and in the order of its key's
	 * handles there (HeldNames rows), else as they are.
	 */
	rows(closed: string, heading: Heading, rows: ClosedReadFacts["rows"]): ClosedReadFacts["rows"] {
		return this.#held.rows(heading, rows, this.#key(closed))
	}

	/** An expression of the DAG as `outside` names the rosters it holds (HeldNames expr), else as it is. */
	expr(e: TableExpr): object {
		return this.#held.expr(e, this.#exprs)
	}
}

/**
 * A fold's FoldOver as its form states it: a grouped fold's nothing, as every fold's form was before a fold could be
 * total, so its form, and every digest over it, is as it was; a total fold's its keys' outer values and its identities,
 * each under its column.
 */
const overForm = (over: FoldOverOf<ExprId>, n: FormNames): object => {
	switch (over.kind) {
		case "groups":
			return {}
		case "total":
			return {
				over: {
					kind: over.kind,
					keys: over.keys.map((k) => ({ ...k, column: n.column(k.column) })),
					identities: over.identities.map((i) => ({ ...i, name: n.column(i.name) }))
				}
			}
	}
}

/**
 * A node's meaning form: its own fields with each column name numbered and each outside name read through `n`; without
 * its metadata, the claims an analysis proved and what its own fields and its inputs' make (ir/dag-digest.ts unclaimed,
 * ownMeta), its source location, its law, by which its check is recorded, and what digestedFields leaves out of every
 * digest: what the checker stamps on a scan (digestedBase), a delta's keys, an attachment's judged delivery and a
 * union's telling columns, which its analysis chose.
 */
const nodeForm = (node: TableNode, n: FormNames): object => {
	switch (node.kind) {
		case "Base": {
			const {
				kind,
				id,
				heading,
				meta: _meta,
				loc: _loc,
				relation,
				occurrence,
				primaryKey,
				keys,
				relationKind,
				...rest
			} = digestedBase(node)
			return {
				...nothing(rest),
				kind,
				id,
				heading: n.scanned(relation, heading),
				relation: n.relation(relation),
				occurrence,
				primaryKey: n.fields(relation, primaryKey),
				keys: keys.map((k) => n.fields(relation, k)),
				relationKind
			}
		}
		case "Closed": {
			const { kind, id, heading, meta: _meta, loc: _loc, closed, rows, ...rest } = node
			return {
				...nothing(rest),
				kind,
				id,
				heading: n.sourced(heading),
				closed: n.relation(closed),
				rows: n.rows(closed, heading, rows)
			}
		}
		case "Context": {
			const { kind, id, heading, meta: _meta, loc: _loc, context, ...rest } = node
			return { ...nothing(rest), kind, id, heading: n.sourced(heading), context }
		}
		case "InputSet": {
			const { kind, id, heading, meta: _meta, loc: _loc, input, ...rest } = node
			return { ...nothing(rest), kind, id, heading: n.sourced(heading), input }
		}
		case "Delta": {
			const {
				kind,
				id,
				heading,
				meta: _meta,
				loc: _loc,
				relation,
				side,
				rows: _rows,
				...rest
			} = node
			return {
				...nothing(rest),
				kind,
				id,
				heading: n.scanned(relation, heading),
				relation: n.relation(relation),
				side
			}
		}
		case "MatchRegion": {
			const {
				kind,
				id,
				heading,
				meta: _meta,
				loc: _loc,
				scope,
				vars,
				occurrences,
				equalities,
				correlated,
				...rest
			} = node
			const declared = new Map(vars.map((v, at) => [v.id, at] as const))
			const place = (b: { readonly var: VarId }): number => declared.get(b.var) ?? declared.size
			return {
				...nothing(rest),
				kind,
				id,
				heading: n.heading(heading),
				scope,
				vars: vars.map((v) => ({ ...v, name: n.column(v.name), type: n.type(v.type) })),
				occurrences: occurrences.map((o) => ({
					...o,
					bindings: o.bindings
						.toSorted((a, b) => place(a) - place(b))
						.map((b) => ({ ...b, column: n.column(b.column) })),
					constants: o.constants.map((c) => ({ ...c, column: n.column(c.column) }))
				})),
				equalities,
				correlated
			}
		}
		case "Filter": {
			const { kind, id, heading, meta: _meta, loc: _loc, input, pred, ...rest } = node
			return { ...nothing(rest), kind, id, heading: n.heading(heading), input, pred }
		}
		case "Step": {
			const { kind, id, heading, meta: _meta, loc: _loc, input, ...rest } = node
			return { ...nothing(rest), kind, id, heading: n.heading(heading), input }
		}
		case "ProjectSet": {
			const { kind, id, heading, meta: _meta, loc: _loc, input, out, ...rest } = node
			return {
				...nothing(rest),
				kind,
				id,
				heading: n.heading(heading),
				input,
				out: out.map((o) => ({ ...o, name: n.column(o.name) }))
			}
		}
		case "SemiJoin":
		case "AntiJoin": {
			const { kind, id, heading, meta: _meta, loc: _loc, left, right, on, ...rest } = node
			return { ...nothing(rest), kind, id, heading: n.heading(heading), left, right, on }
		}
		case "MarkJoin": {
			const { kind, id, heading, meta: _meta, loc: _loc, left, right, on, mark, ...rest } = node
			return {
				...nothing(rest),
				kind,
				id,
				heading: n.heading(heading),
				left,
				right,
				on,
				mark: n.column(mark)
			}
		}
		case "Union": {
			const {
				kind,
				id,
				heading,
				meta: _meta,
				loc: _loc,
				telling: _telling,
				groups,
				discriminant,
				...rest
			} = node
			return {
				...nothing(rest),
				kind,
				id,
				heading: n.heading(heading),
				groups: groups.map((g) => ({ ...g, heading: n.heading(g.heading) })),
				discriminant: n.columns(discriminant)
			}
		}
		case "Intersect":
		case "Difference": {
			const { kind, id, heading, meta: _meta, loc: _loc, left, right, ...rest } = node
			return { ...nothing(rest), kind, id, heading: n.heading(heading), left, right }
		}
		case "Take": {
			const {
				kind,
				id,
				heading,
				meta: _meta,
				loc: _loc,
				input,
				orders,
				bound,
				correlation,
				...rest
			} = node
			return {
				...nothing(rest),
				kind,
				id,
				heading: n.heading(heading),
				input,
				orders: orders.map((o) => n.order(o)),
				bound,
				correlation: correlation.map((c) => ({ ...c, column: n.column(c.column) }))
			}
		}
		case "Group": {
			const {
				kind,
				id,
				heading,
				meta: _meta,
				loc: _loc,
				input,
				bound,
				keys,
				aggs,
				over,
				...rest
			} = node
			return {
				...nothing(rest),
				...overForm(over, n),
				kind,
				id,
				heading: n.heading(heading),
				input,
				bound: {
					...bound,
					columns: n.columns(bound.columns),
					keyed: bound.keyed.map((k) => ({ ...k, key: n.columns(k.key) })),
					repeats: n.columns(bound.repeats)
				},
				keys: n.columns(keys),
				aggs: aggs.map((a) => ({ ...aggregateForm(a), name: n.column(a.name) }))
			}
		}
		case "Produce": {
			const {
				kind,
				id,
				heading,
				meta: _meta,
				loc: _loc,
				input,
				carried,
				out,
				producer,
				args,
				...rest
			} = node
			return {
				...nothing(rest),
				kind,
				id,
				heading: n.heading(heading),
				input,
				carried: n.columns(carried),
				out: n.column(out),
				producer,
				args
			}
		}
		case "Recursive": {
			const {
				kind,
				id,
				heading,
				meta: _meta,
				loc: _loc,
				name,
				base,
				step,
				self,
				termination,
				origin,
				...rest
			} = node
			return {
				...nothing(rest),
				kind,
				id,
				heading: n.heading(heading),
				name,
				base,
				step,
				self,
				termination,
				origin: n.columns(origin)
			}
		}
		case "SelfRef": {
			const { kind, id, heading, meta: _meta, loc: _loc, recursive, ...rest } = node
			return { ...nothing(rest), kind, id, heading: n.heading(heading), recursive }
		}
		case "ApproximateNearest": {
			const {
				kind,
				id,
				heading,
				meta: _meta,
				loc: _loc,
				source,
				score,
				take,
				params,
				sealed,
				...rest
			} = node
			return {
				...nothing(rest),
				kind,
				id,
				heading: n.heading(heading),
				source,
				score: n.column(score),
				take,
				params,
				sealed
			}
		}
		case "OrderedResult": {
			const { kind, id, heading, meta: _meta, loc: _loc, input, orders, ...rest } = node
			return {
				...nothing(rest),
				kind,
				id,
				heading: n.heading(heading),
				input,
				orders: orders.map((o) => n.order(o))
			}
		}
		case "Attach": {
			const {
				kind,
				id,
				heading,
				meta: _meta,
				loc: _loc,
				parent,
				child,
				name,
				correlation,
				judged: _judged,
				delivered,
				order,
				...rest
			} = node
			return {
				...nothing(rest),
				kind,
				id,
				heading: n.heading(heading),
				parent,
				child,
				name: n.column(name),
				correlation: correlation.map((c) => ({
					parent: n.column(c.parent),
					child: n.column(c.child)
				})),
				delivered,
				order: order === undefined ? undefined : n.order(order)
			}
		}
		case "Forbid": {
			const { kind, id, heading, meta: _meta, loc: _loc, lawId: _lawId, violation, ...rest } = node
			return { ...nothing(rest), kind, id, heading: n.heading(heading), violation }
		}
		case "Window": {
			const {
				kind,
				id,
				heading,
				meta: _meta,
				loc: _loc,
				input,
				partition,
				order,
				op,
				frame,
				out,
				rule,
				...call
			} = node
			return {
				kind,
				id,
				heading: n.heading(heading),
				input,
				partition: n.columns(partition),
				order: n.order(order),
				...windowCallForm(call),
				op,
				frame,
				out: n.column(out),
				rule
			}
		}
		case "OrderedSetAggregate": {
			const {
				kind,
				id,
				heading,
				meta: _meta,
				loc: _loc,
				input,
				keys,
				fn,
				op,
				order,
				fractions,
				outs,
				rule,
				...rest
			} = node
			return {
				...nothing(rest),
				kind,
				id,
				heading: n.heading(heading),
				input,
				keys: n.columns(keys),
				fn,
				op,
				order: n.order(order),
				fractions,
				outs: n.columns(outs),
				rule
			}
		}
		case "Call": {
			const { kind, id, heading, meta: _meta, loc: _loc, function: called, ...rest } = node
			return {
				...nothing(rest),
				kind,
				id,
				heading: n.sourced(heading),
				function: calledForm(called),
				args: callArgs(called).map((a) =>
					a.kind === "value"
						? { ...a, type: n.type(a.type) }
						: { ...a, columns: n.heading(a.columns) }
				)
			}
		}
	}
}

/**
 * An expression's meaning form: what it holds of a roster as `n` names it (FormNames expr), and a column reference with
 * its column numbered; a closed read (C.at, C.has, C.row) with its relation and payload field read through `n` and the
 * facts it reads (FormFacts read), since it names its closed relation and none of its facts, which the installation's
 * constants hold apart from the DAG, as a Closed node holds the facts it scans; every other kind as the DAG holds it,
 * which holds no column name.
 */
const exprForm = (e: TableExpr, n: FormNames, facts: FormFacts): object => {
	const held = n.expr(e)
	switch (e.kind) {
		case "column":
			return { ...held, column: { node: e.column.node, name: n.column(e.column.name) } }
		case "closedAt":
			return {
				...held,
				relation: n.relation(e.relation),
				field: n.field(e.relation, e.field),
				facts: facts.read(e.relation, [e.field])
			}
		case "closedHas":
		case "closedRow":
			return { ...held, relation: n.relation(e.relation), facts: facts.read(e.relation, []) }
		case "value":
		case "param":
		case "literal":
		case "op":
		case "cast":
		case "domainCast":
		case "cond":
		case "cases":
		case "variant":
		case "call":
			return held
	}
}

/**
 * The meaning form of the normal DAG `normal` (the module header), its outside names read through `outside` and each
 * closed read with the facts `facts` gives it, by its relation and payload, as `outside` names the rosters they hold
 * (ir/dag.ts StatedFacts read and readUnder, factsUnder). Its nodes in their numbers' order, then its expressions in
 * theirs, number the columns they name in that order. Under its own names a form holds each roster and handle as its
 * DAG does.
 */
export const meaningForm = (normal: DagTable, outside: OutsideNames, facts: FormFacts): object => {
	const n = new FormNames(outside, normal.exprs, facts.key)
	const nodes = Object.values(normal.nodes).map((node) => nodeForm(node, n))
	const exprs = Object.values(normal.exprs).map((e) => exprForm(e, n, facts))
	return { roots: normal.roots, nodes, exprs }
}
