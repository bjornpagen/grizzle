import { defined } from "@bjornpagen/grizzle-text/base/invariant"
import { mapNonEmpty, sortNonEmpty } from "@bjornpagen/grizzle-text/base/nonempty"
import { identity } from "#compiler/core/identity.ts"
import { codeOf } from "#compiler/ir/codes.ts"
import { baseOf, type ScalarType } from "#compiler/ir/scalar.ts"
import type { ValueCheck, ValueCheckContext } from "#compiler/physical/ddl/value-check.ts"
import type { Expr } from "#compiler/sql/ast.ts"
import { isIn, lit, types } from "#compiler/sql/build.ts"

/**
 * A closed id's subset check, a storage form (physical/ddl/value-check.ts StorageForm).
 *
 * closedId(R, { only }) or closedId(R, { except }) holds a subset S of R's handles (ir/scalar.ts CodeType `only`). Its
 * column is the roster's domain, which holds every live code of R, so the column, and a variant's arm field of it, carries
 * the named CHECK of S's codes in the installation's codes, in code order, `value IN (<the subset's codes>)`, so a
 * rename, which keeps each code and may reorder an unordered roster's handles and so S's, leaves it as it was:
 *
 *     CONSTRAINT "__open_attribute_subset_class_<digest>" CHECK ("class" IN (3, 5, 8))
 *
 * The codec's host boundary admits a handle of S alone (scalar/values/identity.ts), so it refuses only a direct writer.
 * Its name is the naming door's hashed subsetCheck. A generated field, and a key generation, carries none: the analysis
 * admits a generation only of a type within the field's subset (analysis/schema.ts generatedTypeRule, ir/scalar.ts
 * subsetWithin), and a term's subset is a proof: a field's read of its CHECK or its generation, a variant's tag of its
 * domain's CHECK, a literal of its own handle, an operation of its operands', and no cast narrows one, so PostgreSQL
 * computes, and a key generation's row CHECK holds, a value of the subset alone.
 */
export const closedSubset = (
	type: ScalarType,
	cx: ValueCheckContext
): ReadonlyArray<ValueCheck> => {
	const base = baseOf(type)
	if (base.carrier !== "code" || base.only === undefined) {
		return []
	}
	const { roster, only } = base
	const codec = defined(
		cx.names.codes.rosters.get(roster.closed),
		"the codebook holds every roster"
	)
	const codes = mapNonEmpty(
		sortNonEmpty(
			mapNonEmpty(only, (handle) => codeOf(codec, handle)),
			(a, b) => a - b
		),
		(code) => lit.int(code, types.smallint)
	)
	return [
		{
			generationProves: true,
			named: identity.subsetCheck,
			predicate: (value: Expr): Expr => isIn(value, codes),
			reason: {
				kind: "type",
				of: (relation: string, field: string): string =>
					`the handles of ${roster.closed} ${relation}.${field} holds: ${only.join(", ")}`
			}
		}
	]
}
