import { Refusal, refuseWith } from "#compiler/core/canonical.ts"
import type { ApproximateGap, RecursionRefusal } from "#compiler/core/causes.ts"
import { recursionRefused } from "#compiler/core/errors.ts"
import type { SourceLoc } from "#compiler/core/loc.ts"

/**
 * A recursion refusal at `loc` (check/recursion). A function declaration, so that control flow knows a call never
 * returns.
 */
export function failRecursion(loc: SourceLoc, cause: RecursionRefusal): never {
	throw new Refusal(recursionRefused(loc, cause))
}

/** An approximate search the checker does not admit, refused at `loc` (ApproximateGap). */
export function refuseApproximate(loc: SourceLoc, gap: ApproximateGap): never {
	return refuseWith({
		_tag: "UnsupportedOperation",
		at: loc,
		capability: { kind: "approximate", gap }
	})
}
