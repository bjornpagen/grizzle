/** The aggregate test's project (test/pg/cli/aggregate.test.ts): one layer, its grouped reads, one reader. */
import type * as gConfig from "@bjornpagen/grizzle"

export default {
	modules: ["tally.schema.ts"],
	planAdvice: "on",
	installer: "bootstrapSuperuser",
	retirements: []
} satisfies gConfig.Config
