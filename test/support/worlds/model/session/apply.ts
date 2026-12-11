import { Array as Arr, Option, Record as Rec, Result } from "effect"
import type { LawId } from "#compiler/core/ids.ts"
import {
	collide,
	type HostLaw,
	type HostOp,
	projection,
	sameState,
	sameValues,
	transition,
	valueText
} from "#test/support/laws/model.ts"
import { uniqueFacts, entryRows, isMember } from "#test/support/worlds/model/host.ts"
import {
	type Cell,
	factCells,
	fieldLaw,
	type RowFault,
	rowFault
} from "#test/support/worlds/model/session/domains.ts"
import {
	brokenAt,
	statedKey,
	type Submitted,
	witnessFor
} from "#test/support/worlds/model/session/laws.ts"
import {
	type Called,
	roleEntryOf,
	factsIn,
	relationSpecOf,
	roleOf
} from "#test/support/worlds/model/session/state.ts"

import {
	keysOf,
	type Written,
	writtenNamed,
	writtenOps
} from "#test/support/worlds/model/session/writes.ts"

import type {
	BaseSpec,
	Branch,
	ContextFacts,
	EntryOp,
	FieldDomain,
	HostFact,
	HostState,
	ModelState,
	ActionOutcome,
	ReadBack,
	ReadBackClass,
	RelationSpec,
	RoleSpec,
	HostValue,
	Witness
} from "#test/support/worlds/model/types.ts"

type QueryWritten = Extract<Written, { readonly kind: "query" }>

/**
 * The fact of the target a fact written through a query entry fills to: its head fields at the target fields they
 * supply, and each fixed field from its literal or from the claims; none when a context it is filled from holds no fact.
 */
const fillOf = (w: QueryWritten, fact: HostFact, facts: ContextFacts): HostFact | undefined => {
	const out: Record<string, HostValue> = {}
	for (const [head, { field }] of Rec.toEntries(w.head)) {
		const value = fact[head]
		if (value !== undefined) {
			out[field] = value
		}
	}
	for (const [field, fill] of Rec.toEntries(w.fills)) {
		if (fill.kind === "literal") {
			out[field] = fill.value
		} else {
			const value = facts[fill.context]?.[fill.field]
			if (value === undefined) {
				return undefined
			}
			out[field] = value
		}
	}
	return out
}

/** A field a role relation carries into its target: its name in the relation, and the target field's domain. */
interface Carried {
	readonly shown: string
	readonly field: string
	readonly domain: FieldDomain
}

/**
 * The fields a role relation carries (a whole entry's every field, a query entry's head fields), each at its target
 * field's domain.
 */
const carriedOf = (base: BaseSpec, w: Written): ReadonlyArray<Carried> => {
	const fields = relationSpecOf(base, w.target)?.fields ?? []
	const carried: ReadonlyArray<readonly [string, string]> =
		w.kind === "whole"
			? Arr.map(fields, (f) => [f.name, f.name] as const)
			: Arr.map(Rec.toEntries(w.head), ([head, { field }]) => [head, field] as const)
	return Arr.map(carried, ([shown, field]) => {
		const domain = Option.getOrUndefined(Arr.findFirst(fields, (f) => f.name === field))?.domain
		if (domain === undefined) {
			throw new Error(
				`the written relation ${w.entry} carries ${shown} into ${w.target}.${field}, which it does not hold`
			)
		}
		return { shown, field, domain }
	})
}

/** Values told apart as the model tells them (equalValues): a range by its endpoints, any other value itself. */
class Values {
	readonly #plain = new Set<number | boolean | string | undefined>()
	readonly #texts = new Set<string>()

	/** Adds a value (undefined for a field a fact leaves out), and whether it was not there yet. */
	added(value: HostValue | undefined): boolean {
		return typeof value === "object"
			? addedTo(this.#texts, valueText(value))
			: addedTo(this.#plain, value)
	}

	get size(): number {
		return this.#plain.size + this.#texts.size
	}
}

/** Adds an item to a set, and whether it was not there yet. */
const addedTo = <A>(set: Set<A>, item: A): boolean => {
	if (set.has(item)) {
		return false
	}
	set.add(item)
	return true
}

/**
 * The cells of the facts an op writes through a role relation, each fact's value at each field the relation carries,
 * each (field, value) once, in the order the facts first carry it: a repeated cell meets what its first one met, so the
 * cells' fault (rowFault) is theirs all, and an input past the limit, one fact counted through a field, is judged at
 * the cost of that field's values.
 */
const cellsOf = (
	base: BaseSpec,
	w: Written,
	facts: ReadonlyArray<HostFact>
): ReadonlyArray<Cell> => {
	const columns = Arr.map(carriedOf(base, w), (c) => ({ ...c, values: new Values() }))
	const cells: Array<Cell> = []
	for (const fact of facts) {
		for (const c of columns) {
			newCell(cells, c, fact[c.shown])
		}
	}
	return cells
}

/**
 * The fault of an op's facts that grizzle refuses before any SQL, judged once per op: its cells' fault (rowFault), a
 * base type's or a law domain's CHECK; none for facts every encoder and CHECK admits.
 */
export const opFault = (base: BaseSpec, w: Written, op: EntryOp): RowFault | undefined =>
	rowFault(base, cellsOf(base, w, op.facts))

/** Adds a column's cell of a value to the cells, unless the column met the value before. */
const newCell = (
	cells: Array<Cell>,
	column: Carried & { readonly values: Values },
	value: HostValue | undefined
): void => {
	if (column.values.added(value)) {
		cells.push({ field: column.field, domain: column.domain, value })
	}
}

/** An op through its written relation, with the CHECK laws of the law domains its values break. */
interface Checked {
	readonly op: EntryOp
	readonly written: Written
	readonly checks: ReadonlyArray<LawId>
}

/** One op through its written relation, its facts split as docs/access.md "Writing through a role" judges them. */
interface Judged {
	readonly op: EntryOp
	readonly written: Written
	/** The target facts the op writes: the facts themselves for a whole entry, their fills inside the entry otherwise. */
	readonly inside: ReadonlyArray<HostFact>
	/** Whether an inserted or put fact lies outside the entry: its fill is not a member, or a context it needs is absent. */
	readonly outside: boolean
	/**
	 * The target facts the op names, inside the entry or not: each fact's fill, where every context it is filled from
	 * holds a fact.
	 */
	readonly submitted: ReadonlyArray<HostFact>
	/** The CHECK laws of the law domains its values break, each refusing the statement as it casts them. */
	readonly checks: ReadonlyArray<LawId>
}

/** The facts of a list, without its holes. */
const defined = (xs: ReadonlyArray<HostFact | undefined>): ReadonlyArray<HostFact> =>
	Arr.flatMap(xs, (f) => (f === undefined ? [] : [f]))

/**
 * An op judged over its distinct facts, each fact's fill (a whole entry's fact itself) where every context it is filled
 * from holds a fact: a query entry's fill inside the entry when it is a member.
 */
const judge = (
	state: ModelState,
	role: string,
	facts: ContextFacts,
	{ op, written, checks }: Checked
): Judged => {
	const filled = Arr.map(Arr.dedupeWith(op.facts, sameValues), (f) =>
		written.kind === "whole" ? f : fillOf(written, f, facts)
	)
	const submitted = defined(filled)
	const unmet = (inside: ReadonlyArray<HostFact>): ReadonlyArray<HostFact> =>
		metRace(state, written.target, op, inside)
	if (written.kind === "whole") {
		return { op, written, inside: unmet(submitted), outside: false, submitted, checks }
	}
	const members = Arr.map(filled, (fill) =>
		fill !== undefined && isMember(state, role, written.entry, facts, fill) ? fill : undefined
	)
	return {
		op,
		written,
		inside: unmet(defined(members)),
		outside: op.kind !== "delete" && Arr.some(members, (f) => f === undefined),
		submitted,
		checks
	}
}

/**
 * The facts an op inserts into `target` beside those a raced relation's insertion meets (RelationSpec `raced`,
 * docs/errors-and-concurrency.md "Races"): an insertion at a primary key a stored fact holds meets that fact whatever it
 * holds, which stays, so it adds nothing; every other op's facts as they are. A stored fact outside the entry at the key
 * is the precheck's refusal beside it (`collisionsOf`), race or not.
 */
const metRace = (
	state: ModelState,
	target: string,
	op: EntryOp,
	inside: ReadonlyArray<HostFact>
): ReadonlyArray<HostFact> => {
	const spec = relationSpecOf(state.install.base, target)
	if (spec?.mutability !== "raced" || op.kind !== "insert") {
		return inside
	}
	const held = new Set(Arr.map(factsIn(state.reality, target), (f) => projection(f, spec.key)))
	return Arr.filter(inside, (f) => !held.has(projection(f, spec.key)))
}

/** The key law of a relation's key: its primary key's or a candidate key's, as the host schema names it. */
const keyLawOf = (
	state: ModelState,
	relation: string,
	key: ReadonlyArray<string>
): HostLaw | undefined =>
	Option.getOrUndefined(
		Arr.findFirst(
			state.host.laws,
			(l) =>
				(l.kind === "key" &&
					l.relation === relation &&
					l.fields.length === key.length &&
					Arr.every(key, (k) => l.fields.includes(k))) ||
				(l.kind === "rangeKey" &&
					l.relation === relation &&
					l.scalars.length + 1 === key.length &&
					Arr.every(key, (k) => k === l.range || l.scalars.includes(k)))
		)
	)

/** A fact's values at the head fields that supply `fields`, named as the entry names them. */
const inEntryTerms = (w: QueryWritten, fact: HostFact, fields: ReadonlyArray<string>): HostFact =>
	Rec.fromEntries(
		Arr.flatMap(Rec.toEntries(w.head), ([head, { field }]) => {
			const value = fact[field]
			return fields.includes(field) && value !== undefined ? [[head, value]] : []
		})
	)

/**
 * The collisions of a query entry's inserted and put facts with facts of its target outside the entry, which the
 * entry's precheck finds through its key probes (write/entry/precheck.ts): at a key. Each is invariant-rejected on that
 * key's law, its witness the keys submitted at the law's fields, in the entry's fields.
 */
const collisionsOf = (
	state: ModelState,
	role: string,
	facts: ContextFacts,
	j: Judged
): ReadonlyArray<ActionOutcome> => {
	const w = j.written
	if (w.kind === "whole" || j.op.kind === "delete") {
		return []
	}
	const occupants = Arr.filter(
		factsIn(state.reality, w.target),
		(f) => !isMember(state, role, w.entry, facts, f)
	)
	return Arr.flatMap(keysOf(state.install.base, w.target), (key): ReadonlyArray<ActionOutcome> => {
		const law = keyLawOf(state, w.target, key)
		if (law === undefined) {
			return []
		}
		const colliding = Arr.filter(j.inside, (f) =>
			Arr.some(occupants, (o) =>
				law.kind === "rangeKey" ? collide(law, f, o) : projection(f, key) === projection(o, key)
			)
		)
		return colliding.length === 0
			? []
			: [
					{
						kind: "invariant-rejected",
						law: law.law,
						witness: { kind: "shown", keys: Arr.map(j.inside, (f) => inEntryTerms(w, f, key)) },
						by: { kind: "open" }
					}
				]
	})
}

/**
 * The witness of a law domain's CHECK refusing a judged op's statement (docs/errors-and-concurrency.md "Errors and outcomes"): grizzle judges
 * the facts the op states, each a target fact with its fills, on the host, and names the first that breaks a law
 * domain by its stated key (laws.ts statedKey), in the terms its role relation wrote it in; any violating fact may be
 * the first. A delete states no fact, and a fact that states no key whole names none.
 */
const domainWitness = (state: ModelState, j: Judged): Witness => {
	if (j.op.kind === "delete") {
		return { kind: "withheld" }
	}
	const base = state.install.base
	const target = j.written.target
	const violating = Arr.filter(
		j.submitted,
		(fact) => rowFault(base, factCells(base, target, fact, Rec.keys(fact)))?.kind === "checks"
	)
	const keys = Arr.flatMap(violating, (fact) => {
		const key = statedKey(state.names.keys, target, fact)
		return key === undefined ? [] : [keyIn(j.written, fact, key)]
	})
	return keys.length === 0 ? { kind: "withheld" } : { kind: "shown", keys }
}

/**
 * What a judged op's statement refuses itself: the CHECK of each law domain one of its values breaks, met as the
 * statement casts its input, before its row constraints, policies and triggers, its witness a violating fact's key
 * (domainWitness); else an inserted or put fact outside the entry, and each key at which a fact outside a query entry
 * collides with one it submits (collisionsOf).
 */
const refusalsOf = (
	state: ModelState,
	role: string,
	facts: ContextFacts,
	j: Judged
): ReadonlyArray<ActionOutcome> => {
	if (j.checks.length > 0) {
		const witness = domainWitness(state, j)
		return Arr.map(j.checks, (law): ActionOutcome => ({
			kind: "invariant-rejected",
			law,
			witness,
			by: { kind: "open" }
		}))
	}
	const outside: ReadonlyArray<ActionOutcome> = j.outside
		? [{ kind: "outside-world", relation: j.op.relation }]
		: []
	return [...outside, ...collisionsOf(state, role, facts, j)]
}

/** A fact's values at a key's fields, in the terms the role relation wrote it in. */
const keyIn = (w: Written, fact: HostFact, key: ReadonlyArray<string>): HostFact =>
	w.kind === "query"
		? inEntryTerms(w, fact, key)
		: Rec.fromEntries(
				Arr.flatMap(key, (field) => {
					const value = fact[field]
					return value === undefined ? [] : [[field, value] as const]
				})
			)

/** A fact written through a relation in its target's fields: a whole entry's itself; a query entry's head fields at the target fields they supply, its fixed fields left out. */
const targetTermsOf = (w: Written, fact: HostFact): HostFact =>
	w.kind === "whole"
		? fact
		: Rec.fromEntries(
				Arr.flatMap(Rec.toEntries(w.head), ([head, { field }]) => {
					const value = fact[head]
					return value === undefined ? [] : [[field, value] as const]
				})
			)

/** The target fields a written relation carries: a whole entry's every one, a query entry's head fields' own. */
const carriedFields = (base: BaseSpec, w: Written): ReadonlySet<string> =>
	new Set(
		w.kind === "whole"
			? Arr.map(relationSpecOf(base, w.target)?.fields ?? [], (f) => f.name)
			: Arr.map(Rec.values(w.head), (h) => h.field)
	)

/**
 * The key refusal grizzle's host normalization makes of one target's additions in a stratum
 * (packages/engine/src/runtime/write/normalize.ts), before any SQL is sent: two facts its inserts and puts submit,
 * inside the entry or not and whatever the claims fill, that share a key's values, or that collide at a range key,
 * primary or candidate (overlapping ranges at equal scalar fields), and differ elsewhere break the key whatever is
 * stored. Its deletes are judged at no key: of two deleted facts at one key at most one is stored, and the other's
 * deletion changes nothing. The first key holding such a pair, its keys asked by their values first, the primary key
 * and then the declared keys in order, and then its range keys by collision in the same order (normalize.ts
 * firstConflict; packages/engine/src/write/normalize/normalize.ts hostChecks), is invariant-rejected on its law, its
 * witness the key of one of those facts in the terms it was written in, refused by the key's constraint on the
 * target's table, as PostgreSQL's refusal of the same write would name it (adapter/witness/keylaw.ts hostRefused),
 * through a query entry as through a whole one. A key is compared on the fields the relation it is written through
 * carries (write/frontend/entry.ts entryFacts): a query entry's fixed fields are one value for the whole stratum, so
 * they take no part, and a range key whose range the entry does not carry is not checked here. Equal facts are one, as
 * normalize.ts collapses them before it compares keys (normalize.ts sameKey).
 */
const keyConflictOf = (
	state: ModelState,
	ops: ReadonlyArray<Checked>,
	target: string
): ActionOutcome | undefined => {
	const listed = Arr.flatMap(ops, ({ op, written }) =>
		written.target === target && op.kind !== "delete"
			? Arr.map(op.facts, (f) => ({ fact: targetTermsOf(written, f), w: written }))
			: []
	)
	return conflictAmong(
		state,
		target,
		Arr.dedupeWith(listed, (a, b) => sameValues(a.fact, b.fact))
	)
}

/**
 * The refusal of the first key of `target` two of `facts` agree on and differ elsewhere (see `keyConflictOf`): every
 * key's agreement by its values, then every range key's, its primary key's as a candidate key's, by collision.
 */
const conflictAmong = (
	state: ModelState,
	target: string,
	facts: ReadonlyArray<{ readonly fact: HostFact; readonly w: Written }>
): ActionOutcome | undefined => {
	const [first] = facts
	if (first === undefined) {
		return undefined
	}
	const carried = carriedFields(state.install.base, first.w)
	const carriedOnly = (fields: ReadonlyArray<string>): ReadonlyArray<string> =>
		Arr.filter(fields, (f) => carried.has(f))
	const checked = Arr.flatMap(keysOf(state.install.base, target), (key) => {
		const law = keyLawOf(state, target, key)
		return law === undefined || (law.kind === "rangeKey" && !carried.has(law.range))
			? []
			: [{ key, law }]
	})
	const byValues = Arr.map(checked, ({ key, law }) => ({
		key,
		law,
		agree: (a: HostFact, b: HostFact): boolean =>
			projection(a, carriedOnly(key)) === projection(b, carriedOnly(key))
	}))
	const byCollision = Arr.flatMap(checked, ({ key, law }) =>
		law.kind === "rangeKey"
			? [
					{
						key,
						law,
						agree: (a: HostFact, b: HostFact): boolean =>
							collide({ ...law, scalars: carriedOnly(law.scalars) }, a, b)
					}
				]
			: []
	)
	for (const { key, law, agree } of [...byValues, ...byCollision]) {
		const paired = Arr.filter(facts, (x) =>
			Arr.some(facts, (y) => agree(x.fact, y.fact) && !sameValues(x.fact, y.fact))
		)
		if (paired.length > 0) {
			return {
				kind: "invariant-rejected",
				law: law.law,
				witness: {
					kind: "shown",
					keys: Arr.map(paired, (x) => keyIn(x.w, x.fact, carriedOnly(key)))
				},
				by: { kind: "constraint", relation: target }
			}
		}
	}
	return undefined
}

/** The add-wins ops of judged ops over their targets. */
const baseOps = (judged: ReadonlyArray<Judged>): ReadonlyArray<HostOp> =>
	Arr.map(judged, (j) => ({ relation: j.written.target, kind: j.op.kind, facts: j.inside }))

/** The target fields a judged op's facts were written under: a query entry's head names, a whole entry's own. */
const termsOf = (base: BaseSpec, w: Written): Readonly<Record<string, string>> =>
	w.kind === "whole"
		? Rec.fromEntries(
				Arr.map(relationSpecOf(base, w.target)?.fields ?? [], (f) => [f.name, f.name] as const)
			)
		: Rec.fromEntries(Arr.map(Rec.toEntries(w.head), ([head, { field }]) => [field, head] as const))

/** A fact of a target in the terms a role relation writes it in. */
const inTerms = (fact: HostFact, terms: Readonly<Record<string, string>>): HostFact =>
	Rec.fromEntries(
		Arr.flatMap(Rec.toEntries(terms), ([field, name]) => {
			const value = fact[field]
			return value === undefined ? [] : [[name, value] as const]
		})
	)

/**
 * Facts of a target in a role relation's terms, as the set they are there: a projection is a set keyed by its heading,
 * so two facts that agree in those terms are one row of it.
 */
const allInTerms = (
	facts: ReadonlyArray<HostFact>,
	terms: Readonly<Record<string, string>>
): ReadonlyArray<HostFact> => uniqueFacts(Arr.map(facts, (f) => inTerms(f, terms)))

/**
 * The base relations a role relation's definition reads, each once for every occurrence that reads it: a whole
 * entry's relation, once; each relation a query entry's rule matches or negates, so a written entry reads its target
 * once at its supplying occurrence and again wherever its filter reads it too (schema/entry.ts EntryFilter: the filter
 * re-points the supplying occurrence at the row and keeps every other).
 */
const definitionReads = (role: RoleSpec, relation: string): ReadonlyArray<string> => {
	const entry = roleEntryOf(role, relation)
	if (entry === undefined) {
		return []
	}
	return entry.kind === "whole"
		? [entry.relation]
		: Arr.flatMap(entry.rules, (r) =>
				Arr.flatMap([...r.matches, ...r.negations.flat()], (o) =>
					o.source.kind === "ordinary" ? [o.source.name] : []
				)
			)
}

/**
 * How a read-back's delta is known (ReadBackClass): empty; the written target's delta in the relation's terms, the
 * relation itself written or a whole entry beside the entry that writes its relation; or not at all.
 */
type DeltaOf =
	| { readonly kind: "untouched" }
	| {
			readonly kind: "written" | "beside"
			readonly target: string
			readonly terms: Readonly<Record<string, string>>
	  }
	| { readonly kind: "undetermined" }

/**
 * A read-back's delta (docs/reads-and-writes.md "Writes": `read` delivers a query over the post-change state and the change's own
 * delta), as grizzle's compile knows it (write/frontend/compile.ts deltaOf): empty when the ChangeSet writes nothing
 * the relation's definition reads; the target's delta, in the relation's terms, when every write the definition reads
 * is through the relation itself and the definition reads its target once, at its supplying occurrence; or the
 * relation's own when it is a whole entry, the ChangeSet writing it through another entry beside it. Otherwise
 * something the ChangeSet writes could move facts into or out of the relation, a relation its filter reads, its
 * target among them, or its target through another entry, so which facts moved depends on more than the change, and
 * the read-back is refused when it compiles.
 */
const deltaOf = (
	base: BaseSpec,
	role: RoleSpec,
	relation: string,
	written: ReadonlyArray<Written>
): DeltaOf => {
	const read = definitionReads(role, relation)
	const touched = Arr.filter(written, (w) => read.includes(w.target))
	const [first] = touched
	if (first === undefined) {
		return { kind: "untouched" }
	}
	if (
		Arr.every(touched, (w) => w.entry === relation) &&
		Arr.filter(read, (r) => r === first.target).length === 1
	) {
		return { kind: "written", target: first.target, terms: termsOf(base, first) }
	}
	const entry = roleEntryOf(role, relation)
	return entry?.kind === "whole"
		? {
				kind: "beside",
				target: entry.relation,
				terms: Rec.fromEntries(
					Arr.map(
						relationSpecOf(base, entry.relation)?.fields ?? [],
						(f) => [f.name, f.name] as const
					)
				)
			}
		: { kind: "undetermined" }
}

/**
 * The targets whose delta a ChangeSet's read-backs read (DeltaOf `written` or `beside`): a put of one of them is no split
 * (write/put/choose.ts deltaRead), a read-back reading the rows of one statement.
 */
export const deltaTargets = (
	base: BaseSpec,
	role: RoleSpec,
	strata: ReadonlyArray<ReadonlyArray<EntryOp>>,
	reads: ReadonlyArray<string>
): ReadonlySet<string> => {
	const written = writtenThrough(base, role, strata)
	return new Set(
		Arr.flatMap(reads, (relation) => {
			const delta = deltaOf(base, role, relation, written)
			return delta.kind === "written" || delta.kind === "beside" ? [delta.target] : []
		})
	)
}

/** The relations a ChangeSet's strata write through a role's write list, each where the role writes it. */
const writtenThrough = (
	base: BaseSpec,
	role: RoleSpec,
	strata: ReadonlyArray<ReadonlyArray<EntryOp>>
): ReadonlyArray<Written> =>
	Arr.flatMap(strata, (ops) =>
		Arr.flatMap(ops, (op) => {
			const written = writtenNamed(base, role, op.relation)
			return written === undefined ? [] : [written]
		})
	)

/**
 * How each read-back a ChangeSet through a role asks for stands to the change (ReadBackClass, by deltaOf), of every
 * read-back of a relation the role holds.
 */
export const readBackClasses = (
	base: BaseSpec,
	role: RoleSpec,
	strata: ReadonlyArray<ReadonlyArray<EntryOp>>,
	reads: ReadonlyArray<string>
): ReadonlyArray<ReadBackClass> => {
	const written = writtenThrough(base, role, strata)
	return Arr.flatMap(reads, (relation) =>
		roleEntryOf(role, relation) === undefined ? [] : [deltaOf(base, role, relation, written).kind]
	)
}

/** The facts of `a` that `b` does not hold, each fact by every value. */
const without = (a: ReadonlyArray<HostFact>, b: ReadonlyArray<HostFact>): ReadonlyArray<HostFact> =>
	Arr.filter(a, (f) => !Arr.some(b, (g) => sameValues(f, g)))

/** A statement of a ChangeSet that makes one side of its target's delta, and its stratum. */
interface SideMaker {
	readonly side: "added" | "removed"
	readonly stratum: number
}

/**
 * The fields a stored occupant that a put's fact meets at its relation's primary key may differ from the fact in, which
 * the put's displacing deletion compares (packages/engine/src/write/put/choose.ts differingOf): the key's range, at
 * which the fact meets every occupant of its scalars whose range overlaps its own, and every field outside the key.
 * Where there are none, a pure set keyed by scalars alone, the one occupant at the key is the fact itself.
 */
const differingOf = (spec: RelationSpec): ReadonlyArray<string> =>
	Arr.flatMap(spec.fields, (f) =>
		!Arr.contains(spec.key, f.name) || f.domain.kind === "range" ? [f.name] : []
	)

/**
 * The statements of a ChangeSet's array members that make a side of `target`'s delta, as grizzle realizes them where
 * both sides of the delta are read back (write/schedule/plan.ts opsOf, write/put/choose.ts): an insertion one statement;
 * a deletion one; a put the DELETE-then-insert pair, since a read-back of its removed side rules out
 * the forms that return no old version, its displacing deletion one wherever an occupant at its key may differ from its
 * fact (`differingOf`), none where none may. One op of one entry in one stratum is one action, whatever facts it is
 * applied with. A served member's ChangeSet is planned under every context's claims (program/workload/planned.ts
 * PlannedFrontends), where every entry fills its fields, so an op through an entry makes its side whatever the
 * session's claims hold: the member is refused when it compiles for every caller alike.
 */
const sideMakers = (
	base: BaseSpec,
	role: RoleSpec,
	strata: ReadonlyArray<ReadonlyArray<EntryOp>>,
	target: string
): ReadonlyArray<SideMaker> => {
	const spec = relationSpecOf(base, target)
	const displaces = spec === undefined || differingOf(spec).length > 0
	return Arr.flatMap(strata, (ops, stratum) =>
		Arr.flatMap(
			Arr.dedupeWith(ops, (x, y) => x.relation === y.relation && x.kind === y.kind),
			(op: EntryOp): ReadonlyArray<SideMaker> => {
				const w = writtenNamed(base, role, op.relation)
				if (w === undefined || w.target !== target) {
					return []
				}
				const of = (side: SideMaker["side"]): SideMaker => ({ side, stratum })
				switch (op.kind) {
					case "insert":
						return [of("added")]
					case "delete":
						return [of("removed")]
					case "put":
						return displaces ? [of("removed"), of("added")] : [of("added")]
				}
			}
		)
	)
}

/**
 * Whether a read-back of one side of `target`'s delta crosses statements (docs/reads-and-writes.md "Where a read-back runs",
 * ReadBackCrossesStatements): the side is made by more than one statement, or its one maker's rows may be cancelled by
 * a statement making the other side in another stratum.
 */
const sideCrosses = (makers: ReadonlyArray<SideMaker>, side: SideMaker["side"]): boolean => {
	const own = Arr.filter(makers, (m) => m.side === side)
	const [maker, ...others] = own
	return (
		maker !== undefined &&
		(others.length > 0 || Arr.some(makers, (o) => o.side !== side && o.stratum !== maker.stratum))
	)
}

/**
 * Whether grizzle refuses a ChangeSet of these strata and read-backs through a role when it compiles into a served
 * member (docs/access.md "Writing through a role", "Writes", "db.workload"): an op the role does not write, through a
 * relation outside its write list or a put or a delete of a closed one (writtenOps), a stratum that writes a query
 * entry and also a relation its filter reads, two strata that write one relation by one op, whose array members a
 * call's facts cannot tell apart, a read-back of a relation the role does not hold or whose delta the change does not
 * determine, or one of the added or removed side of a written target's delta that no one statement makes whole
 * (sideCrosses): the executor reads both sides of every read relation's delta, made by the statements the member's plan
 * compiles under every context's claims (sideMakers), so no claim of the caller's is a reason to refuse it or to admit
 * it. A ChangeSet's facts are a call's values outside its Description, so no fact it writes is a reason to refuse it
 * there either.
 */
export const compileRefused = (
	base: BaseSpec,
	role: RoleSpec,
	strata: ReadonlyArray<ReadonlyArray<EntryOp>>,
	reads: ReadonlyArray<string>
): boolean => {
	const layers = Arr.map(strata, (ops) =>
		Arr.map(ops, (op) => ({ op, written: writtenNamed(base, role, op.relation) }))
	)
	const written = writtenThrough(base, role, strata)
	/** Whether no entry a stratum writes reads, beside its own target, a relation the stratum writes. */
	const disjoint = Arr.every(layers, (ops) => {
		const targets = new Set(
			Arr.flatMap(ops, (w) => (w.written === undefined ? [] : [w.written.target]))
		)
		return Arr.every(
			ops,
			({ written: w }) =>
				w === undefined ||
				!Arr.some(definitionReads(role, w.entry), (r) => r !== w.target && targets.has(r))
		)
	})
	/** Whether no op and relation is written by two strata. */
	const once = Arr.every(strata, (ops, i) =>
		Arr.every(
			ops,
			(op) =>
				!Arr.some(Arr.drop(strata, i + 1), (later) =>
					Arr.some(later, (o) => o.kind === op.kind && o.relation === op.relation)
				)
		)
	)
	return (
		Arr.some(layers, (ops) =>
			Arr.some(
				ops,
				({ op, written }) => written === undefined || !writtenOps(base, written).includes(op.kind)
			)
		) ||
		!disjoint ||
		!once ||
		Arr.some(reads, (r) => roleEntryOf(role, r) === undefined) ||
		Arr.some(reads, (relation) => {
			const delta = deltaOf(base, role, relation, written)
			switch (delta.kind) {
				case "undetermined":
					return true
				case "untouched":
					return false
				case "written":
				case "beside": {
					const makers = sideMakers(base, role, strata, delta.target)
					return sideCrosses(makers, "added") || sideCrosses(makers, "removed")
				}
			}
		})
	)
}

/** A call grizzle refuses on the host, before any SQL. */
const onHost = (refusal: ActionOutcome): Called => ({ kind: "host", refusals: [refusal] })

/**
 * A ChangeSet through a Db's role relations (docs/access.md "Writing through a role", "Writes", "Errors and outcomes"): its strata in
 * `ChangeSet.sequence` order, each the union of its writes and judged against the state the strata before it left,
 * then the read-backs over the post-change state. The refusals before any SQL are the host's, judged by the Db's
 * snapshot (step.ts dbCall); the rest is the call's SQL phase:
 *
 * - a relation outside the role's write list, a put or a delete of a closed relation, a stratum that writes a query
 *   entry and also a relation its filter reads, and a read-back whose delta the change does not determine are refused
 *   when they compile;
 * - before any SQL, stratum by stratum, a value its field's encoder refuses (a base type's fault) is refused, and two
 *   facts the stratum's inserts and puts submit to one target that agree on a key and differ elsewhere are
 *   `invariant-rejected` on that key's law (keyConflictOf); an input of any number of facts is admitted;
 * - an op holding a value its law domain's CHECK refuses (an integer past its domain's bounds, a text past its
 *   pattern), which the encoder admits, is `invariant-rejected` on the field's law, its domain's or its own pattern
 *   law (fieldLaw), its witness a violating fact's key (domainWitness), as its stratum's statement casts the value:
 *   before anything else the statement meets;
 * - each fact through a query entry fills its fixed fields; an inserted or put fact the entry cannot hold is
 *   `outside-world`, a deleted one a no-op; an inserted or put fact whose key a fact outside the entry holds, or that
 *   collides with one at another key's unique index (an at-most-one over a side), is `invariant-rejected` on that
 *   key's law. Which of these refusals, and a law another op of the stratum breaks meanwhile, on the same target or another,
 *   comes first is the order of the stratum's statements, which the model leaves open, as docs/access.md "Writing through a
 *   role" leaves which refusal a ChangeSet meets first: an op's own refusal stops its statement before it writes;
 * - each stratum's S' = (S \ D) ∪ A meets the laws PostgreSQL checks at a statement, and the final state the laws it
 *   checks at COMMIT, each refusal's witness the most docs/errors-and-concurrency.md "Errors and outcomes" allows; else `accepted`, or `unchanged` when the
 *   final state is the first. Nothing is written on any refusal.
 */
export const applyCall = (
	state: ModelState,
	session: { readonly role: string; readonly facts: ContextFacts },
	strata: Arr.NonEmptyReadonlyArray<Arr.NonEmptyReadonlyArray<EntryOp>>,
	reads: ReadonlyArray<string>
): Called => {
	const stay = (observation: ActionOutcome): Branch => ({ observation, next: state })
	const stayAny = (
		observations: ReadonlyArray<ActionOutcome>
	): Arr.NonEmptyReadonlyArray<Branch> | undefined => {
		const [first, ...rest] = observations
		return first === undefined ? undefined : [stay(first), ...Arr.map(rest, stay)]
	}
	const base = state.install.base
	const role = roleOf(state.install, session.role)
	if (role === undefined) {
		return onHost({ kind: "handle-refused" })
	}
	if (compileRefused(base, role, strata, reads)) {
		return onHost({ kind: "compile-refused" })
	}
	const layers = Arr.map(strata, (ops) =>
		Arr.filterMap(ops, (op) => {
			const written = writtenNamed(base, role, op.relation)
			return written === undefined ? Result.failVoid : Result.succeed({ op, written })
		})
	)
	const everyWritten = Arr.map(layers.flat(), (w) => w.written)
	const deltas = Arr.map(reads, (relation) => ({
		relation,
		delta: deltaOf(base, role, relation, everyWritten)
	}))
	const faulted = Arr.map(layers, (ops) =>
		Arr.map(ops, ({ op, written }) => ({
			op,
			written,
			fault: opFault(base, written, op)
		}))
	)
	const checked = Arr.map(faulted, (ops) =>
		Arr.map(ops, ({ op, written, fault }): Checked => ({
			op,
			written,
			checks:
				fault?.kind === "checks"
					? [...new Set(Arr.map(fault.fields, (f) => fieldLaw(state.names, written.target, f)))]
					: []
		}))
	)
	for (const [i, ops] of faulted.entries()) {
		const refusals = Arr.flatMap(
			[...new Set(Arr.map(ops, (w) => w.written.target))],
			(target): ReadonlyArray<ActionOutcome> => {
				if (Arr.some(ops, (w) => w.written.target === target && w.fault?.kind === "encoding")) {
					return [{ kind: "encoding-refused" }]
				}
				const conflict = keyConflictOf(state, checked[i] ?? [], target)
				return conflict === undefined ? [] : [conflict]
			}
		)
		const [refused, ...more] = refusals
		if (refused !== undefined) {
			return { kind: "host", refusals: [refused, ...more] }
		}
	}
	/** The SQL phase, once the transaction's prologue lets the call through. */
	const sql = (): Arr.NonEmptyReadonlyArray<Branch> => {
		const submitted: Array<Submitted> = []
		const rejected = (at: "statement" | "commit", after: HostState): ReadonlyArray<ActionOutcome> =>
			Arr.map(brokenAt(state.host, after, at), ({ violation }) => ({
				kind: "invariant-rejected",
				law: violation.law,
				witness: witnessFor(state.host, state.names.keys, role, violation, submitted),
				by: { kind: "open" }
			}))
		let now = state.reality
		for (const ops of checked) {
			const at: ModelState = { ...state, reality: now }
			const judged = Arr.map(ops, (c) => judge(at, role.name, session.facts, c))
			for (const j of judged) {
				for (const fact of j.inside) {
					submitted.push({ relation: j.written.target, fact, terms: termsOf(base, j.written) })
				}
			}
			const verdicts = Arr.map(judged, (j) => ({
				j,
				refusals: refusalsOf(at, role.name, session.facts, j)
			}))
			const [refused, ...refusedToo] = Arr.flatMap(verdicts, (v) => v.refusals)
			if (refused !== undefined) {
				/** The state after every op whose own statement refuses nothing, on a refused op's target
				 * or another: each may run before a refused one, so a law it breaks at its statement may be
				 * the refusal met first. */
				const others = transition(
					state.host,
					now,
					baseOps(Arr.flatMap(verdicts, (v) => (v.refusals.length === 0 ? [v.j] : [])))
				)
				return [stay(refused), ...Arr.map([...refusedToo, ...rejected("statement", others)], stay)]
			}
			now = transition(state.host, now, baseOps(judged))
			const atStatement = stayAny(rejected("statement", now))
			if (atStatement !== undefined) {
				return atStatement
			}
		}
		const atCommit = stayAny(rejected("commit", now))
		if (atCommit !== undefined) {
			return atCommit
		}
		const next: ModelState = { ...state, reality: now }
		const readBacks: ReadonlyArray<ReadBack> = Arr.map(deltas, ({ relation, delta }) => {
			const rows = entryRows(next, role.name, relation, session.facts)
			if (delta.kind === "untouched" || delta.kind === "undetermined") {
				return { relation, rows, delta: { inserted: [], deleted: [] } }
			}
			const before = factsIn(state.reality, delta.target)
			const after = factsIn(now, delta.target)
			return {
				relation,
				rows,
				delta: {
					inserted: allInTerms(without(after, before), delta.terms),
					deleted: allInTerms(without(before, after), delta.terms)
				}
			}
		})
		return sameState(state.host, state.reality, now)
			? [stay({ kind: "applied", outcome: "unchanged", reads: readBacks })]
			: [{ observation: { kind: "applied", outcome: "accepted", reads: readBacks }, next }]
	}
	return { kind: "sends", sql }
}
