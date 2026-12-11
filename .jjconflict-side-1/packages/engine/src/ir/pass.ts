import type * as Result from "@bjornpagen/grizzle-text/base/result"
import type { CompileError } from "#compiler/core/errors.ts"
import type { Certificate } from "#compiler/ir/certificate.ts"
import type { EvidenceCatalog, TemplateContext } from "#compiler/ir/evidence.ts"

/** What a pass runs in: the evidence context the artifact is compiled for and the catalog its proofs resolve through. */
export interface PassContext {
	readonly evidenceContext: TemplateContext
	/** The installed constraints behind declared keys and containments, named as ownership installs them. */
	readonly catalog: EvidenceCatalog
}

/** What a pass delivers: its output, and the certificates of the rewrites and placements it made, in the order made. */
export interface Certified<O> {
	readonly value: O
	readonly certificates: ReadonlyArray<Certificate>
}

/**
 * Passes and their context.
 *
 * A pass is a pure function from its input to a Result: passes never throw, and a pass's certificates are part of what
 * it delivers (Certified), which the pipeline joins as it composes passes, so no pass writes into a log beside its
 * value. Each pass terminates by its construction: one traversal, or rewrites each lowering a potential; there is no
 * unrestricted rewrite loop. The context is the optimized pipeline's: the evidence context the artifact is compiled
 * for, and the evidence catalog its proofs resolve declared keys and containments through. Every pass reads the one
 * catalog of its compilation, so no pass can prove over constraints named another way. The conservative lowering is no
 * pass: it runs outside any context, deduplicates at every set boundary and records no certificate.
 */
export interface Pass<I, O> {
	readonly name: string
	readonly run: (input: I, ctx: PassContext) => Result.Result<Certified<O>, CompileError>
}

/** A fresh context for one compilation. */
export const makePassContext = (input: {
	readonly evidenceContext: TemplateContext
	readonly catalog: EvidenceCatalog
}): PassContext => ({
	evidenceContext: input.evidenceContext,
	catalog: input.catalog
})
