/**
 * The TypeScript API's one type assertion. A row handle is a record over a relation's heading, `{ readonly [K in keyof
 * H]: Expr<H[K]["ty"]> }`, built key by key from the heading at run time: TypeScript cannot type such a record as the
 * homomorphic mapped type it is (Object.fromEntries forgets the keys, and an index write into a generic mapped type is
 * refused), so its one builder states its type here, and nowhere else in the package does a value get told its type.
 * Each value comes from the heading's attribute under its key (value.ts rowOfHeading), so the record holds exactly the
 * heading's keys, each an expression of that attribute's tag.
 */

import type { ParamHeading, Row } from "#schema/value.ts"

export const rowOf = <H extends ParamHeading>(
	_heading: H,
	record: Readonly<Record<string, unknown>>
): Row<H> => record as Row<H>
