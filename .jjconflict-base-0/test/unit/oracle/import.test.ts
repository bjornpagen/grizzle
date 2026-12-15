/**
 * The oracle's importer of v1 descriptions (packages/oracle/src/import), which carries a v1 installation's schema
 * layers into a v2 compile input for the construct audit.
 *
 * - Property: over drawn rules of one to three atoms of one relation, whose bindings share drawn variables, each
 *   variable is the attribute of the first atom binding it (atoms in order, an atom's bindings in its record's
 *   order): that binding is dropped, every later atom's equates its attribute to it, a second binding in its own atom
 *   is an equality of the selection, and each projected variable is it.
 *   Oracle: the specification, packages/schema/src/desc.ts Expr and Rule (an `attribute` leaf names an atom's attribute by its index).
 * - Property: over drawn layer graphs (each layer extending earlier ones, the root extending every other), the
 *   description's schemas come each after all its bases, the root last, and among the layers that may come next the
 *   least name first. Oracle: the specification, packages/schema/src/desc.ts `SemanticDesc.schemas`.
 * - Property: a v1 attribute written by its caller or drawn (a position v1 drew from nested input) is an attribute its
 *   caller writes, with no gap, and a drawn one is noted once as an approximation. Oracle: the specification, the v2
 *   description's writings (caller, transactionTime, computed, position), a drawn position held by its family's
 *   sequence or hierarchy.
 *
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
 * - Property: a v1 clock stamp (an instant) is a stamp, on its unit's clock where its relation's key leads with a unit's
 *   key, else on its own. Oracle: the specification, packages/schema/src/desc.ts Writing and Clock.
 * - Property: a v1 NaN or infinite numeric literal is a numeric typed by its text, and a computed numeric's bound of d
 *   integer and s fraction digits is numeric(d + s, s), past 1000 digits numeric of no typmod, an approximation.
 *   Oracle: N-NUMERIC's ruling.
 * - Property: a v1 gate over the login's context alone is its program's gate, an inline query's its reader's.
 *   Oracle: N-GATES' mapping.
 * - Property: a v1 query bound to the reader's relation parameter is a query source whose rows bind it.
 *   Oracle: Desc's Source query rows.
 * - Property: a v1 variant's tags are its roster where the roster's labels are its arms', else its own `<Sum>Tag`.
 *   Oracle: Desc v20's sum tags.
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
 * - Property: a refined byte string keeps its byte bound and the encoding it admits. A zero bound or an
 *   unknown refinement excludes the declaration.
 *
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
 * - Property: a v1 arm's check, stated over the whole value by field ops of its arm, is a predicate over the arm's
 *   fields, with no gap. Oracle: Desc's arm check, a row predicate over the arm's own fields (GZ0244 refuses
 *   anything else).
 * - Property: a refined byte string keeps its byte bound and the encoding it admits. A zero bound or an
 *   unknown refinement excludes the declaration.
 *
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
 * Features: none.
 */

import { importDesc } from "@bjornpagen/grizzle-oracle/import"
import { parseJson } from "@bjornpagen/grizzle-oracle/json"
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
import type { Expr, Rule } from "@bjornpagen/grizzle-schema/desc"
import { assert, defined } from "@bjornpagen/testing/assert"
import { array, finite, type Gen, int, shuffled } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Option, Order } from "effect"
=======
import type { Expr, Param, PathSegment, Query, Route, Rule, Type } from "@bjornpagen/grizzle-schema/desc"
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
import type {
	Expr,
	Param,
	PathSegment,
	Query,
	Route,
	Rule,
	Type
} from "@bjornpagen/grizzle-schema/desc"
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
import { encodeInput } from "@bjornpagen/grizzle-schema/wire"
import { assert, defined } from "@bjornpagen/testing/assert"
import { array, element, finite, type Gen, int, shuffled } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Option, Order, Record, String as Str } from "effect"
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

/** The relation every drawn rule reads: three attributes, each an int8. */
const fields = ["a", "b", "c"] as const

/** A rule: per atom, the variable each attribute binds (by its index among `v0`…`v3`). */
const ruleGen: Gen<ReadonlyArray<ReadonlyArray<number>>> = array(
	array(int(0, 3), { min: 3, max: 3 }),
	{
		min: 1,
		max: 3
	}
)

/** A dump of one layer: the base relation R, and the derived relation D of one rule over it. */
const ruleDump = (atoms: ReadonlyArray<ReadonlyArray<number>>): string => {
	const used = Arr.dedupe(Arr.flatten(atoms))
	const matches = Arr.map(
		atoms,
		(vars) =>
			`{"source":{"kind":"relation","name":"R"},"bindings":{${Arr.join(
				Arr.map(vars, (v, i) => `"${fields[i] ?? ""}":{"kind":"var","var":"v${String(v)}"}`),
				","
			)}}}`
	)
	const head = Arr.map(used, (v) => `"h${String(v)}":{"kind":"var","var":"v${String(v)}"}`)
	const field = `{"type":{"kind":"pg","type":"int8"},"writing":{"kind":"caller"}}`
	return `{"roots":["L"],"logins":[],"layers":[{"name":"L","bases":[],"statements":[],"relations":[{"kind":"relation","name":"R","fields":{"a":${field},"b":${field},"c":${field}},"primaryKey":["a"]},{"kind":"derived","name":"D","query":{"stage":{"kind":"rules","arms":[{"vars":[],"matches":[${Arr.join(matches, ",")}],"where":[],"head":{${Arr.join(head, ",")}},"interiors":[],"attach":[]}]}}}]}]}`
}

/**
 * The rule the specification gives: each variable the attribute of its first binder; a binding of a variable an earlier
 * atom binds equates to it, and one its own atom binds first is an equality of the selection.
 */
const expectedRule = (atoms: ReadonlyArray<ReadonlyArray<number>>): Rule => {
	const first = new Map<number, { readonly atom: number; readonly attribute: string }>()
	const selection: Array<Expr> = []
	const translated = Arr.map(atoms, (vars, atom) => ({
		source: { kind: "relation" as const, name: "R" },
		bindings: Arr.flatMap(vars, (v, i) => {
			const attribute = fields[i] ?? ""
			const binder = first.get(v)
			if (binder === undefined) {
				first.set(v, { atom, attribute })
				return []
			}
			const value: Expr = { kind: "attribute", atom: binder.atom, attribute: binder.attribute }
			if (binder.atom === atom) {
				selection.push({
					kind: "compare",
					op: "eq",
					left: { kind: "attribute", atom, attribute },
					right: value
				})
				return []
			}
			return [{ attribute, value }]
		})
	}))
	const projection = Arr.map(Arr.dedupe(Arr.flatten(atoms)), (v) => {
		const binder = defined(first.get(v), "a projected variable is bound")
		return {
			name: `h${String(v)}`,
			head: {
				kind: "term" as const,
				value: { kind: "attribute" as const, atom: binder.atom, attribute: binder.attribute }
			}
		}
	})
	return {
		atoms: translated,
		selection,
		projection: Arr.isReadonlyArrayNonEmpty(projection)
			? projection
			: [{ name: "", head: { kind: "count" } }]
	}
}

const importedRule = (dump: string): Rule => {
	const value = defined(Option.getOrUndefined(parseJson(dump)), "the dump is JSON")
	const imported = importDesc(value)
	assert.equal(
		imported.gaps.length,
		0,
		Arr.join(
			Arr.map(imported.gaps, (g) => g.construct),
			"; "
		)
	)
	const derived = defined(
		Option.getOrUndefined(
			Arr.findFirst(imported.input.description.schemas[0].relations, (r) => r.name === "D")
		),
		"D is imported"
	)
	const definition = derived.definition
	const body = definition.kind === "derived" ? definition.body : undefined
	const rules = defined(body?.kind === "rules" ? body : undefined, "D's body is rules")
	return rules.arms[0]
}

/** Each rule variable is the attribute of the first atom binding it. */
export const eachVariableIsTheAttributeOfItsFirstBinder = property.explore(ruleGen, {
	needs: {},
	situations: [],
	check: () => (atoms) =>
		Effect.sync(() => {
			assert.deepEqual(importedRule(ruleDump(atoms)), expectedRule(atoms))
		}),
	oracle: {
		kind: "specification",
		name: "packages/schema/src/desc.ts Expr and Rule, an attribute leaf by its atom's index"
	},
	kept: [],
	kills: [
		{
			file: "packages/oracle/src/import/desc.ts",
			original: "\t\t\tif (!vars.has(id)) {",
			replacement: '\t\t\tif (id !== "") {',
			why: "The last atom binding a variable names it, so a later atom equates its attribute to itself."
		}
	]
})

/** A layer graph: layer i extends a drawn subset of the layers before it; the root, last, extends every other. */
const layersGen: Gen<{
	readonly bases: ReadonlyArray<ReadonlyArray<number>>
	readonly listed: ReadonlyArray<number>
}> = (source) => {
	const count = source.draw(int(1, 6))
	const bases = Array.from({ length: count }, (_, i) =>
		Arr.filter(
			Array.from({ length: i }, (_, j) => j),
			() => source.draw(int(0, 2)) === 0
		)
	)
	const all = Array.from({ length: count + 1 }, (_, j) => j)
	return { bases, listed: source.draw(shuffled(all, { min: all.length, max: all.length })) }
}

const layerName = (i: number): string => `L${String.fromCharCode(97 + ((i * 7) % 26))}${String(i)}`

/** The schemas come each after its bases, the root last, the least ready name first. */
export const theLayersComeEachAfterItsBasesTheLeastNameFirst = property.explore(layersGen, {
	needs: {},
	situations: [],
	check: () => (k) =>
		Effect.sync(() => {
			const root = k.bases.length
			const basesOf = (i: number): ReadonlyArray<number> =>
				i === root ? Array.from({ length: root }, (_, j) => j) : (k.bases[i] ?? [])
			const layers = Arr.map(
				k.listed,
				(i) =>
					`{"name":"${layerName(i)}","bases":[${Arr.join(
						Arr.map(basesOf(i), (b) => `"${layerName(b)}"`),
						","
					)}],"relations":[],"statements":[]}`
			)
			const dump = `{"roots":["${layerName(root)}"],"logins":[],"layers":[${Arr.join(layers, ",")}]}`
			const imported = importDesc(
				defined(Option.getOrUndefined(parseJson(dump)), "the dump is JSON")
			)
			const order = Arr.map(imported.input.description.schemas, (s) => s.name)
			assert.equal(Option.getOrUndefined(Arr.last(order)), layerName(root))
			const done = new Set<string>()
			for (const name of Arr.take(order, order.length - 1)) {
				const ready = Arr.filter(
					Array.from({ length: root }, (_, j) => j),
					(i) => {
						const n = layerName(i)
						return !done.has(n) && Arr.every(basesOf(i), (b) => done.has(layerName(b)))
					}
				)
				const least = Option.getOrUndefined(
					Arr.head(Arr.sort(Arr.map(ready, layerName), Order.String))
				)
				assert.equal(name, defined(least, "a layer is ready"))
				done.add(name)
			}
		}),
	oracle: { kind: "specification", name: "packages/schema/src/desc.ts, SemanticDesc.schemas" },
	kept: [],
	kills: [
		{
			file: "packages/oracle/src/import/desc.ts",
			original: "\t\tconst next = Arr.head(ready)",
			replacement: "\t\tconst next = Arr.last(ready)",
			why: "The greatest ready name comes first, so one set of layers written in two orders is two texts."
		}
	]
})

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
/** A side's predecessor term (v1's `pred`) is a named gap, never another construct: its statement is left out. */
export const aPredecessorTermIsANamedGap = property.exhaust(
	finite((source) => source.draw(int(0, 1)) === 1),
	{
		needs: {},
		situations: [],
		check: () => (pred: boolean) =>
			Effect.sync(() => {
				const field = `{"type":{"kind":"pg","type":"int8"},"writing":{"kind":"caller"}}`
				const relation = (name: string) =>
					`{"kind":"relation","name":"${name}","fields":{"a":${field},"b":${field}},"primaryKey":["a","b"]}`
				const term = pred ? `{"kind":"pred","field":"b"}` : `{"kind":"field","field":"b"}`
				const side = (name: string, last: string) =>
					`{"relation":"${name}","terms":[{"kind":"field","field":"a"},${last}],"selection":{"conjuncts":[]}}`
				const statement = `{"kind":"contained","left":${side("R", term)},"right":${side("S", `{"kind":"field","field":"b"}`)}}`
				const dump = `{"roots":["L"],"logins":[],"layers":[{"name":"L","bases":[],"statements":[${statement}],"relations":[${relation("R")},${relation("S")}]}]}`
				const imported = importDesc(
					defined(Option.getOrUndefined(parseJson(dump)), "the dump is JSON")
				)
				const constraints = imported.input.description.schemas[0].constraints
				const inclusions = Arr.filter(constraints, (c) => c.rule.kind === "inclusion")
				assert.deepEqual(
					Arr.map(imported.gaps, (g) => g.construct),
					pred ? ["a pred term of R.b in a side"] : [],
					"a pred term is its one named gap"
				)
				assert.equal(inclusions.length, pred ? 0 : 1, "a gapped side's inclusion is left out")
			}),
		oracle: {
			kind: "specification",
			name: "a side's terms are attributes; anything else is a named gap"
		},
		box: "one inclusion whose left side ends in a predecessor term, or in an attribute",
		kept: [],
		kills: [
			{
				file: "packages/oracle/src/import/desc.ts",
				original: '\t\tif (kindOf(t) === "field") {',
				replacement: '\t\tif (kindOf(t) !== "") {',
				why: "A predecessor term is read as the attribute it names, so its inclusion states equality where v1 states the predecessor."
			}
		]
	}
)

/**
 * A role's grant of a whole v1 relation of kind "closed" (an enumerated type in v2, whose labels every reader's client holds) is
 * recorded and carried as nothing: no principal read and no policy; a grant of a relation is carried as before.
 */
export const anEnumeratedTypesGrantIsNoReadAndNoPolicy = property.exhaust(
	finite((source) => source.draw(int(0, 1)) === 1),
	{
		needs: {},
		situations: [],
		check: () => (grantsEnumerated: boolean) =>
			Effect.sync(() => {
				const field = `{"type":{"kind":"pg","type":"int8"},"writing":{"kind":"caller"}}`
				const enumerated = `{"kind":"closed","name":"K","handles":["a","b"],"order":"ordered"}`
				const relation = `{"kind":"relation","name":"R","fields":{"a":${field}},"primaryKey":["a"]}`
				const grants = grantsEnumerated
					? `[{"kind":"whole","name":"K"},{"kind":"whole","name":"R"}]`
					: `[{"kind":"whole","name":"R"}]`
				const dump = `{"roots":["L"],"layers":[{"name":"L","bases":[],"statements":[],"relations":[${enumerated},${relation}]}],"logins":[{"name":"app","login":{"name":"app","roles":[{"name":"user","relations":${grants},"insert":[],"write":[],"contexts":[],"scope":[]}],"connections":{"kind":"sessions","count":4},"sla":{"millis":500}},"workloads":[]}]}`
				const imported = importDesc(
					defined(Option.getOrUndefined(parseJson(dump)), "the dump is JSON")
				)
				const layer = imported.input.description.schemas[0]
				const principal = defined(layer.principals[0], "the role is a principal")
				assert.deepEqual(principal.reads, ["R"], "the principal reads the relation alone")
				assert.deepEqual(
					Arr.map(layer.policies, (p) => p.relation),
					["R"],
					"the relation's read policy alone"
				)
				assert.deepEqual(
					Arr.map(imported.approximations, (a) => a.construct),
					grantsEnumerated ? ["a grant of the enumerated type K: readable by construction"] : [],
					"its grant is recorded"
				)
			}),
		oracle: {
			kind: "specification",
			name: "an enumerated type is readable by construction: no read, no policy"
		},
		box: "a role granting an enumerated type and a relation, and the relation alone",
		kept: [],
		kills: [
			{
				file: "packages/oracle/src/import/logins.ts",
				original: "\t\t\t\tif (schema.enumerated.has(relation)) {",
				replacement: "\t\t\t\tif (schema.enumerated.size < 0) {",
				why: "A grant of an enumerated type is carried as a principal read and a read policy over an enumeration, which the checker refuses (GZ0105)."
			}
		]
	}
)

/**
 * A v1 variant's tags are the roster it names where the roster's labels are exactly its arms' tags, else an ordered
 * enumeration `<Sum>Tag` of its arms' tags in v1's arm order, which the import adds beside the sum.
 */
export const aVariantsTagsAreItsRosterOrItsOwn = property.exhaust(
	finite((source) => (source.draw(int(0, 1)) === 0 ? ("matching" as const) : ("wider" as const))),
	{
		needs: {},
		situations: [],
		check: () => (roster) =>
			Effect.sync(() => {
				const handles = roster === "matching" ? `["pending","paid"]` : `["pending","paid","void"]`
				const closed = `{"kind":"closed","name":"Status","handles":${handles},"order":"ordered"}`
				const variant = `{"kind":"variant","name":"State","roster":"Status","arms":[{"handle":"pending","fields":[]},{"handle":"paid","fields":[]}]}`
				const caller = `{"type":{"kind":"pg","type":"int8"},"writing":{"kind":"caller"}}`
				const dump = `{"roots":["L"],"logins":[],"layers":[{"name":"L","bases":[],"statements":[],"relations":[${closed},{"kind":"relation","name":"R","fields":{"k":${caller},"state":{"type":${variant},"writing":{"kind":"caller"}}},"primaryKey":["k"]}]}]}`
				const imported = importDesc(
					defined(Option.getOrUndefined(parseJson(dump)), "the dump is JSON")
				)
				const layer = imported.input.description.schemas[0]
				assert.deepEqual(
					Arr.map(layer.sums, (sum) => [sum.name, sum.tags]),
					[["State", roster === "matching" ? "Status" : "StateTag"]],
					"the sum's tags"
				)
				assert.deepEqual(
					Arr.map(layer.enumerations, (e) => [e.name, e.values]),
					roster === "matching"
						? [["Status", { kind: "ordered", values: ["pending", "paid"] }]]
						: [
								["Status", { kind: "ordered", values: ["pending", "paid", "void"] }],
								["StateTag", { kind: "ordered", values: ["pending", "paid"] }]
							],
					"a roster of other labels leaves the sum its own tags"
				)
			}),
		show: (roster) => roster,
		oracle: {
			kind: "specification",
			name: "Desc v20: a sum's tags an enumeration each of whose values tags exactly one arm (N-SUMS2's mapping)"
		},
		box: "a roster of exactly the arms' tags, and a wider one",
		kept: [],
		kills: [
			{
				file: "packages/oracle/src/import/desc.ts",
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
				original: "\t\tif (sameLabels) {",
				replacement: '\t\tif (sameLabels || roster._tag === "Some") {',
=======
				original: "\t\tif (sameLabels && Option.isSome(declaring)",
				replacement: "\t\tif ((sameLabels || Option.isSome(roster)) && Option.isSome(declaring)",
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
				original: "\t\tif (sameLabels && Option.isSome(declaring)",
				replacement: "\t\tif ((sameLabels || Option.isSome(roster)) && Option.isSome(declaring)",
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
				original: "\t\tif (sameLabels && Option.isSome(declaring)",
				replacement: "\t\tif ((sameLabels || Option.isSome(roster)) && Option.isSome(declaring)",
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
				why: "A sum takes a roster of more labels than its arms as its tags, which the checker refuses (GZ0242, a value with no arm)."
			}
		]
	}
)

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
/**
 * A v1 arm's check reads its arm's fields by `variant` field ops of that arm over the whole `value`; Desc's is a row
 * predicate over the arm's fields, so each such op is the field itself. The two shapes are Blueprint's
 * Content.QtiValue `pair` (a comparison of two fields) and analytics' CohortMember `month` (a conjunction of
 * comparisons with literals, beside a fieldless arm).
 */
export const anArmsCheckReadsItsFields = property.exhaust(
	finite((source) => (source.draw(int(0, 1)) === 0 ? ("pair" as const) : ("month" as const))),
	{
		needs: {},
		situations: [],
		check: () => (shape) =>
			Effect.sync(() => {
				const int8 = `{"kind":"pg","type":"int8"}`
				const fieldOf = (handle: string, field: string): string =>
					`{"kind":"variant","op":{"kind":"field","handle":"${handle}","field":"${field}"},"args":[{"kind":"value"}]}`
				const literal = (n: number): string => `{"kind":"literal","value":${n}}`
				const arms =
					shape === "pair"
						? `[{"handle":"pair","fields":[{"name":"greatest","desc":${int8}},{"name":"least","desc":${int8}}],"check":{"kind":"compare","op":"le","left":${fieldOf("pair", "least")},"right":${fieldOf("pair", "greatest")}}}]`
						: `[{"handle":"before","fields":[],"check":{"$undefined":true}},{"handle":"month","fields":[{"name":"year","desc":${int8}},{"name":"month","desc":${int8}}],"check":{"kind":"and","args":[{"kind":"compare","op":"ge","left":${fieldOf("month", "month")},"right":${literal(1)}},{"kind":"compare","op":"eq","left":${fieldOf("month", "year")},"right":${literal(2024)}}]}}]`
				const handles = shape === "pair" ? `["pair"]` : `["before","month"]`
				const closed = `{"kind":"closed","name":"Arm","handles":${handles},"order":"ordered"}`
				const variant = `{"kind":"variant","name":"V","roster":"Arm","arms":${arms}}`
				const caller = `{"type":{"kind":"pg","type":"int8"},"writing":{"kind":"caller"}}`
				const dump = `{"roots":["L"],"logins":[],"layers":[{"name":"L","bases":[],"statements":[],"relations":[${closed},{"kind":"relation","name":"R","fields":{"k":${caller},"v":{"type":${variant},"writing":{"kind":"caller"}}},"primaryKey":["k"]}]}]}`
				const imported = importDesc(
					defined(Option.getOrUndefined(parseJson(dump)), "the dump is JSON")
				)
				assert.deepEqual(
					Arr.map(imported.gaps, (g) => g.construct),
					[],
					"an arm's check over its own fields is carried whole"
				)
				const field = (attribute: string): Expr => ({ kind: "field", attribute })
				const integer = (n: string): Expr => ({
					kind: "literal",
					value: { kind: "integer", integer: n }
				})
				const sum = defined(imported.input.description.schemas[0].sums[0], "the sum")
				assert.deepEqual(
					Arr.map(sum.arms, (a) => [a.tag, a.check]),
					shape === "pair"
						? [
								[
									"pair",
									{
										kind: "check",
										predicate: {
											kind: "compare",
											op: "le",
											left: field("least"),
											right: field("greatest")
										}
									}
								]
							]
						: [
								["before", { kind: "none" }],
								[
									"month",
									{
										kind: "check",
										predicate: {
											kind: "and",
											args: [
												{ kind: "compare", op: "ge", left: field("month"), right: integer("1") },
												{ kind: "compare", op: "eq", left: field("year"), right: integer("2024") }
											]
										}
									}
								]
							],
					"each field op of the arm over its value is the arm's field"
				)
			}),
		show: (shape) => shape,
		oracle: {
			kind: "specification",
			name: "Desc's arm check: a row predicate over the arm's own fields (N-SUMS2, GZ0244 on Blueprint and analytics)"
		},
		box: "Blueprint's QtiValue pair and analytics' CohortMember month",
		kept: [],
		kills: [
			{
				file: "packages/oracle/src/import/expr.ts",
				original: `			return leaves.value.kind === "arm" && readsArmField(leaves.value.tag, e)`,
				replacement: `			return leaves.value.kind === "arm" && readsArmField(leaves.value.tag, e) && false`,
				why: "An arm's check reads its whole value, which the checker refuses (GZ0244, a refinement's value)."
			}
		]
	}
)

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
/** A derived relation whose head is a digest of its relation's text, by v1's `sha256` or `framedSha256`. */
export const aDigestHeadIsSha256 = property.exhaust(
	finite((source) =>
		source.draw(int(0, 1)) === 0 ? ("sha256" as const) : ("framedSha256" as const)
	),
	{
		needs: {},
		situations: [],
		check: () => (fn) =>
			Effect.sync(() => {
				const field = `{"type":{"kind":"text","patterns":[]},"writing":{"kind":"caller"}}`
				const head = `{"d":{"kind":"compute","fn":"${fn}","args":[{"kind":"var","var":"x"}]}}`
				const dump = `{"roots":["L"],"logins":[],"layers":[{"name":"L","bases":[],"statements":[],"relations":[{"kind":"relation","name":"R","fields":{"a":${field}},"primaryKey":["a"]},{"kind":"derived","name":"D","query":{"stage":{"kind":"rules","arms":[{"vars":[],"matches":[{"source":{"kind":"relation","name":"R"},"bindings":{"a":{"kind":"var","var":"x"}}}],"where":[],"head":${head},"interiors":[],"attach":[]}]}}}]}]}`
				const imported = importDesc(
					defined(Option.getOrUndefined(parseJson(dump)), "the dump is JSON")
				)
				assert.deepEqual(
					Arr.map(imported.gaps, (g) => g.construct),
					[],
					"no gap"
				)
				const headings = Arr.flatMap(imported.input.description.schemas[0].relations, (r) =>
					r.name === "D" && r.definition.kind === "derived" ? [r.definition.heading] : []
				)
				assert.deepEqual(
					headings,
					[[{ name: "d", type: { kind: "sha256" } }]],
					"its head is a sha256"
				)
			}),
		show: (fn) => fn,
		oracle: {
			kind: "specification",
			name: "Desc's computeFns: sha256 and framedSha256 are sha256"
		},
		box: "a head of each digest function",
		kept: [],
		kills: [
			{
				file: "packages/oracle/src/import/desc.ts",
				original: '\t\t\t\tcase "sumDigest":\n\t\t\t\t\treturn { kind: "sha256" }',
				replacement:
					'\t\t\t\tcase "sumDigest":\n\t\t\t\t\treturn { kind: "bytea", bytes: { kind: "unbounded" }, content: { kind: "opaque" } }',
				why: "A digest head is typed as bytes, so LiveFacet and LiveOwner's digests key nothing their readers compare as sha256."
			}
		]
	}
)

/**
 * A v1 change set of two strata is two v2 strata in v1's order, and a delta source is the atom source `added` wherever
 * it is read: its second stratum's rule (the rows the first added), or its read-back (the rows the whole call added).
 */
export const aDeltaSourceIsTheAddedSource = property.exhaust(
	finite(
		(source) => (["delta", "relation", "readBack"] as const)[source.draw(int(0, 2))] ?? "delta"
	),
	{
		needs: {},
		situations: [],
		check: () => (read) =>
			Effect.sync(() => {
				const field = `{"type":{"kind":"pg","type":"int8"},"writing":{"kind":"caller"}}`
				const second =
					read === "relation"
						? `{"kind":"relation","name":"R"}`
						: `{"kind":"delta","side":"added","relation":"R"}`
				const rule = `{"vars":[],"matches":[{"source":${second},"bindings":{"a":{"kind":"var","var":"x"}}}],"where":[],"head":{"a":{"kind":"var","var":"x"}},"interiors":[],"attach":[]}`
				const program =
					read === "readBack"
						? `{"kind":"changeSet","changeSet":{"strata":[{"members":[{"op":"insert","relation":"R","member":{"kind":"array","slot":"s"}}]}],"reads":[{"name":"added","query":{"stage":{"kind":"rules","arms":[${rule}]}}}],"bindings":[],"boundRows":{}}}`
						: `{"kind":"changeSet","changeSet":{"strata":[{"members":[{"op":"insert","relation":"R","member":{"kind":"array","slot":"s"}}]},{"members":[{"op":"insert","relation":"S","member":{"kind":"query","query":{"stage":{"kind":"rules","arms":[${rule}]}}}}]}],"reads":[],"bindings":[],"boundRows":{}}}`
				const dump = `{"roots":["L"],"layers":[{"name":"L","bases":[],"statements":[],"relations":[{"kind":"relation","name":"R","fields":{"a":${field}},"primaryKey":["a"]},{"kind":"relation","name":"S","fields":{"a":${field}},"primaryKey":["a"]}]}],"logins":[{"name":"app","login":{"name":"app","roles":[{"name":"user","relations":[{"kind":"whole","name":"R"},{"kind":"whole","name":"S"}],"insert":["R","S"],"write":[],"contexts":[],"scope":[]}],"connections":{"kind":"sessions","count":4},"sla":{"millis":500}},"workloads":[{"over":"user","desc":{"schema":"L","programs":{"p":${program}}}}]}]}`
				const imported = importDesc(
					defined(Option.getOrUndefined(parseJson(dump)), "the dump is JSON")
				)
				assert.deepEqual(
					Arr.map(imported.gaps, (g) => g.construct),
					[],
					"no gap"
				)
				const program0 = defined(
					imported.input.description.schemas[0].updatePrograms[0],
					"the program is imported"
				)
				const readBackSources = Arr.flatMap(program0.reads, (r) =>
					r.body.kind === "rules"
						? Arr.flatMap(r.body.arms, (arm) => Arr.map(arm.atoms, (a) => a.source))
						: []
				)
				if (read === "readBack") {
					assert.deepEqual(
						readBackSources,
						[{ kind: "added", relation: "R" }],
						"the read-back reads the rows the call added"
					)
					return
				}
				assert.deepEqual(
					Arr.map(program0.strata, (stratum) => [
						Arr.map(stratum.changes, (c) => c.target),
						Arr.flatMap(stratum.changes, (c) =>
							Arr.flatMap(c.branches, (b) =>
								b.tuples.kind === "expr" && b.tuples.body.kind === "rules"
									? Arr.flatMap(b.tuples.body.arms, (arm) => Arr.map(arm.atoms, (a) => a.source))
									: []
							)
						)
					]),
					[
						[[{ kind: "relation", name: "R" }], []],
						[
							[{ kind: "relation", name: "S" }],
							[
								read === "delta"
									? { kind: "added", relation: "R" }
									: { kind: "relation", name: "R" }
							]
						]
					],
					"two strata, the second's rule reading the rows the first added"
				)
			}),
		show: (read) => read,
		oracle: {
			kind: "specification",
			name: "Desc v25 strata and the added source (N-SURFACE): a delta read in stratum k reads the rows strata before k added"
		},
		box: "a second stratum reading the first's added rows, reading the relation itself, and a read-back of the call's added rows",
		kept: [],
		kills: [
			{
				file: "packages/oracle/src/import/desc.ts",
				original: 'source: { source: { kind: "added", relation }, heading: relation }',
				replacement: 'source: { source: { kind: "relation", name: relation }, heading: relation }',
				why: "A delta reads its whole relation instead of the rows the strata before added."
			}
		]
	}
)

/** v1's set-returning builtin sources, each with the Desc source it imports as (none: a named gap). */
const builtinCases = [
	{
		name: "rest",
		v1: `{"kind":"split","split":{"kind":"rest"},"args":{"text":{"kind":"var","var":"x"},"prefix":{"kind":"var","var":"x"}}}`,
		binds: "rest",
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
		desc: { kind: "rest", text: { kind: "attribute", atom: 0, attribute: "a" }, prefix: { kind: "attribute", atom: 0, attribute: "a" } }
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
		desc: {
			kind: "rest",
			text: { kind: "attribute", atom: 0, attribute: "a" },
			prefix: { kind: "attribute", atom: 0, attribute: "a" }
		}
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	},
	{
		name: "pieces",
		v1: `{"kind":"split","split":{"kind":"pieces","separator":","},"args":{"text":{"kind":"var","var":"x"}}}`,
		binds: "piece",
		desc: { kind: "split", text: { kind: "attribute", atom: 0, attribute: "a" }, separator: "," }
	},
	{
		name: "splitLast",
		v1: `{"kind":"split","split":{"kind":"splitLast","separator":"/"},"args":{"text":{"kind":"var","var":"x"}}}`,
		binds: "after",
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
		desc: { kind: "splitLast", text: { kind: "attribute", atom: 0, attribute: "a" }, separator: "/" }
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
		desc: {
			kind: "splitLast",
			text: { kind: "attribute", atom: 0, attribute: "a" },
			separator: "/"
		}
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	},
	{
		name: "tokens",
		v1: `{"kind":"split","split":{"kind":"tokens"},"args":{"text":{"kind":"var","var":"x"}}}`,
		binds: "token",
		desc: { kind: "tokens", text: { kind: "attribute", atom: 0, attribute: "a" } }
	},
	{
		name: "series",
		v1: `{"kind":"series","low":{"kind":"var","var":"x"},"high":{"kind":"var","var":"x"}}`,
		binds: "at",
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
		desc: { kind: "series", low: { kind: "attribute", atom: 0, attribute: "a" }, high: { kind: "attribute", atom: 0, attribute: "a" } }
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
		desc: {
			kind: "series",
			low: { kind: "attribute", atom: 0, attribute: "a" },
			high: { kind: "attribute", atom: 0, attribute: "a" }
		}
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	},
	{
		name: "srcset",
		v1: `{"kind":"split","split":{"kind":"srcset"},"args":{"text":{"kind":"var","var":"x"}}}`,
		binds: "url",
		desc: "a srcset split source"
	},
	{
		name: "wide separator",
		v1: `{"kind":"split","split":{"kind":"pieces","separator":"::"},"args":{"text":{"kind":"var","var":"x"}}}`,
		binds: "piece",
		desc: "a pieces split at a separator of other than one character"
	}
] as const

export const aSetReturningBuiltinIsDescsBuiltinSource = property.exhaust(
	finite((source) => builtinCases[source.draw(int(0, builtinCases.length - 1))] ?? builtinCases[0]),
	{
		needs: {},
		situations: [],
		check: () => (c) =>
			Effect.sync(() => {
				const field = `{"type":{"kind":"pg","type":"int8"},"writing":{"kind":"caller"}}`
				const rule = `{"vars":[],"matches":[{"source":{"kind":"relation","name":"R"},"bindings":{"a":{"kind":"var","var":"x"}}},{"source":${c.v1},"bindings":{"${c.binds}":{"kind":"var","var":"y"}}}],"where":[],"head":{"a":{"kind":"var","var":"x"}},"interiors":[],"attach":[]}`
				const program = `{"kind":"changeSet","changeSet":{"strata":[{"members":[{"op":"insert","relation":"R","member":{"kind":"array","slot":"s"}}]}],"reads":[{"name":"pieces","query":{"stage":{"kind":"rules","arms":[${rule}]}}}],"bindings":[],"boundRows":{}}}`
				const dump = `{"roots":["L"],"layers":[{"name":"L","bases":[],"statements":[],"relations":[{"kind":"relation","name":"R","fields":{"a":${field}},"primaryKey":["a"]}]}],"logins":[{"name":"app","login":{"name":"app","roles":[{"name":"user","relations":[{"kind":"whole","name":"R"}],"insert":["R"],"write":[],"contexts":[],"scope":[]}],"connections":{"kind":"sessions","count":4},"sla":{"millis":500}},"workloads":[{"over":"user","desc":{"schema":"L","programs":{"p":${program}}}}]}]}`
				const imported = importDesc(
					defined(Option.getOrUndefined(parseJson(dump)), "the dump is JSON")
				)
				const gaps = Arr.map(imported.gaps, (g) => g.construct)
				if (typeof c.desc === "string") {
					assert.deepEqual(gaps, [c.desc], "a builtin Desc holds no form of is a named gap")
					return
				}
				assert.deepEqual(gaps, [], "no gap")
				const program0 = defined(
					imported.input.description.schemas[0].updatePrograms[0],
					"the program is imported"
				)
				const atoms = Arr.flatMap(program0.reads, (r) =>
					r.body.kind === "rules" ? Arr.flatMap(r.body.arms, (arm) => arm.atoms) : []
				)
				assert.deepEqual(
					Arr.map(atoms, (a) => a.source),
					[{ kind: "relation", name: "R" }, c.desc],
					"the builtin is the rule's second atom, its arguments terms over the first"
				)
			}),
		show: (c) => c.name,
		oracle: {
			kind: "specification",
			name: "Desc v15 SourceBuiltin (N-AGG-SET): v1's rest, pieces, splitLast, tokens and series are its rest, split, splitLast, tokens and series"
		},
		box: "each of v1's builtins Desc carries, one it does not (srcset), and a separator Desc cannot hold",
		kept: [],
		kills: [
			{
				file: "packages/oracle/src/import/desc.ts",
				original: 'return separated("split")',
				replacement: 'return separated("splitLast")',
				why: "A split at every separator imports as a split at the last."
			},
			{
				file: "packages/oracle/src/import/desc.ts",
				original: "return scalars.length === 1 &&",
				replacement: "return scalars.length >= 1 &&",
				why: "A separator of two characters is carried, which Desc refuses at its reader."
			},
			{
				file: "packages/oracle/src/import/desc.ts",
				original: 'low: exprOf(g, leaves, at(source, "low"))',
				replacement: 'low: exprOf(g, leaves, at(at(source, "args"), "low"))',
				why: "A series' ends are read where v1 holds a split's arguments, not on the source itself."
			}
		]
	}
)

/** v1's gate over the login's context alone: AdminRole's role, a claim object's attribute, the literal "admin". */
const adminGate = `{"source":{"kind":"query","query":{"stage":{"kind":"rules","arms":[{"vars":[],"matches":[{"source":{"kind":"context","context":{"name":"AdminRole","fields":{"role":{"kind":"text","patterns":[]}},"source":{"kind":"token","at":{"kind":"claimObject","claim":"staff"}}}},"bindings":{"role":{"kind":"literal","value":"admin"}}}],"where":[],"head":{},"interiors":[],"attach":[]}]}},"bind":{}},"bindings":{}}`

/** A rule gated by adminGate that projects the parameter `key` as R's `a`. */
const gatedRule = `{"vars":[],"matches":[${adminGate}],"where":[],"head":{"a":{"kind":"param","name":"key","type":{"kind":"pg","type":"int8"}}},"interiors":[],"attach":[]}`

/** A derived relation's rule gated by adminGate that reads R whole. */
const gatedDerivedRule = `{"vars":[],"matches":[${adminGate},{"source":{"kind":"relation","name":"R"},"bindings":{"a":{"kind":"var","var":"x"}}}],"where":[],"head":{"a":{"kind":"var","var":"x"}},"interiors":[],"attach":[]}`

/** A rule that reads R whole, ungated. */
const plainRule = `{"vars":[],"matches":[{"source":{"kind":"relation","name":"R"},"bindings":{"a":{"kind":"var","var":"x"}}}],"where":[],"head":{"a":{"kind":"var","var":"x"}},"interiors":[],"attach":[]}`

/** A dump of R and one login whose role, holding AdminRole, runs `program` as p. */
const gatedDump = (program: string): string => {
	const field = `{"type":{"kind":"pg","type":"int8"},"writing":{"kind":"caller"}}`
	return `{"roots":["L"],"layers":[{"name":"L","bases":[],"statements":[],"relations":[{"kind":"relation","name":"R","fields":{"a":${field}},"primaryKey":["a"]}]}],"logins":[{"name":"app","login":{"name":"app","roles":[{"name":"user","relations":[{"kind":"whole","name":"R"}],"insert":["R"],"write":[],"contexts":[{"name":"AdminRole","fields":{"role":{"kind":"text","patterns":[]}},"source":{"kind":"token","at":{"kind":"claimObject","claim":"staff"}}}],"scope":[]}],"connections":{"kind":"sessions","count":4},"sla":{"millis":500}},"workloads":[{"over":"user","desc":{"schema":"L","programs":{"p":${program}}}}]}]}`
}

/**
 * A v1 gate over the login's context alone is a gate of the program whose rule it gates, the claim equal to the
 * literal its context binds, never a selection: an update program's (a change's), a query's, and the enclosing
 * query's where an inline query bound to the reader's parameters states it (a gated atom gates the call), and a derived
 * relation's, which every reader inherits. Its context,
 * a token's claim object, is the claims of that claim the principal holds.
 */
export const aClaimGateIsItsProgramsGate = property.exhaust(
	finite(
		(source) => (["write", "read", "inline", "derived"] as const)[source.draw(int(0, 3))] ?? "write"
	),
	{
		needs: {},
		situations: [],
		check: () => (kind) =>
			Effect.sync(() => {
				const inlineRule = `{"vars":[],"matches":[{"source":{"kind":"query","query":{"stage":{"kind":"rules","arms":[${gatedRule}]}},"bind":{"key":{"kind":"param","name":"key","type":{"kind":"pg","type":"int8"}}}},"bindings":{"a":{"kind":"var","var":"y"}}}],"where":[],"head":{"a":{"kind":"var","var":"y"}},"interiors":[],"attach":[]}`
				const program =
					kind === "write"
						? `{"kind":"changeSet","changeSet":{"strata":[{"members":[{"op":"insert","relation":"R","member":{"kind":"query","query":{"stage":{"kind":"rules","arms":[${gatedRule}]}}}}]}],"reads":[],"bindings":[],"boundRows":{}}}`
						: `{"kind":"query","query":{"stage":{"kind":"rules","arms":[${kind === "read" ? gatedRule : inlineRule}]}}}`
				const dump =
					kind === "derived"
						? Str.replace(
								`"relations":[`,
								`"relations":[{"kind":"derived","name":"D","query":{"stage":{"kind":"rules","arms":[${gatedDerivedRule}]}}},`
							)(
								gatedDump(
									`{"kind":"query","query":{"stage":{"kind":"rules","arms":[${plainRule}]}}}`
								)
							)
						: gatedDump(program)
				const imported = importDesc(
					defined(Option.getOrUndefined(parseJson(dump)), "the dump is JSON")
				)
				const layer = imported.input.description.schemas[0]
				assert.deepEqual(
					Arr.map(layer.claims, (c) => [c.name, c.source]),
					[["AdminRole", { kind: "token", at: { kind: "claim", claim: "staff" } }]],
					"the claim object is the claims of its claim"
				)
				assert.deepEqual(
					Arr.map(imported.gaps, (g) => g.construct),
					[],
					"no gap"
				)
				const gated: ReadonlyArray<Expr> = [
					{
						kind: "compare",
						op: "eq",
						left: { kind: "claim", claims: "AdminRole", attribute: "role" },
						right: { kind: "literal", value: { kind: "text", text: "admin" } }
					}
				]
				const programGates: ReadonlyArray<ReadonlyArray<Expr>> =
					kind === "write"
						? Arr.map(layer.updatePrograms, (u) => u.gates)
						: kind === "derived"
							? Arr.flatMap(layer.relations, (r) =>
									r.name === "D" && r.definition.kind === "derived" ? [r.definition.gates] : []
								)
							: Arr.map(
									Arr.filter(layer.queries, (q) => q.name === "p"),
									(q) => q.gates
								)
				assert.deepEqual(programGates, [gated], "the gate is the program's")
			}),
		show: (kind) => kind,
		oracle: {
			kind: "specification",
			name: "N-GATES' gate mapping: a program's gates over claims, an inline query's hoisted to its reader"
		},
		box: "a gated write, a gated read, a read of a gated inline query, and a gated derived relation",
		kept: [],
		kills: [
			{
				file: "packages/oracle/src/import/desc.ts",
				original: "\t\t\t\t\t\tgates.push(conjunct)",
				replacement: "\t\t\t\t\t\tequalities.push(conjunct)",
				why: "A gate over claims is a selection of its change, so a refused caller writes nothing where v1 and v2 refuse the call (NotPermitted), and the engine refuses its claim leaves."
			}
		]
	}
)

/** A relation parameter `clauses` of one int8 attribute, as v1 states it where a rule reads it. */
const clausesParam = `{"kind":"param","name":"clauses","heading":{"a":{"kind":"pg","type":"int8"}}}`

/**
 * A v1 query bound to the reader's own relation parameter (`.bind({ clauses: p.clauses })`) is a query source whose
 * `rows` binds the callee's parameter to the reader's, never a gap; one bound to a scalar term stays in `bind`.
 */
export const aQueryBoundToRowsBindsTheReadersParameter = property.exhaust(
	finite((source) => (["same", "renamed", "passed"] as const)[source.draw(int(0, 2))] ?? "same"),
	{
		needs: {},
		situations: [],
		check: () => (naming) =>
			Effect.sync(() => {
				const callee = naming === "same" ? "clauses" : "filters"
				const own =
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
					naming === "passed" ? "" : `,{"source":${clausesParam},"bindings":{"a":{"kind":"var","var":"y"}}}`
=======
					naming === "passed"
						? ""
						: `,{"source":${clausesParam},"bindings":{"a":{"kind":"var","var":"y"}}}`
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
					naming === "passed"
						? ""
						: `,{"source":${clausesParam},"bindings":{"a":{"kind":"var","var":"y"}}}`
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
					naming === "passed"
						? ""
						: `,{"source":${clausesParam},"bindings":{"a":{"kind":"var","var":"y"}}}`
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
				const innerParam = Str.replace('"name":"clauses"', `"name":"${callee}"`)(clausesParam)
				const inner = `{"stage":{"kind":"rules","arms":[{"vars":[],"matches":[{"source":${innerParam},"bindings":{"a":{"kind":"var","var":"x"}}}],"where":[],"head":{"a":{"kind":"var","var":"x"}},"interiors":[],"attach":[]}]}}`
				const program = `{"kind":"query","query":{"stage":{"kind":"rules","arms":[{"vars":[],"matches":[{"source":{"kind":"query","query":${inner},"bind":{"${callee}":{"kind":"relationParam","name":"clauses"}}},"bindings":{"a":{"kind":"var","var":"y"}}}${own}],"where":[],"head":{"a":{"kind":"var","var":"y"}},"interiors":[],"attach":[]}]}}}`
				const field = `{"type":{"kind":"pg","type":"int8"},"writing":{"kind":"caller"}}`
				const dump = `{"roots":["L"],"layers":[{"name":"L","bases":[],"statements":[],"relations":[{"kind":"relation","name":"R","fields":{"a":${field}},"primaryKey":["a"]}]}],"logins":[{"name":"app","login":{"name":"app","roles":[{"name":"user","relations":[{"kind":"whole","name":"R"}],"insert":[],"write":[],"contexts":[],"scope":[]}],"connections":{"kind":"sessions","count":4},"sla":{"millis":500}},"workloads":[{"over":"user","desc":{"schema":"L","programs":{"p":${program}}}}]}]}`
				const imported = importDesc(
					defined(Option.getOrUndefined(parseJson(dump)), "the dump is JSON")
				)
				assert.deepEqual(
					Arr.map(imported.gaps, (g) => g.construct),
					[],
					"no gap"
				)
				const reader = defined(
					Option.getOrUndefined(
						Arr.findFirst(imported.input.description.schemas[0].queries, (q) => q.name === "p")
					),
					"the reader p is imported"
				)
				const atoms =
					reader.body.kind === "rules" ? Arr.flatMap(reader.body.arms, (arm) => arm.atoms) : []
				assert.deepEqual(
					Arr.flatMap(atoms, (atom) => (atom.source.kind === "query" ? atom.source.rows : [])),
					[
						{
							name: callee,
							value: {
								kind: "rules",
								arms: [
									{
										atoms: [{ source: { kind: "relationParam", name: "clauses" }, bindings: [] }],
										selection: [],
										projection: [
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
											{ name: "a", head: { kind: "term", value: { kind: "attribute", atom: 0, attribute: "a" } } }
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
											{
												name: "a",
												head: {
													kind: "term",
													value: { kind: "attribute", atom: 0, attribute: "a" }
												}
											}
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
										]
									}
								]
							}
						}
					],
					"the callee's relation parameter is bound to the reader's"
				)
			}),
		show: (naming) => naming,
		oracle: {
			kind: "specification",
			name: "packages/schema/src/desc.ts Source query rows: each callee relation param bound to one of the reader's"
		},
		box: "a query bound to the reader's relation parameter under its own name and under another, and by a reader that only passes it on",
		kept: [],
		kills: [
			{
				file: "packages/oracle/src/import/logins.ts",
				original: "isObject(heading)\n\t\t\t\t\t\t? jsonObject(",
				replacement: "false\n\t\t\t\t\t\t? jsonObject(",
				why: "A reader that only passes its relation parameter on to a query it reads declares no such parameter, so the rows it binds read a parameter of no known heading (QTI's filter readers, 1,184 gaps)."
			},
			{
				file: "packages/oracle/src/import/expr.ts",
				original: 'atoms: [{ source: { kind: "relationParam", name: param }, bindings: [] }],',
				replacement: 'atoms: [{ source: { kind: "relationParam", name: name }, bindings: [] }],',
				why: "A query bound to the reader's relation parameter under another name reads a relation parameter the reader does not declare, the callee's own name for it, so QTI's filter drivers read no rows the caller passes."
			}
		]
	}
)

/**
 * A v1 rows value (`{kind: "rows", query, bind}`, QTI's filterFacet matchAll) bound in a test of the reader's rule is
 * the bound query's rules inline, each of its relation parameters read as the reader's it is bound to; one whose query
 * binds a scalar is a named gap.
 */
export const aRowsValueIsItsQuerysRulesOverTheReadersParameters = property.exhaust(
	finite((source) => (source.draw(int(0, 1)) === 0 ? ("relations" as const) : ("scalar" as const))),
	{
		needs: {},
		situations: [],
		check: () => (binding) =>
			Effect.sync(() => {
				const rowsParam = Str.replace('"name":"clauses"', '"name":"rows"')(clausesParam)
				const rowsQuery = `{"stage":{"kind":"rules","arms":[{"vars":[],"matches":[{"source":${rowsParam},"bindings":{"a":{"kind":"var","var":"r"}}}],"where":[],"head":{"a":{"kind":"var","var":"r"}},"interiors":[],"attach":[]}]}}`
				const filtersParam = Str.replace('"name":"clauses"', '"name":"filters"')(clausesParam)
				const inner = `{"stage":{"kind":"rules","arms":[{"vars":[],"matches":[{"source":${filtersParam},"bindings":{"a":{"kind":"var","var":"x"}}}],"where":[],"head":{"a":{"kind":"var","var":"x"}},"interiors":[],"attach":[]}]}}`
				const rowsBind =
					binding === "relations"
						? `{"rows":{"kind":"relationParam","name":"clauses"}}`
						: `{"rows":{"kind":"relationParam","name":"clauses"},"k":{"kind":"var","var":"y"}}`
				const test = `{"kind":"exists","source":{"kind":"query","query":${inner},"bind":{"filters":{"kind":"rows","query":${rowsQuery},"bind":${rowsBind}}}},"bindings":{"a":{"kind":"var","var":"y"}}}`
				const program = `{"kind":"query","query":{"stage":{"kind":"rules","arms":[{"vars":[],"matches":[{"source":${clausesParam},"bindings":{"a":{"kind":"var","var":"y"}}}],"where":[${test}],"head":{"a":{"kind":"var","var":"y"}},"interiors":[],"attach":[]}]}}}`
				const field = `{"type":{"kind":"pg","type":"int8"},"writing":{"kind":"caller"}}`
				const dump = `{"roots":["L"],"layers":[{"name":"L","bases":[],"statements":[],"relations":[{"kind":"relation","name":"R","fields":{"a":${field}},"primaryKey":["a"]}]}],"logins":[{"name":"app","login":{"name":"app","roles":[{"name":"user","relations":[{"kind":"whole","name":"R"}],"insert":[],"write":[],"contexts":[],"scope":[]}],"connections":{"kind":"sessions","count":4},"sla":{"millis":500}},"workloads":[{"over":"user","desc":{"schema":"L","programs":{"p":${program}}}}]}]}`
				const imported = importDesc(
					defined(Option.getOrUndefined(parseJson(dump)), "the dump is JSON")
				)
				const gaps = Arr.map(imported.gaps, (g) => g.construct)
				if (binding === "scalar") {
					assert.deepEqual(
						gaps,
						["rows whose query binds a scalar parameter (filters.k)"],
						"rows binding a scalar is a named gap"
					)
					return
				}
				assert.deepEqual(gaps, [], "no gap")
				const reader = defined(
					Option.getOrUndefined(
						Arr.findFirst(imported.input.description.schemas[0].queries, (q) => q.name === "p")
					),
					"the reader p is imported"
				)
				const tests =
					reader.body.kind === "rules" ? Arr.flatMap(reader.body.arms, (arm) => arm.selection) : []
				assert.deepEqual(
					Arr.flatMap(tests, (t) =>
						t.kind === "semijoin" && t.source.kind === "query" ? t.source.rows : []
					),
					[
						{
							name: "filters",
							value: {
								kind: "rules",
								arms: [
									{
										atoms: [{ source: { kind: "relationParam", name: "clauses" }, bindings: [] }],
										selection: [],
										projection: [
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
											{ name: "a", head: { kind: "term", value: { kind: "attribute", atom: 0, attribute: "a" } } }
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
											{
												name: "a",
												head: {
													kind: "term",
													value: { kind: "attribute", atom: 0, attribute: "a" }
												}
											}
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
										]
									}
								]
							}
						}
					],
					"the test's callee reads the rows query's rules over the reader's clauses"
				)
			}),
		show: (binding) => binding,
		oracle: {
			kind: "specification",
			name: "Desc v27 RowsArgument (N-AGG-READS): a stated value is the bound query's rules, a let the engine builds once per call"
		},
		box: "a rows value bound in a test over the reader's relation parameter, and one binding a scalar",
		kept: [],
		kills: [
			{
				file: "packages/oracle/src/import/expr.ts",
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
				original: "key === \"name\" && renamed !== undefined ? [key, renamed]",
				replacement: "key === \"name\" && renamed === undefined ? [key, renamed]",
=======
				original: "? [key, renamed]",
				replacement: '? [key, textAt(node, "name")]',
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
				original: "? [key, renamed]",
				replacement: '? [key, textAt(node, "name")]',
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
				original: "? [key, renamed]",
				replacement: '? [key, textAt(node, "name")]',
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
				why: "The rows query reads its own parameter, which no reader declares, not the reader's it is bound to."
			}
		]
	}
)

/**
 * A v1 partial key (a key side under a selection, QTI's ChoiceRename) is a derived relation reading its relation under
 * the selection and projecting the key's attributes, its key declared, and no constraint; a key of no selection stays
 * a key constraint.
 */
export const aPartialKeyIsADeclaredKeyOverItsFilteredRelation = property.exhaust(
	finite((source) => (source.draw(int(0, 1)) === 0 ? ("partial" as const) : ("whole" as const))),
	{
		needs: {},
		situations: [],
		check: () => (key) =>
			Effect.sync(() => {
				const field = `{"type":{"kind":"pg","type":"int8"},"writing":{"kind":"caller"}}`
				const conjuncts =
					key === "partial"
						? `[{"kind":"compare","op":"eq","left":{"kind":"field","field":"f"},"right":{"kind":"field","field":"a"}}]`
						: "[]"
				const statement = `{"kind":"key","side":{"relation":"R","terms":[{"kind":"field","field":"a"}],"selection":{"conjuncts":${conjuncts}}}}`
				const dump = `{"roots":["L"],"layers":[{"name":"L","bases":[],"statements":[${statement}],"relations":[{"kind":"relation","name":"R","fields":{"a":${field},"f":${field}},"primaryKey":["a","f"]}]}],"logins":[]}`
				const imported = importDesc(
					defined(Option.getOrUndefined(parseJson(dump)), "the dump is JSON")
				)
				assert.deepEqual(
					Arr.map(imported.gaps, (g) => g.construct),
					[],
					"no gap"
				)
				const schema = imported.input.description.schemas[0]
				const derived = Arr.filter(schema.relations, (r) => r.definition.kind === "derived")
				const keys = Arr.filter(schema.constraints, (c) => c.rule.kind === "key")
				if (key === "whole") {
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
					assert.deepEqual([derived.length, keys.length], [0, 1], "a key constraint, no derived relation")
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
					assert.deepEqual(
						[derived.length, keys.length],
						[0, 1],
						"a key constraint, no derived relation"
					)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
					return
				}
				assert.deepEqual(keys, [], "no key constraint")
				assert.deepEqual(
					Arr.map(derived, (r) => r.definition),
					[
						{
							kind: "derived",
							key: { kind: "declared", attributes: ["a"] },
							heading: [
								{ name: "a", type: { kind: "int8" } },
								{ name: "f", type: { kind: "int8" } }
							],
							body: {
								kind: "rules",
								arms: [
									{
										atoms: [{ source: { kind: "relation", name: "R" }, bindings: [] }],
										selection: [
											{
												kind: "compare",
												op: "eq",
												left: { kind: "attribute", atom: 0, attribute: "f" },
												right: { kind: "attribute", atom: 0, attribute: "a" }
											}
										],
										projection: [
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
											{ name: "a", head: { kind: "term", value: { kind: "attribute", atom: 0, attribute: "a" } } },
											{ name: "f", head: { kind: "term", value: { kind: "attribute", atom: 0, attribute: "f" } } }
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
											{
												name: "a",
												head: {
													kind: "term",
													value: { kind: "attribute", atom: 0, attribute: "a" }
												}
											},
											{
												name: "f",
												head: {
													kind: "term",
													value: { kind: "attribute", atom: 0, attribute: "f" }
												}
											}
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
										]
									}
								]
							},
							gates: []
						}
					],
					"R under the selection, projecting the key and R's own key, the partial key declared"
				)
			}),
		show: (key) => key,
		oracle: {
			kind: "specification",
			name: "N-DERIVED2 3fc7291d: a derived relation's declared key is proved of its body or checked at commit by a keyed probe (KeyedByProbe)"
		},
		box: "a key under a selection and a key of none",
		kept: [],
		kills: [
			{
				file: "packages/oracle/src/import/desc.ts",
				original: 'vars.set(id, { kind: "attribute", atom: 0, attribute })',
				replacement: 'vars.set(id, { kind: "field", attribute })',
				why: "A partial key's selection reads its relation's fields, which a rule over the relation has no row for; the filter reads atom 0."
			},
			{
				file: "packages/oracle/src/import/desc.ts",
				original: "Arr.dedupe([...attributes, ...baseKey])",
				replacement: "Arr.dedupe([...attributes])",
				why: "Projecting the partial key alone makes it the whole heading, so the set head merges the duplicates the key must refuse (N-DERIVED2: KeyedByHeading, nothing enforced)."
			}
		]
	}
)

/**
 * Two equal v1 inline queries bound to parameters (v1 built afresh by each call of the function that makes it, QTI's
 * filter readers) are lifted once: both readers read the one lifted query.
 */
export const anEqualInlineQueryIsLiftedOnce = property.exhaust(
	finite((source) => (source.draw(int(0, 1)) === 0 ? ("equal" as const) : ("different" as const))),
	{
		needs: {},
		situations: [],
		check: () => (pair) =>
			Effect.sync(() => {
				const field = `{"type":{"kind":"pg","type":"int8"},"writing":{"kind":"caller"}}`
				const inner = (bound: string) =>
					`{"stage":{"kind":"rules","arms":[{"vars":[],"matches":[{"source":${Str.replace('"name":"clauses"', `"name":"${bound}"`)(clausesParam)},"bindings":{"a":{"kind":"var","var":"x"}}}],"where":[],"head":{"a":{"kind":"var","var":"x"}},"interiors":[],"attach":[]}]}}`
				const reader = (bound: string) =>
					`{"kind":"query","query":{"stage":{"kind":"rules","arms":[{"vars":[],"matches":[{"source":{"kind":"query","query":${inner(bound)},"bind":{"${bound}":{"kind":"relationParam","name":"clauses"}}},"bindings":{"a":{"kind":"var","var":"y"}}},{"source":${clausesParam},"bindings":{"a":{"kind":"var","var":"y"}}}],"where":[],"head":{"a":{"kind":"var","var":"y"}},"interiors":[],"attach":[]}]}}}`
				const second = pair === "equal" ? "filters" : "others"
				const programs = `{"p":${reader("filters")},"q":${reader(second)}}`
				const dump = `{"roots":["L"],"layers":[{"name":"L","bases":[],"statements":[],"relations":[{"kind":"relation","name":"R","fields":{"a":${field}},"primaryKey":["a"]}]}],"logins":[{"name":"app","login":{"name":"app","roles":[{"name":"user","relations":[{"kind":"whole","name":"R"}],"insert":[],"write":[],"contexts":[],"scope":[]}],"connections":{"kind":"sessions","count":4},"sla":{"millis":500}},"workloads":[{"over":"user","desc":{"schema":"L","programs":${programs}}}]}]}`
				const imported = importDesc(
					defined(Option.getOrUndefined(parseJson(dump)), "the dump is JSON")
				)
				assert.deepEqual(
					Arr.map(imported.gaps, (g) => g.construct),
					[],
					"no gap"
				)
				const queries = imported.input.description.schemas[0].queries
				const readsOf = (name: string): ReadonlyArray<string> =>
					Arr.flatMap(queries, (query: Query) =>
						query.name === name && query.body.kind === "rules"
							? Arr.flatMap(query.body.arms, (arm) =>
									Arr.flatMap(arm.atoms, (a) => (a.source.kind === "query" ? [a.source.name] : []))
								)
							: []
					)
				const [p] = readsOf("p")
				const [q] = readsOf("q")
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
				assert.equal(queries.length, pair === "equal" ? 3 : 4, "the readers and each distinct lifted query")
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
				assert.equal(
					queries.length,
					pair === "equal" ? 3 : 4,
					"the readers and each distinct lifted query"
				)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
				assert.equal(p === q, pair === "equal", "equal inline queries are one lifted query")
			}),
		show: (pair) => pair,
		oracle: {
			kind: "specification",
			name: "one lifted query per distinct v1 inline query (QTI timeback: 3,972 queries to 197, its engine run from minutes)"
		},
		box: "two readers of equal inline queries, and of two different ones",
		kept: [],
		kills: [
			{
				file: "packages/oracle/src/import/desc.ts",
				original: "\t\tif (Result.isSuccess(outcome)) {",
				replacement: "\t\tif (false) {",
				why: "Each reader lifts its own copy of an equal inline query, so QTI's filter readers import 3,972 queries for 197."
			}
		]
	}
)

/**
 * A v1 `pg int8` parameter compared with an attribute of one refinement over int8 (QTI's LiveEntry.createdAt, a
 * DocumentTime, against `from`) is typed as that refinement, which Next keeps its own type; one compared with
 * attributes of two refinements is a gap naming both, never a cast.
 */
export const aParameterMetByOneRefinementIsTypedByIt = property.exhaust(
	finite((source) => (source.draw(int(0, 1)) === 0 ? ("one" as const) : ("two" as const))),
	{
		needs: {},
		situations: [],
		check: () => (refinements) =>
			Effect.sync(() => {
				const domain = (name: string) =>
					`{"kind":"domain","name":"${name}","base":{"kind":"pg","type":"int8"},"facts":[],"predicate":{"kind":"compare","op":"ge","left":{"kind":"value"},"right":{"kind":"literal","value":0}}}`
				const field = (type: string) => `{"type":${type},"writing":{"kind":"caller"}}`
				const second = refinements === "one" ? domain("Time") : domain("Count")
				const from = `{"kind":"param","name":"from","type":{"kind":"pg","type":"int8"}}`
				const rule = `{"vars":[],"matches":[{"source":{"kind":"relation","name":"R"},"bindings":{"at":{"kind":"var","var":"t"},"n":{"kind":"var","var":"c"}}}],"where":[{"kind":"compare","op":"ge","left":{"kind":"var","var":"t"},"right":${from}},{"kind":"compare","op":"ge","left":{"kind":"var","var":"c"},"right":${from}}],"head":{"at":{"kind":"var","var":"t"}},"interiors":[],"attach":[]}`
				const program = `{"kind":"query","query":{"stage":{"kind":"rules","arms":[${rule}]}}}`
				const dump = `{"roots":["L"],"layers":[{"name":"L","bases":[],"statements":[],"relations":[{"kind":"relation","name":"R","fields":{"at":${field(domain("Time"))},"n":${field(second)}},"primaryKey":["at","n"]}]}],"logins":[{"name":"app","login":{"name":"app","roles":[{"name":"user","relations":[{"kind":"whole","name":"R"}],"insert":[],"write":[],"contexts":[],"scope":[]}],"connections":{"kind":"sessions","count":4},"sla":{"millis":500}},"workloads":[{"over":"user","desc":{"schema":"L","programs":{"p":${program}}}}]}]}`
				const imported = importDesc(
					defined(Option.getOrUndefined(parseJson(dump)), "the dump is JSON")
				)
				const gaps = Arr.filter(
					Arr.map(imported.gaps, (g) => g.construct),
					(c) => Str.startsWith("a parameter")(c)
				)
				if (refinements === "two") {
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
					assert.deepEqual(gaps, ["a parameter from met by two refinements (Count, Time)"], "two refinements are a gap")
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
					assert.deepEqual(
						gaps,
						["a parameter from met by two refinements (Count, Time)"],
						"two refinements are a gap"
					)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
					return
				}
				assert.deepEqual(gaps, [], "no gap")
				const reader = defined(
					Option.getOrUndefined(
						Arr.findFirst(imported.input.description.schemas[0].queries, (q) => q.name === "p")
					),
					"the reader p is imported"
				)
				assert.deepEqual(
					Arr.map(reader.params, (x) => [x.name, x.type]),
					[["from", { kind: "scalar", type: { kind: "refinement", name: "Time" } }]],
					"from is a Time"
				)
			}),
		show: (refinements) => refinements,
		oracle: {
			kind: "specification",
			name: "Next keeps a refinement its own type (the lead's ruling on TimebackLists' 68 comparisons of two types)"
		},
		box: "a parameter compared with attributes of one refinement, and of two",
		kept: [],
		kills: [
			{
				file: "packages/oracle/src/import/desc.ts",
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
				original: "? { ...p, type: { kind: \"scalar\", type: { kind: \"refinement\", name: only } } }",
=======
				original: '? { ...p, type: { kind: "scalar", type: { kind: "refinement", name: only } } }',
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
				original: '? { ...p, type: { kind: "scalar", type: { kind: "refinement", name: only } } }',
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
				original: '? { ...p, type: { kind: "scalar", type: { kind: "refinement", name: only } } }',
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
				replacement: "? p",
				why: "The parameter keeps v1's int8, so every comparison with the refinement is a comparison of two types (GZ0090)."
			}
		]
	}
)

/**
 * Every v1 login role is carried: one whose principal is left out (a role's scope, which the import cannot carry) names
 * that principal in a gap of the role, never drops it unnamed; a role whose principals are kept is carried whole.
 */
export const everyLoginRoleIsCarriedOrNamed = property.exhaust(
	finite((source) => (source.draw(int(0, 1)) === 0 ? ("kept" as const) : ("left" as const))),
	{
		needs: {},
		situations: [],
		check: () => (principal) =>
			Effect.sync(() => {
				const field = `{"type":{"kind":"pg","type":"int8"},"writing":{"kind":"caller"}}`
				const scope = principal === "kept" ? "[]" : `[{"kind":"rows"}]`
				const dump = `{"roots":["L"],"layers":[{"name":"L","bases":[],"statements":[],"relations":[{"kind":"relation","name":"R","fields":{"a":${field}},"primaryKey":["a"]},{"kind":"relation","name":"S","fields":{"a":${field}},"primaryKey":["a"]}]}],"logins":[{"name":"app","login":{"name":"app","roles":[{"name":"user","relations":[{"kind":"whole","name":"R"}],"insert":[],"write":[],"contexts":[],"scope":${scope}},{"name":"other","relations":[{"kind":"whole","name":"S"}],"insert":[],"write":[],"contexts":[],"scope":[]}],"connections":{"kind":"sessions","count":4},"sla":{"millis":500}},"workloads":[]}]}`
				const imported = importDesc(
					defined(Option.getOrUndefined(parseJson(dump)), "the dump is JSON")
				)
				const roles = Arr.flatMap(imported.input.description.schemas, (sch) => sch.loginRoles)
				const roleGaps = Arr.filter(imported.gaps, (g) => g.declaration === "login role app")
				if (principal === "kept") {
					assert.deepEqual(roleGaps, [], "no gap of the role")
					assert.deepEqual(
						Arr.map(roles, (l) => [l.name, new Set(l.principals)]),
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
						[["app", new Set(["app_other", "app_user"])]],
=======
						[["app", new Set(["other", "user"])]],
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
						[["app", new Set(["other", "user"])]],
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
						[["app", new Set(["other", "user"])]],
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
						"the role is carried with both principals"
					)
					return
				}
				assert.deepEqual(
					Arr.map(roleGaps, (g) => g.construct),
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
					["a principal left out (app_user)"],
=======
					["a principal left out (user)"],
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
					["a principal left out (user)"],
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
					["a principal left out (user)"],
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
					"the left-out principal is named in a gap of its role"
				)
				assert.deepEqual(
					Arr.map(roles, (l) => [l.name, l.principals]),
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
					[["app", ["app_other"]]],
=======
					[["app", ["other"]]],
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
					[["app", ["other"]]],
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
					[["app", ["other"]]],
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
					"the role is carried with its kept principal"
				)
			}),
		show: (principal) => principal,
		oracle: { kind: "specification", name: "R4-SELF: the importer drops no v1 login role unnamed" },
		box: "a login of two roles, both kept, and one whose principal is left out",
		kept: [],
		kills: [
			{
				file: "packages/oracle/src/import/desc.ts",
				original: "a principal left out (",
				replacement: "a principal kept (",
				why: "A login role loses a principal, or vanishes, with a gap naming no left-out principal."
			}
		]
	}
)

/** v1's caller pattern flags (MatchFlags, `u` always) and the v2 flags each imports as: `u` dropped, `i` and `s` kept. */
const callFlags = { u: [], su: ["s"], iu: ["i"], isu: ["i", "s"] } as const
type CallFlags = keyof typeof callFlags

/**
 * A v1 caller pattern is v2's pattern type under its flags, `u` dropped (a pattern reads code points always): a scalar
 * pattern parameter (Text.patternParam) and a relation parameter's pattern column (Text.patternColumn), each matched
 * by Text.matches, import with no gap.
 */
export const aCallerPatternIsThePatternTypeUnderItsFlags = property.exhaust(
	finite((source) => source.draw(element(["u", "su", "iu", "isu"] as const))),
	{
		needs: {},
		situations: [],
		check: () => (flags: CallFlags) =>
			Effect.sync(() => {
				const like = `{"kind":"param","name":"like","type":{"kind":"patternParam","flags":"${flags}"}}`
				const clauses = `{"kind":"param","name":"clauses","heading":{"p":{"kind":"callPattern","flags":"${flags}"}}}`
				const matches = (pattern: string) =>
					`{"kind":"compute","fn":"matches","args":[{"kind":"var","var":"x"},${pattern}]}`
				const program = `{"kind":"query","query":{"stage":{"kind":"rules","arms":[{"vars":[],"matches":[{"source":{"kind":"relation","name":"R"},"bindings":{"a":{"kind":"var","var":"x"}}},{"source":${clauses},"bindings":{"p":{"kind":"var","var":"q"}}}],"where":[${matches(`{"kind":"var","var":"q"}`)},${matches(like)}],"head":{"a":{"kind":"var","var":"x"}},"interiors":[],"attach":[]}]}}}`
				const field = `{"type":{"kind":"text","patterns":[]},"writing":{"kind":"caller"}}`
				const dump = `{"roots":["L"],"layers":[{"name":"L","bases":[],"statements":[],"relations":[{"kind":"relation","name":"R","fields":{"a":${field}},"primaryKey":["a"]}]}],"logins":[{"name":"app","login":{"name":"app","roles":[{"name":"user","relations":[{"kind":"whole","name":"R"}],"insert":[],"write":[],"contexts":[],"scope":[]}],"connections":{"kind":"sessions","count":4},"sla":{"millis":500}},"workloads":[{"over":"user","desc":{"schema":"L","programs":{"p":${program}}}}]}]}`
				const imported = importDesc(
					defined(Option.getOrUndefined(parseJson(dump)), "the dump is JSON")
				)
				assert.deepEqual(
					Arr.map(imported.gaps, (g) => g.construct),
					[],
					"no gap"
				)
				const reader = defined(
					Option.getOrUndefined(
						Arr.findFirst(imported.input.description.schemas[0].queries, (q) => q.name === "p")
					),
					"the reader p is imported"
				)
				const pattern: Type = { kind: "pattern", flags: callFlags[flags] }
				const typesOf = (p: Param): ReadonlyArray<Type> =>
					p.type.kind === "scalar"
						? [p.type.type]
						: Arr.map(p.type.heading, (attribute) => attribute.type)
				assert.deepEqual(
					Arr.map(reader.params, (p) => [p.name, typesOf(p)]),
					[
						["clauses", [pattern]],
						["like", [pattern]]
					],
					"each a pattern under the flags v1 states, u dropped"
				)
			}),
		show: (flags) => flags,
		oracle: {
			kind: "specification",
			name: "packages/schema/src/desc.ts Type pattern and MatchFlag: v1's u dropped, i and s kept"
		},
		box: "a pattern parameter and a pattern column under each of v1's call flags",
		kept: [],
		kills: [
			{
				file: "packages/oracle/src/import/expr.ts",
				original: 'return Arr.filter(["i", "s"] as const, (f) => Arr.contains(stated, f))',
				replacement: 'return Arr.filter(["s"] as const, (f) => Arr.contains(stated, f))',
				why: "A case-insensitive caller pattern imports case-sensitive: QTI's caseless filters match less."
			},
			{
				file: "packages/oracle/src/import/expr.ts",
				original: '\t\tcase "callPattern":\n',
				replacement: "",
				why: "A relation parameter's pattern column is a gap: 1,988 of QTI's filter reads are not imported."
			}
		]
	}
)

/** A change set's caller-row members, each its operation, relation and authored binding name, in strata. */
const callerRows = {
	once: [[["insert", "R", "s"]]],
	twice: [
		[
			["insert", "R", "s"],
			["insert", "R", "t"]
		]
	],
	twoRelations: [
		[
			["insert", "R", "s"],
			["insert", "S", "t"]
		]
	],
	twoStrata: [[["insert", "R", "s"]], [["insert", "R", "t"]]],
	oneBindingTwice: [
		[
			["insert", "R", "s"],
			["insert", "R", "s"]
		]
	]
} as const

/** What each change set's import is: a program of these parameters, each read by its change, or one named gap. */
type CallerRowsImport =
	| { readonly kind: "named"; readonly params: ReadonlyArray<string> }
	| { readonly kind: "refused"; readonly gap: string }

const callerRowsNamed: { readonly [K in keyof typeof callerRows]: CallerRowsImport } = {
	once: { kind: "named", params: ["R"] },
	twice: { kind: "named", params: ["s", "t"] },
	twoRelations: { kind: "named", params: ["R", "S"] },
	twoStrata: { kind: "named", params: ["s", "t"] },
	oneBindingTwice: {
		kind: "refused",
		gap: "the caller's rows of R named s, a name the program already holds"
	}
}

/**
 * A change set's caller rows are named by the relation they are authored for; where one change set writes one
 * relation's caller rows twice (in any strata), each by its member's authored binding name. No positional name, and a
 * name the program already holds is a named gap, never renamed.
 */
export const callerRowsAreNamedByTheirRelation = property.exhaust(
	finite((source) => Record.keys(callerRows)[source.draw(int(0, 4))] ?? "once"),
	{
		needs: {},
		situations: [],
		check: () => (shape: keyof typeof callerRows) =>
			Effect.sync(() => {
				const field = `{"type":{"kind":"pg","type":"int8"},"writing":{"kind":"caller"}}`
				const relation = (name: string) =>
					`{"kind":"relation","name":"${name}","fields":{"a":${field}},"primaryKey":["a"]}`
				const strata = Arr.join(
					Arr.map(
						callerRows[shape],
						(members) =>
							`{"members":[${Arr.join(
								Arr.map(
									members,
									([op, r, slot]) =>
										`{"op":"${op}","relation":"${r}","member":{"kind":"array","slot":"${slot}"}}`
								),
								","
							)}]}`
					),
					","
				)
				const program = `{"kind":"changeSet","changeSet":{"strata":[${strata}],"reads":[],"bindings":[],"boundRows":{}}}`
				const dump = `{"roots":["L"],"layers":[{"name":"L","bases":[],"statements":[],"relations":[${relation("R")},${relation("S")}]}],"logins":[{"name":"app","login":{"name":"app","roles":[{"name":"user","relations":[{"kind":"whole","name":"R"},{"kind":"whole","name":"S"}],"insert":["R","S"],"write":[],"contexts":[],"scope":[]}],"connections":{"kind":"sessions","count":4},"sla":{"millis":500}},"workloads":[{"over":"user","desc":{"schema":"L","programs":{"p":${program}}}}]}]}`
				const imported = importDesc(
					defined(Option.getOrUndefined(parseJson(dump)), "the dump is JSON")
				)
				const expected = callerRowsNamed[shape]
				if (expected.kind === "refused") {
					assert.deepEqual(
						Arr.map(imported.gaps, (g) => g.construct),
						[expected.gap],
						"a name the program already holds is the change set's one named gap"
					)
					assert.deepEqual(
						imported.input.description.schemas[0].updatePrograms,
						[],
						"and is left out"
					)
					return
				}
				assert.deepEqual(
					Arr.map(imported.gaps, (g) => g.construct),
					[],
					"no gap"
				)
				const program1 = defined(
					imported.input.description.schemas[0].updatePrograms[0],
					"the change set is an update program"
				)
				assert.deepEqual(
					Arr.map(program1.params, (p) => p.name),
					[...expected.params],
					"the caller's rows are named by their relation, or by their bindings where it is written twice"
				)
				assert.deepEqual(
					Arr.fromIterable(
						Arr.map(
							Arr.flatMap(program1.strata, (s) => s.changes),
							(c) => (c.branches[0].tuples.kind === "param" ? c.branches[0].tuples.name : "")
						)
					),
					[...expected.params],
					"each change reads the parameter of its caller's rows"
				)
			}),
		oracle: {
			kind: "specification",
			name: "Codex's F1: public loader inputs named by their authored relation"
		},
		box: "change sets writing caller rows once, twice, of two relations, in two strata, under one binding twice",
		kept: [],
		kills: [
			{
				file: "packages/oracle/src/import/logins.ts",
				original:
					'\t\t\t\t\t\t\t\t\t\tconst slot = repeated.has(relation) ? textAt(source, "slot") : relation',
				replacement: '\t\t\t\t\t\t\t\t\t\tconst slot = textAt(source, "slot")',
				why: "The caller's rows are named by an internal binding, not the relation the caller authored them for."
			},
			{
				file: "packages/oracle/src/import/logins.ts",
				original:
					'\t\t\t\t\t\t\t\t\t\tconst slot = repeated.has(relation) ? textAt(source, "slot") : relation',
				replacement:
					'\t\t\t\t\t\t\t\t\t\tconst slot = members.length > 1 ? textAt(source, "slot") : relation',
				why: "A change set writing two relations once each names their rows by bindings, not by their relations."
			},
			{
				file: "packages/oracle/src/import/logins.ts",
				original: "\t\t\t\t\t\t\t\t\t\tif (paramNames.has(slot)) {",
				replacement: "\t\t\t\t\t\t\t\t\t\tif (false) {",
				why: "Two members bound to one name become two parameters of one name."
			}
		]
	}
)

/** Importing a byte string may neither introduce a text restriction nor lose one. */
export const byteRefinementsPreserveTheirBoundsAndContent = property.exhaust(
	finite((source) => ({
		kind: source.draw(int(0, 2)),
		bytes: source.draw(int(0, 2))
	})),
	{
		needs: {},
		situations: [],
		check:
			() =>
			({ kind, bytes }) =>
				Effect.sync(() => {
					const tag = kind === 0 ? "within" : kind === 1 ? "utf8" : "unknown"
					const key = `{"type":{"kind":"pg","type":"int8"},"writing":{"kind":"caller"}}`
					const field = `{"type":{"kind":"refinedBytea","refinement":{"kind":"${tag}","octets":${String(bytes)}}},"writing":{"kind":"caller"}}`
					const dump = `{"roots":["L"],"logins":[],"layers":[{"name":"L","bases":[],"statements":[],"relations":[{"kind":"relation","name":"R","fields":{"k":${key},"data":${field}},"primaryKey":["k"]}]}]}`
					const imported = importDesc(
						defined(Option.getOrUndefined(parseJson(dump)), "the dump is JSON")
					)
					const relations = imported.input.description.schemas[0].relations
					if (kind === 2 || bytes === 0) {
						assert.ok(imported.gaps.length > 0, "the refinement is a named gap")
						assert.equal(relations.length, 0)
						return
					}
					assert.equal(imported.gaps.length, 0)
					const r = defined(relations[0], "the base relation is imported")
					assert.ok(r.definition.kind === "base", "the relation is a base relation")
					const data = Arr.findFirst(r.definition.attributes, (a) => a.name === "data")
					assert.deepEqual(Option.getOrUndefined(data)?.type, {
						kind: "bytea",
						bytes: { kind: "atMost", bytes },
						content: { kind: kind === 0 ? "opaque" : "utf8" }
					})
				}),
		oracle: { kind: "specification", name: "the byte bound and the admitted encoding" },
		box: "both refinements and an unknown one, from a zero bound through two bytes",
		kept: [],
		kills: [
			{
				file: "packages/oracle/src/import/expr.ts",
				original: '\t\t\t\tcontent: kind === "utf8" ? { kind: "utf8" } : { kind: "opaque" }',
				replacement: '\t\t\t\tcontent: { kind: "opaque" }',
				why: "A UTF-8 byte string is imported as opaque bytes, so invalid UTF-8 is admitted where v1 refuses it."
			}
		]
	}
)

/** A v1 numeric whose parts are special: NaN, Infinity or -Infinity, each a literal of numeric's own text. */
const specials = ["nan", "infinity", "-infinity"] as const

/**
 * A v1 numeric literal that is NaN or infinite is a numeric typed by its text (never an integer, which no reader
 * admits), and a v1 computed numeric of d integer and s fraction digits is numeric(d + s, s), every value it bounds held
 * unrounded; past PostgreSQL's 1000 digits it is numeric of no typmod, its bound not restated, an approximation.
 */
export const aSpecialNumericIsNumericAndABoundIsItsTypmod = property.exhaust(
	finite((source) => ({
		special: specials[source.draw(int(0, 2))] ?? "nan",
		digits: source.draw(int(0, 2)) === 0 ? 1001 : source.draw(int(1, 40)),
		scale: source.draw(int(0, 6))
	})),
	{
		needs: {},
		situations: [],
		check: () => (drawn) =>
			Effect.sync(() => {
				const text =
					drawn.special === "nan" ? "NaN" : drawn.special === "infinity" ? "Infinity" : "-Infinity"
				const caller = `{"type":{"kind":"pg","type":"int8"},"writing":{"kind":"caller"}}`
				const domain = `{"kind":"domain","name":"D","base":{"kind":"numeric","precision":14,"scale":3},"facts":[],"predicate":{"kind":"compare","op":"ne","left":{"kind":"base","arg":{"kind":"value"}},"right":{"kind":"literal","value":{"parts":{"kind":"${drawn.special}"},"text":"${text}"}}}}`
				const bound = `{"kind":"computedNumeric","bound":{"digits":${String(drawn.digits)},"scale":${String(drawn.scale)}}}`
				const dump = `{"roots":["L"],"logins":[],"layers":[{"name":"L","bases":[],"statements":[],"relations":[{"kind":"relation","name":"R","fields":{"k":${caller},"d":{"type":${domain},"writing":{"kind":"caller"}},"n":{"type":${bound},"writing":{"kind":"caller"}}},"primaryKey":["k"]}]}]}`
				const imported = importDesc(
					defined(Option.getOrUndefined(parseJson(dump)), "the dump is JSON")
				)
				const encoded = encodeInput(imported.input)
				const written = encoded.kind === "text" ? encoded.text : ""
				assert.ok(
					Str.includes(
						`{"kind":"typed","text":"${text}","type":{"kind":"numeric","precision":{"kind":"any"}}}`
					)(written),
					"the special literal is a numeric typed by its text"
				)
				assert.ok(!Str.includes(`"integer":"${text}"`)(written), "no integer spells it")
				const fits = drawn.digits + drawn.scale <= 1000
				assert.deepEqual(
					Arr.map(imported.gaps, (gap) => gap.construct),
					[],
					"no gap"
				)
				assert.equal(
					Arr.some(imported.approximations, (a) =>
						Str.startsWith("a computedNumeric bound past numeric's 1000 digits")(a.construct)
					),
					!fits,
					"a bound past numeric's 1000 digits, and only it, is approximated"
				)
				assert.ok(
					fits || Str.includes(`"n","type":{"kind":"numeric","precision":{"kind":"any"}}`)(written),
					"a bound past 1000 digits is numeric of no typmod"
				)
				if (fits) {
					assert.ok(
						Str.includes(
							`{"kind":"numeric","precision":{"kind":"fixed","precision":${String(drawn.digits + drawn.scale)},"scale":${String(drawn.scale)}}}`
						)(written),
						"the bound is numeric(d + s, s)"
					)
				}
			}),
		show: (drawn) => `${drawn.special} ${String(drawn.digits)},${String(drawn.scale)}`,
		oracle: {
			kind: "specification",
			name: "N-NUMERIC's ruling: a special numeric is typed numeric text; a computed bound is numeric(d + s, s)"
		},
		box: "each special literal, bounds within and past numeric's precision",
		kept: [],
		kills: [
			{
				file: "packages/oracle/src/import/expr.ts",
				original:
					'\t\t\tif (special === "nan" || special === "infinity" || special === "-infinity") {',
				replacement: '\t\t\tif (special === "retired") {',
				why: "A NaN or infinite numeric bound is written as an integer, which the engine refuses as an unreadable request (GZ0001), so every installation holding one (analytics' finite guards) compiles nothing."
			},
			{
				file: "packages/oracle/src/import/expr.ts",
				original: '\t\t\tconst precision = Number(numberText(at(bound, "digits"))) + scale',
				replacement: '\t\t\tconst precision = Number(numberText(at(bound, "digits")))',
				why: "A computed numeric's column is narrower than its bound by its scale, so a value at the bound overflows (22003) where v1 holds it."
			}
		]
	}
)

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
/** A v1 attribute written by its caller or drawn is one its caller writes; a drawn one is one noted approximation. */
export const aDrawnPositionIsWrittenByItsCaller = property.exhaust(
	finite((source) => (source.draw(int(0, 1)) === 0 ? ("caller" as const) : ("drawn" as const))),
	{
		needs: {},
		situations: [],
		check: () => (writing) =>
			Effect.sync(() => {
				const field = `{"type":{"kind":"pg","type":"int8"},"writing":{"kind":"${writing}"}}`
				const caller = `{"type":{"kind":"pg","type":"int8"},"writing":{"kind":"caller"}}`
				const dump = `{"roots":["L"],"logins":[],"layers":[{"name":"L","bases":[],"statements":[],"relations":[{"kind":"relation","name":"R","fields":{"k":${caller},"n":${field}},"primaryKey":["k"]}]}]}`
				const imported = importDesc(
					defined(Option.getOrUndefined(parseJson(dump)), "the dump is JSON")
				)
				assert.deepEqual(
					Arr.map(imported.gaps, (g) => g.construct),
					[],
					"no gap"
				)
				const r = defined(
					Option.getOrUndefined(
						Arr.findFirst(imported.input.description.schemas[0].relations, (x) => x.name === "R")
					),
					"R is imported"
				)
				const n =
					r.definition.kind === "base"
						? Arr.findFirst(r.definition.attributes, (a) => a.name === "n")
						: Option.none()
				assert.equal(Option.getOrUndefined(n)?.writing.kind, "caller", "n is its caller's")
				assert.equal(
					imported.approximations.length,
					writing === "drawn" ? 1 : 0,
					"a drawn position is one approximation"
				)
			}),
		show: (writing) => writing,
		oracle: {
			kind: "specification",
			name: "the v2 description's writings, a drawn position held by its family's constraint"
		},
		box: "both writings of one attribute",
		kept: [],
		kills: [
			{
				file: "packages/oracle/src/import/desc.ts",
				original: '\t\tcase "drawn":',
				replacement: '\t\tcase "drawn-retired":',
				why: "A drawn position is a gap, so every relation holding one (metis's Standard, StandardChild, Outline) and every constraint reading it is left out of the import."
			}
		]
	}
)

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
/** A login's program: a query, a clocked query reading the clock, or a change set inserting the caller's rows. */
type Program = "query" | "clockedQuery" | "insert"
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
/**
 * A v1 clock stamp (an instant) is Next's stamp, on the clock of the unit its relation's key leads with where one does,
 * else its own: the relation keyed (k, at) under a unit keyed (k), or under none.
 */
export const anInstantIsAStampOnItsUnitsClock = property.exhaust(
	finite((source) => (source.draw(int(0, 1)) === 0 ? ("unit" as const) : ("none" as const))),
	{
		needs: {},
		situations: [],
		check: () => (unit) =>
			Effect.sync(() => {
				const caller = `{"type":{"kind":"pg","type":"int8"},"writing":{"kind":"caller"}}`
				const instant = `{"type":{"kind":"pg","type":"int8"},"writing":{"kind":"instant"}}`
				const statements =
					unit === "unit"
						? `[{"kind":"unit","name":"U","heading":[{"field":"k","type":{"kind":"pg","type":"int8"}}],"sealed":false,"borrows":"bulk"}]`
						: "[]"
				const program = `{"kind":"changeSet","changeSet":{"strata":[{"members":[{"op":"insert","relation":"R","member":{"kind":"array","slot":"s"}}]}],"reads":[],"bindings":[],"boundRows":{}}}`
				const dump = `{"roots":["L"],"logins":[{"name":"app","login":{"name":"app","roles":[{"name":"user","relations":[{"kind":"whole","name":"R"}],"insert":["R"],"write":[],"contexts":[],"scope":[]}],"connections":{"kind":"sessions","count":4},"sla":{"millis":500}},"workloads":[{"over":"user","desc":{"schema":"L","programs":{"p":${program}}}}]}],"layers":[{"name":"L","bases":[],"statements":${statements},"relations":[{"kind":"relation","name":"R","fields":{"k":${caller},"at":${instant}},"primaryKey":["k","at"]}]}]}`
				const imported = importDesc(
					defined(Option.getOrUndefined(parseJson(dump)), "the dump is JSON")
				)
				assert.deepEqual(
					Arr.map(imported.gaps, (g) => g.construct),
					[],
					"no gap"
				)
				const r = defined(
					Option.getOrUndefined(
						Arr.findFirst(imported.input.description.schemas[0].relations, (x) => x.name === "R")
					),
					"R is imported"
				)
				const definition = r.definition
				assert.deepEqual(
					definition.kind === "base"
						? [
								Option.getOrUndefined(Arr.findFirst(definition.attributes, (a) => a.name === "at"))
									?.writing,
								definition.writeMode
							]
						: [],
					[
						{ kind: "stamp" },
						{
							kind: "insertOnly",
							clock: unit === "unit" ? { kind: "group", lockGroup: "U" } : { kind: "own" }
						}
					],
					"at is a stamp, on its unit's clock or its own"
				)
				assert.deepEqual(
					Arr.flatMap(imported.input.description.schemas[0].updatePrograms, (u) =>
						Arr.flatMap(u.params, (param) =>
							param.type.kind === "relation" ? Arr.map(param.type.heading, (h) => h.name) : []
						)
					),
					["k"],
					"the caller's rows of R leave its stamp out, which the insert stamps"
				)
			}),
		show: (unit) => unit,
		oracle: {
			kind: "specification",
			name: "packages/schema/src/desc.ts Writing stamp and Clock, Check.Schema.Stamp's clocks"
		},
		box: "a stamped relation under a unit and under none",
		kept: [],
		kills: [
			{
				file: "packages/oracle/src/import/desc.ts",
				original: '\t\tcase "instant":\n\t\t\treturn { kind: "stamp" }',
				replacement: '\t\tcase "instant":\n\t\t\treturn { kind: "caller" }',
				why: "A v1 clock stamp is written by its caller, so nothing serializes it per key and DocumentChange's reads see stamps its callers made up."
			},
			{
				file: "packages/oracle/src/import/logins.ts",
				original: "\t\t\t\t\t\t\t\t\t\t\t\tengineFilled.has(attribute)",
				replacement: "\t\t\t\t\t\t\t\t\t\t\t\tengineFilled.size < 0",
				why: "A caller's rows of a stamped relation state its stamp, which the engine refuses as no caller's to give (GZ0202), so QTI's loadWrite of DocumentChange does not check."
			},
			{
				file: "packages/oracle/src/import/desc.ts",
				original: '? { kind: "group", lockGroup: unit.value.name }',
				replacement: '? { kind: "own" }',
				why: "A stamped relation under a unit takes its own clock, so its stamps no longer follow the unit's writes in commit order (DocumentChange under TimebackKey)."
			}
		]
	}
)

/**
 * A login's program: a query, a clocked query reading the clock in micros or in millis, a query whose head reads a
 * variable no atom binds (refused), or a change set inserting the caller's rows.
 */
type Program = "query" | "clockedQuery" | "clockedMillisQuery" | "unboundQuery" | "insert"
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

const programDump = (p: Program): string => {
	const rule = (head: string) =>
		`{"vars":[],"matches":[{"source":{"kind":"relation","name":"R"},"bindings":{"a":{"kind":"param","name":"key","type":{"kind":"pg","type":"int8"}}}}],"where":[],"head":${head},"interiors":[],"attach":[]}`
	switch (p) {
		case "query":
			return `{"kind":"answered","query":{"stage":{"kind":"rules","arms":[${rule('{"a":{"kind":"param","name":"key","type":{"kind":"pg","type":"int8"}}}')}]}}}`
		case "clockedQuery":
			return `{"kind":"clocked","clock":{"now":"micros"},"program":{"kind":"answered","query":{"stage":{"kind":"rules","arms":[${rule('{"at":{"kind":"param","name":"now","type":{"kind":"pg","type":"int8"}}}')}]}}}}`
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
		case "clockedMillisQuery":
			return `{"kind":"clocked","clock":{"now":"millis"},"program":{"kind":"answered","query":{"stage":{"kind":"rules","arms":[${rule('{"at":{"kind":"param","name":"now","type":{"kind":"pg","type":"int8"}}}')}]}}}}`
		case "unboundQuery":
			return `{"kind":"answered","query":{"stage":{"kind":"rules","arms":[${rule('{"a":{"kind":"var","var":"x"}}')}]}}}`
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
		case "insert":
			return `{"kind":"changeSet","changeSet":{"strata":[{"members":[{"op":"insert","relation":"R","member":{"kind":"array","slot":"s"}}]}],"reads":[],"bindings":[],"boundRows":{}}}`
	}
}

/** A dump of one layer holding R, and one login whose one role runs the program. */
const loginDump = (p: Program): string => {
	const field = `{"type":{"kind":"pg","type":"int8"},"writing":{"kind":"caller"}}`
	return `{"roots":["L"],"layers":[{"name":"L","bases":[],"statements":[],"relations":[{"kind":"relation","name":"R","fields":{"a":${field}},"primaryKey":["a"]}]}],"logins":[{"name":"app","login":{"name":"app","roles":[{"name":"user","relations":[{"kind":"whole","name":"R"}],"insert":["R"],"write":[],"contexts":[],"scope":[]}],"connections":{"kind":"sessions","count":4},"sla":{"millis":500}},"workloads":[{"over":"user","desc":{"schema":"L","programs":{"p":${programDump(p)}}}}]}]}`
}

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
/** A login's role is a principal serving its programs at their routes, each program carried as its kind. */
export const aLoginsRoleServesItsProgramsAsThePrincipalOfItsRole = property.exhaust(
	finite(
		(source) => (["query", "clockedQuery", "insert"] as const)[source.draw(int(0, 2))] ?? "query"
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
/** A dump of one layer holding R, and one login whose workloads each run a program named p over a role. */
const sharedDump = (workloads: ReadonlyArray<readonly [string, Program]>): string => {
	const field = `{"type":{"kind":"pg","type":"int8"},"writing":{"kind":"caller"}}`
	const role = (name: string) =>
		`{"name":"${name}","relations":[{"kind":"whole","name":"R"}],"insert":["R"],"write":[],"contexts":[],"scope":[]}`
	const workload = ([over, p]: readonly [string, Program]) =>
		`{"over":"${over}","desc":{"schema":"L","programs":{"p":${programDump(p)}}}}`
	return `{"roots":["L"],"layers":[{"name":"L","bases":[],"statements":[],"relations":[{"kind":"relation","name":"R","fields":{"a":${field}},"primaryKey":["a"]}]}],"logins":[{"name":"app","login":{"name":"app","roles":[${role("user")},${role("admin")}],"connections":{"kind":"sessions","count":4},"sla":{"millis":500}},"workloads":[${Arr.join(Arr.map(workloads, workload), ",")}]}]}`
}

/** Each sharing case: its workloads, and what the import is: each principal's programs, the routes, the gaps. */
const sharing = {
	oneRead: {
		workloads: [
			["user", "query"],
			["admin", "query"]
		],
		programs: [
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
			["app_user", ["p"]],
			["app_admin", ["p"]]
=======
			["user", ["p"]],
			["admin", ["p"]]
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
			["user", ["p"]],
			["admin", ["p"]]
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
			["user", ["p"]],
			["admin", ["p"]]
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
		],
		routes: [
			["app", "user", "p"],
			["app", "admin", "p"]
		],
		gaps: []
	},
	oneWrite: {
		workloads: [
			["user", "insert"],
			["admin", "insert"]
		],
		programs: [
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
			["app_user", ["p"]],
			["app_admin", ["p"]]
=======
			["user", ["p"]],
			["admin", ["p"]]
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
			["user", ["p"]],
			["admin", ["p"]]
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
			["user", ["p"]],
			["admin", ["p"]]
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
		],
		routes: [
			["app", "user", "p"],
			["app", "admin", "p"]
		],
		gaps: []
	},
	anotherUnderItsName: {
		workloads: [
			["user", "query"],
			["admin", "insert"]
		],
		programs: [
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
			["app_user", ["p"]],
			["app_admin", []]
=======
			["user", ["p"]],
			["admin", []]
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
			["user", ["p"]],
			["admin", []]
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
			["user", ["p"]],
			["admin", []]
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
		],
		routes: [["app", "user", "p"]],
		gaps: [
			[
				"program p",
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
				"the v1 program p, stated by app_admin's workload as another program than its declaration"
=======
				"the v1 program p, stated by admin's workload as another program than its declaration"
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
				"the v1 program p, stated by admin's workload as another program than its declaration"
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
				"the v1 program p, stated by admin's workload as another program than its declaration"
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
			]
		]
	},
	aRefusedDeclaration: {
		workloads: [
			["user", "unboundQuery"],
			["admin", "unboundQuery"]
		],
		programs: [
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
			["app_user", []],
			["app_admin", []]
=======
			["user", []],
			["admin", []]
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
			["user", []],
			["admin", []]
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
			["user", []],
			["admin", []]
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
		],
		routes: [],
		gaps: [["query p", "a variable no atom binds (x)"]]
	},
	oneRoleTwice: {
		workloads: [
			["user", "query"],
			["user", "query"]
		],
		programs: [
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
			["app_user", ["p"]],
			["app_admin", []]
		],
		routes: [["app", "user", "p"]],
		gaps: [["program p", "the v1 program p, stated twice by app_user's workloads"]]
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
			["user", ["p"]],
			["admin", []]
		],
		routes: [["app", "user", "p"]],
		gaps: [["program p", "the v1 program p, stated twice by user's workloads"]]
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	}
} as const

/**
 * A program is declared once by its v1 name (Codex's F2): every role stating the same program reads or calls its one
 * declaration, each at its own route, and a refused declaration is refused once, for all of them; a role stating
 * another program under a taken name, or one program twice, is that statement's one named gap.
 */
export const aProgramStatedByTwoRolesIsDeclaredOnce = property.exhaust(
	finite((source) => Record.keys(sharing)[source.draw(int(0, 4))] ?? "oneRead"),
	{
		needs: {},
		situations: [],
		check: () => (shape: keyof typeof sharing) =>
			Effect.sync(() => {
				const expected = sharing[shape]
				const imported = importDesc(
					defined(
						Option.getOrUndefined(parseJson(sharedDump(expected.workloads))),
						"the dump is JSON"
					)
				)
				const layer = imported.input.description.schemas[0]
				assert.deepEqual(
					Arr.map(imported.gaps, (g) => [g.declaration, g.construct]),
					Arr.map(expected.gaps, ([d, c]) => [d, c]),
					"the import's gaps"
				)
				assert.deepEqual(
					Arr.map(layer.principals, (p) => [
						p.name,
						Arr.filter([...p.reads, ...p.updates], (r) => r !== "R")
					]),
					Arr.map(expected.programs, ([name, programs]) => [name, [...programs]]),
					"each principal's programs"
				)
				assert.deepEqual(
					[
						...Arr.map(layer.queries, (q) => q.name),
						...Arr.map(layer.updatePrograms, (u) => u.name)
					],
					Arr.filter(["p"], () => shape !== "aRefusedDeclaration"),
					"the program is declared once"
				)
				assert.deepEqual(
					Arr.map(layer.updatePrograms, (u) => u.name),
					Arr.filter(["p"], () => shape === "oneWrite"),
					"a write is declared as one update program"
				)
				assert.deepEqual(
					Arr.flatMap(layer.endpoints, (endpoint) =>
						endpoint.kind === "http" ? endpoint.routes : []
					),
					Arr.map(expected.routes, (segments): Route => ({
						method: "POST",
						path: Arr.map(segments, (text): PathSegment => ({ kind: "literal", text })),
						program: "p"
					})),
					"each role serves the program at its own route"
				)
				if (shape === "oneWrite") {
					assert.deepEqual(
						Arr.map(layer.principals, (p) => p.updates),
						[["p"], ["p"]],
						"each role calls the write"
					)
				}
			}),
		oracle: {
			kind: "specification",
			name: "Codex's F2: each program declared once, read or called by every role that states it"
		},
		box: "roles of one login stating one read, one write, another program under its name, a refused program, one program twice",
		kept: [],
		kills: [
			{
				file: "packages/oracle/src/import/logins.ts",
				original: "\t\t\t\t\t} else if (first === stated) {",
				replacement: "\t\t\t\t\t} else if (first !== undefined) {",
				why: "A role stating another program under a taken name is given the declaration's program, one it never stated."
			},
			{
				file: "packages/oracle/src/import/logins.ts",
				original: '\t\t\t\t\t\tprograms.set(key, { kind: "shares", name: programName })',
				replacement: "",
				why: "A second role stating the program is never given it."
			},
			{
				file: "packages/oracle/src/import/logins.ts",
				original: '\t\t\t\t\t\t\t;(as === "read" ? reads : updates).push(name)',
				replacement: "\t\t\t\t\t\t\treads.push(name)",
				why: "A role sharing a write reads it, a program no read declares."
			},
			{
				file: "packages/oracle/src/import/logins.ts",
				original: "\t\t\t\t\tif (stating.has(programName)) {",
				replacement: "\t\t\t\t\tif (false) {",
				why: "A role stating one program twice reads it twice and is given two routes to it."
			}
		]
	}
)

/**
 * A login's role is a principal serving its programs at their routes, each program carried as its kind; a clocked
 * query's clock reads the transaction time since the epoch in its resolution (epochMicros, epochMillis),
 * never a parameter the caller states; a query reading a variable no atom binds is left out with its one named gap.
 */
export const aLoginsRoleServesItsProgramsAsThePrincipalOfItsRole = property.exhaust(
	finite(
		(source) =>
			(["query", "clockedQuery", "clockedMillisQuery", "unboundQuery", "insert"] as const)[
				source.draw(int(0, 4))
			] ?? "query"
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	),
	{
		needs: {},
		situations: [],
		check: () => (p: Program) =>
			Effect.sync(() => {
				const imported = importDesc(
					defined(Option.getOrUndefined(parseJson(loginDump(p))), "the dump is JSON")
				)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
				const layer = imported.input.description.schemas[0]
				const principal = defined(layer.principals[0], "the role is a principal")
				assert.equal(principal.name, "app_user")
=======
				const layer = imported.input.description.schemas[0]
				const principal = defined(layer.principals[0], "the role is a principal")
				assert.equal(principal.name, "user")
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
				const layer = imported.input.description.schemas[0]
				const principal = defined(layer.principals[0], "the role is a principal")
				assert.equal(principal.name, "user")
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
				const layer = imported.input.description.schemas[0]
				const principal = defined(layer.principals[0], "the role is a principal")
				assert.equal(principal.name, "user")
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
				if (p === "unboundQuery") {
					assert.deepEqual(
						Arr.map(imported.gaps, (g) => [g.declaration, g.construct]),
						[["query p", "a variable no atom binds (x)"]],
						"a read of an unbound variable is its one named gap"
					)
					assert.deepEqual(layer.queries, [], "the refused query is left out")
					assert.deepEqual(layer.endpoints, [], "no route serves a left-out program")
					return
				}
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
				assert.deepEqual(
					Arr.map(imported.gaps, (g) => g.construct),
					[],
					"no gap"
				)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
				const layer = imported.input.description.schemas[0]
				const principal = defined(layer.principals[0], "the role is a principal")
				assert.equal(principal.name, "app_user")
				const endpoint = defined(layer.endpoints[0], "the role is given an endpoint")
				const routes: ReadonlyArray<ReadonlyArray<string>> =
					endpoint.kind === "http"
						? Arr.map(endpoint.routes, (r) => [r.method, r.path, r.program])
						: []
				assert.deepEqual(routes, [["POST", "/app/user/p", "app_user_p"]])
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
				const endpoint = defined(layer.endpoints[0], "the role is given an endpoint")
				const routes: ReadonlyArray<ReadonlyArray<string>> =
					endpoint.kind === "http"
						? Arr.map(endpoint.routes, (r) => [
								r.method,
								Arr.join(
									Arr.map(r.path, (s) => (s.kind === "literal" ? `/${s.text}` : `/{${s.name}}`)),
									""
								),
								r.program
							])
						: []
				assert.deepEqual(routes, [["POST", "/app/user/p", "p"]])
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
				assert.deepEqual(layer.loginRoles, [
					{ name: "app", principals: ["app_user"], connections: 4, slaMillis: 500 }
				])
				if (p === "insert") {
					const program = defined(layer.updatePrograms[0], "the change set is an update program")
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
					assert.deepEqual(principal.updates, ["app_user_p"])
					assert.deepEqual(
						Arr.map(program.changes, (c) => [c.op, c.relation, c.tuples.kind]),
						[["insert", "R", "param"]]
					)
				} else {
					const query = defined(layer.queries[0], "the read is a query")
					assert.ok(Arr.contains(principal.reads, "app_user_p"), "the principal reads its query")
=======
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
				assert.deepEqual(layer.loginRoles, [
					{ name: "app", principals: ["user"], connections: 4, slaMillis: 500 }
				])
				if (p === "insert") {
					const program = defined(layer.updatePrograms[0], "the change set is an update program")
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
					assert.deepEqual(principal.updates, ["p"])
					assert.deepEqual(
						Arr.map(
							Arr.flatMap(program.strata, (s) => s.changes),
							(c) => [c.op, c.target, c.branches[0].tuples.kind]
						),
						[["insert", { kind: "relation", name: "R" }, "param"]]
					)
				} else {
					const query = defined(layer.queries[0], "the read is a query")
					assert.ok(Arr.contains(principal.reads, "p"), "the principal reads its query")
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
					assert.deepEqual(
						Arr.map(query.params, (x) => x.name),
						["key"]
					)
					const heads =
						query.body.kind === "rules"
							? Arr.flatMap(query.body.arms[0].projection, (x) =>
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
									x.head.kind === "term" ? [x.head.value.kind] : []
								)
							: []
					assert.deepEqual(heads, [p === "clockedQuery" ? "transactionTime" : "param"])
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
									x.head.kind === "term" ? [x.head.value] : []
								)
							: []
					assert.deepEqual(
						heads,
						p === "query"
							? [{ kind: "param", name: "key" }]
							: [
									{
										kind: "compute",
										fn: p === "clockedQuery" ? "epochMicros" : "epochMillis",
										args: [{ kind: "transactionTime" }]
									}
								],
						"a clocked parameter reads the transaction time since the epoch in its resolution"
					)
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
				}
			}),
		oracle: {
			kind: "specification",
			name: "the v2 description's principals, endpoints and programs, one per v1 role and program"
		},
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
		box: "a query, a clocked query and a change set of one role",
=======
		box: "a query, a clocked query in micros and in millis, a query reading an unbound variable and a change set of one role",
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
		box: "a query, a clocked query in micros and in millis, a query reading an unbound variable and a change set of one role",
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
		box: "a query, a clocked query in micros and in millis, a query reading an unbound variable and a change set of one role",
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
		box: "a query, a clocked query in micros and in millis, a query reading an unbound variable and a change set of one role",
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
		kept: [],
		kills: [
			{
				file: "packages/oracle/src/import/logins.ts",
				original: '\t\t\t\t\t\tmethod: "POST",',
				replacement: '\t\t\t\t\t\tmethod: "GET",',
				why: "A route answers on GET, where v1 answers every program on POST with its body."
			},
			{
				file: "packages/oracle/src/import/expr.ts",
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
				original: '\t\t\tif (leaves.clock.has(textAt(e, "name"))) {',
				replacement: "\t\t\tif (leaves.clock.size < 0) {",
				why: "A clocked parameter stays a parameter, so the caller states the clock the database owns."
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
				original:
					'\t\t\treturn Option.match(Option.fromNullishOr(leaves.clock.get(textAt(e, "name"))), {\n',
				replacement: '\t\t\treturn Option.match(Option.none<"micros" | "millis">(), {\n',
				why: "A clocked parameter is read as a plain parameter, so the caller states the clock the database owns."
			},
			{
				file: "packages/oracle/src/import/expr.ts",
				original: '\tmicros: "epochMicros",\n',
				replacement: '\tmicros: "epochMillis",\n',
				why: "A clock v1 reads in microseconds is read in milliseconds, so two writes of one millisecond order alike."
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
			}
		]
	}
)

/**
 * Facts v1 states carried as Desc states them, never invented: an attribute v1 computes as a natural's predecessor
 * (`cast(base(n) - 1, int8)`), read where its side holds that natural above zero, is Desc's predecessor term; an int8
 * domain of exactly `value >= 0` is a refinement of natural; an ordered family's count, drawn in v1, is accumulated
 * from 0 by its sequence.
 */
export const statedFactsCarryAsDescStatesThem = property.exhaust(
	finite((source) => source.draw(int(0, 2))),
	{
		needs: {},
		situations: [],
		check: () => (fact: number) =>
			Effect.sync(() => {
				const natural = `{"kind":"domain","name":"natural","base":{"kind":"pg","type":"int8"},"facts":["nonnegative"]}`
				const caller = `{"kind":"caller"}`
				const n = `{"type":${natural},"writing":${caller}}`
				const prior = `{"type":{"kind":"pg","type":"int8"},"writing":{"kind":"generated","expr":{"kind":"cast","to":{"kind":"pg","type":"int8"},"arg":{"kind":"compute","fn":"sub","args":[{"kind":"base","arg":{"kind":"field","field":"n"}},{"kind":"literal","value":{"$bigint":"1"}}]}}}}`
				const no = `{"kind":"domain","name":"No","base":{"kind":"pg","type":"int8"},"facts":[],"predicate":{"kind":"compare","op":"ge","left":{"kind":"value"},"right":{"kind":"literal","value":{"$bigint":"0"}}}}`
				const relations = [
					`{"kind":"relation","name":"W","fields":{"n":${n},"prior":${prior},"no":{"type":${no},"writing":${caller}}},"primaryKey":["n"]}`,
					`{"kind":"relation","name":"O","fields":{"o":${n},"count":{"type":${natural},"writing":{"kind":"drawn"}}},"primaryKey":["o"]}`,
					`{"kind":"relation","name":"M","fields":{"o":${n},"at":{"type":${natural},"writing":${caller}}},"primaryKey":["o","at"]}`
				]
				const statements = [
					`{"kind":"contained","left":{"relation":"W","terms":[{"kind":"field","field":"prior"}],"selection":{"conjuncts":[{"kind":"compare","op":"gt","left":{"kind":"field","field":"n"},"right":{"kind":"literal","value":{"$bigint":"0"}}}]}},"right":{"relation":"W","terms":[{"kind":"field","field":"n"}],"selection":{"conjuncts":[]}}}`,
					`{"kind":"family","order":"ordered","member":{"relation":"M","terms":[{"kind":"field","field":"o"},{"kind":"field","field":"at"}],"selection":{"conjuncts":[]}},"slots":{"owner":"O","count":"count"}}`
				]
				const dump = `{"roots":["L"],"layers":[{"name":"L","bases":[],"statements":[${Arr.join(statements, ",")}],"relations":[${Arr.join(relations, ",")}]}],"logins":[]}`
				const imported = importDesc(
					defined(Option.getOrUndefined(parseJson(dump)), "the dump is JSON")
				)
				const layer = defined(imported.input.description.schemas[0], "the layer")
				const attribute = (relation: string, name: string) =>
					Arr.findFirst(
						Arr.flatMap(layer.relations, (r) =>
							r.name === relation && r.definition.kind === "base" ? r.definition.attributes : []
						),
						(a) => a.name === name
					).pipe(Option.getOrUndefined)
				switch (fact) {
					case 0: {
						const inclusion = Arr.findFirst(layer.constraints, (c) => c.rule.kind === "inclusion")
						assert.deepEqual(
							Option.map(inclusion, (c) =>
								c.rule.kind === "inclusion" ? c.rule.from.terms : []
							).pipe(Option.getOrUndefined),
							[{ kind: "pred", attribute: "n" }],
							"the predecessor term"
						)
						return
					}
					case 1:
						assert.deepEqual(
							Arr.map(layer.refinements, (r) => [r.name, r.base, r.check]),
							[["No", { kind: "natural" }, { kind: "none" }]],
							"a refinement of natural, checking nothing more"
						)
						return
					default:
						assert.deepEqual(
							attribute("O", "count")?.writing,
							{ kind: "accumulated", start: { kind: "integer", integer: "0" } },
							"the count accumulated from 0"
						)
				}
			}),
		show: (fact) => ["predecessor", "nonnegative domain", "family count"][fact] ?? "",
		oracle: { kind: "specification", name: "the import carries what v1 states, as Desc states it" },
		box: "a predecessor read above zero, a nonnegative int8 domain, an ordered family's drawn count",
		kept: [],
		kills: [
			{
				file: "packages/oracle/src/import/desc.ts",
				original: '? [{ kind: "pred" as const, attribute: of }]',
				replacement: '? [{ kind: "attribute" as const, attribute: textAt(t, "field") }]',
				why: "A predecessor read as the attribute v1 computes: its int8 pairs with a natural, GZ0402."
			},
			{
				file: "packages/oracle/src/import/expr.ts",
				original: 'base: nonnegative ? { kind: "natural" } : typeOf(g, named, at(desc, "base")),',
				replacement: 'base: typeOf(g, named, at(desc, "base")),',
				why: "A nonnegative int8 domain kept over int8: a dense sequence cannot number by it, GZ0252."
			},
			{
				file: "packages/oracle/src/import/desc.ts",
				original: 'kindOf(s) === "family" && textAt(s, "order") === "ordered"',
				replacement: "false",
				why: "A family's count kept as its caller's: the sequence's slots are not its, GZ0252."
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
			}
		]
	}
)
