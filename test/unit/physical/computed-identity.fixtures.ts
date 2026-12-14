/** What the property of computed-identity.test.ts reads: its box, each case's installations, and its judgement. */

import { assert } from "@bjornpagen/testing/assert"
import { element, type Gen } from "@bjornpagen/testing/gen"
import { assertThat, multisetOf } from "@bjornpagen/testing/matcher"
import { Array as Arr, String as Str } from "effect"
import { quoteIdent } from "#compiler/core/text.ts"
import { installOptions } from "#compiler/physical/install/compile.ts"
import { Text } from "#compiler/public/compute.ts"
import { query, v } from "#compiler/public/query.ts"
import { contained, derived, on, relation, schema } from "#compiler/public/schema.ts"
import { str } from "#compiler/public/text.ts"
import type { CreateIndex } from "#compiler/sql/ast.ts"
import { printExpr } from "#compiler/sql/print.ts"
import { succeeded } from "#test/support/assert.ts"
import { fixtureInstallation } from "#test/support/compile.ts"
import { Id } from "#test/support/ids.ts"
import { testKey } from "#test/support/kernel/key.ts"
import { owning } from "#test/support/policy.ts"

/** The text Image computes of a Source's: its white space collapsed, or its ASCII letters lowered. */
const maps = ["the collapse of its text", "the ASCII lowercase of its text"] as const

type TextMap = (typeof maps)[number]

export const mapGen: Gen<TextMap> = element(maps)

export type Feature = TextMap | "a key cast to the installation's domain"

/** The two names the box installs under, as a migrated installation and a fresh one of another name name theirs. */
const names = ["worlds_one", "worlds_two"] as const

/** A Source's text and a Named's: words, at most 40 letters and spaces. */
const words = str.regex("^[ a-zA-Z]{0,40}$", "u")

/**
 * The box under `name`: Source, a text by its node, and Named, a text by its id; Image, each Source's node and the map
 * of its text; and Named's text contained in Image's, the containment whose two sides the law relabels to their common
 * type, a text domain of the installation's, so its judge reads Source by the map of its text cast to that domain.
 */
const schemaOf = (map: TextMap, name: string) => {
	const Source = relation("Source", { lex: words, node: Id }, ["node"])
	const Named = relation("Named", { id: Id, t: words }, ["id"])
	const base = schema(name, [Source, Named], [])
	const Image = derived(
		"Image",
		query(base).rule((r) => {
			const { lex, node } = v(Source, "s")
			const read = r.match(Source, { lex, node })
			switch (map) {
				case "the collapse of its text":
					return read.find({ image: Text.collapse(lex), node })
				case "the ASCII lowercase of its text":
					return read.find({ image: Text.lowerAscii(lex), node })
			}
		})
	)
	return schema.extend(
		[base],
		`${name}_images`,
		[Image],
		[contained(on(Named, "t"), on(Image, "image"))]
	)
}

/**
 * The CREATE INDEX statements of the box's fresh installation under `name`, and the schema that installation places its
 * types in, its domains among them (physical/ddl/names.ts InstallNames `types`), as its own names state it.
 */
const indexesUnder = (
	map: TextMap,
	name: string
): { readonly indexes: ReadonlyArray<CreateIndex>; readonly types: string } => {
	const owned = owning(schemaOf(map, name))
	const installation = succeeded(
		fixtureInstallation(owned, installOptions(owned, testKey, "pinned")),
		`the box installed under ${name}`
	)
	return {
		indexes: Arr.flatMap(installation.statements, (s) => (s.kind === "createIndex" ? [s] : [])),
		types: installation.names.types
	}
}

/**
 * The installation under `name` creates an index of a key computed from Source's text, the map Image computes cast to
 * the text domain the law relabels its sides to, so the index's expression reads the schema the installation places its
 * types in, `types` as its names state it, never a schema the test spells.
 */
const castsToItsDomain = (
	name: string,
	{ indexes, types }: { readonly indexes: ReadonlyArray<CreateIndex>; readonly types: string }
): void => {
	const computed = Arr.flatMap(indexes, (index) =>
		Arr.flatMap(index.keys, (k) => (k.key.kind === "expr" ? [printExpr(k.key.expr)] : []))
	)
	assert.ok(
		computed.length > 0,
		`the installation under ${name} creates an index of a key computed from Source's text, Image's map of it`
	)
	assert.ok(
		Arr.every(computed, (text) => Str.includes(`${quoteIdent(types)}.`)(text)),
		`each computed key of the installation under ${name} casts to its own domain: ${Arr.join(computed, "; ")}`
	)
}

/** The names of an installation's indexes. */
const namesOf = (indexes: ReadonlyArray<CreateIndex>): ReadonlyArray<string> =>
	Arr.map(indexes, (index) => index.name)

/**
 * One case: under each name the installation creates an index of a key computed from Source's text, cast to its own
 * domain; and the two installations name their indexes alike, one key one name in every installation.
 */
export const judged = (map: TextMap, note: (f: Feature) => void): void => {
	const [one, two] = names
	const first = indexesUnder(map, one)
	const second = indexesUnder(map, two)
	castsToItsDomain(one, first)
	castsToItsDomain(two, second)
	note("a key cast to the installation's domain")
	assertThat(
		namesOf(first.indexes),
		multisetOf(namesOf(second.indexes)),
		`the installations under ${one} and ${two} name their indexes alike, whatever schema a computed key's cast reads`
	)
	note(map)
}
