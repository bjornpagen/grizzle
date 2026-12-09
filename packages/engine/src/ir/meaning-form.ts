/**
 * The meaning form of a normal DAG (ir/dag.ts normalizeWithin), what a law's check is identified by
 * (deploy/snapshot/violation.ts lawChecks, ir/dag.ts meaningIdentityWithin): what the DAG asks of the rows it reads,
 * alpha-invariant, its names in two kinds. A name internal to the DAG, a column of a node's heading and every reference
 * to one, is numbered "c#i" by its first occurrence, as normalizeWithin numbers its variables, so a column a builder
 * names after a field, a region's variable or a filter's column, names nothing the form holds: a field renamed renames
 * no column the form states. A name the DAG reads outside itself, a relation a scan or a delta reads, its fields, the
 * keys it is read by, the closed relation a closed scan or a closed read reads and the roster a type holds, by its
 * closed relation's name, is read through OutsideNames: the DAG's own names (ownNames), or another installation's
 * (deploy/diff/declared.ts PreviousNames), so the form of a law's
 * check, its outside names read as the previous snapshot names them, is the form the previous installation checked
 * where a declaration only renamed what the check reads. A name the other installation names none, new to it, stands
 * marked new (`newName`), as none of its names: a field the target declares under the name a declared rename gave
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
 * Where a rename moves what a form holds, the form is another, and the check runs again: a list the DAG orders by a name
 * a declaration renames, its numbering of what the list holds with it, a region's constants or a head's columns over a
 * renamed field of a derived relation's; a field renamed from or to a name another column of the DAG holds, since a
 * column is numbered by its name wherever it stands, two columns of one name one number; and a handle, in a literal or
 * in a roster a type holds, or a closed fact's field, which the form holds as its own installation names them.
 */
import { parseDerivedName } from "#compiler/core/identity.ts"
import type { VarId } from "#compiler/core/ids.ts"
import { compareStrings } from "#compiler/core/order.ts"
import { isList, isPlainRecord } from "#compiler/core/record.ts"
import { digestedBase, Names } from "#compiler/ir/dag-digest.ts"
import type { TableExpr } from "#compiler/ir/expr.ts"
import type { CompletedOrder, DagTable, Heading, KeySet, TableNode } from "#compiler/ir/rel.ts"
import { Roster } from "#compiler/ir/scalar.ts"

/**
 * How a meaning form names what its DAG reads outside itself, as an installation names it: each relation, and each field
 * of a relation, by that installation's name for it; none for one new to it (deploy/diff/declared.ts PreviousNames).
 */
export interface OutsideNames {
	readonly relation: (relation: string) => string | undefined
	readonly field: (relation: string, field: string) => string | undefined
}

/** The names of a DAG's own installation: every relation and field by its own name. */
export const ownNames: OutsideNames = { relation: (r) => r, field: (_, f) => f }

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
 * The names of one meaning form: each column name numbered "c#i" by its first occurrence, and each outside name, a
 * roster's by its closed relation's, read through `outside`, marked new where `outside` names it none (`newName`).
 */
class FormNames {
	readonly #columns = new Names("c", (s: string) => s)
	readonly #outside: OutsideNames

	constructor(outside: OutsideNames) {
		this.#outside = outside
	}

	column(name: string): string {
		return this.#columns.name(name)
	}

	columns(names: KeySet): ReadonlyArray<string> {
		return names.map((n) => this.column(n))
	}

	heading(heading: Heading) {
		return heading.map((c) => ({ name: this.column(c.name), type: c.type }))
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
	 * A roster a type holds, as its closed relation's outside name (`relation`) names it: the roster itself where that is
	 * its own name, the roster under that name, its order and handles its own, or the name marked new, which no name
	 * parses as (core/identity.ts parseDerivedName).
	 */
	roster(roster: Roster): Roster | string {
		const name = this.relation(roster.closed)
		if (name === roster.closed) {
			return roster
		}
		const held = parseDerivedName(name)
		return held.ok ? new Roster(held.value, roster.order, roster.handles, roster.digest) : name
	}

	/**
	 * The heading of a scan or a delta of `relation`: each column with the field it is, by its outside name, in that
	 * name's code unit order, then numbered.
	 */
	scanned(relation: string, heading: Heading) {
		return heading
			.map((column) => ({ field: this.field(relation, column.name), column }))
			.toSorted((a, b) => compareStrings(a.field, b.field))
			.map(({ field, column }) => ({ field, name: this.column(column.name), type: column.type }))
	}

	/** The heading of any other source, in its order: each column with the field it is, by its own name, numbered. */
	sourced(heading: Heading) {
		return heading.map((c) => ({ field: c.name, name: this.column(c.name), type: c.type }))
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
				rows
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
				keys: _keys,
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
				vars: vars.map((v) => ({ ...v, name: n.column(v.name) })),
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
			const { kind, id, heading, meta: _meta, loc: _loc, input, bound, keys, aggs, ...rest } = node
			return {
				...nothing(rest),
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
				aggs: aggs.map((a) => ({ ...a, name: n.column(a.name) }))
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
				fn,
				op,
				args,
				filter,
				frame,
				out,
				rule,
				...rest
			} = node
			return {
				...nothing(rest),
				kind,
				id,
				heading: n.heading(heading),
				input,
				partition: n.columns(partition),
				order: n.order(order),
				fn,
				op,
				args,
				filter,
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
			const { kind, id, heading, meta: _meta, loc: _loc, function: called, args, ...rest } = node
			return {
				...nothing(rest),
				kind,
				id,
				heading: n.sourced(heading),
				function: called,
				args: args.map((a) => (a.kind === "value" ? a : { ...a, columns: n.heading(a.columns) }))
			}
		}
	}
}

/**
 * An expression's meaning form: a column reference with its column numbered; a closed read (C.at, C.has, C.row) with
 * its relation and payload field read through `n` and the facts it reads (`facts`), since it names its closed relation
 * and none of its facts, which the installation's constants hold apart from the DAG, as a Closed node holds the facts it
 * scans; every other kind as the DAG holds it, which holds no column name.
 */
const exprForm = (
	e: TableExpr,
	n: FormNames,
	facts: (relation: string, payload: ReadonlyArray<string>) => object
): object => {
	switch (e.kind) {
		case "column":
			return { ...e, column: { node: e.column.node, name: n.column(e.column.name) } }
		case "closedAt":
			return {
				...e,
				relation: n.relation(e.relation),
				field: n.field(e.relation, e.field),
				facts: facts(e.relation, [e.field])
			}
		case "closedHas":
		case "closedRow":
			return { ...e, relation: n.relation(e.relation), facts: facts(e.relation, []) }
		case "value":
		case "param":
		case "literal":
		case "op":
		case "cast":
		case "domainCast":
		case "cond":
		case "variant":
		case "call":
			return e
	}
}

/**
 * `value` with each roster it holds, in a type of a heading, an expression or a closed read's facts, as `n` names it
 * (FormNames roster): each list and plain record that holds one built again, and every other value, and each container
 * that holds none, the same, so facts that hold none are the facts whose canonical text a digest writes where they
 * stand (ir/dag.ts StatedFacts texts).
 */
const rostersIn = (value: unknown, n: FormNames): unknown => {
	if (value instanceof Roster) {
		return n.roster(value)
	}
	if (isList(value)) {
		const named = value.map((v) => rostersIn(v, n))
		return named.every((v, at) => v === value[at]) ? value : named
	}
	if (isPlainRecord(value)) {
		const entries = Object.entries(value)
		const named = entries.map(([key, v]) => [key, rostersIn(v, n)] as const)
		return named.every(([, v], at) => v === entries[at]?.[1]) ? value : Object.fromEntries(named)
	}
	return value
}

/**
 * The meaning form of the normal DAG `normal` (the module header), its outside names read through `outside` and each
 * closed read with the facts `facts` gives it, by its relation and payload, as its own installation names them. Its
 * nodes in their numbers' order, then its expressions in theirs, number the columns they name in that order. Under its
 * own names a form holds each roster as its DAG does, so only another installation's names read the rosters it holds
 * (rostersIn).
 */
export const meaningForm = (
	normal: DagTable,
	outside: OutsideNames,
	facts: (relation: string, payload: ReadonlyArray<string>) => object
): object => {
	const n = new FormNames(outside)
	const nodes = Object.values(normal.nodes).map((node) => nodeForm(node, n))
	const exprs = Object.values(normal.exprs).map((e) => exprForm(e, n, facts))
	return outside === ownNames
		? { roots: normal.roots, nodes, exprs }
		: { roots: normal.roots, nodes: rostersIn(nodes, n), exprs: rostersIn(exprs, n) }
}
