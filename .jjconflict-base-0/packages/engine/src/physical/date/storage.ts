import { identity } from "#compiler/core/identity.ts"
import { firstCalendarDate, lastCalendarDate } from "#compiler/ir/date.ts"
import { baseOf, type ScalarType } from "#compiler/ir/scalar.ts"
import type { ValueCheck } from "#compiler/physical/ddl/value-check.ts"
import type { Expr } from "#compiler/sql/ast.ts"
import { lit, types } from "#compiler/sql/build.ts"

/**
 * A date's range check, a storage form (physical/ddl/value-check.ts StorageForm).
 *
 * `date` is PostgreSQL's date, a plain scalar, whose column is `pg_catalog.date NOT NULL`. PostgreSQL's date holds
 * the infinities, the days before the common era and the years past 9999, none of which a CalendarDate spells, so the
 * column carries the named CHECK of the days a CalendarDate spells:
 *
 *     CONSTRAINT "__event_day_range_<digest>"
 *       CHECK (("day" BETWEEN '0001-01-01'::date AND '9999-12-31'::date) IS TRUE)
 *
 * A variant's arm field of a date is held to the same days by its variant's domain (physical/ddl/variants.ts). The
 * codec's host boundary admits a CalendarDate alone, so it refuses only a direct writer. Its name is the naming door's
 * hashed dateCheck. A range over dates holds its endpoints in the same range by its shape check
 * (physical/range/storage.ts).
 */
export const dateRange = (type: ScalarType): ReadonlyArray<ValueCheck> =>
	baseOf(type).carrier === "date" ? [dateCheck] : []

const dateCheck: ValueCheck = {
	generationProves: false,
	named: identity.dateCheck,
	predicate: (value: Expr): Expr => ({
		kind: "between",
		expr: value,
		low: lit.text(firstCalendarDate, types.date),
		high: lit.text(lastCalendarDate, types.date),
		not: false
	}),
	reason: {
		kind: "type",
		of: (relation: string, field: string): string =>
			`the days a CalendarDate spells of ${relation}.${field}: ${firstCalendarDate} to ${lastCalendarDate}`
	}
}
