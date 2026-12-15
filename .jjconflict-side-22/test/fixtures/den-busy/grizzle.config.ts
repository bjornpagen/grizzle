/** The resourceBusy race's project (test/pg/run/den-busy.test.ts): one layer, one flow whose task holds a one-seat resource. */
import type * as gConfig from "@bjornpagen/grizzle"

export default {
	modules: ["busy.schema.ts"],
	planAdvice: "off",
	installer: "bootstrapSuperuser",
	retirements: []
} satisfies gConfig.Config
