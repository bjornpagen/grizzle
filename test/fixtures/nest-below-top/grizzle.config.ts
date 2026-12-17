/** The nest-below-top test's project (test/pg/cli/nest-below-top.test.ts): nested children reading parent rows under unions, groupings and fences. */
import type * as gConfig from "@bjornpagen/grizzle"

export default {
	modules: ["nest-below-top.schema.ts"],
	planAdvice: "off",
	installer: "bootstrapSuperuser",
	retirements: []
} satisfies gConfig.Config
