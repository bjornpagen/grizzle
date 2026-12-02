/**
 * What a read asks an index for that no B-tree entry holds, as this oracle models it, independently of the compiler.
 *
 * A paged read's order (`seekUnrepresentable`): independently of the compiler's own cut (logical/order.ts
 * keyedPrefix), which it tests, the order's shortest prefix that holds a key of the read's rows (`keyedPrefix`), every
 * key after it ordering nothing, since no two rows tie on it. A page seek over that prefix needs a B-tree entry of its
 * columns, which representability's lookupEntry judges (schema/representability.ts), as the plan model's own entries
 * are judged against nbtree's BTMaxItemSize: a text of no byte bound in it is no entry's.
 *
 * An equality lookup (`lookupUndigested`): a match of a stored relation that states a text field of no byte bound equal
 * to a value, which no B-tree entry holds, and no digest of it stands beside it in these schemas (docs/limits.md "Keys
 * and indexes": a lookup with no digest to seek by is UnrepresentableKey, as a key is).
 */

import { Array as Arr, Option } from "effect"
import { datumBound, lookupEntry } from "#compiler/schema/representability.ts"
import { fieldDescOf } from "#test/support/oracle/gen/domain.ts"
import { keysOf } from "#test/support/oracle/public/delivery.ts"
import type {
	Match,
	Operand,
	OrderKey,
	ParentColumn,
	ProgramCase,
	ProgramField,
	ProgramQuery,
	Root,
	Rule
} from "#test/support/oracle/public/program.ts"

/**
 * The keys of a root's rows, each the names of the heading's columns it holds, as the program language proves them:
 * the whole heading, every root's rows being a set; and for a root of one rule matching one source and folding none,
 * each key of that source (delivery.ts keysOf) every field of which the rule binds to a variable its head delivers.
 */
const rootKeys = (root: Root): ReadonlyArray<ReadonlySet<string>> => {
	const whole = new Set(Arr.map(root.heading, (c) => c.name))
	const [arm, ...more] = root.arms
	const [match, ...joined] = arm.matches
	if (more.length > 0 || joined.length > 0) {
		return [whole]
	}
	if (Arr.some(arm.head, (h) => h.kind === "count" || h.kind === "fold")) {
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

/** Whether a B-tree entry holds the columns of `prefix` in its order, each its column type's widest datum. */
const entryHolds = (prefix: Arr.NonEmptyReadonlyArray<OrderKey>): boolean =>
	lookupEntry(
		Arr.map(prefix, (k) => ({
			name: k.column.name,
			datum: datumBound(fieldDescOf(k.column.type)),
			nullable: false,
			role: "order" as const
		}))
	).ok

/**
 * Whether one of `c`'s paged reads asks a page seek no B-tree entry holds: its order's keyed prefix (`keyedPrefix`,
 * over `rootKeys`) holds a column lookupEntry refuses, a text of no byte bound or an entry past BTMaxItemSize, which
 * grizzle refuses as UnrepresentableKey. Each column's descriptor is the one the generator declares it with (gen/domain.ts
 * fieldDescOf), the oracle's own.
 */
export const seekUnrepresentable = (c: ProgramCase): boolean =>
	Arr.some(c.reads, (read) => {
		if (read.kind !== "query" || read.query.delivery.kind !== "ordered") {
			return false
		}
		const prefix = keyedPrefix(read.query.delivery.order, rootKeys(read.query))
		return !entryHolds(prefix)
	})

/** Whether `field` is a text no B-tree entry holds: a text of no byte bound (representability.ts datumBound). */
const unboundedText = (field: ProgramField): boolean =>
	field.type.carrier === "text" && datumBound(fieldDescOf(field.type)) === undefined

/** The rules a query states: its arms, and its attachments' children's, each rule's interior stages' among them. */
const queryRules = (q: ProgramQuery<ParentColumn>): ReadonlyArray<Rule<ParentColumn>> => [
	...Arr.flatMap(q.arms, ruleAndInteriors),
	...Arr.flatMap(q.attachments, (a) => queryRules(a.child))
]

/** A rule and the rules of the interior stages its matches read (r.interior). */
const ruleAndInteriors = (rule: Rule<ParentColumn>): ReadonlyArray<Rule<ParentColumn>> => [
	rule,
	...Arr.flatMap(rule.matches, (m) =>
		m.source.kind === "interior" ? ruleAndInteriors(m.source.rule) : []
	)
]

/**
 * Whether one of `rule`'s matches of a stored relation looks a text of no byte bound up by equality with no key of the
 * relation bound beside it: a field it binds to a literal, a parameter or a parent's column, or to a variable another
 * match or a negation of the rule also binds, a join or a correlation, or that an `eq` comparison states equal to a
 * value or another variable; or a field a negation of a stored relation binds, which it probes at the rule's variables,
 * every field it binds. A match's fields bound to a literal, a parameter or a parent's column, a negation's every
 * field, bind no key of the relation beside it (delivery.ts keysOf). Either side of a join may be the one the plan
 * probes, so a text either side binds is read as looked up, its other side's variables as no key's.
 */
const ruleUndigested = (rule: Rule<ParentColumn>): boolean => {
	const occurrences = new Map<number, number>()
	const count = (id: number) => occurrences.set(id, (occurrences.get(id) ?? 0) + 1)
	for (const m of rule.matches) {
		for (const id of new Set(
			Arr.flatMap(m.bindings, (b) => (b.operand.kind === "var" ? [b.operand.var.id] : []))
		)) {
			count(id)
		}
	}
	for (const n of rule.negations) {
		for (const id of new Set(Arr.map(n.bindings, (b) => b.var.id))) {
			count(id)
		}
	}
	const compared = new Set(
		Arr.flatMap(rule.where, (c) =>
			c.op === "eq" ? [c.left.id, ...(c.right.kind === "var" ? [c.right.var.id] : [])] : []
		)
	)
	const fixed = (o: Operand<ParentColumn>): boolean => o.kind === "literal" || o.kind === "param" || o.kind === "parent"
	const equated = (o: Operand<ParentColumn>): boolean =>
		fixed(o) ||
		(o.kind === "var" && ((occurrences.get(o.var.id) ?? 0) > 1 || compared.has(o.var.id)))
	const refused = (
		fields: ReadonlyArray<ProgramField>,
		looked: ReadonlyArray<ProgramField>,
		keys: ReadonlyArray<ReadonlyArray<ProgramField>>
	): boolean =>
		Arr.some(looked, unboundedText) &&
		!Arr.some(keys, (key) => Arr.every(key, (f) => Arr.some(fields, (b) => b.name === f.name)))
	const matchRefused = (m: Match<ParentColumn>): boolean =>
		m.source.kind === "stored" &&
		refused(
			Arr.flatMap(m.bindings, (b) => (fixed(b.operand) ? [b.field] : [])),
			Arr.flatMap(m.bindings, (b) => (equated(b.operand) ? [b.field] : [])),
			keysOf(m.source)
		)
	return (
		Arr.some(rule.matches, matchRefused) ||
		Arr.some(
			rule.negations,
			(n) =>
				n.source.kind === "stored" &&
				refused(
					Arr.map(n.bindings, (b) => b.field),
					Arr.map(n.bindings, (b) => b.field),
					keysOf(n.source)
				)
		)
	)
}

/**
 * Whether one of `c`'s reads looks a text of no byte bound up by equality, with no digest of it to seek by and no key
 * of its relation bound beside it (`ruleUndigested`), in any rule it states: a query's arms, its attachments' children,
 * their interior stages, and a heterogeneous union's arms. An imported query is an earlier read of the case, judged as
 * that read. grizzle refuses each as UnrepresentableKey (KeyFault `undigestedText`, physical/indexes/engine.ts
 * refusedUndigested), the whole installation with it.
 */
export const lookupUndigested = (c: ProgramCase): boolean =>
	Arr.some(c.reads, (read) => {
		switch (read.kind) {
			case "query":
				return Arr.some(queryRules(read.query), ruleUndigested)
			case "mixed":
				return Arr.some(read.root.arms, (arm) => Arr.some(ruleAndInteriors(arm.rule), ruleUndigested))
			case "key":
			case "handle":
				return false
		}
	})
