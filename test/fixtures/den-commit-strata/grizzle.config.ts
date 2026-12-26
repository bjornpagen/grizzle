/** The den commit test's project (test/pg/run/den-commit-strata.test.ts): one layer, the flow whose task commits through a program of two strata. */
import type * as gConfig from "@bjornpagen/grizzle"

export default {
	modules: ["settle.schema.ts"],
	planAdvice: "off",
	installer: "bootstrapSuperuser",
	retirements: []
} satisfies gConfig.Config
