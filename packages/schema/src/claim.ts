/**
 * The TypeScript API's one type assertion. A row handle is a record over a relation's heading, `{ readonly [K in keyof
 * H]: Expr<H[K]["ty"]> }`, built key by key from the heading at run time: TypeScript cannot type such a record as the
 * homomorphic mapped type it is (Object.fromEntries forgets the keys, and an index write into a generic mapped type is
 * refused), so its one builder states its type here, and nowhere else in the package does a value get told its type.
 * Each value comes from the heading's attribute under its key (value.ts rowOfHeading), so the record holds exactly the
 * heading's keys, each an expression of that attribute's tag.
 */

import type { Expr, Heading, Row, Ty } from "#schema/value.ts"

export const rowOf = <H extends Heading>(
	_heading: H,
	record: Readonly<Record<string, unknown>>
): Row<H> => record as Row<H>

/**
 * The second assertion, of the rule builder (rule.ts): a term built of an atom-shaped binding record reads exactly the
 * variables of its record's values, which the runtime collected (`vars`), and which the record's type names; the
 * checker cannot follow a record's values through Object.entries, so their union is stated here.
 */
export const readingAs = <V extends string, T extends Ty>(e: Expr<T, string>): Expr<T, V> =>
	e as Expr<T, V>

/**
 * The third: a record built key by key from a heading or a projection (the variables of an alias, a projection's
 * tags) is the mapped type over the same keys, which Object.fromEntries forgets.
 */
export const recordAs = <R>(record: Readonly<Record<string, unknown>>): R => record as R
