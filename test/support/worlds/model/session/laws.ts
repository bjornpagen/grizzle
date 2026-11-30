import { Array as Arr, Option, Record as Rec } from "effect"
import {
	type HostLaw,
	type HostSchema,
	type HostState,
	relationOf,
	type Violation,
	violations,
	witnessOf
} from "#test/support/laws/model.ts"
import { holdsWhole } from "#test/support/worlds/model/session/state.ts"
import type {
	HostFact,
	InstalledNames,
	RoleSpec,
	SqlState,
	Witness
} from "#test/support/worlds/model/types.ts"

/**
 * How PostgreSQL meets a broken law, for every writer: at the statement that breaks it or at COMMIT, and with which
 * SQLSTATE. A key is a PRIMARY KEY or UNIQUE constraint (23505), a range key one WITHOUT OVERLAPS (23P01), a row check a
 * CHECK (23514), all at the statement. A containment is a foreign key (23503), a selected source's over its law
 * columns, deferred exactly when a lawful ChangeSet could break it in passing: its target has a field outside the
 * referenced ones, or it lies on a cycle of foreign keys; a containment into a selected target is deferred too, and one
 * into a closed roster is a row CHECK. A coverage is a PERIOD foreign key, from a selected source's range law column
 * where it has one, always deferred. Every law is native (fin.md §7): nothing raises 23000.
 */
export interface LawMeeting {
	readonly sqlstate: SqlState
	readonly at: "statement" | "commit"
}

/** Whether a containment's foreign key lies on a cycle of plain foreign keys: its target reaches its source. */
const onCycle = (
	host: HostSchema,
	law: Extract<HostLaw, { readonly kind: "contained" }>
): boolean => {
	const edges = Arr.flatMap(host.laws, (l) =>
		l.kind === "contained" ? [{ from: l.source.relation, to: l.target.relation }] : []
	)
	const seen = new Set<string>([law.target.relation])
	const frontier = [law.target.relation]
	for (let at = frontier.pop(); at !== undefined; at = frontier.pop()) {
		if (at === law.source.relation) {
			return true
		}
		for (const e of edges) {
			if (e.from === at && !seen.has(e.to)) {
				seen.add(e.to)
				frontier.push(e.to)
			}
		}
	}
	return false
}

const meetingOf = (host: HostSchema, law: HostLaw): LawMeeting => {
	switch (law.kind) {
		case "key":
			return { sqlstate: "23505", at: "statement" }
		case "rangeKey":
			return { sqlstate: "23P01", at: "statement" }
		case "check":
			return { sqlstate: "23514", at: "statement" }
		case "contained": {
			const target = relationOf(host, law.target.relation)
			const deferred =
				law.target.selection.kind === "where" ||
				Arr.some(target.fields, (f) => !law.target.fields.includes(f.name)) ||
				onCycle(host, law)
			return { sqlstate: "23503", at: deferred ? "commit" : "statement" }
		}
		case "covered":
			return { sqlstate: "23503", at: "commit" }
	}
}

const lawNamed = (host: HostSchema, violation: Violation): HostLaw | undefined =>
	Option.getOrUndefined(Arr.findFirst(host.laws, (l) => l.law === violation.law))

/** The broken laws PostgreSQL meets at `at`, each with its meeting. */
export const brokenAt = (
	host: HostSchema,
	state: HostState,
	at: LawMeeting["at"]
): ReadonlyArray<Refusal> =>
	Arr.flatMap(violations(host, state), (violation) => {
		const law = lawNamed(host, violation)
		if (law === undefined) {
			return []
		}
		const meeting = meetingOf(host, law)
		return meeting.at === at ? [{ violation, meeting }] : []
	})

/** A broken law as PostgreSQL meets it. */
export interface Refusal {
	readonly violation: Violation
	readonly meeting: LawMeeting
}

/**
 * The laws a statement's result breaks that PostgreSQL meets at the statement, in the order it meets them as the row
 * enters: a row CHECK, then a unique index or exclusion constraint, then, at the end of the statement, an immediate
 * foreign key. Several broken objects of one stage may report in either order, so each is one of the refusals allowed.
 */
export const statementRefusals = (host: HostSchema, after: HostState): ReadonlyArray<Refusal> => {
	const broken = brokenAt(host, after, "statement")
	const stage = (states: ReadonlyArray<SqlState>): ReadonlyArray<Refusal> =>
		Arr.filter(broken, (b) => states.includes(b.meeting.sqlstate))
	const checks = stage(["23514"])
	if (checks.length > 0) {
		return checks
	}
	const uniques = stage(["23505", "23P01"])
	return uniques.length > 0 ? uniques : stage(["23503"])
}

/** The laws COMMIT may fail on: a deferred foreign key, whichever fires first. */
export const commitRefusals = (host: HostSchema, view: HostState): ReadonlyArray<Refusal> =>
	brokenAt(host, view, "commit")

/** A fact a ChangeSet submitted, by the base relation it writes. */
export interface Submitted {
	readonly relation: string
	readonly fact: HostFact
	/** Each target field the caller wrote, by the name it wrote it under: a query entry's head field, else its own. */
	readonly terms: Readonly<Record<string, string>>
}

const pick = (fact: HostFact, fields: ReadonlyArray<string>): HostFact =>
	Rec.fromEntries(
		Arr.flatMap(fields, (f) => {
			const value = fact[f]
			return value === undefined ? [] : [[f, value] as const]
		})
	)

/**
 * The key a stated fact names itself by (docs/errors-and-concurrency.md "Errors and outcomes"): the first of its relation's declared keys, in
 * the engine's order (InstalledNames keys: the primary key first), whose every field it states; none where it states
 * no key whole.
 */
export const statedKey = (
	keys: InstalledNames["keys"],
	relation: string,
	fact: HostFact
): Arr.NonEmptyReadonlyArray<string> | undefined => {
	const declared = Option.getOrThrowWith(
		Rec.get(keys, relation),
		() => new Error(`the installation declares no keys of ${relation}`)
	)
	return Option.getOrUndefined(
		Arr.findFirst(declared, (key) => Arr.every(key, (field) => fact[field] !== undefined))
	)
}

/** A fact's values at `key`, named as the caller wrote each field: a field it did not write is left out. */
const writtenKey = (
	fact: HostFact,
	key: ReadonlyArray<string>,
	terms: Readonly<Record<string, string>>
): HostFact =>
	Rec.fromEntries(
		Arr.flatMap(key, (field) => {
			const value = fact[field]
			const name = terms[field]
			return value === undefined || name === undefined ? [] : [[name, value] as const]
		})
	)

/**
 * A row check's witness (docs/errors-and-concurrency.md "Errors and outcomes"): grizzle judges the facts the ChangeSet states at the check's
 * relation by the check, on the host, and names the first that breaks it by its stated key (statedKey), in the fields
 * the caller wrote it in; any violating fact may be the first. One that states no key whole, its primary key drawn and
 * no other key stated, names none, and neither does a check no stated fact breaks.
 */
const checkWitness = (
	law: Extract<HostLaw, { readonly kind: "check" }>,
	keys: InstalledNames["keys"],
	submitted: ReadonlyArray<Submitted>
): Witness => {
	const shown = Arr.flatMap(
		Arr.filter(submitted, (s) => s.relation === law.relation && !law.holds(s.fact)),
		(s: Submitted): ReadonlyArray<HostFact> => {
			const key = statedKey(keys, law.relation, s.fact)
			return key === undefined ? [] : [writtenKey(s.fact, key, s.terms)]
		}
	)
	return shown.length === 0 ? { kind: "withheld" } : { kind: "shown", keys: shown }
}

/**
 * The most a refusal's witness may show (docs/errors-and-concurrency.md "Errors and outcomes"): the key values of the violating facts, never a payload
 * column; of those, only the keys the caller submitted, in the fields it wrote them in, and the keys of relations its
 * role holds whole. A row check's names a stated fact that breaks it (checkWitness); a containment or coverage
 * PostgreSQL refuses at COMMIT shows a source fact it leaves unmatched by its primary key, read by the diagnosis flight,
 * where the role holds the source and the target whole, and one it refuses at a statement shows none (Violation
 * `unmatched`). The observed witness may show fewer.
 */
export const witnessFor = (
	host: HostSchema,
	keys: InstalledNames["keys"],
	role: RoleSpec,
	violation: Violation,
	submitted: ReadonlyArray<Submitted>
): Witness => {
	const law = lawNamed(host, violation)
	if (law?.kind === "check") {
		return checkWitness(law, keys, submitted)
	}
	if (law?.kind === "contained" || law?.kind === "covered") {
		const unmatched =
			holdsWhole(role, law.target.relation) && holdsWhole(role, law.source.relation)
				? Arr.map(violation.unmatched, (v) => v.values)
				: []
		return unmatched.length === 0 ? { kind: "withheld" } : { kind: "shown", keys: unmatched }
	}
	const witnessed = law === undefined ? undefined : witnessOf(law, host)
	if (witnessed === undefined || witnessed.kind === "unnamed") {
		return { kind: "withheld" }
	}
	const wholeViolators = Arr.filter(violation.violators, (v) => holdsWhole(role, v.relation))
	const held = Arr.map(wholeViolators, (v) => v.values)
	const atWitness = Arr.filter(submitted, (s) => s.relation === witnessed.relation)
	const own = Arr.flatMap(atWitness, (s) => {
		const keyed = pick(s.fact, witnessed.key)
		const written = Arr.flatMap(Rec.toEntries(s.terms), ([field, name]) => {
			const value = keyed[field]
			return value === undefined ? [] : [[name, value] as const]
		})
		return [keyed, Rec.fromEntries(written)]
	})
	const allowed = [...held, ...own]
	return allowed.length === 0 ? { kind: "withheld" } : { kind: "shown", keys: allowed }
}
