import { deepEquals } from "@bjornpagen/testing/assert"
import { Array as Arr, Option, Order, Record as Rec, String as Str } from "effect"
import { nominal } from "#compiler/core/brand.ts"
import { valueText } from "#test/support/laws/model.ts"
import { relationSpecOf } from "#test/support/worlds/model/session/state.ts"
import { keysOf } from "#test/support/worlds/model/session/writes.ts"
import type {
	BaseSpec,
	ClosedSpec,
	EntrySpec,
	Occurrence,
	Rule,
	Source,
	Term
} from "#test/support/worlds/model/types.ts"

/**
 * The keys grizzle proves of a role relation (packages/engine/src/ir/keys.ts, logical/props.ts, logical/closure.ts,
 * analysis/derived/world.ts): a read binding fields to literals is proved at most one row exactly when one of the
 * relation's keys lies within the fields it binds, since only a key whose every column is a literal leaves at most one
 * row.
 *
 * - An ordinary relation: its primary key and each declared key. A closed roster: its handle (its values distinct), or
 *   nothing at all when it has at most one member.
 * - A world relation (a query entry): its definition's minimal keys, each a set of head fields, or its
 *   first head field in canonical order when the definition has at most one fact (inheritedKeys keys such a view by
 *   that one column), or the whole heading when nothing narrower is proven.
 * - One rule (a match region under a projection, logical/props.ts projectProps): the rule states dependencies over its
 *   variables: a scan determines every variable it binds once each column of one of its source's keys is bound to a
 *   known variable, a literal or a context field; a context has at most one fact, so its scan needs nothing; an
 *   equality comparison with a literal or a context field fixes its variable, and one between two variables equates
 *   them; a negation only filters (an AntiJoin keeps the left's dependencies). The projection keeps each determinant
 *   (a source key every field of which the occurrence binds, a side of an equality of two variables) whose variables,
 *   the fixed ones aside, each have a head field standing for them (its first copy in canonical order, or the first copy
 *   of a variable that alone determines it), and every head field copying a variable, alone: each determines every head
 *   field its closure reaches, so two copies of one variable determine each other. Head fields are a key when, with
 *   the fields nothing determines, they reach the whole heading by those dependencies.
 * - Several rules (a Union of one heading group): a key of every arm, every two arms told apart by a head field both
 *   fix to different literals, the columns every arm fixes to one literal taken as given; its union keys are the arms'
 *   keys with the separators added, minimized greedily from the end of the heading (no exchange), and the whole
 *   heading. Two head fields equal in every row of every arm (copies of variables one class of its rule's equalities
 *   of two variables) are equal in the union, so its keys are every minimal set that reaches the heading by those
 *   equalities, the columns fixed alike and the union keys.
 *
 * grizzle finds every minimal key of the dependencies it states, with no bound, and so does the model.
 *
 * Those rules are the class of keys grizzle commits to prove (committedEntry): keys of primary and declared keys,
 * dependencies through matches and their literal, variable and context bindings and equalities, a negation as a
 * filter alone, and a union's arms told apart by their separators. Over a role relation of that class grizzle proves
 * every key entryKeyed states, and entryKeyed reads no other relation: it reads a relation as committedEntry mints it.
 * grizzle tells a union's arms apart beyond those separators too (logical/props.ts unionProps, ir/keys.ts Separation):
 * by an absence, an arm's negation of one occurrence, its rows fixing literals, at columns the other draws from one row
 * of its source fixing those literals too (AbsentSeparation, logical/absence.ts), and by a keyed row, two scans of one
 * relation at a declared key's columns fixing one field to different literals (KeyedSeparation). Those it need not
 * prove, so the committed class holds neither; beyond it the model states the plain semantics (semanticKey), which
 * every key grizzle proves must meet, and which grizzle need not reach:
 *
 * - A key of the committed rules tested at the read's fields, not searched for: every arm determines its heading from
 *   them and every two arms are told apart on them (Definition.keyed), whichever keys the search lists. A union key
 *   holding different keys of different arms, which no one arm states beside the separators, is one.
 * - A rule with no row: one of its negations negates only occurrences its own matches imply (each a match's source,
 *   every field it binds bound to the match's term there), so every binding its body makes is one the negation refuses;
 *   or its fixings, its equalities with a constant and its scans of a one-member roster at its handle, fix one class of
 *   its variables (the classes of its equalities of two variables) to two different constants, which no binding holds
 *   at once (agreeingOf), whichever of them it states first. A union's arm with no row contributes none; a world
 *   relation every arm of which has no row is empty, and a read of it is at most one row whatever it binds.
 * - A key by derivation: the read binds the fields, and every arm derives every head field from them through its
 *   sources' keys (a source's one fact at its key's values, the empty key for a context) and its equalities, so a row
 *   of one arm is a function of the fields; and every two arms derive their heads alike, or are told apart, so no row
 *   of one agrees with a row of the other at the fields: by a negation of one negating occurrences the other matches at
 *   terms of the same values, a literal it fixes one the match fixes too (an absence); or by a keyed row, each matching
 *   one source at one of its keys at the same values and holding some field of it to different constants, which the
 *   one fact at that key's value does not hold both of (a keyed separation). Two rows agreeing at the fields agree
 *   everywhere. Under set semantics identical arms are one arm, and they derive alike.
 *
 * A world relation is of the committed class when no arm of it has no row and no two of its arms are identical; a key
 * of the committed class is one entryKeyed states of such a relation. So an arm whose fixings give one class two
 * constants is never read as fixing it to the first: the committed class refuses it, and its plain semantics holds it
 * empty.
 */

/** A relation's minimal keys as grizzle proves them, each in heading order. */
type Keys = ReadonlyArray<ReadonlyArray<string>>

const byText = Order.String

/** A comparison's verdict. */
type Ordering = -1 | 0 | 1

/** A heading in canonical order (packages/engine/src/core/order.ts compareStrings: code-unit order). */
const canonical = (fields: ReadonlyArray<string>): ReadonlyArray<string> =>
	Arr.sort([...new Set(fields)], byText)

/**
 * Key order (logical/closure.ts keyOrder): the shorter first, then the one holding the first heading column only one
 * holds.
 */
const keyOrder =
	(heading: ReadonlyArray<string>) =>
	(a: ReadonlyArray<string>, b: ReadonlyArray<string>): Ordering => {
		if (a.length !== b.length) {
			return a.length < b.length ? -1 : 1
		}
		for (const c of heading) {
			const inA = a.includes(c)
			if (inA !== b.includes(c)) {
				return inA ? -1 : 1
			}
		}
		return 0
	}

const within = (key: ReadonlyArray<string>, fields: ReadonlyArray<string>): boolean =>
	Arr.every(key, (c) => fields.includes(c))

/** The keys among `found` no shorter one lies within, in key order. */
const antichain = (
	heading: ReadonlyArray<string>,
	found: ReadonlyArray<ReadonlyArray<string>>
): ReadonlyArray<ReadonlyArray<string>> =>
	Arr.sort(
		Arr.filter(found, (k) => !Arr.some(found, (o) => o.length < k.length && within(o, k))),
		keyOrder(heading)
	)

/**
 * A view's keys from its definition's root keys (analysis/logical/derived.ts inheritedKeys): its first column when the
 * root has the empty key (at most one fact), the root's nonempty keys otherwise, the whole heading failing those.
 */
const inherited = (heading: ReadonlyArray<string>, root: Keys): Keys => {
	const [first] = heading
	if (Arr.some(root, (k) => k.length === 0)) {
		return [first === undefined ? heading : [first]]
	}
	const nonempty = Arr.filter(root, (k) => k.length > 0)
	return nonempty.length > 0 ? nonempty : [heading]
}

/** A closed roster's keys (props.ts Closed): nothing at all for at most one member, its handle otherwise. */
const closedKeys = (closed: ClosedSpec): Keys => (closed.members.length <= 1 ? [[]] : [["id"]])

/** The keys of the relation a source names, as the scan over it sees them. */
const sourceKeys = (base: BaseSpec, source: Source): Keys => {
	switch (source.kind) {
		case "ordinary":
			return keysOf(base, source.name)
		case "context":
			return [[]]
		case "closed": {
			const closed = Option.getOrUndefined(
				Arr.findFirst(base.closed, (c) => c.name === source.name)
			)
			return closed === undefined ? [] : closedKeys(closed)
		}
	}
}

/** The variables an occurrence binds. */
const varsOf = (o: Occurrence): ReadonlyArray<string> =>
	Arr.flatMap(Rec.values(o.fields), (t) => (t.kind === "var" ? [t.name] : []))

/** A term fixed per evaluation of the rule: a literal, a typed handle or a context's field. */
const fixedTerm = (t: Term): boolean =>
	t.kind === "literal" || t.kind === "handle" || t.kind === "context"

/** A constant's text: a literal's value or a typed handle's member, none for any other term. */
const constantText = (t: Term): string | undefined =>
	t.kind === "literal" ? valueText(t.value) : t.kind === "handle" ? valueText(t.member) : undefined

/** Each variable's class under a rule's equalities of two variables, by a member every variable of the class reaches. */
const classesOf = (rule: Rule): ((name: string) => string) => {
	const joined = new Map<string, string>()
	const classOf = (name: string): string => {
		let at = name
		for (let up = joined.get(at); up !== undefined; up = joined.get(at)) {
			at = up
		}
		return at
	}
	for (const c of rule.comparisons) {
		if (c.op !== "=" || c.left.kind !== "var" || c.right.kind !== "var") {
			continue
		}
		const x = classOf(c.left.name)
		const y = classOf(c.right.name)
		if (x !== y) {
			joined.set(y, x)
		}
	}
	return classOf
}

/** A rule whose fixings agree (agreeingOf), with the constant each fixes a variable to. */
interface Agreeing {
	readonly rule: Rule
	/**
	 * The constant, by its text, a variable is fixed to when a fixing of it fixes it: an equality with a constant, or a
	 * one-member roster's scan at its handle. None for any other variable.
	 */
	readonly constantOf: (name: string) => string | undefined
}

/**
 * A rule's fixings when they agree: each equality of a variable with a constant (constantText) and each scan of a
 * one-member roster at its handle fixes the variable's class (classesOf) to that constant, and every fixing of one
 * class fixes it to one constant. None when two fix one class to two different constants, which no binding holds at
 * once, so the rule has no row, in whatever order it states them.
 */
const agreeingOf = (base: BaseSpec, rule: Rule): Option.Option<Agreeing> => {
	const classOf = classesOf(rule)
	const fixings: ReadonlyArray<readonly [string, string]> = [
		...Arr.flatMap(rule.comparisons, (c) =>
			c.op === "="
				? Arr.flatMap(
						[
							[c.left, c.right],
							[c.right, c.left]
						] as const,
						([x, k]) => {
							const text = constantText(k)
							return x.kind === "var" && text !== undefined ? [[x.name, text] as const] : []
						}
					)
				: []
		),
		...Arr.flatMap(rule.matches, (o) => {
			const roster =
				o.source.kind === "closed"
					? Arr.findFirst(base.closed, (c) => c.name === o.source.name)
					: Option.none()
			const [only, ...more] = Option.match(roster, { onNone: () => [], onSome: (c) => c.members })
			const t = o.fields["id"]
			return only !== undefined && more.length === 0 && t?.kind === "var"
				? [[t.name, valueText(only)] as const]
				: []
		})
	]
	/** The constant each class is fixed to, by its text. */
	const fixedTo = new Map<string, string>()
	for (const [name, text] of fixings) {
		const at = classOf(name)
		const held = fixedTo.get(at)
		if (held !== undefined && held !== text) {
			return Option.none()
		}
		fixedTo.set(at, text)
	}
	const fixed = new Set(Arr.map(fixings, ([name]) => name))
	return Option.some({
		rule,
		constantOf: (name) => (fixed.has(name) ? fixedTo.get(classOf(name)) : undefined)
	})
}

/** One rule as the region and projection grizzle builds of it. */
interface Arm {
	/** Its head fields in canonical order. */
	readonly heading: ReadonlyArray<string>
	/** Whether head fields determine every variable a head field copies. */
	readonly determines: (given: ReadonlyArray<string>) => boolean
	/** The literal a head field is fixed to in every row, by its text, when it is one. */
	readonly literalAt: (field: string) => string | undefined
	/** Its minimal keys, in key order; the empty key when the rule has at most one row. */
	readonly keys: Keys
	/** Whether two head fields are equal in every row: copies of variables its equalities of two variables join. */
	readonly equal: (a: string, b: string) => boolean
}

const armOf = (base: BaseSpec, { rule, constantOf }: Agreeing): Arm => {
	const heading = canonical(Rec.keys(rule.head))
	const scans = Arr.map(rule.matches, (o) => ({
		occurrence: o,
		vars: varsOf(o),
		keys: sourceKeys(base, o.source)
	}))
	const equalities = Arr.filter(rule.comparisons, (c) => c.op === "=")
	/**
	 * The variables `start` determines by the dependencies the rule states: a scan determines every variable it binds
	 * once each column of one of its source's keys is bound to a known variable, a literal or a context field; an
	 * equality with a literal or a context field fixes its variable, and one between two variables equates them.
	 */
	const closure = (start: ReadonlyArray<string>): ReadonlySet<string> => {
		const known = new Set(start)
		const knownTerm = (t: Term): boolean => fixedTerm(t) || (t.kind === "var" && known.has(t.name))
		const learn = (name: string): boolean => {
			const before = known.size
			known.add(name)
			return known.size > before
		}
		let changed = true
		while (changed) {
			changed = false
			for (const s of scans) {
				const fires = Arr.some(s.keys, (k) =>
					Arr.every(k, (column) => {
						const t = s.occurrence.fields[column]
						return t !== undefined && knownTerm(t)
					})
				)
				if (fires) {
					for (const v of s.vars) {
						changed = learn(v) || changed
					}
				}
			}
			for (const c of equalities) {
				if (c.left.kind === "var" && knownTerm(c.right)) {
					changed = learn(c.left.name) || changed
				}
				if (c.right.kind === "var" && knownTerm(c.left)) {
					changed = learn(c.right.name) || changed
				}
			}
		}
		return known
	}
	/** Each variable's class under the equalities of two variables (classesOf). */
	const classOf = classesOf(rule)
	/** The variables nothing determines: a scan of a relation of at most one fact, a literal's or a context's equality. */
	const fixedVars = closure([])
	/** The variable a head field copies, none for a literal or a context field. */
	const copied = (field: string): string | undefined => {
		const t = rule.head[field]
		return t?.kind === "var" ? t.name : undefined
	}
	/** Each variable the head copies, with its first copy in canonical order (logical/props.ts projectProps `copies`). */
	const firstCopy = new Map<string, string>()
	for (const f of heading) {
		const x = copied(f)
		if (x !== undefined && !firstCopy.has(x)) {
			firstCopy.set(x, f)
		}
	}
	/**
	 * The head field standing for a variable: its first copy, else the first copy, in canonical order, of a variable
	 * that alone determines it; none when no copied variable does.
	 */
	const standFor = (x: string): string | undefined => {
		const own = firstCopy.get(x)
		if (own !== undefined) {
			return own
		}
		for (const [y, f] of firstCopy) {
			if (closure([y]).has(x)) {
				return f
			}
		}
		return undefined
	}
	/**
	 * The rule's determinants, the left sides of the dependencies its match region and filter state: each key of a
	 * scan's source every field of which the occurrence binds, read as the variables bound there (a literal or a context
	 * field is a constant, and a key with an unbound field states nothing), and each side of an equality of two variables.
	 */
	const determinants: ReadonlyArray<ReadonlyArray<string>> = [
		...Arr.flatMap(scans, (s) =>
			Arr.flatMap(s.keys, (k): ReadonlyArray<ReadonlyArray<string>> => {
				const terms = Arr.map(k, (column) => s.occurrence.fields[column])
				return Arr.every(terms, (t) => t !== undefined)
					? [Arr.flatMap(terms, (t) => (t.kind === "var" ? [t.name] : []))]
					: []
			})
		),
		...Arr.flatMap(equalities, (c) =>
			c.left.kind === "var" && c.right.kind === "var" ? [[c.left.name], [c.right.name]] : []
		)
	]
	/** The dependency head fields state: every other head field the closure of the variables they copy reaches. */
	const dependencyFrom = (fields: ReadonlyArray<string>) => {
		const reached = closure(
			Arr.flatMap(fields, (f) => {
				const x = copied(f)
				return x === undefined ? [] : [x]
			})
		)
		const to = Arr.filter(heading, (o) => {
			const x = copied(o)
			return !fields.includes(o) && (x === undefined || reached.has(x))
		})
		return { from: fields, to }
	}
	/**
	 * The projection's dependencies (projectProps): each determinant whose variables beside the fixed ones all have a
	 * head field standing for them, from those fields, and every head field copying a variable, alone, each determining
	 * every other head field its closure reaches, a copy of a reached variable or a literal or context field. So two
	 * copies of one variable, or of equal ones, determine each other.
	 */
	const dependencies = [
		...Arr.flatMap(determinants, (d) => {
			const from = Arr.map(
				Arr.filter(d, (x) => !fixedVars.has(x)),
				standFor
			)
			return Arr.every(from, (f) => f !== undefined) ? [dependencyFrom(from)] : []
		}),
		...Arr.flatMap(heading, (f) => (copied(f) === undefined ? [] : [dependencyFrom([f])]))
	]
	/** A head field no key needs: a literal, a context's field, or a copy of a variable determined by nothing. */
	const fixedField = (field: string): boolean => {
		const t = rule.head[field]
		return t === undefined || fixedTerm(t) || (t.kind === "var" && fixedVars.has(t.name))
	}
	/**
	 * Whether head fields are a key of the projection: with the fields nothing determines (fixedField), they reach every
	 * head field by the projection's dependencies.
	 */
	const determines = (given: ReadonlyArray<string>): boolean => {
		const known = new Set([...given, ...Arr.filter(heading, (f) => fixedField(f))])
		let changed = true
		while (changed) {
			changed = false
			for (const dep of dependencies) {
				if (Arr.every(dep.from, (f) => known.has(f)) && Arr.some(dep.to, (f) => !known.has(f))) {
					for (const f of dep.to) {
						known.add(f)
					}
					changed = true
				}
			}
		}
		return Arr.every(heading, (f) => known.has(f))
	}
	/** The literal a head field is fixed to: its own literal or handle, or the constant a fixing gives its variable. */
	const literalAt = (field: string): string | undefined => {
		const t = rule.head[field]
		if (t === undefined) {
			return undefined
		}
		switch (t.kind) {
			case "literal":
				return valueText(t.value)
			case "handle":
				return valueText(t.member)
			case "var":
				return constantOf(t.name)
			case "context":
				return undefined
		}
	}
	const keys = antichain(
		heading,
		minimalSets(
			Arr.filter(heading, (f) => !fixedField(f)),
			determines
		)
	)
	const equal = (a: string, b: string): boolean => {
		const x = copied(a)
		const y = copied(b)
		return x !== undefined && y !== undefined && classOf(x) === classOf(y)
	}
	return { heading, determines, literalAt, keys, equal }
}

/** Every subset of a list, the smaller first, each in the list's order. */
const subsetsBySize = (items: ReadonlyArray<string>): ReadonlyArray<ReadonlyArray<string>> => {
	const none: ReadonlyArray<ReadonlyArray<string>> = [[]]
	const all = Arr.reduce(items, none, (subsets, item) => [
		...subsets,
		...Arr.map(subsets, (s) => [...s, item])
	])
	return Arr.sort(
		all,
		Order.mapInput(Order.Number, (s: ReadonlyArray<string>) => s.length)
	)
}

/** The minimal subsets of `fields` that pass `test`, the empty one included, smaller first. */
const minimalSets = (
	fields: ReadonlyArray<string>,
	test: (given: ReadonlyArray<string>) => boolean
): ReadonlyArray<ReadonlyArray<string>> =>
	Arr.reduce(
		subsetsBySize(fields),
		Arr.empty<ReadonlyArray<string>>(),
		(found: ReadonlyArray<ReadonlyArray<string>>, subset) =>
			!Arr.some(found, (k) => within(k, subset)) && test(subset) ? [...found, subset] : found
	)

/** Whether two arms are told apart by a head field among `cs` that each fixes to a different literal. */
const separated = (cs: ReadonlyArray<string>, a: Arm, b: Arm): boolean =>
	Arr.some(cs, (c) => {
		const x = a.literalAt(c)
		const y = b.literalAt(c)
		return x !== undefined && y !== undefined && x !== y
	})

/** A rule set's definition as its keys read it. */
interface Definition {
	/** Its root keys, as grizzle's search finds them: its one arm's, or its union's. */
	readonly keys: Keys
	/**
	 * Whether head fields are a key of it in its plain semantics, tested at them and no search: its one arm determines
	 * its heading from them; or, with the fields every arm fixes alike and those equal to them in every arm, every arm
	 * determines its heading and every two arms are told apart.
	 */
	readonly keyed: (fields: ReadonlyArray<string>) => boolean
}

const definitionOf = (base: BaseSpec, rules: Arr.NonEmptyReadonlyArray<Agreeing>): Definition => {
	const arms = Arr.map(rules, (r) => armOf(base, r))
	const [first, ...rest] = arms
	if (rest.length === 0) {
		return { keys: first.keys, keyed: first.determines }
	}
	const heading = first.heading
	const pairs = Arr.flatMap(arms, (a, i) => Arr.map(arms.slice(i + 1), (b) => [a, b] as const))
	const commonFixed = Arr.filter(heading, (c) => {
		const x = first.literalAt(c)
		return x !== undefined && Arr.every(arms, (a) => a.literalAt(c) === x)
	})
	const isKey = (given: ReadonlyArray<string>): boolean => {
		const cs = [...given, ...Arr.filter(commonFixed, (c) => !given.includes(c))]
		if (within(heading, cs)) {
			return true
		}
		return (
			Arr.every(arms, (a) => a.determines(cs)) && Arr.every(pairs, ([a, b]) => separated(cs, a, b))
		)
	}
	const separators = Arr.filter(heading, (c) =>
		Arr.every(arms, (a) => a.literalAt(c) !== undefined)
	)
	const candidates = [
		...Arr.flatMap(arms, (a) =>
			Arr.map(
				Arr.filter(a.keys, (k) => within(k, heading)),
				(k) => [...k, ...separators]
			)
		),
		heading
	]
	const found: Array<ReadonlyArray<string>> = []
	for (const candidate of candidates) {
		let key = Arr.filter(heading, (c) => candidate.includes(c))
		if (!isKey(key)) {
			continue
		}
		for (let i = key.length - 1; i >= 0; i--) {
			const without = key.toSpliced(i, 1)
			if (isKey(without)) {
				key = without
			}
		}
		if (!Arr.some(found, (k) => k.length === key.length && within(k, key))) {
			found.push(key)
		}
	}
	const unionKeys = antichain(heading, found)
	const equal = Arr.flatMap(heading, (a) =>
		Arr.flatMap(heading, (b) =>
			a !== b && Arr.every(arms, (arm) => arm.equal(a, b)) ? [[a, b] as const] : []
		)
	)
	/** Whether head fields reach the heading by the fields fixed alike, the equal fields and the union keys. */
	const reaches = (given: ReadonlyArray<string>): boolean => {
		const known = new Set([...given, ...commonFixed])
		let changed = true
		while (changed) {
			changed = false
			for (const [a, b] of equal) {
				if (known.has(a) && !known.has(b)) {
					known.add(b)
					changed = true
				}
			}
			const reached = [...known]
			if (!within(heading, reached) && Arr.some(unionKeys, (k) => within(k, reached))) {
				for (const f of heading) {
					known.add(f)
				}
				changed = true
			}
		}
		return within(heading, [...known])
	}
	const keyed = (given: ReadonlyArray<string>): boolean => {
		const known = new Set([...given, ...commonFixed])
		for (let changed = true; changed;) {
			changed = false
			for (const [a, b] of equal) {
				if (known.has(a) && !known.has(b)) {
					known.add(b)
					changed = true
				}
			}
		}
		return isKey([...known])
	}
	return {
		keys: antichain(
			heading,
			minimalSets(
				Arr.filter(heading, (f) => !commonFixed.includes(f)),
				reaches
			)
		),
		keyed
	}
}

/** Whether two occurrences' terms at a field are one term: one variable, one literal, one handle or one context field. */
const sameTerm = (a: Term, b: Term): boolean => deepEquals(a, b)

/**
 * Whether a negated occurrence holds of every fact a positive one matches: both read one source, and each field the
 * negated one binds is one the positive one binds to the same term, so the fact the positive occurrence matches is one
 * the negated occurrence finds.
 */
const impliedBy = (negated: Occurrence, positive: Occurrence): boolean =>
	deepEquals(negated.source, positive.source) &&
	Arr.every(Rec.toEntries(negated.fields), ([field, term]) =>
		Option.exists(Option.fromNullishOr(positive.fields[field]), (t) => sameTerm(t, term))
	)

/** Whether one of a rule's negations negates only occurrences its own matches imply (impliedBy). */
const negatesOwnMatch = (rule: Rule): boolean =>
	Arr.some(rule.negations, (negation) =>
		Arr.every(negation, (n) => Arr.some(rule.matches, (o) => impliedBy(n, o)))
	)

/**
 * A union's arms as its plain semantics reads them: those holding rows, none negating its own match (negatesOwnMatch)
 * and each one whose fixings agree (agreeingOf).
 */
const semanticArms = (base: BaseSpec, rules: ReadonlyArray<Rule>): ReadonlyArray<Agreeing> =>
	Arr.getSomes(Arr.map(rules, (r) => (negatesOwnMatch(r) ? Option.none() : agreeingOf(base, r))))

/** The prefix of a constant's symbol (derivation): a literal and a roster's member alike, by its text. */
const constantSymbol = "constant "

/**
 * The values a rule's evaluation gives its terms, as symbols, where the read binds `fields`: a bound field's own value,
 * a constant by its text, a context's field, or a column of a source's one fact at its key's values, each column of
 * one of its keys bound to a known symbol (context sources have the empty key); a variable equated to a known one
 * takes its value. None for a term nothing determines. Every source's dependencies hold of the database whatever arm
 * reads it, so two arms giving a term one symbol give it one value.
 */
const derivation = (
	base: BaseSpec,
	rule: Rule,
	fields: ReadonlyArray<string>
): ((t: Term) => string | undefined) => {
	const known = new Map<string, string>()
	const symOf = (t: Term): string | undefined => {
		switch (t.kind) {
			case "var":
				return known.get(t.name)
			case "literal":
				return `${constantSymbol}${valueText(t.value)}`
			case "handle":
				return `${constantSymbol}${valueText(t.member)}`
			case "context":
				return `context ${t.context}.${t.field}`
		}
	}
	const learn = (t: Term, sym: string): boolean => {
		if (t.kind !== "var" || known.has(t.name)) {
			return false
		}
		known.set(t.name, sym)
		return true
	}
	for (const field of canonical(fields)) {
		const t = rule.head[field]
		if (t !== undefined) {
			learn(t, `bound ${field}`)
		}
	}
	for (let changed = true; changed;) {
		changed = false
		for (const c of rule.comparisons) {
			if (c.op === "=") {
				const [l, r] = [symOf(c.left), symOf(c.right)]
				changed =
					(r !== undefined && learn(c.left, r)) || (l !== undefined && learn(c.right, l)) || changed
			}
		}
		for (const o of rule.matches) {
			for (const key of sourceKeys(base, o.source)) {
				const at = Arr.map(canonical(key), (k) => {
					const t = o.fields[k]
					return t === undefined ? undefined : symOf(t)
				})
				if (Arr.some(at, (x) => x === undefined)) {
					continue
				}
				const fact = `${o.source.kind} ${o.source.name}(${Arr.join(
					Arr.map(canonical(key), (k, i) => `${k}=${at[i] ?? ""}`),
					","
				)})`
				for (const [field, t] of Rec.toEntries(o.fields)) {
					changed = learn(t, `${fact}.${field}`) || changed
				}
			}
		}
	}
	return symOf
}

/** A rule's head fields' symbols in canonical order (derivation). */
const headOf = (
	rule: Rule,
	symOf: (t: Term) => string | undefined
): ReadonlyArray<string | undefined> =>
	Arr.map(canonical(Rec.keys(rule.head)), (h) => {
		const t = rule.head[h]
		return t === undefined ? undefined : symOf(t)
	})

/** An arm as a read binding `fields` derives it (derivation). */
interface Derived {
	readonly rule: Rule
	/** Its terms' symbols where the read binds the fields. */
	readonly symOf: (t: Term) => string | undefined
	/** The constant, by its text, a term holds in every row of the arm: a constant, or a variable its equalities fix. */
	readonly constantOf: (t: Term) => string | undefined
	/** Its head fields' symbols in canonical order (headOf). */
	readonly head: ReadonlyArray<string | undefined>
}

const derivedOf = (base: BaseSpec, rule: Rule, fields: ReadonlyArray<string>): Derived => {
	const symOf = derivation(base, rule, fields)
	const fixed = derivation(base, rule, [])
	return {
		rule,
		symOf,
		constantOf: (t) => {
			const sym = fixed(t)
			return sym !== undefined && Str.startsWith(constantSymbol)(sym)
				? Str.slice(constantSymbol.length)(sym)
				: undefined
		},
		head: headOf(rule, symOf)
	}
}

/**
 * Whether a term of arm `a` and one of arm `b` hold one value in every two rows of the two that agree at the read's
 * fields: one constant, or one symbol.
 */
const sameValue = (a: Derived, ta: Term, b: Derived, tb: Term): boolean => {
	const x = a.constantOf(ta)
	const y = b.constantOf(tb)
	if (x !== undefined && y !== undefined) {
		return x === y
	}
	const sym = a.symOf(ta)
	return sym !== undefined && sym === b.symOf(tb)
}

/** Whether a term of arm `a` and one of arm `b` hold two different constants in every row of each. */
const heldApart = (a: Derived, ta: Term, b: Derived, tb: Term): boolean => {
	const x = a.constantOf(ta)
	const y = b.constantOf(tb)
	return x !== undefined && y !== undefined && x !== y
}

/**
 * Whether arm `a` refuses every row arm `b` holds at the fields: one of a's negations negates only occurrences b
 * matches, each field of each negated occurrence one the match binds to a term of the same value (sameValue), a literal
 * it fixes one the match fixes too.
 */
const negatesOther = (a: Derived, b: Derived): boolean =>
	Arr.some(a.rule.negations, (negation) =>
		Arr.every(negation, (n) =>
			Arr.some(
				b.rule.matches,
				(m) =>
					deepEquals(m.source, n.source) &&
					Arr.every(Rec.toEntries(n.fields), ([field, term]) => {
						const at = m.fields[field]
						return at !== undefined && sameValue(a, term, b, at)
					})
			)
		)
	)

/**
 * Whether two arms are told apart by a keyed row: each matches one source at one of its keys, the two matches' terms
 * at each of the key's fields of the same value (sameValue), and the two hold some field of it to different constants
 * (heldApart), so the one fact of the source at the key's value holds both, which none does.
 */
const keyedApart = (base: BaseSpec, a: Derived, b: Derived): boolean =>
	Arr.some(a.rule.matches, (m) =>
		Arr.some(
			b.rule.matches,
			(n) =>
				deepEquals(m.source, n.source) &&
				Arr.some(sourceKeys(base, m.source), (key) =>
					Arr.every(key, (k) => {
						const [x, y] = [m.fields[k], n.fields[k]]
						return x !== undefined && y !== undefined && sameValue(a, x, b, y)
					})
				) &&
				Arr.some(Rec.toEntries(m.fields), ([field, x]) => {
					const y = n.fields[field]
					return y !== undefined && heldApart(a, x, b, y)
				})
		)
	)

/**
 * How `fields` key a union beyond the committed rules, by derivation: every arm derives every head field from them
 * (derivation); and every two arms derive their heads alike ("derived"), or are told apart: by a negation of one
 * refusing every row the other holds at those fields ("apart"), or by a keyed row (keyedApart, "keyed"). None where
 * some two are neither.
 */
const derivedKey = (
	base: BaseSpec,
	arms: Arr.NonEmptyReadonlyArray<Agreeing>,
	fields: ReadonlyArray<string>
): "derived" | "apart" | "keyed" | undefined => {
	const read = Arr.map(arms, ({ rule }) => derivedOf(base, rule, fields))
	if (!Arr.every(read, (r) => Arr.every(r.head, (x) => x !== undefined))) {
		return undefined
	}
	let told: "derived" | "apart" | "keyed" = "derived"
	for (const [i, x] of read.entries()) {
		for (const y of read.slice(i + 1)) {
			if (deepEquals(x.head, y.head)) {
				continue
			}
			if (negatesOther(x, y) || negatesOther(y, x)) {
				told = told === "keyed" ? told : "apart"
				continue
			}
			if (!keyedApart(base, x, y)) {
				return undefined
			}
			told = "keyed"
		}
	}
	return told
}

/** A role relation's heading: a whole entry's relation's fields, a query entry's head fields. */
const headingOf = (base: BaseSpec, entry: EntrySpec): ReadonlyArray<string> => {
	if (entry.kind === "query") {
		return Rec.keys(entry.rules[0].head)
	}
	const relation = relationSpecOf(base, entry.relation)
	return relation === undefined ? ["id"] : Arr.map(relation.fields, (f) => f.name)
}

declare const committedBrand: unique symbol

/** A role relation as its keys read it: its heading, and its keys. */
interface Reading {
	readonly heading: ReadonlyArray<string>
	readonly keys: Keys
}

/**
 * A role relation of the class of keys grizzle commits to prove (see the header), as its keys read it: its keys its
 * relation's for a whole entry, its definition's as a view's for a query entry. Minted here alone (committedEntry), so
 * entryKeyed reads no relation beyond that class.
 */
type CommittedEntry = Reading & { readonly [committedBrand]: true }

const committed = nominal<Reading, CommittedEntry>()

/** A query entry's reading from its arms, each holding rows: its head fields, its definition's keys as a view's. */
const committedQuery = (
	base: BaseSpec,
	arms: Arr.NonEmptyReadonlyArray<Agreeing>
): CommittedEntry => {
	const heading = Rec.keys(Arr.headNonEmpty(arms).rule.head)
	return committed({ heading, keys: inherited(canonical(heading), definitionOf(base, arms).keys) })
}

/** A whole entry's reading: its relation's fields and keys, or a closed roster's handle and its keys (closedKeys). */
const committedWhole = (
	base: BaseSpec,
	entry: Extract<EntrySpec, { readonly kind: "whole" }>
): CommittedEntry =>
	committed({
		heading: headingOf(base, entry),
		keys:
			relationSpecOf(base, entry.relation) !== undefined
				? keysOf(base, entry.relation)
				: sourceKeys(base, { kind: "closed", name: entry.relation })
	})

/**
 * A role relation as its keys read it when it is of the class of keys grizzle commits to prove (see the header): a
 * whole entry; a query entry no arm of which has no row, negating its own match or fixing one class of its variables to
 * two constants (agreeingOf), and no two arms of which are identical. None beyond that class.
 */
export const committedEntry = (base: BaseSpec, entry: EntrySpec): Option.Option<CommittedEntry> => {
	if (entry.kind === "whole") {
		return Option.some(committedWhole(base, entry))
	}
	const live = semanticArms(base, entry.rules)
	const twins = Arr.some(entry.rules, (r, i) =>
		Arr.some(entry.rules.slice(i + 1), (q) => deepEquals(q, r))
	)
	return Arr.isReadonlyArrayNonEmpty(live) && live.length === entry.rules.length && !twins
		? Option.some(committedQuery(base, live))
		: Option.none()
}

/**
 * Whether `db.get` takes a field set of a role relation of the committed class as a key: when one of the relation's
 * keys lies within it (the whole heading always does). A field the relation does not have is no key.
 */
export const entryKeyed = (entry: CommittedEntry, fields: ReadonlyArray<string>): boolean =>
	within(fields, entry.heading) &&
	(within(entry.heading, fields) || Arr.some(entry.keys, (k) => within(k, fields)))

/** Why a field set is a key of a role relation in its plain semantics (see the header). */
export type SemanticKey = "committed" | "no row" | "derived" | "apart" | "keyed"

/**
 * Why a field set of a role relation is a key in its plain semantics, or none (see the header): a key its definition,
 * read without its arms with no row, holds at the fields (Definition.keyed); every field set of a view with no row; or
 * by derivation, its arms alike or told apart by a negation or by a keyed row (derivedKey).
 */
export const semanticKey = (
	base: BaseSpec,
	entry: EntrySpec,
	fields: ReadonlyArray<string>
): SemanticKey | undefined => {
	if (entry.kind === "whole") {
		return entryKeyed(committedWhole(base, entry), fields) ? "committed" : undefined
	}
	if (!within(fields, headingOf(base, entry))) {
		return undefined
	}
	const live = semanticArms(base, entry.rules)
	if (!Arr.isReadonlyArrayNonEmpty(live)) {
		return "no row"
	}
	return definitionOf(base, live).keyed(fields) ? "committed" : derivedKey(base, live, fields)
}
