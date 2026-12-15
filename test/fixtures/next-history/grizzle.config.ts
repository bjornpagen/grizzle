/** The crossing's stamped project: qti-pie's DocumentChange at C4, its `at` a clock stamp per document (D3's shape). */
import type * as gConfig from "@bjornpagen/grizzle"

export default {
	modules: ["history/History.schema.ts", "history/Changes.schema.ts"],
	planAdvice: "off",
	installer: "bootstrapSuperuser",
	retirements: []
} satisfies gConfig.Config
