/**
 * The v1-to-Next codemod (scripts/codemod/rewrite.ts) over small modules written against grizzle v1: each rewrites to
 * the module its fixture states, byte for byte. A fixture without gaps is `<case>.next.ts`, a module of the repository
 * the type checker checks against Next's API (packages/schema), so the rewrite of each mechanical construct is proved
 * to type-check; a fixture with gaps is `<case>.next.txt`, each gap an identifier no module declares, naming its
 * construct and the Next feature it waits on.
 *
 * Features: a read of variables, parameters, atoms, a selection, an antijoin, a nested relation and an order; a
 * layer's relations and statements (keys, inclusions with a predecessor and a selected side, a mutual inclusion, a
 * tuple constraint, an enumeration and its field type, a text pattern); and gaps (a lock group, a mutable relation, an
 * aggregate, an attachment of at most one, a parameter outside a rule, a change set, an unbound query).
 *
 * Oracle: the fixtures, written from the two APIs and checked by the type checker where they hold no gap.
 */

import { assert } from "@bjornpagen/testing/assert"
import { finite, int } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { Effect } from "effect"
import { noProject } from "#scripts/codemod/project.ts"
import { rewrite } from "#scripts/codemod/rewrite.ts"
import { nextSurface } from "#scripts/codemod/surface.ts"
import { fileText, repoRoot } from "#test/support/files.ts"

/** Each case: its v1 module, and the file its rewrite is. */
const cases = [
	{ name: "shop", expected: "shop.next.ts" },
	{ name: "gaps", expected: "gaps.next.txt" }
] as const

const fixture = (file: string): string => `${repoRoot}test/unit/codemod/fixtures/${file}`

/** Each v1 module rewrites to its fixture, and the rewrite of the rewrite changes nothing. */
export const eachV1ModuleRewritesToItsFixture = property.exhaust(
	finite((source) => source.draw(int(0, cases.length - 1))),
	{
		needs: {},
		situations: [],
		check: () => (i) =>
			Effect.gen(function* () {
				const c = cases[i] ?? cases[0]
				const v1 = yield* fileText(fixture(`${c.name}.v1.txt`))
				const expected = yield* fileText(fixture(c.expected))
				const out = rewrite(`${c.name}.ts`, v1, nextSurface, noProject)
				assert.equal(out.code, expected, `${c.name}: the rewrite is not its fixture`)
				assert.equal(
					rewrite(`${c.name}.ts`, out.code, nextSurface, noProject).changed,
					false,
					`${c.name}: the rewrite of the rewrite changes it`
				)
			}),
		oracle: {
			kind: "specification",
			name: "the fixtures, the Next modules each v1 module ports to"
		},
		box: "every fixture",
		kept: [],
		kills: [
			{
				file: "scripts/codemod/rewrite.ts",
				original: `{ match: "atom", where: "select", find: "project" }`,
				replacement: `{ match: "atom", where: "where", find: "project" }`,
				why: "A selection kept under v1's name: Next's rule has no where, so the module no longer type-checks."
			},
			{
				file: "scripts/codemod/rewrite.ts",
				original: "return t === undefined ? [] : [`${G}.${t.direction}(h.${t.attribute})`]",
				replacement: "return t === undefined ? [] : [`${G}.asc(h.${t.attribute})`]",
				why: "An order whose directions are dropped reads a descending order ascending."
			},
			{
				file: "scripts/codemod/rewrite.ts",
				original: `if (delivery === "option") {`,
				replacement: `if (delivery === "never") {`,
				why: "An attachment of at most one rewritten as a nested relation of many: the banned maybe read as a list."
			}
		]
	}
)
