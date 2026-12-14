/**
 * Gate one's QTI project: the QTI slice (consumers/qti/timeback.schema.ts) unchanged, and the write it omits
 * (next-gate/qti-media.schema.ts). It stands here, above both, since a project's modules are inside its directory.
 */
import type * as g from "@bjornpagen/grizzle"

export default {
	modules: ["consumers/qti/timeback.schema.ts", "next-gate/qti-media.schema.ts"],
	planAdvice: "off"
} satisfies g.Config
