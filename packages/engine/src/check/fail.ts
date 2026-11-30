import { Refusal } from "#compiler/core/canonical.ts"
import type { RecursionRefusal } from "#compiler/core/causes.ts"
import { CompileError, type CompileReason, recursionRefused } from "#compiler/core/errors.ts"
import { SourceLoc } from "#compiler/core/loc.ts"

/** A refusal for `reason`, a reason with facts beyond a sentence. A function declaration, as core/canonical.ts refuse is. */
export function failWith(reason: CompileReason): never {
	throw new Refusal(CompileError.make(reason))
}

/**
 * A recursion refusal at `loc` (check/recursion). A function declaration, so that control flow knows a call never
 * returns.
 */
export function failRecursion(loc: SourceLoc, cause: RecursionRefusal): never {
	throw new Refusal(recursionRefused(loc, cause))
}

export const rootLoc = (label: string): SourceLoc => SourceLoc(label, [])
