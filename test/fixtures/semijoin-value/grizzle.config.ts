/** The projected tests' project (test/pg/cli/semijoin-value.test.ts): one layer, its reads planned under advice. */
import type * as gConfig from "@bjornpagen/grizzle"

export default {
	modules: ["marks.schema.ts"],
	planAdvice: "on",
	installer: "bootstrapSuperuser",
	retirements: []
} satisfies gConfig.Config
