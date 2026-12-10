import type { LiteralDesc } from "#compiler/ir/desc.ts"
import { readUntypedLiteral } from "#compiler/scalar/literal.ts"
import { describeFault } from "#compiler/scalar/values/fault.ts"
import { malformed } from "#compiler/schema/protocol.ts"

/**
 * A literal with no descriptor to adopt: an operand of a term whose type this package does not know (a scalar
 * expression of another package), read by its host kind alone (scalar/literal.ts readUntypedLiteral); the checker types it
 * against the term it meets. A value of no literal's host kind is refused at `label`.
 */
export const untypedLiteral = (value: unknown, label: string): LiteralDesc => {
	const literal = readUntypedLiteral(value)
	if (!literal.ok) {
		throw malformed(label, describeFault(literal.error))
	}
	return literal.value
}
