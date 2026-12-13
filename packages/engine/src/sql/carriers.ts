/**
 * How a statement names a write program's carrier (write/carriers/carriers.ts): the transaction-local settings its
 * columns travel in, and the rows a statement reads of them. A carrier is no object of the session: its name is a
 * setting's, and every statement that reads or fills it reads or writes its settings by that name, as a literal, so the
 * statement's text is its program's alone. A load, whose rows already stand in its session's tables, holds each carrier
 * in a table of its session instead (`carrierTable`, sql/ast.ts CarrierTable), which its statements fill and read.
 */
import { defect, defined } from "@bjornpagen/grizzle-text/base/invariant"
import { isNonEmpty, mapNonEmpty } from "@bjornpagen/grizzle-text/base/nonempty"
import { artifactFormat } from "#compiler/core/format-version.ts"
import type { TypeRef } from "#compiler/core/literal.ts"
import { sha256Base32 } from "#compiler/core/sha256.ts"
import { wellFormed } from "#compiler/core/text.ts"
import type {
	CarrierTable,
	ColumnDefinition,
	Expr,
	FromSource,
	StageKind
} from "#compiler/sql/ast.ts"
import { stageTypeRef } from "#compiler/sql/ast.ts"
import {
	arrays,
	call,
	cast,
	col,
	core,
	derived,
	lit,
	operandSelect,
	sameTypeRef,
	targetAs,
	types
} from "#compiler/sql/build.ts"
import { type CarrierName, carrierName, carrierPrefix } from "#compiler/sql/naming.ts"
import { printStageHeading } from "#compiler/sql/print.ts"

/** The namespace of a carrier's settings: grizzle's own custom settings, beside grizzle.claims (sql/print.ts). */
const carrierSettings = "grizzle."

/**
 * The transaction-local setting a carrier's column travels in, `grizzle.<carrier>_<column>`; of a carrier of no
 * column, `grizzle.<carrier>`, its count of rows, 0 or 1, the unit relation's. A carrier's name starts with `__`, so no
 * setting of a carrier is grizzle.claims.
 */
export const carrierSetting = (carrier: CarrierName, column: string | undefined): string =>
	`${carrierSettings}${carrier}${column === undefined ? "" : `_${column}`}`

/**
 * The carrier whose setting `setting` is (`carrierSetting`), none for any other: how a reading of a statement finds the
 * carriers it reads and fills, by the settings its current_setting and set_config calls name
 * (test/support/carrier-reads.ts).
 */
export const settingCarrier = (setting: string): CarrierName | undefined => {
	const prefix = `${carrierSettings}${carrierPrefix}`
	if (!setting.startsWith(prefix)) {
		return undefined
	}
	const [ordinal, column, ...rest] = setting.slice(prefix.length).split("_")
	return decimal(ordinal) &&
		rest.length === 0 &&
		(column === undefined || (column.startsWith("c") && decimal(column.slice(1))))
		? carrierName(Number(ordinal))
		: undefined
}

/** Whether `text` is one or more decimal digits. */
const decimal = (text: string | undefined): text is string =>
	text !== undefined && text.length > 0 && Array.from(text).every((c) => c >= "0" && c <= "9")

/**
 * The array type every carrier column is read through: text[], each element its value's own output text, which the
 * reader casts into the column's type (sql/print.ts printSettingRows). An array of any type reads as text[] element by
 * element exactly as its output wrote it, and a text[]'s unnest returns no composite a function scan would expand into
 * its attributes, as an array of a variant's composite would.
 */
const textArray: TypeRef = {
	kind: "builtin",
	name: "text",
	array: true
}

/** The value of a carrier's setting, as the transaction holds it. */
const settingValue = (carrier: CarrierName, column: string | undefined): Expr =>
	call("current_setting", [lit.text(carrierSetting(carrier, column), types.text)])

/**
 * The type each element of a carrier column of `definition` travels as: its own, but a set's bit(n), which travels as
 * bit varying, no array of a bit(n) being a type grizzle names (sql/ast.ts TypeRef), and is read back cast to its
 * bit(n), its one length (sql/print.ts printUnnested).
 */
export const travelling = (definition: ColumnDefinition): TypeRef => {
	const type = definition.type
	return type.kind === "builtin" && type.name === "bit" ? types.varbit : type
}

/** The array type a carrier column of `definition` travels as: its elements' (`travelling`). */
export const travellingArray = (definition: ColumnDefinition): TypeRef => {
	const type = travelling(definition)
	switch (type.kind) {
		case "named":
			return { ...type, array: true }
		case "builtin":
			return type.name === "bit"
				? defect("a set's bit(n) travels as bit varying")
				: { ...type, array: true }
	}
}

/**
 * The rows of the carrier `carrier`, whose columns are `columns`, as a statement reads them under `alias`: each
 * column's setting read as an array of its type, the arrays unnested in lockstep, one row per index, each column under
 * its own name; of a carrier of no column, one row of no column per row its count holds, a set, since every fill of a
 * carrier is one (write/carriers/carriers.ts memberRows) and a set of no column holds one row at most. The one way a
 * statement reads a carrier.
 */
export const carrierReading = (
	carrier: CarrierName,
	columns: ReadonlyArray<ColumnDefinition>,
	alias: string
): FromSource => {
	if (!isNonEmpty(columns)) {
		return {
			kind: "function",
			call: call("generate_series", [
				lit.int(1, types.bigint),
				cast(settingValue(carrier, undefined), types.bigint)
			]),
			alias,
			columns: { kind: "named", names: [], ordinality: false },
			lateral: false,
			rows: "set"
		}
	}
	return arrays(
		{
			kind: "setting",
			columns: mapNonEmpty(columns, (c) => ({
				definition: { name: c.name, type: c.type, collation: c.collation },
				array: cast(settingValue(carrier, c.name), textArray)
			}))
		},
		alias
	)
}

/**
 * The name of the setting `value` reads (`settingValue`): `current_setting('<name>')`, bare or cast to a carrier's
 * array or count type; none for any other expression.
 */
export const settingRead = (value: Expr): string | undefined => {
	const read = value.kind === "cast" ? value.expr : value
	if (read.kind !== "call" || read.fn.kind !== "builtin" || read.fn.name !== "current_setting") {
		return undefined
	}
	const [name] = read.args
	return name?.kind === "literal" && name.value.kind === "text" ? name.value.value : undefined
}

/** A statement's read of a carrier (`carrierReadOf`): the carrier, the columns it reads, and its alias. */
export interface CarrierRead {
	readonly carrier: CarrierName
	readonly columns: ReadonlyArray<ColumnDefinition>
	readonly alias: string
}

/**
 * The carrier a statement reads through `source` and the columns it reads it as, each under its column's name, under
 * the source's alias: the inverse of `carrierReading`, a function scan of its count for a carrier of no column, an
 * arrays source of its settings for one of columns; none for any other source, a setting's that is no carrier's among
 * them.
 */
export const carrierReadOf = (source: FromSource): CarrierRead | undefined => {
	if (source.kind === "function") {
		const fn = source.call
		const [first, count] = fn.args
		const setting =
			fn.fn.kind === "builtin" &&
			fn.fn.name === "generate_series" &&
			first !== undefined &&
			count !== undefined
				? settingRead(count)
				: undefined
		const carrier = setting === undefined ? undefined : settingCarrier(setting)
		return carrier !== undefined && setting === carrierSetting(carrier, undefined)
			? { carrier, columns: [], alias: source.alias }
			: undefined
	}
	if (source.kind !== "arrays" || source.source.kind !== "setting") {
		return undefined
	}
	const columns = source.source.columns
	const settings = columns.map((c) => settingRead(c.array))
	const [first] = settings
	const carrier = first === undefined ? undefined : settingCarrier(first)
	if (carrier === undefined) {
		return undefined
	}
	return columns.every(
		(c, i) => settings[i] === carrierSetting(carrier, c.definition.name)
	)
		? { carrier, columns: columns.map((c) => c.definition), alias: source.alias }
		: defect(`a read of carrier ${carrier} reads each of its columns by that column's setting`)
}

/**
 * The table a load holds the carrier `carrier` in, of `columns` (sql/ast.ts CarrierTable):
 * `grizzle_c_<digest>`, the digest of the artifact format, the carrier's name and each column's kind, so two programs'
 * carriers of one ordinal but other columns, whose loads one session may run, are two tables, and a table its session
 * created for another load of the same carrier and columns is this one.
 */
export const carrierTable = (
	carrier: CarrierName,
	columns: ReadonlyArray<{ readonly name: string; readonly kind: StageKind }>
): CarrierTable => {
	const kinds = columns.map((c) => c.kind)
	const heading = isNonEmpty(kinds) ? printStageHeading(kinds) : ""
	return {
		name: `grizzle_c_${sha256Base32(wellFormed(`${artifactFormat}\n${carrier}\n${heading}`))}`,
		columns
	}
}

/**
 * The rows of the carrier held in `table` as a statement reads them under `alias`, each column as `columns` defines it
 * (CarrierRead):
 * `(SELECT <table>.<column>::<its type>, ... FROM pg_temp.<table>) AS <alias>`, a column cast only where the table
 * holds it at another type than its definition's (a variant's row, held as its text); of a carrier of no column, its
 * table's rows of no column. The one way a load's statement reads a carrier (`carrierReading`'s, in a load).
 */
export const carrierTableReading = (
	table: CarrierTable,
	columns: ReadonlyArray<ColumnDefinition>,
	alias: string
): FromSource => {
	const scan = `${alias}_t`
	const targets = columns.map((c) => {
		const held = defined(
			table.columns.find((t) => t.name === c.name),
			`the column ${c.name} of carrier table ${table.name}`
		)
		const column = col(scan, c.name)
		return targetAs(
			sameTypeRef(stageTypeRef(held.kind.type), c.type) ? column : cast(column, c.type),
			c.name
		)
	})
	return derived(
		operandSelect(
			core(
				targets,
				[{ kind: "table", table: { schema: "pg_temp", name: table.name }, alias: scan }],
				[]
			)
		),
		alias,
		false
	)
}
