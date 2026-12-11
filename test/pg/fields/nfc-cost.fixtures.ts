/**
 * What nfc-cost.test.ts reads: the NFC CHECK of a free text as `grizzle generate` installs it, its expression over a
 * value of its own column's name, and the texts its cost is measured over.
 */

import { defined } from "@bjornpagen/testing/assert"
import { Array as Arr, Effect, Option, String as Str } from "effect"
import { identifierOf, identity } from "#compiler/core/identity.ts"
import { quoteIdent } from "#compiler/core/text.ts"
import {
	type callCases,
	type costKinds,
	pointClasses
} from "#test/pg/fields/nfc-cost.dictionary.ts"
import { nfcVersion } from "#test/pg/fields/nfc.fixtures.ts"
import { ordinarySession } from "#test/support/ambient.ts"
import { fileText } from "#test/support/files.ts"
import { installGenerated } from "#test/support/install-migrate.ts"
import { ownerSession, Substrate } from "#test/support/substrate/substrate.ts"

/**
 * The installed NFC CHECK of Doc.title, a free text, as an expression and the column it reads: `pg_get_expr` of the
 * naming door's nfcCheck, which reads the column by its physical name, so a query that names a value so evaluates the
 * CHECK over it as PostgreSQL does over a row. And the owner's session, a direct writer's, to evaluate it in.
 */
export const installedNfcCheck = Effect.gen(function* () {
	const generatedSchema = yield* installGenerated(nfcVersion, {
		label: "nfc_cost",
		ambient: ordinarySession
	})
	const names = generatedSchema.installed.names
	const table = names.relation("Doc")
	const owner = yield* Substrate.pipe(
		Effect.flatMap((s) => s.session({ ...ownerSession(), label: "nfc cost" }))
	)
	const rows = yield* owner.values(
		`SELECT pg_catalog.pg_get_expr(conbin, conrelid) FROM pg_catalog.pg_constraint WHERE conrelid = '${quoteIdent(table.schema)}.${quoteIdent(table.name)}'::regclass AND conname = $1`,
		[identifierOf(identity.nfcCheck("Doc", "title"))]
	)
	const expression = String(defined(defined(rows[0], "Doc.title's NFC CHECK")[0], "its expression"))
	const backend = yield* owner.values("SELECT pg_catalog.pg_backend_pid()", [])
	return {
		owner,
		names,
		expression,
		column: quoteIdent(names.column("Doc", "title")),
		pid: Number(defined(defined(backend[0], "the backend's pid")[0], "its pid"))
	}
})

/** A write the call witness makes (nfc-cost.dictionary.ts callCases). */
export type CallCase = (typeof callCases)[number]

/** The text a call case writes, and whether its NFC CHECK admits it. */
export const callText = (c: CallCase): { readonly text: string; readonly admitted: boolean } =>
	Str.includes("decomposed")(c)
		? { text: "Cafe\u0301", admitted: false }
		: Str.includes("ASCII")(c)
			? { text: "Cafe", admitted: true }
			: { text: "Caf\u00e9 \u2014 the fox\u2019s", admitted: true }

/** The names a call case's INSERT reads (ir/physical.ts PhysicalNames). */
type CallNames = Effect.Success<typeof installedNfcCheck>["names"]

/**
 * The INSERT of one row holding `$1` as Doc.title, its other texts ASCII; or as the text of Note.body's note arm, its
 * row built as PostgreSQL holds the variant, the arm's attribute of the row type under the column's domain set and its
 * tag the arm's index, so the statement writes the column as grizzle's writes do: what the call witness makes.
 */
export const callInsert = (
	owner: Effect.Success<typeof installedNfcCheck>["owner"],
	names: CallNames,
	c: CallCase
) =>
	Effect.gen(function* () {
		const at = (r: string) =>
			`${quoteIdent(names.relation(r).schema)}.${quoteIdent(names.relation(r).name)}`
		if (Str.includes("title")(c)) {
			const col = (f: string) => quoteIdent(names.column("Doc", f))
			return `INSERT INTO ${at("Doc")} (${col("id")}, ${col("code")}, ${col("title")}, ${col("head")}, ${col("tail")}) VALUES (1, 'ab', $1::text, 'x', 'y')`
		}
		const body = names.column("Note", "body")
		const rows = yield* owner.values(
			`SELECT pg_catalog.format_type(d.oid, NULL), pg_catalog.format_type(t.oid, NULL), a.attname::text FROM pg_catalog.pg_attribute AS c JOIN pg_catalog.pg_type AS d ON d.oid = c.atttypid JOIN pg_catalog.pg_type AS t ON t.oid = d.typbasetype JOIN pg_catalog.pg_attribute AS a ON a.attrelid = t.typrelid WHERE c.attrelid = '${at("Note")}'::regclass AND c.attname = $1 AND a.attname ~ '^__a[0-9]+_text_'`,
			[body]
		)
		const [domain, row, attribute] = Arr.map(defined(rows[0], "Note.body's note arm"), String)
		const tag = Str.slice(1)(
			defined(Str.split(defined(attribute, "the arm's attribute"), "_")[2], "its arm")
		)
		return `INSERT INTO ${at("Note")} (${quoteIdent(names.column("Note", "id"))}, ${quoteIdent(body)}) VALUES (1, pg_catalog.jsonb_populate_record(NULL::${row}, pg_catalog.jsonb_build_object('tag', ${tag}, '${attribute}', $1::text))::${domain})`
	})

/**
 * The calls of the PL/pgSQL functions of `schema` the current transaction has made, together, as PostgreSQL counts them
 * under track_functions (pg_stat_xact_user_functions): a row function's calls (physical/ddl/row-functions.ts).
 */
export const rowCallsSql =
	"SELECT COALESCE(pg_catalog.sum(f.calls)::int8, 0)::text FROM pg_catalog.pg_stat_xact_user_functions AS f JOIN pg_catalog.pg_proc AS p ON p.oid = f.funcid JOIN pg_catalog.pg_language AS l ON l.oid = p.prolang WHERE f.schemaname = $1::text AND l.lanname = 'plpgsql'"

/**
 * A backend's user-mode CPU so far, in clock ticks: field 14 of /proc/<pid>/stat, utime, read past the command's
 * closing parenthesis (the command may hold spaces).
 */
export const userTicksOf = (pid: number): Effect.Effect<number> =>
	Effect.map(fileText(`/proc/${pid}/stat`), (text) => {
		const command = Option.getOrElse(Str.lastIndexOf(")")(text), () => -2)
		const fields = Str.split(Str.slice(command + 2)(text), " ")
		return Number(defined(fields[11], "utime"))
	})

/** A text the CHECK's cost is measured over (nfc-cost.dictionary.ts costKinds). */
export type CostKind = (typeof costKinds)[number]

/**
 * One MiB of markup of a kind: ASCII alone; ASCII with Latin-1 letters, a degree sign and U+00A0 (an &nbsp; admitted),
 * every code point below U+0300; or ASCII with a curly quote and an em dash, U+2019 and U+2014, past it.
 */
export const costText = (kind: CostKind): string => {
	const unit =
		kind === "ASCII"
			? "<p>The quick brown fox jumps over the lazy dog, 0123456789 times.</p>"
			: kind === "below U+0300"
				? "<p>Caf\u00e9 at 25\u00b0,\u00a0na\u00efve r\u00e9sum\u00e9 of the lazy dog.</p>"
				: "<p>The fox\u2019s jump \u2014 over the lazy dog, 0123456789 times.</p>"
	return Str.slice(0, 2 ** 20)(Str.repeat(Math.ceil(2 ** 20 / unit.length))(unit))
}

/**
 * A class of code points a pair's first code point is drawn from (nfc-cost.dictionary.ts pointClasses). Precomposed
 * letters and singletons reach past the Basic Multilingual Plane's Latin: Hebrew and Arabic marks and a composition
 * (U+05B4, U+05B8, U+0627 and U+0653, U+064B, U+064E), Indic and Tibetan singletons and a composition (U+0958,
 * U+0F43, U+09C7 and U+09BE), kana and its voicing mark (U+304B, U+3099), U+FB1D, combining half marks (U+FE20,
 * U+FE27), and past the plane a composition, musical marks of reordered classes and a singleton (U+11099 and U+110BA,
 * U+1D165, U+1D167, U+1D15E, U+2F800).
 */
export type PointClass = (typeof pointClasses)[number]

/** Code points from `from` to `to` as SQL rows of one column p. */
const series = (from: number, to: number): string =>
	`SELECT p FROM pg_catalog.generate_series(${from}, ${to}) AS p`

/** A class's code points as SQL rows of one column p. */
export const classPoints = (c: PointClass): string => {
	switch (c) {
		case "ASCII letters":
			return `(${series(0x61, 0x7a)})`
		case "Latin-1 letters":
			return `(${series(0xc0, 0xff)})`
		case "around U+0300":
			return `(${series(0x02_f6, 0x03_6f)})`
		case "Hangul":
			return `(${series(0x11_00, 0x11_12)} UNION ALL ${series(0x11_61, 0x11_75)} UNION ALL ${series(0x11_a8, 0x11_c2)} UNION ALL ${series(0xac_00, 0xac_1f)})`
		case "precomposed letters and singletons":
			return "(SELECT p FROM pg_catalog.unnest(ARRAY[469, 7785, 884, 894, 903, 1460, 1464, 1575, 1611, 1614, 1619, 2392, 2494, 2503, 3907, 8049, 8192, 8193, 8486, 8490, 8491, 12363, 12441, 63744, 64016, 64285, 65056, 65063, 69785, 69818, 119141, 119143, 119134, 194560]) AS p)"
	}
}

/** Every class's code points together, a pair's second code point. */
export const everyPoint = `(${Arr.join(
	Arr.map(pointClasses, (c) => `SELECT p FROM ${classPoints(c)} AS q`),
	" UNION ALL "
)})`
