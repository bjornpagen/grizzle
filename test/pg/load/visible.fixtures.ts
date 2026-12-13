/**
 * The box of visible.test.ts: one relation T (key (a int4, x <a key type>), g int4, v int4), its key type one of every
 * carrier a load's map keys by (load/visible.ts canonicalBases), each key's x one of six values of that type its
 * jsonb text renders hardest (int8 at 2^53 and 2^53 + 1, texts with quotes, backslashes, spaces and non-ASCII, bytea of
 * equal bytes in differing lengths), that an apply of up to three documents writes, as
 * an inserted relation (its twin crediting each inserted key to its document) or as a refilled one (its delta holding
 * each changed key's row as the refill wrote it, `added`, and as it stood, `removed`, and a refused row beside a key's
 * stored row, `refused`), every table built by hand in the case's schema, so the reads of load/visible.ts are judged
 * over exactly the rows the case states.
 */
import { assert } from "@bjornpagen/testing/assert"
import { type Gen, int } from "@bjornpagen/testing/gen"
import { assertThat, setOf } from "@bjornpagen/testing/matcher"
import type { Case } from "@bjornpagen/testing/property"
import { Array as Arr, Effect, Record as Rec, String as Str } from "effect"
import type { TypeRef } from "#compiler/core/literal.ts"
import { quoteIdent } from "#compiler/core/text.ts"
import { emptyCodebook } from "#compiler/ir/codes.ts"
import { type Carrier, capabilitiesOf, type ScalarType, wildcardText } from "#compiler/ir/scalar.ts"
import { canonicalKey, entryBytes } from "#compiler/physical/ddl/measure.ts"
import { rowsAt, sideMap, standsAt, type Visible } from "#compiler/load/visible.ts"
import { plainBytes, plainType } from "#compiler/scalar/native.ts"
import { numericOwnLimits } from "#compiler/scalar/registry.ts"
import type { Expr, FromSource, ObjectName } from "#compiler/sql/ast.ts"
import {
	and,
	col,
	derived,
	distinctCore,
	eq,
	gt,
	lit,
	objectName,
	select,
	target,
	targetAs,
	types
} from "#compiler/sql/build.ts"
import { printExpr, printStatement } from "#compiler/sql/print.ts"
import type { SqlError } from "#test/support/pg.ts"
import type { RolledBack } from "#test/support/substrate/substrate.ts"

/** A row of T past its key. */
interface Row {
	readonly g: number
	readonly v: number
}

/** A key of T as the store holds it before the apply, or after: no row, or one. */
type State = { readonly kind: "absent" } | { readonly kind: "present"; readonly row: Row }

/**
 * What the apply does to a key: nothing; one document's write of it, from its state before to `after`; or, of a
 * refilled relation, one document's derived row its table refuses, which leaves the key as it stood.
 */
type Change =
	| { readonly kind: "kept" }
	| { readonly kind: "changed"; readonly at: number; readonly after: State }
	| { readonly kind: "refused"; readonly at: number; readonly image: Row }

interface KeyCase {
	readonly key: number
	readonly before: State
	readonly change: Change
}

/**
 * The carriers a load's map keys by, each by the SQL type of T's x column, its scalar type, and six distinct values'
 * literals. A closed id's key reads as its smallint code (int2's image); a text's as text.
 */
const uuidType: ScalarType = Object.freeze({ carrier: "uuid", caps: capabilitiesOf("uuid"), domain: undefined })
const keyTypes = {
	int2: { sql: "int2", scalar: plainType("int2"), type: types.smallint, values: ["-32768", "32767", "0", "1", "-1", "7"] },
	int4: {
		sql: "int4", scalar: plainType("int4"),
		type: types.integer,
		values: ["-2147483648", "2147483647", "0", "1", "-1", "10"]
	},
	int8: {
		sql: "int8", scalar: plainType("int8"),
		type: types.bigint,
		values: [
			"9007199254740992",
			"9007199254740993",
			"-9223372036854775808",
			"9223372036854775807",
			"0",
			"1"
		]
	},
	bool: {
		sql: "bool", scalar: plainType("bool"),
		type: types.boolean,
		values: ["false", "false", "false", "true", "true", "true"]
	},
	uuid: {
		sql: "uuid", scalar: uuidType,
		type: types.uuid,
		values: [
			"'00000000-0000-0000-0000-000000000000'",
			"'00000000-0000-0000-0000-000000000001'",
			"'ffffffff-ffff-ffff-ffff-ffffffffffff'",
			"'a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11'",
			"'10000000-0000-0000-0000-000000000000'",
			"'01000000-0000-0000-0000-000000000000'"
		]
	},
	text: {
		sql: "text", scalar: wildcardText,
		type: types.text,
		values: ["'a'", "'a '", "'\"q\"'", "'b\\c'", "'é'", "'1'"]
	},
	bytes: {
		sql: "bytea", scalar: plainBytes,
		type: types.bytea,
		values: ["'\\x00'", "'\\x0000'", "'\\xff'", "'\\x'", "'\\x0a'", "'\\x5c'"]
	},
	sha256: {
		sql: "bytea", scalar: plainType("sha256"),
		type: types.bytea,
		values: Arr.map(["00", "01", "10", "ff", "5c", "22"], (b) => `'\\x${Str.repeat(32)(b)}'`)
	},
	code: { sql: "int2", scalar: plainType("int2"), type: types.smallint, values: ["0", "1", "2", "3", "4", "5"] },
	numeric: {
		sql: "numeric", scalar: numericOwnLimits,
		type: types.numeric,
		values: ["1.0", "1.5", "-0.25", "100", "0", "123456789.123456789"]
	},
	date: {
		sql: "date", scalar: plainType("date"),
		type: types.date,
		values: ["'2000-01-01'", "'1999-12-31'", "'infinity'", "'-infinity'", "'2026-12-13'", "'4713-01-01 BC'"]
	},
	money: {
		sql: "money", scalar: plainType("money"),
		type: types.money,
		values: ["0", "1", "-1", "1000000", "0.01", "92233720368547758.07"]
	},
	float8: {
		sql: "float8", scalar: plainType("float8"),
		type: types.double,
		values: ["0", "'NaN'", "'Infinity'", "'-Infinity'", "1.5", "1e-300"]
	}
} as const satisfies Partial<
	Record<
		Carrier,
		{
			readonly sql: string
			readonly scalar: ScalarType
			readonly type: TypeRef
			readonly values: ReadonlyArray<string>
		}
	>
>

type KeyType = keyof typeof keyTypes

const keyTypeNames = Rec.keys(keyTypes)

export interface VisibleCase {
	readonly kind: "inserted" | "refilled"
	readonly keyType: KeyType
	readonly documents: number
	readonly keys: ReadonlyArray<KeyCase>
	/** Whether each inserted key's twin also credits it to every document before its own, as a twin keyed by
	 * (document, key) may: the map must keep its greatest credit. */
	readonly echoes: boolean
}

/**
 * The key (a, x) of the key numbered `key`: a = key mod 3, x its type's key-th value, so every key is distinct. T's
 * rows spell x as written (`stored`); the change's rows and the probes spell an equal value another way (`changed`),
 * where its type admits one: a numeric at a wider scale (1.0 and 1.000), a float's 0 as -0, so a map keyed by a value's
 * text and not its image under equality would miss it.
 */
const keyOf = (c: VisibleCase, key: number, at: "stored" | "changed"): readonly [string, string] => {
	const value = keyTypes[c.keyType].values[key] ?? "0"
	const spelled =
		at === "stored"
			? value
			: c.keyType === "numeric"
				? `${value}::numeric + 0.000`
				: c.keyType === "float8" && value === "0"
					? "'-0'"
					: value
	return [String(key % 3), `(${spelled})::${keyTypes[c.keyType].sql}`]
}

export type VisibleFeature =
	| "an inserted row"
	| "a row written at a later document"
	| "a row withdrawn"
	| "a row changed"
	| "a row withdrawn at document 0"
	| "a refused row beside its stored row"
	| "a key credited twice"
	| "a map measured"
	| `a key of ${KeyType}`

const rowGen: Gen<Row> = (s) => ({ g: s.draw(int(0, 2)), v: s.draw(int(0, 3)) })

const stateGen: Gen<State> = (s) =>
	s.draw(int(0, 1)) === 0 ? { kind: "absent" } : { kind: "present", row: s.draw(rowGen) }

const sameState = (a: State, b: State): boolean =>
	a.kind === "absent"
		? b.kind === "absent"
		: b.kind === "present" && a.row.g === b.row.g && a.row.v === b.row.v

export const visibleGen: Gen<VisibleCase> = (s) => {
	const kind = s.draw(int(0, 1)) === 0 ? "inserted" : "refilled"
	const keyType = keyTypeNames[s.draw(int(0, keyTypeNames.length - 1))] ?? "int4"
	const echoes = s.draw(int(0, 1)) === 1
	const documents = s.draw(int(1, 3))
	const count = s.draw(int(1, 6))
	const keys = Array.from({ length: count }, (_, key): KeyCase => {
		const before = s.draw(stateGen)
		const pick = s.draw(int(0, 2))
		const at = s.draw(int(0, documents - 1))
		if (kind === "inserted") {
			return before.kind === "absent" && pick > 0
				? {
						key,
						before,
						change: { kind: "changed", at, after: { kind: "present", row: s.draw(rowGen) } }
					}
				: { key, before, change: { kind: "kept" } }
		}
		if (pick === 1) {
			const after = s.draw(stateGen)
			return sameState(before, after)
				? { key, before, change: { kind: "kept" } }
				: { key, before, change: { kind: "changed", at, after } }
		}
		if (pick === 2) {
			return { key, before, change: { kind: "refused", at, image: s.draw(rowGen) } }
		}
		return { key, before, change: { kind: "kept" } }
	})
	return { kind, keyType, documents, keys, echoes }
}

/** A key's state at document `d` as the per-call path leaves it: its write's from its document on, else as it stood. */
const stateAt = (k: KeyCase, d: number): State =>
	k.change.kind === "changed" && k.change.at <= d ? k.change.after : k.before

/** A key's state after the apply: what T holds. */
const stateAfter = (k: KeyCase): State => (k.change.kind === "changed" ? k.change.after : k.before)

const documentsOf = (c: VisibleCase): ReadonlyArray<number> =>
	Array.from({ length: c.documents }, (_, d) => d)

/** A map's own header and its alignment, past its entries the measure counts (load/visible.ts entryBytes): a varlena
 * header, a container header, and padding to a 4-byte boundary. */
const mapHeaderBytes = 16

/** A cell of a read's row as text: an int4's number, or a text's string. */
const cell = (row: Readonly<Record<string, unknown>>, column: string): string => {
	const value = row[column]
	assert.ok(typeof value === "number" || typeof value === "string", `the read's ${column}`)
	return `${value}`
}

const notes = (c: VisibleCase, reached: Case<VisibleFeature>): void => {
	reached.note(`a key of ${c.keyType}`)
	for (const k of c.keys) {
		const change = k.change
		if (change.kind === "changed") {
			if (c.kind === "inserted") {
				reached.note("an inserted row")
				if (c.echoes && change.at > 0) {
					reached.note("a key credited twice")
				}
			}
			if (change.at > 0 && change.after.kind === "present") {
				reached.note("a row written at a later document")
			}
			if (k.before.kind === "present") {
				reached.note(change.after.kind === "absent" ? "a row withdrawn" : "a row changed")
				if (change.at === 0) {
					reached.note("a row withdrawn at document 0")
				}
			}
		}
		if (change.kind === "refused" && k.before.kind === "present") {
			reached.note("a refused row beside its stored row")
		}
	}
}

/** The rows `rows` as a VALUES list, each cell a SQL literal's text. */
const values = (rows: ReadonlyArray<ReadonlyArray<string>>): string =>
	Arr.join(
		Arr.map(rows, (r) => `(${Arr.join(r, ", ")})`),
		", "
	)

/**
 * The case's tables built in its schema, then each read of load/visible.ts against the per-call model:
 *
 * - every (document, key) pair probed: the table's row of the key standing at the document (`standsAt`), and of a
 *   relation its change's withdrawn row (`rowsAt` removed) withdrawn past the document, each read at the key, are
 *   together the key's state at that document (`stateAt`), never two rows of one key;
 * - each key's change's written row (`rowsAt` added) is the row the change wrote, credited to the document that wrote it;
 * - the plan reads the change once, in an InitPlan, and by no join or sub-plan beside the table's read.
 */
export const visibleRun = (
	c: VisibleCase,
	held: RolledBack<void>,
	reached: Case<VisibleFeature>
): Effect.Effect<void, SqlError> =>
	Effect.gen(function* () {
		notes(c, reached)
		const schema = yield* held.schema("visible")
		const q = (sql: string) => held.session.query(sql, [])
		const name = (table: string): ObjectName => objectName(schema, table)
		const at = (table: string): string => `${quoteIdent(schema)}.${quoteIdent(table)}`
		yield* q(`CREATE SCHEMA ${quoteIdent(schema)}`)
		const x = keyTypes[c.keyType].sql
		yield* q(
			`CREATE TABLE ${at("t")} (a int4, x ${x}, g int4 NOT NULL, v int4 NOT NULL, PRIMARY KEY (a, x))`
		)
		yield* q(
			`CREATE TABLE ${at("twin")} (load_document int4 NOT NULL, a int4 NOT NULL, x ${x} NOT NULL)`
		)
		yield* q(
			`CREATE TABLE ${at("delta")} (load_document int4 NOT NULL, load_side text NOT NULL, a int4 NOT NULL, x ${x} NOT NULL, g int4 NOT NULL, v int4 NOT NULL)`
		)
		yield* q(
			`CREATE TABLE ${at("probes")} (load_document int4 NOT NULL, k int4 NOT NULL, a int4 NOT NULL, x ${x} NOT NULL)`
		)
		const n = (value: number): string => String(value)
		const stored = Arr.flatMap(c.keys, (k) => {
			const after = stateAfter(k)
			return after.kind === "present" ? [[...keyOf(c, k.key, "stored"), n(after.row.g), n(after.row.v)]] : []
		})
		const twin = Arr.flatMap(c.keys, (k) =>
			k.change.kind === "changed"
				? Arr.map(
						c.echoes ? Array.from({ length: k.change.at + 1 }, (_, d) => d) : [k.change.at],
						(d) => [n(d), ...keyOf(c, k.key, "changed")]
					)
				: []
		)
		const delta = Arr.flatMap(c.keys, (k): ReadonlyArray<ReadonlyArray<string>> => {
			const change = k.change
			switch (change.kind) {
				case "kept":
					return []
				case "refused":
					return [
						[n(change.at), "'refused'", ...keyOf(c, k.key, "changed"), n(change.image.g), n(change.image.v)]
					]
				case "changed":
					return [
						...(change.after.kind === "present"
							? [
									[
										n(change.at),
										"'added'",
										...keyOf(c, k.key, "changed"),
										n(change.after.row.g),
										n(change.after.row.v)
									]
								]
							: []),
						...(k.before.kind === "present"
							? [
									[
										n(change.at),
										"'removed'",
										...keyOf(c, k.key, "changed"),
										n(k.before.row.g),
										n(k.before.row.v)
									]
								]
							: [])
					]
			}
		})
		const documents = documentsOf(c)
		const probes = Arr.flatMap(documents, (d) =>
			Arr.map(c.keys, (k) => [n(d), n(k.key), ...keyOf(c, k.key, "changed")])
		)
		for (const [table, rows] of [
			["t", stored],
			["twin", c.kind === "inserted" ? twin : []],
			["delta", c.kind === "refilled" ? delta : []],
			["probes", probes]
		] as const) {
			if (Arr.isReadonlyArrayNonEmpty(rows)) {
				yield* q(`INSERT INTO ${at(table)} VALUES ${values(rows)}`)
			}
		}
		const base = {
			relation: "T",
			table: name("t"),
			key: [
				canonicalKey("a", plainType("int4"), emptyCodebook),
				canonicalKey("x", keyTypes[c.keyType].scalar, emptyCodebook)
			] as const,
			heading: [
				{ column: "a", type: types.integer },
				{ column: "x", type: keyTypes[c.keyType].type },
				{ column: "g", type: types.integer },
				{ column: "v", type: types.integer }
			] as const
		}
		const w: Visible =
			c.kind === "inserted"
				? { kind: "inserted", ...base, twin: name("twin") }
				: { kind: "refilled", ...base, delta: name("delta") }
		const boundKey = [
			{ column: "a", equals: col("p", "a") },
			{ column: "x", equals: col("p", "x") }
		] as const
		const keyed = (alias: string): Expr =>
			and([eq(col(alias, "a"), col("p", "a")), eq(col(alias, "x"), col("p", "x"))])
		const probed = (
			source: FromSource,
			alias: string,
			on: Expr,
			stands: ReadonlyArray<Expr>
		): string =>
			printStatement(
				select(
					distinctCore(
						[
							target(col("p", "load_document")),
							target(col("p", "k")),
							target(col(alias, "g")),
							target(col(alias, "v")),
							targetAs(
								source.kind === "derived"
									? col(alias, "load_document")
									: lit.int(-1, types.integer),
								"d"
							)
						],
						[
							{
								kind: "joins",
								first: { kind: "table", table: name("probes"), alias: "p" },
								steps: [{ kind: "on", source, on }]
							}
						],
						stands
					)
				)
			)
		const standing = probed({ kind: "table", table: name("t"), alias: "t" }, "t", keyed("t"), [
			standsAt(w, "t", { alias: "p", column: "load_document" })
		])
		const sided = (side: "added" | "removed", stands: ReadonlyArray<Expr>): string =>
			probed(derived(rowsAt(w, side, boundKey), "r", true), "r", lit.bool(true), stands)
		const reads = [
			standing,
			sided("removed", [gt(col("r", "load_document"), col("p", "load_document"))])
		]
		const read: Array<string> = []
		for (const text of reads) {
			const rows = yield* q(text)
			for (const r of rows.rows) {
				read.push(
					Arr.join(
						Arr.map(["load_document", "k", "g", "v"], (c_) => cell(r, c_)),
						":"
					)
				)
			}
		}
		const expected = Arr.flatMap(documents, (d) =>
			Arr.flatMap(c.keys, (k) => {
				const state = stateAt(k, d)
				return state.kind === "present" ? [`${d}:${k.key}:${state.row.g}:${state.row.v}`] : []
			})
		)
		assertThat(
			read,
			setOf(expected),
			"each key's row standing at each document is its state at that document"
		)
		assert.equal(
			Arr.dedupe(Arr.map(read, (r) => Arr.join(Arr.take(Str.split(":")(r), 2), ":"))).length,
			read.length,
			"no key stands twice at a document: the table's row and a withdrawn row of one key never both"
		)
		const added = yield* q(sided("added", []))
		assertThat(
			Arr.dedupe(
				Arr.map(added.rows, (r) =>
					Arr.join(
						Arr.map(["k", "g", "v", "d"], (c_) => cell(r, c_)),
						":"
					)
				)
			),
			setOf(
				Arr.flatMap(c.keys, (k) =>
					k.change.kind === "changed" && k.change.after.kind === "present"
						? [`${k.key}:${k.change.after.row.g}:${k.change.after.row.v}:${k.change.at}`]
						: []
				)
			),
			"the row each key's change wrote, credited to the document that wrote it, read at every document alike"
		)
		if (w.kind === "refilled") {
			for (const side of ["added", "removed"] as const) {
				for (const by of [w.key, [w.key[0]]] as const) {
					const measured = yield* q(
						`SELECT pg_catalog.pg_column_size(${printExpr(sideMap(w, side, by))}) AS held, (SELECT COALESCE(sum(${printExpr(entryBytes(w, (c) => col("load_q", c)))}), 0) FROM ${at("delta")} AS load_q WHERE load_q.load_side = '${side}') AS measured`
					)
					const row = measured.rows[0] ?? {}
					assert.ok(
						Number(cell(row, "held")) <= Number(cell(row, "measured")) + mapHeaderBytes,
						`the ${side} map by ${by.length} key columns holds no more bytes than its rows' measure: ${cell(row, "held")} > ${cell(row, "measured")} + ${mapHeaderBytes}`
					)
					reached.note("a map measured")
				}
			}
		}
		const plan = yield* q(`EXPLAIN (COSTS OFF) ${standing}`)
		const lines = Arr.map(plan.rows, (r) => cell(r, "QUERY PLAN"))
		const text = Arr.join(lines, "\n")
		assert.ok(
			Str.includes("InitPlan")(text) &&
				!Str.includes("SubPlan")(text) &&
				!Str.includes("Anti Join")(text),
			`the change is read once, in an InitPlan, by no join or sub-plan beside the table:\n${text}`
		)
	})
