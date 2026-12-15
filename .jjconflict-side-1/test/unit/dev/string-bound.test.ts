/**
 * No module of the compiler names, columns or SQL by text, nor numbers an identity by a bare Nat, past the count its
 * bound states (string-bound.fixtures.ts). The checked schema is the universe: a reference is a proof of membership in
 * it (a bounded index, a slot of a relation's heading), never a String looked up again or a Nat turned back into an
 * index (lead brief 2026-12-14, "Zero String-typed names, columns or SQL in the core when done").
 *
 * The census is a ratchet while the refactor lanes cut the sites: each module holds exactly the String-typed positions
 * and raw-Nat id aliases its bounds state. A count that rises fails, so no site can be added anywhere; a count that
 * falls fails too until its bound is lowered in the same commit, so every cut is recorded where it lands. A bound naming
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
 * no module of the compiler fails, so the table never outlives the modules it holds.
=======
 * no module of the compiler fails, so the table never outlives the modules it holds. A failure names, beside its own
 * module's sites, every module whose census differs from its bounds, so one run shows the whole burn-down.
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
 * no module of the compiler fails, so the table never outlives the modules it holds. A failure names, beside its own
 * module's sites, every module whose census differs from its bounds, so one run shows the whole burn-down.
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
 * no module of the compiler fails, so the table never outlives the modules it holds. A failure names, beside its own
 * module's sites, every module whose census differs from its bounds, so one run shows the whole burn-down.
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
 *
 * Oracle: the specification, the census, read over each module's code as Idris's lexer reads it.
 */
import { assert } from "@bjornpagen/testing/assert"
import { Checkout } from "@bjornpagen/testing/checkout"
import { property } from "@bjornpagen/testing/property"
import { Array as Arr, Effect } from "effect"
import { boundedModules } from "#test/unit/dev/string-bound.dictionary.ts"
import {
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
=======
	boundedModulesItems,
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
	boundedModulesItems,
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
	boundedModulesItems,
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
	compilerModulesItems,
	moduleText,
	natIdAliasBounds,
	natIdAliasesIn,
	type Site,
	stringPositionBounds,
	stringPositionsIn
} from "#test/unit/dev/string-bound.fixtures.ts"

/** A site, by its module, its line and its code. */
const showSite = (site: Site): string => `${site.file}:${site.line}: ${site.code}`

<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
/** The census of one measure over one module: its sites, exactly its bound. */
const holdsItsBound =
	(
		what: string,
		bounds: ReadonlyMap<string, number>,
		sitesIn: (file: string, text: string) => ReadonlyArray<Site>
	) =>
	(checkout: string, file: string) =>
		Effect.gen(function* () {
			const bound = bounds.get(file) ?? 0
			assert.ok(
				Arr.contains(compilerModulesItems, file),
				`${file} has a bound of ${bound} ${what}, but is no module of the compiler: its entry goes`
			)
			const text = yield* moduleText(checkout, file)
			const sites = sitesIn(file, text)
			assert.ok(
				sites.length <= bound,
				`${file} holds ${sites.length} ${what}, past its bound of ${bound}:\n${Arr.join(Arr.map(sites, showSite), "\n")}`
			)
			assert.ok(
				sites.length >= bound,
				`${file} holds ${sites.length} ${what}, under its bound of ${bound}: lower its bound to ${sites.length} in this commit`
			)
		})

const stringPositions = holdsItsBound(
	"String-typed positions",
	stringPositionBounds,
	stringPositionsIn
)

const natIdAliases = holdsItsBound("raw-Nat id aliases", natIdAliasBounds, natIdAliasesIn)
=======
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
/** One measure: what it counts, each module's bound, and its census of a module's text. */
interface Measure {
	readonly what: string
	readonly bounds: ReadonlyMap<string, number>
	readonly sitesIn: (file: string, text: string) => ReadonlyArray<Site>
}

const stringPositions: Measure = {
	what: "String-typed positions",
	bounds: stringPositionBounds,
	sitesIn: stringPositionsIn
}

const natIdAliases: Measure = {
	what: "raw-Nat id aliases",
	bounds: natIdAliasBounds,
	sitesIn: natIdAliasesIn
}

const measures: ReadonlyArray<Measure> = [stringPositions, natIdAliases]

/**
 * Every module whose census differs from its bound under any measure, one line each (its count, its bound, past or under
 * it), and how many are past: the whole burn-down a failure shows beside its own module.
 */
const everyDifference = (checkout: string) =>
	Effect.gen(function* () {
		const lines: Array<string> = []
		let past = 0
		for (const file of boundedModulesItems) {
			if (!Arr.contains(compilerModulesItems, file)) {
				lines.push(`  ${file}: no module of the compiler`)
				continue
			}
			const text = yield* moduleText(checkout, file)
			for (const m of measures) {
				const count = m.sitesIn(file, text).length
				const bound = m.bounds.get(file) ?? 0
				if (count > bound) {
					past += 1
					lines.push(`  ${file}: ${count} ${m.what}, past its bound of ${bound}`)
				} else if (count < bound) {
					lines.push(`  ${file}: ${count} ${m.what}, under its bound of ${bound}`)
				}
			}
		}
		return `${past} past their bounds, ${lines.length} differing in all:\n${Arr.join(lines, "\n")}`
	})

/** The census of one measure over one module: its sites, exactly its bound; a failure lists the whole burn-down too. */
const holdsItsBound = ({ what, bounds, sitesIn }: Measure, checkout: string, file: string) =>
	Effect.gen(function* () {
		const bound = bounds.get(file) ?? 0
		const known = Arr.contains(compilerModulesItems, file)
		const sites = known ? sitesIn(file, yield* moduleText(checkout, file)) : []
		const holds = known && sites.length === bound
		const every = holds ? "" : yield* everyDifference(checkout)
		assert.ok(
			known,
			`${file} has a bound of ${bound} ${what}, but is no module of the compiler: its entry goes\n${every}`
		)
		assert.ok(
			sites.length <= bound,
			`${file} holds ${sites.length} ${what}, past its bound of ${bound}:\n${Arr.join(Arr.map(sites, showSite), "\n")}\n${every}`
		)
		assert.ok(
			sites.length >= bound,
			`${file} holds ${sites.length} ${what}, under its bound of ${bound}: lower its bound to ${sites.length} in this commit\n${every}`
		)
	})
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

export const everyCompilerModuleHoldsExactlyItsStringBound = property.exhaust(boundedModules, {
	box: "every Idris module of the compiler's packages, and every module a bound names, each read whole",
	needs: { checkout: Checkout.dir },
	situations: [],
	check: (resources) => (file) =>
		Effect.gen(function* () {
			const checkout = yield* resources.checkout
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
			yield* stringPositions(checkout, file)
			yield* natIdAliases(checkout, file)
=======
			for (const m of measures) {
				yield* holdsItsBound(m, checkout, file)
			}
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
			for (const m of measures) {
				yield* holdsItsBound(m, checkout, file)
			}
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
			for (const m of measures) {
				yield* holdsItsBound(m, checkout, file)
			}
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
		}),
	oracle: {
		kind: "specification",
		name: "the string census, each String-typed position and raw-Nat id alias of a module by its line, exactly its bound"
	},
	show: (file) => file,
	kept: [],
	kills: [
		{
			file: "compiler/core/src/Grizzle/Types.idr",
			original: "module Grizzle.Types\n",
			replacement: "module Grizzle.Types\n\npublic export\nrelationName : Nat -> String\n",
			why: "A new String-typed result in the core: a relation named by text, past its module's bound."
		},
		{
			file: "compiler/ir/src/Grizzle/Sql/Print.idr",
			original: "module Grizzle.Sql.Print\n",
			replacement:
				"module Grizzle.Sql.Print\n\npublic export\nrecord Named where\n  constructor MkNamed\n  column : Maybe String\n",
			why: "A field typed by text in a spelling the shape census missed (`Maybe String`), past its module's bound."
		},
		{
			file: "compiler/core/src/Grizzle/Types.idr",
			original: "module Grizzle.Types\n",
			replacement: "module Grizzle.Types\n\npublic export\nRelId : Type\nRelId = Nat\n",
			why: "A raw-Nat id alias: an identity by a bare number no bound ties to what it numbers."
		},
		{
			file: "compiler/core/src/Grizzle/Desc/History.idr",
			original: "data Slot = Live String | Retired\n",
			replacement: "data Slot = Live (List Char) | Retired\n",
			why: "A site cut with its module's bound left where it was: the cut lands unrecorded, and the bound stays loose enough to take a new site back."
		}
	]
})
