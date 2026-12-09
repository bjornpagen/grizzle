/**
 * An import's key is the canonical text of its terms (check/checker.ts importedKey, ImportTerm): the imported query by
 * its place and each bound value by the parameter it binds, so no name spells another binding inside it. A key spelled
 * by joining `name=p:param` parts with spaces made the import of a query at a = `x b=p:y`, b = `z` and its import at
 * a = `x`, b = `y b=p:z` one key, one node: the second import read the first's rows, at parameters it was never bound
 * to, and the parameters it was bound to were read nowhere.
 *
 * The box, exhausted: a reader of two imports of one query of two parameters, `a` and `b`, the first bound at two of
 * the reader's parameters and the second at two others, the four distinct names drawn from plain ones and ones that
 * hold a space, `=` and `:`. Oracle: the reader at four plain names, whose two imports are two nodes; renaming the
 * reader's parameters changes no node, so every case checks to that reader's nodes.
 *
 * Features: plain names alone; a name holding a separator; two imports whose names spell one another's.
 */

import { assert } from "@bjornpagen/testing/assert"
import { type Reached } from "@bjornpagen/testing/features"
import { element, finite } from "@bjornpagen/testing/gen"
import { type Case, property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, String as Str } from "effect"
import { type Bound, box, nodesAt, plainNodes } from "#test/unit/check/import-keys.fixtures.ts"

type Feature =
	| "plain names alone"
	| "a name holding a separator"
	| "two imports whose names spell one another's"

/** Whether a name holds none of the separators a key's parts were joined with. */
const plain = (name: string): boolean =>
	!Arr.some([" ", "=", ":"], (separator) => Str.includes(separator)(name))

/** Whether the first import's names, joined as a key's parts were, spell the second's. */
const spelled = ([p, q, s, t]: Bound): boolean => `a=p:${p} b=p:${q}` === `a=p:${s} b=p:${t}`

/** Renaming a reader's parameters changes no node: its two imports, of two keys, are two nodes at any names. */
export const anImportsKeyIsItsBindingsWhateverTheirNames = property.exhaust(
	finite((source) => source.draw(element(box))),
	{
		needs: {},
		situations: [
			"plain names alone",
			"a name holding a separator",
			"two imports whose names spell one another's"
		] satisfies ReadonlyArray<Reached<Feature>>,
		check: (_, c: Case<Feature>) => (bound) =>
			Effect.sync(() => {
				c.note(Arr.every(bound, plain) ? "plain names alone" : "a name holding a separator")
				if (spelled(bound)) {
					c.note("two imports whose names spell one another's")
				}
				assert.equal(
					nodesAt(bound),
					plainNodes(),
					`the reader at ${Arr.join(bound, ", ")} checks to the nodes of the reader at plain names`
				)
			}),
		oracle: {
			kind: "universal",
			name: "the reader at four plain names, its two imports two nodes"
		},
		box: "four distinct names of six, plain and holding a space, = and :, binding two imports of one query",
		kept: [],
		kills: [
			{
				file: "packages/engine/src/check/checker.ts",
				original: "\tconst text = canonicalTextOf(term)\n",
				replacement: `\tconst text = [\`q\${term[0][1]}\`, ...term[1].map(([param, t]) => \`\${param}=p:\${t[1]}\`)].join(" ")\n`,
				why: "A key spelled by joining its parts with spaces, as it was: the import at a = `x b=p:y`, b = `z` and the import at a = `x`, b = `y b=p:z` spell one key, one node, the second reading the first's rows."
			}
		]
	}
)
