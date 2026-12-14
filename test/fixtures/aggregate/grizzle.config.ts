/** The aggregate test's project (test/pg/cli/aggregate.test.ts): one layer, its grouped reads, one reader. */
import type * as g from "@bjornpagen/grizzle"

export default {
	modules: ["tally.schema.ts"],
	planAdvice: "off",
	installer: "bootstrapSuperuser"
} satisfies g.Config
