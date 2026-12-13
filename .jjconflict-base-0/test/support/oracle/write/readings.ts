/**
 * A value as one text that tells apart everything a reading of the write oracle compares exactly: -0 from 0, a bigint
 * from a number, a string from its spelling as a number, an array's order, a record's fields in code point order of
 * their names, a date by its instant; and of an error, its tag and its fields but its stack.
 */
import { defect } from "@bjornpagen/grizzle-text/base/invariant"
import { Array as Arr, Order, Predicate, Record as Rec } from "effect"
import { isRecord } from "#compiler/core/record.ts"
import { jsonText } from "#compiler/core/trusted.ts"

/** `value` as one text (see the header). */
export const canonical = (value: unknown): string => {
	if (typeof value === "number") {
		return Object.is(value, -0) ? "-0" : String(value)
	}
	if (typeof value === "bigint") {
		return `${String(value)}n`
	}
	if (typeof value === "string") {
		return jsonText(value)
	}
	if (value === null || value === undefined || typeof value === "boolean") {
		return String(value)
	}
	if (Arr.isArray(value)) {
		return `[${Arr.join(Arr.map(value, canonical), ",")}]`
	}
	if (Predicate.isUint8Array(value)) {
		return `bytes:${Buffer.from(value).toString("hex")}`
	}
	if (Predicate.isDate(value)) {
		return `date:${String(value.getTime())}`
	}
	if (isRecord(value)) {
		const record = value
		const error = Predicate.isError(value)
		const keys = Arr.sort(
			Arr.filter(Rec.keys(record), (k) => !error || k !== "stack"),
			Order.String
		)
		const tag = "_tag" in record ? String(record["_tag"]) : ""
		return `${tag}{${Arr.join(
			Arr.map(keys, (k) => `${jsonText(k)}:${canonical(record[k])}`),
			","
		)}}`
	}
	return defect(`an outcome holds data, never a ${typeof value}`)
}
