/** What the property of table-storage.test.ts reads: each case's versions, and its table's storage as installed. */

import { assert } from "@bjornpagen/testing/assert"
import { element, type Gen } from "@bjornpagen/testing/gen"
import { Array as Arr, Effect, Option } from "effect"
import { bytea, int4 } from "#compiler/public/fields.ts"
import { mutable, relation, schema, unit } from "#compiler/public/schema.ts"
import { migrated } from "#test/support/installed.ts"
import { parsedName } from "#test/support/kernel/naming.ts"
import { noDeclarations } from "#test/support/migrate/kit.ts"
import { Substrate } from "#test/support/substrate/substrate.ts"

/** T's row: fixed-width fields alone, or with a varlena beside them, its note, bytes of no bound. */
type Row = "fixed" | "varlena"

/** One version of T: immutable, or mutable in the unit of its sitting (no write updates it in place), and its row. */
interface Version {
	readonly kind: "immutable" | "mutable"
	readonly row: Row
}

/** T of fixed-width fields. */
const Fixed = relation("T", { sitting: int4, n: int4 }, ["sitting"])

/** T with a varlena beside them. */
const Noted = relation("T", { sitting: int4, n: int4, note: bytea }, ["sitting"])

/** T's schema at version `v`: its relation by its row, mutable or not. */
const schemaOf = (v: Version) => (name: string) => {
	switch (v.row) {
		case "fixed":
			return v.kind === "immutable"
				? schema(name, [Fixed], [])
				: schema(name, [Fixed], [mutable(Fixed), unit("Sitting", { sitting: int4 }, "keyed")])
		case "varlena":
			return v.kind === "immutable"
				? schema(name, [Noted], [])
				: schema(name, [Noted], [mutable(Noted), unit("Sitting", { sitting: int4 }, "keyed")])
	}
}

/** A case: the versions T is installed and migrated through, in order. */
interface StorageCase {
	readonly versions: Arr.NonEmptyReadonlyArray<Version>
}

const immutableFixed: Version = { kind: "immutable", row: "fixed" }
const immutableVarlena: Version = { kind: "immutable", row: "varlena" }
const mutableFixed: Version = { kind: "mutable", row: "fixed" }
const mutableVarlena: Version = { kind: "mutable", row: "varlena" }

/** Every case: each kind and row installed, and each migration that adds, changes or removes T's storage object. */
export const storageCases: Arr.NonEmptyReadonlyArray<StorageCase> = [
	{ versions: [immutableVarlena] },
	{ versions: [immutableFixed] },
	{ versions: [mutableFixed] },
	{ versions: [mutableVarlena] },
	{ versions: [immutableVarlena, immutableFixed] },
	{ versions: [immutableFixed, immutableVarlena] },
	{ versions: [immutableFixed, mutableFixed] },
	{ versions: [immutableVarlena, mutableVarlena] },
	{ versions: [mutableFixed, immutableFixed] }
]

export const storageGen: Gen<StorageCase> = (s) => s.draw(element(storageCases))

/** The feature a case notes: its versions, in order. */
export const featureOf = (c: StorageCase): string =>
	`T installed as ${Arr.join(
		Arr.map(c.versions, (v) => `${v.kind} with a ${v.row} row`),
		", then migrated to "
	)}`

/** T's storage as pg_class holds it: its table's options, and its TOAST table's, where it has one. */
type Toast = { readonly kind: "none" } | { readonly kind: "held"; readonly options: string }

interface Stored {
	readonly table: string
	readonly toast: Toast
}

/** A table's or TOAST table's options of none (reloptions NULL). */
const noOptions = "none"

/** autovacuum_freeze_min_age = 0, as pg_class records it. */
const frozen = "{autovacuum_freeze_min_age=0}"

/**
 * What a case's last version states of T's storage (physical/ddl/fill.ts addTableStorage): an immutable T freezes at
 * its first vacuum on its table, and on its TOAST table where its row holds a varlena; a mutable T no write updates in
 * place states nothing. PostgreSQL makes the TOAST table with the first varlena column and keeps it after the column is
 * dropped, so it stands wherever any version held one, holding no parameter the last version does not state.
 */
const expected = (c: StorageCase): Stored => {
	const last = Arr.lastNonEmpty(c.versions)
	const toastStands = Arr.some(c.versions, (v) => v.row === "varlena")
	const toastOptions = last.kind === "immutable" && last.row === "varlena" ? frozen : noOptions
	return {
		table: last.kind === "immutable" ? frozen : noOptions,
		toast: toastStands ? { kind: "held", options: toastOptions } : { kind: "none" }
	}
}

/** The review of a note added to T, a table of no row: its placeholder's value, which backfills nothing. */
const noteAdded = { kind: "values", value: () => "''::pg_catalog.bytea" } as const

/**
 * T installed through each version of `c` in turn, each migration drafted from the one before, a note dropped as
 * `grizzle generate --drop T.note` declares it; then its storage.
 */
export const storedAfter = (c: StorageCase) =>
	Effect.gen(function* () {
		const [first, ...later] = c.versions
		const at = (version: number): Option.Option<readonly [Version, Version]> =>
			Option.zipWith(
				Arr.get(c.versions, version - 1),
				Arr.get(c.versions, version),
				(before, after) => [before, after] as const
			)
		const m = yield* migrated({
			label: "table_storage",
			schemaName: { kind: "unique" },
			first: (name) => ({ schema: schemaOf(first)(name), logins: [] }),
			later: Arr.map(later, (v) => (name: string) => ({ schema: schemaOf(v)(name), logins: [] })),
			apply: noteAdded,
			declared: (version) =>
				Option.match(at(version), {
					onNone: () => noDeclarations,
					onSome: ([before, after]) =>
						before.row === "varlena" && after.row === "fixed"
							? {
									...noDeclarations,
									drops: [{ kind: "field", relation: parsedName("T"), field: parsedName("note") }]
								}
							: noDeclarations
				}),
			observe: Option.none()
		})
		const t = m.names.relation("T")
		const substrate = yield* Substrate
		const rows = yield* substrate.admin.queryValues(
			"SELECT coalesce(c.reloptions::text, 'none'), CASE WHEN c.reltoastrelid <> 0 THEN coalesce(x.reloptions::text, 'none') END FROM pg_catalog.pg_class AS c JOIN pg_catalog.pg_namespace AS n ON n.oid = c.relnamespace LEFT JOIN pg_catalog.pg_class AS x ON x.oid = c.reltoastrelid WHERE n.nspname = $1::text AND c.relname = $2::text",
			[t.schema, t.name]
		)
		assert.equal(rows.length, 1, "T's table stands once")
		const [table, toastOptions] = rows[0] ?? []
		const stored: Stored = {
			table: String(table),
			toast:
				typeof toastOptions === "string"
					? { kind: "held", options: toastOptions }
					: { kind: "none" }
		}
		assert.deepEqual(stored, expected(c), `T's storage after ${featureOf(c)}`)
	})
