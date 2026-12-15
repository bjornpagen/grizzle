/** The den reads test's project (test/pg/cli/den-reads.test.ts): one layer, one flow whose task reads a query and a snapshot. */
import type * as gConfig from "@bjornpagen/grizzle"

export default {
	modules: ["shelves.schema.ts"],
	planAdvice: "off",
	installer: "bootstrapSuperuser",
	retirements: []
} satisfies gConfig.Config
