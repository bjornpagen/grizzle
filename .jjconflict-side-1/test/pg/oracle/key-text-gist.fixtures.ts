/**
 * What key-text-gist.test.ts reads: a range key of a text bounded by keyTextBytes beside its range and, in some cases,
 * a uuid, and the rows a direct writer inserts into it, laid out to split the key's GiST index as widely as its entries
 * allow: the long texts, each at the budget, sort after the short ones, so a page's split parts the short texts from the
 * long and splits the long again.
 */

import { assert } from "@bjornpagen/testing/assert"
import { element, type Gen } from "@bjornpagen/testing/gen"
import { Array as Arr, Effect, Formatter, Result, String as Str } from "effect"
import { quoteIdent } from "#compiler/core/text.ts"
import { Logic, Text } from "#compiler/public/compute.ts"
import { date, domain, int4, int8, range } from "#compiler/public/fields.ts"
import { relation, schema } from "#compiler/public/schema.ts"
import { keyTextBytes, str } from "#compiler/public/text.ts"
import type { FieldBase } from "#compiler/types/fields/field.ts"
import { ordinarySession } from "#test/support/ambient.ts"
import { Id } from "#test/support/ids.ts"
import { installGenerated } from "#test/support/install-migrate.ts"
import { pgErrorFields } from "#test/support/substrate/errors.ts"
import { ownerSession, Substrate } from "#test/support/substrate/substrate.ts"

const keyTextKey = Symbol("GistKeyText")

/** The range's endpoint, which types its column: daterange, int4range or int8range. */
const endpoints = ["date", "int4", "int8"] as const
type Endpoint = (typeof endpoints)[number]

/** How the rows lay out: short and long texts parted by their order, or every text long. */
const layouts = ["parted", "long"] as const
type Layout = (typeof layouts)[number]

/** A case: the range's endpoint, whether a uuid sits in the key beside the text, and the rows' layout. */
export interface GistCase {
	readonly endpoint: Endpoint
	readonly withUuid: boolean
	readonly layout: Layout
}

/** Every case. */
export const gistCases: Arr.NonEmptyReadonlyArray<GistCase> = Arr.flatMap(endpoints, (endpoint) =>
	Arr.flatMap([false, true] as const, (withUuid) =>
		Arr.map(layouts, (layout) => ({ endpoint, withUuid, layout }))
	)
)

/** A case of the property. */
export const gistCaseGen: Gen<GistCase> = (source) => source.draw(element(gistCases))

/** What a case notes it reached. */
export type GistFeature = `${Endpoint} range, ${"a uuid beside" | "the text alone"}, ${Layout} rows`

/** The feature a case reaches. */
export const featureOf = (c: GistCase): GistFeature =>
	`${c.endpoint} range, ${c.withUuid ? "a uuid beside" : "the text alone"}, ${c.layout} rows`

const rangeOf = (endpoint: Endpoint): FieldBase => {
	switch (endpoint) {
		case "date":
			return range(date)
		case "int4":
			return range(int4)
		case "int8":
			return range(int8)
	}
}

/**
 * The rows a case inserts, as many as split its key's GiST index to a root over internal pages: the row's index, its
 * text, long at the budget or short, and its period, each row's its own day or integer.
 *
 * @limitKind derived
 * @owner test/pg/oracle/key-text-gist.fixtures.ts
 * @unit rows
 * @scope one case's inserts
 * @derivation at the budget's entries, about a quarter of a page each, a leaf holds about eight long texts' leaf
 *   tuples and an internal page about four downlinks, so 2,000 rows build an index three levels deep, whose root
 *   splits both as a leaf and as an internal page
 */
const rowCount = 2000

/** Rows a statement inserts. */
const batch = 50

/** A deterministic text of `n` ASCII alphanumerics after `lead`, from `seed`: no two of a case alike, none compressible. */
const textOf = (lead: string, n: number, seed: number): string => {
	const alphabet = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789"
	let state = seed * 2654435761 + 1
	let out = lead
	for (let i = 0; i < n; i++) {
		state = (state * 1103515245 + 12345) % 2147483648
		out += alphabet[state % alphabet.length]
	}
	return out
}

/**
 * A case over its schema, installed as `grizzle generate` drafts it: the key's text bounded at keyTextBytes beside its
 * other fields, and the owner, a direct writer, inserting every row; whether each insert succeeded, and the budget.
 */
export const gistCase = (c: GistCase) =>
	Effect.gen(function* () {
		const others = c.withUuid ? [Id, rangeOf(c.endpoint)] : [rangeOf(c.endpoint)]
		const budget = keyTextBytes(others)
		const KeyText = domain(keyTextKey, "GistKeyText", str.regex("^.*$", "su"), (v) =>
			Logic.le(Text.octetLength(v), budget)
		)
		const key = c.withUuid ? ["t", "u", "during"] : ["t", "during"]
		const keyed = c.withUuid
			? relation("Keyed", { t: KeyText, u: Id, during: rangeOf(c.endpoint) }, ["t", "u", "during"])
			: relation("Keyed", { t: KeyText, during: rangeOf(c.endpoint) }, ["t", "during"])
		const generated = yield* installGenerated(
			(name) => ({ schema: schema(name, [keyed], []), logins: [] }),
			{ label: "key_text_gist", ambient: ordinarySession }
		)
		const names = generated.installed.names
		const owner = yield* Substrate.pipe(
			Effect.flatMap((s) => s.session({ ...ownerSession(), label: "key text gist writer" }))
		)
		const table = names.relation("Keyed")
		const column = (f: string) => quoteIdent(names.column("Keyed", f))
		const period = (i: number): string =>
			c.endpoint === "date"
				? `daterange('2000-01-01'::date + ${i}, '2000-01-01'::date + ${i + 1})`
				: `${c.endpoint}range(${i}, ${i + 1})`
		const text = (i: number): string =>
			c.layout === "long" || i % 2 === 0 ? textOf("z", budget - 1, i) : textOf("0", i % 7, i)
		const row = (i: number): string =>
			`('${text(i)}', ${c.withUuid ? `'00000000-0000-4000-8000-${Str.padStart(12, "0")(i.toString(16))}'::uuid, ` : ""}${period(i)})`
		const columns = Arr.join(Arr.map(key, column), ", ")
		for (let from = 0; from < rowCount; from += batch) {
			const rows = Array.from({ length: batch }, (_, i) => row(from + i))
			const inserted = yield* Effect.result(
				owner.query(
					`INSERT INTO ${quoteIdent(table.schema)}.${quoteIdent(table.name)} (${columns}) VALUES ${Arr.join(rows, ", ")}`,
					[]
				)
			)
			assert.ok(
				Result.isSuccess(inserted),
				`${Formatter.format(c)}: rows ${from} to ${from + batch - 1}, texts of ${budget} bytes (keyTextBytes) beside their range, insert: ${Result.isFailure(inserted) ? inserted.failure.pipe(pgErrorFields, Formatter.format) : ""}`
			)
		}
		return budget
	})
