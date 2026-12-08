/** What fold-at-values.test.ts reads: its schema, its box and the optimized statements of a case's read. */

import { element, type Gen } from "@bjornpagen/testing/gen"
import { Array as Arr, String as Str } from "effect"
import { int4 } from "#compiler/public/fields.ts"
import { query, v } from "#compiler/public/query.ts"
import { relation, schema } from "#compiler/public/schema.ts"
import { succeeded } from "#test/support/assert.ts"
import { compileTemplate, testCompile } from "#test/support/compile.ts"

/** Which component supports which pair of standards' ends, as learning-commons' Supports holds them. */
const Supports = relation("Supports", { state: int4, hub: int4, component: int4 }, [
	"state",
	"hub",
	"component"
])
const Crosswalks = schema("FoldAtValues", [Supports], [])

/** Every pair of ends with how many components support it: one fold of Supports by its two ends. */
const crosswalk = query(Crosswalks).rule((r) => {
	const { state, hub, component } = v(Supports, "support")
	return r.match(Supports, { state, hub, component }).find({ state, hub, n: r.count() })
})

/**
 * How the read's rules read the fold: two rules, one at the asked state and one at the asked hub, each a grouping
 * column at the parameter; or one rule at the asked state, the fold read once.
 */
export type Rules = "two rules, a state's and a hub's" | "one rule, a state's"

interface Box {
	readonly rules: Rules
}

export const boxGen: Gen<Box> = element<Box>([
	{ rules: "two rules, a state's and a hub's" },
	{ rules: "one rule, a state's" }
])

/** The pairs at the asked end: the state's, and where the box has two rules, the hub's too. */
const readOf = (box: Box) => {
	const atState = query(Crosswalks).rule((r) => {
		const { state, hub, n } = v(crosswalk, "pair")
		return r
			.match(crosswalk, { state, hub, n })
			.where(r.eq(state, r.param("end", int4)))
			.find({ state, hub, n })
	})
	switch (box.rules) {
		case "one rule, a state's":
			return atState
		case "two rules, a state's and a hub's":
			return atState.rule((r) => {
				const { state, hub, n } = v(crosswalk, "pair")
				return r
					.match(crosswalk, { state, hub, n })
					.where(r.eq(hub, r.param("end", int4)))
					.find({ state, hub, n })
			})
	}
}

/** The optimized statements of the case's read, their texts joined. */
export const optimizedOf = (box: Box): string =>
	Arr.join(
		Arr.map(
			succeeded(compileTemplate(readOf(box), undefined, testCompile), "the case's read compiles")
				.optimized,
			(s) => s.sql
		),
		"\n"
	)

/** How many times `sql` scans Supports, the fold's input. */
export const supportScans = (sql: string): number =>
	Str.split('"fold_at_values"."supports" AS')(sql).length - 1

/** Whether `text` is a numeral, the digits of an alias. */
const isDigits = (text: string): boolean =>
	text !== "" && Arr.every(Str.split("")(text), (c) => c >= "0" && c <= "9")

/** Whether `scan`, the text after a `"fold_at_values"."supports" AS "r`, is `N" WHERE "rM"."state` or `."hub`. */
const atAnEnd = (scan: string): boolean => {
	const sides = Str.split('" WHERE "r')(scan)
	const [alias, read] = sides
	const columns = Str.split('"."')(read ?? "")
	const [at, column] = columns
	return (
		sides.length === 2 &&
		columns.length === 2 &&
		isDigits(alias) &&
		isDigits(at) &&
		(column === "state" || column === "hub")
	)
}

/**
 * How many times `sql` scans Supports at the asked end itself, a grouping column equal to the parameter where the scan
 * stands, `"fold_at_values"."supports" AS "rN" WHERE "rM"."state" = $1::integer GROUP BY` or `."hub"`: a scan of the
 * fold inline at a rule's value, where a CTE of the whole fold scans it at none, and a CTE of the fold at each rule's
 * value at its key set's rows.
 */
export const scansAtTheEnd = (sql: string): number =>
	Arr.filter(Arr.dropRight(Str.split('" = $1::integer GROUP BY')(sql), 1), (before) => {
		const scans = Str.split('"fold_at_values"."supports" AS "r')(before)
		return scans.length > 1 && atAnEnd(Arr.lastNonEmpty(scans))
	}).length
