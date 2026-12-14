/**
 * The oracle's importer of v1 descriptions (packages/oracle/src/import), which carries a v1 installation's schema
 * layers into a v2 compile input for the construct audit.
 *
 * - Property: over drawn rules of one to three atoms of one relation, whose bindings share drawn variables, each
 *   variable is the attribute of the first atom binding it (atoms in order, an atom's bindings in its record's
 *   order): that binding is dropped, every later atom's equates its attribute to it, a second binding in its own atom
 *   is an equality of the selection, and each projected variable is it.
 *   Oracle: the specification, docs/desc.md 2.5 and 2.6 (an `attribute` leaf names an atom's attribute by its index).
 * - Property: over drawn layer graphs (each layer extending earlier ones, the root extending every other), the
 *   description's schemas come each after all its bases, the root last, and among the layers that may come next the
 *   least name first. Oracle: the specification, docs/desc.md 2.1 `SemanticDesc.schemas`.
 *
 * Features: none.
 */

import { importDesc } from "@bjornpagen/grizzle-oracle/import"
import { parseJson } from "@bjornpagen/grizzle-oracle/json"
import type { Expr, Rule } from "@bjornpagen/grizzle-schema/desc"
import { assert, defined } from "@bjornpagen/testing/assert"
import { array, type Gen, int, shuffled } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Option, Order } from "effect"
import { installationKey } from "#test/support/installation.ts"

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
	const imported = importDesc(installationKey("oracle"), value)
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
		name: "docs/desc.md 2.5 and 2.6, an attribute leaf by its atom's index"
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
				installationKey("oracle"),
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
	oracle: { kind: "specification", name: "docs/desc.md 2.1, SemanticDesc.schemas" },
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
