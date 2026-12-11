/**
 * What the property of relation-parameter-keys.test.ts reads: its schema, its box, a case's ChangeSet, and the sites
 * of its member no borrow proves as generate compiles it.
 */

import { element, type Gen } from "@bjornpagen/testing/gen"
import { Array as Arr } from "effect"
import { ChangeSet } from "#compiler/public/changeset.ts"
import { Logic } from "#compiler/public/compute.ts"
import { closedId, int8 } from "#compiler/public/fields.ts"
import { param, query, type Rule, v } from "#compiler/public/query.ts"
import {
	closed,
	derived,
	login,
	relation,
	role,
	schema,
	unit,
	wholeEntriesOf
} from "#compiler/public/schema.ts"
import { str } from "#compiler/public/text.ts"
import { workload } from "#compiler/public/workload.ts"
import { changeLogin, compiledMembers } from "#test/support/change-login.ts"

/** How the call names the units it founds and resolves: one scalar parameter each, or a relation parameter's rows. */
type Form = "scalar parameters" | "a relation parameter"

/**
 * How the resolution reads the traits: one rule; two rules, each at another column of a ref; or one rule that names the
 * call's units twice, a ref's unit and the unit of the document it targets, as a test and the items it names share a
 * batch (qti-pie's resolvedTraits).
 */
type Readers = "one rule" | "two rules" | "two units in one rule"

/**
 * Where the shared attribute chain's rows live: in its definition alone (`live`), as it reads a relation outside the
 * unit, or in a table the installation infers (`stored`).
 */
type Holding = "live" | "stored"

export type Feature = `${Form}, ${Readers}, ${Holding}`

export interface Drawn {
	readonly form: Form
	readonly readers: Readers
	readonly holding: Holding
}

export const drawnGen: Gen<Drawn> = element<Drawn>(
	Arr.flatMap(["scalar parameters", "a relation parameter"] as const, (form) =>
		Arr.flatMap(["one rule", "two rules", "two units in one rule"] as const, (readers) =>
			Arr.map(["live", "stored"] as const, (holding) => ({ form, readers, holding }))
		)
	)
)

/** A kind of attribute, spelled by its lexical form (Lex); each kind is of one base (Of). */
const Kind = closed.ordered("Kind", ["one", "two"])
const Base2 = closed.ordered("Base2", ["b1", "b2"])
/** An attribute's value, a text of no byte bound, as an XML attribute's is. */
const Lexical = str.regex("^.*$", "su")
const Lex = closed.relation(
	"Lex",
	{ kind: closedId(Kind), v: Lexical },
	["kind"],
	[
		{ kind: "one", v: "one" },
		{ kind: "two", v: "two" }
	]
)
const Of = closed.relation(
	"Of",
	{ kind: closedId(Kind), base: closedId(Base2) },
	["kind"],
	[
		{ kind: "one", base: "b1" },
		{ kind: "two", base: "b2" }
	]
)
/** The elements whose attributes are read: a relation outside the unit, so a chain that reads it is live. */
const Glob = relation("Glob", { el: int8 }, ["el"])
/** A unit's documents, their attributes and declarations, refs into documents of the unit, and the resolved marks. */
const Doc = relation("Doc", { k: int8, p: int8, root: int8 }, ["k", "p"])
const Attr = relation(
	"Attr",
	{ k: int8, p: int8, s: int8, name: int8, ns: int8, el: int8, v: Lexical },
	["k", "p", "s", "name", "ns"]
)
const Decl = relation("Decl", { k: int8, p: int8, s: int8, id: int8 }, ["k", "p", "s"])
const Ref = relation("Ref", { k: int8, a: int8, at: int8, target: int8 }, ["k", "a"])
const Mark = relation("Mark", { k: int8, a: int8, t: int8 }, ["k", "a", "t"])
const Base = schema(
	"relation_parameter_keys",
	[Kind, Base2, Lex, Of, Glob, Doc, Attr, Decl, Ref, Mark],
	[unit.sealed("U", { k: int8 }, "keyed")]
)

/**
 * The shared attribute chain, qti-pie's declarationBaseTypes: each attribute of one name on two kinds of element, its
 * value spelled as a kind (Lex) and the kind's base (Of), its key's `ns` projected away. Read by both arms of the
 * traits, one of them under a negation, so a statement computes it once, a CTE of its own.
 */
const chainOf = (holding: Holding) => {
	const attributes = query(Base).rule((r) => {
		const { k, p, s, name, el, v: x } = v(Attr, "a")
		const read = r.match(Attr, { k, p, s, name, el, v: x })
		return (holding === "live" ? read.match(Glob, { el }) : read)
			.where(Logic.and([Logic.eq(name, 7n), Logic.or([Logic.eq(el, 1n), Logic.eq(el, 2n)])]))
			.find({ k, p, s, el, v: x })
	})
	const spelled = query(Base).rule((r) => {
		const { k, p, s, el, v: x } = v(attributes, "spelled")
		const { kind } = v(Lex, "lex")
		return r
			.match(attributes, { k, p, s, el, v: x })
			.match(Lex, { kind, v: x })
			.find({ k, p, s, kind })
	})
	return query(Base).rule((r) => {
		const { k, p, s, kind } = v(spelled, "based")
		const { base } = v(Of, "of")
		return r
			.match(spelled, { k, p, s, kind })
			.match(Of, { kind, base })
			.find({ k, p, s, kind, base })
	})
}

/**
 * Each document's traits, qti-pie's ItemTrait: a document of root 3 whose chain names kind `two` holds trait 1, and one
 * no scored declaration of which the chain bases at `b1` holds trait 2.
 */
const traitsOf = (holding: Holding) => {
	const bases = chainOf(holding)
	const scored = query(Base).rule((r) => {
		const { k, p, s } = v(Decl, "decl")
		return r
			.match(Decl, { k, p, s, id: 5n })
			.match(bases, { k, p, s, base: Base2.handle("b1") })
			.find({ k, p })
	})
	return query(Base)
		.rule((r) => {
			const { k, p } = v(Doc, "typed")
			return r
				.match(Doc, { k, p, root: 3n })
				.match(bases, { k, p, kind: Kind.handle("two") })
				.find({ k, p, t: 1n })
		})
		.rule((r) => {
			const { k, p } = v(Doc, "unscored")
			return r.match(Doc, { k, p, root: 3n }).where(r.not(scored, { k, p })).find({ k, p, t: 2n })
		})
}

/** The call's units: one fact each, its unit's key. */
const units = { k: int8 } as const

/** The case's ChangeSet and the schema it is over: the call founds its units' documents, then resolves their refs. */
export const changeOf = (drawn: Drawn) => {
	const D = derived("D", traitsOf(drawn.holding))
	const Views = schema.extend([Base], "relation_parameter_keys_views", [D], [])
	/** The documents the call founds, one at `p` in each of its units. */
	const founded =
		drawn.form === "a relation parameter"
			? query(Views).rule((r) => {
					const called = r.relation("units", units)
					const { k } = v(called, "founded")
					return r.match(called, { k }).find({ k, p: param("p", int8), root: 3n })
				})
			: query(Views).rule((r) => r.find({ k: param("k", int8), p: param("p", int8), root: 3n }))
	/**
	 * The marks of the call's units' refs, each its target's trait, by one rule, or by two, the second the trait of the
	 * document of its own unit its `at` names: two readers of the traits.
	 */
	const resolvedBy = (rules: 1 | 2) => {
		if (drawn.form === "a relation parameter") {
			const at = (column: "target" | "at") => (r: Rule<typeof Views>) => {
				const called = r.relation("units", units)
				const { k } = v(called, "unit")
				const { a, at, target } = v(Ref, "ref")
				const { t } = v(D, "trait")
				return r
					.match(called, { k })
					.match(Ref, { k, a, at, target })
					.match(D, { k, p: column === "target" ? target : at, t })
					.find({ k, a, t })
			}
			const one = query(Views).rule(at("target"))
			return rules === 1 ? one : one.rule(at("at"))
		}
		const at = (column: "target" | "at") => (r: Rule<typeof Views>) => {
			const k = param("k", int8)
			const { a, at, target } = v(Ref, "ref")
			const { t } = v(D, "trait")
			return r
				.match(Ref, { k, a, at, target })
				.match(D, { k, p: column === "target" ? target : at, t })
				.find({ k, a, t })
		}
		const one = query(Views).rule(at("target"))
		return rules === 1 ? one : one.rule(at("at"))
	}
	/**
	 * The marks of the call's units' refs, each the trait of its target in the unit its `at` names, another of the
	 * call's units: the relation parameter matched twice, or two scalar parameters.
	 */
	const crossUnit =
		drawn.form === "a relation parameter"
			? query(Views).rule((r) => {
					const called = r.relation("units", units)
					const { k } = v(called, "unit")
					const { a, at, target } = v(Ref, "ref")
					const { t } = v(D, "trait")
					return r
						.match(called, { k })
						.match(called, { k: at })
						.match(Ref, { k, a, at, target })
						.match(D, { k: at, p: target, t })
						.find({ k, a, t })
				})
			: query(Views).rule((r) => {
					const k = param("k", int8)
					const at = param("other", int8)
					const { a, target } = v(Ref, "ref")
					const { t } = v(D, "trait")
					return r
						.match(Ref, { k, a, at, target })
						.match(D, { k: at, p: target, t })
						.find({ k, a, t })
				})
	const resolve = ChangeSet.empty(Views)
	const resolved =
		drawn.readers === "one rule"
			? resolve.insert(Mark, resolvedBy(1))
			: drawn.readers === "two rules"
				? resolve.insert(Mark, resolvedBy(2))
				: resolve.insert(Mark, crossUnit)
	return {
		Views,
		change: ChangeSet.sequence(ChangeSet.empty(Views).insert(Doc, founded), resolved)
	}
}

/**
 * The sites of the case's member no borrow proves, each `statement, relation|kind` (`sweep` a sealed unit's read at no
 * key of it), as generate compiles it, its login's role writing every relation the call writes.
 */
export const unprovedOf = (drawn: Drawn): ReadonlyArray<string> => {
	const { Views, change } = changeOf(drawn)
	const writer = role(Views, "writer", wholeEntriesOf(Views), {
		writes: { Doc: "insert", Attr: "insert", Decl: "insert", Ref: "insert", Mark: "insert" },
		contexts: [],
		scope: {}
	})
	const [member, ...rest] = compiledMembers(
		changeLogin(
			login(Views, "app", [writer], {
				connections: 1000,
				sla: { millis: 600_000 },
				workload: [workload(writer, { resolve: change })]
			})
		)
	)
	if (member === undefined || rest.length > 0) {
		throw new Error("the login compiles its one change member once")
	}
	const locks = member.entry.compiled.locks
	return [
		...Arr.map(locks.faults, (f) => `statement ${f.statement}, ${f.relation}|${f.kind}`),
		...Arr.map(locks.sweeps, (s) => `statement ${s.statement}, ${s.relation}|sweep`)
	]
}
