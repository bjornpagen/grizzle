/**
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
 * The TypeScript API's one type assertion. A row handle is a record over a relation's heading, `{ readonly [K in keyof
 * H]: Expr<H[K]["ty"]> }`, built key by key from the heading at run time: TypeScript cannot type such a record as the
 * homomorphic mapped type it is (Object.fromEntries forgets the keys, and an index write into a generic mapped type is
 * refused), so its one builder states its type here, and nowhere else in the package does a value get told its type.
 * Each value comes from the heading's attribute under its key (value.ts rowOfHeading), so the record holds exactly the
 * heading's keys, each an expression of that attribute's tag.
 */

import type { Heading, Row } from "#schema/value.ts"
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
 * The TypeScript API's type assertions, in one module. A row handle is a record over a relation's heading, `{ readonly
 * [K in keyof H]: Field<H[K]["ty"], K> }`, built key by key from the heading at run time: TypeScript cannot type such a
 * record as the homomorphic mapped type it is (Object.fromEntries forgets the keys, and an index write into a generic
 * mapped type is refused), so its one builder states its type here, and nowhere else in the package does a value get
 * told its type. Each value comes from the heading's attribute under its key (value.ts rowOfHeading), so the record
 * holds exactly the heading's keys, each a field of that attribute's tag.
 */

import type { Aggregate } from "#schema/rule.ts"
import type { Expr, Heading, Row, Ty } from "#schema/value.ts"
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

export const rowOf = <H extends Heading>(
	_heading: H,
	record: Readonly<Record<string, unknown>>
): Row<H> => record as Row<H>
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
<<<<<<< a08920ef0bad929cc10bf5a30cebfdd0ba26929c
=======
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162

/**
 * The second assertion, of the rule builder (rule.ts) and of calls: a term built of a binding or argument record reads
 * exactly the variables of its record's values, which the runtime collected (`vars`), and which the record's type
 * names; the checker cannot follow a record's values through Object.entries, so their union is stated here.
 */
export const readingAs = <V extends string, T extends Ty>(e: Expr<T, string>): Expr<T, V> =>
	e as Expr<T, V>

/** The same, of a list of terms: a call source's arguments. */
export const allReadingAs = <V extends string>(
	es: ReadonlyArray<Expr<Ty, string>>
): ReadonlyArray<Expr<Ty, V>> => es as ReadonlyArray<Expr<Ty, V>>

/**
 * The third: a record or tuple built entry by entry from a heading, a projection or a list (the variables of an alias,
 * a projection's tags, a side's terms' tags) is the mapped type over the same keys, which Object.fromEntries and
 * Array.map forget.
 */
export const recordAs = <R>(record: object): R => record as R

/**
 * The fourth: a catalogue function's result (index.ts `apply`) is of the tag its TypeScript signature computes (the
 * registry's result type, ArithResult, WidthOf), which the function also computes at run time from its arguments'
 * tags; a signature generic in its arguments' tags cannot see that the two computations agree, so it is stated here.
 */
export const resultAs = <T extends Ty, V extends string>(e: Expr<Ty, string>): Expr<T, V> =>
	e as Expr<T, V>

/**
 * The fifth, the fourth's of an aggregate (rule.ts): its result is of the tag SumOf or MeanOf computes from its
 * argument's, which the builder also computes at run time, and it reads its argument's variables.
 */
export const aggregateAs = <T extends Ty, V extends string>(
	a: Aggregate<Ty, string>
): Aggregate<T, V> => a as Aggregate<T, V>
<<<<<<< 7302e87a2fb5754c209b2c533af49111ab90f3fa
<<<<<<< ecb6678cde7ac73e2db0a83dc2876d5d94fbcc15
<<<<<<< 1ec2f3b2f0d26eeaab7994f431a90588a74d0aea
>>>>>>> 69f226d38567ce179ec6f2af1c6a45fcb2c1a3f9
=======
>>>>>>> e374a2eaecbb7dca8eba873a135a7a464ed65ad4
=======
>>>>>>> 5f74a32555b0a9f653d47f8fe38a8e4405a66395
=======
>>>>>>> 0e1af31609ec9e077ff51f8009dc405b67aee162
