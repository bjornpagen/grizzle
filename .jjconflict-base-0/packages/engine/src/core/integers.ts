/**
 * PostgreSQL's integer bounds: the least and greatest smallint, integer and bigint, one owner for every module that
 * reads them, the wire and the compiler alike.
 */

/**
 * The least smallint.
 *
 * @limitKind published
 * @owner PostgreSQL 19.0
 * @unit a smallint value
 * @scope every smallint value: a column, a parameter, a literal, an endpoint
 * @constraint compile-time constant
 * @source https://github.com/postgres/postgres/blob/REL_19_0/doc/src/sgml/datatype.sgml#L374
 * @quote <entry>-32768 to +32767</entry>
 * @verified 2026-11-20
 */
export const int2Min = -32768

/**
 * The greatest smallint.
 *
 * @limitKind published
 * @owner PostgreSQL 19.0
 * @unit a smallint value
 * @scope every smallint value: a column, a parameter, a literal, an endpoint
 * @constraint compile-time constant
 * @source https://github.com/postgres/postgres/blob/REL_19_0/doc/src/sgml/datatype.sgml#L374
 * @quote <entry>-32768 to +32767</entry>
 * @verified 2026-11-20
 */
export const int2Max = 32767

/**
 * The least integer.
 *
 * @limitKind published
 * @owner PostgreSQL 19.0
 * @unit an integer value
 * @scope every integer value: a column, a parameter, a literal, an endpoint, a range width
 * @constraint compile-time constant
 * @source https://github.com/postgres/postgres/blob/REL_19_0/doc/src/sgml/datatype.sgml#L380
 * @quote <entry>-2147483648 to +2147483647</entry>
 * @verified 2026-11-20
 */
export const int4Min = -2147483648

/**
 * The greatest integer, which is also INT_MAX, a C int's greatest value: PostgreSQL's integer is its int32, and a C
 * int is 32 bits on every platform it builds on.
 *
 * @limitKind published
 * @owner PostgreSQL 19.0
 * @unit an integer value
 * @scope every integer value: a column, a parameter, a literal, an endpoint, a range width
 * @constraint compile-time constant
 * @source https://github.com/postgres/postgres/blob/REL_19_0/doc/src/sgml/datatype.sgml#L380
 * @quote <entry>-2147483648 to +2147483647</entry>
 * @verified 2026-11-20
 */
export const int4Max = 2147483647

/**
 * The least bigint, and money's least count of minor units.
 *
 * @limitKind published
 * @owner PostgreSQL 19.0
 * @unit a bigint value
 * @scope every bigint value and every money count of minor units, a row count included
 * @constraint compile-time constant
 * @source https://github.com/postgres/postgres/blob/REL_19_0/doc/src/sgml/datatype.sgml#L386
 * @quote <entry>-9223372036854775808 to +9223372036854775807</entry>
 * @verified 2026-11-20
 */
export const int8Min = -9223372036854775808n

/**
 * The greatest bigint, and money's greatest count of minor units.
 *
 * @limitKind published
 * @owner PostgreSQL 19.0
 * @unit a bigint value
 * @scope every bigint value and every money count of minor units, a row count included
 * @constraint compile-time constant
 * @source https://github.com/postgres/postgres/blob/REL_19_0/doc/src/sgml/datatype.sgml#L386
 * @quote <entry>-9223372036854775808 to +9223372036854775807</entry>
 * @verified 2026-11-20
 */
export const int8Max = 9223372036854775807n
