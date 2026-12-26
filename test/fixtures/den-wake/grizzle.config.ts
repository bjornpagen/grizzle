/** The commit ring's project (test/pg/run/den-wake.test.ts): one layer, one flow an application's own write enables. */
import type * as gConfig from "@bjornpagen/grizzle"

export default {
	modules: ["wake.schema.ts"],
	planAdvice: "off",
	installer: "bootstrapSuperuser",
	retirements: []
} satisfies gConfig.Config
