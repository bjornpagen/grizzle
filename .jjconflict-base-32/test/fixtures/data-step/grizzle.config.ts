/** The data-step test's project (test/pg/cli/data-step.test.ts): one layer, one write program its steps call. */
import type * as gConfig from "@bjornpagen/grizzle"

export default {
	modules: ["steps.schema.ts"],
	planAdvice: "off",
	installer: "bootstrapSuperuser",
	retirements: []
} satisfies gConfig.Config
