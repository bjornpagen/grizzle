/** The Canon-shape 7-stratum den commit fixture (test/pg/run/den-commit-strata.test.ts): one layer with three flows. */
import type * as gConfig from "@bjornpagen/grizzle"

export default {
	modules: ["canon-settle.schema.ts"],
	planAdvice: "off",
	installer: "bootstrapSuperuser",
	retirements: []
} satisfies gConfig.Config
