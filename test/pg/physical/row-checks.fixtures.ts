/** What row-checks.test.ts draws: rows of a relation whose CHECKs read closed relations' constants and completions and
 * match a pattern, and the statements that write them. */

import { defined } from "@bjornpagen/testing/assert"
import { array, element, type Gen, int, subset } from "@bjornpagen/testing/gen"
import { Array as Arr, String as Str } from "effect"
import { quoteIdent } from "#compiler/core/text.ts"
import { Text } from "#compiler/public/compute.ts"
import { Bit, bit, closedId, int4, natural, slot } from "#compiler/public/fields.ts"
import { check, closed, contained, fin, on, relation, schema } from "#compiler/public/schema.ts"
import { str } from "#compiler/public/text.ts"
import { param, types } from "#compiler/sql/build.ts"
import { closedRead } from "#compiler/sql/constants.ts"
import { printExpr, printObjectName } from "#compiler/sql/print.ts"
import { succeeded } from "#test/support/assert.ts"
import type { Installed, Version } from "#test/support/install-migrate.ts"

const kinds = ["k0", "k1", "k2"] as const
const flags = ["a", "b", "c", "d", "e"] as const
const positions = ["p0", "p1", "p2"] as const

const Kind = closed.ordered("Kind", kinds)
const Flag = closed.ordered("Flag", flags)
const Position = closed.ordered("Position", positions)

/** The (kind, flag) pairs Allowed holds: a product key, each kind's row the flags it admits. */
const allowed = [
	{ kind: "k0", flag: "a" },
	{ kind: "k1", flag: "b" },
	{ kind: "k1", flag: "e" }
] as const

/** The positions Slotted holds of each kind: a dependent key whose last field is a slot of its kind's count. */
const slotted = [
	{ kind: "k0", at: "p1" },
	{ kind: "k1", at: "p0" }
] as const

/**
 * The relation the case writes, T, and the closed relations its CHECKs read: T's (kind, flag) contained in Allowed, its
 * flags within Allowed's row of its kind (a product key's completions), its positions holding Slotted's row of its kind
 * (a dependent key's), and its word matching `^a`.
 */
export const rowChecksSchema = (name: string): Version => {
	const Allowed = closed.relation(
		"Allowed",
		{ kind: closedId(Kind), flag: closedId(Flag) },
		["kind", "flag"],
		allowed
	)
	const Model = closed.relation(
		"Model",
		{ kind: closedId(Kind), positions: natural },
		["kind"],
		[
			{ kind: "k0", positions: 2n },
			{ kind: "k1", positions: 1n }
		]
	)
	const Slotted = closed.relation(
		"Slotted",
		{ kind: closedId(Kind), at: slot(closedId(Position), fin(Model, "positions")) },
		["kind", "at"],
		slotted
	)
	const T = relation(
		"T",
		{
			k: int4,
			kind: closedId(Kind),
			flag: closedId(Flag),
			flags: bit(Flag),
			positions: bit(Position),
			word: str.regex("^[a-z]{1,16}$", "u")
		},
		["k"]
	)
	return {
		schema: schema(
			name,
			[Kind, Flag, Position, Allowed, Model, Slotted, T],
			[
				contained(on(T, "kind", "flag"), on(Allowed, "kind", "flag")),
				check("Admitted", T, (r) => r.eq(Bit.subset(r.flags, Allowed.row(r.kind)), true)),
				check("Placed", T, (r) => r.eq(Bit.subset(Slotted.row(r.kind), r.positions), true)),
				check("Worded", T, (r) => Text.matches(r.word, Text.pattern<string>("^a")))
			]
		),
		logins: []
	}
}

/** One row of T every CHECK admits: an allowed (kind, flag), a subset of its kind's flags, a superset of its kind's
 * positions, and a word beginning with a. */
export interface Row {
	readonly pair: (typeof allowed)[number]
	readonly flags: ReadonlyArray<(typeof flags)[number]>
	readonly positions: ReadonlyArray<(typeof positions)[number]>
	readonly word: string
}

const rowGen: Gen<Row> = (s) => {
	const pair = s.draw(element(allowed))
	const held = Arr.map(
		Arr.filter(slotted, (p) => p.kind === pair.kind),
		(p) => p.at
	)
	const admitted = Arr.map(
		Arr.filter(allowed, (p) => p.kind === pair.kind),
		(p) => p.flag
	)
	return {
		pair,
		flags: s.draw(subset(admitted, { min: 0, max: admitted.length })),
		positions: Arr.dedupe([
			...held,
			...s.draw(subset(positions, { min: 0, max: positions.length }))
		]),
		word: `a${Str.repeat(s.draw(int(0, 15)))("b")}`
	}
}

/** A case: the rows of the one-row statement and of the statement of many, two or more. */
export interface RowCase {
	readonly one: Row
	readonly many: Arr.NonEmptyReadonlyArray<Row>
}

export const rowCaseGen: Gen<RowCase> = (s) => {
	const one = s.draw(rowGen)
	const [first, ...rest] = s.draw(array(rowGen, { min: 2, max: 64 }))
	return { one, many: [defined(first, "a row of many"), ...rest] }
}

/** A set's bit string text over a roster of `roster` codes, a bit set at each code's place, in whole bytes. */
const bitsText = <H extends string>(roster: ReadonlyArray<H>, held: ReadonlyArray<H>): string =>
	Arr.join(
		Array.from({ length: Math.ceil(roster.length / 8) * 8 }, (_, code) =>
			Arr.some(held, (h) => roster.indexOf(h) === code) ? "1" : "0"
		),
		""
	)

/** The INSERT of `rows` into T of `m`, keyed from `from`, as one statement. */
export const insertRows = (m: Installed, from: number, rows: ReadonlyArray<Row>): string => {
	const table = m.names.relation("T")
	const column = (field: string) => quoteIdent(m.names.column("T", field))
	const values = Arr.map(
		rows,
		(r, i) =>
			`(${from + i}::int4, ${kinds.indexOf(r.pair.kind)}::int2, ${flags.indexOf(r.pair.flag)}::int2, B'${bitsText(flags, r.flags)}', B'${bitsText(positions, r.positions)}', '${r.word}')`
	)
	return `INSERT INTO ${printObjectName({ schema: table.schema, name: table.name })} (${Arr.join(
		Arr.map(["k", "kind", "flag", "flags", "positions", "word"], column),
		", "
	)}) VALUES ${Arr.join(values, ", ")}`
}

/**
 * The calls of every function of the installation's schema but a trigger's the current transaction has made, by name
 * and language, as PostgreSQL counts them under track_functions = 'all' (pg_stat_xact_user_functions): every constant
 * and library function, LANGUAGE sql, a CHECK, a generation or a domain's CHECK calls, whether a plan folds the call or
 * a row runs it, and every row function, LANGUAGE plpgsql (physical/ddl/row-functions.ts).
 */
export const callsSql =
	"SELECT f.funcname::text, l.lanname::text, f.calls::int8::text FROM pg_catalog.pg_stat_xact_user_functions AS f JOIN pg_catalog.pg_proc AS p ON p.oid = f.funcid JOIN pg_catalog.pg_language AS l ON l.oid = p.prolang WHERE f.schemaname = $1::text AND p.prorettype <> 'pg_catalog.trigger'::regtype ORDER BY 1"

/** The closed relations whose rows of a prefix a case reads: a product key's and a dependent key's whose last field is
 * a slot of its kind's count. */
export const rowRelations = ["Allowed", "Slotted"] as const

export type RowRelation = (typeof rowRelations)[number]

/** The space of row reads a case asks: each relation once. */
export const rowRelationGen: Gen<RowRelation> = element<RowRelation>([...rowRelations])

/**
 * The model's row of each kind's code and of NULL, as PostgreSQL prints a bit(8): the codes of the last field the
 * relation completes the kind with, k2's none (Model counts it no position), and NULL at a NULL code.
 */
export const modelRowsOf = (relation: RowRelation): ReadonlyArray<string | null> => [
	...Arr.map(kinds, (kind) =>
		relation === "Allowed"
			? bitsText(
					flags,
					Arr.map(
						Arr.filter(allowed, (p) => p.kind === kind),
						(p) => p.flag
					)
				)
			: bitsText(
					positions,
					Arr.map(
						Arr.filter(slotted, (p) => p.kind === kind),
						(p) => p.at
					)
				)
	),
	null
]

/** The SELECT of `relation`'s row of the kind's code `$1` in the installation `m`, as text: C.row's lowering over the
 * installed constants (sql/constants.ts closedRead). */
export const rowReadSql = (m: Installed, relation: RowRelation): string =>
	`SELECT (${printExpr(
		succeeded(
			closedRead(
				m.names.closed(relation),
				relation,
				{ kind: "row" },
				[param(1, types.smallint)],
				types.bit(8)
			)
		)
	)})::text`

/** The kinds' codes a row read asks at, each kind's then NULL. */
export const askedCodes: ReadonlyArray<number | null> = [...Arr.map(kinds, (_, code) => code), null]
