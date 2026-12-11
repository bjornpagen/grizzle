/**
 * The flights' fence a unit test's compiled write takes first (physical/ddl/flights.ts bracketName), named through the
 * door in the schema every unit compile names its tables in: no unit test runs a flight, so which table it locks is no
 * fact any of them reads.
 */
import { bracketName } from "#compiler/physical/ddl/flights.ts"
import type { ObjectName } from "#compiler/sql/ast.ts"

/** The fence of a unit test's flights (see the header). */
export const unitBracket: ObjectName = Object.freeze(bracketName("grizzle"))
