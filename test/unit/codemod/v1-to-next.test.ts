/**
 * The v1-to-Next codemod (scripts/codemod/rewrite.ts) over small modules written against grizzle v1: each
 * `<case>.v1.txt` in fixtures/ rewrites to its port byte for byte. A port without gaps is `<case>.next.ts`, a module of
 * the repository the type checker checks against Next's API (packages/schema), so the rewrite of each mechanical
 * construct is proved to type-check; a port with gaps is `<case>.next.txt`, each gap an identifier no module
 * declares, naming its construct and the Next feature it waits on. Rewriting a port changes nothing.
 *
 * Features: a read of variables, parameters, atoms, a selection, an antijoin, a nested relation and an order; a
 * layer's relations and statements (keys, inclusions with a predecessor and a selected side, a mutual inclusion, a
 * tuple constraint, an enumeration and its field type, a text pattern, a lock group and a mutable relation under it);
 * a write and a read answered once; a read a factory builds, named where it is called; a parameter a helper builds; a child read an attachment names, with a constant typed by the column it meets; a derived relation over a read, and over a union; a child on a read declared beside; several reads of one snapshot; a load of several relations; a sum type; catalogue terms; a login's principal, exported, with its role's whole read, insert and write as the importer's policies; a layer by its Next name; a level function's query read as a source, bound; an extremum in arithmetic, cast; a closed id of some values, a typed literal of a computed number; and gaps (a mutable relation another module declares,
 * an attachment of at most one).
 *
 * Oracle: the ports, written from the two APIs and checked by the type checker where they hold no gap.
 */

import { regex } from "arkregex"
import { assert } from "@bjornpagen/testing/assert"
import { finite, int } from "@bjornpagen/testing/gen"
import { property } from "@bjornpagen/testing/property"
import { regex } from "arkregex"
import { Array as Arr, Effect, String as Str } from "effect"
import { declaredName, NAME_BYTES, uniqueName } from "#scripts/codemod/physical-names.ts"
import { noProject, projectOf } from "#scripts/codemod/project.ts"
import { rewrite } from "#scripts/codemod/rewrite.ts"
import { nextSurface } from "#scripts/codemod/surface.ts"
import { treesOf } from "#scripts/codemod/syntax.ts"
import { directoryEntries, fileText, repoRoot } from "#test/support/files.ts"

const fixtures = `${repoRoot}test/unit/codemod/fixtures/`

/** The fixtures' layers by their Next names, as layers.ts names metis's. */
/**
 * Every physical name grizzle spells for each law an emitted module declares (physical-names.ts, Name.idr's spell): an
 * inclusion's own name and its target table's UNIQUE, a key's table's UNIQUE, a tuple CHECK's own name.
 */
const physicalNamesOf = (code: string): ReadonlyArray<readonly [string, string]> => [
	...Arr.flatMap(Arr.fromIterable(Str.matchAll(INCLUSION_LAW)(code)), (m) => {
		const [, law = "", target = ""] = m
		return [[law, declaredName(law)] as const, [law, uniqueName(target, law)] as const]
	}),
	...Arr.map(Arr.fromIterable(Str.matchAll(KEY_LAW)(code)), (m) => {
		const [, law = "", table = ""] = m
		return [law, uniqueName(table, law)] as const
	}),
	...Arr.map(Arr.fromIterable(Str.matchAll(CHECK_LAW)(code)), (m) => {
		const [, law = ""] = m
		return [law, declaredName(law)] as const
	})
]
const INCLUSION_LAW = regex(
	'g\\.inclusion\\("(\\w+)", g\\.hidden, g\\.on\\([^,]+, \\([^)]*\\) => \\[[^\\]]*\\]\\), g\\.on\\((?:g\\.select\\()?(\\w+)',
	"gu"
)
const KEY_LAW = regex('g\\.key\\("(\\w+)", g\\.hidden, g\\.on\\((\\w+)', "gu")
const CHECK_LAW = regex('g\\.tupleConstraint\\("(\\w+)"', "gu")

const FIXTURE_LAYERS: ReadonlyMap<string, string> = new Map([
	["Shop", "shop"],
	["Till", "till"],
	["Ledger", "ledger"],
	["Placements", "placements"]
])

/** The cases: each v1 module of fixtures/, by its name. */
const caseNames: ReadonlyArray<string> = await Effect.map(directoryEntries(fixtures), (entries) =>
	Arr.sort(
		Arr.map(Arr.filter(entries, Str.endsWith(".v1.txt")), Str.slice(0, -".v1.txt".length)),
		Str.Order
	)
).pipe(Effect.runPromise)

/** A case's port: the module the type checker checks where it holds one, the text otherwise. */
const portOf = (name: string): Effect.Effect<string> =>
	Effect.flatMap(directoryEntries(fixtures), (entries) =>
		fileText(
			`${fixtures}${name}${Arr.contains(entries, `${name}.next.ts`) ? ".next.ts" : ".next.txt"}`
		)
	)

/** Each v1 module rewrites to its port, and rewriting the port changes nothing. */
export const eachV1ModuleRewritesToItsPort = property.exhaust(
	finite((source) => source.draw(int(0, caseNames.length - 1))),
	{
		needs: {},
		situations: [],
		check: () => (i) =>
			Effect.gen(function* () {
				const name = caseNames[i] ?? ""
				const v1 = yield* fileText(`${fixtures}${name}.v1.txt`)
				const port = yield* portOf(name)
				const [read, reread] = treesOf([
					{ file: `${name}.ts`, text: v1 },
					{ file: `${name}.next.ts`, text: port }
				])
				assert.ok(
					read?.tree !== undefined && reread?.tree !== undefined,
					`${name}: a fixture does not parse`
				)
				const out = rewrite(
					`${name}.ts`,
					v1,
					read.tree,
					nextSurface,
					projectOf([read]),
					FIXTURE_LAYERS,
<<<<<<< 3c833d2785247e2b3fe37ca4f56f7909e06afdae
					new Map(),
=======
>>>>>>> 6a1872c439db40d4d69d49819ff2bd9f8956e998
					new Map()
				)
				assert.equal(out.code, port, `${name}: the rewrite is not its port`)
				for (const [law, physical] of physicalNamesOf(out.code)) {
					assert.ok(
						Buffer.byteLength(physical) <= NAME_BYTES,
						`${name}: law ${law} yields ${physical}, past PostgreSQL's ${String(NAME_BYTES)} bytes`
					)
				}
				assert.equal(
<<<<<<< 3c833d2785247e2b3fe37ca4f56f7909e06afdae
					rewrite(
						`${name}.ts`,
						port,
						reread.tree,
						nextSurface,
						noProject,
						FIXTURE_LAYERS,
						new Map(),
						new Map()
					).changed,
=======
					rewrite(`${name}.ts`, port, reread.tree, nextSurface, noProject, FIXTURE_LAYERS, new Map()).changed,
>>>>>>> 6a1872c439db40d4d69d49819ff2bd9f8956e998
					false,
					`${name}: rewriting the port changes it`
				)
			}),
		oracle: { kind: "specification", name: "the ports, the Next modules each v1 module ports to" },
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
				original: `{ not: "antijoin", exists: "semijoin" }`,
				replacement: `{ not: "semijoin", exists: "semijoin" }`,
				why: "A negation read as an existence: the rule keeps the tuples it should drop."
			},
			{
				file: "scripts/codemod/rewrite.ts",
				original: `if (delivery === "option") {`,
				replacement: `if (delivery === "never") {`,
				why: "An attachment of at most one rewritten as a nested relation of many: the banned maybe read as a list."
			},
			{
				file: "scripts/codemod/rewrite.ts",
				original:
					"\t\t\tconst policies = readable.length + updates.length === 0 ? [] : policiesOf(role, layer)",
				replacement: "\t\t\tconst policies = readable.length + updates.length === 0 ? [] : []",
				why: "A login ported without its role's grants: on Next an unnamed (principal, relation, operation) is no access, so every program it serves is refused."
			},
			{
				file: "scripts/codemod/rewrite.ts",
				original: "\t\tif (name !== undefined && next !== undefined) {",
				replacement: "\t\tif (name !== undefined && next === undefined) {",
				why: "A layer kept under its v1 name: the history's schemas are named by ROOT-CUT's table, and metis's imports read those names."
			},
			{
				file: "scripts/codemod/rewrite.ts",
				original: "\t\t\t(localChain !== undefined && localChain.length > 1)",
				replacement: "\t\t\t(localChain !== undefined && localChain.length < 0)",
				why: "A level function's query read bare as a source: Next reads a query only bound, and every variable it binds types as any (qti-pie's ledger)."
			},
			{
				file: "scripts/codemod/rewrite.ts",
				original: '\t\t\tif (ns0 === "Num" && ARITHMETIC.has(ns1)) {',
				replacement: '\t\t\tif (ns0 === "Num" && ARITHMETIC.size < 0) {',
				why: "An extremum subtracted uncast: Next types g.greatest Ordered, which arithmetic refuses."
			}
		]
	}
)
