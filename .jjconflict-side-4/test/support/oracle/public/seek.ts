/**
 * Which refusals a case's reads ask of grizzle, as docs/limits.md "Keys and indexes" states them of what no B-tree
 * entry holds, read from the program's own reads, never from the compiler: the oracle's specification of
 * UnrepresentableKey, a refusal grizzle makes of the whole installation.
 *
 * The rule, as the doc states it:
 * - a lookup that states a text of no byte bound equal to a value seeks by its digest, which no generated schema
 *   declares, so it is refused, unless its other equalities bind a key of its relation; a field is stated equal to a
 *   value, a literal, a parameter, a parent's field or a field another match or a negation binds, by a match's binding,
 *   by `Logic.eq` among the rule's filters, among an `Logic.and`'s comparisons or as an `Logic.or`'s only one, and by membership
 *   in an `Logic.in` list of at least one value (`equality`, `connective`, `membership`);
 * - a column a lookup ranges over, one the rule bounds against a value by `Logic.lt` ... `Logic.ge` or `Logic.between`, among the
 *   same filters, stays in its index, so a range over a column no entry holds is refused (`range`);
 * - a take or a page seeks by its order up to the first key that, with those before it, holds a key of its rows, and
 *   a prefix no entry holds is refused (`take seek`, `page seek`).
 *
 * The doc leaves open which access a read takes where several apply, a key's, a seek's, a range's or an equality's, and
 * which of several ranges; which side of a join is probed; whether a key a membership, a join or a negation binds
 * spares a text's equality, and whether a key spares a range; and where a take's or a page's seek ends at a computed
 * key or another match's field. So `possible` holds every refusal the rule allows under any of those readings, and `certain` only the
 * refusals of reads none of them reaches: one rule matching one stored relation, read by one access alone.
 */

import { Array as Arr, Option } from "effect"
import { numericTypmodOf } from "#compiler/ir/scalar.ts"
import {
	type ColumnDatum,
	type DatumBound,
	datumBound,
	lookupEntry
} from "#compiler/schema/representability.ts"
import { fieldDescOf, genCarriers } from "#test/support/oracle/gen/domain.ts"
import { keysOf } from "#test/support/oracle/public/delivery.ts"
import {
	type Between,
	type Binding,
	type Closure,
	type Column,
	type Comparison,
	type Connective,
	hasFilter,
	type InSet,
	isAggregate,
	type Match,
	type Negation,
	type Operand,
	type OrderKey,
	type ParentColumn,
	type ProgramCase,
	type ProgramField,
	type ProgramQuery,
	type ProgramRead,
	type Rule,
	takeOrder,
	type Var
} from "#test/support/oracle/public/program.ts"

/** A lookup column's datum: its widest datum, or none for a text of no byte bound or a bytes field. */
const columnDatum = (bound: DatumBound | undefined): ColumnDatum =>
	bound === undefined ? { kind: "unbounded" } : { kind: "bounded", bound }

/** A refusal the rule states: of a page's or a take's seek, of a text's equality by each form, or of a range. */
export type RefusalReason =
	| "page seek"
	| "take seek"
	| "equality"
	| "connective"
	| "membership"
	| "range"

interface Refusals {
	/** Each refusal the rule allows of one of the case's reads, under every reading of what it leaves open. */
	readonly possible: ReadonlySet<RefusalReason>
	/** Each refusal the rule requires of one of the case's reads, a read by one access alone. */
	readonly certain: ReadonlySet<RefusalReason>
}

/**
 * Whether a column's type is one a field declares (fieldDescOf): a carrier the generators draw (genCarriers), a numeric
 * of its typmod. A computed numeric and a fold's exact sum declare none.
 */
const declaredType = (c: Column): boolean =>
	Arr.some(genCarriers, (g) => g === c.type.carrier) &&
	!(c.type.carrier === "numeric" && numericTypmodOf(c.type) === undefined)

/** Whether a B-tree entry holds `columns`, each its declared type's widest datum; a computed column declares none. */
const entryHolds = (columns: ReadonlyArray<Column>): boolean => {
	const declared = Arr.filter(columns, declaredType)
	return (
		!Arr.isArrayNonEmpty(declared) ||
		lookupEntry(
			"btree",
			Arr.map(declared, (c) => ({
				name: c.name,
				datum: columnDatum(datumBound(fieldDescOf(c.type))),
				nullable: false,
				role: "order" as const
			}))
		).ok
	)
}

/** Whether `field` is a text of no byte bound (representability.ts datumBound), whose equality seeks by a digest. */
const unboundedText = (field: ProgramField): boolean =>
	field.type.carrier === "text" && datumBound(fieldDescOf(field.type)) === undefined

/**
 * The keys of a query's rows, each the names of the heading's columns it holds, as the program language proves them:
 * the whole heading, every query's rows being a set; and for a query of one rule matching one source and folding none,
 * each key of that source (delivery.ts keysOf) every field of which the rule binds to a variable its head delivers.
 */
const queryKeys = (q: ProgramQuery<ParentColumn>): ReadonlyArray<ReadonlySet<string>> => {
	const whole = new Set(Arr.map(q.heading, (c) => c.name))
	const [arm, ...more] = q.arms
	const [match, ...joined] = arm.matches
	if (more.length > 0 || joined.length > 0 || isAggregate(arm)) {
		return [whole]
	}
	/** The heading column a variable bound to `field` is delivered as, none where the head leaves it out. */
	const delivered = (field: string): Option.Option<string> =>
		Option.flatMap(
			Arr.findFirst(match.bindings, (b) => b.field.name === field),
			(b) =>
				b.operand.kind === "var"
					? Option.map(
							Arr.findFirst(
								arm.head,
								(h) => h.kind === "var" && b.operand.kind === "var" && h.var.id === b.operand.var.id
							),
							(h) => h.name
						)
					: Option.none()
		)
	const keyed = Arr.flatMap(keysOf(match.source), (key) => {
		const columns = Arr.map(key, (field) => delivered(field.name))
		return Arr.every(columns, Option.isSome) ? [new Set(Arr.flatMap(columns, Option.toArray))] : []
	})
	return [whole, ...keyed]
}

/** The shortest prefix of `order` whose columns hold one of `keys`, the whole order where none does. */
const keyedPrefix = (
	order: Arr.NonEmptyReadonlyArray<OrderKey>,
	keys: ReadonlyArray<ReadonlySet<string>>
): Arr.NonEmptyReadonlyArray<OrderKey> => {
	const holds = (prefix: ReadonlyArray<OrderKey>): boolean => {
		const names = new Set(Arr.map(prefix, (k) => k.column.name))
		return Arr.some(keys, (key) => Arr.every([...key], (name) => names.has(name)))
	}
	const at = Arr.findFirstIndex(
		Array.from({ length: order.length }, (_, i) => i + 1),
		(n) => holds(order.slice(0, n))
	)
	return Option.match(at, {
		onNone: () => order,
		onSome: (i) => [order[0], ...order.slice(1, i + 1)]
	})
}

/** Whether a seek by `order`, over its prefix up to a key of the rows (`keyedPrefix`), asks an entry none holds. */
const seekRefused = (
	order: Arr.NonEmptyReadonlyArray<OrderKey>,
	keys: ReadonlyArray<ReadonlySet<string>>
): boolean => !entryHolds(Arr.map(keyedPrefix(order, keys), (k) => k.column))

/**
 * The rules query(S).recursive states of a closure (build.ts closureQuery): its base arm each edge from a to b where
 * a < b, and its recursive arm a path to m extended by an edge from m to t where m < t, which reads the edge by its
 * `from` equal to the path's end and its `to` ranged above it.
 */
const closureRules = (closure: Closure): ReadonlyArray<Rule<never>> => {
	const [src, dst] = closure.fields
	const bind = (field: ProgramField, v: Var): Binding<never> => ({
		field,
		operand: { kind: "var", var: v }
	})
	const rule = (
		matches: Arr.NonEmptyReadonlyArray<Match<never>>,
		where: ReadonlyArray<Comparison>
	): Rule<never> => ({
		matches,
		where,
		between: [],
		inSets: [],
		allens: [],
		pointIns: [],
		connectives: [],
		negations: [],
		head: []
	})
	const a: Var = { id: 0, field: closure.from }
	const b: Var = { id: 1, field: closure.to }
	const s: Var = { id: 2, field: src }
	const m: Var = { id: 3, field: dst }
	const t: Var = { id: 4, field: closure.to }
	return [
		rule(
			[{ source: closure.edge, bindings: [bind(closure.from, a), bind(closure.to, b)] }],
			[{ op: "lt", left: a, right: { kind: "var", var: b } }]
		),
		rule(
			[
				{ source: closure, bindings: [bind(src, s), bind(dst, m)] },
				{ source: closure.edge, bindings: [bind(closure.from, m), bind(closure.to, t)] }
			],
			[{ op: "lt", left: m, right: { kind: "var", var: t } }]
		)
	]
}

/**
 * A rule and every rule it states besides, each with its own: the interior stages its matches read (r.interior) and
 * the closures' (query(S).recursive). An imported query is an earlier read of the case, judged as that read.
 */
const statedRules = (rule: Rule<ParentColumn>): ReadonlyArray<Rule<ParentColumn>> => [
	rule,
	...Arr.flatMap(rule.matches, (m): ReadonlyArray<Rule<ParentColumn>> => {
		switch (m.source.kind) {
			case "interior":
				return statedRules(m.source.rule)
			case "closure":
				return closureRules(m.source)
			case "stored":
			case "roster":
			case "import":
			case "relation param":
				return []
		}
	})
]

/** Whether a connective's comparisons are the rule's own filters: an `Logic.and`'s, or an `Logic.or`'s only one. */
const binds = (j: Connective): boolean => j.kind === "and" || j.args.length === 1

/** The rule's comparisons that bind: its filters', and the connectives' that bind (`binds`). */
const bindingComparisons = (rule: Rule<ParentColumn>): ReadonlyArray<Comparison> => [
	...rule.where,
	...Arr.flatMap(rule.connectives, (j) => (binds(j) ? j.args : []))
]

/** A comparison's two sides, each beside the other, its left a variable. */
const sidesOf = (
	left: Var,
	right: Operand<ParentColumn>
): ReadonlyArray<readonly [Operand<ParentColumn>, Operand<ParentColumn>]> => {
	const l: Operand<ParentColumn> = { kind: "var", var: left }
	return [
		[l, right],
		[right, l]
	]
}

/** A range's sides, each beside one it is bounded by: low <= left <= high. */
const betweenSides = (
	b: Between
): ReadonlyArray<readonly [Operand<ParentColumn>, Operand<ParentColumn>]> => [
	...sidesOf(b.left, b.low),
	...sidesOf(b.left, b.high)
]

/** Whether an operand is fixed before any match: a literal, a parameter or a parent's field. */
const fixed = (o: Operand<ParentColumn>): boolean =>
	o.kind === "literal" || o.kind === "param" || o.kind === "parent"

/** Each refusal the rule allows of `rule`'s matches and negations of stored relations. */
const ruleRefusals = (rule: Rule<ParentColumn>): ReadonlyArray<RefusalReason> =>
	givenRefusals(rule, new Set())

/**
 * Each refusal the rule allows of `rule`'s matches and negations of stored relations, the variables `given` names
 * values before any of its matches: an interior rule's head variables its importing match binds to a value, which reach
 * its matches' lookups as a value of the importing rule does (an equality on its head's field is one on the interior's
 * variable), so an interior's stored match is looked up by them as by its own fixed operands.
 */
const givenRefusals = (
	rule: Rule<ParentColumn>,
	given: ReadonlySet<number>
): ReadonlyArray<RefusalReason> => {
	const binders = new Map<number, Array<Match<ParentColumn> | Negation>>()
	const bound = (id: number, by: Match<ParentColumn> | Negation) =>
		binders.getOrInsertComputed(id, () => []).push(by)
	for (const m of rule.matches) {
		for (const b of m.bindings) {
			if (b.operand.kind === "var") {
				bound(b.operand.var.id, m)
			}
		}
	}
	for (const n of rule.negations) {
		for (const b of n.bindings) {
			bound(b.var.id, n)
		}
	}
	const comparisons = bindingComparisons(rule)
	const members: ReadonlyArray<InSet> = Arr.filter(rule.inSets, (s) => s.values.length > 0)
	const ranges = [
		...Arr.flatMap(comparisons, (c) =>
			c.op === "lt" || c.op === "le" || c.op === "gt" || c.op === "ge"
				? sidesOf(c.left, c.right)
				: []
		),
		...Arr.flatMap(rule.between, betweenSides)
	]
	/** Whether `o` is fixed before any match: fixed in itself, or a variable `given` names. */
	const fixedHere = (o: Operand<ParentColumn>): boolean =>
		fixed(o) || (o.kind === "var" && given.has(o.var.id))
	const matchRefusals = (m: Match<ParentColumn>): ReadonlyArray<RefusalReason> => {
		const source = m.source
		/** Whether `o` is a value to `m`: fixed, or a variable another match or a negation binds. */
		const value = (o: Operand<ParentColumn>): boolean =>
			o.kind !== "var" ||
			given.has(o.var.id) ||
			Arr.some(binders.get(o.var.id) ?? [], (by) => by !== m)
		if (source.kind === "interior") {
			const valued = new Set(
				Arr.flatMap(m.bindings, (b) => (value(b.operand) ? [b.field.name] : []))
			)
			return givenRefusals(
				source.rule,
				new Set(
					Arr.flatMap(source.rule.head, (h) =>
						h.kind === "var" && valued.has(h.name) ? [h.var.id] : []
					)
				)
			)
		}
		if (source.kind !== "stored") {
			return []
		}
		/** The field `m` binds to `o`'s variable, none where `o` is no variable of `m`'s. */
		const fieldOf = (o: Operand<ParentColumn>): Option.Option<ProgramField> =>
			Option.map(
				Arr.findFirst(
					m.bindings,
					(b) => b.operand.kind === "var" && o.kind === "var" && b.operand.var.id === o.var.id
				),
				(b) => b.field
			)
		/** The fields of `m` each of `pairs` states bounded by a value of `m`'s, beside the value. */
		const against = (
			pairs: ReadonlyArray<readonly [Operand<ParentColumn>, Operand<ParentColumn>]>
		): ReadonlyArray<{ readonly field: ProgramField; readonly by: Operand<ParentColumn> }> =>
			Arr.flatMap(pairs, ([side, other]) =>
				value(other)
					? fieldOf(side).pipe(
							Option.map((field) => ({ field, by: other })),
							Option.toArray
						)
					: []
			)
		const equalities = (cs: ReadonlyArray<Comparison>) =>
			against(Arr.flatMap(cs, (c) => (c.op === "eq" ? sidesOf(c.left, c.right) : [])))
		const stated = equalities(rule.where)
		const nested = equalities(Arr.flatMap(rule.connectives, (j) => (binds(j) ? j.args : [])))
		const fixedFields = [
			...Arr.flatMap(m.bindings, (b) => (fixedHere(b.operand) ? [b.field] : [])),
			...Arr.flatMap([...stated, ...nested], (e) => (fixedHere(e.by) ? [e.field] : []))
		]
		const keyed = Arr.some(keysOf(source), (key) =>
			Arr.every(key, (f) => Arr.some(fixedFields, (g) => g.name === f.name))
		)
		const looked = (fields: ReadonlyArray<ProgramField>, reason: RefusalReason) =>
			!keyed && Arr.some(fields, unboundedText) ? [reason] : []
		return [
			...looked(
				Arr.flatMap(m.bindings, (b) => (value(b.operand) ? [b.field] : [])),
				"equality"
			),
			...looked(
				Arr.map(stated, (e) => e.field),
				"equality"
			),
			...looked(
				Arr.map(nested, (e) => e.field),
				"connective"
			),
			...looked(
				Arr.flatMap(members, (s) => Option.toArray(fieldOf({ kind: "var", var: s.left }))),
				"membership"
			),
			...(Arr.some(
				against(ranges),
				(r) => !entryHolds([{ name: r.field.name, type: r.field.type }])
			)
				? ["range" as const]
				: [])
		]
	}
	const negationRefusals = (n: Negation): ReadonlyArray<RefusalReason> =>
		n.source.kind === "stored" && Arr.some(n.bindings, (b) => unboundedText(b.field))
			? ["equality"]
			: []
	return [
		...Arr.flatMap(rule.matches, matchRefusals),
		...Arr.flatMap(rule.negations, negationRefusals)
	]
}

/** Each refusal the rule allows of a query: its take's seek, its rules', and its attachments' children's. */
const queryRefusals = (q: ProgramQuery<ParentColumn>): ReadonlyArray<RefusalReason> => [
	...(q.bound.kind === "take" && seekRefused(takeOrder(q.heading, q.bound), queryKeys(q))
		? ["take seek" as const]
		: []),
	...Arr.flatMap(q.arms, (arm) => Arr.flatMap(statedRules(arm), ruleRefusals)),
	...Arr.flatMap(q.attachments, (a) => queryRefusals(a.child))
]

/** Each refusal the rule allows of a read: a query's page seek and its query's, a heterogeneous union's arms'. */
const possibleOf = (read: ProgramRead): ReadonlyArray<RefusalReason> => {
	switch (read.kind) {
		case "query":
			return [
				...(read.query.delivery.kind === "ordered" &&
				seekRefused(read.query.delivery.order, queryKeys(read.query))
					? ["page seek" as const]
					: []),
				...queryRefusals(read.query)
			]
		case "mixed":
			return Arr.flatMap(read.root.arms, (arm) => Arr.flatMap(statedRules(arm.rule), ruleRefusals))
		case "key":
		case "handle":
			return []
	}
}

/** The text a literal or a parameter holds, none for another operand. */
const textOf = (o: Operand<never>): Option.Option<string> =>
	o.kind === "literal" && o.literal.kind === "text"
		? Option.some(o.literal.value)
		: o.kind === "param" && o.param.value.kind === "text"
			? Option.some(o.param.value.value)
			: Option.none()

/**
 * The equality refusals a rule's filters require of its one text variable `v`, a text of no byte bound: every filter
 * an `Logic.eq` or an `Logic.ne` of `v` and a text, among its filters, an `Logic.and`'s or an `Logic.or`'s only one (`binds`), or an
 * `Logic.in` of `v` and texts, and `v`'s values some text satisfies, so no reading of them folds the rule to no row. Each
 * `Logic.eq` among the filters is an `equality`, among a connective's a `connective`, and an `Logic.in` a `membership`.
 */
const equalitiesRequired = (rule: Rule<never>, v: Var): ReadonlyArray<RefusalReason> => {
	const nested = Arr.flatMap(rule.connectives, (j) => j.args)
	const comparisons = [...rule.where, ...nested]
	const texts = (op: "eq" | "ne") =>
		Arr.flatMap(comparisons, (c) => (c.op === op ? Option.toArray(textOf(c.right)) : []))
	if (
		rule.between.length > 0 ||
		!Arr.every(rule.connectives, binds) ||
		!Arr.every(
			comparisons,
			(c) =>
				c.left.id === v.id && (c.op === "eq" || c.op === "ne") && Option.isSome(textOf(c.right))
		) ||
		!Arr.every(
			rule.inSets,
			(s) => s.left.id === v.id && Arr.every(s.values, (t) => t.kind === "text")
		)
	) {
		return []
	}
	const equal = new Set(texts("eq"))
	const unequal = new Set(texts("ne"))
	const lists = Arr.map(rule.inSets, (s) =>
		Arr.flatMap(s.values, (t) => (t.kind === "text" ? [t.value] : []))
	)
	const candidates: Option.Option<ReadonlyArray<string>> =
		equal.size > 0
			? Option.some([...equal])
			: Option.map(Arr.head(lists), (first) =>
					Arr.filter(first, (t) => Arr.every(lists, (list) => list.includes(t)))
				)
	const satisfiable =
		equal.size <= 1 &&
		Option.match(candidates, {
			onNone: () => true,
			onSome: (ts) =>
				Arr.some(ts, (t) => !unequal.has(t) && Arr.every(lists, (list) => list.includes(t)))
		})
	return satisfiable
		? [
				...(Arr.some(rule.where, (c) => c.op === "eq") ? ["equality" as const] : []),
				...(Arr.some(nested, (c) => c.op === "eq") ? ["connective" as const] : []),
				...(rule.inSets.length > 0 ? ["membership" as const] : [])
			]
		: []
}

/**
 * The refusals the rule requires of a read whose root is one rule matching one stored relation, nothing attached,
 * every head key a variable, no negation, Allen atom or point membership, and every field bound to a variable of its
 * own, but for a text of no byte bound bound to a literal or a parameter in a read filtering nothing else: of no key
 * of the relation bound, no other access serves it, so it is read by the one its text asks, and refused for it.
 * - a set read by the text bound, filtering nothing (`equality`), or by one text variable's equalities alone
 *   (`equalitiesRequired`);
 * - a set read by ranges of one text variable against texts alone, `Logic.lt` ... `Logic.ge` among its filters and
 *   `Logic.between`s (`range`);
 * - a take delivered as it is, filtering nothing, whose order leads by a text variable (`take seek`): any prefix of it
 *   holds the text;
 * - a set delivered in an order led by a text variable, paged, filtering nothing (`page seek`).
 */
const certainOf = (read: ProgramRead): ReadonlyArray<RefusalReason> => {
	if (read.kind !== "query") {
		return []
	}
	const q = read.query
	const [rule, ...more] = q.arms
	const [m, ...joined] = rule.matches
	const vars = Arr.flatMap(m.bindings, (b) => (b.operand.kind === "var" ? [b.operand.var] : []))
	const texts = Arr.flatMap(m.bindings, (b) =>
		unboundedText(b.field) && b.operand.kind !== "var" ? Option.toArray(textOf(b.operand)) : []
	)
	if (
		more.length > 0 ||
		joined.length > 0 ||
		q.attachments.length > 0 ||
		m.source.kind !== "stored" ||
		rule.negations.length > 0 ||
		rule.allens.length > 0 ||
		rule.pointIns.length > 0 ||
		!Arr.every(rule.head, (h) => h.kind === "var") ||
		new Set(Arr.map(vars, (v) => v.id)).size !== vars.length ||
		vars.length + texts.length !== m.bindings.length ||
		texts.length > 1
	) {
		return []
	}
	const [text] = texts
	if (text !== undefined) {
		return q.bound.kind === "set" && q.delivery.kind === "set" && !hasFilter(rule)
			? ["equality"]
			: []
	}
	/** Whether an order leads by a heading column the head delivers a text variable of no byte bound as. */
	const leadingText = (order: Arr.NonEmptyReadonlyArray<OrderKey>): boolean =>
		Arr.some(
			rule.head,
			(h) => h.kind === "var" && h.name === order[0].column.name && unboundedText(h.var.field)
		)
	const lefts: ReadonlyArray<Var> = [
		...Arr.map(rule.where, (c) => c.left),
		...Arr.flatMap(rule.connectives, (j) => Arr.map(j.args, (c) => c.left)),
		...Arr.map(rule.inSets, (s) => s.left),
		...Arr.map(rule.between, (b) => b.left)
	]
	const filtered = Arr.dedupeWith(lefts, (x, y) => x.id === y.id)
	const [v, ...others] = filtered
	if (q.delivery.kind === "set" && q.bound.kind === "take") {
		return !hasFilter(rule) && leadingText(q.bound.order) ? ["take seek"] : []
	}
	if (q.bound.kind === "set" && q.delivery.kind === "ordered") {
		return !hasFilter(rule) && leadingText(q.delivery.order) ? ["page seek"] : []
	}
	if (
		q.bound.kind !== "set" ||
		q.delivery.kind !== "set" ||
		v === undefined ||
		others.length > 0 ||
		!unboundedText(v.field)
	) {
		return []
	}
	const ranged =
		rule.inSets.length === 0 &&
		rule.connectives.length === 0 &&
		Arr.every(
			rule.where,
			(c) =>
				(c.op === "lt" || c.op === "le" || c.op === "gt" || c.op === "ge") &&
				Option.isSome(textOf(c.right))
		) &&
		Arr.every(rule.between, (b) => Option.isSome(textOf(b.low)) && Option.isSome(textOf(b.high)))
	return ranged ? ["range"] : equalitiesRequired(rule, v)
}

/**
 * The refusals of UnrepresentableKey the rule allows and requires of `c`'s reads (`possibleOf`, `certainOf`): grizzle
 * refuses the whole installation where one of its reads asks one.
 */
export const refusalsOf = (c: ProgramCase): Refusals => ({
	possible: new Set(Arr.flatMap(c.reads, possibleOf)),
	certain: new Set(Arr.flatMap(c.reads, certainOf))
})
